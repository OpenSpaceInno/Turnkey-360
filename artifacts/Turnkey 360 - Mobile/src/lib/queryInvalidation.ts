import type { QueryClient } from "@tanstack/react-query";
import {
  getListProjectsQueryKey,
  getGetProjectQueryKey,
  getListTasksQueryKey,
  getListPunchListItemsQueryKey,
  getListCommunicationsQueryKey,
  getListBudgetItemsQueryKey,
  getListRaBillsQueryKey,
} from "@workspace/api-client-react";

/**
 * Invalidate all project, approval, task, DPR, financial, and field-ops caches
 * so Mobile PM, Field Team, and Project Detail views stay immediately synchronized.
 */
export async function invalidateWorkflowQueries(
  qc: QueryClient,
  projectId?: number | null,
): Promise<void> {
  const pid = Number(projectId);
  const validProjectId = Number.isInteger(pid) && pid > 0 ? pid : undefined;

  const promises: Promise<unknown>[] = [
    qc.invalidateQueries({ queryKey: getListProjectsQueryKey() }),
    qc.invalidateQueries({
      predicate: (q) =>
        typeof q.queryKey[0] === "string" &&
        String(q.queryKey[0]).startsWith("/api/projects"),
    }),
    qc.invalidateQueries({ queryKey: getListTasksQueryKey() }),
    qc.invalidateQueries({ queryKey: ["tasks"] }),
    qc.invalidateQueries({ queryKey: ["/api/tasks"] }),
    qc.invalidateQueries({
      predicate: (q) =>
        typeof q.queryKey[0] === "string" &&
        String(q.queryKey[0]).startsWith("/api/tasks"),
    }),
    qc.invalidateQueries({ queryKey: ["approvals_summary"] }),
    qc.invalidateQueries({ queryKey: ["dpr_list"] }),
    qc.invalidateQueries({ queryKey: ["dpr_today"] }),
    qc.invalidateQueries({ queryKey: ["/api/dpr/today"] }),
    qc.invalidateQueries({ queryKey: ["/api/dpr/pending-approvals"] }),
    qc.invalidateQueries({ queryKey: ["communications"] }),
    qc.invalidateQueries({
      predicate: (q) =>
        typeof q.queryKey[0] === "string" &&
        String(q.queryKey[0]).startsWith("/api/communications"),
    }),
    qc.invalidateQueries({ queryKey: ["punch_list_items"] }),
    qc.invalidateQueries({ queryKey: ["/api/punch-list-items"] }),
    qc.invalidateQueries({ queryKey: ["/api/material-requests"] }),
    qc.invalidateQueries({ queryKey: ["/api/procurement/requests"] }),
    qc.invalidateQueries({ queryKey: ["/api/purchase-orders"] }),
    qc.invalidateQueries({ queryKey: ["/api/expenses"] }),
    qc.invalidateQueries({ queryKey: ["my_site_expenses"] }),
    qc.invalidateQueries({ queryKey: ["/api/ra-bills"] }),
    qc.invalidateQueries({ queryKey: ["measurement-books"] }),
    qc.invalidateQueries({ queryKey: ["variation-orders"] }),
    qc.invalidateQueries({ queryKey: ["supervisor_summary"] }),
    qc.invalidateQueries({ queryKey: ["supervisor-summary"] }),
    qc.invalidateQueries({ queryKey: ["quality_checklists"] }),
    qc.invalidateQueries({ queryKey: ["quality_hold_points"] }),
    qc.invalidateQueries({ queryKey: ["quality_ncrs"] }),
    qc.invalidateQueries({ queryKey: ["/api/finance/overview"] }),
    qc.invalidateQueries({ queryKey: ["/api/dashboard/summary"] }),
  ];

  if (validProjectId) {
    promises.push(
      qc.invalidateQueries({ queryKey: getGetProjectQueryKey(validProjectId) }),
      qc.invalidateQueries({ queryKey: getListTasksQueryKey({ projectId: validProjectId }) }),
      qc.invalidateQueries({ queryKey: getListPunchListItemsQueryKey({ projectId: validProjectId }) }),
      qc.invalidateQueries({ queryKey: getListCommunicationsQueryKey({ projectId: validProjectId }) }),
      qc.invalidateQueries({ queryKey: getListBudgetItemsQueryKey(validProjectId) }),
      qc.invalidateQueries({ queryKey: getListRaBillsQueryKey({ projectId: validProjectId }) }),
    );
  }

  await Promise.all(promises);
}
