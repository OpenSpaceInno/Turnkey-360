import { useState } from "react";
import {
  useGetFinanceOverview,
  useListClientInvoices,
  useListVendorInvoicesCustom,
  useListSiteExpenses,
} from "@/hooks/use-finance-flow";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QuickExpenseDialog } from "@/components/field/QuickExpenseDialog";
import { ExpenseWorkflowPanel } from "@/components/field/ExpenseWorkflowPanel";
import { VendorApActionList } from "@/components/field/VendorApActionList";
import { useMobileProject } from "@/components/layout/mobile/MobileProjectContext";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { formatMoney } from "@/lib/currency";
import { downloadAuthenticated, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { useToast } from "@/hooks/use-toast";
import { Plus, TrendingUp, Receipt, ShieldCheck, Download } from "lucide-react";

interface MobileFinancePageProps {
  defaultTab?: "overview" | "ar" | "ap";
}

const fmtInr = (val: number | string | null | undefined) => formatMoney(val);

export default function MobileFinancePage({
  defaultTab = "overview",
}: MobileFinancePageProps) {
  const { activeProjectId } = useMobileProject();
  const { terminology } = useTenantConfig();
  const { toast } = useToast();
  const siteLabel = terminology.siteLabel || "Site";
  const projectLabel = terminology.projectLabel || "Project";

  const [tab, setTab] = useState<string>(defaultTab);
  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false);

  const { data: overview } = useGetFinanceOverview();
  const { data: clientInvoices = [], isLoading: loadingAr, isError: arError, refetch: refetchAr } = useListClientInvoices();
  const { data: vendorInvoices = [], isLoading: loadingAp, isError: apError, refetch: refetchAp } = useListVendorInvoicesCustom();
  const { data: expenses = [], isLoading: loadingExpenses, isError: expError, refetch: refetchExp } = useListSiteExpenses();

  return (
    <div className="space-y-3.5 pb-6">
      <div className="flex items-center justify-between gap-2 pt-1">
        <div>
          <h1 className="text-xl font-black tracking-tight text-foreground">
            Money &amp; Bills
          </h1>
          <p className="text-xs text-muted-foreground">
            Receivables, vendor payables, and {siteLabel.toLowerCase()} expenses
          </p>
        </div>

        <Button
          size="sm"
          className="h-9 rounded-xl px-3 text-xs font-semibold gap-1"
          onClick={() => setExpenseDialogOpen(true)}
        >
          <Plus className="w-4 h-4" /> Expense
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Card className="rounded-xl border-border/80 bg-card shadow-2xs">
          <CardContent className="p-3">
            <span className="text-[10px] font-semibold uppercase text-muted-foreground">
              Client AR Due
            </span>
            <p className="text-base font-black text-emerald-700 font-mono mt-0.5">
              {fmtInr(overview?.inflow?.outstandingReceivables)}
            </p>
            <span className="text-[10px] text-muted-foreground">
              Collected {overview?.inflow?.collectionRate ?? 0}%
            </span>
          </CardContent>
        </Card>

        <Card className="rounded-xl border-border/80 bg-card shadow-2xs">
          <CardContent className="p-3">
            <span className="text-[10px] font-semibold uppercase text-muted-foreground">
              Vendor AP Due
            </span>
            <p className="text-base font-black text-amber-700 font-mono mt-0.5">
              {fmtInr(overview?.outflow?.pendingVendorPayments)}
            </p>
            <span className="text-[10px] text-muted-foreground">
              {overview?.actionsRequired?.pendingFieldExpenses ?? 0} pending expenses
            </span>
          </CardContent>
        </Card>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <TabsList className="grid grid-cols-3 w-full h-10 rounded-xl bg-muted/60 p-1">
          <TabsTrigger value="overview" className="rounded-lg text-xs font-semibold gap-1">
            <TrendingUp className="w-3.5 h-3.5" />
            Expenses
          </TabsTrigger>
          <TabsTrigger value="ar" className="rounded-lg text-xs font-semibold gap-1">
            <Receipt className="w-3.5 h-3.5" />
            Client AR
          </TabsTrigger>
          <TabsTrigger value="ap" className="rounded-lg text-xs font-semibold gap-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            Vendor AP
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-2 mt-3">
          {expError ? (
            <div className="p-6 text-center text-xs text-destructive bg-card rounded-2xl border border-destructive/30 space-y-2">
              <p>Failed to load expenses.</p>
              <Button size="sm" variant="outline" onClick={() => void refetchExp()}>Retry</Button>
            </div>
          ) : (
            <ExpenseWorkflowPanel expenses={expenses} isLoading={loadingExpenses} compact />
          )}
        </TabsContent>

        <TabsContent value="ar" className="space-y-2 mt-3">
          {loadingAr ? (
            <div className="p-8 text-center text-xs text-muted-foreground">Loading client invoices...</div>
          ) : arError ? (
            <div className="p-6 text-center text-xs text-destructive bg-card rounded-2xl border border-destructive/30 space-y-2">
              <p>Failed to load client receivables.</p>
              <Button size="sm" variant="outline" onClick={() => void refetchAr()}>Retry</Button>
            </div>
          ) : clientInvoices.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground bg-card rounded-2xl border">
              No client invoices yet.
            </div>
          ) : (
            clientInvoices.map((inv) => (
              <Card key={inv.id} className="rounded-xl border-border/80 bg-card shadow-2xs">
                <CardContent className="p-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-foreground truncate">
                      {inv.invoiceNumber} · {inv.clientName}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {inv.projectName || `${projectLabel} #${inv.projectId}`} · Due {inv.dueDate}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <span className="font-mono text-xs font-black text-emerald-700 block">
                        {fmtInr(inv.totalWithTax || inv.amount)}
                      </span>
                      <Badge variant="outline" className="text-[9px] capitalize mt-0.5">
                        {inv.status.replace(/_/g, " ")}
                      </Badge>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 rounded-lg"
                      title="Download Invoice PDF"
                      onClick={() => {
                        void downloadAuthenticated(`/api/reports/invoices/${inv.id}/pdf`, { openInTab: true }).catch((e) =>
                          toast({
                            variant: "destructive",
                            title: "Invoice PDF Failed",
                            description: formatFriendlyErrorMessage(e, "Unable to open invoice PDF."),
                          })
                        );
                      }}
                    >
                      <Download className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        <TabsContent value="ap" className="space-y-2 mt-3">
          {apError ? (
            <div className="p-6 text-center text-xs text-destructive bg-card rounded-2xl border border-destructive/30 space-y-2">
              <p>Failed to load vendor invoices.</p>
              <Button size="sm" variant="outline" onClick={() => void refetchAp()}>Retry</Button>
            </div>
          ) : (
            <VendorApActionList vendorInvoices={vendorInvoices} isLoading={loadingAp} />
          )}
        </TabsContent>
      </Tabs>

      {expenseDialogOpen && (
        <QuickExpenseDialog
          open={expenseDialogOpen}
          onOpenChange={setExpenseDialogOpen}
          defaultProjectId={activeProjectId}
        />
      )}
    </div>
  );
}
