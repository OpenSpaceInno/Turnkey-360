import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useGetDashboardSummary,
  useListProjects,
  useListUsers,
  useListLeads,
} from "@workspace/api-client-react";
import { Link, useLocation } from "wouter";
import { parseJsonResponseSafely } from "@/lib/authFetch";
import { Card, CardContent } from "@/components/ui/card";
import { formatMoney } from "@/lib/currency";
import { PwaKpiGrid } from "../PwaKpiGrid";
import { MobileApprovalCard, MobileApprovalItem } from "@/components/mobile/MobileApprovalCard";
import { MobileTeamAttendanceSection } from "@/components/mobile/MobileTeamAttendanceSection";
import {
  Shield,
  Building2,
  Users,
  ArrowUpRight,
  Banknote,
  FileCheck,
  CheckCircle2,
  Briefcase,
} from "lucide-react";

const INR = (v: number) => formatMoney(v);

interface AdminPwaViewProps {
  user: any;
  activeProject: any;
  onOpenProjectSheet: () => void;
}

export function AdminPwaView(_props: AdminPwaViewProps) {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { data: summary } = useGetDashboardSummary();
  const { data: rawProjects } = useListProjects();
  const { data: rawUsers } = useListUsers();
  const { data: rawLeads } = useListLeads();
  const projects = Array.isArray(rawProjects) ? rawProjects : [];
  const users = Array.isArray(rawUsers) ? rawUsers : [];
  const leads = Array.isArray(rawLeads) ? rawLeads : [];

  const { data: approvals, refetch: refetchApprovals } = useQuery({
    queryKey: ["approvals_summary"],
    queryFn: async () => {
      const res = await fetch("/api/approvals/summary", { credentials: "include" });
      if (!res.ok) return null;
      return parseJsonResponseSafely(res);
    },
  });

  const activeProjects = useMemo(
    () => projects.filter((p: any) => p.status !== "archived"),
    [projects]
  );

  const totalBudget = Number(summary?.financials?.totalBudget || 0);
  const totalExpenses = Number(summary?.financials?.totalExpenses || 0);
  const burnPct = totalBudget > 0 ? Math.min(100, Math.round((totalExpenses / totalBudget) * 100)) : 0;

  const escalationQueue: MobileApprovalItem[] = useMemo(() => {
    const list: MobileApprovalItem[] = [];
    (approvals?.dprs || []).forEach((d: any) => {
      list.push({
        id: d.id,
        type: "dpr",
        title: d.title || d.workDoneSummary || "Daily Progress Report",
        referenceNumber: `DPR-${String(d.id).padStart(4, "0")}`,
        projectName: d.projectName || `Project #${d.projectId}`,
        requesterOrVendor: `Submitted by ${d.submittedBy || "Field Team"}`,
        amountOrQuantity: `${d.totalLabour || d.laborHeadcount || 0} crew`,
        status: d.status || "submitted",
        details: d.meta?.workExecuted || d.workDoneSummary || d.notes,
        photos: Array.isArray(d.meta?.photos)
          ? d.meta.photos.map((p: any) => p?.url || p).filter(Boolean)
          : undefined,
      });
    });
    (approvals?.expenses || []).forEach((e: any) => {
      list.push({
        id: e.id,
        type: "expense",
        title: e.title || e.notes || "Expense Claim",
        referenceNumber: `EXP-${String(e.id).padStart(4, "0")}`,
        projectName: e.projectName || `Project #${e.projectId}`,
        requesterOrVendor: e.submittedBy || "Field Team",
        amountOrQuantity: INR(Number(e.amount || 0)),
        status: e.status || "submitted",
        details: e.notes,
      });
    });
    (approvals?.materialRequests || []).forEach((mr: any) => {
      const count = mr.itemsCount ?? mr.items?.length ?? mr.quantity;
      list.push({
        id: mr.id,
        type: "material_request",
        title: mr.title || "Material Requisition",
        referenceNumber: `MR-${String(mr.id).padStart(4, "0")}`,
        projectName: mr.projectName || `Project #${mr.projectId}`,
        requesterOrVendor: mr.submittedBy || mr.createdByName || "Field Team",
        amountOrQuantity: count != null ? `${count} item(s)` : "Pending Indent",
        status: mr.status || "pending",
        details: mr.notes,
      });
    });
    (approvals?.raBills || []).forEach((b: any) => {
      list.push({
        id: b.id,
        type: "ra_bill",
        title: b.title || b.milestone || "Running Account Bill",
        referenceNumber: b.billNumber || `RA-${String(b.id).padStart(4, "0")}`,
        projectName: b.projectName || `Project #${b.projectId}`,
        requesterOrVendor: "Commercial Certification",
        amountOrQuantity: INR(Number(b.amount || 0)),
        status: b.status || "submitted",
      });
    });
    return list;
  }, [approvals]);

  return (
    <div className="space-y-3.5 pb-4">
      <Card
        onClick={() => setLocation("/projects")}
        className="rounded-2xl border-purple-500/20 bg-gradient-to-br from-slate-900 via-slate-900 to-purple-950 text-white shadow-sm cursor-pointer active:scale-[0.99] transition-all"
      >
        <CardContent className="p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-purple-500/20 text-purple-300">
                <Shield className="w-4 h-4" />
              </span>
              <div>
                <p className="text-[11px] text-purple-200 font-semibold uppercase tracking-wider">
                  Company Summary
                </p>
                <h2 className="text-base font-black tracking-tight">
                  {activeProjects.length} Active Sites
                </h2>
              </div>
            </div>
            <span className="text-xs font-semibold text-purple-200 flex items-center gap-0.5">
              Open Sites <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-[11px]">
            <div>
              <span className="text-slate-300 block">Total Budget</span>
              <span className="font-bold font-mono text-sm">{INR(totalBudget)}</span>
            </div>
            <div>
              <span className="text-slate-300 block">Team Staff</span>
              <span className="font-bold font-mono text-sm">{users.length}</span>
            </div>
            <div>
              <span className="text-slate-300 block">Sales Leads</span>
              <span className="font-bold font-mono text-sm">{leads.length}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      <PwaKpiGrid
        items={[
          {
            id: "sites",
            title: "Active Sites",
            value: activeProjects.length,
            sub: "Tap to open projects",
            icon: Building2,
            onClick: () => setLocation("/projects"),
          },
          {
            id: "approvals",
            title: "Needs Approval",
            value: escalationQueue.length,
            sub: "DPR, expenses, bills",
            variant: escalationQueue.length > 0 ? "warning" : "success",
            icon: FileCheck,
            onClick: () => setLocation("/tasks"),
          },
          {
            id: "finance",
            title: "Spent / Budget",
            value: `${burnPct}%`,
            sub: "Open money view",
            icon: Banknote,
            onClick: () => setLocation("/finance"),
          },
          {
            id: "leads",
            title: "Open Leads",
            value: leads.length,
            sub: "Sales enquiries",
            icon: Briefcase,
            onClick: () => setLocation("/leads"),
          },
        ]}
        columns={2}
      />

      <MobileTeamAttendanceSection projectName="All Sites" defaultCollapsed />

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-purple-500" />
            Needs Approval ({escalationQueue.length})
          </h3>
          <Link href="/tasks" className="text-xs font-semibold text-primary flex items-center gap-0.5">
            View All <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {escalationQueue.length === 0 ? (
          <div className="p-4 rounded-xl border border-dashed text-center text-xs text-muted-foreground">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto mb-1" />
            All approvals are clear right now.
          </div>
        ) : (
          <div className="space-y-2.5">
            {escalationQueue.slice(0, 3).map((item) => (
              <MobileApprovalCard
                key={`${item.type}-${item.id}`}
                item={item}
                onActionComplete={() => {
                  refetchApprovals();
                  queryClient.invalidateQueries();
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
