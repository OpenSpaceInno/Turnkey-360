import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Activity,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Gauge,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface RoleScorecard {
  role: string;
  label: string;
  score: number;
  status: "on_track" | "watch" | "behind";
  backlogCount: number;
  avgTurnaroundHours: number | null;
  metrics: Record<string, number | boolean | null>;
}

interface RealtimePerformanceData {
  generatedAt: string;
  activeRole: string;
  overallTeamScore: number;
  slaTargets: {
    approvalTurnaroundHours: number;
    dprDailyCompliancePercent: number;
    ncrClosureHours: number;
    rfiResponseHours: number;
    grnCycleHours: number;
  };
  bottlenecks: {
    pendingDprs: number;
    pendingMaterialRequests: number;
    pendingExpenses: number;
    pendingRaBills: number;
    pendingMeasurementBooks: number;
    pendingVariationOrders: number;
    activeVendorDiscrepancies: number;
    openClientRfis: number;
    openNcrs: number;
    totalPendingApprovals: number;
  };
  roleScorecards: RoleScorecard[];
  projectHealth: Array<{
    id: number;
    name: string;
    status: string;
    progress: number;
    taskCompletionPercent: number;
    overdueTasks: number;
    openNcrs: number;
    pendingApprovals: number;
  }>;
}

interface RealtimePerformancePanelProps {
  projectId?: number;
  focusRole?: string;
  compact?: boolean;
  title?: string;
}

const STATUS_BADGE: Record<string, string> = {
  on_track: "bg-emerald-50 text-emerald-700 border-emerald-200",
  watch: "bg-amber-50 text-amber-800 border-amber-300",
  behind: "bg-rose-50 text-rose-700 border-rose-300",
};

const METRIC_LABELS: Record<string, string> = {
  pendingDprs: "Pending DPRs",
  pendingMrs: "Pending Indents",
  pendingExpenses: "Pending Expenses",
  pendingRaBills: "Pending RA Bills",
  pendingVos: "Pending VOs",
  onTimeTaskPercent: "On-Time Tasks %",
  taskCompletionPercent: "Task Completion %",
  overdueTasks: "Overdue Tasks",
  dprsLogged: "DPRs Logged",
  mbsPendingVerify: "MBs To Verify",
  itpPassRatePercent: "ITP Pass Rate %",
  clearedHoldPoints: "Cleared Hold Points",
  totalHoldPoints: "Total Hold Points",
  openNcrs: "Open NCRs",
  todayMusterPresent: "Muster Present",
  todayMusterTotal: "Muster Roster",
  weeklySafetyBriefings: "7d TBTs",
  openSnags: "Open Snags",
  lowStockAlerts: "Low Stock Items",
  pendingTransfers: "Pending Transfers",
  deliveredPos: "Delivered POs",
  approvedMrsToProcure: "Approved MRs",
  activeRfqs: "Open RFQs",
  poPassRatePercent: "PO QC Pass %",
  totalPos: "Total POs",
  threeWayMatchRatePercent: "3-Way Match %",
  activeDiscrepancies: "AP Discrepancies",
  collectionRatePercent: "Collection Rate %",
  overdueInvoices: "Overdue Invoices",
  activeWorkOrders: "Active WOs",
  submittedMbs: "Submitted MBs",
  certifiedMbs: "Certified MBs",
  pendingFinishApprovals: "Finish Sign-offs",
  pendingVoSignoffs: "VO Sign-offs",
  openRfis: "Open RFIs",
  openDlpDefects: "Open DLP Defects",
  totalLeads: "Total Leads",
  wonLeads: "Won Deals",
  conversionRatePercent: "Win Rate %",
  pendingDiscountEscalations: "Discount Approvals",
};

export function RealtimePerformancePanel({
  projectId,
  focusRole,
  compact = false,
  title = "Real-Time Role & Approval SLA Telemetry",
}: RealtimePerformancePanelProps) {
  const { data, isLoading } = useQuery<RealtimePerformanceData>({
    queryKey: ["/api/performance/realtime", projectId ?? "all"],
    queryFn: async () => {
      const qs = projectId ? `?projectId=${projectId}` : "";
      const res = await fetch(`/api/performance/realtime${qs}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch live performance telemetry");
      return res.json();
    },
    refetchInterval: 30000,
  });

  if (isLoading || !data) {
    return (
      <Card className="border-border/80">
        <CardContent className="p-5 text-xs text-muted-foreground flex items-center gap-2">
          <Activity className="w-4 h-4 animate-pulse text-primary" />
          <span>Loading live cross-role performance &amp; SLA telemetry...</span>
        </CardContent>
      </Card>
    );
  }

  const cardsToShow =
    focusRole && focusRole !== "admin"
      ? data.roleScorecards.filter((c) => c.role === focusRole)
      : data.roleScorecards;

  const bottleneckPills = [
    { label: "DPRs", count: data.bottlenecks.pendingDprs },
    { label: "Material Requests", count: data.bottlenecks.pendingMaterialRequests },
    { label: "Site Expenses", count: data.bottlenecks.pendingExpenses },
    { label: "RA Bills", count: data.bottlenecks.pendingRaBills },
    { label: "Measurement Books", count: data.bottlenecks.pendingMeasurementBooks },
    { label: "Variation Orders", count: data.bottlenecks.pendingVariationOrders },
    { label: "AP Discrepancies", count: data.bottlenecks.activeVendorDiscrepancies },
    { label: "Open NCRs", count: data.bottlenecks.openNcrs },
    { label: "Client RFIs", count: data.bottlenecks.openClientRfis },
  ].filter((b) => b.count > 0);

  return (
    <Card className="border-border/80 shadow-xs">
      <CardHeader className={cn("pb-3", compact && "p-4 pb-2")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <Gauge className="w-4 h-4" />
            </div>
            <div>
              <CardTitle className="text-sm sm:text-base font-bold flex items-center gap-2">
                {title}
                <Badge variant="outline" className="text-[10px] font-medium bg-emerald-50 text-emerald-700 border-emerald-200">
                  Live Stream
                </Badge>
              </CardTitle>
              <CardDescription className="text-xs">
                Cross-role approval turnaround, bottleneck queues, and execution SLA scores
              </CardDescription>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="font-mono text-xs gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              Team Index: {data.overallTeamScore}/100
            </Badge>
            <Badge variant="outline" className="font-mono text-[11px]">
              SLA Target: {data.slaTargets.approvalTurnaroundHours}h
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className={cn("space-y-4", compact && "p-4 pt-2")}>
        {/* Active Bottleneck Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 border border-border/70 p-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1 mr-1">
            {bottleneckPills.length > 0 ? (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            )}
            Approval Queue:
          </span>
          {bottleneckPills.length === 0 ? (
            <span className="text-xs text-emerald-700 font-medium">All approval gates clear</span>
          ) : (
            bottleneckPills.map((b) => (
              <Badge key={b.label} variant="outline" className="text-[11px] bg-background">
                {b.label}: <strong className="ml-1 font-mono">{b.count}</strong>
              </Badge>
            ))
          )}
        </div>

        {/* Role SLA Scorecards */}
        <div
          className={cn(
            "grid gap-3",
            cardsToShow.length === 1 ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3",
          )}
        >
          {cardsToShow.map((card) => (
            <div
              key={card.role}
              className="rounded-xl border border-border/80 bg-card/80 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-foreground truncate">{card.label}</p>
                  <p className="text-[11px] text-muted-foreground flex items-center gap-2 mt-0.5">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {card.avgTurnaroundHours !== null ? `${card.avgTurnaroundHours}h avg SLA` : "Real-time tracked"}
                    </span>
                    <span>• Backlog: {card.backlogCount}</span>
                  </p>
                </div>
                <Badge variant="outline" className={cn("text-[10px] uppercase font-bold", STATUS_BADGE[card.status])}>
                  {card.score}% • {card.status.replace("_", " ")}
                </Badge>
              </div>

              <Progress value={card.score} className="h-1.5" />

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {Object.entries(card.metrics)
                  .filter(([, val]) => val !== true)
                  .map(([k, val]) => (
                    <div key={k} className="rounded-md bg-muted/40 px-2 py-1 flex items-center justify-between text-[11px]">
                      <span className="text-muted-foreground truncate">{METRIC_LABELS[k] || k}</span>
                      <span className="font-mono font-semibold text-foreground ml-1">
                        {val ?? "—"}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
