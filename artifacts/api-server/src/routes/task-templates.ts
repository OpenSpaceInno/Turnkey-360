import { Router } from "express";
import { db, taskTemplatesTable, taskTemplateItemsTable, tasksTable } from "@workspace/db";
import { eq, and, asc, sql } from "drizzle-orm";
import { requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { ensureProjectAccess } from "./projects";
import { recomputeProjectProgress } from "../lib/workflow-events";
import { assertSameTenant, requireParamId } from "../lib/request-helpers";
import { insertReturning, updateReturning } from "../lib/db-helpers";
import { ensureTenantTaskTemplatesSeeded } from "../lib/domain-master-data";

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const router = Router();

// Seeded dynamically per tenant domain via ensureTenantTaskTemplatesSeeded() in lib/domain-master-data.ts

// GET /task-templates
router.get("/task-templates", async (req, res) => {
  const me = await resolveRequestUser(req);
  const tenantId = Number(me.tenantId) || 1;
  await ensureTenantTaskTemplatesSeeded(tenantId);
  const rows = await db
    .select({
      id: taskTemplatesTable.id,
      name: taskTemplatesTable.name,
      description: taskTemplatesTable.description,
      projectType: taskTemplatesTable.projectType,
      isDefault: taskTemplatesTable.isDefault,
      createdById: taskTemplatesTable.createdById,
      createdAt: taskTemplatesTable.createdAt,
      itemCount: sql<number>`CAST(COUNT(${taskTemplateItemsTable.id}) AS SIGNED)`,
    })
    .from(taskTemplatesTable)
    .leftJoin(taskTemplateItemsTable, eq(taskTemplateItemsTable.templateId, taskTemplatesTable.id))
    .where(eq(taskTemplatesTable.tenantId, tenantId))
    .groupBy(
      taskTemplatesTable.id,
      taskTemplatesTable.name,
      taskTemplatesTable.description,
      taskTemplatesTable.projectType,
      taskTemplatesTable.isDefault,
      taskTemplatesTable.createdById,
      taskTemplatesTable.createdAt,
    )
    .orderBy(taskTemplatesTable.id);
  res.json(rows);
});

// POST /task-templates
router.post("/task-templates", requireRole(["admin", "project_manager"]), async (req, res) => {
  const { name, description, projectType, isDefault } = req.body;
  const user = await resolveRequestUser(req);
  const [row] = await insertReturning(db, taskTemplatesTable, {
    tenantId: Number(user.tenantId) || 1,
    name,
    description: description ?? null,
    projectType: projectType ?? null,
    isDefault: isDefault ?? false,
    createdById: user?.id ?? null,
  });
  res.status(201).json({ ...row, itemCount: 0 });
});

// GET /task-templates/:id
router.get("/task-templates/:id", async (req, res) => {
  const me = await resolveRequestUser(req);
  await ensureTenantTaskTemplatesSeeded(Number(me.tenantId) || 1);
  const id = parseInt(req.params.id!, 10);
  if (Number.isNaN(id) || id <= 0) return res.status(400).json({ error: "Invalid template id" });
  const [tpl] = await db
    .select({
      id: taskTemplatesTable.id,
      tenantId: taskTemplatesTable.tenantId,
      name: taskTemplatesTable.name,
      description: taskTemplatesTable.description,
      projectType: taskTemplatesTable.projectType,
      isDefault: taskTemplatesTable.isDefault,
      createdById: taskTemplatesTable.createdById,
      createdAt: taskTemplatesTable.createdAt,
      itemCount: sql<number>`CAST(COUNT(${taskTemplateItemsTable.id}) AS SIGNED)`,
    })
    .from(taskTemplatesTable)
    .leftJoin(taskTemplateItemsTable, eq(taskTemplateItemsTable.templateId, taskTemplatesTable.id))
    .where(eq(taskTemplatesTable.id, id))
    .groupBy(
      taskTemplatesTable.id,
      taskTemplatesTable.tenantId,
      taskTemplatesTable.name,
      taskTemplatesTable.description,
      taskTemplatesTable.projectType,
      taskTemplatesTable.isDefault,
      taskTemplatesTable.createdById,
      taskTemplatesTable.createdAt,
    );

  if (!assertSameTenant(res, tpl, me.tenantId, "Task Template")) return;

  const items = await db
    .select()
    .from(taskTemplateItemsTable)
    .where(eq(taskTemplateItemsTable.templateId, id))
    .orderBy(asc(taskTemplateItemsTable.sortOrder));

  res.json({ ...tpl, items });
});

// PATCH /task-templates/:id
router.patch("/task-templates/:id", requireRole(["admin", "project_manager"]), async (req, res) => {
  const me = await resolveRequestUser(req);
  const id = requireParamId(req, res);
  if (!id) return;
  const [existing] = await db.select().from(taskTemplatesTable).where(eq(taskTemplatesTable.id, id)).limit(1);
  if (!assertSameTenant(res, existing, me.tenantId, "Task Template")) return;
  const { name, description, projectType, isDefault } = req.body ?? {};
  const update: Record<string, unknown> = {};
  if (name !== undefined) update.name = name;
  if (description !== undefined) update.description = description;
  if (projectType !== undefined) update.projectType = projectType;
  if (isDefault !== undefined) update.isDefault = isDefault;

  let row: any;
  if (Object.keys(update).length === 0) {
    row = existing;
  } else {
    [row] = await updateReturning(db, taskTemplatesTable, and(eq(taskTemplatesTable.id, id), eq(taskTemplatesTable.tenantId, me.tenantId)), update);
  }
  if (!row) return res.status(404).json({ error: "Not found" });
  const [cntRow] = await db
    .select({ count: sql<number>`CAST(COUNT(*) AS SIGNED)` })
    .from(taskTemplateItemsTable)
    .where(eq(taskTemplateItemsTable.templateId, id));
  res.json({ ...row, itemCount: Number(cntRow?.count || 0) });
});

// DELETE /task-templates/:id
router.delete("/task-templates/:id", requireRole(["admin", "project_manager"]), async (req, res) => {
  const me = await resolveRequestUser(req);
  const id = requireParamId(req, res);
  if (!id) return;
  const [existing] = await db.select().from(taskTemplatesTable).where(eq(taskTemplatesTable.id, id)).limit(1);
  if (!assertSameTenant(res, existing, me.tenantId, "Task Template")) return;
  await db.delete(taskTemplateItemsTable).where(eq(taskTemplateItemsTable.templateId, id));
  await db.delete(taskTemplatesTable).where(and(eq(taskTemplatesTable.id, id), eq(taskTemplatesTable.tenantId, me.tenantId)));
  res.status(204).end();
});

// POST /task-templates/:id/items
router.post("/task-templates/:id/items", requireRole(["admin", "project_manager"]), async (req, res) => {
  const me = await resolveRequestUser(req);
  const templateId = requireParamId(req, res);
  if (!templateId) return;
  const [existing] = await db.select().from(taskTemplatesTable).where(eq(taskTemplatesTable.id, templateId)).limit(1);
  if (!assertSameTenant(res, existing, me.tenantId, "Task Template")) return;
  const { title, description, phase, priority, estimatedDays, sortOrder } = req.body;
  const [row] = await insertReturning(db, taskTemplateItemsTable, {
    tenantId: Number(me.tenantId) || 1,
    templateId,
    title,
    description: description ?? null,
    phase: phase ?? null,
    priority: priority ?? "medium",
    estimatedDays: estimatedDays ?? null,
    sortOrder: sortOrder ?? 0,
  });
  res.status(201).json(row);
});

// PATCH /task-templates/:id/items/:itemId
router.patch("/task-templates/:id/items/:itemId", requireRole(["admin", "project_manager"]), async (req, res) => {
  const templateId = requireParamId(req, res);
  if (!templateId) return;
  const itemId = requireParamId(req, res, "itemId");
  if (!itemId) return;
  const { title, description, phase, priority, estimatedDays, sortOrder } = req.body ?? {};
  const update: Record<string, unknown> = {};
  if (title !== undefined) update.title = title;
  if (description !== undefined) update.description = description;
  if (phase !== undefined) update.phase = phase;
  if (priority !== undefined) update.priority = priority;
  if (estimatedDays !== undefined) update.estimatedDays = estimatedDays;
  if (sortOrder !== undefined) update.sortOrder = sortOrder;

  const cond = and(eq(taskTemplateItemsTable.id, itemId), eq(taskTemplateItemsTable.templateId, templateId));
  const [row] =
    Object.keys(update).length === 0
      ? await db.select().from(taskTemplateItemsTable).where(cond).limit(1)
      : await updateReturning(db, taskTemplateItemsTable, cond, update);
  if (!row) return res.status(404).json({ error: "Not found" });
  res.json(row);
});

// DELETE /task-templates/:id/items/:itemId
router.delete("/task-templates/:id/items/:itemId", requireRole(["admin", "project_manager"]), async (req, res) => {
  const templateId = requireParamId(req, res);
  if (!templateId) return;
  const itemId = requireParamId(req, res, "itemId");
  if (!itemId) return;
  await db
    .delete(taskTemplateItemsTable)
    .where(and(eq(taskTemplateItemsTable.id, itemId), eq(taskTemplateItemsTable.templateId, templateId)));
  res.status(204).end();
});

// POST /task-templates/:id/apply
router.post("/task-templates/:id/apply", requireRole(["admin", "project_manager", "engineer"]), async (req, res) => {
  const templateId = requireParamId(req, res);
  if (!templateId) return;
  const user = await resolveRequestUser(req);
  const [tpl] = await db.select().from(taskTemplatesTable).where(eq(taskTemplatesTable.id, templateId)).limit(1);
  if (!assertSameTenant(res, tpl, user.tenantId, "Task Template")) return;
  const { projectId, startDate } = req.body;
  if (!projectId || !(await ensureProjectAccess(req, res, projectId))) return;

  const items = await db
    .select()
    .from(taskTemplateItemsTable)
    .where(eq(taskTemplateItemsTable.templateId, templateId))
    .orderBy(asc(taskTemplateItemsTable.sortOrder));

  if (items.length === 0) return res.json({ tasksCreated: 0 });

  let cursor = startDate ? new Date(startDate) : new Date();
  if (Number.isNaN(cursor.getTime())) {
    return res.status(400).json({ error: "Invalid startDate" });
  }
  const toInsert = items.map(item => {
    const taskStart = formatDate(cursor);
    const days = item.estimatedDays ?? 7;
    const taskEnd = formatDate(addDays(cursor, days));
    cursor = addDays(cursor, days);
    return {
      tenantId: Number(user.tenantId) || 1,
      projectId,
      title: item.title,
      description: item.phase ? `[${item.phase}] ${item.description ?? ""}`.trim() : (item.description ?? null),
      priority: item.priority as "high" | "medium" | "low",
      status: "todo" as const,
      progress: 0,
      startDate: taskStart,
      endDate: taskEnd,
      createdById: user?.id ?? null,
    };
  });

  await db.insert(tasksTable).values(toInsert);
  await recomputeProjectProgress(Number(projectId));
  res.json({ tasksCreated: toInsert.length });
});

export default router;
