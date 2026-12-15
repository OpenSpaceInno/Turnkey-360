import { Router, type IRouter } from "express";
import { eq, and, desc } from "drizzle-orm";
import {
  db,
  notificationsTable,
  auditLogsTable,
  usersTable,
} from "@workspace/db";
import { resolveRequestUser } from "../lib/auth-middleware";
import { requireParamId } from "../lib/request-helpers";
import { updateReturning } from "../lib/db-helpers";

const router: IRouter = Router();

router.get("/notifications", async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req);
  const rows = await db
    .select()
    .from(notificationsTable)
    .where(and(eq(notificationsTable.tenantId, me.tenantId), eq(notificationsTable.userId, me.id)))
    .orderBy(desc(notificationsTable.createdAt));
  res.json(rows);
});

router.post("/notifications/:id/read", async (req, res): Promise<void> => {
  const id = requireParamId(req, res, "id");
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [n] = await updateReturning(
    db,
    notificationsTable,
    and(
      eq(notificationsTable.id, id),
      eq(notificationsTable.tenantId, me.tenantId),
      eq(notificationsTable.userId, me.id),
    ),
    { isRead: true },
  );
  if (!n) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(n);
});

router.post("/notifications/clear", async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req);
  await db
    .update(notificationsTable)
    .set({ isRead: true })
    .where(and(eq(notificationsTable.tenantId, me.tenantId), eq(notificationsTable.userId, me.id)));
  res.sendStatus(204);
});

router.get("/audit-logs", async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req);
  const role = me?.activeRole || "viewer";
  const isAdmin = role === "admin";

  const baseQuery = db
    .select({ a: auditLogsTable, u: usersTable.name })
    .from(auditLogsTable)
    .leftJoin(usersTable, eq(usersTable.id, auditLogsTable.userId));

  const rows = isAdmin
    ? await baseQuery
        .where(eq(auditLogsTable.tenantId, me.tenantId))
        .orderBy(desc(auditLogsTable.createdAt))
        .limit(200)
    : await baseQuery
        .where(and(eq(auditLogsTable.tenantId, me.tenantId), eq(auditLogsTable.userId, me.id)))
        .orderBy(desc(auditLogsTable.createdAt))
        .limit(200);
  res.json(rows.map((r) => ({ ...r.a, userName: r.u })));
});

export default router;
