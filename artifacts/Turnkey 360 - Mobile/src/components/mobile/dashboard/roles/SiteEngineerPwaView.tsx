import { useState, useMemo } from "react";
import { downloadAuthenticated, parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { invalidateWorkflowQueries } from "@/lib/queryInvalidation";

function MbVerifyCard({ mb, onVerified }: { mb: any; onVerified: () => void }) {
  const [verifications, setVerifications] = useState<Record<number, string>>(
    Object.fromEntries(mb.items?.map((item: any) => [item.id, item.calculatedQty || ""]) ?? [])
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleVerify = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const itemVerifications = Object.entries(verifications).map(([itemId, verifiedQty]) => ({
        itemId: Number(itemId),
        verifiedQty,
      }));
      const res = await fetch(`/api/measurement-books/${mb.id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ itemVerifications }),
      });
      await parseJsonResponseSafely(res);
      onVerified();
    } catch (err: any) {
      setErrorMsg(formatFriendlyErrorMessage(err, "Failed to verify Measurement Book"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="border rounded-xl p-4 space-y-3 bg-card text-foreground">
      <div className="flex justify-between items-start">
        <div>
          <p className="font-semibold text-sm">{mb.mbNumber}</p>
          <p className="text-xs text-muted-foreground">{mb.date}</p>
        </div>
        <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-1 rounded-full">Submitted</span>
      </div>
      {errorMsg && <p className="text-xs text-rose-600 font-medium">{errorMsg}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-muted/50">
              <th className="text-left p-2">Description</th>
              <th className="text-right p-2">Claimed</th>
              <th className="text-right p-2">Verified</th>
              <th className="text-right p-2">Unit</th>
            </tr>
          </thead>
          <tbody>
            {mb.items?.map((item: any) => (
              <tr key={item.id} className={item.isDeduction ? "bg-rose-500/10" : ""}>
                <td className="p-2">{item.description} {item.locationTag ? `(${item.locationTag})` : ""}</td>
                <td className="p-2 text-right">{item.calculatedQty}</td>
                <td className="p-2">
                  <input
                    type="number"
                    className="w-20 border border-input bg-background rounded px-1 py-0.5 text-right text-xs"
                    value={verifications[item.id] ?? ""}
                    onChange={e => setVerifications(prev => ({ ...prev, [item.id]: e.target.value }))}
                  />
                </td>
                <td className="p-2 text-right text-muted-foreground">{item.unit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        onClick={handleVerify}
        disabled={submitting}
        className="w-full bg-green-600 text-white py-2 rounded-lg font-semibold text-sm disabled:opacity-50"
      >
        {submitting ? "Verifying..." : "✓ Certify Joint Measurement"}
      </button>
    </div>
  );
}
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useListTasks, useUpdateTask, useListPunchListItems, useUpdatePunchListItem, useListMaterials } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { PwaKpiGrid, PwaKpiItem } from "../PwaKpiGrid";
import { PwaActionRequiredList, PwaActionItem } from "../PwaActionRequiredList";
import { NoProjectAssignedCard } from "@/components/mobile/NoProjectAssignedCard";
import { StepDprWizardModal } from "@/components/field/StepDprWizardModal";
import { QuickPunchDialog } from "@/components/field/QuickPunchDialog";
import { QuickMaterialRequestDialog } from "@/components/field/QuickMaterialRequestDialog";
import { MySiteExpenseRequestsCard } from "@/components/field/MySiteExpenseRequestsCard";
import { MyMaterialRequestsCard } from "@/components/field/MyMaterialRequestsCard";
import { PocketDrawingsModal } from "@/components/field/PocketDrawingsModal";
import { QuickRichNoteDialog } from "@/components/field/QuickRichNoteDialog";
import { Link, useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import {
  HardHat,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  FileText,
  Printer,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface SiteEngineerPwaViewProps {
  user: any;
  activeProject: any;
  onOpenProjectSheet: () => void;
}

export function SiteEngineerPwaView({
  activeProject,
  onOpenProjectSheet,
}: SiteEngineerPwaViewProps) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { isModuleEnabled } = useTenantConfig();
  const procurementEnabled = isModuleEnabled("procurement");
  const financeEnabled = isModuleEnabled("finance");

  const { data: tasksRaw, isLoading: loadingTasks } = useListTasks();
  const { data: punchItemsRaw } = useListPunchListItems();
  const { data: materialsRaw } = useListMaterials();
  const tasks = Array.isArray(tasksRaw) ? tasksRaw : [];
  const punchItems = Array.isArray(punchItemsRaw) ? punchItemsRaw : [];
  const materials = Array.isArray(materialsRaw) ? materialsRaw : [];
  const updateTask = useUpdateTask();
  const updatePunch = useUpdatePunchListItem();

  // Modals state
  const [dprOpen, setDprOpen] = useState(false);
  const [punchOpen, setPunchOpen] = useState(false);
  const [mrOpen, setMrOpen] = useState(false);
  const [drawingsOpen, setDrawingsOpen] = useState(false);
  const [mbVerifyOpen, setMbVerifyOpen] = useState(false);
  const [richNoteOpen, setRichNoteOpen] = useState(false);

  // Quick Task Progress Modal
  const [selectedTask, setSelectedTask] = useState<any | null>(null);
  const [progressInput, setProgressInput] = useState<number>(50);
  const [qtyInput, setQtyInput] = useState<string>("");
  const [submitForPmReview, setSubmitForPmReview] = useState<boolean>(false);

  // Query Today's DPR
  const { data: todayDpr, refetch: refetchDpr } = useQuery({
    queryKey: ["dpr_today", activeProject?.id],
    queryFn: async () => {
      if (!activeProject?.id) return { exists: false, status: "not_started" };
      const res = await fetch(`/api/dpr/today?projectId=${activeProject.id}`);
      if (!res.ok) return { exists: false, status: "not_started" };
      return parseJsonResponseSafely(res);
    },
    enabled: !!activeProject?.id,
  });

  // Query Submitted Measurement Books
  const { data: pendingMBsRaw } = useQuery<any[]>({
    queryKey: ["measurement-books", "submitted", activeProject?.id],
    queryFn: async () => {
      if (!activeProject?.id) return [];
      const res = await fetch(`/api/measurement-books?projectId=${activeProject.id}&status=submitted`, {
        credentials: "include",
      });
      if (!res.ok) return [];
      return parseJsonResponseSafely(res);
    },
    enabled: !!activeProject?.id,
  });
  const pendingMBs = Array.isArray(pendingMBsRaw) ? pendingMBsRaw : [];

  // Filter tasks for active project
  const projectTasks = useMemo(() => {
    if (!activeProject?.id || !Array.isArray(tasks)) return [];
    return tasks.filter((t) => t.projectId === activeProject.id);
  }, [tasks, activeProject?.id]);

  const activeTasks = projectTasks.filter(
    (t) => t.status === "in_progress" || t.status === "todo"
  );
  const completedTasks = projectTasks.filter((t) => t.status === "completed");

  // Filter open snags
  const openSnags = useMemo(() => {
    if (!activeProject?.id || !Array.isArray(punchItems)) return [];
    return punchItems.filter(
      (p) => p.projectId === activeProject.id && p.status !== "resolved" && p.status !== "closed"
    );
  }, [punchItems, activeProject?.id]);

  // Low stock materials on this site
  const siteLowStock = useMemo(() => {
    if (!Array.isArray(materials)) return [];
    return materials.filter(
      (m: any) =>
        Number(m.quantityOnHand ?? 0) <= Number(m.minimumStock ?? 0) &&
        Number(m.minimumStock ?? 0) > 0
    );
  }, [materials]);

  // DPR status
  const dprStatus: string = todayDpr?.status || "not_started";

  // Task Progress Submit
  const handleSaveTaskProgress = async () => {
    if (!selectedTask) return;
    try {
      const nextProgress = Math.min(100, Math.max(0, Number(progressInput)));
      const nextStatus = submitForPmReview
        ? "review"
        : nextProgress >= 100
          ? "completed"
          : nextProgress > 0
            ? "in_progress"
            : "todo";

      await updateTask.mutateAsync({
        id: selectedTask.id,
        data: {
          title: selectedTask.title,
          projectId: selectedTask.projectId,
          progress: nextProgress,
          status: nextStatus as any,
          measuredQty: Number(qtyInput),
        } as any,
      });

      await invalidateWorkflowQueries(queryClient, selectedTask.projectId);
      toast({
        title: submitForPmReview ? "Submitted for PM Review" : "Task Progress Updated",
        description: `Set to ${nextProgress}% (${nextStatus.replace("_", " ")}).`,
      });
      setSubmitForPmReview(false);
      setSelectedTask(null);
    } catch {
      toast({ title: "Failed to update task", variant: "destructive" });
    }
  };

  const projectId = activeProject?.id as number | undefined;

  // 1. KPI Cards (Tappable Navigation Shortcuts)
  const kpiItems: PwaKpiItem[] = [
    {
      id: "tasks",
      title: "Active Tasks",
      value: `${activeTasks.length}`,
      sub: `${completedTasks.length} completed`,
      variant: activeTasks.length > 0 ? "info" : "success",
      icon: HardHat,
      onClick: () => projectId && setLocation(`/projects/${projectId}?tab=tasks`),
    },
    {
      id: "dpr",
      title: "Today's Report",
      value: dprStatus.replace(/_/g, " ").toUpperCase(),
      sub:
        dprStatus === "approved"
          ? "Approved · Tap to add follow-up"
          : dprStatus === "revision_requested"
          ? "Revision needed · Tap to amend"
          : "Tap to update",
      variant: dprStatus === "approved" ? "success" : "warning",
      icon: Clock,
      onClick: () => setDprOpen(true),
    },
    {
      id: "snags",
      title: "Open Issues",
      value: `${openSnags.length}`,
      sub: "Tap to view site snags",
      variant: openSnags.length > 0 ? "warning" : "success",
      icon: AlertTriangle,
      onClick: () => projectId && setLocation(`/projects/${projectId}?tab=punchlist`),
    },
    {
      id: "mb",
      title: "Joint Check",
      value: `${pendingMBs.length}`,
      sub: "Claims to certify",
      variant: pendingMBs.length > 0 ? "warning" : "default",
      icon: CheckCircle2,
      onClick: () => (pendingMBs.length > 0 ? setMbVerifyOpen(true) : projectId && setLocation(`/projects/${projectId}`)),
    },
  ];

  // 2. Action Required (Section C)
  const actionItems: PwaActionItem[] = [];

  if (dprStatus === "not_started" || dprStatus === "draft") {
    actionItems.push({
      id: "dpr-submit",
      title: "Submit Daily Progress Report (DPR)",
      category: "DPR",
      description: "Today's shift report is pending. Record quantities and muster for PM sign-off.",
      urgency: "warning",
      timeAgo: "Shift Closing",
      actionLabel: "Prepare DPR",
      onAction: () => setDprOpen(true),
    });
  } else if (
    dprStatus === "revision_requested" ||
    dprStatus === "returned" ||
    dprStatus === "rejected" ||
    dprStatus === "returned_for_correction"
  ) {
    actionItems.push({
      id: "dpr-revision",
      title: "DPR Returned for Correction",
      category: "DPR Resubmission",
      description:
        todayDpr?.notes ||
        todayDpr?.revisionNotes ||
        todayDpr?.meta?.revisionNotes ||
        "Project Manager requested changes or photo evidence before certifying site accomplishments.",
      urgency: "critical",
      timeAgo: "High Priority",
      actionLabel: "Amend DPR Now",
      onAction: () => setDprOpen(true),
    });
  }

  if (siteLowStock.length > 0) {
    const firstLow = siteLowStock[0];
    actionItems.push({
      id: `stock-${firstLow.id}`,
      title: `Low Buffer: ${firstLow.name}`,
      category: "Material",
      description: `Only ${firstLow.quantityOnHand} ${firstLow.unit} remaining (Min buffer: ${firstLow.minimumStock}).`,
      urgency: "critical",
      timeAgo: "Immediate",
      actionLabel: "Issue Indent",
      onAction: () => setMrOpen(true),
    });
  }

  if (openSnags.length > 0) {
    const firstSnag = openSnags[0];
    actionItems.push({
      id: `snag-${firstSnag.id}`,
      title: `Fix Site Issue: ${firstSnag.title}`,
      category: "Quality",
      description: `Location: ${(firstSnag as any).location || "Site"} • Trade: ${firstSnag.category || "General"}`,
      urgency: firstSnag.priority === "high" ? "critical" : "warning",
      timeAgo: "Open",
      actionLabel: "Verify Fix",
      onAction: () => {
        updatePunch.mutate(
          { id: firstSnag.id, data: { ...firstSnag, status: "resolved" } as any },
          {
            onSuccess: () => {
              void invalidateWorkflowQueries(queryClient, firstSnag.projectId ?? projectId);
              toast({
                title: "Issue Verified & Resolved",
                description: `${firstSnag.title} has been closed.`,
              });
            },
            onError: () => {
              toast({
                variant: "destructive",
                title: "Verification failed",
                description: "Could not mark issue as resolved.",
              });
            },
          }
        );
      },
    });
  }

  if (pendingMBs.length > 0) {
    actionItems.push({
      id: "mb-verify-pending",
      title: `${pendingMBs.length} Measurement Book${pendingMBs.length > 1 ? "s" : ""} Awaiting Verification`,
      category: "Measurements",
      description: "Subcontractor submitted measurement sheets require joint certification.",
      urgency: "critical",
      timeAgo: "Pending Joint Check",
      actionLabel: "Verify & Certify",
      onAction: () => setMbVerifyOpen(true),
    });
  }

  if (!projectId) {
    return (
      <NoProjectAssignedCard
        roleLabel="your Site Engineer account"
        onCheckStatus={onOpenProjectSheet}
        secondaryActionLabel="Notifications"
        secondaryActionHref="/notifications"
      />
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Compact Active Site Link Card */}
      <Card
        onClick={() => setLocation(`/projects/${projectId}`)}
        className="rounded-2xl border-border/80 bg-card shadow-2xs cursor-pointer active:scale-[0.99] transition-all"
      >
        <CardContent className="p-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">
              Active Work Site
            </span>
            <h3 className="text-sm font-bold text-foreground truncate">{activeProject.name}</h3>
            <p className="text-[11px] text-muted-foreground truncate">
              Progress: {activeProject.progress ?? 0}% · {activeTasks.length} tasks active
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px] rounded-lg"
              onClick={(e) => {
                e.stopPropagation();
                setDrawingsOpen(true);
              }}
            >
              Drawings
            </Button>
            <span className="text-xs font-semibold text-primary flex items-center gap-0.5 shrink-0">
              Open <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </CardContent>
      </Card>

      <PwaKpiGrid items={kpiItems} columns={2} />

      <PwaActionRequiredList
        title="Needs Attention"
        items={actionItems.slice(0, 3)}
        emptyMessage="Everything on this site is up to date."
      />

      {/* Top 3 Assigned Tasks */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <HardHat className="w-3.5 h-3.5 text-primary" />
            Today's Tasks ({activeTasks.length})
          </h4>
          <Link href={`/projects/${projectId}?tab=tasks`} className="text-xs font-semibold text-primary flex items-center gap-0.5">
            View All <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {activeTasks.length === 0 ? (
          <div className="p-4 rounded-xl border border-dashed text-center bg-card/40">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto mb-1 opacity-70" />
            <p className="text-xs font-semibold text-foreground">All Activities Finished</p>
          </div>
        ) : (
          <div className="space-y-2">
            {activeTasks.slice(0, 3).map((task) => (
              <Card
                key={task.id}
                className="rounded-xl border border-border/80 bg-card hover:border-primary/40 active:scale-[0.99] transition-all shadow-2xs cursor-pointer"
                onClick={() => {
                  setSelectedTask(task);
                  setProgressInput(task.progress ?? 0);
                  setQtyInput("");
                }}
              >
                <CardContent className="p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-bold text-xs text-foreground truncate block">
                        {task.title}
                      </span>
                      <p className="text-[11px] text-muted-foreground capitalize">
                        {(task.status || "in progress").replace(/_/g, " ")} · Tap to update %
                      </p>
                    </div>
                    <span className="text-xs font-mono font-bold text-primary shrink-0">
                      {task.progress ?? 0}%
                    </span>
                  </div>
                  <Progress value={task.progress ?? 0} className="h-1.5" />
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {todayDpr?.exists && todayDpr?.recordId && (
        <div className="flex items-center justify-between p-3 rounded-xl bg-card border border-primary/20 text-xs shadow-2xs">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 rounded-lg bg-primary/10 text-primary shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-foreground truncate">Today's DPR: {dprStatus.replace(/_/g, " ")}</p>
              <p className="text-[11px] text-muted-foreground">Ready for print or sharing</p>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-xs gap-1.5 border-primary/30 text-primary hover:bg-primary/5 rounded-lg shrink-0"
            onClick={() => {
              void downloadAuthenticated(`/api/reports/dpr/${todayDpr.recordId}/pdf`, { openInTab: true }).catch((e) => {
                toast({ variant: "destructive", title: "Print Preview Failed", description: e?.message || "Could not open DPR PDF" });
              });
            }}
          >
            <Printer className="w-3.5 h-3.5" /> PDF
          </Button>
        </div>
      )}

      {financeEnabled && (
        <MySiteExpenseRequestsCard
          projectId={projectId}
          compact
          maxItems={3}
        />
      )}

      {procurementEnabled && (
        <MyMaterialRequestsCard
          projectId={projectId}
          compact
          maxItems={3}
        />
      )}

      {/* Modals wired strictly to assigned projectId */}
      <StepDprWizardModal
        open={dprOpen}
        onOpenChange={setDprOpen}
        defaultProjectId={projectId}
      />
      <QuickPunchDialog
        open={punchOpen}
        onOpenChange={setPunchOpen}
        defaultProjectId={projectId}
      />
      <QuickMaterialRequestDialog
        open={mrOpen}
        onOpenChange={setMrOpen}
        defaultProjectId={projectId}
      />
      <PocketDrawingsModal
        open={drawingsOpen}
        onOpenChange={setDrawingsOpen}
        projectId={projectId}
        projectName={activeProject?.name}
      />
      <QuickRichNoteDialog
        open={richNoteOpen}
        onOpenChange={setRichNoteOpen}
        defaultProjectId={projectId}
      />

      {/* Quick Task Progress Dialog */}
      <Dialog open={!!selectedTask} onOpenChange={(open) => !open && setSelectedTask(null)}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Update Task Progress
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Adjust work completion percentage and remaining milestone activities.
            </DialogDescription>
          </DialogHeader>

          {selectedTask && (
            <div className="space-y-4 py-2">
              <div>
                <h5 className="font-bold text-sm text-foreground">{selectedTask.title}</h5>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Current Status: <span className="capitalize">{selectedTask.status}</span> ({selectedTask.progress ?? 0}%)
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-xs font-semibold">
                  <span>New Progress Percentage</span>
                  <span className="font-mono text-primary text-sm font-bold">{progressInput}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={progressInput}
                  onChange={(e) => setProgressInput(Number(e.target.value))}
                  className="w-full accent-primary h-2 bg-muted rounded-lg cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-muted-foreground">
                  <span onClick={() => setProgressInput(25)} className="cursor-pointer hover:underline">25%</span>
                  <span onClick={() => setProgressInput(50)} className="cursor-pointer hover:underline">50%</span>
                  <span onClick={() => setProgressInput(75)} className="cursor-pointer hover:underline">75%</span>
                  <span onClick={() => setProgressInput(100)} className="cursor-pointer hover:underline text-emerald-600 font-bold">100% Done</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Physical Measured Quantity (Site Log)</label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="e.g. 150"
                    value={qtyInput}
                    onChange={(e) => setQtyInput(e.target.value)}
                    className="h-9 text-xs"
                  />
                  <span className="text-xs text-muted-foreground font-mono">Qty</span>
                </div>
              </div>

              <label className="flex items-center gap-2 p-2.5 rounded-xl border border-border/80 bg-muted/40 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={submitForPmReview}
                  onChange={(e) => setSubmitForPmReview(e.target.checked)}
                  className="rounded border-input accent-primary"
                />
                <span>
                  <strong className="text-foreground">Submit for PM Review</strong>
                  <span className="block text-[10px] text-muted-foreground">
                    Adds this task to Project Manager&apos;s Approvals &amp; Review queue
                  </span>
                </span>
              </label>
            </div>
          )}

          <DialogFooter className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setSelectedTask(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSaveTaskProgress} className="font-bold">
              Save Progress
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Joint Measurement Verification Modal */}
      {mbVerifyOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end">
          <div className="bg-card text-foreground w-full max-h-[90vh] rounded-t-2xl overflow-y-auto border-t border-border">
            <div className="p-4 border-b border-border flex items-center justify-between sticky top-0 bg-card z-10">
              <div>
                <h2 className="text-base font-bold text-foreground">Joint Measurement Verification</h2>
                <p className="text-xs text-muted-foreground">{pendingMBs.length} submitted sheet(s) awaiting sign-off</p>
              </div>
              <button
                onClick={() => setMbVerifyOpen(false)}
                className="text-gray-500 hover:text-gray-800 text-2xl font-bold px-2 py-0.5 rounded-lg"
              >
                &times;
              </button>
            </div>
            <div className="p-4 space-y-4">
              {pendingMBs.length === 0 ? (
                <div className="text-center py-8 text-sm text-muted-foreground">
                  No measurement books awaiting verification.
                </div>
              ) : (
                pendingMBs.map((mb: any) => (
                  <MbVerifyCard
                    key={mb.id}
                    mb={mb}
                    onVerified={() => {
                      void invalidateWorkflowQueries(queryClient, mb.projectId ?? projectId);
                      setMbVerifyOpen(false);
                      toast({
                        title: "Joint Measurement Certified",
                        description: `MB #${mb.mbNumber} verified successfully.`,
                      });
                    }}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
