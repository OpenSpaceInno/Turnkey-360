import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq } from "drizzle-orm";
import { db, workshopProductionOrdersTable, projectsTable } from "@workspace/db";
import { requirePermission, resolveRequestUser } from "../lib/auth-middleware";
import { insertReturning, updateReturning, deleteReturning } from "../lib/db-helpers";
import { assertSameTenant, requireParamId, toDateOnlyOrNull } from "../lib/request-helpers";
import { emitWorkflowEvent } from "../lib/workflow-events";
import { ensureProjectAccess } from "./projects";

const router: IRouter = Router();

router.get("/workshop/orders", async (req: Request, res: Response): Promise<void> => {
  const me = await resolveRequestUser(req);
  const tenantId = Number(me.tenantId) || 1;
  const projectId = req.query.projectId ? Number(req.query.projectId) : null;
  if (projectId && !(await ensureProjectAccess(req, res, projectId))) return;

  const cond = projectId
    ? and(
        eq(workshopProductionOrdersTable.tenantId, tenantId),
        eq(workshopProductionOrdersTable.projectId, projectId),
      )
    : eq(workshopProductionOrdersTable.tenantId, tenantId);

  const rows = await db
    .select({
      order: workshopProductionOrdersTable,
      projectName: projectsTable.name,
    })
    .from(workshopProductionOrdersTable)
    .leftJoin(projectsTable, eq(projectsTable.id, workshopProductionOrdersTable.projectId))
    .where(cond)
    .orderBy(desc(workshopProductionOrdersTable.id));

  res.json(
    rows.map((r) => ({
      ...r.order,
      projectName: r.projectName || `Project #${r.order.projectId}`,
    })),
  );
});

router.post(
  "/workshop/orders",
  requirePermission(["workshop:manage", "projects:manage"], ["admin", "project_manager", "engineer", "supervisor", "storekeeper"]),
  async (req: Request, res: Response): Promise<void> => {
    const me = await resolveRequestUser(req);
    const tenantId = Number(me.tenantId) || 1;
    const b = req.body || {};
    if (!b.projectId || !b.title) {
      res.status(400).json({ error: "projectId and title are required" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, b.projectId))) return;

    const orderNumber = String(b.orderNumber || `WPO-${Date.now().toString().slice(-6)}`);
    const [created] = await insertReturning(db, workshopProductionOrdersTable, {
      tenantId,
      projectId: Number(b.projectId),
      orderNumber,
      title: String(b.title).trim(),
      unitType: String(b.unitType || "modular_cabinet"),
      quantity: Math.max(1, Number(b.quantity) || 1),
      materialSpec: b.materialSpec ? String(b.materialSpec) : null,
      finishSpec: b.finishSpec ? String(b.finishSpec) : null,
      bomItemsJson: Array.isArray(b.bomItems) ? b.bomItems : Array.isArray(b.bomItemsJson) ? b.bomItemsJson : [],
      status: String(b.status || "queued"),
      assignedToId: b.assignedToId ? Number(b.assignedToId) : null,
      dueDate: toDateOnlyOrNull(b.dueDate),
      notes: b.notes ? String(b.notes) : null,
    });

    await emitWorkflowEvent({
      type: "workshop_updated",
      tenantId,
      projectId: created.projectId,
      actorId: me.id,
      targetRoles: ["admin", "project_manager", "engineer", "storekeeper"],
      entityType: "workshop_order",
      entityId: created.id,
      title: `Workshop Order Queued: ${created.orderNumber}`,
      message: `${created.title} (Qty ${created.quantity}) added to fabrication queue.`,
      link: `/workshop`,
      auditActivity: `Created workshop order ${created.orderNumber}`,
      payload: { id: created.id, status: created.status },
    });

    res.status(201).json(created);
  },
);

router.patch(
  "/workshop/orders/:id",
  requirePermission(["workshop:manage", "quality:inspect"], ["admin", "project_manager", "engineer", "supervisor", "qa_engineer", "storekeeper"]),
  async (req: Request, res: Response): Promise<void> => {
    const me = await resolveRequestUser(req);
    const id = requireParamId(req, res);
    if (id === null) return;

    const [existing] = await db
      .select()
      .from(workshopProductionOrdersTable)
      .where(eq(workshopProductionOrdersTable.id, id))
      .limit(1);
    if (!assertSameTenant(res, existing, me.tenantId, "Workshop Order")) return;

    const b = req.body || {};
    const updates: Record<string, any> = {};
    for (const k of ["title", "unitType", "materialSpec", "finishSpec", "status", "notes"]) {
      if (b[k] !== undefined) updates[k] = b[k];
    }
    if (b.quantity !== undefined) updates.quantity = Math.max(1, Number(b.quantity) || 1);
    if (b.assignedToId !== undefined) updates.assignedToId = b.assignedToId ? Number(b.assignedToId) : null;
    if (b.dueDate !== undefined) updates.dueDate = toDateOnlyOrNull(b.dueDate);
    if (Array.isArray(b.bomItems) || Array.isArray(b.bomItemsJson)) {
      updates.bomItemsJson = Array.isArray(b.bomItems) ? b.bomItems : b.bomItemsJson;
    }
    if (b.status === "dispatched" && !existing.dispatchedAt) {
      updates.dispatchedAt = new Date();
    }

    if (Object.keys(updates).length === 0) {
      res.json(existing);
      return;
    }

    const [updated] = await updateReturning(
      db,
      workshopProductionOrdersTable,
      and(eq(workshopProductionOrdersTable.id, id), eq(workshopProductionOrdersTable.tenantId, me.tenantId)),
      updates,
    );
    await emitWorkflowEvent({
      type: "workshop_updated",
      tenantId: me.tenantId,
      projectId: existing.projectId,
      actorId: me.id,
      targetRoles: ["admin", "project_manager", "engineer", "storekeeper"],
      entityType: "workshop_order",
      entityId: id,
      title: b.status ? `Workshop Order ${String(b.status).toUpperCase()}: ${existing.orderNumber}` : undefined,
      message: b.status ? `${existing.title} moved to ${String(b.status).replace(/_/g, " ")}.` : undefined,
      link: `/workshop`,
      auditActivity: `Updated workshop order ${existing.orderNumber}`,
      payload: { id, status: updated?.status || existing.status },
    });
    res.json(updated);
  },
);

router.delete(
  "/workshop/orders/:id",
  requirePermission(["workshop:manage"], ["admin", "project_manager"]),
  async (req: Request, res: Response): Promise<void> => {
    const me = await resolveRequestUser(req);
    const id = requireParamId(req, res);
    if (id === null) return;

    const [existing] = await db
      .select()
      .from(workshopProductionOrdersTable)
      .where(eq(workshopProductionOrdersTable.id, id))
      .limit(1);
    if (!assertSameTenant(res, existing, me.tenantId, "Workshop Order")) return;

    await deleteReturning(
      db,
      workshopProductionOrdersTable,
      and(eq(workshopProductionOrdersTable.id, id), eq(workshopProductionOrdersTable.tenantId, me.tenantId)),
    );
    res.sendStatus(204);
  },
);

export default router;
