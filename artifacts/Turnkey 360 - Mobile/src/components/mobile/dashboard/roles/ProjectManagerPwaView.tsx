import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useListProjects, useListTasks } from "@workspace/api-client-react";
import { Card } from "@/components/ui/card";
import { formatMoney } from "@/lib/currency";
import { PwaKpiGrid, PwaKpiItem } from "../PwaKpiGrid";
import { MobileApprovalCard, MobileApprovalItem } from "@/components/mobile/MobileApprovalCard";
import { mapApprovalsSummaryToItems } from "@/components/mobile/MobileApprovalDetailDialog";
import { invalidateWorkflowQueries } from "@/lib/queryInvalidation";
import { NoProjectAssignedCard } from "@/components/mobile/NoProjectAssignedCard";
import { parseJsonResponseSafely } from "@/lib/authFetch";
import { MobileTeamAttendanceSection } from "@/components/mobile/MobileTeamAttendanceSection";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { Link, useLocation } from "wouter";
import {
  Briefcase,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowUpRight,
  DollarSign,
} from "lucide-react";

const inr = (v: number) => formatMoney(v);

interface ProjectManagerPwaViewProps {
  user: any;
  activeProject: any;
  onOpenProjectSheet: () => void;
}

export function ProjectManagerPwaView({
  activeProject,
  onOpenProjectSheet,
}: ProjectManagerPwaViewProps) {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { terminology, isModuleEnabled } = useTenantConfig();
  const projectLabel = terminology.projectLabel || "Project";
  const siteLabel = terminology.siteLabel || "Site";
  const dprLabel = terminology.dprLabel || "DPR";
  const dprEnabled = isModuleEnabled("dpr");
  const tasksEnabled = isModuleEnabled("tasks");
  const procurementEnabled = isModuleEnabled("procurement");
  const financeEnabled = isModuleEnabled("finance");
  const workforceEnabled = isModuleEnabled("workforce");

  const { data: projectsRaw } = useListProjects();
  const { data: tasksRaw } = useListTasks();
  const projects = Array.isArray(projectsRaw) ? projectsRaw : [];
  const tasks = Array.isArray(tasksRaw) ? tasksRaw : [];

  const {
    data: approvals,
    refetch: refetchApprovals,
  } = useQuery({
    queryKey: ["approvals_summary"],
    queryFn: async () => {
      const res = await fetch("/api/approvals/summary", { credentials: "include" });
      if (!res.ok) return null;
      return parseJsonResponseSafely(res);
    },
  });

  // Pending items counts (module-gated for all domains)
  const dprs = dprEnabled && Array.isArray(approvals?.dprs) ? approvals.dprs : [];
  const tasksAwaitingReview =
    tasksEnabled && Array.isArray(approvals?.tasksAwaitingReview) ? approvals.tasksAwaitingReview : [];
  const materialRequests = procurementEnabled && Array.isArray(approvals?.materialRequests) ? approvals.materialRequests : [];
  const expenses = financeEnabled && Array.isArray(approvals?.expenses) ? approvals.expenses : [];
  const raBills = financeEnabled && Array.isArray(approvals?.raBills) ? approvals.raBills : [];
  const variationOrders = financeEnabled && Array.isArray(approvals?.variationOrders) ? approvals.variationOrders : [];
  const measurementBooks = financeEnabled && Array.isArray(approvals?.measurementBooks) ? approvals.measurementBooks : [];
  const pendingApprovalsCount =
    dprs.length +
    tasksAwaitingReview.length +
    materialRequests.length +
    expenses.length +
    raBills.length +
    variationOrders.length +
    measurementBooks.length;

  // Project health analytics
  const activeProjects = (projects || []).filter((p: any) => p.status !== "archived");
  const delayedProjects = activeProjects.filter((p: any) => (p.progress ?? 0) < 40);

  // 1. KPI Cards (Section B)
  const kpiItems: PwaKpiItem[] = [
    {
      id: "active-sites",
      title: "My Projects",
      value: `${activeProjects.length}`,
      sub: `${activeProjects.length - delayedProjects.length} on track`,
      icon: Briefcase,
      onClick: () => setLocation("/projects"),
    },
    {
      id: "pending-approvals",
      title: "Needs Approval",
      value: `${pendingApprovalsCount}`,
      sub: `${dprs.length} DPRs • ${materialRequests.length} MRs`,
      variant: pendingApprovalsCount > 0 ? "danger" : "success",
      icon: Clock,
      onClick: () => setLocation("/approvals"),
    },
    {
      id: "open-tasks",
      title: "Open Tasks",
      value: `${tasks.filter((t: any) => t.status !== "completed").length}`,
      sub: "Tap to manage tasks",
      variant: delayedProjects.length > 0 ? "warning" : "info",
      icon: AlertTriangle,
      onClick: () => setLocation("/approvals"),
    },
    ...(financeEnabled
      ? [
          {
            id: "commercials",
            title: `${terminology.projectLabel || "Project"} Budget`,
            value: inr(Number(activeProject?.budget || 0)),
            sub: `Spent: ${inr(Number(activeProject?.spent ?? activeProject?.actualSpend ?? activeProject?.totalActual ?? 0))}`,
            variant: "info" as const,
            icon: DollarSign,
            onClick: () => setLocation("/finance"),
          },
        ]
      : []),
  ];

  // 2. Action Required (Section C: Approval Queue with full Detail View & Approve/Reject controls)
  const approvalCards: MobileApprovalItem[] = mapApprovalsSummaryToItems(
    {
      dprs,
      tasksAwaitingReview,
      materialRequests,
      expenses,
      raBills,
      variationOrders,
      measurementBooks,
    },
    {
      projectLabel,
      formatMoney: inr,
    },
  );

  if (projects.length === 0) {
    return (
      <NoProjectAssignedCard
        roleLabel="your Project Manager account"
        onCheckStatus={onOpenProjectSheet}
        secondaryActionLabel="Notifications"
        secondaryActionHref="/notifications"
      />
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Compact Active Project Link Banner */}
      <Card
        onClick={() => activeProject?.id && setLocation(`/projects/${activeProject.id}`)}
        className="rounded-2xl border-slate-800 bg-gradient-to-r from-slate-900 via-slate-800 to-blue-950 text-white p-4 shadow-sm cursor-pointer active:scale-[0.99] transition-all"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-blue-300">
              Active {siteLabel} · {activeProjects.length} Total
            </span>
            <h3 className="text-base font-bold text-white mt-0.5 truncate">
              {activeProject?.name || activeProjects[0]?.name}
            </h3>
            <p className="text-xs text-slate-300 mt-0.5 truncate">
              Client: <strong className="text-white">{activeProject?.clientName || "Direct"}</strong>
            </p>
          </div>
          <span className="text-xs font-semibold text-blue-200 flex items-center gap-0.5 shrink-0">
            Open <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </Card>

      <PwaKpiGrid items={kpiItems} columns={2} />

      {workforceEnabled && (
        <MobileTeamAttendanceSection
          projectId={activeProject?.id}
          projectName={activeProject?.name || `All ${projectLabel}s`}
          defaultCollapsed
        />
      )}

      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Needs Your Approval ({approvalCards.length})
          </h4>
          <Link href="/approvals" className="text-xs font-semibold text-primary flex items-center gap-0.5">
            View All{dprEnabled ? ` & ${dprLabel} List` : ""} <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {approvalCards.length === 0 ? (
          <Card className="p-6 text-center text-xs text-muted-foreground rounded-2xl border bg-card space-y-1.5">
            <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto" />
            <p className="font-semibold text-foreground">You're all caught up!</p>
            <p>Nothing waiting for your sign-off.</p>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {approvalCards.slice(0, 4).map((item) => (
              <MobileApprovalCard
                key={`${item.type}-${item.id}`}
                item={item}
                onActionComplete={(pid) => {
                  refetchApprovals();
                  void invalidateWorkflowQueries(queryClient, pid ?? activeProject?.id);
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

