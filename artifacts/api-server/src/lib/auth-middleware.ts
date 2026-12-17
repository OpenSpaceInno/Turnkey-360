import type { Request, Response, NextFunction } from "express";
import { db, platformAdminsTable, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { getCurrentUser, findUserById, getTenantWorkspacePayload, type CurrentUser } from "./session";
import { verifyToken, type JwtPayload } from "./jwt";
import { normalizeModuleKey, normalizeModuleKeys } from "./saas-domains";

declare global {
  namespace Express {
    interface Request {
      user?: CurrentUser;
      jwtPayload?: JwtPayload;
      tenantId?: number;
      platformAdmin?: {
        id: number;
        email: string;
        name: string;
      };
      apiKeyAuth?: {
        tenantId: number;
        keyId: number;
        scopes: string[];
      };
    }
  }
}

const PUBLIC_API_PATHS = new Set([
  "/health",
  "/healthz",
  "/auth/login",
  "/auth/logout",
  "/super-admin/auth/login",
  "/platform/auth/login",
  "/workspace/config",
]);

const SUSPENDED_ALLOWED_PATHS = new Set([
  "/auth/me",
  "/auth/logout",
  "/auth/login",
  "/workspace/config",
  "/super-admin/auth/login",
  "/platform/auth/login",
]);

export function getTenantId(req: Request): number {
  return req.tenantId || req.user?.tenantId || 1;
}

export async function resolveRequestUser(req: Request): Promise<CurrentUser> {
  if (req.user) return req.user;
  const headerId = req.headers["x-user-id"] as string | undefined;
  return getCurrentUser(headerId || null);
}

function extractBearerOrCookieToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && typeof req.cookies.kanak_token === "string" && req.cookies.kanak_token) {
    return req.cookies.kanak_token;
  }
  return null;
}

export async function authenticateUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const isProd = process.env.NODE_ENV === "production";
    const isPlatformPath = req.path.startsWith("/super-admin") || req.path.startsWith("/platform");

    // Allow external ERP integrations using scoped X-ERP-API-Key strictly on ERP pull/ack endpoints
    const hasErpApiKeyHeader =
      typeof req.headers["x-erp-api-key"] === "string" &&
      req.headers["x-erp-api-key"].trim().length > 0;
    const isErpApiKeyAllowedPath = req.path === "/erp/export" || req.path === "/erp/vouchers/ack";
    if (hasErpApiKeyHeader) {
      if (isErpApiKeyAllowedPath) {
        return next();
      }
      res.status(403).json({ error: "X-ERP-API-Key is strictly scoped to ERP export and acknowledge endpoints" });
      return;
    }

    const token = extractBearerOrCookieToken(req);
    if (token) {
      const payload = verifyToken(token);
      if (payload && payload.sub) {
        req.jwtPayload = payload;
        if (payload.scope === "platform") {
          const [platformAdmin] = await db
            .select()
            .from(platformAdminsTable)
            .where(eq(platformAdminsTable.email, payload.email))
            .limit(1);
          if (platformAdmin && platformAdmin.status === "active") {
            req.platformAdmin = {
              id: platformAdmin.id,
              email: platformAdmin.email,
              name: platformAdmin.name,
            };
          }
          // Attach linked user if present, preserving JWT tenantId when previewing a tenant workspace
          const previewTenantId = payload.previewTenant && payload.tenantId ? Number(payload.tenantId) : null;
          const linked = await findUserById(payload.sub, previewTenantId);
          if (linked) {
            req.user = {
              ...linked,
              scope: "platform",
              previewTenant: Boolean(payload.previewTenant),
            };
            req.tenantId = previewTenantId || linked.tenantId;
          } else if (platformAdmin) {
            const effectiveTid = previewTenantId || Number(payload.tenantId) || 1;
            const ws = await getTenantWorkspacePayload(effectiveTid);
            req.tenantId = effectiveTid;
            req.user = {
              id: platformAdmin.id,
              email: platformAdmin.email,
              name: platformAdmin.name,
              avatarUrl: null,
              roles: ["super_admin"],
              activeRole: "super_admin",
              rolePermissions: ["all"],
              permissions: ["all"],
              isSuperAdmin: true,
              scope: "platform",
              previewTenant: Boolean(payload.previewTenant),
              phone: "",
              designation: "Platform Super Admin",
              department: "Platform Governance",
              status: platformAdmin.status,
              hasPasswordSet: true,
              ...ws,
            };
          }
          if (req.platformAdmin || req.user?.isSuperAdmin) {
            return next();
          }
        } else {
          const found = await findUserById(payload.sub);
          if (found && found.status !== "inactive" && found.status !== "suspended") {
            req.user = found;
            req.tenantId = found.tenantId;
            if (
              !found.isSuperAdmin &&
              found.tenantStatus === "suspended" &&
              !SUSPENDED_ALLOWED_PATHS.has(req.path) &&
              !isPlatformPath
            ) {
              res.status(403).json({
                error: "Organization workspace is suspended. Please contact platform support.",
                code: "TENANT_SUSPENDED",
              });
              return;
            }
            return next();
          }
        }
      }
      if (!PUBLIC_API_PATHS.has(req.path)) {
        res.status(401).json({ error: "Invalid or expired authentication session" });
        return;
      }
    }

    // Platform control-plane routes NEVER allow unauthenticated User #1 dev fallback
    if (isPlatformPath && !PUBLIC_API_PATHS.has(req.path)) {
      res.status(401).json({ error: "Platform administrator authentication required" });
      return;
    }

    if (PUBLIC_API_PATHS.has(req.path)) {
      return next();
    }

    let userId: number | string | null = null;
    if (!isProd && req.headers["x-user-id"]) {
      userId = req.headers["x-user-id"] as string;
    } else if (!isProd && typeof req.query?.token === "string" && req.query.token) {
      const qPayload = verifyToken(req.query.token);
      if (qPayload?.sub) userId = qPayload.sub;
    }

    if (!userId && isProd) {
      res.status(401).json({ error: "Authentication required. Please sign in." });
      return;
    }

    const user = await getCurrentUser(userId);
    if (user.status === "inactive" || user.status === "suspended") {
      res.status(403).json({ error: "Account has been deactivated. Contact your administrator." });
      return;
    }

    if (
      !user.isSuperAdmin &&
      user.tenantStatus === "suspended" &&
      !SUSPENDED_ALLOWED_PATHS.has(req.path)
    ) {
      res.status(403).json({
        error: "Organization workspace is suspended. Please contact platform support.",
        code: "TENANT_SUSPENDED",
      });
      return;
    }

    req.user = user;
    req.tenantId = user.tenantId;
    next();
  } catch (err: any) {
    const status = err?.status === 401 ? 401 : 401;
    res.status(status).json({ error: err?.message || "Unauthorized" });
  }
}

/**
 * Strict Platform Super Admin guard:
 * Rejects tenant-scoped JWTs and requires verified scope === "platform" or verified active platform admin.
 */
export async function authenticatePlatformAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerOrCookieToken(req);
    if (!token) {
      res.status(401).json({ error: "Platform administrator sign-in required" });
      return;
    }
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: "Invalid or expired platform token" });
      return;
    }
    if (payload.scope !== "platform") {
      res.status(403).json({ error: "Forbidden. Tenant session tokens cannot access the SaaS platform control plane." });
      return;
    }

    const [pAdmin] = await db
      .select()
      .from(platformAdminsTable)
      .where(eq(platformAdminsTable.email, String(payload.email || "").toLowerCase()))
      .limit(1);

    if (pAdmin) {
      if (pAdmin.status !== "active") {
        res.status(403).json({ error: "Platform admin account is inactive" });
        return;
      }
      req.platformAdmin = { id: pAdmin.id, email: pAdmin.email, name: pAdmin.name };
      req.jwtPayload = payload;
      return next();
    }

    // Fallback check against seeded platform user if platform_admins row wasn't migrated yet
    const [uAdmin] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.id, Number(payload.sub)))
      .limit(1);

    if (uAdmin && uAdmin.isSuperAdmin && uAdmin.status === "active") {
      req.platformAdmin = { id: uAdmin.id, email: uAdmin.email, name: uAdmin.name };
      req.jwtPayload = payload;
      return next();
    }

    res.status(403).json({ error: "Platform Super Admin privileges required" });
  } catch (err: any) {
    res.status(401).json({ error: err?.message || "Unauthorized platform access" });
  }
}

export function requireRole(allowedRoles: string[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await resolveRequestUser(req);
      const activeRole = user.activeRole;
      if (activeRole === "admin" || activeRole === "super_admin" || user.isSuperAdmin) {
        return next();
      }
      if (!allowedRoles.includes(activeRole)) {
        res.status(403).json({
          error: `Access denied. Required role: ${allowedRoles.join(" or ")}. Current role: ${activeRole}`,
        });
        return;
      }
      next();
    } catch {
      res.status(401).json({ error: "Unauthorized" });
    }
  };
}

export function requirePermission(requiredPerms: string[], fallbackRoles: string[] = []) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await resolveRequestUser(req);
      const activeRole = user.activeRole;
      if (activeRole === "admin" || activeRole === "super_admin" || user.isSuperAdmin) {
        return next();
      }
      const perms = new Set(user.rolePermissions || user.permissions || []);
      if (perms.has("all") || requiredPerms.some((k) => perms.has(k))) {
        return next();
      }
      if (perms.size === 0 && fallbackRoles.includes(activeRole)) {
        return next();
      }
      res.status(403).json({
        error: `Access denied. Required permission: ${requiredPerms.join(" or ")}.`,
      });
    } catch {
      res.status(401).json({ error: "Unauthorized" });
    }
  };
}

export function requireSuperAdmin() {
  return authenticatePlatformAdmin;
}

export function requireModule(moduleKey: string) {
  const canonicalTarget = normalizeModuleKey(moduleKey);
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (req.apiKeyAuth) {
        return next();
      }
      const user = await resolveRequestUser(req);
      if (user.isSuperAdmin) {
        return next();
      }
      const enabled = new Set(normalizeModuleKeys(user.enabledModules));
      if (enabled.size > 0 && !enabled.has(canonicalTarget)) {
        res.status(403).json({
          error: `Module '${canonicalTarget}' is disabled for your organization's subscription plan.`,
          moduleKey: canonicalTarget,
        });
        return;
      }
      next();
    } catch {
      res.status(401).json({ error: "Unauthorized" });
    }
  };
}

export async function gateInProduction(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    if (process.env.ALLOW_DEMO_RESET !== "true") {
      res.status(403).json({
        error: "Demo reset and seeding endpoints are disabled in production.",
      });
      return;
    }
    const user = req.user;
    if (!user || (user.activeRole !== "admin" && !user.roles.includes("admin"))) {
      res.status(403).json({
        error: "Database reset and seeding endpoints are restricted to administrators.",
      });
      return;
    }
  }
  next();
}

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export function loginRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const clientIp = req.ip || req.socket.remoteAddress || "127.0.0.1";
  const emailKey = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const key = `${clientIp}:${emailKey}`;
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxAttempts = process.env.NODE_ENV === "production" ? 20 : 60;

  // Bounded sweep to prevent unbounded growth in long-running processes
  if (loginAttempts.size > 500) {
    for (const [k, rec] of loginAttempts.entries()) {
      if (now > rec.resetAt) loginAttempts.delete(k);
    }
  }

  const record = loginAttempts.get(key);
  if (!record || now > record.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return next();
  }

  if (record.count >= maxAttempts) {
    const retryAfter = Math.ceil((record.resetAt - now) / 1000);
    res.setHeader("Retry-After", String(retryAfter));
    res.status(429).json({
      error: `Too many login attempts. Please try again in ${Math.ceil(retryAfter / 60)} minute(s).`,
      retryAfterSeconds: retryAfter,
    });
    return;
  }

  record.count++;
  next();
}
