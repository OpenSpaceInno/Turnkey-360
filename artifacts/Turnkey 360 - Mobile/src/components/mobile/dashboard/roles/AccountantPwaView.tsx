import { useQuery } from "@tanstack/react-query";
import {
  useGetDashboardSummary,
  useListRaBills,
  useListExpenses,
} from "@workspace/api-client-react";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/currency";
import { parseJsonResponseSafely } from "@/lib/authFetch";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { PwaKpiGrid, PwaKpiItem } from "../PwaKpiGrid";
import { ExpenseWorkflowPanel } from "@/components/field/ExpenseWorkflowPanel";
import { VendorApActionList } from "@/components/field/VendorApActionList";
import {
  Calculator,
  Banknote,
  Receipt,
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
  const { taxConfig, terminology } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const { data: summary } = useGetDashboardSummary();
  const { data: raBillsRaw } = useListRaBills();
  const { data: expensesRaw } = useListExpenses();

  const { data: vendorInvoicesRaw } = useQuery<any[]>({
    queryKey: ["vendor_invoices"],
    queryFn: async () => {
      const res = await fetch("/api/vendor-invoices", { credentials: "include" });
      if (!res.ok) return [];
      const data = await parseJsonResponseSafely<any[]>(res);
      return Array.isArray(data) ? data : [];
    },
  });
  const raBills = Array.isArray(raBillsRaw) ? raBillsRaw : [];
  const expenses = Array.isArray(expensesRaw) ? expensesRaw : [];
  const vendorInvoices = Array.isArray(vendorInvoicesRaw) ? vendorInvoicesRaw : [];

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

      {/* Pending Vendor Bills (Top 3 via shared VendorApActionList) */}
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
        <VendorApActionList vendorInvoices={pendingVendorBills.slice(0, 3)} />
      </div>

      {/* Site Expenses Approval / Settle (via shared ExpenseWorkflowPanel) */}
      {actionableExpenses.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {siteLabel} Expense Claims ({actionableExpenses.length})
          </h3>
          <ExpenseWorkflowPanel
            expenses={actionableExpenses}
            maxItems={3}
            showFilters={false}
            compact
          />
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
