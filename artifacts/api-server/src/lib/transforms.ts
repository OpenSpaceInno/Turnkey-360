import { eq } from "drizzle-orm";
import { db, tenantsTable } from "@workspace/db";

const tenantCurrencyCache = new Map<number, { symbol: string; locale: string; expiresAt: number }>();

export async function formatTenantMoney(
  amount: number | string | null | undefined,
  tenantId = 1,
): Promise<string> {
  const n = Number(amount || 0);
  const tid = Number(tenantId) || 1;
  const cached = tenantCurrencyCache.get(tid);
  let symbol = cached && cached.expiresAt > Date.now() ? cached.symbol : "";
  let locale = cached && cached.expiresAt > Date.now() ? cached.locale : "";
  if (!symbol) {
    try {
      const [row] = await db
        .select({ symbol: tenantsTable.currencySymbol, locale: tenantsTable.locale })
        .from(tenantsTable)
        .where(eq(tenantsTable.id, tid))
        .limit(1);
      symbol = row?.symbol || "₹";
      locale = row?.locale || "en-IN";
      tenantCurrencyCache.set(tid, { symbol, locale, expiresAt: Date.now() + 60_000 });
    } catch {
      symbol = "₹";
      locale = "en-IN";
    }
  }
  return `${symbol}${n.toLocaleString(locale)}`;
}

export const num = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const n = Number(v);
    return Number.isNaN(n) ? null : n;
  }
  return null;
};

export const numReq = (v: unknown): number => num(v) ?? 0;

export const numKeys = <T extends Record<string, unknown>>(
  row: T,
  keys: (keyof T)[],
): T => {
  const out = { ...row };
  for (const k of keys) {
    const v = out[k];
    if (v === null || v === undefined) continue;
    if (typeof v === "string") {
      const n = Number(v);
      if (!Number.isNaN(n)) (out as Record<string, unknown>)[k as string] = n;
    }
  }
  return out;
};
