import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useListProjects } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { invalidateWorkflowQueries } from "@/lib/queryInvalidation";
import { RealtimePerformancePanel } from "@/components/performance/RealtimePerformancePanel";
import { QuickExpenseDialog } from "@/components/field/QuickExpenseDialog";
import { MySiteExpenseRequestsCard } from "@/components/field/MySiteExpenseRequestsCard";
import { Link } from "wouter";
import {
  CheckCircle2,
  XCircle,
  ShieldAlert,
  ClipboardCheck,
  AlertTriangle,
  ArrowRight,
  Lock,
  Unlock,
  Banknote,
} from "lucide-react";

export function QAEngineerHub() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: projects = [], isLoading: loadingProjects } = useListProjects();
  const [selectedProjectId, setSelectedProjectId] = useState<number | undefined>();
  const [expenseOpen, setExpenseOpen] = useState(false);

  useEffect(() => {
    if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(projects[0]!.id);
    }
  }, [projects, selectedProjectId]);

  const pid = selectedProjectId || projects[0]?.id;

  const { data: checklists = [], isError: isChecklistsError, error: checklistsError, refetch: refetchChecklists } = useQuery<any[]>({
    queryKey: ["quality_checklists", pid],
    queryFn: async () => {
      const res = await fetch(`/api/quality/checklists?projectId=${pid}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
    enabled: !!pid,
  });

  const { data: ncrs = [] } = useQuery<any[]>({
    queryKey: ["quality_ncrs", pid],
    queryFn: async () => {
      const res = await fetch(`/api/quality/ncr?projectId=${pid}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
    enabled: !!pid,
  });

  const activeProject = projects.find((p: any) => p.id === pid);
  const { data: holdPoints } = useQuery<any>({
    queryKey: ["quality_hold_points", pid, activeProject?.status],
    queryFn: async () => {
      const st = activeProject?.status || "execution";
      const res = await fetch(`/api/quality/hold-points?projectId=${pid}&stage=${encodeURIComponent(st)}`, {
        credentials: "include",
      });
      return parseJsonResponseSafely(res);
    },
    enabled: !!pid,
  });

  const inspectMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: "passed" | "failed" }) => {
      const res = await fetch(`/api/quality/checklists/${id}/inspect`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status, remarks: `Inspected via QA Hub (${status})` }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      void invalidateWorkflowQueries(queryClient, pid);
      toast({ title: "ITP Sign-Off Saved" });
    },
    onError: (err: any) => {
      toast({
        title: "Couldn't save inspection",
        description: formatFriendlyErrorMessage(err, "Please try again."),
        variant: "destructive",
      });
    },
  });

  const closeNcrMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/quality/ncr/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status: "closed" }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      void invalidateWorkflowQueries(queryClient, pid);
      toast({ title: "NCR Closed", description: "Quality non-conformance verified and closed." });
    },
  });

  const openNcrs = ncrs.filter((n) => n.status !== "closed");
  const pendingItps = checklists.filter((c) => c.status === "pending" || c.status === "failed");

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border bg-gradient-to-r from-slate-900 via-rose-950 to-slate-900 text-white p-5 sm:p-6 shadow-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-rose-300 font-semibold uppercase tracking-wider">
              <ClipboardCheck className="w-4 h-4" /> Quality Assurance &amp; Hold-Point Governance
            </div>
            <h2 className="text-2xl font-extrabold">QA / QC Inspection Command</h2>
            <p className="text-xs sm:text-sm text-slate-300">
              Manage Inspection &amp; Test Plans (ITP), authorize stage hold-point gates, and resolve NCR CAPAs.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {projects.length > 0 && (
              <Select value={String(pid || "")} onValueChange={(v) => setSelectedProjectId(Number(v))}>
                <SelectTrigger className="w-56 bg-slate-800/80 border-slate-700 text-white text-xs">
                  <SelectValue placeholder="Select project" />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p: any) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {pid && (
              <>
                <Button
                  size="sm"
                  onClick={() => setExpenseOpen(true)}
                  className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 text-xs font-semibold"
                >
                  <Banknote className="w-3.5 h-3.5" /> Request Expense
                </Button>
                <Link href={`/projects/${pid}?tab=quality`}>
                  <Button size="sm" className="bg-rose-600 hover:bg-rose-700 text-white gap-1.5 text-xs">
                    Full QA Dossier <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </div>

      {!loadingProjects && projects.length === 0 && (
        <Card className="border-dashed bg-muted/10">
          <CardContent className="py-10 text-center space-y-1.5">
            <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
            <p className="text-sm font-semibold text-foreground">No Projects Assigned to Your QA/QC Role</p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Ask your Project Manager or Administrator to assign you as QA / QC Engineer under Project Governance to inspect checklists and NCRs.
            </p>
          </CardContent>
        </Card>
      )}

      {isChecklistsError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 flex items-center justify-between gap-2 text-xs text-destructive">
          <span>{formatFriendlyErrorMessage(checklistsError, "Unable to load QA inspection checklists right now.")}</span>
          <Button size="sm" variant="outline" onClick={() => refetchChecklists()}>Retry</Button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Stage Gate Status</p>
              <p className="text-lg font-bold mt-1 flex items-center gap-1.5">
                {holdPoints?.canAdvance ? (
                  <>
                    <Unlock className="w-4 h-4 text-emerald-600" /> Clear
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4 text-rose-600" /> Blocked
                  </>
                )}
              </p>
            </div>
            <Badge variant={holdPoints?.canAdvance ? "secondary" : "destructive"}>
              {holdPoints?.clearedHoldPoints ?? 0}/{holdPoints?.totalHoldPoints ?? 0} Hold Pts
            </Badge>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Pending / Failed ITPs</p>
            <p className="text-2xl font-bold mt-1">{pendingItps.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Open NCRs</p>
            <p className="text-2xl font-bold mt-1 text-rose-600">{openNcrs.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total ITPs Verified</p>
            <p className="text-2xl font-bold mt-1 text-emerald-600">
              {checklists.filter((c) => c.status === "passed" || c.status === "waived").length}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Pending ITP &amp; Hold-Point Checklists</CardTitle>
            <CardDescription className="text-xs">1-tap QA sign-off controls stage advancement</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {pendingItps.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">All ITP checklists cleared.</p>
            ) : (
              pendingItps.slice(0, 6).map((c) => (
                <div key={c.id} className="p-3 rounded-xl border flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm truncate">{c.title}</span>
                      {c.isHoldPoint && (
                        <Badge variant="destructive" className="text-[10px]">
                          Hold Point
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground capitalize">
                      {c.trade} • Stage: {c.stage} • Status: {c.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs text-rose-600"
                      onClick={() => inspectMutation.mutate({ id: c.id, status: "failed" })}
                      disabled={inspectMutation.isPending}
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1" /> Fail
                    </Button>
                    <Button
                      size="sm"
                      className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                      onClick={() => inspectMutation.mutate({ id: c.id, status: "passed" })}
                      disabled={inspectMutation.isPending}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Pass
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-600" /> Open Non-Conformance Reports (NCR)
            </CardTitle>
            <CardDescription className="text-xs">Verify CAPA rectification and close active NCRs</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {openNcrs.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">Zero open NCRs on selected site.</p>
            ) : (
              openNcrs.slice(0, 6).map((n) => (
                <div key={n.id} className="p-3 rounded-xl border flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {n.ncrNumber}
                      </Badge>
                      <span className="font-semibold text-sm truncate">{n.title}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {n.trade} • Severity: {n.severity} • Status: {n.status}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs border-emerald-200 text-emerald-700 hover:bg-emerald-50 shrink-0"
                    onClick={() => closeNcrMutation.mutate(n.id)}
                    disabled={closeNcrMutation.isPending}
                  >
                    <AlertTriangle className="w-3 h-3 mr-1" /> Verify &amp; Close
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <MySiteExpenseRequestsCard
        projectId={pid}
        compact
        maxItems={4}
        title="QA / Testing Expense Requests"
      />

      <RealtimePerformancePanel projectId={pid} focusRole="qa_engineer" />

      <QuickExpenseDialog
        open={expenseOpen}
        onOpenChange={setExpenseOpen}
        defaultProjectId={pid}
      />
    </div>
  );
}
