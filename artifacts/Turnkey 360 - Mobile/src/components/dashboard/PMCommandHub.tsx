import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import {
  useListProjects,
  useGetDashboardSummary,
  useGetCurrentUser,
} from "@workspace/api-client-react";
import {
  Briefcase,
  HardHat,
  ShieldCheck,
  CheckCircle2,
  Banknote,
  ShoppingCart,
  Receipt,
  FileCheck,
  Users,
  RotateCcw,
  ChevronRight,
  Layers,
} from "lucide-react";
import { format } from "date-fns";
import { formatMoney } from "@/lib/currency";
import { RealtimePerformancePanel } from "@/components/performance/RealtimePerformancePanel";
import { PortfolioFinancialComparisonCard } from "@/components/projects/ProjectReviewPanels";
import { DprRegisterPanel } from "@/components/field/DprRegisterPanel";
import { MobileApprovalCard } from "@/components/mobile/MobileApprovalCard";
import { mapApprovalsSummaryToItems } from "@/components/mobile/MobileApprovalDetailDialog";
import { invalidateWorkflowQueries } from "@/lib/queryInvalidation";
import { parseJsonResponseSafely } from "@/lib/authFetch";
import { useTenantConfig } from "@/hooks/useTenantConfig";

const INR = (v: number) => formatMoney(v);

export function PMCommandHub() {
  const queryClient = useQueryClient();
  const { terminology, isModuleEnabled } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const projectLabel = terminology.projectLabel || "Project";
  const dprLabel = terminology.dprLabel || "DPR";
  const materialLabel = terminology.materialLabel || "Material Requests";
  const dprEnabled = isModuleEnabled("dpr");
  const tasksEnabled = isModuleEnabled("tasks");
  const procurementEnabled = isModuleEnabled("procurement");
  const financeEnabled = isModuleEnabled("finance");
  const { data: user } = useGetCurrentUser();
  const { data: projects, isLoading: loadingProjects } = useListProjects();
  const { data: summary } = useGetDashboardSummary();

  // Query Approvals Summary
  const { data: approvals, isLoading: loadingApprovals, refetch: refetchApprovals } = useQuery({
    queryKey: ["approvals_summary"],
    queryFn: async () => {
      const res = await fetch("/api/approvals/summary", { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // Query Team Deployment
  const { data: teamAttendance, isLoading: loadingTeam, refetch: refetchTeam } = useQuery({
    queryKey: ["attendance_team"],
    queryFn: async () => {
      const res = await fetch("/api/attendance/team", { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  const mappedApprovals = mapApprovalsSummaryToItems(approvals, {
    projectLabel,
    formatMoney: INR,
  }).filter((item) => {
    if (item.type === "dpr") return dprEnabled;
    if (item.type === "task_review") return tasksEnabled;
    if (item.type === "material_request") return procurementEnabled;
    if (["expense", "ra_bill", "variation_order", "measurement_book"].includes(item.type)) return financeEnabled;
    return true;
  });
  const dprApprovalItems = mappedApprovals.filter((i) => i.type === "dpr");
  const taskReviewItems = mappedApprovals.filter((i) => i.type === "task_review");
  const mrApprovalItems = mappedApprovals.filter((i) => i.type === "material_request");
  const expenseApprovalItems = mappedApprovals.filter((i) => i.type === "expense");
  const raBillApprovalItems = mappedApprovals.filter((i) => i.type === "ra_bill");
  const voApprovalItems = mappedApprovals.filter((i) => i.type === "variation_order");
  const mbApprovalItems = mappedApprovals.filter((i) => i.type === "measurement_book");

  const activeProjects = (projects || []).filter((p) => p.status !== "archived" && p.status !== "handover");
  const totalApprovalsCount = mappedApprovals.length;

  return (
    <div className="space-y-6 w-full pb-10">
      {/* ── 1. Portfolio Command Banner ── */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white rounded-2xl p-5 sm:p-6 border border-slate-800 shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-primary/20 text-primary border border-primary/30">
                <Briefcase className="w-5 h-5" />
              </span>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                Project Portfolio & Governance
              </h1>
              <Badge variant="outline" className="text-xs bg-indigo-500/20 text-indigo-200 border-indigo-400/30">
                PM Command Center
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-slate-300">
              Manage multi-site execution, review engineer DPRs, approve material requisitions, and audit field claims.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <Link href="/projects">
              <Button size="sm" className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl gap-1.5 cursor-pointer shadow-sm">
                <Briefcase className="w-4 h-4" /> All {projectLabel}s
              </Button>
            </Link>
          </div>
        </div>

        {/* Portfolio Stats Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-700/60 text-xs">
          <div>
            <span className="text-slate-400 block text-[11px]">Active {siteLabel}s</span>
            <span className="text-xl sm:text-2xl font-extrabold text-white font-mono">
              {activeProjects.length}
            </span>
          </div>

          <div>
            <span className="text-slate-400 block text-[11px]">Total Portfolio Budget</span>
            <span className="text-lg sm:text-xl font-bold text-white font-mono">
              {INR(summary?.financials?.totalBudget || 0)}
            </span>
          </div>

          <div>
            <span className="text-slate-400 block text-[11px]">Pending Approvals</span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className={`text-xl sm:text-2xl font-extrabold font-mono ${totalApprovalsCount > 0 ? "text-amber-400" : "text-emerald-400"}`}>
                {totalApprovalsCount}
              </span>
              {totalApprovalsCount > 0 && (
                <Badge variant="outline" className="text-[10px] bg-amber-500/20 text-amber-300 border-amber-500/40">
                  Action Required
                </Badge>
              )}
            </div>
          </div>

          <div>
            <span className="text-slate-400 block text-[11px]">Invoiced to Clients</span>
            <span className="text-lg sm:text-xl font-bold text-emerald-400 font-mono">
              {INR(summary?.financials?.totalInvoiced || 0)}
            </span>
          </div>
        </div>
      </div>

      {/* ── 2. Consolidated Approvals Centre ── */}
      <Card className="border shadow-sm">
        <CardHeader className="p-4 sm:p-5 pb-3 border-b">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-primary" />
              <div>
                <CardTitle className="text-base sm:text-lg font-bold">
                  Consolidated Approval Centre
                </CardTitle>
                <CardDescription className="text-xs">
                  Review field evidence, workforce logs, and expense claims before endorsing
                </CardDescription>
              </div>
            </div>

            <Badge variant="secondary" className="font-mono text-xs font-bold px-2 py-0.5 self-start sm:self-auto">
              {totalApprovalsCount} Items Awaiting Review
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-5">
          <Tabs defaultValue={dprEnabled ? "dprs" : procurementEnabled ? "materials" : "expenses"} className="space-y-4">
            <TabsList className="bg-muted/70 p-1 rounded-xl border border-border/80 flex-wrap h-auto gap-1">
              {dprEnabled && (
                <TabsTrigger value="dprs" className="gap-1.5 text-xs font-bold">
                  <HardHat className="w-3.5 h-3.5" /> {siteLabel} {dprLabel}
                  <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 font-mono">
                    {dprApprovalItems.length}
                  </Badge>
                </TabsTrigger>
              )}

              {tasksEnabled && (
                <TabsTrigger value="tasks_review" className="gap-1.5 text-xs font-bold">
                  <FileCheck className="w-3.5 h-3.5" /> Task Review
                  <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 font-mono">
                    {taskReviewItems.length}
                  </Badge>
                </TabsTrigger>
              )}

              {procurementEnabled && (
                <TabsTrigger value="materials" className="gap-1.5 text-xs font-bold">
                  <ShoppingCart className="w-3.5 h-3.5" /> {materialLabel}
                  <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 font-mono">
                    {mrApprovalItems.length}
                  </Badge>
                </TabsTrigger>
              )}

              {financeEnabled && (
                <>
                  <TabsTrigger value="expenses" className="gap-1.5 text-xs font-bold">
                    <Banknote className="w-3.5 h-3.5" /> {siteLabel} Float Claims
                    <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 font-mono">
                      {expenseApprovalItems.length}
                    </Badge>
                  </TabsTrigger>

                  <TabsTrigger value="rabills" className="gap-1.5 text-xs font-bold">
                    <Receipt className="w-3.5 h-3.5" /> Client RA Bills
                    <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 font-mono">
                      {raBillApprovalItems.length}
                    </Badge>
                  </TabsTrigger>

                  <TabsTrigger value="variations" className="gap-1.5 text-xs font-bold">
                    <Layers className="w-3.5 h-3.5" /> Variations
                    <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 font-mono">
                      {voApprovalItems.length}
                    </Badge>
                  </TabsTrigger>

                  <TabsTrigger value="measurement_books" className="gap-1.5 text-xs font-bold">
                    <FileCheck className="w-3.5 h-3.5" /> MBs
                    <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 font-mono">
                      {mbApprovalItems.length}
                    </Badge>
                  </TabsTrigger>
                </>
              )}

              {dprEnabled && (
                <TabsTrigger value="dpr_history" className="gap-1.5 text-xs font-bold">
                  <FileCheck className="w-3.5 h-3.5" /> All {siteLabel} Logs
                </TabsTrigger>
              )}
            </TabsList>

            {[
              { value: "dprs", items: dprApprovalItems, emptyTitle: "All Site DPRs are Reviewed!", emptyDesc: "No pending progress reports requiring endorsement." },
              { value: "tasks_review", items: taskReviewItems, emptyTitle: "No Tasks Awaiting Review", emptyDesc: "Field tasks submitted for sign-off will appear here." },
              { value: "materials", items: mrApprovalItems, emptyTitle: "No Pending Material Requests", emptyDesc: "All requisitions are cleared." },
              { value: "expenses", items: expenseApprovalItems, emptyTitle: "No Pending Expense Claims", emptyDesc: "All site float vouchers are processed." },
              { value: "rabills", items: raBillApprovalItems, emptyTitle: "No Pending RA Measurement Bills", emptyDesc: "All client bills are processed." },
              { value: "variations", items: voApprovalItems, emptyTitle: "No Pending Variation Orders", emptyDesc: "All scope changes are reviewed." },
              { value: "measurement_books", items: mbApprovalItems, emptyTitle: "No Pending Measurement Books", emptyDesc: "All subcontractor MBs are verified." },
            ].map((tab) => (
              <TabsContent key={tab.value} value={tab.value} className="pt-1">
                {tab.items.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {tab.items.map((item) => (
                      <MobileApprovalCard
                        key={`${item.type}-${item.id}`}
                        item={item}
                        onActionComplete={(pid) => {
                          refetchApprovals();
                          void invalidateWorkflowQueries(queryClient, pid ?? item.projectId);
                        }}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground space-y-1 border rounded-xl bg-muted/10">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                    <p className="text-sm font-semibold">{tab.emptyTitle}</p>
                    <p className="text-xs">{tab.emptyDesc}</p>
                  </div>
                )}
              </TabsContent>
            ))}

            {/* TAB 5: Cross-Project Site DPR Register */}
            <TabsContent value="dpr_history" className="pt-1">
              <DprRegisterPanel />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {/* ── 3. Engineer Deployment & Attendance Visibility ── */}
      <Card className="border shadow-sm">
        <CardHeader className="p-4 sm:p-5 pb-3 border-b">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-primary" />
              <div>
                <CardTitle className="text-base sm:text-lg font-bold">
                  Site Force Deployment & Muster
                </CardTitle>
                <CardDescription className="text-xs">
                  Real-time visibility of engineers on site, attendance timestamps, and today's DPR submissions
                </CardDescription>
              </div>
            </div>

            <Button
              size="sm"
              variant="outline"
              onClick={() => refetchTeam()}
              className="h-8 text-xs gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Refresh
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {teamAttendance && teamAttendance.length > 0 ? (
              teamAttendance.map((member: any) => (
                <div
                  key={member.userId}
                  className="p-3.5 rounded-xl border bg-card hover:bg-muted/30 transition-colors space-y-2 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-primary/20 text-primary font-bold flex items-center justify-center text-xs shrink-0">
                        {member.name.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-foreground truncate">{member.name}</h4>
                        <p className="text-[10px] text-muted-foreground capitalize">
                          {member.activeRole?.replace("_", " ") || "Site Engineer"}
                        </p>
                      </div>
                    </div>

                    <Badge
                      variant="outline"
                      className={`text-[10px] capitalize font-bold shrink-0 ${
                        member.checkedIn
                          ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                          : member.status === "full_day"
                          ? "bg-blue-50 text-blue-700 border-blue-300"
                          : member.status === "half_day"
                          ? "bg-amber-50 text-amber-700 border-amber-300"
                          : "bg-slate-100 text-slate-600 border-slate-300"
                      }`}
                    >
                      {member.dayLabel || (member.checkedIn ? "On Site" : "Not In Yet")}
                    </Badge>
                  </div>

                  <div className="space-y-1 text-[11px] pt-1 border-t text-muted-foreground">
                    <div className="flex justify-between">
                      <span>Assigned Site:</span>
                      <span className="font-semibold text-foreground truncate max-w-[130px]">
                        {member.projectName}
                      </span>
                    </div>

                    <div className="flex justify-between">
                      <span>IN → OUT:</span>
                      <span className="font-mono font-semibold text-foreground">
                        {member.checkInTime ? format(new Date(member.checkInTime), "h:mm a") : "—"}
                        {member.checkOutTime
                          ? ` → ${format(new Date(member.checkOutTime), "h:mm a")}`
                          : member.checkedIn
                          ? " → Active"
                          : ""}
                      </span>
                    </div>

                    {Number(member.hoursWorked || 0) > 0 && (
                      <div className="flex justify-between">
                        <span>Worked Hours:</span>
                        <span className="font-mono font-semibold text-foreground">
                          {member.hoursWorked} hrs ({member.dayValue ?? 0}d)
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between items-center">
                      <span>DPR Logged:</span>
                      <Badge
                        variant="secondary"
                        className={`text-[9px] px-1.5 py-0 uppercase font-bold ${
                          member.dprLoggedToday
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {member.dprLoggedToday ? "Submitted" : "Pending"}
                      </Badge>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground py-4 text-center col-span-3">
                No site engineers active in muster today.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── 4. Project Portfolio Cards & Drilldown ── */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-foreground uppercase tracking-wider">
            Active Project Sites Portfolio
          </h2>
          <Link href="/projects">
            <Button variant="ghost" size="sm" className="text-xs text-primary gap-1 cursor-pointer">
              View All Sites <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeProjects.map((p) => (
            <Card key={p.id} className="border shadow-sm hover:border-primary/40 transition-colors flex flex-col justify-between">
              <CardHeader className="p-4 pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="text-sm font-bold text-foreground truncate">
                      {p.name}
                    </CardTitle>
                    <CardDescription className="text-xs truncate">
                      {p.clientName} • {p.location || "Site"}
                    </CardDescription>
                  </div>

                  <Badge variant="outline" className="text-[10px] capitalize font-bold shrink-0">
                    {p.status.replace("_", " ")}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="p-4 pt-2 space-y-3 flex-1 flex flex-col justify-end">
                {/* Progress Bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-muted-foreground text-[11px]">Milestone Completion</span>
                    <span className="font-bold text-foreground">{p.progress}%</span>
                  </div>
                  <Progress value={p.progress} className="h-1.5" />
                </div>

                {/* Metrics */}
                <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t">
                  <div>
                    <span className="text-muted-foreground block text-[10px]">Project Budget</span>
                    <span className="font-bold font-mono text-foreground">
                      {p.budget ? INR(Number(p.budget)) : "N/A"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10px]">Site Float</span>
                    <span className="font-bold font-mono text-emerald-600">
                      {INR(Number((p as any).pettyCashFloat || 50000))}
                    </span>
                  </div>
                </div>

                {/* Action Link */}
                <Link href={`/projects/${p.id}`}>
                  <Button size="sm" variant="outline" className="w-full gap-1.5 text-xs h-9 rounded-xl cursor-pointer">
                    Open Project Command Hub <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      <PortfolioFinancialComparisonCard
        comparisons={(summary as any)?.financials?.projectComparisons || []}
      />

      <RealtimePerformancePanel focusRole="project_manager" />
    </div>
  );
}
