import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PwaKpiGrid, PwaKpiItem } from "../PwaKpiGrid";
import { PwaActionRequiredList, PwaActionItem } from "../PwaActionRequiredList";
import { MySiteExpenseRequestsCard } from "@/components/field/MySiteExpenseRequestsCard";
import { NoProjectAssignedCard } from "@/components/mobile/NoProjectAssignedCard";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { invalidateWorkflowQueries } from "@/lib/queryInvalidation";
import { Link, useLocation } from "wouter";
import {
  CheckCircle2,
  ShieldAlert,
  Lock,
  Unlock,
  ClipboardCheck,
  ArrowUpRight,
  Plus,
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
  const { terminology, isModuleEnabled } = useTenantConfig();
  const defectLabel = terminology.defectLabel || "NCR";
  const financeEnabled = isModuleEnabled("finance");
  const projectId = activeProject?.id;

  const [ncrOpen, setNcrOpen] = useState(false);
  const [ncrTitle, setNcrTitle] = useState("");
  const [ncrDesc, setNcrDesc] = useState("");
  const [ncrSeverity, setNcrSeverity] = useState<"minor" | "major" | "critical">("minor");

  const { data: checklistsRaw } = useQuery<any[]>({
    queryKey: ["quality_checklists", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/quality/checklists?projectId=${projectId}`, { credentials: "include" });
      if (!res.ok) return [];
      const data = await parseJsonResponseSafely<any[]>(res);
      return Array.isArray(data) ? data : [];
    },
    enabled: !!projectId,
  });

  const { data: ncrsRaw } = useQuery<any[]>({
    queryKey: ["quality_ncrs", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/quality/ncr?projectId=${projectId}`, { credentials: "include" });
      if (!res.ok) return [];
      const data = await parseJsonResponseSafely<any[]>(res);
      return Array.isArray(data) ? data : [];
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
      if (!res.ok) return null;
      return parseJsonResponseSafely(res);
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
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      void invalidateWorkflowQueries(queryClient, projectId);
      toast({ title: "ITP Sign-Off Updated" });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "Sign-off failed",
        description: formatFriendlyErrorMessage(err, "Could not update ITP checklist."),
      });
    },
  });

  const raiseNcrMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/quality/ncr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          projectId,
          title: ncrTitle.trim(),
          description: ncrDesc.trim() || undefined,
          severity: ncrSeverity,
        }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      void invalidateWorkflowQueries(queryClient, projectId);
      toast({ title: `${defectLabel} Raised`, description: "Logged for corrective action." });
      setNcrOpen(false);
      setNcrTitle("");
      setNcrDesc("");
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: `Could not raise ${defectLabel}`,
        description: formatFriendlyErrorMessage(err, "Please check your inputs and retry."),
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
      title: `Open ${defectLabel}s`,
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
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              size="sm"
              className="h-8 text-xs gap-1 bg-rose-600 hover:bg-rose-700 text-white"
              onClick={() => setNcrOpen(true)}
            >
              <Plus className="w-3.5 h-3.5" /> Raise {defectLabel}
            </Button>
            <Link href={`/projects/${projectId}?tab=quality`}>
              <Button size="sm" variant="secondary" className="h-8 text-xs gap-1">
                Quality <ArrowUpRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </Card>

      <PwaKpiGrid items={kpiItems} columns={2} />

      <PwaActionRequiredList
        title="Quality Checks Due"
        items={actionItems}
        emptyMessage="All quality checklists are signed off."
      />

      {financeEnabled && (
        <MySiteExpenseRequestsCard
          projectId={projectId}
          compact
          maxItems={3}
        />
      )}

      <Dialog open={ncrOpen} onOpenChange={setNcrOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Raise {defectLabel}</DialogTitle>
            <DialogDescription className="text-xs">
              Log a quality non-conformance for {activeProject.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-xs">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Issue Title *</Label>
              <Input
                value={ncrTitle}
                onChange={(e) => setNcrTitle(e.target.value)}
                placeholder="e.g. Dimensional deviation / alignment mismatch"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Severity</Label>
              <select
                value={ncrSeverity}
                onChange={(e) => setNcrSeverity(e.target.value as any)}
                className="w-full h-9 px-2.5 rounded-lg border text-xs bg-background"
              >
                <option value="minor">Minor</option>
                <option value="major">Major</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Inspection Finding</Label>
              <Textarea
                rows={2}
                value={ncrDesc}
                onChange={(e) => setNcrDesc(e.target.value)}
                placeholder="Describe location and corrective expectation..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setNcrOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!ncrTitle.trim() || raiseNcrMutation.isPending}
              onClick={() => raiseNcrMutation.mutate()}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              {raiseNcrMutation.isPending ? "Saving..." : `Submit ${defectLabel}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
