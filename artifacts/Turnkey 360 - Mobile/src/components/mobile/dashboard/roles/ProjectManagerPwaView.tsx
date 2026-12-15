import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useListProjects, useListTasks } from "@workspace/api-client-react";
import { Card } from "@/components/ui/card";
import { formatMoney } from "@/lib/currency";
import { PwaKpiGrid, PwaKpiItem } from "../PwaKpiGrid";
import { PwaActionRequiredList, PwaActionItem } from "../PwaActionRequiredList";
import { NoProjectAssignedCard } from "@/components/mobile/NoProjectAssignedCard";
import { useToast } from "@/hooks/use-toast";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { MobileTeamAttendanceSection } from "@/components/mobile/MobileTeamAttendanceSection";
import { Link, useLocation } from "wouter";
import {
  Briefcase,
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
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();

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
      const res = await fetch("/api/approvals/summary");
      if (!res.ok) return null;
      return parseJsonResponseSafely(res);
    },
  });

  const [actionLoading, setActionLoading] = useState(false);

  // 1-Tap Quick Action Approvals
  const handleApproveDpr = async (id: number) => {
    setActionLoading(true);
    try {
      const res = await fetch(`/api/dpr/${id}/approve`, { method: "POST" });
      if (!res.ok) throw new Error("Approval failed");
      toast({
        title: "DPR Approved",
        description: "Verified daily progress report for billing records.",
      });
      refetchApprovals();
      queryClient.invalidateQueries();
    } catch (err: any) {
      toast({ title: "Failed to approve DPR", description: err.message, variant: "destructive" });
    } finally {
      setActionLoading(false);
    }
  };

  const handleApproveMr = async (id: number) => {
    setActionLoading(true);
    try {
      const res = await fetch(`/api/material-requests/${id}/approve`, { method: "POST" });
      if (!res.ok) throw new Error("Approval failed");
      toast({
        title: "Material Indent Approved",
        description: "Forwarded to procurement for purchase order dispatch.",
      });
      refetchApprovals();
      queryClient.invalidateQueries();
    } catch (err: any) {
      toast({ title: "Failed to approve indent", description: err.message, variant: "destructive" });
    } finally {
      setActionLoading(false);
    }
  };

  const handleApproveExpense = async (id: number) => {
    setActionLoading(true);
    try {
      const res = await fetch(`/api/expenses/${id}/approve`, { method: "POST" });
      await parseJsonResponseSafely(res);
      toast({
        title: "Expense Approved",
        description: "Routed to Finance Controller for settlement & ledger posting.",
      });
      refetchApprovals();
      queryClient.invalidateQueries();
    } catch (err: any) {
      toast({ title: "Failed to approve expense", description: formatFriendlyErrorMessage(err, "Expense approval failed"), variant: "destructive" });
    } finally {
      setActionLoading(false);
    }
  };

  const handleApproveRaBill = async (id: number) => {
    setActionLoading(true);
    try {
      const res = await fetch(`/api/ra-bills/${id}/approve`, { method: "POST" });
      await parseJsonResponseSafely(res);
      toast({
        title: "RA Bill Approved",
        description: "Certified by Project Manager and forwarded to Client / Finance.",
      });
      refetchApprovals();
      queryClient.invalidateQueries();
    } catch (err: any) {
      toast({ title: "Failed to approve RA bill", description: formatFriendlyErrorMessage(err, "RA Bill approval failed"), variant: "destructive" });
    } finally {
      setActionLoading(false);
    }
  };

  // Pending items counts
  const pendingApprovalsCount = approvals?.totalCount || 0;
  const dprs = Array.isArray(approvals?.dprs) ? approvals.dprs : [];
  const materialRequests = Array.isArray(approvals?.materialRequests) ? approvals.materialRequests : [];
  const expenses = Array.isArray(approvals?.expenses) ? approvals.expenses : [];
  const raBills = Array.isArray(approvals?.raBills) ? approvals.raBills : [];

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
      onClick: () => setLocation("/tasks"),
    },
    {
      id: "open-tasks",
      title: "Open Tasks",
      value: `${tasks.filter((t: any) => t.status !== "completed").length}`,
      sub: "Tap to manage tasks",
      variant: delayedProjects.length > 0 ? "warning" : "info",
      icon: AlertTriangle,
      onClick: () => setLocation("/tasks"),
    },
    {
      id: "commercials",
      title: "Project Budget",
      value: inr(Number(activeProject?.budget || 0)),
      sub: `Spent: ${inr(Number(activeProject?.spent ?? activeProject?.actualSpend ?? activeProject?.totalActual ?? 0))}`,
      variant: "info",
      icon: DollarSign,
      onClick: () => setLocation("/finance"),
    },
  ];

  // 2. Action Required (Section C: Approval Queue)
  const actionItems: PwaActionItem[] = [];

  dprs.forEach((dpr: any) => {
    actionItems.push({
      id: `dpr-${dpr.id}`,
      title: `DPR Verification: ${dpr.projectName || "Site"}`,
      category: "DPR Sign-Off",
      description: `Reported by ${dpr.submittedBy || "Engineer"} • ${dpr.title || dpr.workDoneSummary || "Daily execution log"}`,
      urgency: "critical",
      timeAgo: "Awaiting Review",
      actionLabel: "Verify DPR",
      disabled: actionLoading,
      onAction: () => handleApproveDpr(dpr.id),
    });
  });

  materialRequests.forEach((mr: any) => {
    actionItems.push({
      id: `mr-${mr.id}`,
      title: `Material Indent: ${mr.title || mr.materialName || "Site Requisition"}`,
      category: "Material Approval",
      description: `${mr.itemsCount || mr.quantity || 1} items for ${mr.projectName || "Project"} • Req by ${mr.submittedBy || mr.createdByName || "Engineer"}`,
      urgency: "warning",
      timeAgo: "Pending PO",
      actionLabel: "Approve Indent",
      disabled: actionLoading,
      onAction: () => handleApproveMr(mr.id),
    });
  });

  expenses.forEach((exp: any) => {
    actionItems.push({
      id: `exp-${exp.id}`,
      title: `Site Expense: ${exp.description || exp.title || `Voucher #${exp.id}`}`,
      category: "Petty Cash Approval",
      description: `${inr(Number(exp.amount || 0))} • ${exp.category || "Site Expense"}`,
      urgency: "warning",
      timeAgo: "Awaiting PM",
      actionLabel: "Approve Expense",
      disabled: actionLoading,
      onAction: () => handleApproveExpense(exp.id),
    });
  });

  raBills.forEach((bill: any) => {
    actionItems.push({
      id: `ra-${bill.id}`,
      title: `RA Bill: ${bill.billNumber || `RA-${bill.id}`}`,
      category: "Commercial Billing",
      description: `Gross ${inr(Number(bill.amount || bill.grossAmount || 0))} • Status: ${bill.status}`,
      urgency: "critical",
      timeAgo: "Needs PM Sign-Off",
      actionLabel: "Approve RA Bill",
      disabled: actionLoading,
      onAction: () => handleApproveRaBill(bill.id),
    });
  });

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
              Active Site · {activeProjects.length} Total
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

      <MobileTeamAttendanceSection
        projectId={activeProject?.id}
        projectName={activeProject?.name || "All Projects"}
        defaultCollapsed
      />

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Needs Your Approval ({actionItems.length})
          </h4>
          <Link href="/tasks" className="text-xs font-semibold text-primary flex items-center gap-0.5">
            View All <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <PwaActionRequiredList
          title="Pending Items"
          items={actionItems.slice(0, 3)}
          emptyMessage="You're all caught up! Nothing waiting for approval."
        />
      </div>
    </div>
  );
}

