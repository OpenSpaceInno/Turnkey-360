import { Link } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  ClipboardCheck,
  HardHat,
  Layers,
  Package,
  Receipt,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";

export interface OperationalReviewSnapshot {
  projectId: number;
  tasks: { total: number; completed: number; inProgress: number; blocked: number };
  dpr: { totalCount: number; latestDate: string | null; latestStatus: string | null; latestAuthor: string | null };
  procurement: { pendingMrs: number; approvedMrs: number; activePos: number; deliveredPos: number };
  quality: { totalItp: number; passedItp: number; failedItp: number; openNcrs: number; openSnags: number };
  billing: { pendingRaBills: number; certifiedRaBills: number; pendingExpenses: number; activeWorkOrders: number };
}

export interface FinancialHikeUpAlert {
  code: string;
  severity: "warning" | "critical";
  title: string;
  message: string;
}

export interface BudgetCategoryBreakdown {
  id: number;
  costCode: string;
  description: string;
  budgeted: number;
  committed: number;
  actual: number;
  projectedSpend: number;
  variance: number;
  overrunPercent: number;
}

export interface ProjectFinancialSnapshot {
  projectId: number;
  projectName?: string;
  status?: string;
  progress?: number;
  originalContractValue: number;
  approvedVariationsTotal: number;
  pendingVariationsTotal: number;
  revisedContractValue: number;
  approvedBudget: number;
  budgetItemsTotal: number;
  overheadPercent: number;
  committedPoSpend: number;
  committedWorkOrders: number;
  committedSpend: number;
  vendorApprovedSpend: number;
  vendorPaidTotal: number;
  siteExpensesApproved: number;
  siteExpensesPending: number;
  labourCost: number;
  equipmentCost: number;
  actualDirectSpend: number;
  directOverheads: number;
  indirectOverheads: number;
  totalOverheads: number;
  totalActualSpend: number;
  totalProjectedCost: number;
  budgetVariance: number;
  plannedMargin: number;
  projectedMargin: number;
  marginPercent: number;
  raBillsCertified: number;
  clientBilled: number;
  clientCollected: number;
  balanceReceivable: number;
  retentionHeld: number;
  netCashFlow: number;
  healthStatus: "healthy" | "watch" | "overrun";
  hikeUpAlerts: FinancialHikeUpAlert[];
  categoryBreakdown?: BudgetCategoryBreakdown[];
}

function HealthBadge({ status }: { status?: string }) {
  if (status === "overrun") {
    return (
      <Badge variant="destructive" className="text-[10px] font-bold uppercase tracking-wide gap-1">
        <ShieldAlert className="w-3 h-3" /> Cost Hike Risk
      </Badge>
    );
  }
  if (status === "watch") {
    return (
      <Badge variant="outline" className="text-[10px] font-bold uppercase tracking-wide bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800 gap-1">
        <AlertTriangle className="w-3 h-3" /> Watch
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-[10px] font-bold uppercase tracking-wide bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800 gap-1">
      <CheckCircle2 className="w-3 h-3" /> On Budget
    </Badge>
  );
}

export function OperationalStatusReviewCard({
  review,
  compact = false,
  onSelectTab,
}: {
  review?: OperationalReviewSnapshot | null;
  compact?: boolean;
  onSelectTab?: (tab: string) => void;
}) {
  if (!review) return null;

  const lanes = [
    {
      key: "tasks",
      label: "Site Tasks & Progress",
      icon: HardHat,
      primary: `${review.tasks.completed}/${review.tasks.total} Completed`,
      secondary: `${review.tasks.inProgress} in progress · ${review.tasks.blocked} blocked`,
      alert: review.tasks.blocked > 0,
      tab: "tasks",
    },
    {
      key: "dpr",
      label: "Daily Site DPR",
      icon: ClipboardCheck,
      primary: `${review.dpr.totalCount} Logs Filed`,
      secondary: review.dpr.latestStatus
        ? `Latest: ${review.dpr.latestStatus.replace(/_/g, " ")} (${review.dpr.latestDate || "recent"})`
        : "No DPR filed yet",
      alert: review.dpr.latestStatus === "revision_requested",
      tab: "dpr",
    },
    {
      key: "procurement",
      label: "Procurement & Stores",
      icon: Package,
      primary: `${review.procurement.activePos} Active POs · ${review.procurement.deliveredPos} Delivered`,
      secondary: `${review.procurement.pendingMrs} pending MR · ${review.procurement.approvedMrs} approved`,
      alert: review.procurement.pendingMrs > 0,
      tab: "overview",
    },
    {
      key: "quality",
      label: "QA / QC & Snags",
      icon: ShieldAlert,
      primary: `${review.quality.passedItp}/${review.quality.totalItp} ITP Passed`,
      secondary: `${review.quality.openNcrs} open NCR · ${review.quality.openSnags} open snags`,
      alert: review.quality.failedItp > 0 || review.quality.openNcrs > 0,
      tab: "quality",
    },
    {
      key: "billing",
      label: "Billing & Subcontracts",
      icon: Receipt,
      primary: `${review.billing.certifiedRaBills} Certified RA · ${review.billing.activeWorkOrders} WOs`,
      secondary: `${review.billing.pendingRaBills} pending RA · ${review.billing.pendingExpenses} claims`,
      alert: review.billing.pendingRaBills > 0 || review.billing.pendingExpenses > 0,
      tab: "budget",
    },
  ];

  return (
    <Card className="border shadow-sm">
      <CardHeader className={cn("pb-3", compact ? "p-3.5" : "p-5 pb-3")}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className={cn("flex items-center gap-2", compact ? "text-sm" : "text-base")}>
              <Layers className="w-4 h-4 text-primary" /> Live Cross-Role Project Review
            </CardTitle>
            <CardDescription className="text-xs">
              Real-time status rolled up from Site Engineers, Supervisors, Procurement, QA/QC &amp; Accounts
            </CardDescription>
          </div>
          <Badge variant="secondary" className="text-[10px] font-semibold">
            Live Sync
          </Badge>
        </div>
      </CardHeader>
      <CardContent className={cn(compact ? "p-3.5 pt-0" : "p-5 pt-0")}>
        <div className={cn("grid gap-2.5", compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-5")}>
          {lanes.map((lane) => {
            const Icon = lane.icon;
            return (
              <button
                key={lane.key}
                type="button"
                onClick={() => onSelectTab?.(lane.tab)}
                className={cn(
                  "text-left rounded-xl border p-3 transition-colors bg-background hover:border-primary/50",
                  lane.alert ? "border-amber-300/80 bg-amber-50/40 dark:bg-amber-950/20" : "border-border/80",
                  !onSelectTab && "cursor-default",
                )}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[11px] font-semibold text-muted-foreground">{lane.label}</span>
                  <Icon className={cn("w-3.5 h-3.5 shrink-0", lane.alert ? "text-amber-600" : "text-primary")} />
                </div>
                <p className="text-xs font-bold text-foreground truncate">{lane.primary}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5 capitalize truncate">{lane.secondary}</p>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

export function ProjectFinancialComparisonPanel({
  financials,
  compact = false,
}: {
  financials?: ProjectFinancialSnapshot | null;
  compact?: boolean;
}) {
  if (!financials) return null;

  const chartData = [
    { name: "Contract Value", amount: financials.revisedContractValue, fill: "#2563eb" },
    { name: "Approved Budget", amount: financials.approvedBudget, fill: "#64748b" },
    { name: "Direct Actual", amount: financials.actualDirectSpend, fill: "#10b981" },
    { name: "Overheads", amount: financials.totalOverheads, fill: "#8b5cf6" },
    { name: "Committed", amount: financials.committedSpend, fill: "#f59e0b" },
    {
      name: "Projected EAC",
      amount: financials.totalProjectedCost,
      fill: financials.budgetVariance < 0 ? "#ef4444" : "#0ea5e9",
    },
  ];

  const costStreams = [
    { label: "Approved Vendor Payables (AP)", amount: financials.vendorApprovedSpend },
    { label: "Approved Site Expenses & Petty Cash", amount: financials.siteExpensesApproved },
    { label: "Site Labour & Overtime (1.5x OT)", amount: financials.labourCost },
    { label: "Plant & Machinery (Hire + Fuel)", amount: financials.equipmentCost },
    { label: "Direct Overheads (Admin / OH Bills)", amount: financials.directOverheads },
    { label: `Indirect Overhead Allocation (${financials.overheadPercent}%)`, amount: financials.indirectOverheads },
    { label: "Open PO Commitments (Unbilled)", amount: financials.committedPoSpend },
    { label: "Subcontractor Work Orders", amount: financials.committedWorkOrders },
  ];

  return (
    <div className="space-y-4">
      <Card className="border shadow-sm">
        <CardHeader className={cn("pb-3 border-b", compact ? "p-3.5" : "p-5 pb-3")}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className={cn("flex items-center gap-2", compact ? "text-sm" : "text-base")}>
                <Banknote className="w-4 h-4 text-emerald-600" />
                Project Value vs. Spend, Overheads &amp; Margin Control
              </CardTitle>
              <CardDescription className="text-xs">
                Executive comparison against contract value, approved budget, direct costs, overheads ({financials.overheadPercent}%) &amp; open commitments
              </CardDescription>
            </div>
            <HealthBadge status={financials.healthStatus} />
          </div>
        </CardHeader>

        <CardContent className={cn("space-y-4", compact ? "p-3.5" : "p-5")}>
          {/* Hike-Up Risk Alerts */}
          {financials.hikeUpAlerts.length > 0 && (
            <div className="space-y-2">
              {financials.hikeUpAlerts.map((alert) => (
                <div
                  key={alert.code}
                  className={cn(
                    "rounded-xl border p-3 flex items-start gap-2.5 text-xs",
                    alert.severity === "critical"
                      ? "bg-destructive/10 border-destructive/40 text-destructive"
                      : "bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-200",
                  )}
                >
                  {alert.severity === "critical" ? (
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="font-bold">{alert.title}</p>
                    <p className="mt-0.5 opacity-90">{alert.message}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Top Financial Scorecard */}
          <div className={cn("grid gap-3", compact ? "grid-cols-2" : "grid-cols-2 md:grid-cols-5")}>
            <div className="rounded-xl border bg-muted/20 p-3">
              <span className="text-[11px] font-medium text-muted-foreground block">Contract Value</span>
              <span className="text-base font-extrabold font-mono text-blue-600 block mt-0.5">
                {formatMoney(financials.revisedContractValue)}
              </span>
              <span className="text-[10px] text-muted-foreground">
                Incl. {formatMoney(financials.approvedVariationsTotal)} approved VOs
              </span>
            </div>

            <div className="rounded-xl border bg-muted/20 p-3">
              <span className="text-[11px] font-medium text-muted-foreground block">Approved Budget</span>
              <span className="text-base font-extrabold font-mono text-foreground block mt-0.5">
                {formatMoney(financials.approvedBudget)}
              </span>
              <span className="text-[10px] text-muted-foreground">
                Planned Margin: {formatMoney(financials.plannedMargin)}
              </span>
            </div>

            <div className="rounded-xl border bg-muted/20 p-3">
              <span className="text-[11px] font-medium text-muted-foreground block">Actual + Overheads</span>
              <span className="text-base font-extrabold font-mono text-emerald-600 block mt-0.5">
                {formatMoney(financials.totalActualSpend + financials.totalOverheads)}
              </span>
              <span className="text-[10px] text-muted-foreground">
                OH: {formatMoney(financials.totalOverheads)} ({financials.overheadPercent}%)
              </span>
            </div>

            <div className="rounded-xl border bg-muted/20 p-3">
              <span className="text-[11px] font-medium text-muted-foreground block">Projected Cost (EAC)</span>
              <span
                className={cn(
                  "text-base font-extrabold font-mono block mt-0.5",
                  financials.budgetVariance < 0 ? "text-destructive" : "text-foreground",
                )}
              >
                {formatMoney(financials.totalProjectedCost)}
              </span>
              <span
                className={cn(
                  "text-[10px] font-semibold",
                  financials.budgetVariance < 0 ? "text-destructive" : "text-emerald-600",
                )}
              >
                {financials.budgetVariance < 0 ? "Over budget by " : "Headroom: "}
                {formatMoney(Math.abs(financials.budgetVariance))}
              </span>
            </div>

            <div className={cn("rounded-xl border bg-muted/20 p-3", compact && "col-span-2")}>
              <span className="text-[11px] font-medium text-muted-foreground flex items-center justify-between">
                Projected Margin
                {financials.projectedMargin >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5 text-destructive" />
                )}
              </span>
              <span
                className={cn(
                  "text-base font-extrabold font-mono block mt-0.5",
                  financials.projectedMargin < 0 ? "text-destructive" : "text-emerald-600",
                )}
              >
                {formatMoney(financials.projectedMargin)} ({financials.marginPercent}%)
              </span>
              <span className="text-[10px] text-muted-foreground">
                Net Cash Flow: {formatMoney(financials.netCashFlow)}
              </span>
            </div>
          </div>

          {/* Chart & Stream Breakdown */}
          <div className={cn("grid gap-4", compact ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-12")}>
            <div className={cn("rounded-xl border p-3", compact ? "" : "lg:col-span-6")}>
              <p className="text-xs font-bold text-foreground mb-2">Value vs. Spend &amp; Overheads Comparison</p>
              <div className="h-[230px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 12, left: 8, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" />
                    <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => formatMoney(v)} width={70} />
                    <Tooltip
                      formatter={(val: number) => formatMoney(val)}
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        borderColor: "hsl(var(--border))",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="amount" radius={[4, 4, 0, 0]}>
                      {chartData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className={cn("rounded-xl border p-3 flex flex-col justify-between", compact ? "" : "lg:col-span-6")}>
              <div>
                <p className="text-xs font-bold text-foreground mb-2">Cost &amp; Overhead Breakdown</p>
                <div className="divide-y text-xs">
                  {costStreams.map((row) => (
                    <div key={row.label} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">{row.label}</span>
                      <span className="font-mono font-semibold text-foreground">{formatMoney(row.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="pt-2 mt-2 border-t grid grid-cols-3 gap-2 text-[11px]">
                <div>
                  <span className="text-muted-foreground block">Client Billed</span>
                  <span className="font-mono font-bold text-foreground">{formatMoney(financials.clientBilled)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Collected</span>
                  <span className="font-mono font-bold text-emerald-600">{formatMoney(financials.clientCollected)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Retention Held</span>
                  <span className="font-mono font-bold text-amber-600">{formatMoney(financials.retentionHeld)}</span>
                </div>
              </div>
            </div>
          </div>

          {Array.isArray(financials.categoryBreakdown) && financials.categoryBreakdown.length > 0 && (
            <div className="rounded-xl border p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-foreground">
                  Trade / Cost-Head Variance
                </p>
                <span className="text-[11px] text-muted-foreground">
                  Budgeted vs. Committed + Actual per BOQ / Cost Head
                </span>
              </div>
              <div className="divide-y text-xs">
                {financials.categoryBreakdown.map((cat) => (
                  <div key={cat.id} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] font-bold text-primary mr-1.5">{cat.costCode}</span>
                      <span className="font-medium text-foreground">{cat.description}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-[11px] shrink-0">
                      <span className="text-muted-foreground">Budget: {formatMoney(cat.budgeted)}</span>
                      <span className="text-foreground">Exposure: {formatMoney(cat.projectedSpend)}</span>
                      <span
                        className={cn(
                          "font-bold",
                          cat.variance < 0 ? "text-destructive" : "text-emerald-600",
                        )}
                      >
                        {cat.variance < 0 ? `Over ${formatMoney(Math.abs(cat.variance))}` : `Left ${formatMoney(cat.variance)}`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function PortfolioFinancialComparisonCard({
  comparisons = [],
  title = "Portfolio Value vs. Spend, Overheads & Margin Review",
  subtitle = "Compare contract baseline, actual direct spend, overheads, committed obligations & overrun risk across all active projects",
}: {
  comparisons?: ProjectFinancialSnapshot[];
  title?: string;
  subtitle?: string;
}) {
  if (!comparisons || comparisons.length === 0) return null;

  return (
    <Card className="border shadow-sm">
      <CardHeader className="p-4 sm:p-5 pb-3 border-b">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Banknote className="w-4 h-4 text-emerald-600" />
              {title}
            </CardTitle>
            <CardDescription className="text-xs">{subtitle}</CardDescription>
          </div>
          <Badge variant="outline" className="text-xs font-mono self-start sm:self-auto">
            {comparisons.length} Projects Tracked
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-muted/50 text-muted-foreground border-b">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Project</th>
              <th className="px-3 py-2.5 font-semibold text-right">Contract Value</th>
              <th className="px-3 py-2.5 font-semibold text-right">Approved Budget</th>
              <th className="px-3 py-2.5 font-semibold text-right">Actual + Committed</th>
              <th className="px-3 py-2.5 font-semibold text-right">Overheads</th>
              <th className="px-3 py-2.5 font-semibold text-right">Projected Cost</th>
              <th className="px-3 py-2.5 font-semibold text-right">Margin</th>
              <th className="px-4 py-2.5 font-semibold text-right">Health</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {comparisons.map((row) => (
              <tr key={row.projectId} className="hover:bg-muted/30 transition-colors">
                <td className="px-4 py-2.5 font-semibold text-foreground">
                  <Link href={`/projects/${row.projectId}`} className="hover:text-primary hover:underline">
                    {row.projectName || `Project #${row.projectId}`}
                  </Link>
                  {row.hikeUpAlerts.length > 0 && (
                    <span className="block text-[10px] font-normal text-amber-700 dark:text-amber-400">
                      {row.hikeUpAlerts[0]?.title}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right font-mono font-semibold text-blue-600">
                  {formatMoney(row.revisedContractValue)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono">
                  {formatMoney(row.approvedBudget)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono">
                  {formatMoney(row.totalActualSpend + row.committedSpend)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-purple-600">
                  {formatMoney(row.totalOverheads)}
                </td>
                <td
                  className={cn(
                    "px-3 py-2.5 text-right font-mono font-bold",
                    row.budgetVariance < 0 ? "text-destructive" : "text-foreground",
                  )}
                >
                  {formatMoney(row.totalProjectedCost)}
                </td>
                <td
                  className={cn(
                    "px-3 py-2.5 text-right font-mono font-bold",
                    row.projectedMargin < 0 ? "text-destructive" : "text-emerald-600",
                  )}
                >
                  {formatMoney(row.projectedMargin)} ({row.marginPercent}%)
                </td>
                <td className="px-4 py-2.5 text-right">
                  <HealthBadge status={row.healthStatus} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
