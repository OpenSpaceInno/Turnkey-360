import { Router, type IRouter } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  db,
  projectsTable,
  leadsTable,
  tasksTable,
  vendorsTable,
  budgetItemsTable,
  expensesTable,
  invoicesTable,
  purchaseOrdersTable,
  materialRequestsTable,
  materialsTable,
  leadActivitiesTable,
  notificationsTable,
} from "@workspace/db";
import { num } from "../lib/transforms";
import { getCurrentUser } from "../lib/session";
import { isProjectVisibleToUser } from "./projects";
import { computeProjectFinancialSnapshots } from "../lib/project-financials";

const router: IRouter = Router();

const STAGES = [
  "lead_creation",
  "site_visit",
  "drawings",
  "boq",
  "negotiation",
  "finalization",
];

router.get("/dashboard/summary", async (req, res): Promise<void> => {
  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const tenantId = Number(me?.tenantId) || 1;
  const role = me?.activeRole || "viewer";
  const isAdmin = role === "admin" || role === "super_admin";
  const isOrgWide = isAdmin || role === "sales_manager";
  const canSeeFinancials = isAdmin || role === "accountant" || role.includes("project_manager");
  const canSeeSales = isAdmin || role === "sales_manager";

  // Determine project visibility for non-org-wide roles (e.g. project_manager, senior_project_manager, engineer, etc.)
  let visibleProjectIds: number[] | null = null;
  if (!isOrgWide && me) {
    const allProjects = await db.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId));
    const ids = allProjects
      .filter((p) => isProjectVisibleToUser(p, me))
      .map((p) => p.id);
    visibleProjectIds = ids;

    if (ids.length === 0) {
      res.json({
        totals: { projects: 0, leads: 0, tasks: 0, vendors: 0 },
        projectsByStatus: [],
        tasksByStatus: [],
        financials: {
          totalBudget: 0,
          totalExpenses: 0,
          totalInvoiced: 0,
          totalPaid: 0,
          overdueInvoices: 0,
          totalContractValue: 0,
          totalCommitted: 0,
          totalOverheads: 0,
          totalProjectedCost: 0,
          projectedMargin: 0,
          overrunProjectCount: 0,
          projectComparisons: [],
        },
        procurement: {
          activePos: 0,
          pendingRequests: 0,
          lowStockMaterials: 0,
        },
        leadFunnel: STAGES.map((s) => ({ stage: s, count: 0, value: 0 })),
        leadsByStatus: [],
      });
      return;
    }
  }

  const [projectsCount] = visibleProjectIds
    ? [{ c: visibleProjectIds.length }]
    : await db.select({ c: sql<number>`CAST(COUNT(*) AS SIGNED)` }).from(projectsTable).where(eq(projectsTable.tenantId, tenantId));

  const [leadsCount] = canSeeSales
    ? await db.select({ c: sql<number>`CAST(COUNT(*) AS SIGNED)` }).from(leadsTable).where(eq(leadsTable.tenantId, tenantId))
    : [{ c: 0 }];

  const [tasksCount] = visibleProjectIds
    ? await db
        .select({ c: sql<number>`CAST(COUNT(*) AS SIGNED)` })
        .from(tasksTable)
        .where(and(eq(tasksTable.tenantId, tenantId), inArray(tasksTable.projectId, visibleProjectIds)))
    : await db.select({ c: sql<number>`CAST(COUNT(*) AS SIGNED)` }).from(tasksTable).where(eq(tasksTable.tenantId, tenantId));

  const [vendorsCount] = isOrgWide
    ? await db.select({ c: sql<number>`CAST(COUNT(*) AS SIGNED)` }).from(vendorsTable).where(eq(vendorsTable.tenantId, tenantId))
    : [{ c: 0 }];

  const projectsByStatus = visibleProjectIds
    ? await db
        .select({
          status: projectsTable.status,
          count: sql<number>`CAST(COUNT(*) AS SIGNED)`,
        })
        .from(projectsTable)
        .where(and(eq(projectsTable.tenantId, tenantId), inArray(projectsTable.id, visibleProjectIds)))
        .groupBy(projectsTable.status)
    : await db
        .select({
          status: projectsTable.status,
          count: sql<number>`CAST(COUNT(*) AS SIGNED)`,
        })
        .from(projectsTable)
        .where(eq(projectsTable.tenantId, tenantId))
        .groupBy(projectsTable.status);

  const tasksByStatus = visibleProjectIds
    ? await db
        .select({
          status: tasksTable.status,
          count: sql<number>`CAST(COUNT(*) AS SIGNED)`,
        })
        .from(tasksTable)
        .where(and(eq(tasksTable.tenantId, tenantId), inArray(tasksTable.projectId, visibleProjectIds)))
        .groupBy(tasksTable.status)
    : await db
        .select({
          status: tasksTable.status,
          count: sql<number>`CAST(COUNT(*) AS SIGNED)`,
        })
        .from(tasksTable)
        .where(eq(tasksTable.tenantId, tenantId))
        .groupBy(tasksTable.status);

  const [budget] = visibleProjectIds
    ? await db
        .select({ total: sql<string>`CAST(COALESCE(SUM(budgeted), 0) AS CHAR)` })
        .from(budgetItemsTable)
        .where(and(eq(budgetItemsTable.tenantId, tenantId), inArray(budgetItemsTable.projectId, visibleProjectIds)))
    : await db
        .select({ total: sql<string>`CAST(COALESCE(SUM(budgeted), 0) AS CHAR)` })
        .from(budgetItemsTable)
        .where(eq(budgetItemsTable.tenantId, tenantId));

  const [expense] = visibleProjectIds
    ? await db
        .select({ total: sql<string>`CAST(COALESCE(SUM(CASE WHEN status != 'rejected' THEN amount ELSE 0 END), 0) AS CHAR)` })
        .from(expensesTable)
        .where(and(eq(expensesTable.tenantId, tenantId), inArray(expensesTable.projectId, visibleProjectIds)))
    : await db
        .select({ total: sql<string>`CAST(COALESCE(SUM(CASE WHEN status != 'rejected' THEN amount ELSE 0 END), 0) AS CHAR)` })
        .from(expensesTable)
        .where(eq(expensesTable.tenantId, tenantId));

  const [invoiced] = visibleProjectIds
    ? await db
        .select({ total: sql<string>`CAST(COALESCE(SUM(amount), 0) AS CHAR)` })
        .from(invoicesTable)
        .where(and(eq(invoicesTable.tenantId, tenantId), inArray(invoicesTable.projectId, visibleProjectIds)))
    : await db
        .select({ total: sql<string>`CAST(COALESCE(SUM(amount), 0) AS CHAR)` })
        .from(invoicesTable)
        .where(eq(invoicesTable.tenantId, tenantId));

  const [paid] = visibleProjectIds
    ? await db
        .select({
          total: sql<string>`CAST(COALESCE(SUM(CASE WHEN status IN ('paid', 'reconciled', 'closed') THEN COALESCE(net_received_amount, amount) ELSE 0 END), 0) AS CHAR)`,
        })
        .from(invoicesTable)
        .where(and(eq(invoicesTable.tenantId, tenantId), inArray(invoicesTable.projectId, visibleProjectIds)))
    : await db
        .select({
          total: sql<string>`CAST(COALESCE(SUM(CASE WHEN status IN ('paid', 'reconciled', 'closed') THEN COALESCE(net_received_amount, amount) ELSE 0 END), 0) AS CHAR)`,
        })
        .from(invoicesTable)
        .where(eq(invoicesTable.tenantId, tenantId));

  const [overdue] = visibleProjectIds
    ? await db
        .select({
          c: sql<number>`CAST(COALESCE(SUM(CASE WHEN status = 'overdue' THEN 1 ELSE 0 END), 0) AS SIGNED)`,
        })
        .from(invoicesTable)
        .where(and(eq(invoicesTable.tenantId, tenantId), inArray(invoicesTable.projectId, visibleProjectIds)))
    : await db
        .select({
          c: sql<number>`CAST(COALESCE(SUM(CASE WHEN status = 'overdue' THEN 1 ELSE 0 END), 0) AS SIGNED)`,
        })
        .from(invoicesTable)
        .where(eq(invoicesTable.tenantId, tenantId));

  const [activePos] = visibleProjectIds
    ? await db
        .select({
          c: sql<number>`CAST(COALESCE(SUM(CASE WHEN status IN ('issued', 'acknowledged', 'in_transit') THEN 1 ELSE 0 END), 0) AS SIGNED)`,
        })
        .from(purchaseOrdersTable)
        .where(and(eq(purchaseOrdersTable.tenantId, tenantId), inArray(purchaseOrdersTable.projectId, visibleProjectIds)))
    : await db
        .select({
          c: sql<number>`CAST(COALESCE(SUM(CASE WHEN status IN ('issued', 'acknowledged', 'in_transit') THEN 1 ELSE 0 END), 0) AS SIGNED)`,
        })
        .from(purchaseOrdersTable)
        .where(eq(purchaseOrdersTable.tenantId, tenantId));

  const [pendingReqs] = visibleProjectIds
    ? await db
        .select({
          c: sql<number>`CAST(COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS SIGNED)`,
        })
        .from(materialRequestsTable)
        .where(and(eq(materialRequestsTable.tenantId, tenantId), inArray(materialRequestsTable.projectId, visibleProjectIds)))
    : await db
        .select({
          c: sql<number>`CAST(COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS SIGNED)`,
        })
        .from(materialRequestsTable)
        .where(eq(materialRequestsTable.tenantId, tenantId));

  const [lowStock] = visibleProjectIds
    ? await db
        .select({
          c: sql<number>`CAST(COALESCE(SUM(CASE WHEN quantity_on_hand < minimum_stock THEN 1 ELSE 0 END), 0) AS SIGNED)`,
        })
        .from(materialsTable)
        .where(and(eq(materialsTable.tenantId, tenantId), inArray(materialsTable.projectId, visibleProjectIds)))
    : await db
        .select({
          c: sql<number>`CAST(COALESCE(SUM(CASE WHEN quantity_on_hand < minimum_stock THEN 1 ELSE 0 END), 0) AS SIGNED)`,
        })
        .from(materialsTable)
        .where(eq(materialsTable.tenantId, tenantId));

  const leadFunnelRaw = canSeeSales
    ? await db
        .select({
          stage: leadsTable.stage,
          count: sql<number>`CAST(COUNT(*) AS SIGNED)`,
          value: sql<string>`CAST(COALESCE(SUM(budget_estimate), 0) AS CHAR)`,
        })
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))
        .groupBy(leadsTable.stage)
    : [];
  const stageMap = new Map<string, { count: number; value: number }>(
    leadFunnelRaw.map((r) => [
      r.stage,
      { count: r.count, value: num(r.value) ?? 0 },
    ]),
  );
  const leadFunnel = STAGES.map((s) => ({
    stage: s,
    count: stageMap.get(s)?.count ?? 0,
    value: stageMap.get(s)?.value ?? 0,
  }));

  const leadsByStatusRaw = canSeeSales
    ? await db
        .select({
          status: leadsTable.status,
          count: sql<number>`CAST(COUNT(*) AS SIGNED)`,
          value: sql<string>`CAST(COALESCE(SUM(budget_estimate), 0) AS CHAR)`,
        })
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))
        .groupBy(leadsTable.status)
    : [];
  const leadsByStatus = leadsByStatusRaw.map((r) => ({
    status: r.status,
    count: r.count,
    value: num(r.value) ?? 0,
  }));

  const visibleProjectsForFin = canSeeFinancials
    ? visibleProjectIds
      ? await db.select().from(projectsTable).where(and(eq(projectsTable.tenantId, tenantId), inArray(projectsTable.id, visibleProjectIds)))
      : await db.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId))
    : [];
  const finMap = canSeeFinancials ? await computeProjectFinancialSnapshots(visibleProjectsForFin) : new Map();
  const projectComparisons = visibleProjectsForFin
    .map((p) => {
      const snap = finMap.get(Number(p.id));
      if (!snap) return null;
      return {
        projectId: p.id,
        projectName: p.name,
        status: p.status,
        progress: Number(p.progress || 0),
        ...snap,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const aggTotalContractValue = projectComparisons.reduce((s, x) => s + x.revisedContractValue, 0);
  const aggTotalBudget = projectComparisons.reduce((s, x) => s + x.approvedBudget, 0);
  const aggTotalActualSpend = projectComparisons.reduce((s, x) => s + x.totalActualSpend, 0);
  const aggTotalCommitted = projectComparisons.reduce((s, x) => s + x.committedSpend, 0);
  const aggTotalOverheads = projectComparisons.reduce((s, x) => s + x.totalOverheads, 0);
  const aggTotalProjectedCost = projectComparisons.reduce((s, x) => s + x.totalProjectedCost, 0);
  const aggProjectedMargin = projectComparisons.reduce((s, x) => s + x.projectedMargin, 0);
  const aggTotalInvoiced = projectComparisons.reduce((s, x) => s + x.clientBilled, 0);
  const aggTotalCollected = projectComparisons.reduce((s, x) => s + x.clientCollected, 0);
  const overrunProjectCount = projectComparisons.filter((x) => x.healthStatus === "overrun").length;

  res.json({
    totals: {
      projects: projectsCount?.c ?? 0,
      leads: leadsCount?.c ?? 0,
      tasks: tasksCount?.c ?? 0,
      vendors: vendorsCount?.c ?? 0,
    },
    projectsByStatus,
    tasksByStatus,
    financials: canSeeFinancials
      ? {
          totalBudget: aggTotalBudget || (num(budget?.total) ?? 0),
          totalExpenses: aggTotalActualSpend,
          totalInvoiced: aggTotalInvoiced || (num(invoiced?.total) ?? 0),
          totalPaid: aggTotalCollected || (num(paid?.total) ?? 0),
          overdueInvoices: overdue?.c ?? 0,
          totalContractValue: aggTotalContractValue,
          totalCommitted: aggTotalCommitted,
          totalOverheads: aggTotalOverheads,
          totalProjectedCost: aggTotalProjectedCost,
          projectedMargin: aggProjectedMargin,
          overrunProjectCount,
          projectComparisons,
        }
      : {
          totalBudget: 0,
          totalExpenses: 0,
          totalInvoiced: 0,
          totalPaid: 0,
          overdueInvoices: 0,
          totalContractValue: 0,
          totalCommitted: 0,
          totalOverheads: 0,
          totalProjectedCost: 0,
          projectedMargin: 0,
          overrunProjectCount: 0,
          projectComparisons: [],
        },
    procurement: {
      activePos: activePos?.c ?? 0,
      pendingRequests: pendingReqs?.c ?? 0,
      lowStockMaterials: lowStock?.c ?? 0,
    },
    leadFunnel: canSeeSales
      ? leadFunnel
      : leadFunnel.map((lf) => ({ ...lf, value: 0 })),
    leadsByStatus: canSeeSales
      ? leadsByStatus
      : leadsByStatus.map((ls) => ({ ...ls, value: 0 })),
  });
});

router.get("/dashboard/activity", async (req, res): Promise<void> => {
  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const tenantId = Number(me?.tenantId) || 1;
  const role = me?.activeRole || "viewer";
  const isAdmin = role === "admin";
  const canSeeSales = isAdmin || role === "sales_manager";

  const acts = canSeeSales
    ? await db
        .select()
        .from(leadActivitiesTable)
        .where(eq(leadActivitiesTable.tenantId, tenantId))
        .orderBy(sql`created_at desc`)
        .limit(10)
    : [];
  const notifs = isAdmin
    ? await db
        .select()
        .from(notificationsTable)
        .where(eq(notificationsTable.tenantId, tenantId))
        .orderBy(sql`created_at desc`)
        .limit(10)
    : me
      ? await db
          .select()
          .from(notificationsTable)
          .where(and(eq(notificationsTable.tenantId, tenantId), eq(notificationsTable.userId, me.id)))
          .orderBy(sql`created_at desc`)
          .limit(10)
      : [];
  const items = [
    ...acts.map((a) => ({
      id: a.id,
      type: `lead_${a.activityType}`,
      title: a.title,
      description: a.description ?? "",
      createdAt: a.createdAt.toISOString(),
    })),
    ...notifs.map((n) => ({
      id: n.id + 100000,
      type: n.notificationType,
      title: n.title,
      description: n.message ?? "",
      createdAt: n.createdAt.toISOString(),
    })),
  ]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 15);
  res.json(items);
});

export default router;
