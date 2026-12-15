import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useGetDashboardSummary,
  useListRaBills,
  useListExpenses,
} from "@workspace/api-client-react";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/currency";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { PwaKpiGrid, PwaKpiItem } from "../PwaKpiGrid";
import { MobileApprovalCard } from "@/components/mobile/MobileApprovalCard";
import { useToast } from "@/hooks/use-toast";
import {
  Calculator,
  Banknote,
  Receipt,
  CheckCircle2,
  ShieldCheck,
  ArrowUpRight,
} from "lucide-react";

const INR = (v: number) => formatMoney(v);

interface AccountantPwaViewProps {
  user: any;
  activeProject: any;
  onOpenProjectSheet: () => void;
}

export function AccountantPwaView(_props: AccountantPwaViewProps) {
  const { toast } = useToast();
  const { taxConfig } = useTenantConfig();
  const queryClient = useQueryClient();
  const { data: summary } = useGetDashboardSummary();
  const { data: raBillsRaw, refetch: refetchRa } = useListRaBills();
  const { data: expensesRaw, refetch: refetchExpenses } = useListExpenses();

  const { data: vendorInvoicesRaw, refetch: refetchVendorInvoices } = useQuery<any[]>({
    queryKey: ["vendor_invoices"],
    queryFn: async () => {
      const res = await fetch("/api/vendor-invoices", { credentials: "include" });
      return res.ok ? res.json() : [];
    },
  });
  const raBills = Array.isArray(raBillsRaw) ? raBillsRaw : [];
  const expenses = Array.isArray(expensesRaw) ? expensesRaw : [];
  const vendorInvoices = Array.isArray(vendorInvoicesRaw) ? vendorInvoicesRaw : [];

  const handleVendorAction = async (id: number, endpoint: "match" | "approve" | "process-payment") => {
    try {
      const res = await fetch(`/api/vendor-invoices/${id}/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(endpoint === "process-payment" ? { paymentReference: `NEFT-${Date.now().toString().slice(-6)}` } : {}),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Vendor invoice action failed");
      toast({ title: "AP Ledger Updated", description: `Action (${endpoint}) completed.` });
      refetchVendorInvoices();
      queryClient.invalidateQueries();
    } catch (err: any) {
      toast({ title: "Action Failed", description: err?.message, variant: "destructive" });
    }
  };

  const handleSettleExpense = async (id: number) => {
    try {
      const res = await fetch(`/api/expenses/${id}/settle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error("Failed to settle expense");
      toast({ title: "Expense Settled", description: `EXP-${String(id).padStart(4, "0")} marked settled.` });
      refetchExpenses();
      queryClient.invalidateQueries();
    } catch (err: any) {
      toast({ title: "Settlement Failed", description: err?.message, variant: "destructive" });
    }
  };

  const totalInvoiced = Number(summary?.financials?.totalInvoiced || 0);
  const totalPaid = Number(summary?.financials?.totalPaid || 0);
  const arOutstanding = Math.max(0, totalInvoiced - totalPaid);

  const pendingVendorBills = (vendorInvoices || []).filter(
    (v: any) => !["paid", "settled"].includes(String(v.status || ""))
  );
  const actionableExpenses = (expenses || []).filter(
    (e: any) => e.status === "submitted" || e.status === "approved" || e.status === "approved_for_payment"
  );
  const billableRa = (raBills || []).filter((b: any) => b.status === "approved");

  const kpis: PwaKpiItem[] = [
    {
      id: "ar",
      title: "AR Due",
      value: INR(arOutstanding),
      sub: `${INR(totalPaid)} collected`,
      variant: arOutstanding > 0 ? "warning" : "success",
      icon: Banknote,
    },
    {
      id: "ap",
      title: "AP Bills",
      value: pendingVendorBills.length,
      sub: "Vendor match/pay",
      variant: pendingVendorBills.length > 0 ? "info" : "success",
      icon: Receipt,
    },
    {
      id: "exp",
      title: "Expenses",
      value: actionableExpenses.length,
      sub: "Claims to settle",
      variant: actionableExpenses.length > 0 ? "warning" : "success",
      icon: Calculator,
    },
  ];

  return (
    <div className="space-y-4 pb-4">
      <Card className="rounded-2xl border-amber-500/20 bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950 text-white shadow-sm">
        <CardContent className="p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] text-amber-300 font-semibold uppercase tracking-wider">
                Finance &amp; Billing
              </p>
              <h2 className="text-base font-black">Client &amp; Vendor Bills</h2>
            </div>
            <Link href="/finance">
              <Button size="sm" className="h-8 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold gap-1">
                Full Ledger <ArrowUpRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 text-xs">
            <Link href="/finance/ar">
              <Button variant="secondary" size="sm" className="w-full h-9 rounded-xl text-xs font-semibold">
                Client Bills (AR)
              </Button>
            </Link>
            <Link href="/finance/ap">
              <Button variant="secondary" size="sm" className="w-full h-9 rounded-xl text-xs font-semibold">
                Vendor Bills (AP)
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>

      <PwaKpiGrid items={kpis} columns={3} />

      {/* Pending Vendor Bills (Top 3) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />
            Pending Vendor Bills ({pendingVendorBills.length})
          </h3>
          <Link href="/finance/ap" className="text-xs font-semibold text-primary flex items-center gap-0.5">
            View All <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        {pendingVendorBills.length === 0 ? (
          <Card className="rounded-xl border-dashed">
            <CardContent className="p-4 text-center text-xs text-muted-foreground">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto mb-1" />
              All vendor bills settled.
            </CardContent>
          </Card>
        ) : (
          pendingVendorBills.slice(0, 3).map((vi: any) => (
            <Card key={vi.id} className="rounded-xl border-border/80">
              <CardContent className="p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-bold">{vi.invoiceNumber || `VINV-${vi.id}`}</p>
                    <p className="text-[11px] text-muted-foreground">{vi.vendorName || `Vendor #${vi.vendorId}`}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-xs font-bold">{INR(Number(vi.amount || 0))}</p>
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {vi.status}
                    </Badge>
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  {vi.status === "received" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1 h-9 rounded-xl text-xs font-semibold"
                      onClick={() => handleVendorAction(vi.id, "match")}
                    >
                      Run 3-Way Match
                    </Button>
                  )}
                  {vi.status === "matched" && (
                    <Button
                      size="sm"
                      className="flex-1 h-9 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white"
                      onClick={() => handleVendorAction(vi.id, "approve")}
                    >
                      Approve AP Bill
                    </Button>
                  )}
                  {["approved", "approved_for_payment", "scheduled", "payment_scheduled"].includes(String(vi.status || "")) && (
                    <Button
                      size="sm"
                      className="flex-1 h-9 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                      onClick={() => handleVendorAction(vi.id, "process-payment")}
                    >
                      Process Payout
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* Site Expenses Approval / Settle */}
      {actionableExpenses.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Site Expense Claims ({actionableExpenses.length})
          </h3>
          {actionableExpenses.slice(0, 2).map((e: any) =>
            (e.status === "approved" || e.status === "approved_for_payment") ? (
              <Card key={e.id} className="rounded-xl border-emerald-300/60">
                <CardContent className="p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-xs truncate">{e.description || e.title || "Petty Cash Voucher"}</p>
                    <p className="text-[11px] text-muted-foreground">
                      Approved by PM • {INR(Number(e.amount || 0))}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => handleSettleExpense(e.id)}
                    className="h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs shrink-0"
                  >
                    Mark Settled
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <MobileApprovalCard
                key={e.id}
                item={{
                  id: e.id,
                  type: "expense",
                  title: e.description || e.title || "Site Expense Claim",
                  referenceNumber: `EXP-${String(e.id).padStart(4, "0")}`,
                  projectName: e.projectName,
                  requesterOrVendor: e.submittedByName || "Site Staff",
                  amountOrQuantity: INR(Number(e.amount || 0)),
                  status: e.status,
                  details: e.notes,
                }}
                onActionComplete={() => {
                  refetchExpenses();
                  queryClient.invalidateQueries();
                }}
              />
            )
          )}
        </div>
      )}

      {/* Approved RA Bills Ready for Tax Invoice */}
      {billableRa.length > 0 && (
        <Card className="rounded-xl border-border/80">
          <CardContent className="p-3.5 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold">{billableRa.length} Approved RA Bill(s) Ready</p>
              <p className="text-[11px] text-muted-foreground">Generate {taxConfig.taxLabel} Tax Invoice in Client AR</p>
            </div>
            <Link href="/finance/ar">
              <Button size="sm" variant="outline" className="h-8 rounded-lg text-xs">
                Open AR <ArrowUpRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
