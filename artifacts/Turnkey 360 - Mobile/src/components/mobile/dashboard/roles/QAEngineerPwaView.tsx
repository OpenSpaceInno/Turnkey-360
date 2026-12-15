import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PwaKpiGrid, PwaKpiItem } from "../PwaKpiGrid";
import { PwaActionRequiredList, PwaActionItem } from "../PwaActionRequiredList";
import { MySiteExpenseRequestsCard } from "@/components/field/MySiteExpenseRequestsCard";
import { NoProjectAssignedCard } from "@/components/mobile/NoProjectAssignedCard";
import { useToast } from "@/hooks/use-toast";
import { Link, useLocation } from "wouter";
import {
  CheckCircle2,
  ShieldAlert,
  Lock,
  Unlock,
  ClipboardCheck,
  ArrowUpRight,
} from "lucide-react";

interface QAEngineerPwaViewProps {
  user: any;
  activeProject: any;
  onOpenProjectSheet: () => void;
}

export function QAEngineerPwaView({ activeProject, onOpenProjectSheet }: QAEngineerPwaViewProps) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const projectId = activeProject?.id;

  const { data: checklistsRaw } = useQuery<any[]>({
    queryKey: ["quality_checklists", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/quality/checklists?projectId=${projectId}`, { credentials: "include" });
      return res.ok ? res.json() : [];
    },
    enabled: !!projectId,
  });

  const { data: ncrsRaw } = useQuery<any[]>({
    queryKey: ["quality_ncrs", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/quality/ncr?projectId=${projectId}`, { credentials: "include" });
      return res.ok ? res.json() : [];
    },
    enabled: !!projectId,
  });
  const checklists = Array.isArray(checklistsRaw) ? checklistsRaw : [];
  const ncrs = Array.isArray(ncrsRaw) ? ncrsRaw : [];

  const { data: holdPoints } = useQuery<any>({
    queryKey: ["quality_hold_points", projectId, activeProject?.status],
    queryFn: async () => {
      const st = activeProject?.status || "execution";
      const res = await fetch(`/api/quality/hold-points?projectId=${projectId}&stage=${encodeURIComponent(st)}`, {
        credentials: "include",
      });
      return res.ok ? res.json() : null;
    },
    enabled: !!projectId,
  });

  const inspectMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: "passed" | "failed" }) => {
      const res = await fetch(`/api/quality/checklists/${id}/inspect`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("Failed to sign off ITP");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["quality_checklists"] });
      queryClient.invalidateQueries({ queryKey: ["quality_hold_points"] });
      toast({ title: "ITP Sign-Off Updated" });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "Sign-off failed",
        description: err?.message || "Could not update ITP checklist.",
      });
    },
  });

  const openNcrs = ncrs.filter((n) => n.status !== "closed");
  const pendingItps = checklists.filter((c) => c.status === "pending" || c.status === "failed");

  const kpiItems: PwaKpiItem[] = [
    {
      id: "hold-gate",
      title: "Stage Hold Gate",
      value: holdPoints?.canAdvance ? "Clear" : "Blocked",
      sub: `${holdPoints?.clearedHoldPoints ?? 0}/${holdPoints?.totalHoldPoints ?? 0} hold points`,
      badge: activeProject?.status || "execution",
      variant: holdPoints?.canAdvance ? "success" : "danger",
      icon: holdPoints?.canAdvance ? Unlock : Lock,
      onClick: () => projectId && setLocation(`/projects/${projectId}?tab=quality`),
    },
    {
      id: "open-ncr",
      title: "Open Issues (NCR)",
      value: `${openNcrs.length}`,
      sub: "Needs closure check",
      variant: openNcrs.length > 0 ? "warning" : "success",
      icon: ShieldAlert,
      onClick: () => projectId && setLocation(`/projects/${projectId}?tab=quality`),
    },
    {
      id: "pending-itp",
      title: "Pending Checks",
      value: `${pendingItps.length}`,
      sub: `${checklists.length} total checklists`,
      variant: pendingItps.length > 0 ? "warning" : "success",
      icon: ClipboardCheck,
      onClick: () => projectId && setLocation(`/projects/${projectId}?tab=quality`),
    },
    {
      id: "passed-itp",
      title: "Passed Checks",
      value: `${checklists.filter((c) => c.status === "passed").length}`,
      sub: "Signed & approved",
      variant: "info",
      icon: CheckCircle2,
      onClick: () => projectId && setLocation(`/projects/${projectId}?tab=quality`),
    },
  ];

  const actionItems: PwaActionItem[] = pendingItps.slice(0, 3).map((c) => ({
    id: `itp-${c.id}`,
    title: c.title,
    category: c.isHoldPoint ? "Hold Point" : c.trade,
    description: `Stage: ${c.stage} • Status: ${c.status}`,
    urgency: c.isHoldPoint ? "critical" : "warning",
    timeAgo: "Pending",
    actionLabel: "Pass Check",
    onAction: () => inspectMutation.mutate({ id: c.id, status: "passed" }),
  }));

  if (!projectId) {
    return (
      <NoProjectAssignedCard
        roleLabel="your QA / QC account"
        onCheckStatus={onOpenProjectSheet}
        secondaryActionLabel="Notifications"
        secondaryActionHref="/notifications"
      />
    );
  }

  return (
    <div className="space-y-3.5">
      <Card className="rounded-2xl border-slate-800 bg-gradient-to-r from-slate-900 via-rose-950 to-slate-900 text-white p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] uppercase font-bold tracking-wider text-rose-300">Quality Inspection</p>
            <h3 className="text-base font-bold truncate">{activeProject.name}</h3>
          </div>
          <Link href={`/projects/${projectId}?tab=quality`}>
            <Button size="sm" variant="secondary" className="h-8 text-xs gap-1 shrink-0">
              Open Quality <ArrowUpRight className="w-3.5 h-3.5" />
            </Button>
          </Link>
        </div>
      </Card>

      <PwaKpiGrid items={kpiItems} columns={2} />

      <PwaActionRequiredList
        title="Quality Checks Due"
        items={actionItems}
        emptyMessage="All site quality checklists are signed off."
      />

      <MySiteExpenseRequestsCard
        projectId={projectId}
        compact
        maxItems={3}
        title="My Testing / Site Expense Requests"
      />
    </div>
  );
}
