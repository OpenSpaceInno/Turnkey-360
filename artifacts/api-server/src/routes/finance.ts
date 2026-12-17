import { Router, type IRouter } from "express";
import fs from "fs";
import path from "path";
import { eq, desc, and, sql, isNull, inArray } from "drizzle-orm";
import {
  db,
  expensesTable,
  invoicesTable,
  vendorInvoicesTable,
  financialInstrumentsTable,
  projectsTable,
  vendorsTable,
  usersTable,
  raBillsTable,
  purchaseOrdersTable,
  budgetItemsTable,
  materialsTable,
  retentionRecordsTable,
  notificationsTable,
  auditLogsTable,
} from "@workspace/db";
import { numKeys, formatTenantMoney } from "../lib/transforms";
import { getCurrentUser, getTenantWorkspacePayload } from "../lib/session";
import { generateNumber } from "../lib/numbers";
import { ensureTrack1ClientBillingSeed } from "../seed";
import { gateInProduction, resolveRequestUser } from "../lib/auth-middleware";
import { ensureProjectAccess, getUserScope, isProjectVisibleToUser } from "./projects";
import { assertSameTenant, assertTransition, parseOptionalPositiveIntQuery, parsePositiveIntId, requireParamId, toDateOnlyOrNull, toDecimalStringOrNull } from "../lib/request-helpers";
import { emitWorkflowEvent, syncBudgetActuals } from "../lib/workflow-events";
import { emitErpWebhookEvent } from "../lib/erp-webhooks";
import { deleteReturning, insertReturning, updateReturning } from "../lib/db-helpers";
import { resolveUploadsDir } from "../lib/uploads-dir";

const router: IRouter = Router();

router.post("/finance/seed-track1", gateInProduction, async (_req, res): Promise<void> => {
  await ensureTrack1ClientBillingSeed();
  res.json({ success: true, message: "Track 1 Client Billing (AR) demo flow seeded" });
});

router.use(
  ["/ra-bills", "/invoices", "/vendor-invoices", "/expenses", "/finance/overview", "/finance/replenish-float", "/financial-instruments"],
  async (req, res, next) => {
    try {
      const me = await resolveRequestUser(req);
      const role = me?.activeRole || "viewer";
      const p = req.originalUrl.split("?")[0].replace(/^\/api(?=\/|$)/, "");

      const isAdminOrAccountsOrPm =
        role === "admin" ||
        role === "super_admin" ||
        role === "accountant" ||
        role === "project_manager" ||
        role.includes("project_manager");

      const perms = Array.isArray((me as any)?.permissions) ? ((me as any).permissions as string[]) : [];
      const canSubmitExpense =
        isAdminOrAccountsOrPm ||
        ["engineer", "supervisor", "qa_engineer", "storekeeper", "procurement_officer"].includes(role) ||
        (!["viewer", "subcontractor", "sales_manager"].includes(role) &&
          (perms.includes("all") ||
            perms.some((k) =>
              [
                "expenses:write",
                "field:write",
                "dpr:create",
                "field:muster",
                "quality:inspect",
                "store:grn",
                "store:issue",
                "procurement:requests",
                "finance:petty_cash",
              ].includes(k),
            )));

      if (req.method === "GET" || req.method === "HEAD") {
        if (p.startsWith("/vendor-invoices") || p.startsWith("/financial-instruments") || p.startsWith("/finance/overview")) {
          if (!isAdminOrAccountsOrPm && role !== "procurement_officer") {
            res.status(403).json({ error: "Access denied. Internal commercial/AP records require Finance, PM, or Procurement role." });
            return;
          }
        } else if (p.startsWith("/expenses")) {
          if (["viewer", "subcontractor"].includes(role)) {
            res.status(403).json({ error: "Access denied. External stakeholders cannot inspect internal site expenses." });
            return;
          }
        } else if (p.startsWith("/invoices")) {
          if (!isAdminOrAccountsOrPm && role !== "viewer") {
            res.status(403).json({ error: "Access denied for client tax invoice ledger." });
            return;
          }
        } else if (p.startsWith("/ra-bills")) {
          if (!isAdminOrAccountsOrPm && !["viewer", "engineer", "qa_engineer", "subcontractor"].includes(role)) {
            res.status(403).json({ error: "Access denied for RA billing records." });
            return;
          }
        }
        return next();
      }

      if (p.startsWith("/ra-bills")) {
        if (p.endsWith("/approve") || p.endsWith("/request-revision")) {
          if (role !== "admin" && !role.includes("project_manager")) {
            res.status(403).json({ error: "Access denied. Only PM or Admin can approve or request revisions on RA bills." });
            return;
          }
        } else if (p.endsWith("/generate-invoice")) {
          if (!isAdminOrAccountsOrPm) {
            res.status(403).json({ error: "Access denied. Only Accountant, PM, or Admin can generate client tax invoices." });
            return;
          }
        } else if (p.endsWith("/verify")) {
          if (!isAdminOrAccountsOrPm && !["engineer", "qa_engineer"].includes(role)) {
            res.status(403).json({ error: "Access denied. Site/QA Engineer or PM required to verify RA bill measurements." });
            return;
          }
        } else {
          const allowed = isAdminOrAccountsOrPm || ["engineer", "qa_engineer", "subcontractor"].includes(role);
          if (!allowed) {
            res.status(403).json({ error: "Access denied for RA bill mutation." });
            return;
          }
        }
      } else if (p === "/expenses" || p === "/expenses/quick-voucher") {
        if (!canSubmitExpense) {
          res.status(403).json({ error: "Access denied for expense request submission." });
          return;
        }
      } else if (req.method === "DELETE" && /^\/expenses\/\d+$/.test(p)) {
        if (!canSubmitExpense) {
          res.status(403).json({ error: "Access denied to withdraw this expense request." });
          return;
        }
      } else if (p.includes("/expenses/") && (p.endsWith("/approve") || p.endsWith("/reject") || p.endsWith("/settle"))) {
        if (!isAdminOrAccountsOrPm) {
          res.status(403).json({ error: "Access denied. Only PM, Accountant, or Admin can approve, reject, or settle expenses." });
          return;
        }
      } else if (!isAdminOrAccountsOrPm) {
        res.status(403).json({ error: "Access denied. Finance mutation requires admin, accountant, or PM role." });
        return;
      }

      if (req.body?.projectId && !(await ensureProjectAccess(req, res, req.body.projectId))) return;

      const match = p.match(/^\/(ra-bills|invoices|vendor-invoices|expenses|financial-instruments)\/([^/]+)/);
      if (match) {
        const [, resource, rawId] = match;
        if (rawId && rawId !== "quick-voucher" && rawId !== "seed-track1") {
          const rid = Number(rawId);
          if (!Number.isInteger(rid) || rid <= 0) {
            res.status(400).json({ error: `Invalid ${resource} id` });
            return;
          }
          const tableMap: Record<string, any> = {
            "ra-bills": raBillsTable,
            invoices: invoicesTable,
            "vendor-invoices": vendorInvoicesTable,
            expenses: expensesTable,
            "financial-instruments": financialInstrumentsTable,
          };
          const tbl = tableMap[resource!];
          if (tbl) {
            const [rec] = await db.select().from(tbl).where(eq(tbl.id, rid)).limit(1);
            if (!rec) {
              res.status(404).json({ error: "Record not found" });
              return;
            }
            if ((rec as any).projectId && !(await ensureProjectAccess(req, res, (rec as any).projectId))) return;
          }
        }
      }

      next();
    } catch (err) {
      next(err);
    }
  }
);

const fAmt = (r: Record<string, unknown>) =>
  numKeys(r, [
    "amount",
    "taxRate",
    "taxAmount",
    "totalWithTax",
    "tdsAmount",
    "netReceivedAmount",
  ]);

const fVendorInv = (r: Record<string, unknown>) =>
  numKeys(r, ["amount", "taxAmount", "poAmount", "paidAmount"]);

const fRa = (r: Record<string, unknown>) =>
  numKeys(r, [
    "amount",
    "grossAmount",
    "retentionPercent",
    "retentionAmount",
    "advanceDeduction",
    "netBillableAmount",
    "workCompletionPercent",
  ]);

const fExp = (r: Record<string, unknown>) =>
  numKeys(r, ["amount", "materialQuantity"]);

const fInst = (r: Record<string, unknown>) =>
  numKeys(r, ["amount", "retentionPercent"]);

// ============================================================================
// 1. Finance Executive Overview & Real-Time Cash Flow Metrics
// ============================================================================
router.get("/finance/overview", async (req, res): Promise<void> => {
  const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
  const [allInvoices, allVendorInvoices, allExpenses, allRaBills, allProjects] =
    await Promise.all([
      db.select().from(invoicesTable).where(eq(invoicesTable.tenantId, tenantId)),
      db.select().from(vendorInvoicesTable).where(eq(vendorInvoicesTable.tenantId, tenantId)),
      db.select().from(expensesTable).where(eq(expensesTable.tenantId, tenantId)),
      db.select().from(raBillsTable).where(eq(raBillsTable.tenantId, tenantId)),
      db.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId)),
    ]);

  const hasAccess = (projectId: number | null | undefined) =>
    isOrgWide || (projectId != null && Boolean(visibleProjectIds?.has(Number(projectId))));

  const invoices = allInvoices.filter((r) => hasAccess(r.projectId));
  const vendorInvoices = allVendorInvoices.filter((r) => hasAccess(r.projectId));
  const expenses = allExpenses.filter((r) => hasAccess(r.projectId));
  const raBills = allRaBills.filter((r) => hasAccess(r.projectId));
  const projects = isOrgWide ? allProjects : allProjects.filter((p) => visibleProjectIds?.has(p.id));

  const today = new Date().toISOString().split("T")[0];

  // Inflow (Client Billing)
  const totalBilled = invoices.reduce(
    (sum, inv) => sum + Number(inv.amount || 0),
    0,
  );
  const totalCollected = invoices
    .filter((inv) => ["paid", "reconciled", "closed"].includes(inv.status))
    .reduce(
      (sum, inv) =>
        sum + Number(inv.netReceivedAmount || inv.amount || 0),
      0,
    );
  const outstandingReceivables = Math.max(0, totalBilled - totalCollected);
  const overdueInvoices = invoices.filter(
    (inv) =>
      inv.dueDate < today &&
      !["paid", "reconciled", "closed"].includes(inv.status),
  );

  // Outflow (Vendor Invoices & Field Expenses)
  const totalVendorInvoiced = vendorInvoices.reduce(
    (sum, vi) => sum + Number(vi.amount || 0),
    0,
  );
  const totalVendorPaid = vendorInvoices
    .filter((vi) => vi.status === "paid")
    .reduce((sum, vi) => sum + Number(vi.paidAmount || vi.amount || 0), 0);

  const totalExpensesLogged = expenses.reduce(
    (sum, e) => sum + Number(e.amount || 0),
    0,
  );
  const totalExpensesSettled = expenses
    .filter((e) =>
      ["approved", "settled", "reimbursed"].includes(e.status),
    )
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);

  const totalOutflow = totalVendorPaid + totalExpensesSettled;
  const netOperatingCashFlow = totalCollected - totalOutflow;

  // Site Petty Cash Floats
  const pettyCashFloats = projects.map((p) => {
    const pFloat = Number(p.pettyCashFloat || 50000);
    const pExpenses = expenses.filter(
      (e) =>
        e.projectId === p.id &&
        e.paymentMode === "petty_cash" &&
        e.status !== "rejected",
    );
    const spent = pExpenses.reduce(
      (sum, e) => sum + Number(e.amount || 0),
      0,
    );
    const pendingApprovalCount = pExpenses.filter(
      (e) => e.status === "submitted",
    ).length;
    return {
      projectId: p.id,
      projectName: p.name,
      sanctionedFloat: pFloat,
      spent,
      currentBalance: Math.max(0, pFloat - spent),
      pendingApprovalCount,
    };
  });

  const totalSanctionedFloat = pettyCashFloats.reduce(
    (sum, pf) => sum + pf.sanctionedFloat,
    0,
  );
  const totalCurrentFloat = pettyCashFloats.reduce(
    (sum, pf) => sum + pf.currentBalance,
    0,
  );

  // Action Counters
  const pendingRaApprovals = raBills.filter((r) =>
    ["submitted", "verified"].includes(r.status),
  ).length;
  const activeDiscrepancies = vendorInvoices.filter(
    (vi) => vi.status === "discrepancy",
  ).length;
  const pendingFieldExpenses = expenses.filter(
    (e) => e.status === "submitted",
  ).length;
  const pendingVendorPayments = vendorInvoices.filter((vi) =>
    ["approved_for_payment", "scheduled"].includes(vi.status),
  ).length;

  res.json({
    inflow: {
      totalBilled,
      totalCollected,
      outstandingReceivables,
      overdueCount: overdueInvoices.length,
      collectionRate:
        totalBilled > 0
          ? Math.round((totalCollected / totalBilled) * 100)
          : 0,
    },
    outflow: {
      totalVendorInvoiced,
      totalVendorPaid,
      totalExpensesLogged,
      totalExpensesSettled,
      totalOutflow,
      pendingVendorPayments,
    },
    netOperatingCashFlow,
    pettyCash: {
      totalSanctionedFloat,
      totalCurrentFloat,
      pendingFieldExpenses,
      sites: pettyCashFloats,
    },
    actionsRequired: {
      pendingRaApprovals,
      activeDiscrepancies,
      overdueInvoices: overdueInvoices.length,
      pendingFieldExpenses,
    },
  });
});

// ============================================================================
// 2. Track 1: Client Billing & RA Bill Lifecycle (AR)
// ============================================================================
router.get("/ra-bills", async (req, res): Promise<void> => {
  const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
  const projectId = parseOptionalPositiveIntQuery(req, res, "projectId");
  if (projectId === null) return;

  if (projectId && !isOrgWide && !visibleProjectIds?.has(projectId)) {
    res.json([]);
    return;
  }

  const baseQuery = db
    .select({
      r: raBillsTable,
      p: projectsTable.name,
      c: usersTable.name,
    })
    .from(raBillsTable)
    .leftJoin(projectsTable, eq(projectsTable.id, raBillsTable.projectId))
    .leftJoin(usersTable, eq(usersTable.id, raBillsTable.createdById));

  const rows = projectId
    ? await baseQuery
        .where(and(eq(raBillsTable.tenantId, tenantId), eq(raBillsTable.projectId, projectId)))
        .orderBy(desc(raBillsTable.createdAt))
    : await baseQuery.where(eq(raBillsTable.tenantId, tenantId)).orderBy(desc(raBillsTable.createdAt));

  const filtered = isOrgWide
    ? rows
    : rows.filter((r) => r.r.projectId != null && visibleProjectIds?.has(Number(r.r.projectId)));

  res.json(
    filtered.map((r) => ({
      ...fRa(r.r),
      projectName: r.p,
      createdByName: r.c,
    })),
  );
});

router.post("/ra-bills", async (req, res): Promise<void> => {
  const b = req.body ?? {};
  if (!b.projectId) {
    res.status(400).json({ error: "projectId is required" });
    return;
  }

  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const [proj] = await db
    .select()
    .from(projectsTable)
    .where(eq(projectsTable.id, b.projectId));
  if (proj && !isProjectVisibleToUser(proj, me)) {
    res.status(403).json({ error: "Access denied. You are not assigned to this project." });
    return;
  }

  const gross = Number(b.grossAmount || b.amount || 0);
  const retPercent = Number(b.retentionPercent ?? 5);
  const retAmount = Number(
    b.retentionAmount ?? (gross * retPercent) / 100,
  );
  const advance = Number(b.advanceDeduction ?? 0);
  const netBillable = Number(
    b.netBillableAmount ?? Math.max(0, gross - retAmount - advance),
  );

  const existing = await db
    .select()
    .from(raBillsTable)
    .where(eq(raBillsTable.projectId, b.projectId));
  const seq = String(existing.length + 1).padStart(3, "0");
  const billNumber = b.billNumber || `RA-${b.projectId}-${seq}`;

  const [bill] = await insertReturning(db, raBillsTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId: b.projectId,
      billNumber,
      milestone: b.milestone ?? "Monthly Progress Milestone",
      description: b.description ?? null,
      workCompletionPercent: b.workCompletionPercent
        ? String(b.workCompletionPercent)
        : null,
      grossAmount: String(gross),
      retentionPercent: String(retPercent),
      retentionAmount: String(retAmount),
      advanceDeduction: String(advance),
      netBillableAmount: String(netBillable),
      amount: String(netBillable),
      supportingDocsUrl: b.supportingDocsUrl ?? null,
      status: b.status ?? "draft",
      submittedById: b.status === "submitted" ? me.id : null,
      submittedAt: b.status === "submitted" ? new Date() : null,
      createdById: me.id,
    });

  const grossStr = await formatTenantMoney(gross, Number(me.tenantId) || 1);
  await emitWorkflowEvent({
    type: "ra_bill_updated",
    projectId: bill!.projectId,
    actorId: me.id,
    targetRoles: bill!.status === "submitted" ? ["engineer", "project_manager"] : [],
    entityType: "ra_bill",
    entityId: bill!.id,
    title: `RA Bill Created: ${bill!.billNumber}`,
    message: `${bill!.billNumber} (${grossStr}) created in status ${bill!.status}.`,
    link: `/finance/ar`,
    auditActivity: `Created RA Bill ${bill!.billNumber}`,
    payload: { status: bill!.status, billNumber: bill!.billNumber },
  });

  res.status(201).json(fRa(bill!));
});

router.post("/ra-bills/:id/verify", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(raBillsTable).where(eq(raBillsTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "RA bill not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["submitted", "draft"], "verify RA bill", me?.activeRole)) return;

  const [bill] = await updateReturning(db, raBillsTable, eq(raBillsTable.id, id), {
      status: "verified",
      verifiedById: me.id,
      verifiedAt: new Date(),
    });

  await emitWorkflowEvent({
    type: "ra_bill_updated",
    projectId: bill!.projectId,
    actorId: me.id,
    targetRoles: ["project_manager"],
    targetUserIds: [existing.createdById],
    entityType: "ra_bill",
    entityId: bill!.id,
    title: `RA Bill Verified: ${bill!.billNumber}`,
    message: `${bill!.billNumber} site measurements verified and ready for PM approval.`,
    link: `/finance/ar`,
    auditActivity: `Verified RA Bill ${bill!.billNumber}`,
    payload: { status: bill!.status, billNumber: bill!.billNumber },
  });

  res.json(fRa(bill!));
});

router.post("/ra-bills/:id/submit", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(raBillsTable).where(eq(raBillsTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "RA bill not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["draft", "revision_requested"], "submit RA bill", me?.activeRole)) return;

  const [bill] = await updateReturning(db, raBillsTable, eq(raBillsTable.id, id), { status: "submitted", submittedById: me.id, submittedAt: new Date() });

  await emitWorkflowEvent({
    type: "ra_bill_updated",
    projectId: bill!.projectId,
    actorId: me.id,
    targetRoles: ["engineer", "qa_engineer", "project_manager"],
    entityType: "ra_bill",
    entityId: bill!.id,
    title: `RA Bill Submitted: ${bill!.billNumber}`,
    message: `${bill!.billNumber} submitted for verification and PM approval.`,
    link: `/finance/ar`,
    auditActivity: `Submitted RA Bill ${bill!.billNumber}`,
    payload: { status: bill!.status, billNumber: bill!.billNumber },
  });

  res.json(fRa(bill!));
});

router.post("/ra-bills/:id/approve", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(raBillsTable).where(eq(raBillsTable.id, id)).limit(1);
  if (!assertSameTenant(res, existing, me.tenantId, "RA Bill")) {
    return;
  }
  if (!assertTransition(res, existing.status, ["submitted", "verified", "revision_requested"], "approve RA bill", me?.activeRole)) return;

  const [bill] = await updateReturning(db, raBillsTable, and(eq(raBillsTable.id, id), eq(raBillsTable.tenantId, me.tenantId)), {
      status: "approved",
      pmApprovedById: me.id,
      pmApprovedAt: new Date(),
      revisionRemarks: null,
    });

  if (bill) {
    const [existingRet] = await db
      .select({ id: retentionRecordsTable.id })
      .from(retentionRecordsTable)
      .where(eq(retentionRecordsTable.raBillId, bill.id))
      .limit(1);
    const retAmt = Number(bill.retentionAmount || (Number(bill.grossAmount || bill.amount) * Number(bill.retentionPercent || 5)) / 100);
    if (!existingRet && retAmt > 0) {
      const today = new Date().toISOString().slice(0, 10);
      const maturity = new Date();
      maturity.setMonth(maturity.getMonth() + 12);
      await db.insert(retentionRecordsTable).values({
        tenantId: Number(me.tenantId) || 1,
        projectId: bill.projectId,
        entityType: "client",
        raBillId: bill.id,
        billNumber: bill.billNumber,
        grossBillAmount: String(bill.grossAmount || bill.amount),
        retentionPercent: String(bill.retentionPercent || "5.00"),
        retentionAmount: String(retAmt),
        withheldDate: today,
        dlpMonths: 12,
        maturityDate: maturity.toISOString().slice(0, 10),
        releaseStage: "stage_1_handover",
        status: "withheld",
        notes: `Retention withheld against ${bill.billNumber}`,
      });
    }
  }

  await emitWorkflowEvent({
    type: "ra_bill_updated",
    tenantId: me.tenantId,
    projectId: bill!.projectId,
    actorId: me.id,
    targetRoles: ["accountant", "viewer"],
    targetUserIds: [existing.createdById],
    entityType: "ra_bill",
    entityId: bill!.id,
    title: `RA Bill Approved: ${bill!.billNumber}`,
    message: `${bill!.billNumber} PM-approved and queued for Client IPC / Tax Invoice.`,
    link: `/finance/ar`,
    auditActivity: `Approved RA Bill ${bill!.billNumber}`,
    payload: { status: bill!.status, billNumber: bill!.billNumber },
  });

  emitErpWebhookEvent(me.tenantId, "bill.approved", {
    billId: bill!.id,
    billNumber: bill!.billNumber,
    projectId: bill!.projectId,
    grossAmount: Number(bill!.grossAmount || bill!.amount),
    netBillableAmount: Number(bill!.netBillableAmount || bill!.amount),
  });

  res.json(fRa(bill!));
});

router.delete("/ra-bills/:id", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(raBillsTable).where(eq(raBillsTable.id, id)).limit(1);
  if (!assertSameTenant(res, existing, me.tenantId, "RA Bill")) {
    return;
  }
  if (!assertTransition(res, existing.status, ["draft", "revision_requested"], "delete RA bill", me?.activeRole, false)) return;
  await deleteReturning(db, raBillsTable, eq(raBillsTable.id, id));
  await emitWorkflowEvent({
    type: "ra_bill_updated",
    projectId: existing.projectId,
    actorId: me.id,
    entityType: "ra_bill",
    entityId: id,
    auditActivity: `Deleted draft RA Bill ${existing.billNumber}`,
    payload: { deleted: true, billNumber: existing.billNumber },
  });
  res.json({ success: true, id });
});

router.post("/ra-bills/:id/request-revision", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(raBillsTable).where(eq(raBillsTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "RA bill not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["submitted", "verified", "approved", "pm_approved"], "request revision on RA bill", me?.activeRole)) return;
  const remarks = req.body?.remarks || "Revisions required in measurement sheets.";

  const [bill] = await updateReturning(db, raBillsTable, eq(raBillsTable.id, id), {
      status: "revision_requested",
      revisionRemarks: remarks,
    });

  await emitWorkflowEvent({
    type: "ra_bill_updated",
    projectId: bill!.projectId,
    actorId: me.id,
    targetRoles: ["engineer", "subcontractor"],
    targetUserIds: [existing.createdById, existing.submittedById],
    entityType: "ra_bill",
    entityId: bill!.id,
    title: `RA Bill Revision Requested: ${bill!.billNumber}`,
    message: `${bill!.billNumber} returned for revision: ${remarks}`,
    link: `/finance/ar`,
    auditActivity: `Requested revision on RA Bill ${bill!.billNumber}`,
    payload: { status: bill!.status, billNumber: bill!.billNumber, remarks },
  });

  res.json(fRa(bill!));
});

router.post("/ra-bills/:id/generate-invoice", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const me = await resolveRequestUser(req);
  const [bill] = await db.select().from(raBillsTable).where(eq(raBillsTable.id, id));

  if (!assertSameTenant(res, bill, me.tenantId, "RA Bill")) {
    return;
  }
  if (bill.invoiceId) {
    res.status(400).json({ error: "Invoice has already been generated for this RA bill", invoiceId: bill.invoiceId });
    return;
  }
  if (!assertTransition(res, bill.status, ["approved", "pm_approved", "client_approved"], "generate invoice for RA bill", me?.activeRole, false)) return;

  const [project] = await db
    .select()
    .from(projectsTable)
    .where(eq(projectsTable.id, bill.projectId));

  const workspace = await getTenantWorkspacePayload(me.tenantId);
  const invoiceNumber = await generateNumber("INV", invoicesTable);
  const today = new Date().toISOString().split("T")[0];
  const dueDate = new Date(Date.now() + 30 * 86400000)
    .toISOString()
    .split("T")[0];

  const netAmount = Number(bill.netBillableAmount || bill.amount);
  const taxRate = Number(req.body?.taxRate ?? workspace.taxConfig?.defaultTaxRate ?? 18);
  const taxAmount = (netAmount * taxRate) / 100;
  const totalWithTax = netAmount + taxAmount;

  const [invoice] = await insertReturning(db, invoicesTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId: bill.projectId,
      raBillId: bill.id,
      invoiceNumber,
      clientName: project?.clientName || "Valued Client",
      amount: String(netAmount),
      gstin: req.body?.gstin || null,
      taxRate: String(taxRate),
      taxAmount: String(taxAmount),
      totalWithTax: String(totalWithTax),
      invoiceDate: today,
      dueDate,
      status: "draft",
    });

  await db
    .update(raBillsTable)
    .set({
      status: "invoiced",
      invoiceId: invoice!.id,
    })
    .where(eq(raBillsTable.id, id));

  await emitWorkflowEvent({
    type: "invoice_updated",
    tenantId: me.tenantId,
    projectId: bill.projectId,
    actorId: me.id,
    targetRoles: ["project_manager", "accountant", "viewer"],
    entityType: "invoice",
    entityId: invoice!.id,
    title: `Client Invoice Generated: ${invoice!.invoiceNumber}`,
    message: `Tax Invoice ${invoice!.invoiceNumber} (${workspace.currencySymbol}${totalWithTax.toLocaleString(workspace.locale)}) raised against ${bill.billNumber}.`,
    link: `/finance/ar`,
    auditActivity: `Generated invoice ${invoice!.invoiceNumber} from ${bill.billNumber}`,
    payload: { status: invoice!.status, invoiceNumber: invoice!.invoiceNumber, raBillId: bill.id },
  });

  emitErpWebhookEvent(me.tenantId, "invoice.issued", {
    invoiceId: invoice!.id,
    invoiceNumber: invoice!.invoiceNumber,
    projectId: bill.projectId,
    clientName: invoice!.clientName,
    totalWithTax,
  });

  res.status(201).json(fAmt(invoice!));
});

// ============================================================================
// 3. Client Tax Invoices Lifecycle (Track 1 AR)
// ============================================================================
router.get("/invoices", async (req, res): Promise<void> => {
  const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
  const projectId = parseOptionalPositiveIntQuery(req, res, "projectId");
  if (projectId === null) return;

  if (projectId && !isOrgWide && !visibleProjectIds?.has(projectId)) {
    res.json([]);
    return;
  }

  const baseQuery = db
    .select({
      i: invoicesTable,
      p: projectsTable.name,
      raNumber: raBillsTable.billNumber,
    })
    .from(invoicesTable)
    .leftJoin(projectsTable, eq(projectsTable.id, invoicesTable.projectId))
    .leftJoin(raBillsTable, eq(raBillsTable.id, invoicesTable.raBillId));

  const rows = projectId
    ? await baseQuery
        .where(and(eq(invoicesTable.tenantId, tenantId), eq(invoicesTable.projectId, projectId)))
        .orderBy(desc(invoicesTable.invoiceDate))
    : await baseQuery.where(eq(invoicesTable.tenantId, tenantId)).orderBy(desc(invoicesTable.invoiceDate));

  const filtered = isOrgWide
    ? rows
    : rows.filter((r) => r.i.projectId != null && visibleProjectIds?.has(Number(r.i.projectId)));

  res.json(
    filtered.map((r) => ({
      ...fAmt(r.i),
      projectName: r.p,
      raBillNumber: r.raNumber,
    })),
  );
});

router.post("/invoices", async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const me = await resolveRequestUser(req);
  const tenantId = Number(me.tenantId) || 1;
  if (b.projectId && !(await ensureProjectAccess(req, res, b.projectId))) return;
  const workspace = await getTenantWorkspacePayload(tenantId);
  const invoiceNumber =
    b.invoiceNumber || (await generateNumber("INV", invoicesTable));
  const amount = Number(b.amount || 0);
  const taxRate = Number(b.taxRate ?? workspace.taxConfig?.defaultTaxRate ?? 18);
  const taxAmount = Number(b.taxAmount ?? (amount * taxRate) / 100);
  const totalWithTax = Number(b.totalWithTax ?? amount + taxAmount);

  const [i] = await insertReturning(db, invoicesTable, {
      tenantId,
      projectId: b.projectId,
      raBillId: b.raBillId ?? null,
      invoiceNumber,
      clientName: b.clientName,
      amount: String(amount),
      gstin: b.gstin ?? null,
      taxRate: String(taxRate),
      taxAmount: String(taxAmount),
      totalWithTax: String(totalWithTax),
      invoiceDate: b.invoiceDate || new Date().toISOString().split("T")[0],
      dueDate: b.dueDate,
      status: b.status ?? "draft",
    });

  if (i && (i.status === "sent" || i.status === "issued")) {
    emitErpWebhookEvent(tenantId, "invoice.issued", {
      invoiceId: i.id,
      invoiceNumber: i.invoiceNumber,
      projectId: i.projectId,
      totalWithTax,
    });
  }

  await emitWorkflowEvent({
    type: "invoice_updated",
    projectId: i!.projectId,
    actorId: me.id,
    targetRoles: ["admin", "accountant", "project_manager"],
    entityType: "invoice",
    entityId: i!.id,
    auditActivity: `Created client invoice ${i!.invoiceNumber} (${i!.status})`,
    payload: { id: i!.id, invoiceNumber: i!.invoiceNumber, status: i!.status },
  });

  res.status(201).json(fAmt(i!));
});

router.post("/invoices/:id/send", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(invoicesTable).where(eq(invoicesTable.id, id));
  if (!assertSameTenant(res, existing, me.tenantId, "Invoice")) {
    return;
  }
  if (!assertTransition(res, existing.status, ["draft"], "send invoice", me?.activeRole)) return;
  const today = new Date().toISOString().split("T")[0];

  const [i] = await updateReturning(db, invoicesTable, eq(invoicesTable.id, id), {
      status: "sent",
      sentDate: today,
    });

  await emitWorkflowEvent({
    type: "invoice_updated",
    projectId: i!.projectId,
    actorId: me.id,
    targetRoles: ["viewer", "project_manager"],
    entityType: "invoice",
    entityId: i!.id,
    title: `Invoice Dispatched: ${i!.invoiceNumber}`,
    message: `Tax Invoice ${i!.invoiceNumber} sent to ${i!.clientName} (Due ${i!.dueDate}).`,
    link: `/finance/ar`,
    auditActivity: `Sent Client Invoice ${i!.invoiceNumber}`,
    payload: { status: i!.status, invoiceNumber: i!.invoiceNumber },
  });

  res.json(fAmt(i!));
});

router.post("/invoices/:id/send-reminder", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(invoicesTable).where(eq(invoicesTable.id, id));

  if (!existing) {
    res.status(404).json({ error: "Invoice not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["draft", "sent", "partially_paid", "overdue"], "send invoice reminder", me?.activeRole)) return;

  const count = (existing.paymentRemindersCount || 0) + 1;
  const remarks = req.body?.notes
    ? `${existing.reminderNotes ? existing.reminderNotes + "\n" : ""}[${new Date().toLocaleDateString()}] Reminder #${count}: ${req.body.notes}`
    : `${existing.reminderNotes ? existing.reminderNotes + "\n" : ""}[${new Date().toLocaleDateString()}] Sent automated payment reminder #${count}`;

  const [i] = await updateReturning(db, invoicesTable, eq(invoicesTable.id, id), {
      paymentRemindersCount: count,
      lastReminderDate: new Date(),
      reminderNotes: remarks,
      status: existing.status === "draft" ? "sent" : existing.status,
      sentDate: existing.sentDate || (existing.status === "draft" ? new Date().toISOString().split("T")[0] : existing.sentDate),
    });

  res.json(fAmt(i!));
});

router.post("/invoices/:id/record-payment", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const b = req.body ?? {};
  const me = await resolveRequestUser(req);

  const [existing] = await db.select().from(invoicesTable).where(eq(invoicesTable.id, id));
  if (!assertSameTenant(res, existing, me.tenantId, "Invoice")) {
    return;
  }
  if (!assertTransition(res, existing.status, ["sent", "draft", "overdue"], "record invoice payment", me?.activeRole)) return;

  const invoiceAmount = Number(existing.totalWithTax || existing.amount);
  const workspace = await getTenantWorkspacePayload(me.tenantId).catch(() => null);
  const isIndiaTenant = String(workspace?.taxConfig?.countryCode || "IN").toUpperCase() === "IN";
  const tds = Number(b.tdsAmount ?? (isIndiaTenant ? invoiceAmount * 0.02 : 0));
  const netReceived = Number(b.netReceivedAmount ?? (invoiceAmount - tds));
  const paymentDate = b.paymentDate || new Date().toISOString().split("T")[0];

  const [i] = await updateReturning(db, invoicesTable, and(eq(invoicesTable.id, id), eq(invoicesTable.tenantId, me.tenantId)), {
      status: "paid",
      paymentDate,
      paymentReference: b.paymentReference || "NEFT-INFLOW-" + Date.now(),
      tdsAmount: String(tds),
      netReceivedAmount: String(netReceived),
    });

  if (i?.raBillId) {
    await db
      .update(raBillsTable)
      .set({ status: "paid", paidAt: new Date() })
      .where(eq(raBillsTable.id, i.raBillId));
  }

  await emitWorkflowEvent({
    type: "invoice_updated",
    tenantId: me.tenantId,
    projectId: i!.projectId,
    actorId: me.id,
    targetRoles: ["project_manager", "accountant"],
    entityType: "invoice",
    entityId: i!.id,
    title: `Client Receipt Recorded: ${i!.invoiceNumber}`,
    message: `${netReceived.toLocaleString()} received (Withholding ${tds.toLocaleString()}).`,
    link: `/finance/ar`,
    auditActivity: `Recorded payment for Client Invoice ${i!.invoiceNumber}`,
    payload: { status: i!.status, invoiceNumber: i!.invoiceNumber, netReceived },
  });

  emitErpWebhookEvent(me.tenantId, "payment.recorded", {
    direction: "inflow",
    invoiceId: i!.id,
    invoiceNumber: i!.invoiceNumber,
    netReceived,
    paymentDate,
  });

  res.json(fAmt(i!));
});

router.post("/invoices/:id/reconcile", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(invoicesTable).where(eq(invoicesTable.id, id));
  if (!existing) {
    res.status(404).json({ error: "Invoice not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["paid"], "reconcile invoice", me?.activeRole)) return;

  const [i] = await updateReturning(db, invoicesTable, eq(invoicesTable.id, id), {
      reconciled: true,
      reconciledAt: new Date(),
      reconciledById: me.id,
      status: "reconciled",
    });

  if (i?.raBillId) {
    await db
      .update(raBillsTable)
      .set({ status: "paid", paidAt: new Date() })
      .where(eq(raBillsTable.id, i.raBillId));
  }

  await emitWorkflowEvent({
    type: "invoice_updated",
    projectId: i!.projectId,
    actorId: me.id,
    targetRoles: ["project_manager"],
    entityType: "invoice",
    entityId: i!.id,
    title: `Invoice Reconciled: ${i!.invoiceNumber}`,
    message: `${i!.invoiceNumber} bank receipt reconciled.`,
    link: `/finance/ar`,
    auditActivity: `Reconciled Client Invoice ${i!.invoiceNumber}`,
    payload: { status: i!.status, invoiceNumber: i!.invoiceNumber },
  });

  res.json(fAmt(i!));
});

router.post("/invoices/:id/close", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(invoicesTable).where(eq(invoicesTable.id, id));
  if (!existing) {
    res.status(404).json({ error: "Invoice not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["reconciled", "paid"], "close invoice", me?.activeRole)) return;

  const [i] = await updateReturning(db, invoicesTable, eq(invoicesTable.id, id), {
      status: "closed",
      closedAt: new Date(),
    });

  await emitWorkflowEvent({
    type: "invoice_updated",
    projectId: i!.projectId,
    actorId: me.id,
    entityType: "invoice",
    entityId: i!.id,
    auditActivity: `Closed Client Invoice ${i!.invoiceNumber}`,
    payload: { status: i!.status, invoiceNumber: i!.invoiceNumber },
  });

  res.json(fAmt(i!));
});

// ============================================================================
// 4. Track 2: Vendor Invoices & 3-Way PO/GRN Matching (AP)
// ============================================================================
router.get("/vendor-invoices", async (req, res): Promise<void> => {
  const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
  const projectId = parseOptionalPositiveIntQuery(req, res, "projectId");
  if (projectId === null) return;

  if (projectId && !isOrgWide && !visibleProjectIds?.has(projectId)) {
    res.json([]);
    return;
  }

  const baseQuery = db
    .select({
      v: vendorInvoicesTable,
      p: projectsTable.name,
      vn: vendorsTable.name,
      poNumber: purchaseOrdersTable.poNumber,
      poTotal: purchaseOrdersTable.totalAmount,
      poInspectionStatus: purchaseOrdersTable.inspectionStatus,
      poGrn: purchaseOrdersTable.grnNumber,
    })
    .from(vendorInvoicesTable)
    .leftJoin(projectsTable, eq(projectsTable.id, vendorInvoicesTable.projectId))
    .leftJoin(vendorsTable, eq(vendorsTable.id, vendorInvoicesTable.vendorId))
    .leftJoin(
      purchaseOrdersTable,
      eq(purchaseOrdersTable.id, vendorInvoicesTable.purchaseOrderId),
    );

  const rows = projectId
    ? await baseQuery
        .where(and(eq(vendorInvoicesTable.tenantId, tenantId), eq(vendorInvoicesTable.projectId, projectId)))
        .orderBy(desc(vendorInvoicesTable.createdAt))
    : await baseQuery.where(eq(vendorInvoicesTable.tenantId, tenantId)).orderBy(desc(vendorInvoicesTable.createdAt));

  const filtered = isOrgWide
    ? rows
    : rows.filter((r) => r.v.projectId != null && visibleProjectIds?.has(Number(r.v.projectId)));

  res.json(
    filtered.map((r) => ({
      ...fVendorInv(r.v),
      projectName: r.p,
      vendorName: r.vn,
      poNumber: r.poNumber,
      poTotalAmount: r.poTotal ? Number(r.poTotal) : null,
      poInspectionStatus: r.poInspectionStatus,
      poGrnNumber: r.poGrn,
    })),
  );
});

router.post("/vendor-invoices", async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const me = await resolveRequestUser(req);
  const tenantId = Number(me.tenantId) || 1;
  if (b.projectId && !(await ensureProjectAccess(req, res, b.projectId))) return;
  const invoiceNumber =
    b.invoiceNumber || (await generateNumber("VINV", vendorInvoicesTable));
  const amount = Number(b.amount || 0);

  let poAmount: number | null = null;
  let grnNumber: string | null = null;
  let isMatched = false;
  let status = b.status || "received";
  let discrepancyType: string | null = null;
  let discrepancyNotes = b.discrepancyNotes || null;

  if (b.purchaseOrderId) {
    const [po] = await db
      .select()
      .from(purchaseOrdersTable)
      .where(eq(purchaseOrdersTable.id, b.purchaseOrderId));

    if (po) {
      poAmount = Number(po.totalAmount || 0);
      grnNumber = po.grnNumber || null;

      // Automated 3-way match
      const amountMatches = Math.abs(amount - poAmount) <= 1; // minor rounding allowance
      const inspectionPassed = po.inspectionStatus === "passed";

      if (amountMatches && inspectionPassed) {
        isMatched = true;
        status = "matched";
      } else if (!amountMatches) {
        isMatched = false;
        status = "discrepancy";
        discrepancyType = "price_variance";
        const diff = amount - poAmount;
        discrepancyNotes = `Invoiced amount ${amount.toLocaleString()} ${diff > 0 ? "exceeds" : "is below"} PO amount ${poAmount.toLocaleString()} by ${Math.abs(diff).toLocaleString()}.`;
      } else if (!inspectionPassed) {
        isMatched = false;
        status = "discrepancy";
        discrepancyType = "inspection_pending";
        discrepancyNotes = `PO goods receipt inspection is '${po.inspectionStatus}'. Cannot approve payment prior to QC pass.`;
      }
    }
  }

  const [vi] = await insertReturning(db, vendorInvoicesTable, {
      tenantId,
      projectId: b.projectId,
      vendorId: b.vendorId,
      purchaseOrderId: b.purchaseOrderId ?? null,
      invoiceNumber,
      amount: String(amount),
      invoiceDate: b.invoiceDate || new Date().toISOString().split("T")[0],
      dueDate: b.dueDate || null,
      taxAmount: b.taxAmount ? String(b.taxAmount) : null,
      poAmount: poAmount ? String(poAmount) : null,
      grnNumber,
      isMatched,
      matchedAt: isMatched ? new Date() : null,
      discrepancyType,
      discrepancyNotes,
      status,
    });

  await emitWorkflowEvent({
    type: "vendor_invoice_updated",
    projectId: vi!.projectId,
    actorId: me.id,
    targetRoles: ["admin", "accountant", "project_manager"],
    entityType: "vendor_invoice",
    entityId: vi!.id,
    auditActivity: `Logged vendor invoice ${vi!.invoiceNumber} (${vi!.status})`,
    payload: { id: vi!.id, invoiceNumber: vi!.invoiceNumber, status: vi!.status },
  });

  res.status(201).json(fVendorInv(vi!));
});

router.post("/vendor-invoices/:id/match", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const me = await resolveRequestUser(req);
  const [vi] = await db.select().from(vendorInvoicesTable).where(eq(vendorInvoicesTable.id, id));

  if (!assertSameTenant(res, vi, me.tenantId, "Vendor Invoice")) {
    return;
  }

  if (!assertTransition(res, vi.status, ["received", "matched", "discrepancy"], "3-way match vendor invoice", me?.activeRole)) return;

  if (!vi.purchaseOrderId) {
    res.status(400).json({ error: "Invoice has no linked Purchase Order" });
    return;
  }

  const [po] = await db
    .select()
    .from(purchaseOrdersTable)
    .where(eq(purchaseOrdersTable.id, vi.purchaseOrderId));

  if (!po) {
    res.status(404).json({ error: "Linked Purchase Order not found" });
    return;
  }

  const invAmt = Number(vi.amount);
  const poAmt = Number(po.totalAmount);
  const amountMatches = Math.abs(invAmt - poAmt) <= 1;
  const inspectionPassed = po.inspectionStatus === "passed";

  let status = vi.status;
  let isMatched = false;
  let discrepancyType: string | null = null;
  let discrepancyNotes = vi.discrepancyNotes;

  if (amountMatches && inspectionPassed) {
    isMatched = true;
    status = "matched";
    discrepancyNotes = null;
  } else if (!amountMatches) {
    isMatched = false;
    status = "discrepancy";
    discrepancyType = "price_variance";
    const diff = invAmt - poAmt;
    discrepancyNotes = `Invoiced amount ${invAmt.toLocaleString()} ${diff > 0 ? "exceeds" : "is below"} PO amount ${poAmt.toLocaleString()} by ${Math.abs(diff).toLocaleString()}.`;
  } else {
    isMatched = false;
    status = "discrepancy";
    discrepancyType = "inspection_pending";
    discrepancyNotes = `Goods receipt inspection is '${po.inspectionStatus}'. Awaiting QC pass.`;
  }

  const [updated] = await updateReturning(db, vendorInvoicesTable, and(eq(vendorInvoicesTable.id, id), eq(vendorInvoicesTable.tenantId, me.tenantId)), {
      poAmount: String(poAmt),
      grnNumber: po.grnNumber,
      isMatched,
      matchedAt: isMatched ? new Date() : null,
      status,
      discrepancyType,
      discrepancyNotes,
    });

  if (isMatched && updated) {
    emitErpWebhookEvent(me.tenantId, "vendor_bill.matched", {
      vendorInvoiceId: updated.id,
      invoiceNumber: updated.invoiceNumber,
      poAmount: poAmt,
      amount: Number(updated.amount),
    });
  }

  await emitWorkflowEvent({
    type: "vendor_invoice_updated",
    projectId: updated!.projectId,
    actorId: me.id,
    targetRoles: ["admin", "accountant", "project_manager", "procurement_officer"],
    entityType: "vendor_invoice",
    entityId: updated!.id,
    auditActivity: `3-way match on ${updated!.invoiceNumber} -> ${updated!.status}`,
    payload: { id: updated!.id, status: updated!.status, isMatched },
  });

  res.json(fVendorInv(updated!));
});

router.post("/vendor-invoices/:id/raise-discrepancy", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(vendorInvoicesTable).where(eq(vendorInvoicesTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "Vendor invoice not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["received", "matched", "discrepancy", "approved_for_payment"], "flag discrepancy on vendor invoice", me?.activeRole)) return;
  const { discrepancyType, notes } = req.body ?? {};

  const [vi] = await updateReturning(db, vendorInvoicesTable, eq(vendorInvoicesTable.id, id), {
      status: "discrepancy",
      isMatched: false,
      discrepancyType: discrepancyType || "rate_mismatch",
      discrepancyNotes: notes || "Discrepancy raised by commercial manager.",
      discrepancyRaisedAt: new Date(),
      discrepancyRaisedById: me.id,
    });

  await emitWorkflowEvent({
    type: "vendor_invoice_updated",
    projectId: vi!.projectId,
    actorId: me.id,
    targetRoles: ["procurement_officer", "project_manager"],
    entityType: "vendor_invoice",
    entityId: vi!.id,
    title: `AP Discrepancy Flagged: ${vi!.invoiceNumber}`,
    message: `${vi!.invoiceNumber} flagged (${vi!.discrepancyType}): ${vi!.discrepancyNotes}`,
    link: `/finance/ap`,
    auditActivity: `Flagged discrepancy on Vendor Invoice ${vi!.invoiceNumber}`,
    payload: { status: vi!.status, invoiceNumber: vi!.invoiceNumber },
  });

  res.json(fVendorInv(vi!));
});

router.post("/vendor-invoices/:id/resolve-discrepancy", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(vendorInvoicesTable).where(eq(vendorInvoicesTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "Vendor invoice not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["discrepancy"], "resolve vendor invoice discrepancy", me?.activeRole)) return;
  const { resolutionNotes, adjustedAmount } = req.body ?? {};

  const updateFields: Record<string, any> = {
    status: "matched",
    isMatched: true,
    resolutionNotes: resolutionNotes || "Variance resolved and approved by commercial controller.",
    resolvedAt: new Date(),
  };

  if (adjustedAmount !== undefined && adjustedAmount !== null && !isNaN(Number(adjustedAmount))) {
    updateFields.amount = String(Number(adjustedAmount));
  }

  const [vi] = await updateReturning(db, vendorInvoicesTable, eq(vendorInvoicesTable.id, id), updateFields);

  await emitWorkflowEvent({
    type: "vendor_invoice_updated",
    projectId: vi!.projectId,
    actorId: me.id,
    targetRoles: ["accountant", "project_manager"],
    entityType: "vendor_invoice",
    entityId: vi!.id,
    title: `AP Variance Resolved: ${vi!.invoiceNumber}`,
    message: `${vi!.invoiceNumber} 3-way matched and cleared for payment approval.`,
    link: `/finance/ap`,
    auditActivity: `Resolved discrepancy on Vendor Invoice ${vi!.invoiceNumber}`,
    payload: { status: vi!.status, invoiceNumber: vi!.invoiceNumber },
  });

  res.json(fVendorInv(vi!));
});

router.post("/vendor-invoices/:id/approve", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(vendorInvoicesTable).where(eq(vendorInvoicesTable.id, id));
  if (!assertSameTenant(res, existing, me.tenantId, "Vendor Invoice")) {
    return;
  }
  if (!assertTransition(res, existing.status, ["matched"], "approve vendor invoice for payment", me?.activeRole, false)) {
    return;
  }
  if (!existing.isMatched) {
    res.status(400).json({
      error: `Cannot approve vendor invoice while status is "${existing.status}" (3-way match required first).`,
    });
    return;
  }

  const [vi] = await updateReturning(db, vendorInvoicesTable, eq(vendorInvoicesTable.id, id), {
      status: "approved_for_payment",
      approvedById: me.id,
      approvedAt: new Date(),
    });

  await emitWorkflowEvent({
    type: "vendor_invoice_updated",
    tenantId: me.tenantId,
    projectId: vi!.projectId,
    actorId: me.id,
    targetRoles: ["accountant"],
    entityType: "vendor_invoice",
    entityId: vi!.id,
    title: `Vendor Bill Approved: ${vi!.invoiceNumber}`,
    message: `${vi!.invoiceNumber} approved for payout scheduling.`,
    link: `/finance/ap`,
    auditActivity: `Approved Vendor Invoice ${vi!.invoiceNumber}`,
    payload: { status: vi!.status, invoiceNumber: vi!.invoiceNumber },
  });

  emitErpWebhookEvent(me.tenantId, "vendor_bill.matched", {
    vendorInvoiceId: vi!.id,
    invoiceNumber: vi!.invoiceNumber,
    status: vi!.status,
    amount: Number(vi!.amount),
  });

  res.json(fVendorInv(vi!));
});

router.post("/vendor-invoices/:id/schedule-payment", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(vendorInvoicesTable).where(eq(vendorInvoicesTable.id, id));
  if (!existing) {
    res.status(404).json({ error: "Vendor invoice not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["approved_for_payment", "matched"], "schedule vendor payment", me?.activeRole)) return;
  const { scheduledPaymentDate } = req.body ?? {};

  const [vi] = await updateReturning(db, vendorInvoicesTable, eq(vendorInvoicesTable.id, id), {
      status: "scheduled",
      scheduledPaymentDate:
        toDateOnlyOrNull(scheduledPaymentDate) ||
        new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0],
    });

  await emitWorkflowEvent({
    type: "vendor_invoice_updated",
    projectId: vi!.projectId,
    actorId: me.id,
    targetRoles: ["project_manager", "procurement_officer"],
    entityType: "vendor_invoice",
    entityId: vi!.id,
    auditActivity: `Scheduled Vendor Invoice ${vi!.invoiceNumber}`,
    payload: { status: vi!.status, invoiceNumber: vi!.invoiceNumber },
  });

  res.json(fVendorInv(vi!));
});

router.post("/vendor-invoices/:id/process-payment", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const b = req.body ?? {};
  const me = await resolveRequestUser(req);

  const [existing] = await db
    .select()
    .from(vendorInvoicesTable)
    .where(eq(vendorInvoicesTable.id, id));

  if (!assertSameTenant(res, existing, me.tenantId, "Vendor Invoice")) {
    return;
  }
  if (!assertTransition(res, existing.status, ["approved_for_payment", "scheduled", "matched"], "process vendor payment", me?.activeRole)) return;

  const paidAmount = Number(b.paidAmount || existing.amount);
  const paymentDate = b.paymentDate || new Date().toISOString().split("T")[0];
  const paymentReference = b.paymentReference || "UTR-CORP-" + Date.now();
  const paymentMode = b.paymentMode || "neft";

  const [vi] = await updateReturning(db, vendorInvoicesTable, and(eq(vendorInvoicesTable.id, id), eq(vendorInvoicesTable.tenantId, me.tenantId)), {
      status: "paid",
      paymentDate,
      paidAmount: String(paidAmount),
      paymentReference,
      paymentMode,
      paidById: me.id,
    });

  emitErpWebhookEvent(me.tenantId, "payment.recorded", {
    direction: "outflow",
    vendorInvoiceId: vi!.id,
    invoiceNumber: vi!.invoiceNumber,
    paidAmount,
    paymentDate,
    paymentReference,
  });

  // Synchronize Project Budget Actual Expenditure accurately and release PO committed balance
  if (existing.projectId) {
    let linkedBudgetItemId: number | null = null;
    if (existing.purchaseOrderId) {
      const [linkedPo] = await db
        .select({ budgetItemId: purchaseOrdersTable.budgetItemId })
        .from(purchaseOrdersTable)
        .where(eq(purchaseOrdersTable.id, existing.purchaseOrderId))
        .limit(1);
      linkedBudgetItemId = linkedPo?.budgetItemId ?? null;
    }
    await syncBudgetActuals(
      existing.projectId,
      "MAT",
      paidAmount,
      "Material & Procurement Purchases",
      linkedBudgetItemId,
    );
    if (existing.purchaseOrderId) {
      const releaseAmt = Number(existing.poAmount || existing.amount || paidAmount);
      if (Number.isFinite(releaseAmt) && releaseAmt > 0) {
        const budgetRows = await db
          .select()
          .from(budgetItemsTable)
          .where(eq(budgetItemsTable.projectId, existing.projectId));
        const committedTarget =
          (linkedBudgetItemId
            ? budgetRows.find((b) => Number(b.id) === Number(linkedBudgetItemId) && Number(b.committed || 0) > 0)
            : undefined) ||
          budgetRows.find((b) => Number(b.committed || 0) > 0 && b.costCode.toUpperCase() === "MAT") ||
          budgetRows.find((b) => Number(b.committed || 0) > 0);
        if (committedTarget) {
          await db
            .update(budgetItemsTable)
            .set({ committed: sql`GREATEST(0, COALESCE(committed, 0) - ${releaseAmt})` })
            .where(eq(budgetItemsTable.id, committedTarget.id));
        }
      }
    }
  }

  const paidStr = await formatTenantMoney(paidAmount, Number(me.tenantId) || 1);
  await emitWorkflowEvent({
    type: "vendor_invoice_updated",
    projectId: existing.projectId,
    actorId: me.id,
    targetRoles: ["project_manager", "procurement_officer"],
    entityType: "vendor_invoice",
    entityId: existing.id,
    title: `Vendor Paid: ${existing.invoiceNumber}`,
    message: `${paidStr} disbursed via ${paymentMode.toUpperCase()} (${paymentReference}).`,
    link: `/finance/ap`,
    auditActivity: `Paid Vendor Invoice ${existing.invoiceNumber} (${paidStr})`,
    payload: { status: "paid", invoiceNumber: existing.invoiceNumber, paidAmount },
  });

  res.json(fVendorInv(vi!));
});

router.post("/finance/reset-track2-demo", gateInProduction, async (req, res): Promise<void> => {
  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const tenantId = Number(me?.tenantId) || 1;
  await db
    .update(vendorInvoicesTable)
    .set({
      status: "received",
      isMatched: false,
      matchedAt: null,
      resolutionNotes: null,
      resolvedAt: null,
    })
    .where(and(eq(vendorInvoicesTable.tenantId, tenantId), eq(vendorInvoicesTable.invoiceNumber, "VINV-2026-REC01")));

  await db
    .update(vendorInvoicesTable)
    .set({
      status: "discrepancy",
      isMatched: false,
      matchedAt: null,
      amount: "1495000",
      discrepancyType: "price_variance",
      discrepancyNotes: "Invoiced amount 14,95,000 exceeds PO amount 14,50,000 by 45,000 (unapproved expediting surcharge).",
      resolutionNotes: null,
      resolvedAt: null,
    })
    .where(and(eq(vendorInvoicesTable.tenantId, tenantId), eq(vendorInvoicesTable.invoiceNumber, "VINV-2026-DISC02")));

  res.json({ success: true, message: "Track 2 demo states reset successfully." });
});

router.post("/finance/reset-track3-demo", gateInProduction, async (req, res): Promise<void> => {
  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const tenantId = Number(me?.tenantId) || 1;
  await db
    .update(expensesTable)
    .set({
      status: "submitted",
      approvedById: null,
      approvedAt: null,
      settledAt: null,
      settlementReference: null,
    })
    .where(and(eq(expensesTable.tenantId, tenantId), eq(expensesTable.billReferenceNumber, "CM-NF-8821")));

  await db
    .update(expensesTable)
    .set({
      status: "approved",
      settledAt: null,
      settlementReference: null,
    })
    .where(and(eq(expensesTable.tenantId, tenantId), eq(expensesTable.billReferenceNumber, "IOC-PUN-0912")));

  res.json({ success: true, message: "Track 3 demo states reset successfully." });
});

// ============================================================================
// 5. Track 3: Site Petty Cash & Field Purchases (Spot Procurements)
// ============================================================================
router.get("/expenses", async (req, res): Promise<void> => {
  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const tenantId = Number(me?.tenantId) || 1;
  const role = me?.activeRole || "viewer";
  const isCommercialViewer =
    role === "admin" ||
    role === "super_admin" ||
    role === "accountant" ||
    role === "project_manager" ||
    role.includes("project_manager");
  const mineOnly = req.query.mine === "true" || !isCommercialViewer;
  const projectId = parseOptionalPositiveIntQuery(req, res, "projectId");
  if (projectId === null) return;

  if (projectId) {
    const [proj] = await db
      .select()
      .from(projectsTable)
      .where(eq(projectsTable.id, projectId));
    if (!proj || !isProjectVisibleToUser(proj, me)) {
      res.json([]);
      return;
    }
  }

  const baseQuery = db
    .select({
      e: expensesTable,
      p: projectsTable.name,
      u: usersTable.name,
      proj: projectsTable,
    })
    .from(expensesTable)
    .leftJoin(projectsTable, eq(projectsTable.id, expensesTable.projectId))
    .leftJoin(usersTable, eq(usersTable.id, expensesTable.submittedById));

  const rows = projectId
    ? await baseQuery
        .where(and(eq(expensesTable.tenantId, tenantId), eq(expensesTable.projectId, projectId)))
        .orderBy(desc(expensesTable.expenseDate), desc(expensesTable.id))
    : await baseQuery
        .where(eq(expensesTable.tenantId, tenantId))
        .orderBy(desc(expensesTable.expenseDate), desc(expensesTable.id));

  const accessibleRows = rows.filter((r) => {
    if (mineOnly && Number(r.e.submittedById) !== Number(me?.id)) {
      return false;
    }
    if (!r.proj) return true;
    return isProjectVisibleToUser(r.proj, me);
  });

  res.json(
    accessibleRows.map((r) => ({
      ...fExp(r.e),
      projectName: r.p,
      submittedByName: r.u,
    })),
  );
});

function processReceipt(receiptUrl?: string | null, tenantId = 1): string | null {
  if (!receiptUrl) return null;
  if (!receiptUrl.startsWith("data:")) return receiptUrl;
  try {
    const matches = receiptUrl.match(/^data:([^;]+)(?:;[^,]*)?;base64,(.+)$/);
    if (!matches || matches.length !== 3) return receiptUrl;
    const mime = matches[1];
    const data = matches[2];
    let ext = "png";
    if (mime.includes("jpeg") || mime.includes("jpg")) ext = "jpg";
    else if (mime.includes("pdf")) ext = "pdf";
    else if (mime.includes("webp")) ext = "webp";

    const uploadsDir = path.join(resolveUploadsDir(), "tenants", String(tenantId));
    fs.mkdirSync(uploadsDir, { recursive: true });
    const filename = `receipt_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${ext}`;
    const filePath = path.join(uploadsDir, filename);
    fs.writeFileSync(filePath, Buffer.from(data, "base64"));
    return `/api/uploads/tenants/${tenantId}/${filename}`;
  } catch (e) {
    console.error("Failed to save base64 receipt file:", e);
    return receiptUrl;
  }
}

router.post("/expenses", async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const projectId = Number(b.projectId);
  const amount = Number(b.amount);
  const rawDesc = b.description || b.notes || (b.category ? `Expense: ${String(b.category).replace(/_/g, " ")}` : "Site expense");
  const description = String(rawDesc).trim().slice(0, 255);

  if (!projectId || isNaN(projectId) || isNaN(amount) || amount <= 0 || !description) {
    res.status(400).json({
      error: "projectId, positive amount, and description are required",
    });
    return;
  }

  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));

  const [proj] = await db
    .select()
    .from(projectsTable)
    .where(eq(projectsTable.id, projectId));
  if (!proj) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  if (!isProjectVisibleToUser(proj, me)) {
    res.status(403).json({ error: "Access denied. You are not assigned to this project." });
    return;
  }

  const ALLOWED_PAYMENT_MODES = new Set(["petty_cash", "reimbursement", "advance_request", "upi_site"]);
  const expenseDate = b.expenseDate || new Date().toISOString().split("T")[0];
  const paymentMode = ALLOWED_PAYMENT_MODES.has(String(b.paymentMode || ""))
    ? String(b.paymentMode)
    : "petty_cash";
  const processedReceipt = processReceipt(b.receiptUrl, Number(me.tenantId) || 1);

  const requestedStatus = b.status === "draft" ? "draft" : "submitted";

  const [e] = await insertReturning(db, expensesTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId,
      description,
      amount: String(amount),
      category: b.category || "materials",
      expenseDate,
      receiptUrl: processedReceipt,
      paymentMode,
      vendorOrShopName: b.vendorOrShopName ? String(b.vendorOrShopName).slice(0, 255) : null,
      billReferenceNumber: b.billReferenceNumber ? String(b.billReferenceNumber).slice(0, 64) : null,
      materialName: b.materialName ? String(b.materialName).slice(0, 255) : null,
      materialQuantity: b.materialQuantity ? String(b.materialQuantity) : null,
      materialUnit: b.materialUnit ? String(b.materialUnit).slice(0, 32) : null,
      creditedToInventory: false,
      budgetItemId: b.budgetItemId ? Number(b.budgetItemId) : null,
      status: requestedStatus,
      submittedById: me.id,
    });

  const expPostStr = await formatTenantMoney(amount, Number(me.tenantId) || 1);
  await emitWorkflowEvent({
    type: "expense_updated",
    projectId: e!.projectId,
    actorId: me.id,
    targetRoles: ["project_manager", "admin", "accountant"],
    entityType: "expense",
    entityId: e!.id,
    title: `Site Expense Request: ${expPostStr}`,
    message: `${description} submitted by ${me.name || "Site Team"} for PM approval.`,
    link: `/approvals`,
    auditActivity: `Submitted expense #${e!.id} (${expPostStr})`,
    payload: { status: e!.status, amount, paymentMode },
  });

  res.status(201).json(fExp(e!));
});

router.post("/expenses/quick-voucher", async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const projectId = Number(b.projectId);
  const amount = Number(b.amount);
  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const siteTerm = (me as any)?.terminology?.siteLabel || "Field";
  const rawDesc = b.description || b.notes || (b.category ? `${siteTerm} expense: ${String(b.category).replace(/_/g, " ")}` : `${siteTerm} petty cash claim`);
  const description = String(rawDesc).trim().slice(0, 255);

  if (!projectId || isNaN(projectId) || isNaN(amount) || amount <= 0 || !description) {
    res.status(400).json({
      error: "projectId, positive amount, and description are required",
    });
    return;
  }

  const [proj] = await db
    .select()
    .from(projectsTable)
    .where(eq(projectsTable.id, projectId));
  if (!proj) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  if (!isProjectVisibleToUser(proj, me)) {
    res.status(403).json({ error: "Access denied. You are not assigned to this project." });
    return;
  }

  const ALLOWED_PAYMENT_MODES = new Set(["petty_cash", "reimbursement", "advance_request", "upi_site"]);
  const expenseDate =
    b.expenseDate || new Date().toISOString().split("T")[0];
  const paymentMode = ALLOWED_PAYMENT_MODES.has(String(b.paymentMode || ""))
    ? String(b.paymentMode)
    : "petty_cash";
  const processedReceipt = processReceipt(b.receiptUrl, Number(me.tenantId) || 1);

  let creditedToInventory = false;

  // Auto-credit Site Inventory if physical materials were purchased on cash
  if (b.materialName && Number(b.materialQuantity) > 0) {
    const qty = Number(b.materialQuantity);
    try {
      const [existingMat] = await db
        .select()
        .from(materialsTable)
        .where(
          and(
            eq(materialsTable.projectId, projectId),
            eq(materialsTable.name, b.materialName),
          ),
        )
        .limit(1);

      if (existingMat) {
        await db
          .update(materialsTable)
          .set({
            quantityOnHand: String(
              Number(existingMat.quantityOnHand || 0) + qty,
            ),
          })
          .where(eq(materialsTable.id, existingMat.id));
      } else {
        await db.insert(materialsTable).values({
          tenantId: Number(me.tenantId) || 1,
          projectId,
          name: b.materialName,
          unit: b.materialUnit || "Nos",
          locationType: "site",
          locationName: "Site Emergency Store",
          quantityOnHand: String(qty),
          quantityCommitted: "0",
          quantityConsumed: "0",
          minimumStock: "10",
          reorderLevel: "5",
          unitCost: String(amount / qty),
        });
      }
      creditedToInventory = true;
    } catch (invErr) {
      console.warn("Failed to credit material inventory on quick voucher:", invErr);
    }
  }

  const [e] = await insertReturning(db, expensesTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId,
      description,
      amount: String(amount),
      category: b.category || "materials",
      expenseDate,
      receiptUrl: processedReceipt,
      paymentMode,
      vendorOrShopName: b.vendorOrShopName ? String(b.vendorOrShopName).slice(0, 255) : null,
      billReferenceNumber: b.billReferenceNumber ? String(b.billReferenceNumber).slice(0, 64) : null,
      materialName: b.materialName ? String(b.materialName).slice(0, 255) : null,
      materialQuantity: b.materialQuantity
        ? String(b.materialQuantity)
        : null,
      materialUnit: b.materialUnit ? String(b.materialUnit).slice(0, 32) : null,
      creditedToInventory: Boolean(creditedToInventory),
      budgetItemId: b.budgetItemId ? Number(b.budgetItemId) : null,
      status: "submitted",
      submittedById: me.id,
    });

  const qvStr = await formatTenantMoney(amount, Number(me.tenantId) || 1);
  await emitWorkflowEvent({
    type: "expense_updated",
    projectId: e!.projectId,
    actorId: me.id,
    targetRoles: ["project_manager", "admin", "accountant"],
    entityType: "expense",
    entityId: e!.id,
    title: `Site Expense Request: ${qvStr}`,
    message: `${description} submitted by ${me.name || "Site Team"} for approval.`,
    link: `/approvals`,
    auditActivity: `Submitted expense request #${e!.id} (${qvStr})`,
    payload: { status: e!.status, amount, paymentMode },
  });

  res.status(201).json(fExp(e!));
});

router.post("/expenses/:id/approve", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(expensesTable).where(eq(expensesTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "Expense not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["submitted", "draft"], "approve expense", me?.activeRole, false)) return;

  const [e] = await updateReturning(db, expensesTable, eq(expensesTable.id, id), {
      status: "approved",
      approvedById: me.id,
      approvedAt: new Date(),
    });

  await syncBudgetActuals(
    e!.projectId,
    "SITE_EXP",
    Number(e!.amount),
    "Site Petty Cash & Field Expenses",
    e!.budgetItemId ?? null,
  );

  const expAppStr = await formatTenantMoney(e!.amount, Number(me.tenantId) || 1);
  await emitWorkflowEvent({
    type: "expense_updated",
    projectId: e!.projectId,
    actorId: me.id,
    targetRoles: ["accountant"],
    targetUserIds: [existing.submittedById],
    entityType: "expense",
    entityId: e!.id,
    title: `Expense Approved: ${expAppStr}`,
    message: `${e!.description} approved by PM and ready for settlement.`,
    link: `/finance`,
    auditActivity: `Approved expense #${e!.id} (${expAppStr})`,
    payload: { status: e!.status },
  });

  res.json(fExp(e!));
});

router.post("/expenses/:id/reject", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(expensesTable).where(eq(expensesTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "Expense not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["submitted", "draft"], "reject expense", me?.activeRole)) return;

  const rejectionReason = req.body?.rejectionReason || req.body?.reason || "Rejected by Project Manager";
  const [e] = await updateReturning(db, expensesTable, eq(expensesTable.id, id), {
      status: "rejected",
      rejectedById: me.id,
      rejectedAt: new Date(),
      rejectionReason,
    });

  const expRejStr = await formatTenantMoney(e!.amount, Number(me.tenantId) || 1);
  await emitWorkflowEvent({
    type: "expense_updated",
    projectId: e!.projectId,
    actorId: me.id,
    targetUserIds: [existing.submittedById],
    entityType: "expense",
    entityId: e!.id,
    title: `Expense Rejected: ${expRejStr}`,
    message: `${e!.description} rejected: ${rejectionReason}`,
    link: `/finance`,
    auditActivity: `Rejected expense #${e!.id}: ${rejectionReason}`,
    payload: { status: "rejected", rejectionReason },
  });

  res.json(fExp(e!));
});

router.post("/expenses/:id/settle", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(expensesTable).where(eq(expensesTable.id, id)).limit(1);
  if (!assertSameTenant(res, existing, me.tenantId, "Expense")) {
    return;
  }
  if (!assertTransition(res, existing.status, ["approved"], "settle expense", me?.activeRole)) return;
  const b = req.body ?? {};

  const [e] = await updateReturning(db, expensesTable, and(eq(expensesTable.id, id), eq(expensesTable.tenantId, me.tenantId)), {
      status: "settled",
      settledById: me.id,
      settledAt: new Date(),
      settlementReference:
        b.settlementReference || "FLOAT-SETTLE-" + Date.now(),
    });

  emitErpWebhookEvent(me.tenantId, "payment.recorded", {
    direction: "petty_cash_settlement",
    expenseId: e!.id,
    amount: Number(e!.amount),
    settlementReference: e!.settlementReference,
  });

  const expSetStr = await formatTenantMoney(e!.amount, Number(me.tenantId) || 1);
  await emitWorkflowEvent({
    type: "expense_updated",
    projectId: e!.projectId,
    actorId: me.id,
    targetRoles: ["project_manager"],
    targetUserIds: [existing.submittedById],
    entityType: "expense",
    entityId: e!.id,
    title: `Expense Settled: ${expSetStr}`,
    message: `${e!.description} reimbursed/settled (${e!.settlementReference}).`,
    link: `/finance`,
    auditActivity: `Settled expense #${e!.id} (${e!.settlementReference})`,
    payload: { status: "settled" },
  });

  res.json(fExp(e!));
});

router.delete("/expenses/:id", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(expensesTable).where(eq(expensesTable.id, id)).limit(1);
  if (!assertSameTenant(res, existing, Number(me.tenantId) || 1, "Expense request")) return;

  const isSubmitter = Number(existing.submittedById) === Number(me.id);
  const isAdmin = me?.activeRole === "admin" || me?.activeRole === "super_admin";
  if (!isSubmitter && !isAdmin) {
    res.status(403).json({ error: "You can only withdraw your own expense requests." });
    return;
  }
  if (!["draft", "submitted"].includes(String(existing.status || ""))) {
    res.status(400).json({
      error: `Cannot withdraw this expense request because it is already ${existing.status}.`,
    });
    return;
  }

  await db.delete(expensesTable).where(and(eq(expensesTable.id, id), eq(expensesTable.tenantId, Number(me.tenantId) || 1)));
  await emitWorkflowEvent({
    type: "expense_updated",
    projectId: existing.projectId,
    actorId: me.id,
    targetRoles: ["project_manager", "admin", "accountant"],
    entityType: "expense",
    entityId: id,
    auditActivity: `Withdrew expense request #${id}`,
    payload: { id, deleted: true },
  });
  res.json({ success: true, id });
});

router.post("/finance/replenish-float", async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req);
  const projectId = parsePositiveIntId(req.body?.projectId);
  const amount = Number(req.body?.amount);
  if (!projectId || !Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ error: "Valid projectId and positive amount are required" });
    return;
  }

  const [project] = await db
    .select()
    .from(projectsTable)
    .where(and(eq(projectsTable.id, projectId), eq(projectsTable.tenantId, Number(me.tenantId) || 1)));

  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }

  const currentFloat = Number(project.pettyCashFloat ?? 0);
  const newFloat = currentFloat + amount;

  await db
    .update(projectsTable)
    .set({ pettyCashFloat: String(newFloat) })
    .where(and(eq(projectsTable.id, projectId), eq(projectsTable.tenantId, Number(me.tenantId) || 1)));

  const repAmtStr = await formatTenantMoney(amount, Number(me.tenantId) || 1);
  const newFloatStr = await formatTenantMoney(newFloat, Number(me.tenantId) || 1);
  await emitWorkflowEvent({
    type: "expense_updated",
    projectId,
    actorId: me.id,
    targetRoles: ["project_manager", "engineer"],
    entityType: "project",
    entityId: projectId,
    title: `Petty Cash Replenished: ${repAmtStr}`,
    message: `Float increased to ${newFloatStr} for ${project.name}.`,
    link: `/finance`,
    auditActivity: `Replenished petty cash float +${repAmtStr} on Project #${projectId}`,
    payload: { projectId, amount, newSanctionedFloat: newFloat },
  });

  res.json({
    projectId,
    previousFloat: currentFloat,
    replenishedAmount: amount,
    newSanctionedFloat: newFloat,
    message: `Replenished ${repAmtStr} to site petty cash float.`,
  });
});

// ============================================================================
// 6. Financial Instruments (BGs, EMDs, Retention Monies)
// ============================================================================
router.get("/financial-instruments", async (req, res): Promise<void> => {
  const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
  const rows = await db
    .select({ f: financialInstrumentsTable, p: projectsTable.name })
    .from(financialInstrumentsTable)
    .leftJoin(
      projectsTable,
      eq(projectsTable.id, financialInstrumentsTable.projectId),
    )
    .where(eq(financialInstrumentsTable.tenantId, tenantId))
    .orderBy(desc(financialInstrumentsTable.createdAt));

  const filtered = isOrgWide
    ? rows
    : rows.filter((r) => r.f.projectId != null && visibleProjectIds?.has(Number(r.f.projectId)));

  res.json(
    filtered.map((r) => ({
      ...fInst(r.f),
      projectName: r.p,
      instrumentNumber: r.f.referenceNumber,
    })),
  );
});

router.post("/financial-instruments", async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const me = await resolveRequestUser(req);
  if (b.projectId && !(await ensureProjectAccess(req, res, b.projectId))) return;
  const [f] = await insertReturning(db, financialInstrumentsTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId: b.projectId ?? null,
      instrumentType: b.instrumentType,
      bgSubType: b.bgSubType ?? null,
      amount: toDecimalStringOrNull(b.amount) ?? "0",
      issueDate: toDateOnlyOrNull(b.issueDate),
      expiryDate: toDateOnlyOrNull(b.expiryDate),
      releaseDate: toDateOnlyOrNull(b.releaseDate),
      bankName: b.bankName || null,
      referenceNumber:
        b.referenceNumber ||
        b.instrumentNumber ||
        (await generateNumber("FI", financialInstrumentsTable)),
      retentionPercent: toDecimalStringOrNull(b.retentionPercent),
      status: b.status ?? "active",
      notes: b.notes ?? null,
      createdById: me.id,
    });

  res.status(201).json(fInst(f!));
});

router.patch("/financial-instruments/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid financial instrument id" }); return; }
  const me = await resolveRequestUser(req);
  const [existingPre] = await db.select().from(financialInstrumentsTable).where(eq(financialInstrumentsTable.id, id)).limit(1);
  if (!assertSameTenant(res, existingPre, me.tenantId, "Financial Instrument")) {
    return;
  }
  const b = req.body ?? {};
  const update: Record<string, unknown> = {};

  for (const k of [
    "instrumentType",
    "bgSubType",
    "issueDate",
    "expiryDate",
    "releaseDate",
    "bankName",
    "referenceNumber",
    "status",
    "notes",
    "projectId",
  ]) {
    if (b[k] !== undefined) {
      if (k === "issueDate" || k === "expiryDate" || k === "releaseDate") {
        update[k] = toDateOnlyOrNull(b[k]);
      } else {
        update[k] = b[k];
      }
    }
  }
  if (b.amount !== undefined) update.amount = toDecimalStringOrNull(b.amount) ?? "0";
  if (b.retentionPercent !== undefined)
    update.retentionPercent = toDecimalStringOrNull(b.retentionPercent);

  if (Object.keys(update).length === 0) {
    const [existing] = await db.select().from(financialInstrumentsTable).where(eq(financialInstrumentsTable.id, id)).limit(1);
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }
    res.json(fInst(existing));
    return;
  }

  const [f] = await updateReturning(db, financialInstrumentsTable, eq(financialInstrumentsTable.id, id), update);

  if (!f) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(fInst(f));
});

export default router;
