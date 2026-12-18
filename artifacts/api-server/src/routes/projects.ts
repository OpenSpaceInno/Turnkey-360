import { Router, type IRouter, type Request } from "express";
import { eq, desc, asc, and, sql } from "drizzle-orm";
import {
  db,
  projectsTable,
  tenantsTable,
  tasksTable,
  budgetItemsTable,
  raBillsTable,
  stakeholdersTable,
  usersTable,
  punchListItemsTable,
  qualityChecklistsTable,
  invoicesTable,
  vendorInvoicesTable,
  expensesTable,
  financialInstrumentsTable,
  materialsTable,
  materialRequestsTable,
  rfqsTable,
  purchaseOrdersTable,
  communicationsTable,
  meetingsTable,
  documentsTable,
  variationOrdersTable,
  measurementBooksTable,
  cpmScheduleTasksTable,
  projectRiskAssessmentsTable,
  boqTakeoffsTable,
  retentionRecordsTable,
  subcontractorWorkOrdersTable,
  clientRfisTable,
  clientDlpDefectsTable,
  clientMaterialApprovalsTable,
  clientHandoverItemsTable,
  nonConformanceReportsTable,
  safetyBriefingsTable,
  workerAttendanceTable,
  equipmentUsageLogsTable,
  equipmentTable,
} from "@workspace/db";
import { numKeys } from "../lib/transforms";
import { getCurrentUser } from "../lib/session";
import { requireRole, resolveRequestUser } from "../lib/auth-middleware";
import {
  parseLeadershipAssignments,
  isProjectVisibleToUser,
  isUserDirectlyAssignedToProject,
  ORG_WIDE_PROJECT_ROLES,
} from "../lib/project-visibility";
import { emitWorkflowEvent, recomputeProjectProgress } from "../lib/workflow-events";
import { refreshClientsForProject } from "./events";
import { insertReturning, updateReturning } from "../lib/db-helpers";
import { parseOptionalPositiveIntQuery, requireParamId, toDateOnlyOrNull, toDecimalStringOrNull } from "../lib/request-helpers";
import { computeProjectFinancialSnapshots, computeProjectReviewSnapshots } from "../lib/project-financials";

export { parseLeadershipAssignments, isProjectVisibleToUser };

const router: IRouter = Router();

const fProj = (r: Record<string, unknown>) =>
  numKeys(r, ["budget", "contractValue", "approvedBudget", "overheadPercent", "pettyCashFloat"]);
const fBudget = (r: Record<string, unknown>) =>
  numKeys(r, ["budgeted", "actual", "committed"]);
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

const CAN_VIEW_PROJECT_BUDGET = ["admin", "super_admin", "accountant", "project_manager"];

export async function getIndirectAssignedProjectIds(user: {
  id: number;
  email?: string | null;
  tenantId?: number | null;
}): Promise<Set<number>> {
  const uid = Number(user?.id);
  const ids = new Set<number>();
  if (!Number.isInteger(uid) || uid <= 0) return ids;
  const tenantId = Number(user?.tenantId) || 1;
  const email = String(user?.email || "").trim().toLowerCase();

  const [woRows, mbRows, taskRows, stakeholderRows] = await Promise.all([
    db
      .select({ projectId: subcontractorWorkOrdersTable.projectId })
      .from(subcontractorWorkOrdersTable)
      .where(and(eq(subcontractorWorkOrdersTable.tenantId, tenantId), eq(subcontractorWorkOrdersTable.subcontractorId, uid))),
    db
      .select({ projectId: measurementBooksTable.projectId })
      .from(measurementBooksTable)
      .where(and(eq(measurementBooksTable.tenantId, tenantId), eq(measurementBooksTable.subcontractorId, uid))),
    db
      .select({ projectId: tasksTable.projectId })
      .from(tasksTable)
      .where(eq(tasksTable.assignedToId, uid)),
    email
      ? db
          .select({ projectId: stakeholdersTable.projectId, email: stakeholdersTable.email })
          .from(stakeholdersTable)
      : Promise.resolve([] as Array<{ projectId: number; email: string | null }>),
  ]);

  for (const r of woRows) if (r.projectId) ids.add(Number(r.projectId));
  for (const r of mbRows) if (r.projectId) ids.add(Number(r.projectId));
  for (const r of taskRows) if (r.projectId) ids.add(Number(r.projectId));
  for (const r of stakeholderRows) {
    if (r.projectId && String(r.email || "").trim().toLowerCase() === email) {
      ids.add(Number(r.projectId));
    }
  }
  return ids;
}

export async function getUserScope(
  req: Request,
  orgWideRoles: string[] = ORG_WIDE_PROJECT_ROLES
) {
  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const tenantId = Number(me?.tenantId) || 1;
  const role = me?.activeRole || "viewer";
  const isAdmin = role === "admin" || role === "super_admin";
  const isOrgWide = isAdmin || orgWideRoles.includes(role);
  if (isOrgWide) {
    return { me, tenantId, isAdmin, isOrgWide: true, visibleProjectIds: null as Set<number> | null };
  }
  const [allProjects, indirectIds] = await Promise.all([
    db.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId)),
    getIndirectAssignedProjectIds(me),
  ]);
  const visibleProjectIds = new Set(
    allProjects.filter((p) => isProjectVisibleToUser(p, me, false, indirectIds)).map((p) => p.id)
  );
  return { me, tenantId, isAdmin, isOrgWide: false, visibleProjectIds };
}

export async function ensureProjectAccess(
  req: Request,
  res: import("express").Response,
  projectId: number | string | null | undefined,
  orgWideRoles: string[] = ORG_WIDE_PROJECT_ROLES
): Promise<boolean> {
  if (projectId === undefined || projectId === null || projectId === "") return true;
  const pid = Number(projectId);
  if (!Number.isInteger(pid) || pid <= 0) {
    res.status(400).json({ error: "Invalid projectId parameter" });
    return false;
  }
  const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, orgWideRoles);
  const [projRow] = await db
    .select({ id: projectsTable.id, tenantId: projectsTable.tenantId })
    .from(projectsTable)
    .where(eq(projectsTable.id, pid))
    .limit(1);
  if (!projRow) {
    res.status(404).json({ error: `Project #${pid} not found` });
    return false;
  }
  if (Number(projRow.tenantId) !== Number(tenantId)) {
    res.status(403).json({ error: `Cross-tenant access denied for project #${pid}` });
    return false;
  }
  if (isOrgWide || visibleProjectIds?.has(pid)) return true;
  res.status(403).json({
    error: `Access denied. Project #${pid} is not assigned to your active role.`,
  });
  return false;
}

router.get("/projects", async (req, res): Promise<void> => {
  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const tenantId = Number(me?.tenantId) || 1;
  const role = me?.activeRole || "viewer";
  const canSeeBudget = CAN_VIEW_PROJECT_BUDGET.includes(role) || role.includes("project_manager");

  const [rows, users, indirectIds] = await Promise.all([
    db
      .select()
      .from(projectsTable)
      .where(eq(projectsTable.tenantId, tenantId))
      .orderBy(desc(projectsTable.createdAt)),
    db.select().from(usersTable).where(eq(usersTable.tenantId, tenantId)),
    getIndirectAssignedProjectIds(me),
  ]);

  const userMap = new Map(users.map((u) => [u.id, { id: u.id, name: u.name, email: u.email, activeRole: u.activeRole, designation: u.designation }]));

  const forceAssigned = req.query.assignedOnly === "true" || req.query.assignedToMe === "true";

  const visibleRows = rows.filter((r) => isProjectVisibleToUser(r, me, forceAssigned, indirectIds));
  const [financialMap, reviewMap] = await Promise.all([
    canSeeBudget ? computeProjectFinancialSnapshots(visibleRows) : Promise.resolve(new Map()),
    computeProjectReviewSnapshots(visibleRows.map((r) => Number(r.id))),
  ]);

  const list = visibleRows
    .map((r) => {
      const formatted = fProj(r);
      if (!canSeeBudget) {
        formatted.budget = null;
        formatted.contractValue = null;
        formatted.approvedBudget = null;
        formatted.overheadPercent = null;
      }
      const customMap = parseLeadershipAssignments(r.leadershipAssignments);
      const isAssigned = isUserDirectlyAssignedToProject(r, me.id, indirectIds);
      return {
        ...formatted,
        leadershipAssignments: customMap,
        isAssigned,
        financialSummary: canSeeBudget ? financialMap.get(Number(r.id)) || null : null,
        operationalReview: reviewMap.get(Number(r.id)) || null,
        projectManager: r.projectManagerId ? userMap.get(r.projectManagerId as number) || null : null,
        siteEngineer: r.siteEngineerId ? userMap.get(r.siteEngineerId as number) || null : null,
        siteSupervisor: r.siteSupervisorId ? userMap.get(r.siteSupervisorId as number) || null : null,
        qaEngineer: r.qaEngineerId ? userMap.get(r.qaEngineerId as number) || null : null,
        storekeeper: r.storekeeperId ? userMap.get(r.storekeeperId as number) || null : null,
        subcontractor: r.subcontractorId ? userMap.get(r.subcontractorId as number) || null : null,
        accountant: r.accountantId ? userMap.get(r.accountantId as number) || null : null,
        procurementOfficer: r.procurementOfficerId ? userMap.get(r.procurementOfficerId as number) || null : null,
        salesManager: r.salesManagerId ? userMap.get(r.salesManagerId as number) || null : null,
        clientPmc: r.clientPmcId ? userMap.get(r.clientPmcId as number) || null : null,
      };
    });

  res.json(list);
});

router.post("/projects", async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req);
  const tenantId = Number(me?.tenantId) || 1;
  const role = me?.activeRole || "viewer";
  if (!["admin", "project_manager", "sales_manager"].includes(role) && !role.includes("project_manager")) {
    res.status(403).json({ error: "Access denied. Creating projects requires admin, PM, or sales manager role." });
    return;
  }
  const b = req.body ?? {};
  if (!b.name) {
    res.status(400).json({ error: "name required" });
    return;
  }

  const [tenantRow] = await db
    .select({ maxProjects: tenantsTable.maxProjects, defaultPettyCashFloat: tenantsTable.defaultPettyCashFloat })
    .from(tenantsTable)
    .where(eq(tenantsTable.id, tenantId))
    .limit(1);
  const [{ cnt }] = await db
    .select({ cnt: sql<number>`COUNT(*)` })
    .from(projectsTable)
    .where(eq(projectsTable.tenantId, tenantId));
  const maxProjects = Number(tenantRow?.maxProjects ?? 50);
  if (Number(cnt) >= maxProjects) {
    res.status(403).json({
      error: `Project quota reached (${cnt}/${maxProjects}). Contact platform admin to increase your limit.`,
      code: "QUOTA_EXCEEDED",
    });
    return;
  }

  const tenantUsers = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.tenantId, tenantId));
  const validUserIds = new Set(tenantUsers.map((u) => Number(u.id)));
  const parseId = (val: unknown): number | null => {
    if (val === null || val === undefined || val === "" || val === "none" || val === 0 || val === "0") return null;
    const num = Number(val);
    return !isNaN(num) && num > 0 && validUserIds.has(num) ? num : null;
  };
  const sanitizedCustom = (() => {
    if (!b.leadershipAssignments) return null;
    const rawMap = parseLeadershipAssignments(b.leadershipAssignments);
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(rawMap)) {
      if (validUserIds.has(v)) out[k] = v;
    }
    return JSON.stringify(out);
  })();

  const defaultFloat = toDecimalStringOrNull(b.pettyCashFloat) ?? tenantRow?.defaultPettyCashFloat ?? "50000.00";

  const [p] = await insertReturning(db, projectsTable, {
      tenantId,
      name: b.name,
      type: b.type || null,
      location: b.location || null,
      siteLat: b.siteLat !== undefined && b.siteLat !== "" ? Number(b.siteLat) : null,
      siteLng: b.siteLng !== undefined && b.siteLng !== "" ? Number(b.siteLng) : null,
      geofenceRadiusMeters: b.geofenceRadiusMeters ? Number(b.geofenceRadiusMeters) : 250,
      clientName: b.clientName || null,
      startDate: toDateOnlyOrNull(b.startDate),
      endDate: toDateOnlyOrNull(b.endDate),
      budget: toDecimalStringOrNull(b.budget) ?? toDecimalStringOrNull(b.approvedBudget),
      contractValue: toDecimalStringOrNull(b.contractValue) ?? toDecimalStringOrNull(b.budget),
      approvedBudget: toDecimalStringOrNull(b.approvedBudget) ?? toDecimalStringOrNull(b.budget),
      overheadPercent: toDecimalStringOrNull(b.overheadPercent) ?? "10.00",
      pettyCashFloat: defaultFloat,
      projectManagerId: parseId(b.projectManagerId),
      siteEngineerId: parseId(b.siteEngineerId),
      siteSupervisorId: parseId(b.siteSupervisorId),
      qaEngineerId: parseId(b.qaEngineerId),
      storekeeperId: parseId(b.storekeeperId),
      subcontractorId: parseId(b.subcontractorId),
      accountantId: parseId(b.accountantId),
      procurementOfficerId: parseId(b.procurementOfficerId),
      salesManagerId: parseId(b.salesManagerId),
      clientPmcId: parseId(b.clientPmcId),
      leadershipAssignments: sanitizedCustom,
      branchId: parseId(b.branchId),
      description: b.description ?? null,
      status: b.status ?? "planning",
      progress: b.progress ? Number(b.progress) : 0,
      teamSize: b.teamSize != null && b.teamSize !== "" ? Number(b.teamSize) : null,
      createdById: me.id,
    });
  if (p) {
    refreshClientsForProject(p);
    await emitWorkflowEvent({
      type: "project_created",
      tenantId,
      projectId: p.id,
      actorId: me.id,
      targetRoles: ["admin", "project_manager", "engineer", "procurement_officer", "accountant"],
      entityType: "project",
      entityId: p.id,
      title: `New Project Created: ${p.name}`,
      message: `${p.name} has been initialized by ${me.name}.`,
      link: `/projects/${p.id}`,
      auditActivity: `Created project '${p.name}' (#${p.id})`,
      payload: { id: p.id, status: p.status },
    });
  }
  res.status(201).json(fProj(p!));
});

router.get("/projects/:id", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const tenantId = Number(me?.tenantId) || 1;
  const role = me?.activeRole || "viewer";
  const canSeeBudget = CAN_VIEW_PROJECT_BUDGET.includes(role) || role.includes("project_manager");

  const [p] = await db.select().from(projectsTable).where(eq(projectsTable.id, id));
  if (!p) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (Number(p.tenantId) !== tenantId) {
    res.status(403).json({ error: `Cross-tenant access denied for project #${id}` });
    return;
  }

  // Enforce role-based project visibility
  const indirectDetailIds = await getIndirectAssignedProjectIds(me);
  if (!isProjectVisibleToUser(p, me, false, indirectDetailIds)) {
    res.status(403).json({
      error: `Access denied. Project #${id} is not assigned to your active role (${role}).`,
    });
    return;
  }

  const tasks = await db
    .select({ t: tasksTable, n: usersTable.name })
    .from(tasksTable)
    .leftJoin(usersTable, eq(usersTable.id, tasksTable.assignedToId))
    .where(eq(tasksTable.projectId, id))
    .orderBy(asc(tasksTable.id));
  const budgetItems = canSeeBudget
    ? await db
      .select()
      .from(budgetItemsTable)
      .where(eq(budgetItemsTable.projectId, id))
    : [];
  const raBills = canSeeBudget
    ? await db
      .select()
      .from(raBillsTable)
      .where(eq(raBillsTable.projectId, id))
      .orderBy(desc(raBillsTable.id))
    : [];
  const stakeholders = await db
    .select()
    .from(stakeholdersTable)
    .where(eq(stakeholdersTable.projectId, id));

  const users = await db.select().from(usersTable).where(eq(usersTable.tenantId, tenantId));
  const userMap = new Map(users.map((u) => [u.id, { id: u.id, name: u.name, email: u.email, activeRole: u.activeRole, designation: u.designation }]));

  const formattedProj = fProj(p);
  if (!canSeeBudget) {
    formattedProj.budget = null;
    formattedProj.contractValue = null;
    formattedProj.approvedBudget = null;
    formattedProj.overheadPercent = null;
  }

  const [financialMap, reviewMap] = await Promise.all([
    canSeeBudget ? computeProjectFinancialSnapshots([p]) : Promise.resolve(new Map()),
    computeProjectReviewSnapshots([id]),
  ]);

  const customMap = parseLeadershipAssignments(p.leadershipAssignments);
  const leadershipTeam: Record<string, any> = {};
  for (const [roleKey, uid] of Object.entries(customMap)) {
    leadershipTeam[roleKey] = userMap.get(uid) || null;
  }

  res.json({
    ...formattedProj,
    leadershipAssignments: customMap,
    leadershipTeam,
    financialSummary: canSeeBudget ? financialMap.get(id) || null : null,
    operationalReview: reviewMap.get(id) || null,
    projectManager: p.projectManagerId ? userMap.get(p.projectManagerId) || null : null,
    siteEngineer: p.siteEngineerId ? userMap.get(p.siteEngineerId) || null : null,
    siteSupervisor: p.siteSupervisorId ? userMap.get(p.siteSupervisorId) || null : null,
    qaEngineer: p.qaEngineerId ? userMap.get(p.qaEngineerId) || null : null,
    storekeeper: p.storekeeperId ? userMap.get(p.storekeeperId) || null : null,
    subcontractor: p.subcontractorId ? userMap.get(p.subcontractorId) || null : null,
    accountant: p.accountantId ? userMap.get(p.accountantId) || null : null,
    procurementOfficer: p.procurementOfficerId ? userMap.get(p.procurementOfficerId) || null : null,
    salesManager: p.salesManagerId ? userMap.get(p.salesManagerId) || null : null,
    clientPmc: p.clientPmcId ? userMap.get(p.clientPmcId) || null : null,
    tasks: tasks.map((r) => ({ ...r.t, assignedToName: r.n })),
    budgetItems: budgetItems.map(fBudget),
    raBills: raBills.map(fRa),
    stakeholders,
  });
});

router.get("/projects/:id/stats", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const role = me?.activeRole || "viewer";
  const canSeeBudget = CAN_VIEW_PROJECT_BUDGET.includes(role) || role.includes("project_manager");

  const [p] = await db.select().from(projectsTable).where(eq(projectsTable.id, id));
  if (!p) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  // Enforce role-based project visibility
  const indirectStatsIds = await getIndirectAssignedProjectIds(me);
  if (!isProjectVisibleToUser(p, me, false, indirectStatsIds)) {
    res.status(403).json({
      error: `Access denied. Project #${id} is not assigned to your active role (${role}).`,
    });
    return;
  }

  const tasks = await db.select().from(tasksTable).where(eq(tasksTable.projectId, id));
  const budgetItems = canSeeBudget
    ? await db.select().from(budgetItemsTable).where(eq(budgetItemsTable.projectId, id))
    : [];
  const punchItems = await db.select().from(punchListItemsTable).where(eq(punchListItemsTable.projectId, id));

  const totalBudgeted = budgetItems.reduce((sum, b) => sum + Number(b.budgeted || 0), 0);
  const totalActual = budgetItems.reduce((sum, b) => sum + Number(b.actual || 0), 0);
  const totalCommitted = budgetItems.reduce((sum, b) => sum + Number(b.committed || 0), 0);
  const completedTasks = tasks.filter((t) => t.status === "completed").length;
  const openIssues = punchItems.filter((i) => i.status !== "closed" && i.status !== "resolved").length;

  res.json({
    projectId: id,
    projectName: p.name,
    projectBudget: canSeeBudget ? Number(p.budget || 0) : 0,
    totalBudgeted,
    totalActual,
    totalCommitted,
    taskCount: tasks.length,
    completedTasks,
    progress: p.progress || 0,
    openIssues,
    health: openIssues > 5 ? "at_risk" : totalActual > (totalBudgeted || Number(p.budget || 0)) ? "warning" : "good",
  });
});

router.get("/projects/:id/financial-review", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const tenantId = Number(me?.tenantId) || 1;
  const role = me?.activeRole || "viewer";
  const canSeeBudget = CAN_VIEW_PROJECT_BUDGET.includes(role) || role.includes("project_manager");

  const [p] = await db.select().from(projectsTable).where(eq(projectsTable.id, id));
  if (!p) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  if (Number(p.tenantId) !== tenantId) {
    res.status(403).json({ error: `Cross-tenant access denied for project #${id}` });
    return;
  }
  const indirectReviewIds = await getIndirectAssignedProjectIds(me);
  if (!isProjectVisibleToUser(p, me, false, indirectReviewIds)) {
    res.status(403).json({ error: `Access denied. Project #${id} is not assigned to your active role.` });
    return;
  }
  if (!canSeeBudget) {
    res.status(403).json({ error: "Financial & overhead comparison is restricted to Project Owners, Admins, PMs, and Accountants." });
    return;
  }

  const [financialMap, reviewMap] = await Promise.all([
    computeProjectFinancialSnapshots([p]),
    computeProjectReviewSnapshots([id]),
  ]);

  res.json({
    project: fProj(p),
    financialSummary: financialMap.get(id) || null,
    operationalReview: reviewMap.get(id) || null,
  });
});

router.patch("/projects/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) {
    res.status(400).json({ error: "Invalid project id" });
    return;
  }
  const me = await resolveRequestUser(req);
  const role = me?.activeRole || "viewer";

  const [existing] = await db.select().from(projectsTable).where(eq(projectsTable.id, id));
  if (!existing) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (Number(existing.tenantId) !== Number(me.tenantId || 1)) {
    res.status(403).json({ error: `Cross-tenant access denied for project #${id}` });
    return;
  }

  const isAdmin = role === "admin" || (me.roles && me.roles.includes("admin"));
  const isCreator = Number(existing.createdById) === me.id;
  const isAssignedPM =
    (role === "project_manager" || role.includes("project_manager")) &&
    Number(existing.projectManagerId) === me.id;
  const customMap = parseLeadershipAssignments(existing.leadershipAssignments);
  const isAssignedCustomRole = customMap[role] === me.id;
  const isAssignedTeamMember =
    role !== "viewer" &&
    role !== "subcontractor" &&
    isProjectVisibleToUser(existing, me, true);

  if (!isAdmin && !isCreator && !isAssignedPM && !isAssignedCustomRole && !isAssignedTeamMember) {
    res.status(403).json({
      error: "Access denied. Only an Administrator, project creator, or assigned project team member can update project governance.",
    });
    return;
  }

  const b = req.body ?? {};
  const update: Record<string, unknown> = {};

  const tenantUsers = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.tenantId, Number(existing.tenantId) || 1));
  const validUserIds = new Set(tenantUsers.map((u) => Number(u.id)));
  const parseId = (val: unknown): number | null => {
    if (val === null || val === undefined || val === "" || val === "none" || val === 0 || val === "0") return null;
    const num = Number(val);
    return !isNaN(num) && num > 0 && validUserIds.has(num) ? num : null;
  };

  for (const k of [
    "name",
    "type",
    "location",
    "clientName",
    "startDate",
    "endDate",
    "description",
    "status",
    "progress",
    "teamSize",
  ]) {
    if (b[k] !== undefined) {
      if (k === "teamSize") {
        update[k] = b[k] === null || b[k] === "" ? null : Number(b[k]);
      } else if (k === "progress") {
        update[k] = b[k] === null || b[k] === "" ? 0 : Number(b[k]);
      } else if (k === "startDate" || k === "endDate") {
        update[k] = toDateOnlyOrNull(b[k]);
      } else {
        update[k] = b[k] === null ? null : b[k];
      }
    }
  }

  for (const k of [
    "projectManagerId",
    "siteEngineerId",
    "siteSupervisorId",
    "qaEngineerId",
    "storekeeperId",
    "subcontractorId",
    "accountantId",
    "procurementOfficerId",
    "salesManagerId",
    "clientPmcId",
    "branchId",
  ]) {
    if (b[k] !== undefined) {
      update[k] = parseId(b[k]);
    }
  }
  if (b.leadershipAssignments !== undefined) {
    const rawMap = parseLeadershipAssignments(b.leadershipAssignments);
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(rawMap)) {
      if (validUserIds.has(v)) out[k] = v;
    }
    update.leadershipAssignments = JSON.stringify(out);
  }

  const canEditCommercials = isAdmin || isAssignedPM || role === "accountant" || isCreator;
  const changedNum = (incoming: unknown, cur: unknown) =>
    incoming !== undefined && Number(incoming ?? 0) !== Number(cur ?? 0);
  const changedId = (incoming: unknown, cur: unknown) =>
    incoming !== undefined && (parseId(incoming) ?? null) !== (cur != null ? Number(cur) : null);
  if (
    !canEditCommercials &&
    (changedNum(b.budget, existing.budget) ||
      changedNum(b.contractValue, existing.contractValue) ||
      changedNum(b.approvedBudget, existing.approvedBudget) ||
      changedNum(b.overheadPercent, existing.overheadPercent) ||
      changedNum(b.pettyCashFloat, existing.pettyCashFloat) ||
      changedId(b.projectManagerId, existing.projectManagerId) ||
      changedId(b.accountantId, existing.accountantId))
  ) {
    res.status(403).json({
      error: "Access denied. Only Admins, Project Managers, or Accountants can edit project commercials or financial leadership.",
    });
    return;
  }

  // Quality Hold-Point Gate before advancing turnkey stage
  const STAGE_ORDER = ["planning", "execution", "qc", "handover", "completed"];
  if (b.status !== undefined && b.status !== existing.status) {
    const curIdx = STAGE_ORDER.indexOf(String(existing.status || "").toLowerCase());
    const nextIdx = STAGE_ORDER.indexOf(String(b.status).toLowerCase());
    if (nextIdx > curIdx && curIdx >= 0 && !(isAdmin && b.forceAdvance === true)) {
      const holdPoints = await db
        .select()
        .from(qualityChecklistsTable)
        .where(
          and(
            eq(qualityChecklistsTable.projectId, id),
            eq(qualityChecklistsTable.stage, String(existing.status).toLowerCase()),
            eq(qualityChecklistsTable.isHoldPoint, true),
          ),
        );
      const blocking = holdPoints.filter((h) => h.status !== "passed" && h.status !== "waived");
      if (blocking.length > 0) {
        res.status(409).json({
          error: `Stage advance blocked: ${blocking.length} unresolved Quality Hold Point(s) in '${existing.status}' stage.`,
          blockingHoldPoints: blocking,
        });
        return;
      }
    }
  }

  if (b.budget !== undefined)
    update.budget = b.budget == null || b.budget === "" ? null : String(b.budget);
  if (b.contractValue !== undefined)
    update.contractValue = b.contractValue == null || b.contractValue === "" ? null : String(b.contractValue);
  if (b.approvedBudget !== undefined)
    update.approvedBudget = b.approvedBudget == null || b.approvedBudget === "" ? null : String(b.approvedBudget);
  if (b.overheadPercent !== undefined && b.overheadPercent !== null && b.overheadPercent !== "") {
    const ohNum = Number(b.overheadPercent);
    if (!Number.isFinite(ohNum) || ohNum < 0 || ohNum > 100) {
      res.status(400).json({ error: "Overhead percentage must be between 0 and 100." });
      return;
    }
    update.overheadPercent = ohNum.toFixed(2);
  }
  if (b.pettyCashFloat !== undefined)
    update.pettyCashFloat = b.pettyCashFloat == null || b.pettyCashFloat === "" ? null : String(b.pettyCashFloat);
  if (b.siteLat !== undefined)
    update.siteLat = b.siteLat == null || b.siteLat === "" ? null : Number(b.siteLat);
  if (b.siteLng !== undefined)
    update.siteLng = b.siteLng == null || b.siteLng === "" ? null : Number(b.siteLng);
  if (b.geofenceRadiusMeters !== undefined && b.geofenceRadiusMeters !== "")
    update.geofenceRadiusMeters = Number(b.geofenceRadiusMeters) || 250;

  if (Object.keys(update).length === 0) {
    res.json(fProj(existing));
    return;
  }

  const [p] = await updateReturning(db, projectsTable, eq(projectsTable.id, id), update);
  if (!p) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  refreshClientsForProject(p);
  await emitWorkflowEvent({
    type: "project_updated",
    tenantId: Number(p.tenantId) || 1,
    projectId: p.id,
    actorId: me.id,
    targetRoles: ["admin", "project_manager", "engineer", "procurement_officer", "accountant"],
    entityType: "project",
    entityId: p.id,
    title: b.status && b.status !== existing.status ? `Project Status Updated: ${p.name}` : undefined,
    message: b.status && b.status !== existing.status ? `${p.name} moved to ${String(p.status).toUpperCase()} by ${me.name}.` : undefined,
    link: `/projects/${p.id}`,
    auditActivity: `Updated project #${p.id} (${Object.keys(update).join(", ")})`,
    payload: { id: p.id, status: p.status, progress: p.progress },
  });
  res.json(fProj(p));
});

router.delete("/projects/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) {
    res.status(400).json({ error: "Invalid project id" });
    return;
  }
  const me = await resolveRequestUser(req);
  const role = me?.activeRole || "viewer";

  if (role !== "admin" && !(me.roles && me.roles.includes("admin"))) {
    res.status(403).json({ error: "Only administrators can delete projects." });
    return;
  }
  const [existing] = await db.select().from(projectsTable).where(eq(projectsTable.id, id)).limit(1);
  if (!existing) {
    res.sendStatus(204);
    return;
  }
  if (Number(existing.tenantId) !== Number(me.tenantId || 1)) {
    res.status(403).json({ error: `Cross-tenant access denied for project #${id}` });
    return;
  }

  await db.transaction(async (tx) => {
    const projectTables = [
      tasksTable,
      budgetItemsTable,
      raBillsTable,
      stakeholdersTable,
      punchListItemsTable,
      qualityChecklistsTable,
      invoicesTable,
      vendorInvoicesTable,
      expensesTable,
      financialInstrumentsTable,
      materialsTable,
      materialRequestsTable,
      rfqsTable,
      purchaseOrdersTable,
      communicationsTable,
      meetingsTable,
      documentsTable,
      variationOrdersTable,
      measurementBooksTable,
      cpmScheduleTasksTable,
      projectRiskAssessmentsTable,
      boqTakeoffsTable,
      retentionRecordsTable,
      subcontractorWorkOrdersTable,
      clientRfisTable,
      clientDlpDefectsTable,
      clientMaterialApprovalsTable,
      clientHandoverItemsTable,
      nonConformanceReportsTable,
      safetyBriefingsTable,
      workerAttendanceTable,
      equipmentUsageLogsTable,
    ];
    for (const tbl of projectTables) {
      await tx.delete(tbl).where(eq((tbl as any).projectId, id));
    }
    await tx.update(equipmentTable).set({ projectId: null }).where(eq(equipmentTable.projectId, id));
    await tx.delete(projectsTable).where(eq(projectsTable.id, id));
  });
  res.sendStatus(204);
});

router.get("/tasks", async (req, res): Promise<void> => {
  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const isAdmin = (me?.activeRole || "viewer") === "admin";
  const projectId = parseOptionalPositiveIntQuery(req, res, "projectId");
  if (projectId === null) return;

  if (projectId) {
    const [proj] = await db.select().from(projectsTable).where(eq(projectsTable.id, projectId));
    if (proj && !isProjectVisibleToUser(proj, me, !isAdmin)) {
      res.json([]);
      return;
    }
  }

  const baseQuery = db
    .select({ t: tasksTable, n: usersTable.name, p: projectsTable.name, proj: projectsTable })
    .from(tasksTable)
    .leftJoin(usersTable, eq(usersTable.id, tasksTable.assignedToId))
    .leftJoin(projectsTable, eq(projectsTable.id, tasksTable.projectId));
  const tenantId = Number(me?.tenantId) || 1;
  const rows = projectId
    ? await baseQuery
        .where(and(eq(tasksTable.tenantId, tenantId), eq(tasksTable.projectId, projectId)))
        .orderBy(desc(tasksTable.createdAt))
    : await baseQuery.where(eq(tasksTable.tenantId, tenantId)).orderBy(desc(tasksTable.createdAt));

  const accessibleRows = rows.filter((r) => {
    if (!r.proj) return isAdmin;
    return isProjectVisibleToUser(r.proj, me, !isAdmin);
  });

  res.json(accessibleRows.map((r) => ({ ...r.t, assignedToName: r.n, projectName: r.p })));
});

router.post(
  "/tasks",
  requireRole(["admin", "project_manager", "engineer", "qa_engineer", "supervisor"]),
  async (req, res): Promise<void> => {
  const b = req.body ?? {};
  if (!b.projectId || !b.title) {
    res.status(400).json({ error: "projectId and title required" });
    return;
  }
  if (!(await ensureProjectAccess(req, res, b.projectId))) return;
  const me = await resolveRequestUser(req);
  const [t] = await insertReturning(db, tasksTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId: Number(b.projectId),
      title: b.title,
      description: b.description ?? null,
      assignedToId: b.assignedToId ? Number(b.assignedToId) : null,
      startDate: toDateOnlyOrNull(b.startDate),
      endDate: toDateOnlyOrNull(b.endDate),
      priority: b.priority ?? "medium",
      status: b.status ?? "todo",
      progress: b.progress ?? 0,
      parentTaskId: b.parentTaskId ?? null,
      createdById: me.id,
    });
  await recomputeProjectProgress(t!.projectId);
  await emitWorkflowEvent({
    type: "task_updated",
    projectId: t!.projectId,
    actorId: me.id,
    targetUserIds: [t!.assignedToId],
    entityType: "task",
    entityId: t!.id,
    title: `Task Assigned: ${t!.title}`,
    message: `${t!.title} (${t!.priority} priority) created.`,
    link: `/tasks`,
    auditActivity: `Created task '${t!.title}' on project #${t!.projectId}`,
    payload: { taskId: t!.id, status: t!.status, progress: t!.progress },
  });
  res.status(201).json(t);
});

router.patch(
  "/tasks/:id",
  requireRole(["admin", "project_manager", "engineer", "qa_engineer", "supervisor"]),
  async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid task id" }); return; }
  const [existing] = await db.select().from(tasksTable).where(eq(tasksTable.id, id)).limit(1);
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

  const me = await resolveRequestUser(req);
  const b = req.body ?? {};
  if (b.projectId !== undefined && Number(b.projectId) !== Number(existing.projectId)) {
    if (!(await ensureProjectAccess(req, res, b.projectId))) return;
  }
  const update: Record<string, unknown> = {};
  for (const k of [
    "projectId",
    "title",
    "description",
    "assignedToId",
    "startDate",
    "endDate",
    "priority",
    "status",
    "progress",
    "parentTaskId",
  ]) {
    if (b[k] !== undefined) {
      if (k === "startDate" || k === "endDate") {
        update[k] = toDateOnlyOrNull(b[k]);
      } else {
        update[k] = b[k];
      }
    }
  }
  const measuredQtyNum = b.measuredQty !== undefined && b.measuredQty !== "" ? Number(b.measuredQty) : null;
  if (measuredQtyNum !== null && Number.isFinite(measuredQtyNum) && measuredQtyNum > 0) {
    const baseDesc = String((update.description ?? existing.description ?? "") || "").replace(/\n?\[Measured Qty:\s*[^\]]+\]/g, "").trim();
    update.description = baseDesc ? `${baseDesc}\n[Measured Qty: ${measuredQtyNum}]` : `[Measured Qty: ${measuredQtyNum}]`;
  }
  if (Object.keys(update).length === 0) {
    res.json(existing);
    return;
  }
  const [t] = await updateReturning(db, tasksTable, eq(tasksTable.id, id), update);
  await recomputeProjectProgress(t!.projectId);
  await emitWorkflowEvent({
    type: "task_updated",
    projectId: t!.projectId,
    actorId: me.id,
    targetRoles: t!.status === "completed" || t!.status === "review" ? ["project_manager"] : [],
    targetUserIds: [t!.assignedToId !== existing.assignedToId ? t!.assignedToId : null],
    entityType: "task",
    entityId: t!.id,
    title:
      t!.status === "completed"
        ? `Task Completed: ${t!.title}`
        : t!.status === "review"
          ? `Task Ready for Review: ${t!.title}`
          : undefined,
    message:
      t!.status === "completed"
        ? `${me.name} completed task "${t!.title}".`
        : t!.status === "review"
          ? `${me.name} submitted "${t!.title}" (${t!.progress}%) for PM review.`
          : undefined,
    link: `/tasks`,
    auditActivity: `Updated task '${t!.title}' -> ${t!.status} (${t!.progress}%)`,
    payload: { taskId: t!.id, status: t!.status, progress: t!.progress },
  });
  res.json(t);
});

router.delete(
  "/tasks/:id",
  requireRole(["admin", "project_manager", "engineer"]),
  async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid task id" }); return; }
  const [existing] = await db.select().from(tasksTable).where(eq(tasksTable.id, id)).limit(1);
  if (!existing) { res.sendStatus(204); return; }
  if (!(await ensureProjectAccess(req, res, existing.projectId))) return;
  await db.delete(tasksTable).where(eq(tasksTable.id, id));
  await recomputeProjectProgress(existing.projectId);
  const me = await resolveRequestUser(req);
  await emitWorkflowEvent({
    type: "task_updated",
    projectId: existing.projectId,
    actorId: me.id,
    entityType: "task",
    entityId: id,
    auditActivity: `Deleted task '${existing.title}'`,
    payload: { taskId: id, deleted: true },
  });
  res.sendStatus(204);
});

// Punch List Items
router.get("/punch-list-items", async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req);
  const isAdmin = me?.activeRole === "admin";
  const projectId = parseOptionalPositiveIntQuery(req, res, "projectId");
  if (projectId === null) return;

  const tenantId = Number(me?.tenantId) || 1;
  if (projectId) {
    const [proj] = await db.select().from(projectsTable).where(eq(projectsTable.id, projectId));
    if (proj && !isProjectVisibleToUser(proj, me)) {
      res.json([]);
      return;
    }
  }

  const baseQuery = db
    .select({ p: punchListItemsTable, pn: projectsTable.name, un: usersTable.name, proj: projectsTable })
    .from(punchListItemsTable)
    .leftJoin(projectsTable, eq(projectsTable.id, punchListItemsTable.projectId))
    .leftJoin(usersTable, eq(usersTable.id, punchListItemsTable.assignedToId));
  const rows = projectId
    ? await baseQuery
      .where(and(eq(punchListItemsTable.tenantId, tenantId), eq(punchListItemsTable.projectId, projectId)))
      .orderBy(desc(punchListItemsTable.createdAt))
    : await baseQuery.where(eq(punchListItemsTable.tenantId, tenantId)).orderBy(desc(punchListItemsTable.createdAt));

  const accessibleRows = rows.filter((r) => {
    if (!r.proj) return isAdmin;
    return isProjectVisibleToUser(r.proj, me);
  });

  res.json(accessibleRows.map((r) => ({ ...r.p, projectName: r.pn, assignedToName: r.un })));
});

router.post(
  "/punch-list-items",
  requireRole(["admin", "project_manager", "engineer", "qa_engineer", "supervisor", "viewer"]),
  async (req, res): Promise<void> => {
  const b = req.body ?? {};
  if (!b.projectId || !b.title) {
    res.status(400).json({ error: "projectId and title required" });
    return;
  }
  if (!(await ensureProjectAccess(req, res, b.projectId))) return;
  const me = await resolveRequestUser(req);
  const [item] = await insertReturning(db, punchListItemsTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId: Number(b.projectId),
      title: b.title,
      description: b.description ?? null,
      category: b.category ?? "general",
      priority: b.priority ?? "medium",
      status: "open",
      assignedToId: b.assignedToId ?? null,
      dueDate: b.dueDate ?? null,
      createdById: me.id,
    });
  const [row] = await db
    .select({ p: punchListItemsTable, pn: projectsTable.name, un: usersTable.name })
    .from(punchListItemsTable)
    .leftJoin(projectsTable, eq(projectsTable.id, punchListItemsTable.projectId))
    .leftJoin(usersTable, eq(usersTable.id, punchListItemsTable.assignedToId))
    .where(eq(punchListItemsTable.id, item!.id));
  const defectTerm = (me as any)?.terminology?.defectLabel || "Issue";
  const siteTerm = (me as any)?.terminology?.siteLabel || "Field";
  await emitWorkflowEvent({
    type: "punch_item_updated",
    projectId: item!.projectId,
    actorId: me.id,
    targetRoles: ["engineer", "qa_engineer", "project_manager"],
    targetUserIds: [item!.assignedToId],
    entityType: "punch_item",
    entityId: item!.id,
    title: `New ${siteTerm} ${defectTerm} Logged: ${item!.title}`,
    message: `${item!.title} (${item!.priority}) raised by ${me.name}.`,
    link: `/projects/${item!.projectId}?tab=punchlist`,
    auditActivity: `Logged ${defectTerm.toLowerCase()} '${item!.title}' on project #${item!.projectId}`,
    payload: { id: item!.id, status: "open" },
  });
  res.status(201).json({ ...row!.p, projectName: row!.pn, assignedToName: row!.un });
});

router.patch(
  "/punch-list-items/:id",
  requireRole(["admin", "project_manager", "engineer", "qa_engineer", "supervisor"]),
  async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid punch list item id" }); return; }
  const [existing] = await db.select().from(punchListItemsTable).where(eq(punchListItemsTable.id, id)).limit(1);
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

  const me = await resolveRequestUser(req);
  const b = req.body ?? {};
  if (b.projectId !== undefined && Number(b.projectId) !== Number(existing.projectId)) {
    if (!(await ensureProjectAccess(req, res, b.projectId))) return;
  }
  const update: Record<string, unknown> = {};
  for (const k of ["title", "description", "category", "priority", "status", "assignedToId", "dueDate"]) {
    if (b[k] !== undefined) update[k] = b[k];
  }
  if (b.status === "resolved" || b.status === "closed") {
    update.resolvedAt = new Date();
    update.resolvedById = me.id;
  }
  if (Object.keys(update).length > 0) {
    await db
      .update(punchListItemsTable)
      .set(update)
      .where(eq(punchListItemsTable.id, id));
    await emitWorkflowEvent({
      type: "punch_item_updated",
      projectId: existing.projectId,
      actorId: me.id,
      targetRoles: b.status === "resolved" ? ["qa_engineer", "project_manager"] : [],
      targetUserIds: [existing.createdById],
      entityType: "punch_item",
      entityId: existing.id,
      title: b.status === "resolved" || b.status === "closed" ? `Snag ${b.status}: ${existing.title}` : undefined,
      message: b.status === "resolved" || b.status === "closed" ? `${existing.title} marked ${b.status} by ${me.name}.` : undefined,
      link: `/projects/${existing.projectId}?tab=punchlist`,
      auditActivity: `Updated snag #${existing.id} -> ${b.status || existing.status}`,
      payload: { id: existing.id, status: b.status || existing.status },
    });
  }
  const [row] = await db
    .select({ p: punchListItemsTable, pn: projectsTable.name, un: usersTable.name })
    .from(punchListItemsTable)
    .leftJoin(projectsTable, eq(projectsTable.id, punchListItemsTable.projectId))
    .leftJoin(usersTable, eq(usersTable.id, punchListItemsTable.assignedToId))
    .where(eq(punchListItemsTable.id, id));
  res.json({ ...row!.p, projectName: row!.pn, assignedToName: row!.un });
});

router.delete(
  "/punch-list-items/:id",
  requireRole(["admin", "project_manager", "qa_engineer"]),
  async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid punch list item id" }); return; }
  const [existing] = await db.select().from(punchListItemsTable).where(eq(punchListItemsTable.id, id)).limit(1);
  if (!existing) { res.sendStatus(204); return; }
  if (!(await ensureProjectAccess(req, res, existing.projectId))) return;
  await db.delete(punchListItemsTable).where(eq(punchListItemsTable.id, id));
  await emitWorkflowEvent({
    type: "punch_item_updated",
    projectId: existing.projectId,
    actorId: (await resolveRequestUser(req)).id,
    entityType: "punch_item",
    entityId: id,
    auditActivity: `Deleted punch item #${id}`,
    payload: { id, deleted: true },
  });
  res.sendStatus(204);
});

router.get("/projects/:projectId/cost-heads", async (req, res): Promise<void> => {
  const pid = parseInt(req.params.projectId as string, 10);
  if (Number.isNaN(pid) || pid <= 0) {
    res.status(400).json({ error: "Invalid projectId" });
    return;
  }
  if (!(await ensureProjectAccess(req, res, pid, ["admin", "super_admin", "project_manager", "procurement_officer", "accountant"]))) {
    return;
  }
  const rows = await db
    .select({
      id: budgetItemsTable.id,
      costCode: budgetItemsTable.costCode,
      description: budgetItemsTable.description,
    })
    .from(budgetItemsTable)
    .where(eq(budgetItemsTable.projectId, pid));
  res.json(rows);
});

router.get("/projects/:projectId/budget", async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req);
  const role = me?.activeRole || "viewer";
  if (!CAN_VIEW_PROJECT_BUDGET.includes(role) && !role.includes("project_manager")) {
    res.json([]);
    return;
  }
  const pid = parseInt(req.params.projectId as string, 10);
  if (Number.isNaN(pid) || pid <= 0) { res.status(400).json({ error: "Invalid projectId" }); return; }
  if (!(await ensureProjectAccess(req, res, pid))) return;
  const rows = await db
    .select()
    .from(budgetItemsTable)
    .where(eq(budgetItemsTable.projectId, pid));
  res.json(rows.map(fBudget));
});

router.post("/projects/:projectId/budget", async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req);
  const role = me?.activeRole || "viewer";
  if (!CAN_VIEW_PROJECT_BUDGET.includes(role) && !role.includes("project_manager")) {
    res.status(403).json({ error: "Access denied. Only budget-authorized roles can create budget items." });
    return;
  }
  const pid = parseInt(req.params.projectId as string, 10);
  if (Number.isNaN(pid) || pid <= 0) { res.status(400).json({ error: "Invalid projectId" }); return; }
  if (!(await ensureProjectAccess(req, res, pid))) return;

  const b = req.body ?? {};
  const costCode = (b.costCode || b.code || b.category || `CST-${Date.now().toString().slice(-4)}`).trim();
  const description = (b.description || b.name || b.category || "Project Budget Item").trim();
  const [item] = await insertReturning(db, budgetItemsTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId: pid,
      costCode,
      description,
      budgeted: String(b.budgeted ?? b.allocatedAmount ?? b.amount ?? 0),
      actual: String(b.actual ?? 0),
      committed: String(b.committed ?? 0),
    });
  await emitWorkflowEvent({
    type: "budget_updated",
    projectId: pid,
    actorId: me.id,
    entityType: "budget_item",
    entityId: item!.id,
    auditActivity: `Added budget item ${item!.costCode} (${item!.description})`,
    payload: { id: item!.id },
  });
  res.status(201).json(fBudget(item!));
});

router.delete("/budget-items/:id", async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req);
  const role = me?.activeRole || "viewer";
  if (!CAN_VIEW_PROJECT_BUDGET.includes(role) && !role.includes("project_manager")) {
    res.status(403).json({ error: "Access denied. Only budget-authorized roles can delete budget items." });
    return;
  }
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid budget item id" }); return; }
  const [existing] = await db.select().from(budgetItemsTable).where(eq(budgetItemsTable.id, id)).limit(1);
  if (!existing) { res.sendStatus(204); return; }
  if (!(await ensureProjectAccess(req, res, existing.projectId))) return;
  await db.delete(budgetItemsTable).where(eq(budgetItemsTable.id, id));
  await emitWorkflowEvent({
    type: "budget_updated",
    projectId: existing.projectId,
    actorId: me.id,
    entityType: "budget_item",
    entityId: id,
    auditActivity: `Deleted budget item #${id}`,
    payload: { id, deleted: true },
  });
  res.sendStatus(204);
});

router.patch("/budget-items/:id", async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req);
  const role = me?.activeRole || "viewer";
  if (!CAN_VIEW_PROJECT_BUDGET.includes(role) && !role.includes("project_manager")) {
    res.status(403).json({ error: "Access denied. Only budget-authorized roles can update budget items." });
    return;
  }
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid budget item id" }); return; }
  const [existing] = await db.select().from(budgetItemsTable).where(eq(budgetItemsTable.id, id)).limit(1);
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

  const b = req.body ?? {};
  const update: Record<string, unknown> = {};
  if (b.costCode !== undefined) update.costCode = b.costCode;
  if (b.description !== undefined) update.description = b.description;
  if (b.budgeted !== undefined) update.budgeted = String(b.budgeted);
  if (b.actual !== undefined) update.actual = String(b.actual);
  if (b.committed !== undefined) update.committed = String(b.committed);
  if (Object.keys(update).length === 0) {
    res.json(fBudget(existing));
    return;
  }
  const [item] = await updateReturning(db, budgetItemsTable, eq(budgetItemsTable.id, id), update);
  await emitWorkflowEvent({
    type: "budget_updated",
    projectId: existing.projectId,
    actorId: me.id,
    entityType: "budget_item",
    entityId: id,
    auditActivity: `Updated budget item #${id}`,
    payload: { id },
  });
  res.json(fBudget(item!));
});

router.get("/stakeholders", async (req, res): Promise<void> => {
  const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
  const projectId = parseOptionalPositiveIntQuery(req, res, "projectId");
  if (projectId === null) return;
  if (projectId && !isOrgWide && !visibleProjectIds?.has(projectId)) {
    res.json([]);
    return;
  }
  const baseQuery = db
    .select({ s: stakeholdersTable, p: projectsTable.name })
    .from(stakeholdersTable)
    .leftJoin(projectsTable, eq(projectsTable.id, stakeholdersTable.projectId));
  const rows = projectId
    ? await baseQuery.where(and(eq(stakeholdersTable.tenantId, tenantId), eq(stakeholdersTable.projectId, projectId)))
    : await baseQuery.where(eq(stakeholdersTable.tenantId, tenantId));
  const filtered = isOrgWide
    ? rows
    : rows.filter((r) => visibleProjectIds?.has(Number(r.s.projectId)));
  res.json(filtered.map((r) => ({ ...r.s, projectName: r.p })));
});

router.delete(
  "/stakeholders/:id",
  requireRole(["admin", "project_manager", "sales_manager"]),
  async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid stakeholder id" }); return; }
  const [existing] = await db.select().from(stakeholdersTable).where(eq(stakeholdersTable.id, id)).limit(1);
  if (!existing) { res.sendStatus(204); return; }
  if (!(await ensureProjectAccess(req, res, existing.projectId))) return;
  await db.delete(stakeholdersTable).where(eq(stakeholdersTable.id, id));
  res.sendStatus(204);
});

router.post(
  "/stakeholders",
  requireRole(["admin", "project_manager", "sales_manager"]),
  async (req, res): Promise<void> => {
  const b = req.body ?? {};
  if (!b.projectId || !b.name) { res.status(400).json({ error: "projectId and name required" }); return; }
  if (!(await ensureProjectAccess(req, res, b.projectId))) return;
  const me = await resolveRequestUser(req);
  const [s] = await insertReturning(db, stakeholdersTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId: Number(b.projectId),
      name: b.name,
      email: b.email ?? null,
      phone: b.phone ?? null,
      organization: b.organization ?? null,
      role: b.role ?? null,
      accessLevel: b.accessLevel ?? "read",
    });
  res.status(201).json(s);
});

export default router;
