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
}

export function isProjectVisibleToUser(
  project: ProjectVisibilitySubject,
  user: ProjectVisibilityUser,
  forceAssignedOnly = false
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
  const customMap = parseLeadershipAssignments(project.leadershipAssignments);

  // Admins and sales managers have org-wide visibility unless explicitly requesting assigned-only
  if (!forceAssignedOnly) {
    if (activeRole === "admin" || activeRole === "sales_manager") {
      return true;
    }
  }

  if (customMap[activeRole] === uid) {
    return true;
  }

  if (activeRole === "project_manager" || activeRole.includes("project_manager")) {
    return Number(project.projectManagerId) === uid || Number(project.createdById) === uid;
  }

  if (activeRole === "engineer") {
    return Number(project.siteEngineerId) === uid || Number(project.qaEngineerId) === uid;
  }

  if (activeRole === "supervisor") {
    return Number(project.siteSupervisorId) === uid;
  }

  if (activeRole === "qa_engineer") {
    return Number(project.qaEngineerId) === uid || Number(project.siteEngineerId) === uid;
  }

  if (activeRole === "storekeeper") {
    return Number(project.storekeeperId) === uid;
  }

  if (activeRole === "subcontractor") {
    return Number(project.subcontractorId) === uid || Number(project.clientPmcId) === uid;
  }

  if (activeRole === "accountant") {
    return Number(project.accountantId) === uid;
  }

  if (activeRole === "procurement_officer") {
    return Number(project.procurementOfficerId) === uid;
  }

  if (activeRole === "sales_manager") {
    return Number(project.salesManagerId) === uid;
  }

  if (activeRole === "viewer") {
    return Number(project.clientPmcId) === uid;
  }

  return (
    Object.values(customMap).includes(uid) ||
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
  );
}
