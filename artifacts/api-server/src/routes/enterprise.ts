import { Router, Request, Response } from "express";
import { eq, desc, and, sql } from "drizzle-orm";
import {
  db,
  branchesTable,
  cpmScheduleTasksTable,
  projectRiskAssessmentsTable,
  boqTakeoffsTable,
  projectsTable,
  raBillsTable,
  budgetItemsTable,
  expensesTable,
  vendorInvoicesTable,
  tasksTable,
  punchListItemsTable,
  nonConformanceReportsTable,
  qualityChecklistsTable,
  measurementBooksTable,
  workerAttendanceTable,
  workersTable,
  equipmentUsageLogsTable,
  usersTable,
  tenantsTable,
} from "@workspace/db";
import { authenticateUser, requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { ensureProjectAccess, getUserScope } from "./projects";
import { emitWorkflowEvent, recomputeProjectProgress } from "../lib/workflow-events";
import { insertReturning, updateReturning } from "../lib/db-helpers";
import { toDateOnlyOrNull } from "../lib/request-helpers";
import { sendRouteError } from "../lib/error-handler";
import { getDomainMasterData } from "../lib/domain-master-data";

async function resolveProjectDomainMaster(projectId?: number | null, fallbackTenantId?: number | null) {
  let tenantId = Number(fallbackTenantId) || 1;
  if (projectId && projectId > 0) {
    const [proj] = await db
      .select({ tenantId: projectsTable.tenantId })
      .from(projectsTable)
      .where(eq(projectsTable.id, projectId))
      .limit(1);
    if (proj?.tenantId) tenantId = Number(proj.tenantId);
  }
  const [tenantRow] = await db
    .select({ domainKey: tenantsTable.domainKey, currencySymbol: tenantsTable.currencySymbol })
    .from(tenantsTable)
    .where(eq(tenantsTable.id, tenantId))
    .limit(1);
  const domainKey = tenantRow?.domainKey || "construction";
  return {
    tenantId,
    domainKey,
    currencySymbol: tenantRow?.currencySymbol || "₹",
    master: getDomainMasterData(domainKey),
  };
}

const router = Router();

router.use("/enterprise/projects/:id", authenticateUser, async (req, res, next) => {
  const pid = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  if (!(await ensureProjectAccess(req, res, pid))) return;
  next();
});

router.use("/enterprise/boq-takeoff", authenticateUser, async (req, res, next) => {
  const pid = (req.query.projectId as string) || req.body?.projectId;
  if (pid && !(await ensureProjectAccess(req, res, pid))) return;
  next();
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. MULTI-BRANCH REGIONAL ENTERPRISE HUB
// ─────────────────────────────────────────────────────────────────────────────

// Helper: Ensure default enterprise branches exist ONLY for primary tenant #1
async function ensureDefaultBranches(tenantId: number) {
  const existing = await db
    .select()
    .from(branchesTable)
    .where(eq(branchesTable.tenantId, tenantId))
    .limit(1);
  if (existing.length === 0 && tenantId === 1) {
    await db.insert(branchesTable).values([
      {
        tenantId: 1,
        code: "MUM-HQ",
        name: "Mumbai Headquarters & Western Hub",
        city: "Mumbai",
        state: "Maharashtra",
        gstin: "",
        address: "Tower 4, Level 8, Tech Park, Powai, Mumbai 400076",
        phone: "+91 22 6123 4567",
        email: "mumbai.hq@turnkey360.in",
        isHeadquarters: true,
        status: "active",
      },
      {
        tenantId: 1,
        code: "BLR-01",
        name: "Bengaluru Tech Hub & Southern Regional Office",
        city: "Bengaluru",
        state: "Karnataka",
        gstin: "",
        address: "Prestige Meridian, 100 Feet Road, Indiranagar, Bengaluru 560038",
        phone: "+91 80 4123 7890",
        email: "bangalore@turnkey360.in",
        isHeadquarters: false,
        status: "active",
      },
      {
        tenantId: 1,
        code: "DEL-01",
        name: "Delhi-NCR Commercial Interiors Division",
        city: "Gurugram",
        state: "Haryana",
        gstin: "",
        address: "DLF Cyber City, Building 10, Tower B, Gurugram 122002",
        phone: "+91 124 456 7890",
        email: "delhi.ncr@turnkey360.in",
        isHeadquarters: false,
        status: "active",
      },
      {
        tenantId: 1,
        code: "HYD-01",
        name: "Hyderabad IT Corridor Regional Operations",
        city: "Hyderabad",
        state: "Telangana",
        gstin: "",
        address: "HITEC City Phase 2, Mindspace Madhapur, Hyderabad 500081",
        phone: "+91 40 6789 0123",
        email: "hyderabad@turnkey360.in",
        isHeadquarters: false,
        status: "active",
      },
    ]);
  }
}

// GET /api/enterprise/branches
router.get("/enterprise/branches", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    await ensureDefaultBranches(tenantId);
    const branches = await db
      .select()
      .from(branchesTable)
      .where(eq(branchesTable.tenantId, tenantId))
      .orderBy(desc(branchesTable.isHeadquarters), branchesTable.name);

    const projectsRaw = await db.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId));
    const projects = isOrgWide ? projectsRaw : projectsRaw.filter((p) => visibleProjectIds?.has(p.id));
    const enriched = branches.map((b, idx) => {
      const assignedProjects = projects.filter((p: any) => p.branchId === b.id || (!p.branchId && branches.length > 0 && (p.id % branches.length) === idx));
      const totalContractValue = assignedProjects.reduce((sum, p) => sum + Number(p.contractValue || p.budget || 0), 0);
      return {
        ...b,
        projectCount: assignedProjects.length,
        activeSitesCount: assignedProjects.filter((p) =>
          ["execution", "qc", "in_progress", "active"].includes(String(p.status || "")),
        ).length,
        totalContractValue,
      };
    });

    res.json({ success: true, data: enriched });
  } catch (error: any) {
    sendRouteError(res, error, "enterprise", "Unable to process the enterprise request. Please try again.");
  }
});

// GET /api/enterprise/branches/consolidated-financials
router.get("/enterprise/branches/consolidated-financials", authenticateUser, requireRole(["admin", "accountant", "project_manager"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    await ensureDefaultBranches(tenantId);
    const branches = await db.select().from(branchesTable).where(eq(branchesTable.tenantId, tenantId));
    const projectsRaw = await db.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId));
    const projects = isOrgWide ? projectsRaw : projectsRaw.filter((p) => visibleProjectIds?.has(p.id));
    const raBills = await db.select().from(raBillsTable).where(eq(raBillsTable.tenantId, tenantId));

    let totalTurnover = 0;
    let totalBilled = 0;
    let totalCollected = 0;
    let totalOutstanding = 0;

    const branchBreakdown = branches.map((b, idx) => {
      const branchProjects = projects.filter((p: any) => p.branchId === b.id || (!p.branchId && (p.id % branches.length) === idx));
      const pIds = branchProjects.map((p) => p.id);
      const branchBills = raBills.filter((bill) => pIds.includes(bill.projectId));

      const branchTurnover = branchProjects.reduce((sum, p) => sum + Number(p.contractValue || p.budget || 0), 0);
      const branchBilled = branchBills.reduce((sum, bill) => sum + Number(bill.grossAmount || bill.amount || 0), 0);
      const branchCollected = branchBills
        .filter((bill) => ["paid", "certified", "client_approved", "invoiced", "approved"].includes(String(bill.status || "")))
        .reduce((sum, bill) => sum + Number(bill.netBillableAmount || bill.amount || 0), 0);
      const branchOutstanding = Math.max(0, branchBilled - branchCollected);

      totalTurnover += branchTurnover;
      totalBilled += branchBilled;
      totalCollected += branchCollected;
      totalOutstanding += branchOutstanding;

      return {
        branchId: b.id,
        branchCode: b.code,
        branchName: b.name,
        city: b.city,
        state: b.state,
        projectCount: branchProjects.length,
        turnover: branchTurnover,
        billed: branchBilled,
        collected: branchCollected,
        outstandingReceivables: branchOutstanding,
        collectionRatePercent: branchBilled > 0 ? Number(((branchCollected / branchBilled) * 100).toFixed(1)) : 0,
        operatingMarginPercent: branchBilled > 0 ? Number((((branchBilled - branchOutstanding) / branchBilled) * 100).toFixed(1)) : 0,
      };
    });

    res.json({
      success: true,
      data: {
        consolidatedMetrics: {
          totalTurnover,
          totalBilled,
          totalCollected,
          totalOutstanding,
          collectionEfficiencyPercent: totalBilled > 0 ? Number(((totalCollected / totalBilled) * 100).toFixed(1)) : 0,
          activeBranchesCount: branches.length,
          totalProjectsAcrossBranches: projects.length,
        },
        branchBreakdown,
      },
    });
  } catch (error: any) {
    sendRouteError(res, error, "enterprise", "Unable to process the enterprise request. Please try again.");
  }
});

// POST /api/enterprise/branches (create new branch)
router.post("/enterprise/branches", authenticateUser, requireRole(["admin"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const tenantId = Number(me.tenantId) || 1;
    const { code, name, city, state, gstin, address, phone, email, isHeadquarters } = req.body;
    if (!code || !name || !city || !state) {
      res.status(400).json({ success: false, error: "Missing mandatory fields: code, name, city, state" });
      return;
    }

    const [created] = await insertReturning(db, branchesTable, {
        tenantId,
        code: String(code).toUpperCase().trim(),
        name: String(name).trim(),
        city: String(city).trim(),
        state: String(state).trim(),
        gstin: gstin ? String(gstin).toUpperCase().trim() : "",
        address: address ? String(address) : null,
        phone: phone ? String(phone) : null,
        email: email ? String(email) : null,
        isHeadquarters: Boolean(isHeadquarters),
        status: "active",
      });

    res.status(201).json({ success: true, data: created });
  } catch (error: any) {
    if (error?.code === "ER_DUP_ENTRY" || error?.errno === 1062) {
      res.status(409).json({ success: false, error: "A branch with this code already exists" });
      return;
    }
    sendRouteError(res, error, "enterprise.branches", "Unable to save branch details.");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. CRITICAL PATH METHOD (CPM) GANTT SCHEDULING
// ─────────────────────────────────────────────────────────────────────────────

// Helper: Domain-aware Critical Path (CPM) seed
async function ensureCpmSeed(projectId: number) {
  const existing = await db
    .select()
    .from(cpmScheduleTasksTable)
    .where(eq(cpmScheduleTasksTable.projectId, projectId))
    .limit(1);

  if (existing.length === 0) {
    const today = new Date();
    const addDays = (d: Date, n: number) => {
      const copy = new Date(d);
      copy.setDate(copy.getDate() + n);
      return copy.toISOString().slice(0, 10);
    };

    const { master } = await resolveProjectDomainMaster(projectId);
    const insertedIds: number[] = [];
    for (const t of master.cpmSchedule.tasks) {
      const resolvedPredIds = t.predIndices
        .map((idx) => insertedIds[idx])
        .filter((id): id is number => typeof id === "number");
      const [created] = await insertReturning(db, cpmScheduleTasksTable, {
        projectId,
        wbsCode: t.wbsCode,
        name: t.name,
        trade: t.trade,
        durationDays: t.durationDays,
        plannedStart: addDays(today, t.startOffsetDays),
        plannedFinish: addDays(today, t.startOffsetDays + t.durationDays),
        actualStart: t.status === "not_started" ? null : addDays(today, t.startOffsetDays),
        actualFinish: t.status === "completed" ? addDays(today, t.startOffsetDays + t.durationDays) : null,
        progressPercent: t.progressPercent,
        predecessorIds: JSON.stringify(resolvedPredIds),
        isCritical: t.isCritical,
        status: t.status,
      });
      insertedIds.push(created!.id);
    }
  }
}

// GET /api/enterprise/projects/:id/cpm-schedule
router.get("/enterprise/projects/:id/cpm-schedule", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = Number(req.params.id);
    if (!projectId) {
      res.status(400).json({ success: false, error: "Invalid project ID" });
      return;
    }

    await ensureCpmSeed(projectId);
    const tasks = await db
      .select()
      .from(cpmScheduleTasksTable)
      .where(eq(cpmScheduleTasksTable.projectId, projectId))
      .orderBy(cpmScheduleTasksTable.id);

    // Topological sort (Kahn's algorithm) so passes work regardless of DB id order
    const idMap = new Map<number, any>();
    tasks.forEach((t) => {
      let preds: number[] = [];
      try {
        preds = JSON.parse(t.predecessorIds || "[]");
      } catch {
        preds = [];
      }
      idMap.set(t.id, {
        ...t,
        predecessors: Array.isArray(preds) ? preds.map(Number) : [],
        earlyStart: 0,
        earlyFinish: t.durationDays,
        lateStart: 0,
        lateFinish: 0,
        totalFloat: 0,
        isCritical: false,
      });
    });

    const inDegree = new Map<number, number>();
    const adj = new Map<number, number[]>();
    idMap.forEach((task) => {
      const validPreds = task.predecessors.filter((pid: number) => idMap.has(pid));
      task.predecessors = validPreds;
      inDegree.set(task.id, validPreds.length);
      for (const pid of validPreds) {
        const list = adj.get(pid) || [];
        list.push(task.id);
        adj.set(pid, list);
      }
    });

    const queue: number[] = [];
    inDegree.forEach((deg, tid) => {
      if (deg === 0) queue.push(tid);
    });
    const topoOrder: any[] = [];
    while (queue.length > 0) {
      const currId = queue.shift()!;
      const curr = idMap.get(currId);
      if (curr) topoOrder.push(curr);
      for (const succId of adj.get(currId) || []) {
        const nextDeg = (inDegree.get(succId) ?? 0) - 1;
        inDegree.set(succId, nextDeg);
        if (nextDeg === 0) queue.push(succId);
      }
    }
    if (topoOrder.length < idMap.size) {
      idMap.forEach((task) => {
        if (!topoOrder.includes(task)) topoOrder.push(task);
      });
    }

    // 1. Forward Pass (topological order)
    for (const task of topoOrder) {
      let maxPredecessorEF = 0;
      for (const predId of task.predecessors) {
        const pred = idMap.get(predId);
        if (pred && pred.earlyFinish > maxPredecessorEF) {
          maxPredecessorEF = pred.earlyFinish;
        }
      }
      task.earlyStart = maxPredecessorEF;
      task.earlyFinish = task.earlyStart + task.durationDays;
    }

    // Determine project finish (max EF)
    let projectDuration = 0;
    topoOrder.forEach((t) => {
      if (t.earlyFinish > projectDuration) projectDuration = t.earlyFinish;
    });

    // 2. Backward Pass (reverse topological order)
    for (let i = topoOrder.length - 1; i >= 0; i--) {
      const task = topoOrder[i];
      const succIds = adj.get(task.id) || [];
      if (succIds.length === 0) {
        task.lateFinish = projectDuration;
      } else {
        let minSuccessorLS = Infinity;
        for (const sid of succIds) {
          const s = idMap.get(sid);
          if (s && s.lateStart < minSuccessorLS) minSuccessorLS = s.lateStart;
        }
        task.lateFinish = minSuccessorLS === Infinity ? projectDuration : minSuccessorLS;
      }
      task.lateStart = task.lateFinish - task.durationDays;
      task.totalFloat = Math.max(0, task.lateStart - task.earlyStart);
      task.isCritical = task.totalFloat === 0;
    }

    const { master, domainKey } = await resolveProjectDomainMaster(projectId);
    const evaluatedTasks = Array.from(idMap.values());
    const criticalTasks = evaluatedTasks.filter((t) => t.isCritical);

    res.json({
      success: true,
      data: {
        projectId,
        domainKey,
        complianceBadge: master.cpmSchedule.complianceBadge,
        domainTrades: master.cpmSchedule.trades,
        projectDurationDays: projectDuration,
        criticalPathLengthDays: projectDuration,
        totalTasks: evaluatedTasks.length,
        criticalTasksCount: criticalTasks.length,
        criticalPathWbs: criticalTasks.map((t) => t.wbsCode).join(" ➔ "),
        tasks: evaluatedTasks,
      },
    });
  } catch (error: any) {
    sendRouteError(res, error, "enterprise", "Unable to process the enterprise request. Please try again.");
  }
});

// POST /api/enterprise/projects/:id/cpm-schedule
router.post(
  "/enterprise/projects/:id/cpm-schedule",
  authenticateUser,
  requireRole(["admin", "project_manager", "engineer"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = Number(req.params.id);
    const { wbsCode, name, trade, durationDays, plannedStart, plannedFinish, predecessorIds } = req.body;

    const safePlannedStart = toDateOnlyOrNull(plannedStart);
    const safePlannedFinish = toDateOnlyOrNull(plannedFinish);
    if (!wbsCode || !name || !trade || !durationDays || !safePlannedStart || !safePlannedFinish) {
      res.status(400).json({ success: false, error: "Missing or invalid required CPM task fields" });
      return;
    }

    const [created] = await insertReturning(db, cpmScheduleTasksTable, {
        projectId,
        wbsCode,
        name,
        trade,
        durationDays: Number(durationDays),
        plannedStart: safePlannedStart,
        plannedFinish: safePlannedFinish,
        predecessorIds: JSON.stringify(predecessorIds || []),
        progressPercent: "0.00",
        status: "not_started",
      });

    await recomputeProjectProgress(projectId);
    const me = await resolveRequestUser(req);
    await emitWorkflowEvent({
      type: "task_updated",
      projectId,
      actorId: me.id,
      entityType: "cpm_task",
      entityId: created!.id,
      auditActivity: `Added CPM schedule task ${wbsCode}: ${name}`,
      payload: { taskId: created!.id, wbsCode, source: "cpm" },
    });

    res.status(201).json({ success: true, data: created });
  } catch (error: any) {
    if (error?.code === "ER_DUP_ENTRY" || error?.errno === 1062) {
      res.status(409).json({ success: false, error: "A CPM task with this WBS code already exists" });
      return;
    }
    sendRouteError(res, error, "enterprise.cpm", "Unable to add schedule task.");
  }
});

// PATCH /api/enterprise/projects/:id/cpm-schedule/:taskId
router.patch(
  "/enterprise/projects/:id/cpm-schedule/:taskId",
  authenticateUser,
  requireRole(["admin", "project_manager", "engineer"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = Number(req.params.id);
    const taskId = Number(req.params.taskId);
    if (!Number.isInteger(projectId) || projectId <= 0 || !Number.isInteger(taskId) || taskId <= 0) {
      res.status(400).json({ success: false, error: "Invalid projectId or taskId" });
      return;
    }
    const { progressPercent, status, actualStart, actualFinish } = req.body;
    const update: Record<string, unknown> = {};
    if (progressPercent !== undefined) update.progressPercent = String(progressPercent);
    if (status) update.status = status;
    if (actualStart !== undefined) update.actualStart = toDateOnlyOrNull(actualStart);
    if (actualFinish !== undefined) update.actualFinish = toDateOnlyOrNull(actualFinish);

    if (Object.keys(update).length === 0) {
      const [existing] = await db
        .select()
        .from(cpmScheduleTasksTable)
        .where(and(eq(cpmScheduleTasksTable.id, taskId), eq(cpmScheduleTasksTable.projectId, projectId)))
        .limit(1);
      if (!existing) { res.status(404).json({ success: false, error: "CPM task not found" }); return; }
      res.json({ success: true, data: existing });
      return;
    }

    const [updated] = await updateReturning(db, cpmScheduleTasksTable, and(eq(cpmScheduleTasksTable.id, taskId), eq(cpmScheduleTasksTable.projectId, projectId)), update);

    if (!updated) {
      res.status(404).json({ success: false, error: "CPM task not found" });
      return;
    }
    await recomputeProjectProgress(projectId);
    const me = await resolveRequestUser(req).catch(() => null);
    await emitWorkflowEvent({
      type: "task_updated",
      projectId,
      actorId: me?.id ?? null,
      entityType: "cpm_task",
      entityId: updated.id,
      auditActivity: `Updated CPM task ${updated.wbsCode} -> ${updated.status} (${updated.progressPercent}%)`,
      payload: { taskId: updated.id, status: updated.status, progressPercent: updated.progressPercent },
    });
    res.json({ success: true, data: updated });
  } catch (error: any) {
    sendRouteError(res, error, "enterprise", "Unable to process the enterprise request. Please try again.");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. EARNED VALUE MANAGEMENT (EVM) & S-CURVE FORECASTING
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/enterprise/projects/:id/evm-scurve
router.get("/enterprise/projects/:id/evm-scurve", authenticateUser, requireRole(["admin", "project_manager", "accountant"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = Number(req.params.id);
    const [project] = await db.select().from(projectsTable).where(eq(projectsTable.id, projectId)).limit(1);

    if (!project) {
      res.status(404).json({ success: false, error: "Project not found" });
      return;
    }

    const bac = Number(project.approvedBudget || project.budget || project.contractValue || 0);
    const overallProgress = Number(project.progress || 0);

    // Derive planned elapsed % from actual project dates
    let plannedElapsedPercent = overallProgress;
    if (project.startDate && project.endDate) {
      const startMs = new Date(project.startDate).getTime();
      const endMs = new Date(project.endDate).getTime();
      const nowMs = Date.now();
      if (endMs > startMs) {
        plannedElapsedPercent = Math.max(0, Math.min(100, Math.round(((nowMs - startMs) / (endMs - startMs)) * 100)));
      }
    }

    const [projExpenses, projVendorInvoices, equipLogs, musterRows, allWorkers] = await Promise.all([
      db.select().from(expensesTable).where(eq(expensesTable.projectId, projectId)),
      db.select().from(vendorInvoicesTable).where(eq(vendorInvoicesTable.projectId, projectId)),
      db.select().from(equipmentUsageLogsTable).where(eq(equipmentUsageLogsTable.projectId, projectId)),
      db.select().from(workerAttendanceTable).where(eq(workerAttendanceTable.projectId, projectId)),
      db.select({ id: workersTable.id, dailyWageRate: workersTable.dailyWageRate }).from(workersTable),
    ]);
    const wageByWorker = new Map<number, number>(allWorkers.map((w: any) => [Number(w.id), Number(w.dailyWageRate || 750)]));
    const labourCost = musterRows.reduce((sum: number, a: any) => {
      if (a.status !== "present" && a.status !== "half_day") return sum;
      const daily = Number(wageByWorker.get(Number(a.workerId)) || 750);
      const base = a.status === "half_day" ? daily * 0.5 : daily;
      const ot = Number(a.overtimeHours || 0) * ((daily / 8) * 1.5);
      return sum + base + ot;
    }, 0);
    const fuelCost = equipLogs.reduce((sum, l) => sum + Number(l.fuelCost || 0), 0);

    const pv = (bac * plannedElapsedPercent) / 100;
    const ev = (bac * overallProgress) / 100;
    const approvedExp = projExpenses
      .filter((e) => ["approved", "settled", "reimbursed"].includes(e.status))
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const validVendorAp = projVendorInvoices
      .filter((vi) => ["matched", "approved_for_payment", "scheduled", "paid"].includes(vi.status))
      .reduce((sum, vi) => sum + Number(vi.paidAmount || vi.amount || 0), 0);
    const ac = approvedExp + validVendorAp + fuelCost + Math.round(labourCost);

    const cv = ev - ac;
    const sv = ev - pv;

    const cpi = ac > 0 ? Number((ev / ac).toFixed(2)) : ev > 0 ? 1 : 0;
    const spi = pv > 0 ? Number((ev / pv).toFixed(2)) : ev > 0 ? 1 : 0;

    const eac = cpi > 0 ? Number((bac / cpi).toFixed(2)) : bac;
    const vac = bac - eac;

    // 12-Point S-Curve derived from baseline linear S-shape + actual progress point
    const months = ["M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8", "M9", "M10", "M11", "M12"];
    const currentIdx = Math.max(0, Math.min(11, Math.round((plannedElapsedPercent / 100) * 11)));
    const plannedWeights = [5, 12, 22, 35, 50, 65, 78, 88, 94, 98, 100, 100];

    const scurveData = months.map((m, idx) => {
      const plannedPct = plannedWeights[idx];
      const actualPct =
        idx <= currentIdx
          ? currentIdx === 0
            ? overallProgress
            : Math.round((overallProgress * (idx + 1)) / (currentIdx + 1))
          : null;
      const forecastPct =
        actualPct !== null
          ? actualPct
          : Math.min(
              100,
              Math.round(
                overallProgress +
                  ((100 - overallProgress) * (idx - currentIdx)) / Math.max(1, 11 - currentIdx),
              ),
            );
      const actualCostScaled =
        actualPct !== null && overallProgress > 0
          ? Number(((ac * (actualPct / overallProgress)) / 100000).toFixed(2))
          : actualPct === 0
            ? 0
            : null;
      return {
        month: m,
        plannedCumulativePercent: plannedPct,
        actualCumulativePercent: actualPct,
        forecastCumulativePercent: forecastPct,
        plannedValueInLakhs: Number(((bac * plannedPct) / 100 / 100000).toFixed(2)),
        actualCostInLakhs: actualCostScaled,
      };
    });

    res.json({
      success: true,
      data: {
        bac,
        pv,
        ev,
        ac,
        cv,
        sv,
        cpi,
        spi,
        eac,
        vac,
        costHealth: cpi >= 1.0 ? "under_budget" : cpi >= 0.95 ? "on_budget" : "over_budget",
        scheduleHealth: spi >= 1.0 ? "ahead_of_schedule" : spi >= 0.9 ? "acceptable_variance" : "behind_schedule",
        scurveData,
      },
    });
  } catch (error: any) {
    sendRouteError(res, error, "enterprise", "Unable to process the enterprise request. Please try again.");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. AI PROJECT INTELLIGENCE & PREDICTIVE RISK ASSESSMENT
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/enterprise/projects/:id/risk-analysis
router.get("/enterprise/projects/:id/risk-analysis", authenticateUser, requireRole(["admin", "project_manager", "accountant", "qa_engineer"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = Number(req.params.id);
    const [project] = await db.select().from(projectsTable).where(eq(projectsTable.id, projectId)).limit(1);

    if (!project) {
      res.status(404).json({ success: false, error: "Project not found" });
      return;
    }

    // Inspect live indicators:
    // 1. Open NCRs
    const ncrs = await db
      .select()
      .from(nonConformanceReportsTable)
      .where(eq(nonConformanceReportsTable.projectId, projectId));
    const openNcrs = ncrs.filter((n) => n.status === "open" || n.status === "capa_submitted");

    // 2. Uncertified MBs
    const mbs = await db
      .select()
      .from(measurementBooksTable)
      .where(eq(measurementBooksTable.projectId, projectId));
    const pendingMbs = mbs.filter((m) => m.status === "submitted" || m.status === "draft");

    // Dynamic Risk Score Computation from real indicators
    const [projTasks, projExpenses, projVendorInvoices] = await Promise.all([
      db.select().from(tasksTable).where(eq(tasksTable.projectId, projectId)),
      db.select().from(expensesTable).where(eq(expensesTable.projectId, projectId)),
      db.select().from(vendorInvoicesTable).where(eq(vendorInvoicesTable.projectId, projectId)),
    ]);
    const todayStr = new Date().toISOString().slice(0, 10);
    const overdueTasks = projTasks.filter(
      (t) => t.status !== "completed" && t.endDate && t.endDate < todayStr,
    );

    const bac = Number(project.approvedBudget || project.budget || project.contractValue || 0);
    const overallProgress = Number(project.progress || 0);
    let plannedElapsedPercent = overallProgress;
    if (project.startDate && project.endDate) {
      const startMs = new Date(project.startDate).getTime();
      const endMs = new Date(project.endDate).getTime();
      if (endMs > startMs) {
        plannedElapsedPercent = Math.max(0, Math.min(100, Math.round(((Date.now() - startMs) / (endMs - startMs)) * 100)));
      }
    }
    const pv = (bac * plannedElapsedPercent) / 100;
    const ev = (bac * overallProgress) / 100;
    const ac =
      projExpenses
        .filter((e) => ["approved", "settled", "reimbursed"].includes(e.status))
        .reduce((sum, e) => sum + Number(e.amount || 0), 0) +
      projVendorInvoices
        .filter((vi) => ["matched", "approved_for_payment", "scheduled", "paid"].includes(vi.status))
        .reduce((sum, vi) => sum + Number(vi.paidAmount || vi.amount || 0), 0);
    const cpi = ac > 0 ? Number((ev / ac).toFixed(2)) : ev > 0 ? 1 : 0;
    const spi = pv > 0 ? Number((ev / pv).toFixed(2)) : ev > 0 ? 1 : 0;

    let calculatedScore = 10 + openNcrs.length * 12 + pendingMbs.length * 8 + overdueTasks.length * 6;
    if (spi > 0 && spi < 0.9) calculatedScore += 15;
    if (cpi > 0 && cpi < 0.95) calculatedScore += 15;
    if (calculatedScore > 95) calculatedScore = 95;

    let category: "low" | "moderate" | "high" | "critical" = "low";
    if (calculatedScore >= 75) category = "critical";
    else if (calculatedScore >= 50) category = "high";
    else if (calculatedScore >= 30) category = "moderate";

    const topRiskFactors: string[] = [];
    const recommendedMitigations: string[] = [];
    if (openNcrs.length > 0) {
      topRiskFactors.push(`${openNcrs.length} open Quality Non-Conformance Report(s) requiring CAPA closure.`);
      recommendedMitigations.push(`Review and resolve ${openNcrs.length} open NCR item(s) prior to next hold-point inspection.`);
    }
    if (pendingMbs.length > 0) {
      topRiskFactors.push(`${pendingMbs.length} measurement book(s) awaiting site verification or certification.`);
      recommendedMitigations.push(`Schedule joint measurement verification for ${pendingMbs.length} pending MB(s).`);
    }
    if (overdueTasks.length > 0) {
      topRiskFactors.push(`${overdueTasks.length} scheduled site task(s) past target finish date.`);
      recommendedMitigations.push(`Re-baseline or allocate additional crew to ${overdueTasks.length} overdue task(s).`);
    }
    if (topRiskFactors.length === 0) {
      topRiskFactors.push("No open NCRs, pending MB bottlenecks, or overdue schedule tasks detected.");
      recommendedMitigations.push("Continue regular weekly quality hold-point checks and DPR tracking.");
    }

    // Persist risk assessment snapshot when risk score or category changes meaningfully
    try {
      const [lastSnapshot] = await db
        .select()
        .from(projectRiskAssessmentsTable)
        .where(eq(projectRiskAssessmentsTable.projectId, projectId))
        .orderBy(desc(projectRiskAssessmentsTable.assessedAt))
        .limit(1);
      if (
        !lastSnapshot ||
        Math.abs(lastSnapshot.riskScore - calculatedScore) >= 3 ||
        lastSnapshot.riskCategory !== category
      ) {
        await db.insert(projectRiskAssessmentsTable).values({
          projectId,
          riskScore: calculatedScore,
          riskCategory: category,
          cpi: String(cpi),
          spi: String(spi),
          scheduleHealth: spi >= 0.9 || spi === 0 ? "on_track" : "delayed",
          budgetHealth: cpi >= 0.95 || cpi === 0 ? "within_budget" : "over_budget",
          topRiskFactors: JSON.stringify(topRiskFactors),
          recommendedMitigations: JSON.stringify(recommendedMitigations),
          assessedAt: new Date(),
        });
      }
    } catch {
      // Non-fatal history persistence
    }

    const { master, domainKey } = await resolveProjectDomainMaster(projectId);

    res.json({
      success: true,
      data: {
        projectId,
        domainKey,
        domainRiskFocus: master.riskFocus,
        riskScore: calculatedScore,
        riskCategory: category,
        cpi,
        spi,
        openNcrsCount: openNcrs.length,
        pendingMbsCount: pendingMbs.length,
        overdueTasksCount: overdueTasks.length,
        topRiskFactors,
        recommendedMitigations,
        assessedAt: new Date().toISOString(),
      },
    });
  } catch (error: any) {
    sendRouteError(res, error, "enterprise", "Unable to process the enterprise request. Please try again.");
  }
});

// POST /api/enterprise/boq-takeoff/generate
router.post("/enterprise/boq-takeoff/generate", authenticateUser, requireRole(["admin", "project_manager", "sales_manager", "engineer"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const { projectId, title, spaceType, carpetAreaSqft, promptText } = req.body;

    if (!title || !carpetAreaSqft) {
      res.status(400).json({ success: false, error: "Title and carpet area in sqft are required." });
      return;
    }

    const area = Number(carpetAreaSqft);
    if (isNaN(area) || area <= 0) {
      res.status(400).json({ success: false, error: "Carpet area must be a positive number." });
      return;
    }

    const { master, domainKey } = await resolveProjectDomainMaster(
      projectId ? Number(projectId) : null,
      (req as any).user?.tenantId,
    );

    // Heuristic Takeoff Calculator driven by active SaaS domain master norms
    const items = master.boqTakeoff.items.map((it) => {
      const quantity = Math.max(it.minQty || 1, Math.round(area * it.qtyFactor));
      return {
        itemCode: it.itemCode,
        trade: it.trade,
        description: it.description,
        unit: it.unit,
        quantity,
        unitRate: it.unitRate,
        totalAmount: Math.round(quantity * it.unitRate),
      };
    });

    const totalEstimatedCost = items.reduce((sum, it) => sum + it.totalAmount, 0);

    const [created] = await insertReturning(db, boqTakeoffsTable, {
      projectId: projectId ? Number(projectId) : null,
      title: String(title).trim(),
      promptText: String(promptText || `${master.boqTakeoff.defaultPromptPrefix} (${area} sqft)`).trim(),
      spaceType: spaceType || master.boqTakeoff.defaultSpaceType,
      carpetAreaSqft: String(area),
      estimatedCost: String(totalEstimatedCost),
      takeoffItemsJson: JSON.stringify(items),
      status: "generated",
      createdById: (req as any).user?.id || 1,
    });

    res.status(201).json({
      success: true,
      data: {
        ...created,
        domainKey,
        categoryLabel: master.boqTakeoff.categoryLabel,
        items,
        totalEstimatedCost,
        ratePerSqft: Number((totalEstimatedCost / area).toFixed(2)),
      },
    });
  } catch (error: any) {
    sendRouteError(res, error, "enterprise", "Unable to process the enterprise request. Please try again.");
  }
});

// GET /api/enterprise/projects/:id/takeoffs
router.get("/enterprise/projects/:id/takeoffs", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = Number(req.params.id);
    const takeoffs = await db
      .select()
      .from(boqTakeoffsTable)
      .where(eq(boqTakeoffsTable.projectId, projectId))
      .orderBy(desc(boqTakeoffsTable.id));

    res.json({
      success: true,
      data: takeoffs.map((t) => {
        let items: unknown = [];
        try {
          items = typeof t.takeoffItemsJson === "string"
            ? JSON.parse(t.takeoffItemsJson || "[]")
            : (t.takeoffItemsJson ?? []);
        } catch {
          items = [];
        }
        return { ...t, items };
      }),
    });
  } catch (error: any) {
    sendRouteError(res, error, "enterprise", "Unable to process the enterprise request. Please try again.");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. ENTERPRISE ROLE-BASED ACCESS CONTROL (RBAC) DIRECTORY
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/enterprise/rbac/permissions
router.get("/enterprise/rbac/permissions", authenticateUser, async (_req: Request, res: Response): Promise<void> => {
  try {
    const catalog = [
      {
        domain: "Pre-Construction & Bidding",
        permissions: [
          { key: "leads:view", name: "View Sales Pipeline & Inquiries", description: "Access CRM pipeline and inquiry cards" },
          { key: "leads:manage", name: "Create & Qualify Leads", description: "Convert leads into active construction projects" },
          { key: "boq:estimate", name: "Draft & Edit BOQ Line Items", description: "Define quantities, trade rate-cards and unit prices" },
          { key: "boq:approve", name: "Lock & Finalize Client Baseline BOQ", description: "Contractually lock initial contract baseline" },
        ],
      },
      {
        domain: "Field Operations & Measurement",
        permissions: [
          { key: "mb:record", name: "Enter Subcontractor Measurement Book Entries", description: "Submit dimensional measurements L×B×D" },
          { key: "mb:verify", name: "Joint Site Verification", description: "Adjust verified quantities and rejection reasons" },
          { key: "mb:certify", name: "Certify Measurement Abstract", description: "Lock verified measurements into billable RA certificates" },
          { key: "dpr:submit", name: "Submit Daily Progress Report (DPR)", description: "Record daily labor, machines and weather on mobile PWA" },
        ],
      },
      {
        domain: "Quality & Safety Engineering",
        permissions: [
          { key: "itp:inspect", name: "Execute Inspection & Test Plans (ITP)", description: "Sign off quality checklist checkpoints" },
          { key: "holdpoint:signoff", name: "Release Hold-Point Gates", description: "Authorize stage transitions (e.g. screeding, ceiling)" },
          { key: "ncr:raise", name: "Raise Non-Conformance Reports (NCR)", description: "Log defects and assign corrective action plans (CAPA)" },
        ],
      },
      {
        domain: "Commercial & Statutory Billing",
        permissions: [
          { key: "subcontract:issue", name: "Issue Subcontractor Work Orders", description: "Issue legally binding trade contracts" },
          { key: "ipc:certify", name: "Certify Interim Payment Certificates (IPC)", description: "Form 26 running billing with 5% retention and 2% TDS" },
          { key: "variations:approve", name: "Approve Commercial Variation Orders", description: "Sign off additions and omissions with budget impacts" },
          { key: "view_commercials", name: "View Internal Margins & Buy Rates", description: "Unmasked contractor budgets and profit analysis" },
        ],
      },
      {
        domain: "Enterprise Governance & Scheduling",
        permissions: [
          { key: "cpm:manage", name: "Manage CPM Network & Baseline", description: "Adjust task dependencies and critical path schedules" },
          { key: "branches:manage", name: "Multi-Branch Regional Administration", description: "Configure branches and view consolidated multi-branch financials" },
          { key: "users:administer", name: "User Identity & Role Assignment", description: "Provision accounts and manage security roles" },
        ],
      },
    ];

    res.json({ success: true, data: catalog });
  } catch (error: any) {
    sendRouteError(res, error, "enterprise", "Unable to process the enterprise request. Please try again.");
  }
});

// GET /api/enterprise/rbac/matrix
router.get("/enterprise/rbac/matrix", authenticateUser, async (_req: Request, res: Response): Promise<void> => {
  try {
    const matrix = {
      admin: {
        title: "Executive Director / Super Admin",
        canViewCommercials: true,
        canCertifyIpc: true,
        canReleaseHoldPoints: true,
        canIssueSubcontracts: true,
        canManageCpm: true,
        canManageBranches: true,
      },
      project_manager: {
        title: "Senior Project Manager",
        canViewCommercials: true,
        canCertifyIpc: true,
        canReleaseHoldPoints: true,
        canIssueSubcontracts: true,
        canManageCpm: true,
        canManageBranches: false,
      },
      accountant: {
        title: "Financial Controller / Accountant",
        canViewCommercials: true,
        canCertifyIpc: true,
        canReleaseHoldPoints: false,
        canIssueSubcontracts: false,
        canManageCpm: false,
        canManageBranches: false,
      },
      procurement_officer: {
        title: "Procurement & Contracts Lead",
        canViewCommercials: true,
        canCertifyIpc: false,
        canReleaseHoldPoints: false,
        canIssueSubcontracts: true,
        canManageCpm: false,
        canManageBranches: false,
      },
      sales_manager: {
        title: "VP Business Development & Sales",
        canViewCommercials: false,
        canCertifyIpc: false,
        canReleaseHoldPoints: false,
        canIssueSubcontracts: false,
        canManageCpm: false,
        canManageBranches: false,
      },
      engineer: {
        title: "Site Engineer",
        canViewCommercials: false,
        canCertifyIpc: false,
        canReleaseHoldPoints: false,
        canIssueSubcontracts: false,
        canManageCpm: true,
        canManageBranches: false,
      },
      qa_engineer: {
        title: "QA / QC Engineer",
        canViewCommercials: false,
        canCertifyIpc: false,
        canReleaseHoldPoints: true,
        canIssueSubcontracts: false,
        canManageCpm: false,
        canManageBranches: false,
      },
      supervisor: {
        title: "Site Supervisor / Foreman",
        canViewCommercials: false,
        canCertifyIpc: false,
        canReleaseHoldPoints: false,
        canIssueSubcontracts: false,
        canManageCpm: false,
        canManageBranches: false,
      },
      storekeeper: {
        title: "Head Site Storekeeper",
        canViewCommercials: false,
        canCertifyIpc: false,
        canReleaseHoldPoints: false,
        canIssueSubcontracts: false,
        canManageCpm: false,
        canManageBranches: false,
      },
      subcontractor: {
        title: "Trade Subcontractor Partner",
        canViewCommercials: false,
        canCertifyIpc: false,
        canReleaseHoldPoints: false,
        canIssueSubcontracts: false,
        canManageCpm: false,
        canManageBranches: false,
      },
      viewer: {
        title: "Client Representative / Auditor",
        canViewCommercials: false,
        canCertifyIpc: true,
        canReleaseHoldPoints: false,
        canIssueSubcontracts: false,
        canManageCpm: false,
        canManageBranches: false,
      },
    };

    res.json({ success: true, data: matrix });
  } catch (error: any) {
    sendRouteError(res, error, "enterprise", "Unable to process the enterprise request. Please try again.");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. BIM & 3D ARCHITECTURAL SPACE ZONE VIEWER
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/enterprise/projects/:id/bim-model
router.get("/enterprise/projects/:id/bim-model", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = Number(req.params.id);
    if (!Number.isInteger(projectId) || projectId <= 0) {
      res.status(400).json({ success: false, error: "Invalid projectId" });
      return;
    }
    const [project] = await db.select().from(projectsTable).where(eq(projectsTable.id, projectId)).limit(1);
    if (!project) {
      res.status(404).json({ success: false, error: "Project not found" });
      return;
    }
    const snags = await db.select().from(punchListItemsTable).where(eq(punchListItemsTable.projectId, projectId));
    const openSnags = snags.filter((s) => s.status !== "resolved" && s.status !== "closed").length;
    const { master, domainKey } = await resolveProjectDomainMaster(projectId, project.tenantId);

    const zones = master.bimSpace.zones.map((z, idx) => {
      const assignedSnag = idx === 0 ? Math.min(openSnags, 1) : idx === 1 ? Math.max(0, openSnags - 1) : 0;
      return {
        id: z.id,
        name: z.name,
        type: z.type,
        x: z.x,
        y: z.y,
        width: z.width,
        height: z.height,
        areaSqft: z.areaSqft,
        finishSpec: z.finishSpec,
        telemetry: z.telemetry,
        mep: z.mep,
        snagCount: assignedSnag,
        inspectionStatus:
          project.progress >= z.progressThresholdVerified
            ? "verified"
            : project.progress >= z.progressThresholdInProgress
              ? "in_progress"
              : "pending_finishes",
      };
    });

    res.json({
      success: true,
      data: {
        projectId,
        domainKey,
        modelTitle: master.bimSpace.modelTitle,
        badgeLabel: master.bimSpace.badgeLabel,
        buildingName: project.name,
        floorLevel: project.location
          ? `${master.bimSpace.levelLabel} • ${project.location}`
          : master.bimSpace.levelLabel,
        areaUnitLabel: master.bimSpace.areaUnitLabel,
        metricDefinitions: master.bimSpace.metricDefinitions,
        layers: master.bimSpace.layers,
        totalFloorAreaSqft: zones.reduce((s, z) => s + z.areaSqft, 0),
        zones,
      },
    });
  } catch (error: any) {
    sendRouteError(res, error, "enterprise", "Unable to process the enterprise request. Please try again.");
  }
});

export default router;
