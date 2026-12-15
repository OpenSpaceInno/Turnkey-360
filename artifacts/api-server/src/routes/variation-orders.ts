import { Router } from "express";
import { db } from "@workspace/db";
import {
  variationOrdersTable,
  variationOrderItemsTable,
  projectsTable,
  budgetItemsTable,
  usersTable,
} from "@workspace/db";
import { eq, and, desc, like } from "drizzle-orm";
import { authenticateUser, requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { ensureProjectAccess, getUserScope } from "./projects";
import { assertTransition, requireParamId } from "../lib/request-helpers";
import { emitWorkflowEvent } from "../lib/workflow-events";
import { insertReturning, updateReturning } from "../lib/db-helpers";
import { numKeys, formatTenantMoney } from "../lib/transforms";

const fVo = (r: Record<string, unknown>) =>
  numKeys(r, ["subtotal", "taxAmount", "totalAmount"]);
const fVoItem = (r: Record<string, unknown>) =>
  numKeys(r, ["quantity", "unitRate", "amount"]);

const router = Router();

// Auto-generate VO number: VO-{year}-{seq3}
async function generateVoNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const [latest] = await db
    .select({ id: variationOrdersTable.id })
    .from(variationOrdersTable)
    .orderBy(desc(variationOrdersTable.id))
    .limit(1);
  const seq = (latest?.id ?? 0) + 1;
  return `VO-${year}-${String(seq).padStart(3, "0")}`;
}

// GET /api/variation-orders?projectId=&status=
router.get("/variation-orders", authenticateUser, async (req, res): Promise<void> => {
  try {
    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    const { projectId, status } = req.query as { projectId?: string; status?: string };
    if (projectId && !isOrgWide && !visibleProjectIds?.has(Number(projectId))) {
      res.json([]);
      return;
    }
    const conditions: any[] = [eq(variationOrdersTable.tenantId, tenantId)];
    if (projectId) conditions.push(eq(variationOrdersTable.projectId, Number(projectId)));
    if (status) conditions.push(eq(variationOrdersTable.status, status));

    const query = db
      .select({
        vo: variationOrdersTable,
        projectName: projectsTable.name,
        creatorName: usersTable.name,
      })
      .from(variationOrdersTable)
      .leftJoin(projectsTable, eq(projectsTable.id, variationOrdersTable.projectId))
      .leftJoin(usersTable, eq(usersTable.id, variationOrdersTable.createdById))
      .orderBy(desc(variationOrdersTable.createdAt));

    const rowsRaw = conditions.length > 0 ? await query.where(and(...conditions)) : await query;
    const rows = isOrgWide
      ? rowsRaw
      : rowsRaw.filter((r) => visibleProjectIds?.has(Number(r.vo.projectId)));

    // Fetch items for each VO
    const result = await Promise.all(
      rows.map(async (r) => {
        const items = await db
          .select()
          .from(variationOrderItemsTable)
          .where(eq(variationOrderItemsTable.voId, r.vo.id));
        return {
          ...fVo(r.vo),
          projectName: r.projectName,
          creatorName: r.creatorName,
          items: items.map(fVoItem),
        };
      })
    );

    res.json(result);
  } catch (err: any) {
    console.error("GET /variation-orders error:", err);
    res.status(500).json({ error: "Failed to fetch variation orders" });
  }
});

// GET /api/variation-orders/:id
router.get("/variation-orders/:id", authenticateUser, async (req, res): Promise<void> => {
  try {
    const id = requireParamId(req, res);
    if (!id) return;
    const [row] = await db
      .select({
        vo: variationOrdersTable,
        projectName: projectsTable.name,
        creatorName: usersTable.name,
      })
      .from(variationOrdersTable)
      .leftJoin(projectsTable, eq(projectsTable.id, variationOrdersTable.projectId))
      .leftJoin(usersTable, eq(usersTable.id, variationOrdersTable.createdById))
      .where(eq(variationOrdersTable.id, id))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: "Variation order not found" });
      return;
    }

    if (!(await ensureProjectAccess(req, res, row.vo.projectId))) return;

    const items = await db
      .select()
      .from(variationOrderItemsTable)
      .where(eq(variationOrderItemsTable.voId, id));

    res.json({
      ...row.vo,
      projectName: row.projectName,
      creatorName: row.creatorName,
      items,
    });
  } catch (err: any) {
    console.error("GET /variation-orders/:id error:", err);
    res.status(500).json({ error: "Failed to fetch variation order" });
  }
});

// POST /api/variation-orders
router.post(
  "/variation-orders",
  authenticateUser,
  requireRole(["admin", "project_manager", "engineer", "qa_engineer"]),
  async (req, res): Promise<void> => {
  try {
    const {
      projectId,
      title,
      description,
      reason = "client_request",
      daysExtension = 0,
      scopeAdjustment,
      items = [],
    } = req.body;

    if (!projectId || !title) {
      res.status(400).json({ error: "projectId and title are required" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, projectId))) return;

    let user: any = null;
    try {
      user = await resolveRequestUser(req);
    } catch {
      user = (req as any).user;
    }

    const voNumber = await generateVoNumber();

    // Calculate item amounts and totalAmount
    let totalAmount = 0;
    const preparedItems = items.map((it: any) => {
      const qty = Number(it.quantity || 0);
      const rate = Number(it.unitRate || 0);
      const isOmission = it.itemType === "omission";
      const amount = (isOmission ? -1 : 1) * Math.abs(qty * rate);
      totalAmount += amount;
      return {
        description: it.description || "Variation Scope Item",
        itemType: it.itemType || "addition",
        quantity: String(qty),
        unit: it.unit || "Nos",
        unitRate: String(rate),
        amount: String(amount),
        boqRef: it.boqRef || null,
        remarks: it.remarks || null,
      };
    });

    const [vo] = await insertReturning(db, variationOrdersTable, {
        tenantId: Number(user?.tenantId) || 1,
        projectId: Number(projectId),
        voNumber,
        title,
        description: description || null,
        reason,
        status: "draft",
        daysExtension: Number(daysExtension) || 0,
        scopeAdjustment: scopeAdjustment || null,
        totalAmount: String(totalAmount),
        createdById: user?.id ?? null,
      });

    if (preparedItems.length > 0) {
      const itemRows = preparedItems.map((pi: any) => ({
        ...pi,
        voId: vo.id,
      }));
      await db.insert(variationOrderItemsTable).values(itemRows);
    }

    const insertedItems = await db
      .select()
      .from(variationOrderItemsTable)
      .where(eq(variationOrderItemsTable.voId, vo.id));

    const voDraftAmtStr = await formatTenantMoney(vo.totalAmount, Number(user?.tenantId) || 1);
    await emitWorkflowEvent({
      type: "vo_updated",
      projectId: vo.projectId,
      actorId: user?.id ?? null,
      targetRoles: ["project_manager"],
      entityType: "variation_order",
      entityId: vo.id,
      title: `Variation Order Drafted: ${vo.voNumber}`,
      message: `${vo.title} (${voDraftAmtStr}) drafted.`,
      link: `/projects/${vo.projectId}?tab=variations`,
      auditActivity: `Created Variation Order ${vo.voNumber}`,
      payload: { status: vo.status, voNumber: vo.voNumber },
    });

    res.status(201).json({ ...fVo(vo), items: insertedItems.map(fVoItem) });
  } catch (err: any) {
    console.error("POST /variation-orders error:", err);
    res.status(500).json({ error: "Failed to create variation order" });
  }
});

// POST /api/variation-orders/:id/submit
router.post(
  "/variation-orders/:id/submit",
  authenticateUser,
  requireRole(["admin", "project_manager", "engineer", "qa_engineer"]),
  async (req, res): Promise<void> => {
  try {
    const id = requireParamId(req, res);
    if (!id) return;
    const [existing] = await db.select().from(variationOrdersTable).where(eq(variationOrdersTable.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: "Variation order not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

    const user = await resolveRequestUser(req);
    if (!assertTransition(res, existing.status, ["draft", "rejected"], "submit variation order", user?.activeRole)) return;

    const [vo] = await updateReturning(db, variationOrdersTable, eq(variationOrdersTable.id, id), {
        status: "submitted",
        submittedAt: new Date(),
        submittedById: user?.id ?? null,
        updatedAt: new Date(),
      });

    await emitWorkflowEvent({
      type: "vo_updated",
      projectId: vo.projectId,
      actorId: user?.id ?? null,
      targetRoles: ["project_manager"],
      entityType: "variation_order",
      entityId: vo.id,
      title: `VO Submitted for PM Review: ${vo.voNumber}`,
      message: `${vo.title} requires Project Manager approval.`,
      link: `/projects/${vo.projectId}?tab=variations`,
      auditActivity: `Submitted Variation Order ${vo.voNumber}`,
      payload: { status: vo.status, voNumber: vo.voNumber },
    });

    res.json(fVo(vo));
  } catch (err: any) {
    console.error("POST /variation-orders/:id/submit error:", err);
    res.status(500).json({ error: "Failed to submit variation order" });
  }
});

// POST /api/variation-orders/:id/pm-approve
router.post(
  "/variation-orders/:id/pm-approve",
  authenticateUser,
  requireRole(["admin", "project_manager"]),
  async (req, res): Promise<void> => {
  try {
    const id = requireParamId(req, res);
    if (!id) return;
    const [existing] = await db.select().from(variationOrdersTable).where(eq(variationOrdersTable.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: "Variation order not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

    const user = await resolveRequestUser(req);
    if (!assertTransition(res, existing.status, ["submitted", "draft"], "PM-approve variation order", user?.activeRole)) return;

    const [vo] = await updateReturning(db, variationOrdersTable, eq(variationOrdersTable.id, id), {
        status: "pm_approved",
        pmApprovedAt: new Date(),
        pmApprovedById: user?.id ?? null,
        updatedAt: new Date(),
      });

    await emitWorkflowEvent({
      type: "vo_updated",
      projectId: vo.projectId,
      actorId: user?.id ?? null,
      targetRoles: ["viewer", "accountant"],
      targetUserIds: [existing.createdById],
      entityType: "variation_order",
      entityId: vo.id,
      title: `VO PM-Approved: ${vo.voNumber}`,
      message: `${vo.title} approved by PM and awaiting client sign-off.`,
      link: `/projects/${vo.projectId}?tab=client-portal`,
      auditActivity: `PM-approved Variation Order ${vo.voNumber}`,
      payload: { status: vo.status, voNumber: vo.voNumber },
    });

    res.json(fVo(vo));
  } catch (err: any) {
    console.error("POST /variation-orders/:id/pm-approve error:", err);
    res.status(500).json({ error: "Failed to PM-approve variation order" });
  }
});

// POST /api/variation-orders/:id/client-approve
// Automatically expands project budget, contract value & schedule end date transactionally
router.post(
  "/variation-orders/:id/client-approve",
  authenticateUser,
  requireRole(["admin", "viewer", "project_manager"]),
  async (req, res): Promise<void> => {
  try {
    const id = requireParamId(req, res);
    if (!id) return;
    const [existing] = await db.select().from(variationOrdersTable).where(eq(variationOrdersTable.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: "Variation order not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;
    if (existing.status === "client_approved") {
      res.json({ ...existing, budgetAdjusted: false, alreadyApproved: true });
      return;
    }

    const user = await resolveRequestUser(req);
    if (!assertTransition(res, existing.status, ["pm_approved"], "client-approve variation order", user?.activeRole, false)) return;

    const { clientApprovedByName = user?.name || "Client Representative", clientRemarks } = req.body ?? {};
    const voAmount = Number(existing.totalAmount || 0);
    const daysExt = Number(existing.daysExtension || 0);

    const vo = await db.transaction(async (tx: any) => {
      const [updatedVo] = await updateReturning(tx, variationOrdersTable, eq(variationOrdersTable.id, id), {
          status: "client_approved",
          clientApprovedAt: new Date(),
          clientApprovedByName,
          clientRemarks: clientRemarks || null,
          updatedAt: new Date(),
        });

      await tx.insert(budgetItemsTable).values({
        tenantId: Number(user?.tenantId) || 1,
        projectId: updatedVo.projectId,
        costCode: `VO-${updatedVo.voNumber}`,
        description: `Variation Order: ${updatedVo.title}`,
        budgeted: String(voAmount),
        actual: "0.00",
        committed: "0.00",
      });

      const [project] = await tx
        .select()
        .from(projectsTable)
        .where(eq(projectsTable.id, updatedVo.projectId))
        .limit(1);

      if (project) {
        const projUpdate: Record<string, unknown> = {
          budget: String(Math.max(0, Number(project.budget || 0) + voAmount)),
          contractValue: String(Math.max(0, Number(project.contractValue || project.budget || 0) + voAmount)),
          approvedBudget: String(Math.max(0, Number(project.approvedBudget || project.budget || 0) + voAmount)),
          updatedAt: new Date(),
        };
        if (daysExt > 0 && project.endDate) {
          const dt = new Date(project.endDate);
          if (!Number.isNaN(dt.getTime())) {
            dt.setDate(dt.getDate() + daysExt);
            projUpdate.endDate = dt.toISOString().slice(0, 10);
          }
        }
        await tx.update(projectsTable).set(projUpdate).where(eq(projectsTable.id, project.id));
      }

      return updatedVo;
    });

    const voAmtStr = await formatTenantMoney(voAmount, Number(user?.tenantId) || 1);
    await emitWorkflowEvent({
      type: "vo_updated",
      projectId: vo.projectId,
      actorId: user?.id ?? null,
      targetRoles: ["project_manager", "accountant"],
      targetUserIds: [existing.createdById],
      entityType: "variation_order",
      entityId: vo.id,
      title: `VO Client-Approved: ${vo.voNumber}`,
      message: `${vo.title} (+${voAmtStr}${daysExt > 0 ? `, +${daysExt}d` : ""}) synced to contract budget.`,
      link: `/projects/${vo.projectId}?tab=variations`,
      auditActivity: `Client-approved Variation Order ${vo.voNumber}`,
      payload: { status: vo.status, voNumber: vo.voNumber, voAmount, daysExtension: daysExt },
    });

    res.json({
      ...vo,
      budgetAdjusted: true,
      addedToContractValue: voAmount,
    });
  } catch (err: any) {
    console.error("POST /variation-orders/:id/client-approve error:", err);
    res.status(500).json({ error: "Failed to client-approve variation order" });
  }
});

// POST /api/variation-orders/:id/reject
router.post(
  "/variation-orders/:id/reject",
  authenticateUser,
  requireRole(["admin", "project_manager", "viewer"]),
  async (req, res): Promise<void> => {
  try {
    const id = requireParamId(req, res);
    if (!id) return;
    const [existing] = await db.select().from(variationOrdersTable).where(eq(variationOrdersTable.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: "Variation order not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

    const user = await resolveRequestUser(req);
    if (!assertTransition(res, existing.status, ["submitted", "pm_approved", "draft"], "reject variation order", user?.activeRole)) return;

    const { rejectionReason = "Rejected by Project Authority" } = req.body;

    const [vo] = await updateReturning(db, variationOrdersTable, eq(variationOrdersTable.id, id), {
        status: "rejected",
        rejectionReason,
        updatedAt: new Date(),
      });

    await emitWorkflowEvent({
      type: "vo_updated",
      projectId: vo.projectId,
      actorId: user?.id ?? null,
      targetRoles: ["project_manager", "engineer"],
      targetUserIds: [existing.createdById],
      entityType: "variation_order",
      entityId: vo.id,
      title: `VO Rejected: ${vo.voNumber}`,
      message: `${vo.title} rejected: ${rejectionReason}`,
      link: `/projects/${vo.projectId}?tab=variations`,
      auditActivity: `Rejected Variation Order ${vo.voNumber}`,
      payload: { status: vo.status, voNumber: vo.voNumber, rejectionReason },
    });

    res.json(fVo(vo));
  } catch (err: any) {
    console.error("POST /variation-orders/:id/reject error:", err);
    res.status(500).json({ error: "Failed to reject variation order" });
  }
});

export default router;
