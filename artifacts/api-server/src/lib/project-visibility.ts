export function parseLeadershipAssignments(raw: unknown): Record<string, number> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const n = Number(v);
      if (!isNaN(n) && n > 0) out[k] = n;
    }
    return out;
  }
  if (typeof raw === "string") {
    try {
      return parseLeadershipAssignments(JSON.parse(raw));
    } catch {
      return {};
    }
  }
  return {};
}

export interface ProjectVisibilitySubject {
  id?: number;
  tenantId?: number | null;
  projectManagerId?: number | null;
  siteEngineerId?: number | null;
  siteSupervisorId?: number | null;
  qaEngineerId?: number | null;
  storekeeperId?: number | null;
  subcontractorId?: number | null;
  accountantId?: number | null;
  procurementOfficerId?: number | null;
  salesManagerId?: number | null;
  clientPmcId?: number | null;
  leadershipAssignments?: unknown;
  createdById?: number | null;
}

export interface ProjectVisibilityUser {
  id: number;
  tenantId?: number | null;
  activeRole?: string;
  roles?: string[];
  email?: string | null;
}

export const ORG_WIDE_PROJECT_ROLES = ["super_admin", "admin", "sales_manager", "accountant"];

export function isUserDirectlyAssignedToProject(
  project: ProjectVisibilitySubject,
  uid: number,
  indirectProjectIds?: Set<number> | null,
): boolean {
  if (!Number.isInteger(uid) || uid <= 0) return false;
  const customMap = parseLeadershipAssignments(project.leadershipAssignments);
  if (Object.values(customMap).includes(uid)) return true;

  if (
    Number(project.projectManagerId) === uid ||
    Number(project.siteEngineerId) === uid ||
    Number(project.siteSupervisorId) === uid ||
    Number(project.qaEngineerId) === uid ||
    Number(project.storekeeperId) === uid ||
    Number(project.subcontractorId) === uid ||
    Number(project.accountantId) === uid ||
    Number(project.procurementOfficerId) === uid ||
    Number(project.salesManagerId) === uid ||
    Number(project.clientPmcId) === uid ||
    Number(project.createdById) === uid
  ) {
    return true;
  }

  if (project.id != null && indirectProjectIds?.has(Number(project.id))) {
    return true;
  }

  return false;
}

export function isProjectVisibleToUser(
  project: ProjectVisibilitySubject,
  user: ProjectVisibilityUser,
  forceAssignedOnly = false,
  indirectProjectIds?: Set<number> | null,
): boolean {
  if (
    project.tenantId != null &&
    user.tenantId != null &&
    Number(project.tenantId) !== Number(user.tenantId)
  ) {
    return false;
  }

  const uid = Number(user.id);
  const activeRole = user.activeRole || "viewer";

  if (!forceAssignedOnly && ORG_WIDE_PROJECT_ROLES.includes(activeRole)) {
    return true;
  }

  return isUserDirectlyAssignedToProject(project, uid, indirectProjectIds);
}
