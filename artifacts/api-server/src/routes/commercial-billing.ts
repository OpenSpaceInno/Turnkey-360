import { Router, Request, Response } from "express";
import { eq, desc, and, sql } from "drizzle-orm";
import {
  db,
  subcontractorWorkOrdersTable,
  subcontractorWorkOrderItemsTable,
  retentionRecordsTable,
  raBillsTable,
  invoicesTable,
  projectsTable,
  vendorsTable,
  usersTable,
  variationOrdersTable,
} from "@workspace/db";
import { authenticateUser, requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { ensureProjectAccess, getUserScope } from "./projects";
import { assertTransition, parsePositiveIntId, requireParamId } from "../lib/request-helpers";
import { emitWorkflowEvent } from "../lib/workflow-events";
import { insertReturning, updateReturning } from "../lib/db-helpers";
import { formatTenantMoney } from "../lib/transforms";
import { sendRouteError } from "../lib/error-handler";

const router = Router();

router.use("/commercial-billing", authenticateUser, async (req, res, next) => {
  const pid = (req.query.projectId as string) || req.body?.projectId;
  if (pid && !(await ensureProjectAccess(req, res, pid))) return;
  next();
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. SUBCONTRACTOR WORK ORDERS (WO) LIFECYCLE
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/commercial-billing/work-orders?projectId=...
router.get("/commercial-billing/work-orders", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    let projectId: number | undefined;
    if (req.query.projectId !== undefined && req.query.projectId !== "") {
      const parsed = parsePositiveIntId(req.query.projectId);
      if (!parsed) {
        res.status(400).json({ error: "Invalid projectId" });
        return;
      }
      projectId = parsed;
    }

    let query = db
      .select({
        wo: subcontractorWorkOrdersTable,
        vendorName: vendorsTable.name,
        vendorCategory: vendorsTable.category,
        creatorName: usersTable.name,
      })
      .from(subcontractorWorkOrdersTable)
      .leftJoin(vendorsTable, eq(vendorsTable.id, subcontractorWorkOrdersTable.vendorId))
      .leftJoin(usersTable, eq(usersTable.id, subcontractorWorkOrdersTable.createdById));

    const wosRaw = projectId
      ? await query
          .where(and(eq(subcontractorWorkOrdersTable.tenantId, tenantId), eq(subcontractorWorkOrdersTable.projectId, projectId)))
          .orderBy(desc(subcontractorWorkOrdersTable.id))
      : await query
          .where(eq(subcontractorWorkOrdersTable.tenantId, tenantId))
          .orderBy(desc(subcontractorWorkOrdersTable.id));
    const wos = isOrgWide
      ? wosRaw
      : wosRaw.filter((row) => visibleProjectIds?.has(Number(row.wo.projectId)));

    // Fetch items for each WO
    const result: any[] = [];
    for (const row of wos) {
      const items = await db
        .select()
        .from(subcontractorWorkOrderItemsTable)
        .where(eq(subcontractorWorkOrderItemsTable.woId, row.wo.id));

      result.push({
        ...row.wo,
        vendorName: row.vendorName || "Specialist Subcontractor Agency",
        vendorCategory: row.vendorCategory || "Subcontractor",
        creatorName: row.creatorName || "Commercial QS Lead",
        itemsCount: items.length,
        items,
      });
    }

    res.json(result);
  } catch (err: any) {
    console.error("GET /commercial-billing/work-orders error:", err);
    res.status(500).json({ error: "Failed to fetch subcontractor work orders" });
  }
});

// GET /api/commercial-billing/work-orders/:id - Single WO Detail
router.get("/commercial-billing/work-orders/:id", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid work order id" });
      return;
    }
    const [wo] = await db
      .select({
        wo: subcontractorWorkOrdersTable,
        vendorName: vendorsTable.name,
        vendorCategory: vendorsTable.category,
        creatorName: usersTable.name,
      })
      .from(subcontractorWorkOrdersTable)
      .leftJoin(vendorsTable, eq(vendorsTable.id, subcontractorWorkOrdersTable.vendorId))
      .leftJoin(usersTable, eq(usersTable.id, subcontractorWorkOrdersTable.createdById))
      .where(eq(subcontractorWorkOrdersTable.id, id))
      .limit(1);

    if (!wo) {
      res.status(404).json({ error: "Work order not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, wo.wo.projectId))) return;

    const items = await db
      .select()
      .from(subcontractorWorkOrderItemsTable)
      .where(eq(subcontractorWorkOrderItemsTable.woId, id));

    res.json({
      ...wo.wo,
      vendorName: wo.vendorName || "Specialist Subcontractor Agency",
      vendorCategory: wo.vendorCategory || "Subcontractor",
      vendorGst: "",
      creatorName: wo.creatorName || "Commercial QS Lead",
      items,
    });
  } catch (err: any) {
    console.error("GET /commercial-billing/work-orders/:id error:", err);
    res.status(500).json({ error: "Failed to retrieve work order details" });
  }
});

// POST /api/commercial-billing/work-orders - Create formal Work Order with line items
router.post(
  "/commercial-billing/work-orders",
  authenticateUser,
  requireRole(["admin", "project_manager", "accountant", "procurement_officer"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await resolveRequestUser(req);
    const {
      projectId,
      trade = "Civil",
      title,
      scopeOfWork,
      vendorId,
      subcontractorId,
      retentionPercent = 5.0,
      tdsRatePercent = 2.0,
      mobilizationAdvance = 0,
      startDate,
      endDate,
      termsAndConditions,
      items = [],
    } = req.body;

    if (!projectId || !title) {
      res.status(400).json({ error: "projectId and title are required" });
      return;
    }

    // Auto-generate WO Number using MAX(id)
    const [latestWo] = await db
      .select({ id: subcontractorWorkOrdersTable.id })
      .from(subcontractorWorkOrdersTable)
      .orderBy(desc(subcontractorWorkOrdersTable.id))
      .limit(1);
    const woNumber = `WO-${new Date().getFullYear()}-${String((latestWo?.id ?? 0) + 1).padStart(3, "0")}`;

    // Calculate total contract amount from items
    let contractAmount = 0;
    for (const it of items) {
      const lineTotal = Number(it.quantity || 0) * Number(it.unitRate || 0);
      contractAmount += lineTotal;
    }

    const [created] = await insertReturning(db, subcontractorWorkOrdersTable, {
        tenantId: Number(user?.tenantId) || 1,
        woNumber,
        projectId: Number(projectId),
        trade,
        title: title.trim(),
        scopeOfWork: scopeOfWork || null,
        vendorId: vendorId ? Number(vendorId) : null,
        subcontractorId: subcontractorId ? Number(subcontractorId) : null,
        contractAmount: String(contractAmount || req.body.contractAmount || 0),
        retentionPercent: String(retentionPercent),
        tdsRatePercent: String(tdsRatePercent),
        mobilizationAdvance: String(mobilizationAdvance),
        startDate: startDate || new Date().toISOString().slice(0, 10),
        endDate: endDate || null,
        status: "draft",
        termsAndConditions:
          termsAndConditions ||
          "1. Security retention withheld per agreement until completion / DLP closure.\n2. Applicable statutory tax & withholding deducted on progressive payments.\n3. Defective deliverables or workmanship rectified at vendor expense within 48h notice.",
        createdById: user?.id || null,
      });

    // Insert line items
    const insertedItems: any[] = [];
    if (Array.isArray(items) && items.length > 0) {
      for (const it of items) {
        const qty = Number(it.quantity || 1);
        const rate = Number(it.unitRate || 0);
        const amount = qty * rate;
        const [inserted] = await insertReturning(db, subcontractorWorkOrderItemsTable, {
            woId: created.id,
            boqItemId: it.boqItemId ? Number(it.boqItemId) : null,
            itemCode: it.itemCode || `ITEM-${insertedItems.length + 1}`,
            description: it.description || "Work execution item",
            quantity: String(qty),
            unit: it.unit || "sqft",
            unitRate: String(rate),
            totalAmount: String(amount),
            remarks: it.remarks || null,
          });
        insertedItems.push(inserted);
      }
    }

    await emitWorkflowEvent({
      type: "work_order_updated",
      projectId: created.projectId,
      actorId: user?.id ?? null,
      targetRoles: ["subcontractor", "project_manager"],
      targetUserIds: [created.subcontractorId],
      entityType: "work_order",
      entityId: created.id,
      title: `Work Order Drafted: ${created.woNumber}`,
      message: `${created.title} (${created.trade}) created.`,
      link: `/projects/${created.projectId}?tab=commercial-billing`,
      auditActivity: `Created Subcontractor Work Order ${created.woNumber}`,
      payload: { status: created.status, woNumber: created.woNumber },
    });

    res.status(201).json({
      ...created,
      items: insertedItems,
    });
  } catch (err: any) {
    sendRouteError(res, err, "POST /commercial-billing/work-orders", "Failed to create work order");
  }
});

// PATCH /api/commercial-billing/work-orders/:id/status - Status transitions
router.patch(
  "/commercial-billing/work-orders/:id/status",
  authenticateUser,
  requireRole(["admin", "project_manager", "accountant", "subcontractor"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const id = requireParamId(req, res);
    if (!id) return;
    const [existing] = await db
      .select()
      .from(subcontractorWorkOrdersTable)
      .where(eq(subcontractorWorkOrdersTable.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: "Work order not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

    const user = await resolveRequestUser(req);
    const role = user?.activeRole || "viewer";
    const { status } = req.body; // draft, issued, accepted, active, completed, terminated

    if (!["draft", "issued", "accepted", "active", "completed", "terminated"].includes(status)) {
      res.status(400).json({ error: "Invalid work order status" });
      return;
    }

    if (role === "subcontractor" && status !== "accepted") {
      res.status(403).json({ error: "Subcontractors may only accept issued work orders." });
      return;
    }

    const allowedPrevMap: Record<string, string[]> = {
      draft: [],
      issued: ["draft"],
      accepted: ["issued"],
      active: ["accepted", "issued"],
      completed: ["active", "accepted"],
      terminated: ["draft", "issued", "accepted", "active"],
    };
    if (allowedPrevMap[status] && !assertTransition(res, existing.status, allowedPrevMap[status], `set work order to ${status}`, role)) {
      return;
    }

    const updates: any = {
      status,
      updatedAt: new Date(),
    };

    if (status === "issued") {
      updates.issuedAt = new Date();
      updates.approvedById = user?.id ?? null;
    } else if (status === "accepted") {
      updates.acceptedAt = new Date();
    } else if (status === "completed") {
      updates.completedAt = new Date();
    } else if (status === "terminated") {
      updates.terminatedAt = new Date();
    }

    const [updated] = await updateReturning(db, subcontractorWorkOrdersTable, eq(subcontractorWorkOrdersTable.id, id), updates);

    if (!updated) {
      res.status(404).json({ error: "Work order not found" });
      return;
    }

    await emitWorkflowEvent({
      type: "work_order_updated",
      projectId: updated.projectId,
      actorId: user?.id ?? null,
      targetRoles: status === "issued" ? ["subcontractor"] : ["project_manager", "accountant"],
      targetUserIds: [updated.subcontractorId, updated.createdById],
      entityType: "work_order",
      entityId: updated.id,
      title: `Work Order ${updated.status.toUpperCase()}: ${updated.woNumber}`,
      message: `${updated.title} moved to ${updated.status}.`,
      link: `/projects/${updated.projectId}?tab=commercial-billing`,
      auditActivity: `Updated Work Order ${updated.woNumber} -> ${updated.status}`,
      payload: { status: updated.status, woNumber: updated.woNumber },
    });

    res.json(updated);
  } catch (err: any) {
    console.error("PATCH /commercial-billing/work-orders/:id/status error:", err);
    res.status(500).json({ error: "Failed to update work order status" });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. INTERIM PAYMENT CERTIFICATE (IPC) & PROGRESSIVE ABSTRACT SHEET (MB-04)
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/commercial-billing/ipc/:raBillId - Detailed CPWD/FIDIC Interim Payment Certificate
router.get("/commercial-billing/ipc/:raBillId", authenticateUser, requireRole(["admin", "project_manager", "accountant", "viewer"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const raBillId = Number(req.params.raBillId);
    if (!Number.isInteger(raBillId) || raBillId <= 0) {
      res.status(400).json({ error: "Invalid raBillId" });
      return;
    }

    const [bill] = await db
      .select()
      .from(raBillsTable)
      .where(eq(raBillsTable.id, raBillId))
      .limit(1);

    if (!bill) {
      res.status(404).json({ error: "RA Bill not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, bill.projectId))) return;

    const [project] = await db
      .select()
      .from(projectsTable)
      .where(eq(projectsTable.id, bill.projectId))
      .limit(1);

    // Calculate variations
    const vos = await db
      .select()
      .from(variationOrdersTable)
      .where(
        and(
          eq(variationOrdersTable.projectId, bill.projectId),
          eq(variationOrdersTable.status, "client_approved")
        )
      );
    const approvedVariationsTotal = vos.reduce((sum, v) => sum + Number(v.totalAmount || 0), 0);

    // projectsTable.contractValue already includes client-approved variation orders (incremented on approval)
    const revisedContract = Number(project?.contractValue || project?.budget || 0);
    const originalContract = Math.max(0, revisedContract - approvedVariationsTotal);

    // Prior certified/approved bills for this project
    const rawPriorBills = await db
      .select()
      .from(raBillsTable)
      .where(
        and(
          eq(raBillsTable.projectId, bill.projectId),
          sql`${raBillsTable.id} < ${raBillId}`
        )
      );
    const priorBills = rawPriorBills.filter(
      (b) => !["draft", "revision_requested", "rejected"].includes(String(b.status || ""))
    );

    const previousGrossCertified = priorBills.reduce((sum, b) => sum + Number(b.grossAmount || b.amount || 0), 0);
    const currentGross = Number(bill.grossAmount || bill.amount || 0);
    const cumulativeGrossToDate = previousGrossCertified + currentGross;

    // Deductions (guard against explicit 0 values being treated as falsy)
    const retentionRate =
      bill.retentionPercent !== null && bill.retentionPercent !== undefined && bill.retentionPercent !== ""
        ? Number(bill.retentionPercent)
        : 5.0;
    const currentRetention =
      bill.retentionAmount !== null && bill.retentionAmount !== undefined && bill.retentionAmount !== ""
        ? Number(bill.retentionAmount)
        : (currentGross * retentionRate) / 100;
    const previousRetention = priorBills.reduce((sum, b) => sum + Number(b.retentionAmount || 0), 0);
    const cumulativeRetentionToDate = previousRetention + currentRetention;

    const currentAdvanceRecovery =
      bill.advanceDeduction !== null && bill.advanceDeduction !== undefined && bill.advanceDeduction !== ""
        ? Number(bill.advanceDeduction)
        : 0;
    const previousAdvanceRecovery = priorBills.reduce((sum, b) => sum + Number(b.advanceDeduction || 0), 0);
    const cumulativeAdvanceRecoveryToDate = previousAdvanceRecovery + currentAdvanceRecovery;

    const tdsRate = 2.0; // Section 194C 2%
    const currentTds = (currentGross * tdsRate) / 100;

    const labourCessRate = 1.0; // BOCW 1%
    const currentLabourCess = (currentGross * labourCessRate) / 100;

    const totalDeductionsCurrent = currentRetention + currentAdvanceRecovery + currentTds + currentLabourCess;
    const netPayableCurrent = Math.max(0, currentGross - totalDeductionsCurrent);

    const previousNetPaid = priorBills.reduce((sum, b) => sum + Number(b.netBillableAmount || b.amount || 0), 0);
    const cumulativeNetToDate = previousNetPaid + netPayableCurrent;

    res.json({
      certificateNumber: `IPC-${bill.billNumber}`,
      billId: bill.id,
      billNumber: bill.billNumber,
      projectId: project?.id,
      projectName: project?.name,
      clientName: project?.clientName,
      status: bill.status,
      workCompletionPercent: bill.workCompletionPercent || 0,
      contractSummary: {
        originalContractValue: originalContract,
        approvedVariationsTotal,
        revisedContractValue: revisedContract,
      },
      abstractProgressive: {
        previousGrossCertified,
        currentGrossCertified: currentGross,
        cumulativeGrossToDate,
      },
      deductions: {
        retentionRatePercent: retentionRate,
        currentRetentionWithheld: currentRetention,
        cumulativeRetentionToDate,
        advanceRecoveryRatePercent: currentGross > 0 ? Number(((currentAdvanceRecovery / currentGross) * 100).toFixed(2)) : 0,
        currentAdvanceRecovery,
        cumulativeAdvanceRecoveryToDate,
        tdsRatePercent: tdsRate,
        currentTdsWithheld: currentTds,
        labourCessPercent: labourCessRate,
        currentLabourCessWithheld: currentLabourCess,
        totalCurrentDeductions: totalDeductionsCurrent,
      },
      netCertifiedPayable: {
        previousNetCertified: previousNetPaid,
        currentNetCertifiedPayable: netPayableCurrent,
        cumulativeNetToDate,
      },
      signoffs: {
        qsVerified: bill.verifiedAt ? true : false,
        qsVerifiedAt: bill.verifiedAt,
        pmApproved: bill.pmApprovedAt ? true : false,
        pmApprovedAt: bill.pmApprovedAt,
        clientCertified: ["paid", "client_approved", "invoiced"].includes(String(bill.status)),
      },
    });
  } catch (err: any) {
    console.error("GET /commercial-billing/ipc/:raBillId error:", err);
    res.status(500).json({ error: "Failed to compile Interim Payment Certificate" });
  }
});

// POST /api/commercial-billing/ipc/:raBillId/certify - Step certification
router.post(
  "/commercial-billing/ipc/:raBillId/certify",
  authenticateUser,
  requireRole(["admin", "project_manager", "accountant", "viewer"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await resolveRequestUser(req);
    const role = user?.activeRole || "viewer";
    const raBillId = requireParamId(req, res, "raBillId");
    if (!raBillId) return;
    const { action, remarks } = req.body; // pm_approve | client_certify | payment_release

    if (!["pm_approve", "client_certify", "payment_release"].includes(action)) {
      res.status(400).json({ error: "Invalid certification action" });
      return;
    }

    const [bill] = await db.select().from(raBillsTable).where(eq(raBillsTable.id, raBillId)).limit(1);
    if (!bill) {
      res.status(404).json({ error: "RA bill not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, bill.projectId))) return;

    if (action === "pm_approve" && !["admin", "project_manager"].includes(role)) {
      res.status(403).json({ error: "Only Project Managers or Admins can PM-approve an IPC." });
      return;
    }
    if (action === "client_certify" && !["admin", "viewer", "project_manager"].includes(role)) {
      res.status(403).json({ error: "Only Client Representatives, PMs, or Admins can certify an IPC." });
      return;
    }
    if (action === "payment_release" && !["admin", "accountant", "project_manager"].includes(role)) {
      res.status(403).json({ error: "Only Accountants, PMs, or Admins can release IPC payment." });
      return;
    }

    const updates: any = {
      updatedAt: new Date(),
    };

    if (action === "pm_approve") {
      if (!assertTransition(res, bill.status, ["draft", "submitted", "verified", "revision_requested"], "PM-approve IPC", role)) return;
      updates.pmApprovedById = user?.id || null;
      updates.pmApprovedAt = new Date();
      updates.status = "pm_approved";
    } else if (action === "client_certify") {
      if (!assertTransition(res, bill.status, ["pm_approved", "approved"], "client-certify IPC", role)) return;
      updates.status = "client_approved";
      updates.clientCertifiedAt = new Date();
      updates.revisionRemarks = remarks || "Client QS Verified and Certified for payment";

      // Auto-record retention record if not already recorded
      const [existingRetention] = await db
        .select({ id: retentionRecordsTable.id })
        .from(retentionRecordsTable)
        .where(eq(retentionRecordsTable.raBillId, bill.id))
        .limit(1);
      const retentionAmt = Number(bill.retentionAmount || (Number(bill.amount) * 5) / 100);
      if (!existingRetention && retentionAmt > 0) {
        const today = new Date().toISOString().slice(0, 10);
        const maturity = new Date();
        maturity.setMonth(maturity.getMonth() + 12);

        await db.insert(retentionRecordsTable).values({
          tenantId: Number(user?.tenantId) || Number((bill as any).tenantId) || 1,
          projectId: bill.projectId,
          entityType: "client",
          raBillId: bill.id,
          billNumber: bill.billNumber,
          grossBillAmount: String(bill.amount),
          retentionPercent: String(bill.retentionPercent || "5.00"),
          retentionAmount: String(retentionAmt),
          withheldDate: today,
          dlpMonths: 12,
          maturityDate: maturity.toISOString().slice(0, 10),
          releaseStage: "stage_1_handover",
          status: "withheld",
          notes: `5% Contractual retention withheld against ${bill.billNumber}`,
        });
      }
    } else if (action === "payment_release") {
      if (!assertTransition(res, bill.status, ["client_approved", "invoiced"], "release IPC payment", role)) return;
      updates.status = "paid";
      updates.paidAt = new Date();
      // Ensure retention record exists if payment is released straight from invoiced status
      const [existingRet] = await db
        .select({ id: retentionRecordsTable.id })
        .from(retentionRecordsTable)
        .where(eq(retentionRecordsTable.raBillId, bill.id))
        .limit(1);
      const retAmt = Number(bill.retentionAmount || (Number(bill.amount) * 5) / 100);
      if (!existingRet && retAmt > 0) {
        const today = new Date().toISOString().slice(0, 10);
        const maturity = new Date();
        maturity.setMonth(maturity.getMonth() + 12);
        await db.insert(retentionRecordsTable).values({
          tenantId: Number(user?.tenantId) || Number((bill as any).tenantId) || 1,
          projectId: bill.projectId,
          entityType: "client",
          raBillId: bill.id,
          billNumber: bill.billNumber,
          grossBillAmount: String(bill.amount),
          retentionPercent: String(bill.retentionPercent || "5.00"),
          retentionAmount: String(retAmt),
          withheldDate: today,
          dlpMonths: 12,
          maturityDate: maturity.toISOString().slice(0, 10),
          releaseStage: "stage_1_handover",
          status: "withheld",
          notes: `5% Contractual retention withheld against ${bill.billNumber}`,
        });
      }
    }

    const [updated] = await updateReturning(db, raBillsTable, eq(raBillsTable.id, raBillId), updates);

    if (action === "payment_release" && updated) {
      await db
        .update(invoicesTable)
        .set({
          status: "paid",
          paymentDate: new Date().toISOString().slice(0, 10),
          netReceivedAmount: String(updated.netBillableAmount || updated.amount || 0),
          reconciled: true,
          reconciledAt: new Date(),
        })
        .where(eq(invoicesTable.raBillId, updated.id));
    }

    await emitWorkflowEvent({
      type: "ra_bill_updated",
      projectId: updated.projectId,
      actorId: user?.id ?? null,
      targetRoles:
        action === "pm_approve"
          ? ["viewer", "accountant"]
          : action === "client_certify"
            ? ["accountant", "project_manager"]
            : ["project_manager", "subcontractor"],
      targetUserIds: [bill.createdById],
      entityType: "ra_bill",
      entityId: updated.id,
      title: `IPC ${action.replace(/_/g, " ").toUpperCase()}: ${updated.billNumber}`,
      message: `${updated.billNumber} transitioned to ${updated.status}.`,
      link: `/projects/${updated.projectId}?tab=commercial-billing`,
      auditActivity: `IPC ${action} on ${updated.billNumber}`,
      payload: { status: updated.status, action, billNumber: updated.billNumber },
    });

    res.json(updated);
  } catch (err: any) {
    console.error("POST /commercial-billing/ipc/:raBillId/certify error:", err);
    res.status(500).json({ error: "Failed to update IPC certification status" });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. RETENTION MONEY REGISTER (CLIENT & SUBCONTRACTOR)
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/commercial-billing/retention?projectId=...
router.get("/commercial-billing/retention", authenticateUser, requireRole(["admin", "project_manager", "accountant"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    let projectId: number | undefined;
    if (req.query.projectId !== undefined && req.query.projectId !== "") {
      const parsed = parsePositiveIntId(req.query.projectId);
      if (!parsed) {
        res.status(400).json({ error: "Invalid projectId" });
        return;
      }
      projectId = parsed;
    }

    let recordsRaw = projectId
      ? await db
          .select()
          .from(retentionRecordsTable)
          .where(and(eq(retentionRecordsTable.tenantId, tenantId), eq(retentionRecordsTable.projectId, projectId)))
          .orderBy(desc(retentionRecordsTable.id))
      : await db
          .select()
          .from(retentionRecordsTable)
          .where(eq(retentionRecordsTable.tenantId, tenantId))
          .orderBy(desc(retentionRecordsTable.id));
    let records = isOrgWide
      ? recordsRaw
      : recordsRaw.filter((r) => visibleProjectIds?.has(Number(r.projectId)));

    const totalClientWithheld = records
      .filter((r) => r.entityType === "client")
      .reduce((sum, r) => sum + Number(r.retentionAmount || 0), 0);

    const totalSubcontractorWithheld = records
      .filter((r) => r.entityType === "subcontractor")
      .reduce((sum, r) => sum + Number(r.retentionAmount || 0), 0);

    const totalReleased = records.reduce((sum, r) => sum + Number(r.releasedAmount || 0), 0);

    res.json({
      records,
      summary: {
        totalClientWithheld,
        totalSubcontractorWithheld,
        totalReleased,
        netActiveRetentionPool: totalClientWithheld + totalSubcontractorWithheld - totalReleased,
      },
    });
  } catch (err: any) {
    console.error("GET /commercial-billing/retention error:", err);
    res.status(500).json({ error: "Failed to fetch retention money register" });
  }
});

// POST /api/commercial-billing/retention/:id/release - Release retention
router.post(
  "/commercial-billing/retention/:id/release",
  authenticateUser,
  requireRole(["admin", "accountant", "project_manager"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await resolveRequestUser(req);
    const id = requireParamId(req, res);
    if (!id) return;
    const { releaseAmount, releaseReference, notes } = req.body;

    const [record] = await db.select().from(retentionRecordsTable).where(eq(retentionRecordsTable.id, id)).limit(1);
    if (!record) {
      res.status(404).json({ error: "Retention record not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, record.projectId))) return;

    const totalRetention = Number(record.retentionAmount || 0);
    const prevReleased = Number(record.releasedAmount || 0);
    const remaining = Math.max(0, totalRetention - prevReleased);
    if (remaining <= 0 || record.status === "released") {
      res.status(400).json({ error: "Retention record is already fully released" });
      return;
    }

    const tid = Number(user?.tenantId) || 1;
    const amountToRelease = releaseAmount !== undefined ? Number(releaseAmount) : remaining;
    if (!Number.isFinite(amountToRelease) || amountToRelease <= 0 || amountToRelease > remaining + 0.01) {
      const remStr = await formatTenantMoney(remaining, tid);
      res.status(400).json({ error: `Release amount must be positive and not exceed ${remStr}` });
      return;
    }
    const newReleasedTotal = Math.min(totalRetention, prevReleased + amountToRelease);
    const isFullyReleased = newReleasedTotal >= totalRetention - 0.01;

    const [updated] = await updateReturning(db, retentionRecordsTable, eq(retentionRecordsTable.id, id), {
        releasedAmount: String(newReleasedTotal),
        status: isFullyReleased ? "released" : "partially_released",
        releasedAt: new Date(),
        releasedById: user?.id || null,
        releaseReference: releaseReference || "CMS-RET-REL-2026",
        notes: notes || record.notes,
        updatedAt: new Date(),
      });

    const relStr = await formatTenantMoney(amountToRelease, tid);
    await emitWorkflowEvent({
      type: "retention_updated",
      projectId: updated.projectId,
      actorId: user?.id ?? null,
      targetRoles: ["project_manager", "accountant"],
      entityType: "retention",
      entityId: updated.id,
      title: `Retention Released: ${updated.billNumber}`,
      message: `${relStr} released (${updated.status}).`,
      link: `/projects/${updated.projectId}?tab=commercial-billing`,
      auditActivity: `Released ${relStr} retention on ${updated.billNumber}`,
      payload: { status: updated.status, releasedAmount: newReleasedTotal },
    });

    res.json(updated);
  } catch (err: any) {
    console.error("POST /commercial-billing/retention/:id/release error:", err);
    res.status(500).json({ error: "Failed to release retention amount" });
  }
});

export default router;
