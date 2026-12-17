import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import { db, usersTable, auditLogsTable, tenantsTable } from "@workspace/db";
import { and, eq, sql } from "drizzle-orm";
import { getCurrentUser, setActiveRole, clearUserCache, setSessionUser, findUserById } from "../lib/session";
import { hashPassword, verifyPassword } from "../lib/password";
import { signToken, verifyToken } from "../lib/jwt";
import { loginRateLimiter, requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { deleteReturning, insertReturning, updateReturning } from "../lib/db-helpers";
import { assertSameTenant } from "../lib/request-helpers";

const router: IRouter = Router();

router.get("/auth/me", async (req, res): Promise<void> => {
  if (req.user) {
    res.json(req.user);
    return;
  }

  if (process.env.NODE_ENV === "production") {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  const headerOrQueryId =
    (req.headers["x-user-id"] as string) || (req.query?.userId as string) || null;
  const user = await getCurrentUser(headerOrQueryId);
  res.json(user);
});

router.post("/auth/login", loginRateLimiter, async (req, res): Promise<void> => {
  const { email, password, userId } = req.body || {};
  const isProd = process.env.NODE_ENV === "production";

  let user;
  const isDevPersonaSwitch = Boolean(userId) && !isProd;
  if (userId) {
    if (!isDevPersonaSwitch && !password) {
      res.status(401).json({ error: "Password is required for login" });
      return;
    }
    const uid = Number(userId);
    if (Number.isNaN(uid) || uid <= 0) {
      res.status(400).json({ error: "Invalid userId" });
      return;
    }
    [user] = await db.select().from(usersTable).where(eq(usersTable.id, uid)).limit(1);
  }
  if (!user && email) {
    [user] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.email, String(email).trim().toLowerCase()))
      .limit(1);
  }

  if (!user) {
    res.status(404).json({ error: "User not found with provided credentials" });
    return;
  }

  if (user.status === "inactive" || user.status === "suspended") {
    res.status(403).json({ error: "This user account has been deactivated. Please contact your administrator." });
    return;
  }

  if (!isDevPersonaSwitch) {
    if (!user.passwordHash || !user.passwordSalt) {
      if (isProd) {
        res.status(401).json({ error: "Password login is required. Contact your administrator." });
        return;
      }
    } else {
      if (!password) {
        res.status(401).json({ error: "Password is required" });
        return;
      }
      const isValid = verifyPassword(password, user.passwordHash, user.passwordSalt);
      if (!isValid) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }
    }
  } else if (password && user.passwordHash && user.passwordSalt) {
    const isValid = verifyPassword(password, user.passwordHash, user.passwordSalt);
    if (!isValid) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }
  }

  const sessionUser = (await findUserById(user.id)) || (setSessionUser(user) as any);
  if (!sessionUser.isSuperAdmin && sessionUser.tenantStatus === "suspended") {
    res.status(403).json({
      error: "Organization workspace is suspended. Please contact platform support.",
      code: "TENANT_SUSPENDED",
    });
    return;
  }

  const token = signToken({
    sub: sessionUser.id,
    email: sessionUser.email,
    name: sessionUser.name,
    roles: sessionUser.roles,
    activeRole: sessionUser.activeRole,
    tenantId: sessionUser.tenantId || 1,
    scope: sessionUser.isSuperAdmin ? "platform" : "tenant",
  });

  res.cookie("kanak_token", token, {
    httpOnly: true,
    secure: req.secure || req.headers["x-forwarded-proto"] === "https",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  res.json({
    ...sessionUser,
    token,
  });
});

router.post("/auth/logout", async (_req, res): Promise<void> => {
  clearUserCache();
  res.clearCookie("kanak_token");
  res.json({ success: true, message: "Logged out successfully" });
});

router.post("/auth/switch-role", async (req, res): Promise<void> => {
  const role = (req.body?.role ?? "").toString().trim();
  if (!role || !/^[a-z0-9_]{2,40}$/.test(role)) {
    res.status(400).json({ error: "Valid role identifier required" });
    return;
  }
  const current = await resolveRequestUser(req);
  const isProd = process.env.NODE_ENV === "production";

  if (role === "super_admin" && isProd && !(current.isSuperAdmin && current.roles.includes("super_admin"))) {
    res.status(403).json({ error: "Cannot elevate into platform super_admin role" });
    return;
  }

  const canSwitch = isProd
    ? current.roles.includes(role)
    : current.roles.includes(role) ||
      current.roles.includes("admin") ||
      current.activeRole === "admin";

  if (!canSwitch) {
    res.status(403).json({ error: `Role "${role}" is not assigned to your user account` });
    return;
  }
  const user = await setActiveRole(role, current.id);
  const token = signToken({
    sub: user.id,
    email: user.email,
    name: user.name,
    roles: user.roles,
    activeRole: user.activeRole,
    tenantId: current.tenantId || user.tenantId || 1,
    scope: user.isSuperAdmin ? "platform" : "tenant",
    ...(req.jwtPayload?.previewTenant ? { previewTenant: true } : {}),
  });

  res.cookie("kanak_token", token, {
    httpOnly: true,
    secure: req.secure || req.headers["x-forwarded-proto"] === "https",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  res.json({
    ...user,
    token,
  });
});

router.post("/auth/change-password", async (req, res): Promise<void> => {
  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || typeof newPassword !== "string" || newPassword.length < 6) {
    res.status(400).json({ error: "New password must be at least 6 characters long" });
    return;
  }

  const me = await resolveRequestUser(req);
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, me.id)).limit(1);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  // If user already has a password set, verify current password
  if (user.passwordHash && user.passwordSalt) {
    if (!currentPassword) {
      res.status(400).json({ error: "Current password is required" });
      return;
    }
    const isValid = verifyPassword(currentPassword, user.passwordHash, user.passwordSalt);
    if (!isValid) {
      res.status(400).json({ error: "Current password does not match our records" });
      return;
    }
  }

  const { hash, salt } = hashPassword(newPassword);
  await db
    .update(usersTable)
    .set({ passwordHash: hash, passwordSalt: salt })
    .where(eq(usersTable.id, me.id));

  await db.insert(auditLogsTable).values([
    {
      tenantId: Number(me.tenantId) || 1,
      userId: me.id,
      activity: "Password changed successfully",
      resourceType: "user",
      resourceId: me.id,
      status: "success",
    },
  ]);

  clearUserCache();
  res.json({ success: true, message: "Password updated successfully" });
});

router.get("/users", async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req).catch(() => null);
  if (!me) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const canReadFullDirectory =
    me.activeRole === "admin" ||
    me.roles.includes("admin") ||
    me.activeRole === "project_manager" ||
    me.roles.includes("project_manager");

  const users = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.tenantId, me.tenantId))
    .orderBy(usersTable.id);
  res.json(
    users.map((u) => ({
      id: u.id,
      email: canReadFullDirectory ? u.email : "",
      name: u.name,
      avatarUrl: u.avatarUrl,
      roles: u.roles ?? [],
      activeRole: u.activeRole,
      phone: canReadFullDirectory ? (u.phone ?? "") : "",
      designation: u.designation ?? "",
      department: canReadFullDirectory ? (u.department ?? "") : "",
      status: u.status ?? "active",
      hasPasswordSet: Boolean(u.passwordHash),
      createdAt: u.createdAt,
    })),
  );
});

router.post("/users", requireRole(["admin", "project_manager"]), async (req, res): Promise<void> => {
  const {
    name,
    email,
    password,
    roles = ["viewer"],
    activeRole = "viewer",
    phone,
    designation,
    department,
    status = "active",
  } = req.body || {};

  if (!name || !email) {
    res.status(400).json({ error: "Name and email are required" });
    return;
  }

  const [existing] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.email, email.trim().toLowerCase()))
    .limit(1);

  if (existing) {
    res.status(409).json({ error: "A user with this email address already exists" });
    return;
  }

  const me = await resolveRequestUser(req);
  const [tenantRow] = await db
    .select({ maxUsers: tenantsTable.maxUsers })
    .from(tenantsTable)
    .where(eq(tenantsTable.id, me.tenantId))
    .limit(1);
  const [{ cnt }] = await db
    .select({ cnt: sql<number>`COUNT(*)` })
    .from(usersTable)
    .where(eq(usersTable.tenantId, me.tenantId));
  const maxUsers = Number(tenantRow?.maxUsers ?? 100);
  if (Number(cnt) >= maxUsers) {
    res.status(403).json({
      error: `User seat quota reached (${cnt}/${maxUsers}). Contact platform admin to increase your tenant limit.`,
      code: "QUOTA_EXCEEDED",
    });
    return;
  }

  let temporaryPassword: string | undefined;
  let rawPassword: string;
  if (typeof password === "string" && password.length >= 6) {
    rawPassword = password;
  } else {
    temporaryPassword = `T360!${crypto.randomBytes(6).toString("base64url")}`;
    rawPassword = temporaryPassword;
  }
  const { hash, salt } = hashPassword(rawPassword);

  const [newUser] = await insertReturning(db, usersTable, [
      {
        tenantId: me.tenantId,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        passwordHash: hash,
        passwordSalt: salt,
        roles: Array.isArray(roles) && roles.length > 0 ? roles : ["viewer"],
        activeRole: activeRole || "viewer",
        phone: phone || null,
        designation: designation || null,
        department: department || null,
        status: status || "active",
      },
    ]);

  await db.insert(auditLogsTable).values([
    {
      tenantId: me.tenantId,
      userId: me.id,
      activity: `Created user ${newUser!.name} (${newUser!.email})`,
      resourceType: "user",
      resourceId: newUser!.id,
      status: "success",
    },
  ]);

  res.status(201).json({
    id: newUser!.id,
    email: newUser!.email,
    name: newUser!.name,
    avatarUrl: newUser!.avatarUrl,
    roles: newUser!.roles ?? [],
    activeRole: newUser!.activeRole,
    phone: newUser!.phone ?? "",
    designation: newUser!.designation ?? "",
    department: newUser!.department ?? "",
    status: newUser!.status ?? "active",
    hasPasswordSet: true,
    ...(temporaryPassword ? { temporaryPassword } : {}),
    createdAt: newUser!.createdAt,
  });
});

router.patch("/users/:id", async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0]! : req.params.id!, 10);
  if (Number.isNaN(id) || id <= 0) {
    res.status(400).json({ error: "Invalid user id" });
    return;
  }
  const me = await resolveRequestUser(req);
  const isAdmin = me.activeRole === "admin" || me.roles.includes("admin");
  if (!isAdmin && me.id !== id) {
    res.status(403).json({ error: "Access denied. Only administrators can edit other users." });
    return;
  }

  const [existing] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!assertSameTenant(res, existing, me.tenantId, "User")) {
    return;
  }

  const updates: any = {};
  if (req.body.name !== undefined) updates.name = String(req.body.name).trim();
  if (req.body.email !== undefined) {
    const normalizedEmail = String(req.body.email).trim().toLowerCase();
    if (!normalizedEmail) {
      res.status(400).json({ error: "Email cannot be empty" });
      return;
    }
    if (normalizedEmail !== existing.email) {
      const [dup] = await db
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(eq(usersTable.email, normalizedEmail))
        .limit(1);
      if (dup) {
        res.status(409).json({ error: "A user with this email address already exists" });
        return;
      }
    }
    updates.email = normalizedEmail;
  }
  if (isAdmin && req.body.roles !== undefined && Array.isArray(req.body.roles)) updates.roles = req.body.roles;
  if (isAdmin && req.body.activeRole !== undefined) updates.activeRole = req.body.activeRole;
  if (req.body.phone !== undefined) updates.phone = req.body.phone;
  if (req.body.designation !== undefined) updates.designation = req.body.designation;
  if (req.body.department !== undefined) updates.department = req.body.department;
  if (isAdmin && req.body.status !== undefined) updates.status = req.body.status;

  if (req.body.newPassword && typeof req.body.newPassword === "string" && req.body.newPassword.length >= 6) {
    const { hash, salt } = hashPassword(req.body.newPassword);
    updates.passwordHash = hash;
    updates.passwordSalt = salt;
  }

  if (Object.keys(updates).length === 0) {
    res.json({
      id: existing.id,
      email: existing.email,
      name: existing.name,
      avatarUrl: existing.avatarUrl,
      roles: existing.roles ?? [],
      activeRole: existing.activeRole,
      phone: existing.phone ?? "",
      designation: existing.designation ?? "",
      department: existing.department ?? "",
      status: existing.status ?? "active",
      hasPasswordSet: Boolean(existing.passwordHash),
      createdAt: existing.createdAt,
    });
    return;
  }

  const [updatedUser] = await updateReturning(db, usersTable, eq(usersTable.id, id), updates);

  clearUserCache();

  await db.insert(auditLogsTable).values([
    {
      tenantId: me.tenantId,
      userId: me.id,
      activity: `Updated profile for user ${updatedUser!.name}`,
      resourceType: "user",
      resourceId: updatedUser!.id,
      status: "success",
    },
  ]);

  res.json({
    id: updatedUser!.id,
    email: updatedUser!.email,
    name: updatedUser!.name,
    avatarUrl: updatedUser!.avatarUrl,
    roles: updatedUser!.roles ?? [],
    activeRole: updatedUser!.activeRole,
    phone: updatedUser!.phone ?? "",
    designation: updatedUser!.designation ?? "",
    department: updatedUser!.department ?? "",
    status: updatedUser!.status ?? "active",
    hasPasswordSet: Boolean(updatedUser!.passwordHash),
    createdAt: updatedUser!.createdAt,
  });
});

router.patch("/users/:id/roles", requireRole(["admin"]), async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0]! : req.params.id!, 10);
  if (Number.isNaN(id) || id <= 0) {
    res.status(400).json({ error: "Invalid user id" });
    return;
  }
  const roles: string[] = Array.isArray(req.body?.roles)
    ? req.body.roles.map((r: unknown) => String(r).trim()).filter(Boolean)
    : [];
  if (roles.length === 0) {
    res.status(400).json({ error: "At least one role must be assigned" });
    return;
  }
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!assertSameTenant(res, existing, me.tenantId, "User")) {
    return;
  }
  const nextActiveRole = roles.includes(existing.activeRole) ? existing.activeRole : roles[0]!;
  const [user] = await updateReturning(db, usersTable, eq(usersTable.id, id), {
    roles,
    activeRole: nextActiveRole,
  });
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  clearUserCache();
  res.json({
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    roles: user.roles ?? [],
    activeRole: user.activeRole,
    phone: user.phone ?? "",
    designation: user.designation ?? "",
    department: user.department ?? "",
    status: user.status ?? "active",
    hasPasswordSet: Boolean(user.passwordHash),
  });
});

router.delete("/users/:id", requireRole(["admin"]), async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0]! : req.params.id!, 10);
  if (Number.isNaN(id) || id <= 0) {
    res.status(400).json({ error: "Invalid user id" });
    return;
  }
  const me = await resolveRequestUser(req);
  if (me.id === id) {
    res.status(400).json({ error: "You cannot delete your own currently active account" });
    return;
  }

  const [targetUser] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!assertSameTenant(res, targetUser, me.tenantId, "User")) {
    return;
  }

  const [deletedUser] = await deleteReturning(db, usersTable, and(eq(usersTable.id, id), eq(usersTable.tenantId, me.tenantId)));
  if (!deletedUser) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  await db.insert(auditLogsTable).values([
    {
      tenantId: me.tenantId,
      userId: me.id,
      activity: `Deleted user ${deletedUser.name} (${deletedUser.email})`,
      resourceType: "user",
      resourceId: deletedUser.id,
      status: "success",
    },
  ]);

  res.json({ success: true, message: "User deleted successfully" });
});

export default router;
