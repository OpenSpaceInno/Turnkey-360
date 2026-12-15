import type { Request, Response } from "express";

/**
 * Safely parse a positive integer route parameter or value.
 * Returns null if missing, non-numeric, <= 0, or non-integer.
 */
export function parsePositiveIntId(raw: unknown): number | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === undefined || val === null || String(val).trim() === "") return null;
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

/**
 * Extract a positive integer `:id` parameter and send 400 automatically if invalid.
 */
export function requireParamId(req: Request, res: Response, paramName = "id"): number | null {
  const parsed = parsePositiveIntId(req.params[paramName]);
  if (parsed === null) {
    res.status(400).json({ error: `Invalid ${paramName} parameter` });
    return null;
  }
  return parsed;
}

/**
 * Parse an optional positive integer query parameter (e.g. ?projectId=12).
 * Returns:
 * - `undefined` when omitted or blank
 * - `number` when valid positive integer
 * - `null` (and sends HTTP 400) when non-empty and invalid
 */
export function parseOptionalPositiveIntQuery(
  req: Request,
  res: Response,
  queryKey = "projectId",
): number | undefined | null {
  const raw = req.query?.[queryKey];
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return undefined;
  }
  const parsed = parsePositiveIntId(raw);
  if (parsed === null) {
    res.status(400).json({ error: `Invalid ${queryKey} filter. Please provide a valid numeric ID.` });
    return null;
  }
  return parsed;
}

/**
 * Safely parse a finite numeric input, returning fallback when invalid.
 */
export function parseFiniteNumber(raw: unknown, fallback = 0): number {
  if (raw === undefined || raw === null || raw === "") return fallback;
  const num = Number(raw);
  return Number.isFinite(num) ? num : fallback;
}

/**
 * Guard against empty Drizzle `.set({})` updates.
 */
export function hasUpdateFields(updates: Record<string, unknown>): boolean {
  return Object.keys(updates).length > 0;
}

/**
 * Normalize optional date inputs into MySQL YYYY-MM-DD strings (returns null for blank/empty values).
 */
export function toDateOnlyOrNull(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Normalize optional decimal inputs for MySQL DECIMAL columns (returns null for blank/invalid values).
 */
export function toDecimalStringOrNull(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const num = Number(s);
  return Number.isFinite(num) ? String(num) : null;
}

/**
 * Validate sequential workflow state transitions. Returns true if allowed;
 * otherwise sends 400 and returns false. Admins may bypass when allowAdminOverride=true.
 */
export function assertTransition(
  res: Response,
  currentStatus: string | null | undefined,
  allowedFrom: string[],
  actionLabel: string,
  userRole?: string,
  allowAdminOverride = true,
): boolean {
  const status = String(currentStatus || "").toLowerCase();
  if (allowAdminOverride && userRole === "admin") {
    return true;
  }
  if (!allowedFrom.includes(status)) {
    res.status(400).json({
      error: `Cannot ${actionLabel} while status is "${status || "unknown"}". Expected: ${allowedFrom.join(", ")}`,
      currentStatus: status,
      expectedStatuses: allowedFrom,
    });
    return false;
  }
  return true;
}

/**
 * Validate that a target row exists and belongs to the caller's tenantId.
 * Returns the row if valid; otherwise responds 404/403 and returns null.
 */
export function assertSameTenant<T extends { tenantId?: number | null }>(
  res: Response,
  row: T | undefined | null,
  tenantId: number,
  entityLabel = "Resource",
): row is T {
  if (!row) {
    res.status(404).json({ error: `${entityLabel} not found` });
    return false;
  }
  if (Number(row.tenantId ?? 1) !== Number(tenantId)) {
    res.status(403).json({ error: `Cross-tenant access denied for ${entityLabel}` });
    return false;
  }
  return true;
}
