import { formatMoney } from "@/lib/currency";
import {
  useGetDashboardSummary,
  useGetRecentActivity,
  useGetCurrentUser,
  useListProjects,
  useListTasks,
  useListLeads,
} from "@workspace/api-client-react";
import type { DashboardSummary, ActivityItem } from "@workspace/api-client-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EngineerFieldHub } from "@/components/dashboard/EngineerFieldHub";
import { QAEngineerHub } from "@/components/dashboard/QAEngineerHub";
import { PMCommandHub } from "@/components/dashboard/PMCommandHub";
import { RealtimePerformancePanel } from "@/components/performance/RealtimePerformancePanel";
import { SupervisorFieldHub } from "@/components/dashboard/SupervisorFieldHub";
import { StorekeeperFieldHub } from "@/components/dashboard/StorekeeperFieldHub";
import { SubcontractorPortalHub } from "@/components/dashboard/SubcontractorPortalHub";
import { AccountantCommandHub } from "@/components/dashboard/AccountantCommandHub";
import { SalesCommandHub } from "@/components/dashboard/SalesCommandHub";
import { ProcurementCommandHub } from "@/components/dashboard/ProcurementCommandHub";
import { ViewerCommandHub } from "@/components/dashboard/ViewerCommandHub";
import { SaasOverviewHub } from "@/pages/super-admin/SaasOverviewHub";
import { formatFriendlyErrorMessage } from "@/lib/authFetch";
import { PortfolioFinancialComparisonCard } from "@/components/projects/ProjectReviewPanels";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { getDomainSubtitle } from "@/lib/domain-blueprints";
import { hasUserPermission } from "@/lib/role-navigation";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  Briefcase,
  Building2,
  CheckSquare,
  Users,
  DollarSign,
  TrendingUp,
  ShoppingCart,
  AlertTriangle,
  Award,
  Target,
  Sparkles,
  FileCheck,
  HardHat,
  Receipt,
  Settings,
  Warehouse,
  ShieldCheck,
  ArrowUpRight,
  Clock,
  MapPin,
  Calendar,
  Eye,
  CheckCircle2,
  Factory,
  MessageSquare,
} from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

const COLORS = [
  "hsl(var(--chart-1))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-4))",
  "hsl(var(--chart-5))",
];

const inr = (v: number) => formatMoney(v);

const lakh = (v: number) => formatMoney(v, undefined, { compact: true });

type Summary = DashboardSummary;
type Activity = ActivityItem[];

function KpiCard({
  title,
  value,
  icon: Icon,
  sub,
  highlight,
}: {
  title: string;
  value: string | number;
  icon: React.ElementType;
  sub?: string;
  highlight?: "warning" | "danger" | "success";
}) {
  const subColor =
    highlight === "danger"
      ? "text-destructive"
      : highlight === "success"
        ? "text-emerald-600"
        : highlight === "warning"
          ? "text-amber-600"
          : "text-muted-foreground";
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        {sub && <p className={`text-xs mt-1 ${subColor}`}>{sub}</p>}
      </CardContent>
    </Card>
  );
}

function ActivityFeed({ activity }: { activity: Activity }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent Activity</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {Array.isArray(activity) && activity.length > 0 ? (
            activity.slice(0, 5).map((item) => (
              <div key={item.id} className="flex gap-3 text-sm">
                <div className="mt-0.5 w-2 h-2 rounded-full bg-primary shrink-0" />
                <div className="space-y-1">
                  <p className="font-medium leading-none">{item.title}</p>
                  <p className="text-muted-foreground">{item.description}</p>
                  <p className="text-xs text-muted-foreground/70">
                    {format(new Date(item.createdAt), "MMM d, h:mm a")}
                  </p>
                </div>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">No recent activity</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function ExecutiveCommandHub({
  summary,
  activity,
}: {
  summary: Summary;
  activity: Activity;
}) {
  const { data: projects = [] } = useListProjects();
  const { data: leads = [] } = useListLeads();
  const { data: tasks = [] } = useListTasks();
  const { isModuleEnabled, terminology, domainKey } = useTenantConfig();
  const projectTermPlural = `${terminology?.projectLabel || "Project"}s`;
  const leadsEnabled = isModuleEnabled("leads");
  const financeEnabled = isModuleEnabled("finance");
  const workshopEnabled = isModuleEnabled("workshop_production");

  const { data: approvals } = useQuery({
    queryKey: ["approvals_summary"],
    queryFn: async () => {
      const res = await fetch("/api/approvals/summary");
      return res.json();
    },
  });

  const { data: teamAttendance = [] } = useQuery({
    queryKey: ["attendance_team"],
    queryFn: async () => {
      const res = await fetch("/api/attendance/team");
      return res.json();
    },
  });

  const totalContractBudget = summary?.financials?.totalBudget || 0;
  const totalBilled = summary?.financials?.totalInvoiced || 0;
  const totalCollected = summary?.financials?.totalPaid || 0;
  const collectionRate =
    totalBilled > 0 ? Math.min(100, Math.round((totalCollected / totalBilled) * 100)) : 100;
  const pendingApprovalsCount = approvals?.totalCount || 0;
  const lowStockCount = summary?.procurement?.lowStockMaterials || 0;
  const overdueInvoices = summary?.financials?.overdueInvoices || 0;

  const activeProjects = (projects || []).filter((p: any) => p.status !== "archived");
  const completedTasks = (tasks || []).filter((t: any) => t.status === "completed").length;
  const taskProgressPct = tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* ── 1. Executive Top Scorecard Strip ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {financeEnabled && (
          <>
            <Card className="p-4 rounded-xl border bg-card shadow-2xs">
              <div className="flex items-center justify-between text-muted-foreground mb-1">
                <span className="text-[11px] font-medium uppercase tracking-wider">Total Contract Value</span>
                <DollarSign className="w-4 h-4 text-purple-500" />
              </div>
              <div className="text-xl font-extrabold font-mono text-foreground">{inr(totalContractBudget)}</div>
              <p className="text-[11px] text-muted-foreground mt-1">Active client scope</p>
            </Card>

            <Card className="p-4 rounded-xl border bg-card shadow-2xs">
              <div className="flex items-center justify-between text-muted-foreground mb-1">
                <span className="text-[11px] font-medium uppercase tracking-wider">Client Billed (AR)</span>
                <Receipt className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-xl font-extrabold font-mono text-amber-600">{inr(totalBilled)}</div>
              <p className="text-[11px] text-muted-foreground mt-1">Certified RA billing</p>
            </Card>

            <Card className="p-4 rounded-xl border bg-card shadow-2xs">
              <div className="flex items-center justify-between text-muted-foreground mb-1">
                <span className="text-[11px] font-medium uppercase tracking-wider">Collections Realized</span>
                <TrendingUp className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-xl font-extrabold font-mono text-emerald-600">{inr(totalCollected)}</div>
              <p className="text-[11px] text-emerald-600 font-semibold mt-1">{collectionRate}% Recovery</p>
            </Card>
          </>
        )}

        <Card className="p-4 rounded-xl border bg-card shadow-2xs">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-[11px] font-medium uppercase tracking-wider">Active {projectTermPlural}</span>
            <Briefcase className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-xl font-extrabold font-mono text-blue-600">{activeProjects.length} Active</div>
          <p className="text-[11px] text-muted-foreground mt-1">{taskProgressPct}% task velocity</p>
        </Card>

        {isModuleEnabled("workforce") && (
          <Card className="p-4 rounded-xl border bg-card shadow-2xs">
            <div className="flex items-center justify-between text-muted-foreground mb-1">
              <span className="text-[11px] font-medium uppercase tracking-wider">{terminology?.workforceLabel || "Workforce"}</span>
              <HardHat className="w-4 h-4 text-teal-500" />
            </div>
            <div className="text-xl font-extrabold font-mono text-teal-600">
              {teamAttendance.length > 0 ? `${teamAttendance.length} On Muster` : "De-centralized"}
            </div>
            <p className="text-[11px] text-teal-600 font-semibold mt-1">Active team muster</p>
          </Card>
        )}

        {workshopEnabled && (
          <Link href="/workshop">
            <Card className="p-4 rounded-xl border border-orange-500/30 bg-orange-50/30 dark:bg-orange-950/20 shadow-2xs cursor-pointer hover:border-orange-500/60 transition-colors">
              <div className="flex items-center justify-between text-muted-foreground mb-1">
                <span className="text-[11px] font-medium uppercase tracking-wider">{terminology?.workshopLabel || "Workshop Floor"}</span>
                <Factory className="w-4 h-4 text-orange-600" />
              </div>
              <div className="text-base font-extrabold text-orange-700 dark:text-orange-300 flex items-center gap-1">
                Production Queue <ArrowUpRight className="w-4 h-4" />
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">BOM, WIP &amp; dispatch</p>
            </Card>
          </Link>
        )}

        <Card className={`p-4 rounded-xl border shadow-2xs ${pendingApprovalsCount > 0 ? "border-amber-400/40 bg-amber-50/30 dark:bg-amber-950/20" : "bg-card"}`}>
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-[11px] font-medium uppercase tracking-wider">Action Items</span>
            <AlertTriangle className={`w-4 h-4 ${pendingApprovalsCount > 0 ? "text-amber-500" : "text-muted-foreground"}`} />
          </div>
          <div className={`text-xl font-extrabold font-mono ${pendingApprovalsCount > 0 ? "text-amber-600" : "text-foreground"}`}>
            {pendingApprovalsCount} Pending
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            {pendingApprovalsCount > 0 ? "Approvals waiting" : "All cleared"}
          </p>
        </Card>
      </div>

      {/* ── 2. Portfolio Value vs Spend & Overheads Comparison ── */}
      {financeEnabled && Array.isArray((summary as any)?.financials?.projectComparisons) && (summary as any).financials.projectComparisons.length > 0 && (
        <PortfolioFinancialComparisonCard
          comparisons={(summary as any).financials.projectComparisons}
        />
      )}

      {/* ── 3. Operational Execution & Growth Columns ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Active Sites & Pipeline (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Active Projects Execution Matrix */}
          <Card className="border shadow-sm">
            <CardHeader className="p-4 sm:p-5 pb-3 border-b flex flex-row items-center justify-between">
              <div className="flex items-center gap-2">
                <Briefcase className="w-5 h-5 text-purple-600" />
                <div>
                  <CardTitle className="text-base sm:text-lg font-bold">Active {projectTermPlural} ({getDomainSubtitle(domainKey)})</CardTitle>
                  <CardDescription className="text-xs">Physical completion &amp; delivery status across live {projectTermPlural.toLowerCase()}</CardDescription>
                </div>
              </div>
              <Link href="/projects">
                <Button variant="outline" size="sm" className="h-8 text-xs gap-1">
                  <span>View All</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
            </CardHeader>
            <CardContent className="p-4 sm:p-5 space-y-3">
              {activeProjects.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                  No active projects currently provisioned.
                </div>
              ) : (
                <div className="space-y-3">
                  {activeProjects.map((p: any) => (
                    <div key={p.id} className="p-4 rounded-xl border bg-card hover:border-purple-500/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-foreground truncate">{p.name}</span>
                          <Badge variant="outline" className="text-[10px] uppercase font-bold text-purple-700 bg-purple-50 border-purple-200 capitalize">
                            {p.status}
                          </Badge>
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-muted-foreground" /> {p.location || "Site"}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-1">
                          Client: <strong className="text-foreground">{p.clientName || "Direct"}</strong>
                        </p>
                        <div className="mt-2 space-y-1">
                          <div className="flex justify-between text-xs text-muted-foreground">
                            <span>Work Progress</span>
                            <span className="font-bold text-foreground font-mono">{p.progress ?? 0}%</span>
                          </div>
                          <Progress value={p.progress ?? 0} className="h-2" />
                        </div>
                      </div>

                      <div className="flex items-center gap-4 shrink-0 sm:self-center">
                        <div className="text-right">
                          <span className="text-[11px] text-muted-foreground block">Project Value</span>
                          <span className="text-sm font-bold text-foreground font-mono">{inr(Number(p.budget || 0))}</span>
                        </div>
                        <Link href={`/projects/${p.id}`}>
                          <Button size="sm" variant="outline" className="h-8 text-xs gap-1">
                            <span>Dossier</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </Button>
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Lead Pipeline & Funnel Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {leadsEnabled && (
              <Card className="border shadow-sm">
                <CardHeader className="p-4 pb-2 border-b">
                  <CardTitle className="text-sm font-bold flex items-center gap-2">
                    <Target className="w-4 h-4 text-indigo-500" /> {terminology?.boqLabel ? `${terminology.boqLabel} & Lead Pipeline` : "Pre-Construction Pipeline"}
                  </CardTitle>
                  <CardDescription className="text-xs">Deal values aggregated by stage</CardDescription>
                </CardHeader>
                <CardContent className="p-4">
                  <div className="h-[220px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={Array.isArray(summary?.leadFunnel) ? summary.leadFunnel : []} layout="vertical" margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal vertical={false} stroke="hsl(var(--border))" />
                        <XAxis type="number" tickFormatter={lakh} />
                        <YAxis dataKey="stage" type="category" width={80} tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(v: number) => inr(v)} contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))" }} />
                        <Bar dataKey="value" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>
            )}

            <Card className={`border shadow-sm ${!leadsEnabled ? "md:col-span-2" : ""}`}>
              <CardHeader className="p-4 pb-2 border-b">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <PieChart className="w-4 h-4 text-purple-500" /> Project Status Distribution
                </CardTitle>
                <CardDescription className="text-xs">Active portfolio lifecycle split</CardDescription>
              </CardHeader>
              <CardContent className="p-4">
                <div className="h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={Array.isArray(summary?.projectsByStatus) ? summary.projectsByStatus : []}
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={80}
                        paddingAngle={3}
                        dataKey="count"
                        nameKey="status"
                        label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                        labelLine={false}
                      >
                        {(Array.isArray(summary?.projectsByStatus) ? summary.projectsByStatus : []).map((_, i) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))" }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Right Column: Governance, Risk & Live Feed (4 cols) */}
        <div className="lg:col-span-4 space-y-6">
          {/* Executive Action Radar */}
          <Card className="border shadow-sm">
            <CardHeader className="p-4 pb-2 border-b">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-purple-600" /> Governance & Risk Radar
              </CardTitle>
              <CardDescription className="text-xs">Cross-department alerts requiring executive attention</CardDescription>
            </CardHeader>
            <CardContent className="p-4 space-y-2.5">
              <Link href="/projects">
                <div className="p-3 rounded-xl border bg-card hover:bg-muted/40 transition-colors flex items-center justify-between cursor-pointer">
                  <div className="flex items-center gap-2.5">
                    <span className="p-2 rounded-lg bg-amber-500/10 text-amber-600">
                      <Clock className="w-4 h-4" />
                    </span>
                    <div>
                      <p className="text-xs font-bold text-foreground">Field DPR & PO Approvals</p>
                      <p className="text-[11px] text-muted-foreground">Action required by Project Managers</p>
                    </div>
                  </div>
                  <Badge variant={pendingApprovalsCount > 0 ? "destructive" : "secondary"} className="font-mono text-xs">
                    {pendingApprovalsCount}
                  </Badge>
                </div>
              </Link>

              <Link href="/finance/ar">
                <div className="p-3 rounded-xl border bg-card hover:bg-muted/40 transition-colors flex items-center justify-between cursor-pointer">
                  <div className="flex items-center gap-2.5">
                    <span className="p-2 rounded-lg bg-rose-500/10 text-rose-600">
                      <Receipt className="w-4 h-4" />
                    </span>
                    <div>
                      <p className="text-xs font-bold text-foreground">Overdue Client Invoices</p>
                      <p className="text-[11px] text-muted-foreground">Recovery follow-up queue</p>
                    </div>
                  </div>
                  <Badge variant={overdueInvoices > 0 ? "destructive" : "secondary"} className="font-mono text-xs">
                    {overdueInvoices}
                  </Badge>
                </div>
              </Link>

              <Link href="/procurement/stock">
                <div className="p-3 rounded-xl border bg-card hover:bg-muted/40 transition-colors flex items-center justify-between cursor-pointer">
                  <div className="flex items-center gap-2.5">
                    <span className="p-2 rounded-lg bg-red-500/10 text-red-600">
                      <ShoppingCart className="w-4 h-4" />
                    </span>
                    <div>
                      <p className="text-xs font-bold text-foreground">Low Stock Materials</p>
                      <p className="text-[11px] text-muted-foreground">Below buffer reorder threshold</p>
                    </div>
                  </div>
                  <Badge variant={lowStockCount > 0 ? "destructive" : "secondary"} className="font-mono text-xs">
                    {lowStockCount}
                  </Badge>
                </div>
              </Link>
            </CardContent>
          </Card>

          {/* Activity Feed */}
          <ActivityFeed activity={activity} />
        </div>
      </div>

      {/* Live Cross-Role SLA & Performance Telemetry */}
      <RealtimePerformancePanel />
    </div>
  );
}

export default function Dashboard() {
  const { data: user } = useGetCurrentUser();
  const { domainKey, isModuleEnabled, terminology } = useTenantConfig();
  const tenantName = (user as any)?.tenantName as string | undefined;
  const isPlatformConsoleMode = Boolean((user as any)?.isSuperAdmin && !(user as any)?.previewTenant);
  const {
    data: summary,
    isLoading: isLoadingSummary,
    isError: isErrorSummary,
    error: summaryError,
    refetch: refetchSummary,
  } = useGetDashboardSummary();
  const {
    data: activity,
    isLoading: isLoadingActivity,
    isError: isErrorActivity,
    error: activityError,
    refetch: refetchActivity,
  } = useGetRecentActivity();

  if (isPlatformConsoleMode) {
    return <SaasOverviewHub />;
  }

  const role = (user?.activeRole as string) ?? "viewer";
  const isAdminOrPreview = role === "admin" || (role === "super_admin" && !isPlatformConsoleMode);

  const titleMap: Record<string, { title: string; subtitle: string }> = {
    admin: { title: "Executive Dashboard", subtitle: "Full operations command center & multi-role field controls." },
    project_manager: { title: "PM Command Hub", subtitle: "Project portfolio, health metrics, and pending approvals." },
    sales_manager: { title: "Sales Dashboard", subtitle: "Lead pipeline, funnel health, and conversion metrics." },
    engineer: { title: "Site Engineer Hub", subtitle: "1-tap DPR, daily work plan, site drawings, and attendance." },
    qa_engineer: { title: "QA / QC Inspection Hub", subtitle: "Quality ITP checklists, stage hold-point gates, and NCR closure." },
    supervisor: { title: "Foreman Field Hub", subtitle: "1-tap gang headcount muster, trade work log, and defect snaps." },
    storekeeper: { title: "Storekeeper Hub", subtitle: "Goods receipt (GRN), site store issues, and stock levels." },
    subcontractor: { title: "Subcontractor Portal", subtitle: "Assigned work packages, joint measurement claims, and RA bills." },
    accountant: { title: "Finance Dashboard", subtitle: "Budget utilisation, invoicing, and collections." },
    procurement_officer: { title: "Procurement Dashboard", subtitle: "Purchase orders, material requests, and stock alerts." },
    viewer: { title: "Overview", subtitle: "Read-only snapshot of operations." },
  };

  const { title, subtitle } =
    titleMap[role] ??
    (role.includes("project_manager") ? titleMap.project_manager! : titleMap.viewer!);

  if (isLoadingSummary || isLoadingActivity) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          <p className="text-muted-foreground">Loading dashboard…</p>
        </div>
      </div>
    );
  }

  if (isErrorSummary || isErrorActivity) {
    return (
      <Card className="border-destructive/40 max-w-lg mx-auto my-8">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive text-base">
            <AlertTriangle className="h-5 w-5" /> Unable to Load Dashboard
          </CardTitle>
          <CardDescription>
            {formatFriendlyErrorMessage(summaryError || activityError, "We couldn't load your latest workspace summary. Please try again.")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            size="sm"
            onClick={() => {
              void refetchSummary();
              void refetchActivity();
            }}
          >
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!summary || !activity) return null;

  const userExt = user as any;

  return (
    <div className="space-y-6 w-full animate-in fade-in duration-500 pb-10">
      {isAdminOrPreview && (
        <>
          {/* Personalized Executive Command Strip */}
          <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-r from-slate-900 via-slate-800 to-purple-950 text-white p-5 sm:p-6 shadow-md border-slate-800">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold uppercase tracking-wider text-purple-400 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" />
                    {tenantName || "Executive Workspace"}
                  </span>
                  <Badge variant="outline" className="text-[10px] border-purple-400/40 text-purple-200 bg-purple-500/15">
                    {getDomainSubtitle(domainKey)}
                  </Badge>
                  <span className="text-slate-500">•</span>
                  <span className="text-xs text-slate-300">
                    {format(new Date(), "EEEE, MMMM d, yyyy")}
                  </span>
                </div>
                <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
                  Welcome back, {user?.name?.split(" ")[0] || "Director"}!
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
                  Domain-tailored operations command center for {getDomainSubtitle(domainKey)}. Monitor active{" "}
                  {(terminology?.projectLabel || "project").toLowerCase()}s, approvals, and enabled workflows.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start md:self-center">
                {isModuleEnabled("leads") && (
                  <Link href="/leads">
                    <Button size="sm" variant="outline" className="bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700 gap-1.5 text-xs h-9">
                      <FileCheck className="h-3.5 w-3.5 text-purple-400" />
                      New Lead
                    </Button>
                  </Link>
                )}
                {isModuleEnabled("workshop_production") && (
                  <Link href="/workshop">
                    <Button size="sm" variant="outline" className="bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700 gap-1.5 text-xs h-9">
                      <Factory className="h-3.5 w-3.5 text-orange-400" />
                      {terminology?.workshopLabel || "Workshop Floor"}
                    </Button>
                  </Link>
                )}
                {isModuleEnabled("finance") && (
                  <Link href="/finance/ar">
                    <Button size="sm" variant="outline" className="bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700 gap-1.5 text-xs h-9">
                      <Receipt className="h-3.5 w-3.5 text-amber-400" />
                      Client Billing
                    </Button>
                  </Link>
                )}
                <Link href="/settings">
                  <Button size="sm" className="bg-purple-600 hover:bg-purple-700 text-white gap-1.5 text-xs h-9">
                    <Settings className="h-3.5 w-3.5" />
                    System Settings
                  </Button>
                </Link>
              </div>
            </div>
          </div>

          <Tabs defaultValue="executive" className="space-y-4">
            <TabsList className="bg-muted/70 p-1 rounded-xl border border-border/80 flex-wrap h-auto gap-1">
              <TabsTrigger value="executive" className="gap-1.5 text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5" /> Executive Command
              </TabsTrigger>
              {isModuleEnabled("projects") && (
                <TabsTrigger value="pm_hub" className="gap-1.5 text-xs font-bold">
                  <Briefcase className="w-3.5 h-3.5 text-blue-600" /> PM Portfolio
                </TabsTrigger>
              )}
              {isModuleEnabled("finance") && (
                <TabsTrigger value="finance_hub" className="gap-1.5 text-xs font-bold">
                  <Receipt className="w-3.5 h-3.5 text-amber-600" /> Finance (AR/AP)
                </TabsTrigger>
              )}
              {isModuleEnabled("procurement") && (
                <TabsTrigger value="procurement_hub" className="gap-1.5 text-xs font-bold">
                  <ShoppingCart className="w-3.5 h-3.5 text-teal-600" /> Procurement
                </TabsTrigger>
              )}
              {isModuleEnabled("leads") && (
                <TabsTrigger value="sales_hub" className="gap-1.5 text-xs font-bold">
                  <Target className="w-3.5 h-3.5 text-indigo-600" /> Sales Funnel
                </TabsTrigger>
              )}
              {isModuleEnabled("dpr") && (
                <TabsTrigger value="field_ops" className="gap-1.5 text-xs font-bold">
                  <HardHat className="w-3.5 h-3.5 text-emerald-600" /> Site Engineer
                </TabsTrigger>
              )}
              {isModuleEnabled("quality") && (
                <TabsTrigger value="qa_hub" className="gap-1.5 text-xs font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5 text-rose-600" /> QA / QC
                </TabsTrigger>
              )}
              {isModuleEnabled("workforce") && (
                <TabsTrigger value="supervisor_hub" className="gap-1.5 text-xs font-bold">
                  <Users className="w-3.5 h-3.5 text-amber-600" /> Supervisor
                </TabsTrigger>
              )}
              {isModuleEnabled("procurement") && (
                <TabsTrigger value="storekeeper_hub" className="gap-1.5 text-xs font-bold">
                  <Warehouse className="w-3.5 h-3.5 text-indigo-600" /> Storekeeper
                </TabsTrigger>
              )}
              {isModuleEnabled("finance") && (
                <TabsTrigger value="subcontractor_hub" className="gap-1.5 text-xs font-bold">
                  <CheckSquare className="w-3.5 h-3.5 text-orange-600" /> Subcontractor
                </TabsTrigger>
              )}
              <TabsTrigger value="viewer_hub" className="gap-1.5 text-xs font-bold">
                <Eye className="w-3.5 h-3.5 text-slate-400" /> Client Oversight
              </TabsTrigger>
            </TabsList>

            <TabsContent value="executive" className="space-y-6">
              <ExecutiveCommandHub summary={summary} activity={activity} />
            </TabsContent>
            <TabsContent value="pm_hub">
              <PMCommandHub />
            </TabsContent>
            <TabsContent value="finance_hub">
              <AccountantCommandHub />
            </TabsContent>
            <TabsContent value="procurement_hub">
              <ProcurementCommandHub />
            </TabsContent>
            <TabsContent value="sales_hub">
              <SalesCommandHub />
            </TabsContent>
            <TabsContent value="field_ops">
              <EngineerFieldHub />
            </TabsContent>
            <TabsContent value="qa_hub">
              <QAEngineerHub />
            </TabsContent>
            <TabsContent value="supervisor_hub">
              <SupervisorFieldHub />
            </TabsContent>
            <TabsContent value="storekeeper_hub">
              <StorekeeperFieldHub />
            </TabsContent>
            <TabsContent value="subcontractor_hub">
              <SubcontractorPortalHub />
            </TabsContent>
            <TabsContent value="viewer_hub">
              <ViewerCommandHub />
            </TabsContent>
          </Tabs>
        </>
      )}

      {(role === "project_manager" || role.includes("project_manager")) && <PMCommandHub />}
      {role === "engineer" && <EngineerFieldHub />}
      {role === "qa_engineer" && <QAEngineerHub />}
      {role === "supervisor" && <SupervisorFieldHub />}
      {role === "storekeeper" && <StorekeeperFieldHub />}
      {role === "subcontractor" && <SubcontractorPortalHub />}
      {role === "accountant" && <AccountantCommandHub />}
      {role === "sales_manager" && <SalesCommandHub />}
      {role === "procurement_officer" && <ProcurementCommandHub />}
      {role === "viewer" && <ViewerCommandHub />}
      {!isAdminOrPreview &&
        role !== "super_admin" &&
        !role.includes("project_manager") &&
        ![
          "engineer",
          "qa_engineer",
          "supervisor",
          "storekeeper",
          "subcontractor",
          "accountant",
          "sales_manager",
          "procurement_officer",
          "viewer",
        ].includes(role) && (
          <div className="space-y-4">
            <Card className="border shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg font-bold capitalize">
                  {role.replace(/_/g, " ")} Workspace ({getDomainSubtitle(domainKey)})
                </CardTitle>
                <CardDescription className="text-xs">
                  Quick entry points enabled for your assigned permissions and subscription modules.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { href: "/projects", label: terminology?.projectLabel || "Projects", mod: "projects", perms: ["projects:view", "projects:manage"], icon: Briefcase },
                  { href: "/tasks", label: "Tasks & Operations", mod: "tasks", perms: ["tasks:manage", "approvals:manage"], icon: CheckSquare },
                  { href: "/workshop", label: terminology?.workshopLabel || "Workshop Floor", mod: "workshop_production", perms: ["workshop:view", "workshop:manage"], icon: Factory },
                  { href: "/leads", label: "Leads & Estimates", mod: "leads", perms: ["leads:view", "leads:create", "boq:manage"], icon: Target },
                  { href: "/procurement", label: "Procurement & Stock", mod: "procurement", perms: ["procurement:requests", "procurement:po", "stock:view"], icon: ShoppingCart },
                  { href: "/finance", label: "Finance & Billing", mod: "finance", perms: ["finance:ar_view", "finance:ap_view", "finance:petty_cash"], icon: Receipt },
                  { href: "/communications", label: "Communications", mod: "communications", perms: ["communications:post", "projects:view"], icon: MessageSquare },
                  { href: "/documents", label: "Documents & Drawings", mod: "documents", perms: ["drawings:manage", "projects:view"], icon: FileCheck },
                ]
                  .filter((c) => isModuleEnabled(c.mod) && hasUserPermission(user, c.perms))
                  .map((card) => {
                    const Icon = card.icon;
                    return (
                      <Link key={card.href} href={card.href}>
                        <Card className="p-4 hover:border-primary/50 transition-colors cursor-pointer flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <Icon className="w-4 h-4 text-primary" />
                            <span className="text-sm font-semibold">{card.label}</span>
                          </div>
                          <ArrowUpRight className="w-4 h-4 text-muted-foreground" />
                        </Card>
                      </Link>
                    );
                  })}
              </CardContent>
            </Card>
            <ActivityFeed activity={activity} />
          </div>
        )}
    </div>
  );
}
