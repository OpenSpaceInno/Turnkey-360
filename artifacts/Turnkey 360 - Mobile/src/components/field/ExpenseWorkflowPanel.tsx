import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useGetCurrentUser } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { formatMoney } from "@/lib/currency";
import { formatFriendlyErrorMessage, parseJsonResponseSafely } from "@/lib/authFetch";
import { cn } from "@/lib/utils";
import { PromptInputDialog } from "@/components/common/PromptInputDialog";

export function ExpenseWorkflowPanel({
  expenses = [],
  isLoading = false,
  maxItems,
  showFilters = true,
  compact = false,
  emptyMessage,
}: {
  expenses: any[];
  isLoading?: boolean;
  maxItems?: number;
  showFilters?: boolean;
  compact?: boolean;
  emptyMessage?: string;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: user } = useGetCurrentUser();
  const { terminology } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const projectLabel = terminology.projectLabel || "Project";

  const role = String(user?.activeRole || "viewer");
  const canApproveExpense = ["admin", "super_admin", "project_manager", "accountant"].includes(role);
  const canSettle = ["admin", "super_admin", "accountant"].includes(role);

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [promptState, setPromptState] = useState<{ exp: any; action: "reject" | "settle" } | null>(null);

  const filtered = useMemo(() => {
    const list = Array.isArray(expenses) ? expenses : [];
    const out = list.filter((exp) => {
      const st = String(exp.status || "submitted").toLowerCase();
      if (statusFilter === "pending") return ["submitted", "pending", "pending_approval"].includes(st);
      if (statusFilter === "approved") return st === "approved";
      if (statusFilter === "settled") return st === "settled" || st === "reimbursed";
      return true;
    });
    return typeof maxItems === "number" ? out.slice(0, maxItems) : out;
  }, [expenses, statusFilter, maxItems]);

  const executeAction = async (exp: any, action: "approve" | "reject" | "settle", body: Record<string, any> = {}) => {
    setBusyId(exp.id);
    try {
      const res = await fetch(`/api/expenses/${exp.id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      await parseJsonResponseSafely(res);
      toast({
        title:
          action === "approve"
            ? "Expense Approved"
            : action === "settle"
              ? "Expense Settled & Reconciled"
              : "Expense Rejected",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["/api/expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["my_site_expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["approvals_summary"] }),
        queryClient.invalidateQueries({ queryKey: ["/api/finance/overview"] }),
        queryClient.invalidateQueries({ queryKey: ["/api/dashboard/summary"] }),
      ]);
    } catch (err: any) {
      toast({
        title: "Action failed",
        description: formatFriendlyErrorMessage(err, "Unable to update expense claim."),
        variant: "destructive",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleAction = async (exp: any, action: "approve" | "reject" | "settle") => {
    if (action === "reject" || action === "settle") {
      setPromptState({ exp, action });
      return;
    }
    await executeAction(exp, "approve", {});
  };

  return (
    <div className="space-y-2.5">
      {showFilters && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {[
            { key: "all", label: "All" },
            { key: "pending", label: "Pending Review" },
            { key: "approved", label: "Ready to Settle" },
            { key: "settled", label: "Settled" },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={cn(
                "px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 transition-colors",
                statusFilter === f.key
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card text-muted-foreground border-border"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="p-8 text-center text-xs text-muted-foreground">
          Loading {siteLabel.toLowerCase()} expenses...
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center text-xs text-muted-foreground bg-card rounded-2xl border border-dashed">
          {emptyMessage || `No ${siteLabel.toLowerCase()} expense claims in this stage.`}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((exp: any) => {
            const status = String(exp.status || "submitted").toLowerCase();
            const isPending = ["submitted", "pending", "pending_approval"].includes(status);
            const isApproved = status === "approved";
            const isBusy = busyId === exp.id;
            return (
              <Card key={exp.id} className="rounded-xl border-border/80 bg-card shadow-2xs">
                <CardContent className={cn("space-y-2", compact ? "p-3.5" : "p-4")}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-xs sm:text-sm text-foreground truncate">
                          {exp.description || exp.category || `${siteLabel} Expense`}
                        </span>
                        <Badge variant="outline" className="text-[10px] uppercase font-bold">
                          {status.replace(/_/g, " ")}
                        </Badge>
                      </div>
                      <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 truncate">
                        {exp.projectName || `${projectLabel} #${exp.projectId}`} ·{" "}
                        {String(exp.category || "expense").replace(/_/g, " ")}
                        {exp.submittedByName || exp.submittedBy ? ` · ${exp.submittedByName || exp.submittedBy}` : ""}
                      </p>
                      {status === "rejected" && exp.rejectionReason && (
                        <p className="text-[11px] text-rose-600 mt-0.5">Reason: {exp.rejectionReason}</p>
                      )}
                      {status === "settled" && exp.settlementReference && (
                        <p className="text-[11px] text-emerald-700 mt-0.5">Ref: {exp.settlementReference}</p>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 flex-wrap">
                      <span className="font-mono text-xs sm:text-sm font-black text-blue-600">
                        {formatMoney(Number(exp.amount || 0))}
                      </span>

                      {canApproveExpense && isPending && (
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => handleAction(exp, "reject")}
                            className="h-7 sm:h-8 text-[11px] sm:text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                          >
                            Reject
                          </Button>
                          <Button
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleAction(exp, "approve")}
                            className="h-7 sm:h-8 text-[11px] sm:text-xs bg-blue-600 hover:bg-blue-700 text-white"
                          >
                            Approve
                          </Button>
                        </div>
                      )}

                      {canSettle && isApproved && (
                        <Button
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleAction(exp, "settle")}
                          className="h-7 sm:h-8 text-[11px] sm:text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          Mark Settled
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <PromptInputDialog
        open={Boolean(promptState)}
        onOpenChange={(open) => {
          if (!open) setPromptState(null);
        }}
        title={promptState?.action === "reject" ? "Reject Expense Claim" : "Mark Expense Settled"}
        label={promptState?.action === "reject" ? "Rejection reason" : "Settlement / Payment Reference"}
        defaultValue={
          promptState?.action === "reject"
            ? "Bill or voucher details incomplete."
            : `UTR-FLT-${Date.now()}`
        }
        confirmLabel={promptState?.action === "reject" ? "Reject Claim" : "Mark Settled"}
        confirmVariant={promptState?.action === "reject" ? "destructive" : "default"}
        busy={Boolean(promptState && busyId === promptState.exp?.id)}
        onConfirm={async (val) => {
          if (!promptState) return;
          const current = promptState;
          setPromptState(null);
          const payload =
            current.action === "reject"
              ? { rejectionReason: val || "Rejected by Finance/PM" }
              : { settlementReference: val || `UTR-FLT-${Date.now()}` };
          await executeAction(current.exp, current.action, payload);
        }}
      />
    </div>
  );
}
