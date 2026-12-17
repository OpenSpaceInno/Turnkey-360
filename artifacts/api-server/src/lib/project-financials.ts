import { eq, inArray } from "drizzle-orm";
import {
  db,
  budgetItemsTable,
  communicationsTable,
  equipmentTable,
  equipmentUsageLogsTable,
  expensesTable,
  invoicesTable,
  materialRequestsTable,
  nonConformanceReportsTable,
  punchListItemsTable,
  purchaseOrdersTable,
  qualityChecklistsTable,
  raBillsTable,
  retentionRecordsTable,
  subcontractorWorkOrdersTable,
  tasksTable,
  usersTable,
  variationOrdersTable,
  vendorInvoicesTable,
  workerAttendanceTable,
  workersTable,
} from "@workspace/db";

export interface HikeUpAlert {
  code: string;
  severity: "warning" | "critical";
  title: string;
  message: string;
}

export interface BudgetCategoryBreakdown {
  id: number;
  costCode: string;
  description: string;
  budgeted: number;
  committed: number;
  actual: number;
  projectedSpend: number;
  variance: number;
  overrunPercent: number;
}

export interface ProjectFinancialSnapshot {
  projectId: number;
  originalContractValue: number;
  approvedVariationsTotal: number;
  pendingVariationsTotal: number;
  revisedContractValue: number;
  approvedBudget: number;
  budgetItemsTotal: number;
  overheadPercent: number;
  committedPoSpend: number;
  committedWorkOrders: number;
  committedSpend: number;
  vendorApprovedSpend: number;
  vendorPaidTotal: number;
  siteExpensesApproved: number;
  siteExpensesPending: number;
  labourCost: number;
  equipmentCost: number;
  actualDirectSpend: number;
  directOverheads: number;
  indirectOverheads: number;
  totalOverheads: number;
  totalActualSpend: number;
  totalProjectedCost: number;
  budgetVariance: number;
  plannedMargin: number;
  projectedMargin: number;
  marginPercent: number;
  raBillsCertified: number;
  clientBilled: number;
  clientCollected: number;
  balanceReceivable: number;
  retentionHeld: number;
  netCashFlow: number;
  healthStatus: "healthy" | "watch" | "overrun";
  hikeUpAlerts: HikeUpAlert[];
  categoryBreakdown: BudgetCategoryBreakdown[];
}

export interface ProjectOperationalReviewSnapshot {
  projectId: number;
  tasks: { total: number; completed: number; inProgress: number; inReview?: number; blocked: number };
  dpr: { totalCount: number; approvedCount?: number; latestDate: string | null; latestStatus: string | null; latestAuthor: string | null };
  procurement: { pendingMrs: number; approvedMrs: number; activePos: number; deliveredPos: number };
  quality: { totalItp: number; passedItp: number; failedItp: number; openNcrs: number; openSnags: number };
  billing: { pendingRaBills: number; certifiedRaBills: number; pendingExpenses: number; activeWorkOrders: number };
}

const OVERHEAD_TEXT_RE = /\b(overhead|admin|office|rent|utility|utilities|insurance|permit|head\s*office|site\s*admin)\b/i;

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export async function computeProjectFinancialSnapshots(
  projects: Array<{
    id: number;
    budget?: unknown;
    contractValue?: unknown;
    approvedBudget?: unknown;
    overheadPercent?: unknown;
    pettyCashFloat?: unknown;
  }>,
): Promise<Map<number, ProjectFinancialSnapshot>> {
  const result = new Map<number, ProjectFinancialSnapshot>();
  const projectIds = projects.map((p) => Number(p.id)).filter((id) => Number.isInteger(id) && id > 0);
  if (projectIds.length === 0) return result;

  const [
    vos,
    budgetItems,
    pos,
    workOrders,
    vendorInvoices,
    expenses,
    attendanceRows,
    workers,
    eqLogs,
    equipments,
    raBills,
    invoices,
    retentions,
  ] = await Promise.all([
    db.select().from(variationOrdersTable).where(inArray(variationOrdersTable.projectId, projectIds)),
    db.select().from(budgetItemsTable).where(inArray(budgetItemsTable.projectId, projectIds)),
    db.select().from(purchaseOrdersTable).where(inArray(purchaseOrdersTable.projectId, projectIds)),
    db.select().from(subcontractorWorkOrdersTable).where(inArray(subcontractorWorkOrdersTable.projectId, projectIds)),
    db.select().from(vendorInvoicesTable).where(inArray(vendorInvoicesTable.projectId, projectIds)),
    db.select().from(expensesTable).where(inArray(expensesTable.projectId, projectIds)),
    db.select().from(workerAttendanceTable).where(inArray(workerAttendanceTable.projectId, projectIds)),
    db.select().from(workersTable),
    db.select().from(equipmentUsageLogsTable).where(inArray(equipmentUsageLogsTable.projectId, projectIds)),
    db.select().from(equipmentTable),
    db.select().from(raBillsTable).where(inArray(raBillsTable.projectId, projectIds)),
    db.select().from(invoicesTable).where(inArray(invoicesTable.projectId, projectIds)),
    db.select().from(retentionRecordsTable).where(inArray(retentionRecordsTable.projectId, projectIds)),
  ]);

  const workerRateMap = new Map<number, number>(
    workers.map((w) => [Number(w.id), Number(w.dailyWageRate || 750)]),
  );
  const equipmentMap = new Map<number, any>(
    equipments.map((e) => [Number(e.id), e]),
  );

  // Map POs already covered by non-rejected vendor invoices to prevent double-counting commitments + actuals
  const billedByPoId = new Map<number, number>();
  for (const vi of vendorInvoices) {
    if (vi.purchaseOrderId && vi.status !== "rejected") {
      const pid = Number(vi.purchaseOrderId);
      billedByPoId.set(pid, (billedByPoId.get(pid) || 0) + Number(vi.amount || 0));
    }
  }

  for (const proj of projects) {
    const pid = Number(proj.id);

    const pVos = vos.filter((v) => Number(v.projectId) === pid);
    const approvedVariationsTotal = round2(
      pVos
        .filter((v) => v.status === "client_approved")
        .reduce((s, v) => s + Number(v.totalAmount || 0), 0),
    );
    const pendingVariationsTotal = round2(
      pVos
        .filter((v) => ["draft", "submitted", "pm_approved"].includes(String(v.status || "")))
        .reduce((s, v) => s + Number(v.totalAmount || 0), 0),
    );

    const pBudgetRows = budgetItems.filter((b) => Number(b.projectId) === pid);
    const budgetItemsTotal = round2(pBudgetRows.reduce((s, b) => s + Number(b.budgeted || 0), 0));

    const revisedContractValue = round2(Number(proj.contractValue || proj.budget || 0));
    const originalContractValue = round2(Math.max(0, revisedContractValue - approvedVariationsTotal));
    const approvedBudget = round2(
      Number(proj.approvedBudget || proj.budget || budgetItemsTotal || 0),
    );
    const overheadPercent = Math.max(0, Number(proj.overheadPercent ?? 10));

    // Commitments: Issued/active POs minus amounts already matched onto vendor invoices + active Subcontractor Work Orders
    const pPos = pos.filter(
      (po) =>
        Number(po.projectId) === pid &&
        !["draft", "cancelled", "rejected"].includes(String(po.status || "")),
    );
    const committedPoSpend = round2(
      pPos.reduce((s, po) => {
        const poTotal = Number(po.totalAmount || 0);
        const alreadyBilled = billedByPoId.get(Number(po.id)) || 0;
        return s + Math.max(0, poTotal - alreadyBilled);
      }, 0),
    );

    const pWos = workOrders.filter(
      (wo) =>
        Number(wo.projectId) === pid &&
        !["draft", "terminated", "cancelled"].includes(String(wo.status || "")),
    );
    const committedWorkOrders = round2(pWos.reduce((s, wo) => s + Number(wo.contractAmount || 0), 0));
    const committedSpend = round2(committedPoSpend + committedWorkOrders);

    // Vendor Invoices (AP)
    const pVis = vendorInvoices.filter((vi) => Number(vi.projectId) === pid);
    const vendorApprovedSpend = round2(
      pVis
        .filter((vi) => ["matched", "approved_for_payment", "scheduled", "paid"].includes(String(vi.status || "")))
        .reduce((s, vi) => s + Number(vi.paidAmount || vi.amount || 0), 0),
    );
    const vendorPaidTotal = round2(
      pVis
        .filter((vi) => vi.status === "paid")
        .reduce((s, vi) => s + Number(vi.paidAmount || vi.amount || 0), 0),
    );

    // Site Expenses
    const pExps = expenses.filter((e) => Number(e.projectId) === pid);
    const approvedExpList = pExps.filter((e) =>
      ["approved", "settled", "reimbursed"].includes(String(e.status || "")),
    );
    const siteExpensesApproved = round2(
      approvedExpList.reduce((s, e) => s + Number(e.amount || 0), 0),
    );
    const siteExpensesPending = round2(
      pExps
        .filter((e) => ["draft", "submitted"].includes(String(e.status || "")))
        .reduce((s, e) => s + Number(e.amount || 0), 0),
    );
    const directOverheads = round2(
      approvedExpList
        .filter((e) => OVERHEAD_TEXT_RE.test(`${e.category || ""} ${e.description || ""}`))
        .reduce((s, e) => s + Number(e.amount || 0), 0),
    );

    // Workforce / Labour Payroll (consistent 1.5x OT matching workers.ts)
    const pAtt = attendanceRows.filter((a) => Number(a.projectId) === pid);
    const labourCost = round2(
      pAtt.reduce((s, a) => {
        const rate = workerRateMap.get(Number(a.workerId)) ?? 750;
        const dayFactor = a.status === "present" ? 1 : a.status === "half_day" ? 0.5 : 0;
        const otPay = Number(a.overtimeHours || 0) * ((rate / 8) * 1.5);
        return s + dayFactor * rate + otPay;
      }, 0),
    );

    // Equipment Fuel + Hire Charges (matching equipment.ts)
    const pEqLogs = eqLogs.filter((l) => Number(l.projectId) === pid);
    let equipmentFuel = 0;
    const eqDaysByEquip = new Map<number, Set<string>>();
    const eqHoursByEquip = new Map<number, number>();
    for (const l of pEqLogs) {
      equipmentFuel += Number(l.fuelCost || 0);
      const eid = Number(l.equipmentId);
      eqHoursByEquip.set(eid, (eqHoursByEquip.get(eid) || 0) + Number(l.hoursOperated || 0));
      if (!eqDaysByEquip.has(eid)) eqDaysByEquip.set(eid, new Set());
      if (l.logDate) eqDaysByEquip.get(eid)!.add(String(l.logDate));
    }
    let equipmentHire = 0;
    for (const [eid, daysSet] of eqDaysByEquip.entries()) {
      const eq = equipmentMap.get(eid);
      if (!eq || eq.ownershipType !== "hired") continue;
      const rate = Number(eq.hireRate || 0);
      const activeDays = daysSet.size;
      const hours = eqHoursByEquip.get(eid) || 0;
      if (eq.rateUnit === "hourly") equipmentHire += hours * rate;
      else if (eq.rateUnit === "monthly") equipmentHire += Math.round((activeDays / 30) * rate);
      else equipmentHire += activeDays * rate;
    }
    const equipmentCost = round2(equipmentFuel + equipmentHire);

    const directSiteNonOverhead = Math.max(0, siteExpensesApproved - directOverheads);
    const actualDirectSpend = round2(
      vendorApprovedSpend + directSiteNonOverhead + labourCost + equipmentCost,
    );
    const indirectOverheads = round2((actualDirectSpend * overheadPercent) / 100);
    const totalOverheads = round2(directOverheads + indirectOverheads);
    const totalActualSpend = round2(actualDirectSpend + totalOverheads);
    const totalProjectedCost = round2(totalActualSpend + committedSpend);
    const budgetVariance = round2(approvedBudget - totalProjectedCost);
    const plannedMargin = round2(revisedContractValue - approvedBudget);
    const projectedMargin = round2(revisedContractValue - totalProjectedCost);
    const marginPercent =
      revisedContractValue > 0 ? Math.round((projectedMargin / revisedContractValue) * 1000) / 10 : 0;

    // Billing & Collections
    const pRas = raBills.filter((b) => Number(b.projectId) === pid);
    const raBillsCertified = round2(
      pRas
        .filter((b) =>
          ["approved", "pm_approved", "client_approved", "invoiced", "paid", "certified"].includes(
            String(b.status || ""),
          ),
        )
        .reduce((s, b) => s + Number(b.netBillableAmount || b.grossAmount || b.amount || 0), 0),
    );
    const pInvs = invoices.filter((i) => Number(i.projectId) === pid);
    const clientBilled = round2(
      pInvs.reduce((s, i) => s + Number(i.totalWithTax || i.amount || 0), 0),
    );
    const clientCollected = round2(
      pInvs
        .filter((i) => ["paid", "settled", "reconciled", "closed"].includes(String(i.status || "")))
        .reduce((s, i) => s + Number(i.netReceivedAmount || i.totalWithTax || i.amount || 0), 0),
    );
    const balanceReceivable = round2(Math.max(0, clientBilled - clientCollected));
    const retentionHeld = round2(
      retentions
        .filter((r) => Number(r.projectId) === pid && r.entityType === "client" && r.status === "withheld")
        .reduce((s, r) => s + Number(r.retentionAmount || 0), 0),
    );
    const netCashFlow = round2(clientCollected - (vendorPaidTotal + siteExpensesApproved));

    // Hike-Up / Escalation Risk Alerts
    const hikeUpAlerts: HikeUpAlert[] = [];
    if (approvedBudget > 0 && totalActualSpend > approvedBudget) {
      const overBy = round2(totalActualSpend - approvedBudget);
      hikeUpAlerts.push({
        code: "budget_overrun",
        severity: "critical",
        title: "Budget Overrun Detected",
        message: `Actual spend + overheads exceed the approved budget by ${overBy.toLocaleString("en-IN", { maximumFractionDigits: 0 })}.`,
      });
    } else if (approvedBudget > 0 && totalProjectedCost > approvedBudget) {
      const projectedOver = round2(totalProjectedCost - approvedBudget);
      hikeUpAlerts.push({
        code: "commitment_exceeds_budget",
        severity: "warning",
        title: "Projected Cost Exceeds Budget",
        message: `Including open POs and subcontractor work orders, total exposure exceeds budget by ${projectedOver.toLocaleString("en-IN", { maximumFractionDigits: 0 })}.`,
      });
    }

    if (revisedContractValue > 0 && projectedMargin < 0) {
      hikeUpAlerts.push({
        code: "negative_margin",
        severity: "critical",
        title: "Negative Project Margin",
        message: `Projected total cost exceeds project contract value by ${Math.abs(projectedMargin).toLocaleString("en-IN", { maximumFractionDigits: 0 })}.`,
      });
    } else if (plannedMargin > 0 && projectedMargin < plannedMargin * 0.7) {
      hikeUpAlerts.push({
        code: "margin_erosion",
        severity: "warning",
        title: "Margin Erosion Warning",
        message: `Projected margin (${marginPercent}%) has dropped more than 30% below the planned baseline.`,
      });
    }

    if (pendingVariationsTotal > 0) {
      hikeUpAlerts.push({
        code: "unapproved_vo_exposure",
        severity: "warning",
        title: "Pending Variation Orders",
        message: `${pendingVariationsTotal.toLocaleString("en-IN", { maximumFractionDigits: 0 })} in unapproved Variation Orders is awaiting sign-off.`,
      });
    }

    if (siteExpensesPending > 0 && approvedBudget > 0 && siteExpensesPending > approvedBudget * 0.05) {
      hikeUpAlerts.push({
        code: "pending_expense_backlog",
        severity: "warning",
        title: "Pending Expense Approvals",
        message: `${siteExpensesPending.toLocaleString("en-IN", { maximumFractionDigits: 0 })} in site expenses is pending approval and not yet booked to actuals.`,
      });
    }

    const poBudgetMap = new Map<number, number>();
    for (const po of pPos) {
      if (po.budgetItemId) poBudgetMap.set(Number(po.id), Number(po.budgetItemId));
    }
    const pVendorInvoices = vendorInvoices.filter(
      (vi) =>
        Number(vi.projectId) === pid &&
        ["matched", "approved_for_payment", "scheduled", "paid"].includes(String(vi.status || "")),
    );
    const pApprovedExpenses = expenses.filter(
      (e) =>
        Number(e.projectId) === pid &&
        ["approved", "settled", "reimbursed"].includes(String(e.status || "")),
    );

    const categoryBreakdown: BudgetCategoryBreakdown[] = pBudgetRows.map((b) => {
      const bId = Number(b.id);
      const budgeted = round2(Number(b.budgeted || 0));
      const linkedUnbilledPo = pPos
        .filter((po) => Number(po.budgetItemId) === bId)
        .reduce((s, po) => s + Math.max(0, Number(po.totalAmount || 0) - (billedByPoId.get(Number(po.id)) || 0)), 0);
      const linkedViActual = pVendorInvoices
        .filter((vi) => vi.purchaseOrderId && poBudgetMap.get(Number(vi.purchaseOrderId)) === bId)
        .reduce((s, vi) => s + Number(vi.amount || 0), 0);
      const linkedExpActual = pApprovedExpenses
        .filter((e) => Number(e.budgetItemId) === bId)
        .reduce((s, e) => s + Number(e.amount || 0), 0);

      const committed = round2(Math.max(Number(b.committed || 0), linkedUnbilledPo));
      const actual = round2(Math.max(Number(b.actual || 0), linkedViActual + linkedExpActual));
      const projectedSpend = round2(actual + committed);
      const variance = round2(budgeted - projectedSpend);
      const overrunPercent = budgeted > 0 ? Math.round(((projectedSpend - budgeted) / budgeted) * 1000) / 10 : 0;

      return {
        id: bId,
        costCode: b.costCode,
        description: b.description,
        budgeted,
        committed,
        actual,
        projectedSpend,
        variance,
        overrunPercent,
      };
    });

    const healthStatus: "healthy" | "watch" | "overrun" = hikeUpAlerts.some((a) => a.severity === "critical")
      ? "overrun"
      : hikeUpAlerts.length > 0
        ? "watch"
        : "healthy";

    result.set(pid, {
      projectId: pid,
      originalContractValue,
      approvedVariationsTotal,
      pendingVariationsTotal,
      revisedContractValue,
      approvedBudget,
      budgetItemsTotal,
      overheadPercent,
      committedPoSpend,
      committedWorkOrders,
      committedSpend,
      vendorApprovedSpend,
      vendorPaidTotal,
      siteExpensesApproved,
      siteExpensesPending,
      labourCost,
      equipmentCost,
      actualDirectSpend,
      directOverheads,
      indirectOverheads,
      totalOverheads,
      totalActualSpend,
      totalProjectedCost,
      budgetVariance,
      plannedMargin,
      projectedMargin,
      marginPercent,
      raBillsCertified,
      clientBilled,
      clientCollected,
      balanceReceivable,
      retentionHeld,
      netCashFlow,
      healthStatus,
      hikeUpAlerts,
      categoryBreakdown,
    });
  }

  return result;
}

export async function computeProjectReviewSnapshots(
  projectIdsInput: number[],
): Promise<Map<number, ProjectOperationalReviewSnapshot>> {
  const result = new Map<number, ProjectOperationalReviewSnapshot>();
  const projectIds = projectIdsInput.filter((id) => Number.isInteger(id) && id > 0);
  if (projectIds.length === 0) return result;

  const [tasks, dprComms, mrs, pos, checklists, ncrs, snags, raBills, expenses, workOrders, users] =
    await Promise.all([
      db.select().from(tasksTable).where(inArray(tasksTable.projectId, projectIds)),
      db
        .select()
        .from(communicationsTable)
        .where(inArray(communicationsTable.projectId, projectIds)),
      db.select().from(materialRequestsTable).where(inArray(materialRequestsTable.projectId, projectIds)),
      db.select().from(purchaseOrdersTable).where(inArray(purchaseOrdersTable.projectId, projectIds)),
      db.select().from(qualityChecklistsTable).where(inArray(qualityChecklistsTable.projectId, projectIds)),
      db.select().from(nonConformanceReportsTable).where(inArray(nonConformanceReportsTable.projectId, projectIds)),
      db.select().from(punchListItemsTable).where(inArray(punchListItemsTable.projectId, projectIds)),
      db.select().from(raBillsTable).where(inArray(raBillsTable.projectId, projectIds)),
      db.select().from(expensesTable).where(inArray(expensesTable.projectId, projectIds)),
      db.select().from(subcontractorWorkOrdersTable).where(inArray(subcontractorWorkOrdersTable.projectId, projectIds)),
      db.select({ id: usersTable.id, name: usersTable.name }).from(usersTable),
    ]);

  const userNameMap = new Map<number, string>(users.map((u) => [Number(u.id), u.name]));

  for (const pid of projectIds) {
    const pTasks = tasks.filter((t) => Number(t.projectId) === pid);
    const pDprs = dprComms
      .filter((c) => Number(c.projectId) === pid && String(c.communicationType || "").toLowerCase() === "dpr")
      .sort((a, b) => Number(b.id) - Number(a.id));

    let latestStatus: string | null = null;
    let approvedDprCount = 0;
    const extractDprStatusFromComm = (comm: { subject?: string | null; content?: string | null }): string => {
      const content = String(comm.content || "");
      const metaMatch = content.match(/\[DPR_META\]([\s\S]*?)\[\/DPR_META\]/i);
      if (metaMatch?.[1]) {
        try {
          const parsedMeta = JSON.parse(metaMatch[1]);
          const metaStatus = parsedMeta?.status || parsedMeta?.approvalStatus;
          if (metaStatus) return String(metaStatus).toLowerCase().trim();
        } catch { /* fall through */ }
      }
      const subjectMatch = String(comm.subject || "").match(/\[STATUS:\s*([^\]]+)\]/i);
      if (subjectMatch?.[1]) return subjectMatch[1].toLowerCase().trim();
      if (content.trim().startsWith("{")) {
        try {
          const parsed = JSON.parse(content);
          return String(parsed?.approvalStatus || parsed?.status || "submitted").toLowerCase().trim();
        } catch { /* fall through */ }
      }
      return "submitted";
    };
    if (pDprs.length > 0) {
      latestStatus = extractDprStatusFromComm(pDprs[0]);
      approvedDprCount = pDprs.filter((d) => extractDprStatusFromComm(d) === "approved").length;
    }

    const pMrs = mrs.filter((m) => Number(m.projectId) === pid);
    const pPos = pos.filter((p) => Number(p.projectId) === pid);
    const pItps = checklists.filter((q) => Number(q.projectId) === pid);
    const pNcrs = ncrs.filter((n) => Number(n.projectId) === pid);
    const pSnags = snags.filter((s) => Number(s.projectId) === pid);
    const pRas = raBills.filter((r) => Number(r.projectId) === pid);
    const pExps = expenses.filter((e) => Number(e.projectId) === pid);
    const pWos = workOrders.filter((w) => Number(w.projectId) === pid);

    result.set(pid, {
      projectId: pid,
      tasks: {
        total: pTasks.length,
        completed: pTasks.filter((t) => t.status === "completed").length,
        inProgress: pTasks.filter((t) => t.status === "in_progress").length,
        inReview: pTasks.filter((t) => t.status === "review").length,
        blocked: pTasks.filter((t) => t.status === "blocked" || t.status === "on_hold").length,
      },
      dpr: {
        totalCount: pDprs.length,
        approvedCount: approvedDprCount,
        latestDate: pDprs[0]?.communicationDate ? new Date(pDprs[0].communicationDate).toISOString() : null,
        latestStatus,
        latestAuthor: pDprs[0]?.createdById ? userNameMap.get(Number(pDprs[0].createdById)) || null : null,
      },
      procurement: {
        pendingMrs: pMrs.filter((m) => m.status === "pending").length,
        approvedMrs: pMrs.filter((m) => ["approved", "rfq_created", "po_issued"].includes(String(m.status || ""))).length,
        activePos: pPos.filter((p) => ["issued", "acknowledged", "in_transit"].includes(String(p.status || ""))).length,
        deliveredPos: pPos.filter((p) => ["delivered", "completed"].includes(String(p.status || ""))).length,
      },
      quality: {
        totalItp: pItps.length,
        passedItp: pItps.filter((q) => q.status === "passed").length,
        failedItp: pItps.filter((q) => q.status === "failed").length,
        openNcrs: pNcrs.filter((n) => !["closed", "verified"].includes(String(n.status || ""))).length,
        openSnags: pSnags.filter((s) => !["closed", "resolved"].includes(String(s.status || ""))).length,
      },
      billing: {
        pendingRaBills: pRas.filter((r) => ["submitted", "verified", "pm_approved"].includes(String(r.status || ""))).length,
        certifiedRaBills: pRas.filter((r) => ["approved", "client_approved", "invoiced", "paid", "certified"].includes(String(r.status || ""))).length,
        pendingExpenses: pExps.filter((e) => ["draft", "submitted", "pending", "pending_approval"].includes(String(e.status || ""))).length,
        activeWorkOrders: pWos.filter((w) => ["issued", "accepted", "in_progress"].includes(String(w.status || ""))).length,
      },
    });
  }

  return result;
}
