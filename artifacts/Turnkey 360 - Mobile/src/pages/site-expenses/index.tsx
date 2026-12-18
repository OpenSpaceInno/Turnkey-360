import { useState } from "react";
import { useListProjects, useGetCurrentUser, useListExpenses, getListExpensesQueryKey } from "@workspace/api-client-react";
import { MySiteExpenseRequestsCard } from "@/components/field/MySiteExpenseRequestsCard";
import { ExpenseWorkflowPanel } from "@/components/field/ExpenseWorkflowPanel";
import { QuickExpenseDialog } from "@/components/field/QuickExpenseDialog";
import { Button } from "@/components/ui/button";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { Banknote, MapPin, Plus } from "lucide-react";

export default function SiteExpensesPage() {
  const { data: user } = useGetCurrentUser();
  const { data: projects = [] } = useListProjects();
  const { terminology } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const role = (user?.activeRole as string) || "viewer";
  const canReviewTeamExpenses = ["admin", "super_admin", "project_manager", "accountant"].includes(role);
  const { data: allExpensesRaw, isLoading: loadingAllExpenses } = useListExpenses(undefined, {
    query: { enabled: canReviewTeamExpenses, queryKey: getListExpensesQueryKey() },
  });
  const [selectedProjectId, setSelectedProjectId] = useState<number | undefined>(undefined);
  const [requestOpen, setRequestOpen] = useState(false);

  const filteredTeamExpenses = (Array.isArray(allExpensesRaw) ? allExpensesRaw : []).filter((e: any) =>
    selectedProjectId ? Number(e.projectId) === selectedProjectId : true,
  );

  return (
    <div className="space-y-5 max-w-4xl mx-auto pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Banknote className="w-6 h-6 text-amber-600" />
            {siteLabel} Expense Requests
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Raise petty-cash advances, urgent spot purchases, or reimbursement requests and track PM &amp; Accounts approval status.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => setRequestOpen(true)}
          className="bg-amber-600 hover:bg-amber-700 text-white font-bold gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" /> New Expense Request
        </Button>
      </div>

      {projects.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-amber-600" /> Filter by project:
          </span>
          <select
            value={selectedProjectId ?? ""}
            onChange={(e) => setSelectedProjectId(e.target.value ? Number(e.target.value) : undefined)}
            className="h-9 rounded-lg border border-input bg-background px-3 text-xs font-medium"
          >
            <option value="">All My Assigned Sites</option>
            {projects.map((p: any) => {
              const isAssigned =
                p.isAssigned ||
                (user &&
                  [p.projectManagerId, p.siteEngineerId, p.siteSupervisorId, p.qaEngineerId].some(
                    (id) => Number(id) === Number(user.id),
                  ));
              return (
                <option key={p.id} value={p.id}>
                  {p.name} {isAssigned ? "★" : ""}
                </option>
              );
            })}
          </select>
        </div>
      )}

      {canReviewTeamExpenses && (
        <div className="space-y-2">
          <h2 className="text-sm font-bold text-foreground">
            {selectedProjectId ? "Project Team Expense Approvals" : "Team Expense Claims Awaiting Review & Settlement"}
          </h2>
          <ExpenseWorkflowPanel
            expenses={filteredTeamExpenses}
            isLoading={loadingAllExpenses}
          />
        </div>
      )}

      <MySiteExpenseRequestsCard
        projectId={selectedProjectId}
        title={selectedProjectId ? "My Project Expense Requests" : "My Submitted Expense Requests"}
      />

      <QuickExpenseDialog
        open={requestOpen}
        onOpenChange={setRequestOpen}
        defaultProjectId={selectedProjectId ?? projects[0]?.id}
      />
    </div>
  );
}
