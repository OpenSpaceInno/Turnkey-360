import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import { db, erpWebhooksTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";

const rawWebhookMasterKey = (process.env.ERP_WEBHOOK_MASTER_KEY || process.env.JWT_SECRET || "").trim();
if (
  process.env.NODE_ENV === "production" &&
  (!rawWebhookMasterKey ||
    rawWebhookMasterKey.includes("replace-with-a") ||
    rawWebhookMasterKey.length < 32)
) {
  throw new Error(
    "[SECURITY] ERP_WEBHOOK_MASTER_KEY (or JWT_SECRET >= 32 chars) must be set in production.",
  );
}

const SECRET_CIPHER_KEY = crypto
  .createHash("sha256")
  .update(rawWebhookMasterKey || "turnkey360-erp-webhook-dev-key")
  .digest();

export function encryptWebhookSecret(rawSecret: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", SECRET_CIPHER_KEY, iv);
  const enc = Buffer.concat([cipher.update(rawSecret, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${tag.toString("hex")}:${enc.toString("hex")}`;
}

export function decryptWebhookSecret(stored: string): string {
  if (!stored.startsWith("v1:")) return stored;
  const parts = stored.split(":");
  if (parts.length !== 4) return stored;
  const iv = Buffer.from(parts[1]!, "hex");
  const tag = Buffer.from(parts[2]!, "hex");
  const enc = Buffer.from(parts[3]!, "hex");
  const decipher = crypto.createDecipheriv("aes-256-gcm", SECRET_CIPHER_KEY, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/, "").toLowerCase();
  if (clean === "::1" || clean === "::" || clean.startsWith("fe80:") || clean.startsWith("fc") || clean.startsWith("fd")) {
    return true;
  }
  const parts = clean.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b! >= 16 && b! <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b! >= 64 && b! <= 127) return true;
  return false;
}

export async function validateExternalWebhookUrl(
  rawUrl: string,
): Promise<{ valid: true; url: URL } | { valid: false; reason: string }> {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    return { valid: false, reason: "Webhook URL is empty" };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: "Invalid URL format" };
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    return { valid: false, reason: "Only http:// and https:// protocols are permitted" };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return { valid: false, reason: `Blocked internal hostname '${host}'` };
  }
  if (net.isIP(host) && isPrivateOrLoopbackIp(host)) {
    return { valid: false, reason: `Blocked private or loopback IP '${host}'` };
  }
  try {
    const resolved = await dns.lookup(host, { all: true });
    if (resolved.some((r) => isPrivateOrLoopbackIp(r.address))) {
      return { valid: false, reason: `Hostname '${host}' resolves to a private or loopback IP` };
    }
  } catch {
    // Allow hostname in environments where external DNS is offline while still validating literal IPs & hostnames
  }
  return { valid: true, url: parsed };
}

export function signWebhookPayload(secret: string, bodyJson: string, timestampIso: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${timestampIso}.${bodyJson}`)
    .digest("hex");
}

export async function emitErpWebhookEvent(
  tenantId: number,
  eventType:
    | "invoice.issued"
    | "bill.approved"
    | "po.issued"
    | "payment.recorded"
    | "vendor_bill.matched",
  data: Record<string, unknown>,
): Promise<void> {
  try {
    const hooks = await db
      .select()
      .from(erpWebhooksTable)
      .where(and(eq(erpWebhooksTable.tenantId, Number(tenantId) || 1), eq(erpWebhooksTable.isActive, true)));

    const matching = hooks.filter(
      (h) => Array.isArray(h.events) && (h.events.includes(eventType) || h.events.includes("*")),
    );
    if (matching.length === 0) return;

    const timestamp = new Date().toISOString();
    const payload = {
      event: eventType,
      tenantId: Number(tenantId) || 1,
      timestamp,
      data,
    };
    const bodyJson = JSON.stringify(payload);

    await Promise.allSettled(
      matching.map(async (hook) => {
        const urlCheck = await validateExternalWebhookUrl(hook.targetUrl);
        if (!urlCheck.valid) {
          await db
            .update(erpWebhooksTable)
            .set({
              lastDeliveryAt: new Date(),
              lastStatusCode: 0,
              lastError: urlCheck.reason,
              failureCount: Number(hook.failureCount || 0) + 1,
            })
            .where(eq(erpWebhooksTable.id, hook.id));
          return;
        }
        const secret = decryptWebhookSecret(hook.secretHash);
        const sig = signWebhookPayload(secret, bodyJson, timestamp);
        try {
          const resp = await fetch(urlCheck.url.toString(), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Turnkey360-Event": eventType,
              "X-Turnkey360-Timestamp": timestamp,
              "X-Turnkey360-Signature": `sha256=${sig}`,
              "X-Turnkey360-Tenant": String(tenantId),
            },
            body: bodyJson,
            signal: AbortSignal.timeout(5000),
          });
          await db
            .update(erpWebhooksTable)
            .set({
              lastDeliveryAt: new Date(),
              lastStatusCode: resp.status,
              lastError: resp.ok ? null : `HTTP ${resp.status}`,
              failureCount: resp.ok ? 0 : Number(hook.failureCount || 0) + 1,
            })
            .where(eq(erpWebhooksTable.id, hook.id));
        } catch (err: any) {
          await db
            .update(erpWebhooksTable)
            .set({
              lastDeliveryAt: new Date(),
              lastStatusCode: 0,
              lastError: String(err?.message || "Webhook dispatch failed").slice(0, 500),
              failureCount: Number(hook.failureCount || 0) + 1,
            })
            .where(eq(erpWebhooksTable.id, hook.id));
        }
      }),
    );
  } catch {
    // Non-blocking background ERP event hook
  }
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}
