import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { QuickExpenseDialog } from "./QuickExpenseDialog";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  Clock,
  Plus,
  Receipt,
  Trash2,
  XCircle,
} from "lucide-react";

const MODE_LABELS: Record<string, string> = {
  advance_request: "Advance Request",
  reimbursement: "Reimbursement",
  petty_cash: "Petty Cash",
  upi_site: "Site UPI",
};

function ExpenseStatusBadge({ status }: { status?: string | null }) {
  const s = String(status || "submitted").toLowerCase();
  if (s === "settled") {
    return (
      <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800 gap-1">
        <CheckCircle2 className="w-3 h-3" /> Settled
      </Badge>
    );
  }
  if (s === "approved") {
    return (
      <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/30 dark:text-blue-300 dark:border-blue-800 gap-1">
        <CheckCircle2 className="w-3 h-3" /> Approved
      </Badge>
    );
  }
  if (s === "rejected") {
    return (
      <Badge variant="outline" className="text-[10px] bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800 gap-1">
        <XCircle className="w-3 h-3" /> Rejected
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800 gap-1">
      <Clock className="w-3 h-3" /> Pending Approval
    </Badge>
  );
}

export function MySiteExpenseRequestsCard({
  projectId,
  compact = false,
  maxItems,
  title,
}: {
  projectId?: number;
  compact?: boolean;
  maxItems?: number;
  title?: string;
}) {
  const { toast } = useToast();
  const { terminology } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const projectLabel = terminology.projectLabel || "Project";
  const resolvedTitle = title || `My ${siteLabel} Expense Requests`;
  const queryClient = useQueryClient();
  const [requestOpen, setRequestOpen] = useState(false);
  const [withdrawTarget, setWithdrawTarget] = useState<any | null>(null);

  const queryUrl = projectId
    ? `/api/expenses?mine=true&projectId=${projectId}`
    : "/api/expenses?mine=true";

  const {
    data: expenses = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<any[]>({
    queryKey: ["my_site_expenses", projectId ?? "all"],
    queryFn: async () => {
      const res = await fetch(queryUrl, { credentials: "include" });
      const data = await parseJsonResponseSafely(res);
      return Array.isArray(data) ? data : [];
    },
  });

  const withdrawMutation = useMutation({
    mutationFn: async (expenseId: number) => {
      const res = await fetch(`/api/expenses/${expenseId}`, {
        method: "DELETE",
        credentials: "include",
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: async () => {
      setWithdrawTarget(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["my_site_expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["/api/expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["approvals_summary"] }),
      ]);
      toast({ title: "Expense request withdrawn" });
    },
    onError: (err: any) => {
      toast({
        title: "Couldn't withdraw request",
        description: formatFriendlyErrorMessage(err, "Please try again."),
        variant: "destructive",
      });
    },
  });

  const visibleItems = typeof maxItems === "number" ? expenses.slice(0, maxItems) : expenses;
  const pendingCount = expenses.filter((e) => ["submitted", "draft", "pending"].includes(String(e.status))).length;
  const approvedOrSettledTotal = expenses
    .filter((e) => ["approved", "settled"].includes(String(e.status)))
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);

  return (
    <>
      <Card className="border shadow-sm">
        <CardHeader className={cn("pb-3 border-b", compact ? "p-3.5" : "p-4 sm:p-5 pb-3")}>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className={cn("flex items-center gap-2", compact ? "text-sm" : "text-base")}>
                <Banknote className="w-4 h-4 text-amber-600 shrink-0" />
                <span className="truncate">{resolvedTitle}</span>
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                {pendingCount} awaiting review · {formatMoney(approvedOrSettledTotal)} approved / settled
              </CardDescription>
            </div>
            <Button
              size="sm"
              onClick={() => setRequestOpen(true)}
              className="h-8 text-xs font-bold gap-1.5 bg-amber-600 hover:bg-amber-700 text-white shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Raise Request
            </Button>
          </div>
        </CardHeader>

        <CardContent className={cn("space-y-2.5", compact ? "p-3.5" : "p-4 sm:p-5")}>
          {isError ? (
            <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 flex items-center justify-between gap-2 text-xs text-destructive">
              <span className="flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {formatFriendlyErrorMessage(error, "Unable to load your expense requests.")}
              </span>
              <Button size="sm" variant="outline" onClick={() => refetch()}>
                Retry
              </Button>
            </div>
          ) : isLoading ? (
            <p className="text-xs text-muted-foreground py-4 text-center">Loading your expense requests...</p>
          ) : visibleItems.length === 0 ? (
            <div className="rounded-xl border border-dashed p-5 text-center space-y-2 text-xs text-muted-foreground">
              <Receipt className="w-6 h-6 mx-auto opacity-40" />
              <p>No {siteLabel.toLowerCase()} expense requests raised yet.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {visibleItems.map((exp) => {
                const canWithdraw = ["draft", "submitted"].includes(String(exp.status || ""));
                return (
                  <div
                    key={exp.id}
                    className="rounded-xl border bg-background p-3 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-foreground truncate">{exp.description}</span>
                        <ExpenseStatusBadge status={exp.status} />
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {exp.projectName || `${projectLabel} #${exp.projectId}`} ·{" "}
                        {MODE_LABELS[exp.paymentMode] || `${siteLabel} Expense`}
                        {exp.vendorOrShopName ? ` · ${exp.vendorOrShopName}` : ""}
                        {exp.expenseDate ? ` · ${exp.expenseDate}` : ""}
                      </p>
                      {exp.status === "rejected" && exp.rejectionReason && (
                        <p className="text-[11px] text-rose-600 font-medium">
                          Reason: {exp.rejectionReason}
                        </p>
                      )}
                      {exp.status === "settled" && exp.settlementReference && (
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                          Ref: {exp.settlementReference}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-sm text-foreground">
                        {formatMoney(exp.amount || 0)}
                      </span>
                      {canWithdraw && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          title="Withdraw request"
                          onClick={() => setWithdrawTarget(exp)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <QuickExpenseDialog
        open={requestOpen}
        onOpenChange={setRequestOpen}
        defaultProjectId={projectId}
      />

      <AlertDialog open={!!withdrawTarget} onOpenChange={(open) => { if (!open) setWithdrawTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Withdraw Expense Request?</AlertDialogTitle>
            <AlertDialogDescription>
              Cancel your pending request for {formatMoney(withdrawTarget?.amount || 0)} ({withdrawTarget?.description})? This removes it from the approval queue.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Request</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => withdrawTarget && withdrawMutation.mutate(withdrawTarget.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Withdraw
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
