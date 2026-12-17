import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Download,
  FileCheck,
  ShieldCheck,
  Calculator,
  Building,
  ArrowUpRight,
  ArrowDownLeft,
  CheckCircle2,
  AlertTriangle,
  UploadCloud,
  RefreshCw,
  Landmark,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { downloadAuthenticated, parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { formatMoney, getCurrencySymbol } from "@/lib/currency";

export const StatutoryCompliancePanel: React.FC = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { taxConfig, currency } = useTenantConfig();
  const isIndia = (taxConfig.countryCode || "IN").toUpperCase() === "IN";
  const taxLabel = taxConfig.taxLabel || "Tax";
  const taxIdLabel = taxConfig.taxIdLabel || "Tax ID";
  const currentMonth = new Date().getMonth() + 1;
  const currentYear = new Date().getFullYear();

  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedYear, setSelectedYear] = useState(currentYear);

  // TDS Calculator state
  const [tdsBillAmount, setTdsBillAmount] = useState<number>(150000);
  const [tdsSubcontractorType, setTdsSubcontractorType] = useState<string>("company");
  const [tdsHasPan, setTdsHasPan] = useState<boolean>(true);

  // Query TDS calculation (India statutory withholding)
  const { data: tdsResult } = useQuery({
    queryKey: ["compliance-tds", tdsBillAmount, tdsSubcontractorType, tdsHasPan],
    enabled: isIndia,
    queryFn: async () => {
      const res = await fetch("/api/compliance/subcontractor-tds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          billAmount: tdsBillAmount,
          subcontractorType: tdsSubcontractorType,
          hasPan: tdsHasPan,
        }),
      });
      return parseJsonResponseSafely(res);
    },
  });

  // Query Bank Reconciliation Summary
  const { data: bankSummary, isLoading: isBankLoading, isError: isBankError, error: bankError, refetch: refetchBank } = useQuery({
    queryKey: ["bank-reconciliation-summary"],
    queryFn: async () => {
      const res = await fetch("/api/compliance/bank-reconciliation/summary", { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // Bank import sample mutation
  const importBankMutation = useMutation({
    mutationFn: async () => {
      const sampleTransactions = [
        {
          date: new Date().toISOString().slice(0, 10),
          reference: `NEFT-CR-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
          description: "CMS Client Receipt Apex Realties INV-2026-001",
          credit: 1180000,
          debit: 0,
        },
        {
          date: new Date().toISOString().slice(0, 10),
          reference: `RTGS-DR-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
          description: "Subcontractor Payout Apex Civil Works",
          credit: 0,
          debit: 147000,
        },
        {
          date: new Date().toISOString().slice(0, 10),
          reference: `NEFT-DR-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
          description: "Vendor Material Payout UltraTech Cement",
          credit: 0,
          debit: 85000,
        },
      ];

      const res = await fetch("/api/compliance/bank-reconciliation/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          bankName: "Primary Corporate Bank",
          accountNumber: "50200012345678",
          transactions: sampleTransactions,
        }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bank-reconciliation-summary"] });
    },
  });

  return (
    <div className="space-y-6">
      {isBankError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 flex items-center justify-between gap-2 text-xs text-destructive">
          <span>{formatFriendlyErrorMessage(bankError, "Unable to load statutory compliance records right now.")}</span>
          <Button size="sm" variant="outline" onClick={() => refetchBank()}>Retry</Button>
        </div>
      )}
      {/* ─────────────────────────────────────────────────────────────────────────────
          1. STATUTORY TAX & OUTWARD SUPPLY COMPLIANCE (Country-Aware)
         ───────────────────────────────────────────────────────────────────────────── */}
      {isIndia ? (
        <>
          <Card className="border-border/80 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <FileCheck className="w-5 h-5 text-emerald-600" />
                GST Portal Outward Supplies (GSTR-1 JSON Export)
              </CardTitle>
              <CardDescription className="text-xs">
                Official JSON format for direct upload to GST Portal (Table 4A - B2B Invoices with CGST/SGST/IGST breakdown)
              </CardDescription>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="text-xs font-semibold border rounded-md px-2.5 py-1.5 bg-background"
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    {new Date(currentYear, m - 1, 1).toLocaleString("en-US", { month: "long" })}
                  </option>
                ))}
              </select>

              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="text-xs font-semibold border rounded-md px-2.5 py-1.5 bg-background"
              >
                <option value={currentYear}>{currentYear}</option>
                <option value={currentYear - 1}>{currentYear - 1}</option>
              </select>

              <Button
                size="sm"
                className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                onClick={async () => {
                  try {
                    await downloadAuthenticated(
                      `/api/compliance/gstr1-json?month=${selectedMonth}&year=${selectedYear}`,
                      { filename: `GSTR1_Export_${selectedMonth}_${selectedYear}.json` }
                    );
                  } catch (err: any) {
                    toast({
                      title: "Couldn't export GSTR-1",
                      description: formatFriendlyErrorMessage(err, "Please try again."),
                      variant: "destructive",
                    });
                  }
                }}
              >
                <Download className="w-3.5 h-3.5" /> Download GSTR-1 JSON
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0 text-xs text-muted-foreground">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 bg-muted/30 rounded-lg border">
            <div>
              <span className="font-semibold text-foreground block">Filing Period</span>
              <span>
                {new Date(selectedYear, selectedMonth - 1, 1).toLocaleString("en-US", { month: "long" })} {selectedYear}
              </span>
            </div>
            <div>
              <span className="font-semibold text-foreground block">Statutory Section</span>
              <span>Table 4A (Taxable B2B Supplies to Registered Persons)</span>
            </div>
            <div>
              <span className="font-semibold text-foreground block">HSN SAC Code</span>
              <span>9954 (Construction & Commercial Turnkey Fitout Services)</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ─────────────────────────────────────────────────────────────────────────────
          2. SUBCONTRACTOR TDS SECTION 194C / 194J CALCULATOR
         ───────────────────────────────────────────────────────────────────────────── */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <Calculator className="w-5 h-5 text-blue-600" />
            Subcontractor TDS Engine (Section 194C / 194J)
          </CardTitle>
          <CardDescription className="text-xs">
            Automated Tax Deducted at Source calculation for work contract certifications & Form 16A generation
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-xs font-semibold block mb-1">Certified Bill Gross Amount ({getCurrencySymbol()})</label>
              <input
                type="number"
                min="0"
                step="1000"
                value={tdsBillAmount}
                onChange={(e) => setTdsBillAmount(parseFloat(e.target.value) || 0)}
                className="w-full text-xs font-mono font-bold border rounded p-2 bg-background"
              />
            </div>

            <div>
              <label className="text-xs font-semibold block mb-1">Subcontractor Entity Classification</label>
              <select
                value={tdsSubcontractorType}
                onChange={(e) => setTdsSubcontractorType(e.target.value)}
                className="w-full text-xs font-medium border rounded p-2 bg-background"
              >
                <option value="company">Private Ltd / LLP / Partnership Firm (2% TDS)</option>
                <option value="individual">Proprietorship / Individual / HUF (1% TDS)</option>
                <option value="technical_professional">Design / Architectural Consultant (10% TDS)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold block mb-1">PAN Status</label>
              <div className="flex items-center gap-4 pt-1.5">
                <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                  <input
                    type="radio"
                    checked={tdsHasPan}
                    onChange={() => setTdsHasPan(true)}
                    name="panStatus"
                  />
                  PAN Furnished (Standard Rate)
                </label>
                <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer text-red-600">
                  <input
                    type="radio"
                    checked={!tdsHasPan}
                    onChange={() => setTdsHasPan(false)}
                    name="panStatus"
                  />
                  No PAN (20% Higher Rate)
                </label>
              </div>
            </div>
          </div>

          {/* TDS Result Card */}
          {tdsResult && (
            <div className="p-4 bg-muted/40 border rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-4 font-mono">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="font-sans text-[10px] font-bold">
                    {tdsResult.section}
                  </Badge>
                  <span className="text-xs font-sans text-muted-foreground">
                    TDS Rate: <strong className="text-foreground">{tdsResult.tdsRatePercent}%</strong>
                  </span>
                </div>
                <p className="text-xs font-sans text-muted-foreground">
                  Deposit Due Date: {tdsResult.depositDueDate} • Form: {tdsResult.certificateForm}
                </p>
              </div>

              <div className="flex items-center gap-6">
                <div className="text-right">
                  <span className="text-[10px] font-sans text-muted-foreground uppercase block font-semibold">TDS Deducted</span>
                  <span className="text-lg font-bold text-red-600">- {formatMoney(tdsResult.tdsAmount)}</span>
                </div>

                <div className="text-right border-l pl-6">
                  <span className="text-[10px] font-sans text-muted-foreground uppercase block font-semibold">Net Subcontractor Payout</span>
                  <span className="text-xl font-bold text-emerald-700">{formatMoney(tdsResult.netPayable)}</span>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
        </>
      ) : (
        <Card className="border-border/80 shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <FileCheck className="w-5 h-5 text-emerald-600" />
              Statutory {taxLabel} &amp; Withholding Summary ({taxConfig.countryCode || "Global"})
            </CardTitle>
            <CardDescription className="text-xs">
              Configured jurisdiction uses {taxLabel} ({taxConfig.defaultTaxRate ?? 0}% default rate) · Registration Label: {taxIdLabel} · Settlement Currency: {currency}.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Indian GSTR-1 &amp; TDS Section 194C/194J engines are automatically hidden for non-India workspaces. Use ERP Connectors or Invoice PDF exports for local {taxLabel} filing.
          </CardContent>
        </Card>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          3. BANK STATEMENT RECONCILIATION
         ───────────────────────────────────────────────────────────────────────────── */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Landmark className="w-5 h-5 text-indigo-600" />
                Bank Statement Automated Reconciliation
              </CardTitle>
              <CardDescription className="text-xs">
                Auto-match bank credits against client tax invoices & debits against vendor payment vouchers
              </CardDescription>
            </div>

            <Button
              size="sm"
              variant="outline"
              onClick={() => importBankMutation.mutate()}
              disabled={importBankMutation.isPending}
              className="gap-2 text-xs h-8"
            >
              <UploadCloud className="w-3.5 h-3.5 text-primary" />
              {importBankMutation.isPending ? "Matching..." : "Simulate Statement Import (Bank CSV)"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-3 bg-card border rounded-lg">
              <span className="text-xs text-muted-foreground font-medium">Reconciliation Rate</span>
              <p className="text-xl font-bold text-emerald-600">{bankSummary?.reconciliationRate ?? 0}%</p>
              <span className="text-[10px] text-muted-foreground">
                {bankSummary?.matchedCount || 0} / {bankSummary?.totalTransactions || 0} transactions reconciled
              </span>
            </div>

            <div className="p-3 bg-card border rounded-lg">
              <span className="text-xs text-muted-foreground font-medium">Total Credits (Inflow)</span>
              <p className="text-xl font-bold font-mono text-emerald-700">
                {formatMoney(bankSummary?.totalCredits || 0, undefined, { compact: true })}
              </p>
              <span className="text-[10px] text-muted-foreground">Client receipts</span>
            </div>

            <div className="p-3 bg-card border rounded-lg">
              <span className="text-xs text-muted-foreground font-medium">Total Debits (Outflow)</span>
              <p className="text-xl font-bold font-mono text-rose-600">
                {formatMoney(bankSummary?.totalDebits || 0, undefined, { compact: true })}
              </p>
              <span className="text-[10px] text-muted-foreground">Vendor & sub payouts</span>
            </div>

            <div className="p-3 bg-card border rounded-lg">
              <span className="text-xs text-muted-foreground font-medium">Unmatched Variance</span>
              <p className="text-xl font-bold font-mono text-amber-600">
                {bankSummary?.unmatchedCount || 0} Open
              </p>
              <span className="text-[10px] text-muted-foreground">Requires manual review</span>
            </div>
          </div>

          {/* Recent Statement Entries */}
          {bankSummary?.recentTransactions?.length > 0 && (
            <div className="border rounded-lg overflow-hidden overflow-x-auto">
              <table className="w-full min-w-[600px] text-xs text-left">
                <thead className="bg-muted text-muted-foreground font-semibold border-b">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Reference</th>
                    <th className="py-2.5 px-3">Narration / Description</th>
                    <th className="py-2.5 px-3 text-right">Debit (Dr)</th>
                    <th className="py-2.5 px-3 text-right">Credit (Cr)</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y font-mono">
                  {bankSummary.recentTransactions.slice(0, 5).map((t: any) => (
                    <tr key={t.id} className="hover:bg-muted/30">
                      <td className="py-2 px-3 font-sans text-muted-foreground">{t.statementDate}</td>
                      <td className="py-2 px-3 font-bold text-foreground">{t.transactionReference}</td>
                      <td className="py-2 px-3 font-sans text-muted-foreground truncate max-w-xs">{t.description}</td>
                      <td className="py-2 px-3 text-right text-rose-600 font-semibold">
                        {Number(t.debitAmount) > 0 ? formatMoney(t.debitAmount) : "—"}
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-700 font-semibold">
                        {Number(t.creditAmount) > 0 ? formatMoney(t.creditAmount) : "—"}
                      </td>
                      <td className="py-2 px-3 text-center font-sans">
                        <Badge
                          variant={t.status === "matched" ? "default" : "secondary"}
                          className={`text-[10px] capitalize ${t.status === "matched" ? "bg-emerald-600 text-white" : ""}`}
                        >
                          {t.status} ({Math.round(t.matchConfidence ?? 0)}%)
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
