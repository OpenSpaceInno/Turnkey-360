import { eq, sql } from "drizzle-orm";
import {
  db,
  auditLogsTable,
  notificationsTable,
  projectsTable,
  tasksTable,
  cpmScheduleTasksTable,
  budgetItemsTable,
} from "@workspace/db";
import { broadcastEvent } from "../routes/events";
import { parseLeadershipAssignments } from "./project-visibility";

export interface WorkflowEventOptions {
  /** SSE event name (e.g. "ra_bill_updated", "dpr_updated", "mr_updated") */
  type: string;
  tenantId?: number | null;
  projectId?: number | null;
  actorId?: number | null;
  /** Explicit user IDs to notify in notificationsTable */
  targetUserIds?: Array<number | null | undefined>;
  /** Project leadership role keys to auto-resolve & notify (e.g. ["project_manager", "accountant"]) */
  targetRoles?: string[];
  title?: string;
  message?: string;
  link?: string;
  entityType?: string;
  entityId?: number | null;
  /** Optional audit log activity line */
  auditActivity?: string;
  /** Extra payload forwarded in SSE event */
  payload?: Record<string, unknown>;
  /** Also emit performance_updated SSE for live KPI scorecards (default true) */
  emitPerformanceUpdate?: boolean;
}

const ROLE_TO_PROJECT_COLUMN: Record<string, string> = {
  project_manager: "projectManagerId",
  engineer: "siteEngineerId",
  supervisor: "siteSupervisorId",
  qa_engineer: "qaEngineerId",
  storekeeper: "storekeeperId",
  subcontractor: "subcontractorId",
  accountant: "accountantId",
  procurement_officer: "procurementOfficerId",
  sales_manager: "salesManagerId",
  viewer: "clientPmcId",
};

/**
 * Resolve user IDs assigned to given role keys on a project.
 */
export async function resolveProjectRoleUserIds(
  projectId: number,
  roles: string[],
): Promise<number[]> {
  if (!projectId || roles.length === 0) return [];
  const [project] = await db
    .select()
    .from(projectsTable)
    .where(eq(projectsTable.id, projectId))
    .limit(1);
  if (!project) return [];

  const customMap = parseLeadershipAssignments(project.leadershipAssignments);
  const ids = new Set<number>();

  for (const role of roles) {
    const col = ROLE_TO_PROJECT_COLUMN[role];
    if (col && (project as any)[col]) {
      ids.add(Number((project as any)[col]));
    }
    if (customMap[role]) {
      ids.add(Number(customMap[role]));
    }
  }
  return Array.from(ids).filter((n) => Number.isInteger(n) && n > 0);
}

/**
 * Emit audit log, targeted DB notifications, and scoped SSE real-time events in one unified call.
 */
export async function emitWorkflowEvent(opts: WorkflowEventOptions): Promise<void> {
  const {
    type,
    tenantId: explicitTenantId,
    projectId,
    actorId,
    targetUserIds = [],
    targetRoles = [],
    title,
    message,
    link,
    entityType,
    entityId,
    auditActivity,
    payload = {},
    emitPerformanceUpdate = true,
  } = opts;

  try {
    let resolvedTenantId = Number(explicitTenantId) || 0;
    if (!resolvedTenantId && projectId) {
      const [projRow] = await db
        .select({ tenantId: projectsTable.tenantId })
        .from(projectsTable)
        .where(eq(projectsTable.id, Number(projectId)))
        .limit(1);
      resolvedTenantId = Number(projRow?.tenantId) || 1;
    }
    if (!resolvedTenantId) resolvedTenantId = 1;

    if (auditActivity && actorId) {
      await db.insert(auditLogsTable).values({
        tenantId: resolvedTenantId,
        userId: actorId,
        activity: String(auditActivity).slice(0, 255),
        resourceType: String(entityType || type).slice(0, 64),
        resourceId: entityId ?? null,
        status: "success",
      });
    }

    const recipients = new Set<number>();
    for (const id of targetUserIds) {
      const n = Number(id);
      if (Number.isInteger(n) && n > 0 && n !== actorId) {
        recipients.add(n);
      }
    }
    if (projectId && targetRoles.length > 0) {
      const roleUsers = await resolveProjectRoleUserIds(projectId, targetRoles);
      for (const uid of roleUsers) {
        if (uid !== actorId) recipients.add(uid);
      }
    }

    if (title && message && recipients.size > 0) {
      const targetLink = link || (projectId ? `/projects/${projectId}` : "/notifications");
      const safeTitle = String(title).slice(0, 255);
      const rows = Array.from(recipients).map((uid) => ({
        tenantId: resolvedTenantId,
        userId: uid,
        notificationType: String(entityType || type).slice(0, 64),
        title: safeTitle,
        message,
        link: targetLink,
        isRead: false,
      }));
      try {
        await db.insert(notificationsTable).values(rows);
        for (const uid of recipients) {
          broadcastEvent(
            "notification_created",
            { tenantId: resolvedTenantId, userId: uid, title, message, link: targetLink, projectId: projectId ?? null },
            { userId: uid, tenantId: resolvedTenantId },
          );
        }
      } catch (notifErr) {
        console.error(`[workflow-events] Notification insert failed for ${type}:`, notifErr);
      }
    }

    const filter = {
      ...(projectId ? { projectId: Number(projectId) } : {}),
      tenantId: resolvedTenantId,
    };
    broadcastEvent(
      type,
      {
        ...payload,
        tenantId: resolvedTenantId,
        projectId: projectId ?? null,
        actorId: actorId ?? null,
        entityType: entityType ?? null,
        entityId: entityId ?? null,
        title: title ?? null,
        message: message ?? null,
        link: link ?? null,
      },
      filter,
    );

    if (emitPerformanceUpdate && projectId) {
      broadcastEvent("performance_updated", { tenantId: resolvedTenantId, projectId: Number(projectId), trigger: type }, filter);
    }
  } catch (err) {
    console.error(`[workflow-events] Failed to emit ${type}:`, err);
  }
}

/**
 * Recompute overall project progress from tasks & CPM schedule and persist on projects.progress.
 */
export async function recomputeProjectProgress(projectId: number): Promise<number | null> {
  if (!Number.isInteger(projectId) || projectId <= 0) return null;
  try {
    const [tasks, cpmTasks] = await Promise.all([
      db.select({ progress: tasksTable.progress, status: tasksTable.status })
        .from(tasksTable)
        .where(eq(tasksTable.projectId, projectId)),
      db.select({ progressPercent: cpmScheduleTasksTable.progressPercent, status: cpmScheduleTasksTable.status })
        .from(cpmScheduleTasksTable)
        .where(eq(cpmScheduleTasksTable.projectId, projectId)),
    ]);

    let progress: number | null = null;
    if (tasks.length > 0 || cpmTasks.length > 0) {
      const taskSum = tasks.reduce(
        (acc, t) => acc + (t.status === "completed" ? 100 : Math.min(100, Math.max(0, Number(t.progress || 0)))),
        0,
      );
      const cpmSum = cpmTasks.reduce(
        (acc, t) =>
          acc + (t.status === "completed" ? 100 : Math.min(100, Math.max(0, Number(t.progressPercent || 0)))),
        0,
      );
      progress = Math.round((taskSum + cpmSum) / (tasks.length + cpmTasks.length));
    }

    if (progress !== null) {
      await db
        .update(projectsTable)
        .set({ progress, updatedAt: new Date() })
        .where(eq(projectsTable.id, projectId));
    }
    return progress;
  } catch (err) {
    console.error(`[recomputeProjectProgress] project ${projectId}:`, err);
    return null;
  }
}

/**
 * Increment budget_items.actual safely: finds exact costCode match or creates/updates fallback category row.
 */
export async function syncBudgetActuals(
  projectId: number,
  costCode: string,
  deltaAmount: number,
  fallbackDescription: string,
  budgetItemId?: number | null,
): Promise<void> {
  if (!projectId || !Number.isFinite(deltaAmount) || deltaAmount === 0) return;
  const items = await db
    .select()
    .from(budgetItemsTable)
    .where(eq(budgetItemsTable.projectId, projectId));

  const target =
    (budgetItemId ? items.find((b) => Number(b.id) === Number(budgetItemId)) : undefined) ||
    items.find((b) => b.costCode.toUpperCase() === costCode.toUpperCase()) ||
    items.find((b) =>
      costCode === "MAT"
        ? /material|procure|civil|finish|mep/i.test(`${b.costCode} ${b.description}`)
        : /site|exp|misc|labour|labor/i.test(`${b.costCode} ${b.description}`),
    );

  if (target) {
    await db
      .update(budgetItemsTable)
      .set({ actual: sql`GREATEST(0, COALESCE(actual, 0) + ${deltaAmount})` })
      .where(eq(budgetItemsTable.id, target.id));
  } else {
    await db.insert(budgetItemsTable).values({
      projectId,
      costCode: String(costCode).slice(0, 32),
      description: String(fallbackDescription).slice(0, 255),
      budgeted: "0.00",
      actual: Math.max(0, deltaAmount).toFixed(2),
      committed: "0.00",
    });
  }
}
