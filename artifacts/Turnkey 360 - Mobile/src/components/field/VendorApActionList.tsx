import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useGetCurrentUser } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { formatMoney } from "@/lib/currency";
import { formatFriendlyErrorMessage, parseJsonResponseSafely } from "@/lib/authFetch";

export function VendorApActionList({
  vendorInvoices = [],
  isLoading = false,
}: {
  vendorInvoices: any[];
  isLoading?: boolean;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: user } = useGetCurrentUser();
  const { terminology } = useTenantConfig();
  const projectLabel = terminology.projectLabel || "Project";

  const role = String(user?.activeRole || "viewer");
  const canSettleOrPay = ["admin", "super_admin", "accountant"].includes(role);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const runAction = async (key: string, url: string, body: any, successTitle: string) => {
    setBusyKey(key);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      await parseJsonResponseSafely(res);
      toast({ title: successTitle });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["/api/vendor-invoices"] }),
        queryClient.invalidateQueries({ queryKey: ["/api/finance/overview"] }),
        queryClient.invalidateQueries({ queryKey: ["/api/dashboard/summary"] }),
      ]);
    } catch (err: any) {
      toast({
        title: "Action failed",
        description: formatFriendlyErrorMessage(err, "Unable to process vendor invoice."),
        variant: "destructive",
      });
    } finally {
      setBusyKey(null);
    }
  };

  if (isLoading) {
    return <div className="p-8 text-center text-xs text-muted-foreground">Loading vendor bills...</div>;
  }

  if (!Array.isArray(vendorInvoices) || vendorInvoices.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-muted-foreground bg-card rounded-2xl border">
        No vendor bills yet.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {vendorInvoices.map((bill: any) => {
        const status = String(bill.status || "received").toLowerCase();
        const isBusy = busyKey?.startsWith(`vi-${bill.id}-`);
        return (
          <Card key={bill.id} className="rounded-xl border-border/80 bg-card shadow-2xs">
            <CardContent className="p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-foreground truncate">
                    {bill.invoiceNumber} · {bill.vendorName || "Vendor"}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {bill.projectName || `${projectLabel} #${bill.projectId}`}
                    {bill.poNumber ? ` · ${bill.poNumber}` : ""}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="font-mono text-xs font-black text-amber-700 block">
                    {formatMoney(bill.amount)}
                  </span>
                  <Badge variant="outline" className="text-[9px] capitalize mt-0.5">
                    {status.replace(/_/g, " ")}
                  </Badge>
                </div>
              </div>

              {canSettleOrPay && status !== "paid" && (
                <div className="flex items-center justify-end gap-2 pt-1 border-t border-border/50">
                  {(status === "received" || status === "discrepancy") && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      className="h-7 text-[11px]"
                      onClick={() =>
                        void runAction(`vi-${bill.id}-match`, `/api/vendor-invoices/${bill.id}/match`, {}, "3-Way Match Checked")
                      }
                    >
                      Run 3-Way Match
                    </Button>
                  )}
                  {status === "matched" && (
                    <Button
                      size="sm"
                      disabled={isBusy}
                      className="h-7 text-[11px] bg-blue-600 hover:bg-blue-700 text-white"
                      onClick={() =>
                        void runAction(`vi-${bill.id}-app`, `/api/vendor-invoices/${bill.id}/approve`, {}, "Approved for Payment")
                      }
                    >
                      Approve Payout
                    </Button>
                  )}
                  {(status === "approved_for_payment" || status === "scheduled" || status === "matched") && (
                    <Button
                      size="sm"
                      disabled={isBusy}
                      className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                      onClick={() => {
                        const ref = window.prompt("Enter payment / UTR reference:", `UTR-${Date.now()}`);
                        if (ref === null) return;
                        void runAction(
                          `vi-${bill.id}-pay`,
                          `/api/vendor-invoices/${bill.id}/process-payment`,
                          { paymentReference: ref.trim() || `UTR-${Date.now()}` },
                          "Vendor Payment Recorded"
                        );
                      }}
                    >
                      Mark Paid
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
