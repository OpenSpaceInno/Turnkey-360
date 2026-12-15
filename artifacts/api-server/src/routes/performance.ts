import { Router, Request, Response } from "express";
import { eq, desc } from "drizzle-orm";
import {
  db,
  projectsTable,
  tasksTable,
  leadsTable,
  negotiationsTable,
  materialRequestsTable,
  purchaseOrdersTable,
  stockTransfersTable,
  rfqsTable,
  materialsTable,
  expensesTable,
  raBillsTable,
  invoicesTable,
  vendorInvoicesTable,
  measurementBooksTable,
  variationOrdersTable,
  qualityChecklistsTable,
  nonConformanceReportsTable,
  safetyBriefingsTable,
  clientRfisTable,
  clientDlpDefectsTable,
  clientMaterialApprovalsTable,
  subcontractorWorkOrdersTable,
  workerAttendanceTable,
  communicationsTable,
  punchListItemsTable,
} from "@workspace/db";
import { authenticateUser, resolveRequestUser } from "../lib/auth-middleware";
import { ensureProjectAccess, getUserScope } from "./projects";

const router = Router();

function hoursBetween(start: unknown, end: unknown): number | null {
  if (!start || !end) return null;
  const s = new Date(start as any).getTime();
  const e = new Date(end as any).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return null;
  return (e - s) / 3600000;
}

function avgHours(durations: Array<number | null>): number | null {
  const valid = durations.filter((d): d is number => d !== null && Number.isFinite(d));
  if (valid.length === 0) return null;
  return Number((valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(1));
}

function scoreFromMetrics(
  ratePercent: number | null,
  avgHrs: number | null,
  slaHrs: number,
  backlogCount: number,
): number {
  let score = 85;
  if (ratePercent !== null) {
    score = Math.round(score * 0.4 + ratePercent * 0.6);
  }
  if (avgHrs !== null && slaHrs > 0 && avgHrs > slaHrs) {
    score -= Math.min(25, Math.round(((avgHrs - slaHrs) / slaHrs) * 15));
  }
  score -= Math.min(20, backlogCount * 3);
  return Math.max(25, Math.min(100, score));
}

function statusFromScore(score: number): "on_track" | "watch" | "behind" {
  if (score >= 80) return "on_track";
  if (score >= 60) return "watch";
  return "behind";
}

// GET /api/performance/realtime?projectId=...
router.get("/performance/realtime", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const role = me?.activeRole || "viewer";
    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    const requestedPid = req.query.projectId ? Number(req.query.projectId) : null;

    if (requestedPid && !(await ensureProjectAccess(req, res, requestedPid))) return;

    const inScope = (projectId: number | null | undefined): boolean => {
      if (requestedPid) return Number(projectId) === requestedPid;
      if (isOrgWide) return true;
      return projectId != null && Boolean(visibleProjectIds?.has(Number(projectId)));
    };

    const [
      allProjects,
      allTasks,
      allMrs,
      allPos,
      allTransfers,
      allRfqs,
      allMaterials,
      allExpenses,
      allRaBills,
      allInvoices,
      allVendorInvoices,
      allMbs,
      allVos,
      allChecklists,
      allNcrs,
      allBriefings,
      allRfis,
      allDefects,
      allFinishes,
      allWos,
      allMuster,
      allComms,
      allPunches,
    ] = await Promise.all([
      db.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId)),
      db.select().from(tasksTable).where(eq(tasksTable.tenantId, tenantId)),
      db.select().from(materialRequestsTable).where(eq(materialRequestsTable.tenantId, tenantId)),
      db.select().from(purchaseOrdersTable).where(eq(purchaseOrdersTable.tenantId, tenantId)),
      db.select().from(stockTransfersTable).where(eq(stockTransfersTable.tenantId, tenantId)),
      db.select().from(rfqsTable).where(eq(rfqsTable.tenantId, tenantId)),
      db.select().from(materialsTable).where(eq(materialsTable.tenantId, tenantId)),
      db.select().from(expensesTable).where(eq(expensesTable.tenantId, tenantId)),
      db.select().from(raBillsTable).where(eq(raBillsTable.tenantId, tenantId)),
      db.select().from(invoicesTable).where(eq(invoicesTable.tenantId, tenantId)),
      db.select().from(vendorInvoicesTable).where(eq(vendorInvoicesTable.tenantId, tenantId)),
      db.select().from(measurementBooksTable).where(eq(measurementBooksTable.tenantId, tenantId)),
      db.select().from(variationOrdersTable).where(eq(variationOrdersTable.tenantId, tenantId)),
      db.select().from(qualityChecklistsTable).where(eq(qualityChecklistsTable.tenantId, tenantId)),
      db.select().from(nonConformanceReportsTable).where(eq(nonConformanceReportsTable.tenantId, tenantId)),
      db.select().from(safetyBriefingsTable).where(eq(safetyBriefingsTable.tenantId, tenantId)),
      db.select().from(clientRfisTable).where(eq(clientRfisTable.tenantId, tenantId)),
      db.select().from(clientDlpDefectsTable).where(eq(clientDlpDefectsTable.tenantId, tenantId)),
      db.select().from(clientMaterialApprovalsTable).where(eq(clientMaterialApprovalsTable.tenantId, tenantId)),
      db.select().from(subcontractorWorkOrdersTable).where(eq(subcontractorWorkOrdersTable.tenantId, tenantId)),
      db.select().from(workerAttendanceTable).where(eq(workerAttendanceTable.tenantId, tenantId)),
      db.select().from(communicationsTable).where(eq(communicationsTable.tenantId, tenantId)).orderBy(desc(communicationsTable.id)).limit(250),
      db.select().from(punchListItemsTable).where(eq(punchListItemsTable.tenantId, tenantId)),
    ]);

    const projects = allProjects.filter((p) => inScope(p.id));
    const tasks = allTasks.filter((t) => inScope(t.projectId));
    const mrs = allMrs.filter((m) => inScope(m.projectId));
    const pos = allPos.filter((po) => inScope(po.projectId));
    const transfers = allTransfers.filter((tr) => inScope(tr.toProjectId) || inScope(tr.fromProjectId));
    const rfqs = allRfqs.filter((r) => inScope(r.projectId));
    const materials = allMaterials.filter((m) => inScope(m.projectId) || (m.projectId == null && (isOrgWide || role === "procurement_officer" || role === "storekeeper")));
    const expenses = allExpenses.filter((e) => inScope(e.projectId));
    const raBills = allRaBills.filter((r) => inScope(r.projectId));
    const invoices = allInvoices.filter((i) => inScope(i.projectId));
    const vendorInvoices = allVendorInvoices.filter((v) => inScope(v.projectId));
    const mbs = allMbs.filter((mb) => inScope(mb.projectId));
    const vos = allVos.filter((vo) => inScope(vo.projectId));
    const checklists = allChecklists.filter((c) => inScope(c.projectId));
    const ncrs = allNcrs.filter((n) => inScope(n.projectId));
    const briefings = allBriefings.filter((b) => inScope(b.projectId));
    const rfis = allRfis.filter((r) => inScope(r.projectId));
    const defects = allDefects.filter((d) => inScope(d.projectId));
    const finishes = allFinishes.filter((f) => inScope(f.projectId));
    const workOrders = allWos.filter((w) => inScope(w.projectId));
    const muster = allMuster.filter((a) => inScope(a.projectId));
    const comms = allComms.filter((c) => inScope(c.projectId));
    const punches = allPunches.filter((p) => inScope(p.projectId));

    const todayStr = new Date().toISOString().slice(0, 10);
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);

    const dprs = comms.filter((c) => c.communicationType === "dpr");
    const pendingDprs = dprs.filter((d) => {
      const m = (d.content || "").match(/"status"\s*:\s*"([^"]+)"/);
      const st = m?.[1] || "submitted";
      return st === "submitted" || st === "revision_requested";
    });

    const canSeeCommercials = ["admin", "accountant", "project_manager"].includes(role) || role.includes("project_manager");
    const canSeeSales = ["admin", "sales_manager"].includes(role);

    // SLA turnaround durations
    const mrApproveHours = avgHours(mrs.map((m) => hoursBetween(m.createdAt, m.approvedAt)));
    const expenseApproveHours = avgHours(expenses.map((e) => hoursBetween(e.createdAt, e.approvedAt)));
    const raApproveHours = avgHours(raBills.map((r) => hoursBetween(r.submittedAt || r.createdAt, r.pmApprovedAt)));
    const voApproveHours = avgHours(vos.map((v) => hoursBetween(v.submittedAt || v.createdAt, v.pmApprovedAt)));
    const pmAvgHours = avgHours([mrApproveHours, expenseApproveHours, raApproveHours, voApproveHours]);

    const mbVerifyHours = avgHours(mbs.map((mb) => hoursBetween(mb.submittedAt || mb.createdAt, mb.verifiedAt)));
    const ncrCloseHours = avgHours(ncrs.map((n) => hoursBetween(n.createdAt, n.closedAt)));
    const rfiResponseHours = avgHours(rfis.map((r) => hoursBetween(r.createdAt, r.respondedAt)));
    const grnCycleHours = avgHours(pos.map((po) => hoursBetween(po.createdAt, po.inspectedAt)));

    // Backlog metrics
    const pendingMrs = mrs.filter((m) => m.status === "pending" || m.status === "submitted");
    const pendingExpenses = expenses.filter((e) => ["submitted", "pending", "pending_approval"].includes(String(e.status || "")));
    const pendingRas = raBills.filter((r) => ["submitted", "verified", "revision_requested"].includes(r.status));
    const pendingMbs = mbs.filter((m) => m.status === "submitted" || m.status === "verified");
    const pendingVos = vos.filter((v) => v.status === "submitted" || v.status === "pm_approved");
    const openNcrs = ncrs.filter((n) => n.status !== "closed");
    const openRfis = rfis.filter((r) => ["submitted", "open", "in_review"].includes(String(r.status || "")));
    const overdueTasks = tasks.filter((t) => t.status !== "completed" && t.endDate && t.endDate < todayStr);
    const completedTasks = tasks.filter((t) => t.status === "completed");
    const taskCompletionPct = tasks.length > 0 ? Math.round((completedTasks.length / tasks.length) * 100) : 100;
    const onTimeTaskPct = tasks.length > 0 ? Math.round(((tasks.length - overdueTasks.length) / tasks.length) * 100) : 100;

    // Quality metrics
    const inspectedItps = checklists.filter((c) => c.status !== "pending");
    const passedItps = checklists.filter((c) => c.status === "passed" || c.status === "waived");
    const itpPassRate = inspectedItps.length > 0 ? Math.round((passedItps.length / inspectedItps.length) * 100) : 100;
    const holdPoints = checklists.filter((c) => c.isHoldPoint);
    const clearedHps = holdPoints.filter((h) => h.status === "passed" || h.status === "waived");

    // Store & Procurement metrics
    const lowStockCount = materials.filter((m) => Number(m.quantityOnHand || 0) <= Number(m.reorderLevel || m.minimumStock || 0)).length;
    const pendingTransfers = transfers.filter((t) => t.status === "pending" || t.status === "dispatched");
    const deliveredPos = pos.filter((p) => p.status === "delivered" || p.inspectionStatus === "passed");
    const poPassRate = pos.length > 0 ? Math.round((deliveredPos.length / pos.length) * 100) : 100;

    // Finance metrics
    const matchedVendorBills = vendorInvoices.filter((v) => v.isMatched || v.status === "matched" || v.status === "approved_for_payment" || v.status === "paid");
    const discrepancyBills = vendorInvoices.filter((v) => v.status === "discrepancy");
    const threeWayMatchRate = vendorInvoices.length > 0 ? Math.round((matchedVendorBills.length / vendorInvoices.length) * 100) : 100;
    const totalInvoiced = invoices.reduce((s, i) => s + Number(i.totalWithTax || i.amount || 0), 0);
    const totalCollected = invoices
      .filter((i) => ["paid", "reconciled", "closed"].includes(i.status))
      .reduce((s, i) => s + Number(i.netReceivedAmount || i.totalWithTax || i.amount || 0), 0);
    const collectionRate = totalInvoiced > 0 ? Math.round((totalCollected / totalInvoiced) * 100) : 100;
    const overdueInvoices = invoices.filter((i) => i.dueDate < todayStr && !["paid", "reconciled", "closed"].includes(i.status));

    // Supervisor & Labour metrics
    const todayMuster = muster.filter((m) => m.attendanceDate === todayStr);
    const presentMuster = todayMuster.filter((m) => m.status === "present" || m.status === "half_day");
    const recentBriefings = briefings.filter((b) => b.briefingDate >= sevenDaysAgo);
    const openSnags = punches.filter((p) => p.status === "open" || p.status === "in_progress");

    // Client metrics
    const pendingClientFinishes = finishes.filter((f) => f.clientStatus === "pending");
    const pendingClientVos = vos.filter((v) => v.status === "pm_approved");
    const openDlpDefects = defects.filter((d) => d.status !== "verified_closed");

    // Sales metrics (if permitted)
    let salesCard: any = null;
    if (canSeeSales) {
      const [allLeads, allNegs] = await Promise.all([
        db.select().from(leadsTable).where(eq(leadsTable.tenantId, tenantId)),
        db.select().from(negotiationsTable).where(eq(negotiationsTable.tenantId, tenantId)),
      ]);
      const wonLeads = allLeads.filter((l) => l.status === "won");
      const convRate = allLeads.length > 0 ? Math.round((wonLeads.length / allLeads.length) * 100) : 0;
      const pendingDiscApprovals = allNegs.filter((n) => n.requiresApproval && n.status === "pending");
      const score = scoreFromMetrics(convRate, null, 24, pendingDiscApprovals.length);
      salesCard = {
        role: "sales_manager",
        label: "VP Sales & Pre-Construction",
        score,
        status: statusFromScore(score),
        backlogCount: pendingDiscApprovals.length,
        avgTurnaroundHours: null,
        metrics: {
          totalLeads: allLeads.length,
          wonLeads: wonLeads.length,
          conversionRatePercent: convRate,
          pendingDiscountEscalations: pendingDiscApprovals.length,
        },
      };
    }

    const pmBacklog = pendingDprs.length + pendingMrs.length + pendingExpenses.length + pendingRas.length + pendingVos.length;
    const pmScore = scoreFromMetrics(onTimeTaskPct, pmAvgHours, 24, pmBacklog);
    const engScore = scoreFromMetrics(taskCompletionPct, mbVerifyHours, 24, overdueTasks.length);
    const qaScore = scoreFromMetrics(itpPassRate, ncrCloseHours, 48, openNcrs.length);
    const supScore = scoreFromMetrics(todayMuster.length > 0 ? Math.round((presentMuster.length / todayMuster.length) * 100) : 100, null, 24, openSnags.length);
    const strScore = scoreFromMetrics(poPassRate, grnCycleHours, 24, lowStockCount + pendingTransfers.length);
    const procScore = scoreFromMetrics(poPassRate, grnCycleHours, 48, pendingMrs.length);
    const accScore = scoreFromMetrics(threeWayMatchRate, null, 24, discrepancyBills.length + overdueInvoices.length);
    const subScore = scoreFromMetrics(
      mbs.length > 0 ? Math.round((mbs.filter((m) => m.status === "certified" || m.status === "verified").length / mbs.length) * 100) : 100,
      null,
      48,
      mbs.filter((m) => m.status === "draft").length,
    );
    const cliScore = scoreFromMetrics(
      finishes.length > 0 ? Math.round(((finishes.length - pendingClientFinishes.length) / finishes.length) * 100) : 100,
      rfiResponseHours,
      48,
      pendingClientFinishes.length + pendingClientVos.length,
    );

    const roleScorecards = [
      {
        role: "project_manager",
        label: "Project Manager",
        score: pmScore,
        status: statusFromScore(pmScore),
        backlogCount: pmBacklog,
        avgTurnaroundHours: pmAvgHours,
        metrics: {
          pendingDprs: pendingDprs.length,
          pendingMrs: pendingMrs.length,
          pendingExpenses: pendingExpenses.length,
          pendingRaBills: pendingRas.length,
          pendingVos: pendingVos.length,
          onTimeTaskPercent: onTimeTaskPct,
        },
      },
      {
        role: "engineer",
        label: "Site Engineer",
        score: engScore,
        status: statusFromScore(engScore),
        backlogCount: overdueTasks.length + mbs.filter((m) => m.status === "submitted").length,
        avgTurnaroundHours: mbVerifyHours,
        metrics: {
          taskCompletionPercent: taskCompletionPct,
          overdueTasks: overdueTasks.length,
          dprsLogged: dprs.length,
          mbsPendingVerify: mbs.filter((m) => m.status === "submitted").length,
        },
      },
      {
        role: "qa_engineer",
        label: "QA / QC Engineer",
        score: qaScore,
        status: statusFromScore(qaScore),
        backlogCount: openNcrs.length + (holdPoints.length - clearedHps.length),
        avgTurnaroundHours: ncrCloseHours,
        metrics: {
          itpPassRatePercent: itpPassRate,
          clearedHoldPoints: clearedHps.length,
          totalHoldPoints: holdPoints.length,
          openNcrs: openNcrs.length,
        },
      },
      {
        role: "supervisor",
        label: "Site Supervisor",
        score: supScore,
        status: statusFromScore(supScore),
        backlogCount: openSnags.length,
        avgTurnaroundHours: null,
        metrics: {
          todayMusterPresent: presentMuster.length,
          todayMusterTotal: todayMuster.length,
          weeklySafetyBriefings: recentBriefings.length,
          openSnags: openSnags.length,
        },
      },
      {
        role: "storekeeper",
        label: "Storekeeper",
        score: strScore,
        status: statusFromScore(strScore),
        backlogCount: pendingTransfers.length + lowStockCount,
        avgTurnaroundHours: grnCycleHours,
        metrics: {
          lowStockAlerts: lowStockCount,
          pendingTransfers: pendingTransfers.length,
          deliveredPos: deliveredPos.length,
        },
      },
      {
        role: "procurement_officer",
        label: "Procurement Officer",
        score: procScore,
        status: statusFromScore(procScore),
        backlogCount: pendingMrs.length + rfqs.filter((r) => r.status === "draft" || r.status === "sent").length,
        avgTurnaroundHours: grnCycleHours,
        metrics: {
          approvedMrsToProcure: mrs.filter((m) => m.status === "approved").length,
          activeRfqs: rfqs.filter((r) => r.status !== "awarded").length,
          poPassRatePercent: poPassRate,
          totalPos: pos.length,
        },
      },
      {
        role: "accountant",
        label: "Accountant / Finance",
        score: accScore,
        status: statusFromScore(accScore),
        backlogCount: discrepancyBills.length + overdueInvoices.length,
        avgTurnaroundHours: null,
        metrics: canSeeCommercials
          ? {
              threeWayMatchRatePercent: threeWayMatchRate,
              activeDiscrepancies: discrepancyBills.length,
              collectionRatePercent: collectionRate,
              overdueInvoices: overdueInvoices.length,
            }
          : {
              threeWayMatchRatePercent: threeWayMatchRate,
              activeDiscrepancies: discrepancyBills.length,
              restricted: true,
            },
      },
      {
        role: "subcontractor",
        label: "Trade Subcontractor",
        score: subScore,
        status: statusFromScore(subScore),
        backlogCount: mbs.filter((m) => m.status === "draft").length,
        avgTurnaroundHours: null,
        metrics: {
          activeWorkOrders: workOrders.filter((w) => ["issued", "accepted", "active"].includes(w.status)).length,
          submittedMbs: mbs.filter((m) => m.status === "submitted").length,
          certifiedMbs: mbs.filter((m) => m.status === "certified").length,
        },
      },
      {
        role: "viewer",
        label: "Client / PMC",
        score: cliScore,
        status: statusFromScore(cliScore),
        backlogCount: pendingClientFinishes.length + pendingClientVos.length + openDlpDefects.length,
        avgTurnaroundHours: rfiResponseHours,
        metrics: {
          pendingFinishApprovals: pendingClientFinishes.length,
          pendingVoSignoffs: pendingClientVos.length,
          openRfis: openRfis.length,
          openDlpDefects: openDlpDefects.length,
        },
      },
      ...(salesCard ? [salesCard] : []),
    ];

    const projectHealth = projects.map((p) => {
      const pTasks = tasks.filter((t) => t.projectId === p.id);
      const pDone = pTasks.filter((t) => t.status === "completed").length;
      const pOverdue = pTasks.filter((t) => t.status !== "completed" && t.endDate && t.endDate < todayStr).length;
      const pOpenNcrs = openNcrs.filter((n) => n.projectId === p.id).length;
      const pPendingApprovals =
        pendingDprs.filter((d) => d.projectId === p.id).length +
        pendingMrs.filter((m) => m.projectId === p.id).length +
        pendingExpenses.filter((e) => e.projectId === p.id).length +
        pendingRas.filter((r) => r.projectId === p.id).length;

      return {
        id: p.id,
        name: p.name,
        status: p.status,
        progress: Number(p.progress || 0),
        taskCompletionPercent: pTasks.length > 0 ? Math.round((pDone / pTasks.length) * 100) : Number(p.progress || 0),
        overdueTasks: pOverdue,
        openNcrs: pOpenNcrs,
        pendingApprovals: pPendingApprovals,
      };
    });

    const overallTeamScore = Math.round(
      roleScorecards.reduce((s, r) => s + r.score, 0) / Math.max(1, roleScorecards.length),
    );

    res.json({
      generatedAt: new Date().toISOString(),
      activeRole: role,
      overallTeamScore,
      slaTargets: {
        approvalTurnaroundHours: 24,
        dprDailyCompliancePercent: 90,
        ncrClosureHours: 48,
        rfiResponseHours: 48,
        grnCycleHours: 24,
      },
      bottlenecks: {
        pendingDprs: pendingDprs.length,
        pendingMaterialRequests: pendingMrs.length,
        pendingExpenses: pendingExpenses.length,
        pendingRaBills: pendingRas.length,
        pendingMeasurementBooks: pendingMbs.length,
        pendingVariationOrders: pendingVos.length,
        activeVendorDiscrepancies: discrepancyBills.length,
        openClientRfis: openRfis.length,
        openNcrs: openNcrs.length,
        totalPendingApprovals:
          pendingDprs.length +
          pendingMrs.length +
          pendingExpenses.length +
          pendingRas.length +
          pendingMbs.length +
          pendingVos.length,
      },
      roleScorecards,
      projectHealth,
    });
  } catch (err: any) {
    console.error("GET /performance/realtime error:", err);
    res.status(500).json({ error: "Failed to compute real-time performance telemetry" });
  }
});

export default router;
