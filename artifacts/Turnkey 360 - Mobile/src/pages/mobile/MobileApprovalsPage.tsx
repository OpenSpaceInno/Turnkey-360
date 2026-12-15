import { useState } from "react";
import { useLocation } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useGetCurrentUser,
  useListTasks,
  useUpdateTask,
  useListMaterialRequests,
  useListPurchaseOrders,
} from "@workspace/api-client-react";
import { MobileApprovalCard, MobileApprovalItem } from "@/components/mobile/MobileApprovalCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { CheckSquare, FileCheck, Check, ArrowUpRight, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/currency";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";

export default function MobileApprovalsPage() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: user } = useGetCurrentUser();
  const role = (user?.activeRole as string) || "viewer";
  const canApprove = ["admin", "project_manager", "accountant"].includes(role);
  const canUpdateTasks = ["admin", "project_manager", "engineer", "supervisor", "qa_engineer", "subcontractor"].includes(role);
  const [activeTab, setActiveTab] = useState(canApprove ? "approvals" : "tasks");
  const [taskLimit, setTaskLimit] = useState(20);
  const [approvalLimit, setApprovalLimit] = useState(20);

  const [selectedTask, setSelectedTask] = useState<any | null>(null);
  const [taskProgress, setTaskProgress] = useState<number>(0);
  const [taskStatus, setTaskStatus] = useState<string>("in_progress");
  const updateTask = useUpdateTask();

  const { data: tasks, isLoading: tasksLoading, refetch: refetchTasks } = useListTasks();
  const { data: materialRequests, isLoading: mrLoading, refetch: refetchMrs } = useListMaterialRequests(
    { query: { enabled: canApprove } as any }
  );
  const { data: purchaseOrders, isLoading: poLoading, refetch: refetchPos } = useListPurchaseOrders(
    { query: { enabled: canApprove } as any }
  );
  const { data: summary, isLoading: summaryLoading, refetch: refetchSummary } = useQuery({
    queryKey: ["approvals_summary"],
    queryFn: async () => {
      const res = await fetch("/api/approvals/summary", { credentials: "include" });
      if (!res.ok) return null;
      return parseJsonResponseSafely(res);
    },
    enabled: canApprove,
  });

  // Build consolidated approval items from DPRs, Expenses, RA Bills, MRs & POs
  const approvalItems: MobileApprovalItem[] = [];

  (summary?.dprs || []).forEach((dpr: any) => {
    approvalItems.push({
      id: dpr.id,
      type: "dpr",
      title: dpr.title || dpr.workDoneSummary || "Daily Progress Report",
      referenceNumber: `DPR-${String(dpr.id).padStart(4, "0")}`,
      projectName: dpr.projectName || `Project #${dpr.projectId}`,
      requesterOrVendor: `Submitted by ${dpr.submittedBy || "Site Engineer"}`,
      amountOrQuantity: `${dpr.totalLabour || dpr.laborHeadcount || 0} workers`,
      status: dpr.status || "submitted",
      details: dpr.workExecuted || dpr.workDoneSummary || dpr.notes,
      photos: Array.isArray(dpr.photos) ? dpr.photos.map((p: any) => p?.url || p).filter(Boolean) : undefined,
    });
  });

  (summary?.expenses || []).forEach((exp: any) => {
    approvalItems.push({
      id: exp.id,
      type: "expense",
      title: exp.title || exp.notes || "Site Expense Claim",
      referenceNumber: `EXP-${String(exp.id).padStart(4, "0")}`,
      projectName: exp.projectName || `Project #${exp.projectId}`,
      requesterOrVendor: `Claimed by ${exp.submittedBy || "Site Team"}`,
      amountOrQuantity: formatMoney(exp.amount || 0),
      status: exp.status || "submitted",
      details: exp.notes,
    });
  });

  (summary?.raBills || []).forEach((ra: any) => {
    approvalItems.push({
      id: ra.id,
      type: "ra_bill",
      title: ra.title || "Running Account Bill",
      referenceNumber: ra.billNumber || `RA-${String(ra.id).padStart(4, "0")}`,
      projectName: ra.projectName || `Project #${ra.projectId}`,
      requesterOrVendor: "Progressive Billing Certification",
      amountOrQuantity: formatMoney(ra.amount || 0),
      status: ra.status || "submitted",
    });
  });

  (materialRequests || [])
    .filter((mr) => mr.status === "pending" || (mr.status as string) === "submitted")
    .forEach((mr) => {
      approvalItems.push({
        id: mr.id,
        type: "material_request",
        title: mr.title || mr.description || "Material Requisition",
        referenceNumber: `MR-${String(mr.id).padStart(4, "0")}`,
        projectName: mr.projectName || `Project #${mr.projectId}`,
        requesterOrVendor: `Requested by ${mr.createdByName || "Site Engineer"}`,
        amountOrQuantity: `${mr.quantity || 0} ${mr.unit || "Nos"}`,
        status: mr.status,
      });
    });

  (purchaseOrders || [])
    .filter((po) => po.status === "issued" || po.status === "draft")
    .forEach((po) => {
      approvalItems.push({
        id: po.id,
        type: "purchase_order",
        title: po.description || "Purchase Order",
        referenceNumber: po.poNumber || `PO-${po.id}`,
        projectName: po.projectName || `Project #${po.projectId}`,
        requesterOrVendor: po.vendorName || "Vendor",
        amountOrQuantity: formatMoney(po.totalAmount || 0),
        status: po.status,
      });
    });

  return (
    <div className="space-y-3.5 pb-6">
      {/* Page Header */}
      <div className="pt-1">
        <h1 className="text-xl font-black tracking-tight text-foreground">
          {canApprove ? "Tasks & Approvals" : "My Tasks"}
        </h1>
        <p className="text-xs text-muted-foreground">
          {canApprove
            ? "Check daily work tasks and approve pending requests"
            : "Your assigned work items and progress"}
        </p>
      </div>

      {/* Segmented Control Tabs */}
      <Tabs value={canApprove ? activeTab : "tasks"} onValueChange={setActiveTab} className="w-full">
        {canApprove && (
          <TabsList className="grid grid-cols-2 w-full h-10 rounded-xl bg-muted/60 p-1">
            <TabsTrigger
              value="approvals"
              className="rounded-lg text-xs font-semibold data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs flex items-center gap-1.5"
            >
              <FileCheck className="w-3.5 h-3.5" />
              Approvals
              {approvalItems.length > 0 && (
                <Badge className="bg-amber-500 text-white text-[10px] px-1.5 py-0 ml-1">
                  {approvalItems.length}
                </Badge>
              )}
            </TabsTrigger>

            <TabsTrigger
              value="tasks"
              className="rounded-lg text-xs font-semibold data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs flex items-center gap-1.5"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              Tasks
              <Badge variant="secondary" className="text-[10px] px-1.5 py-0 ml-1">
                {tasks?.length || 0}
              </Badge>
            </TabsTrigger>
          </TabsList>
        )}

        {/* Tab 1: Site Tasks */}
        <TabsContent value="tasks" className="space-y-2 mt-3">
          {tasksLoading ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              Loading tasks...
            </div>
          ) : (tasks || []).length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground bg-card rounded-2xl border border-border">
              No tasks assigned yet.
            </div>
          ) : (
            (tasks || []).slice(0, taskLimit).map((t) => (
              <Card
                key={t.id}
                onClick={() => {
                  setSelectedTask(t);
                  setTaskProgress(Number(t.progress ?? 0));
                  setTaskStatus(t.status || "todo");
                }}
                className="rounded-xl border-border/80 shadow-xs bg-card cursor-pointer hover:border-primary/40 active:scale-[0.99] transition-all"
              >
                <CardContent className="p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-xs text-foreground truncate">
                      {t.title}
                    </p>
                    <div className="flex items-center gap-2 mt-1 text-[11px] text-muted-foreground">
                      <span className="capitalize">{(t.status || "todo").replace(/_/g, " ")}</span>
                      {t.priority && (
                        <span className="font-mono capitalize text-primary font-medium">
                          • {t.priority}
                        </span>
                      )}
                      {t.assignedToName && (
                        <span className="truncate">• {t.assignedToName}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge
                      variant={t.status === "completed" ? "default" : "outline"}
                      className={cn(
                        "text-[10px] shrink-0 font-medium",
                        t.status === "completed" && "bg-emerald-600 text-white"
                      )}
                    >
                      {t.progress ?? 0}%
                    </Badge>
                    <ChevronRight className="w-4 h-4 text-muted-foreground/60" />
                  </div>
                </CardContent>
              </Card>
            ))
          )}
          {!tasksLoading && (tasks || []).length > taskLimit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full h-9 rounded-xl text-xs"
              onClick={() => setTaskLimit((n) => n + 20)}
            >
              Show More Tasks ({(tasks || []).length - taskLimit} remaining)
            </Button>
          )}
        </TabsContent>

        {/* Tab 2: Approvals Feed */}
        {canApprove && (
          <TabsContent value="approvals" className="space-y-2.5 mt-3">
            {mrLoading || poLoading || summaryLoading ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                Checking approvals...
              </div>
            ) : approvalItems.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground bg-card rounded-2xl border border-border flex flex-col items-center justify-center gap-2">
                <Check className="w-8 h-8 text-emerald-500/80" />
                <span>You're all caught up! Nothing pending approval.</span>
              </div>
            ) : (
              approvalItems.slice(0, approvalLimit).map((item) => (
                <MobileApprovalCard
                  key={`${item.type}-${item.id}`}
                  item={item}
                  onActionComplete={() => {
                    refetchMrs();
                    refetchPos();
                    refetchSummary();
                  }}
                />
              ))
            )}
            {!mrLoading && !poLoading && !summaryLoading && approvalItems.length > approvalLimit && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full h-9 rounded-xl text-xs"
                onClick={() => setApprovalLimit((n) => n + 20)}
              >
                Show More Approvals ({approvalItems.length - approvalLimit} remaining)
              </Button>
            )}
          </TabsContent>
        )}
      </Tabs>

      <Dialog open={Boolean(selectedTask)} onOpenChange={(o) => !o && setSelectedTask(null)}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader className="text-left">
            <DialogTitle className="text-base font-bold leading-snug">
              {selectedTask?.title || "Task Details"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {selectedTask?.assignedToName ? `Assigned to ${selectedTask.assignedToName}` : "Work package item"}
              {(selectedTask?.endDate || selectedTask?.dueDate) ? ` · Due ${selectedTask.endDate || selectedTask.dueDate}` : ""}
            </DialogDescription>
          </DialogHeader>

          {selectedTask && (
            <div className="space-y-3 py-2 text-xs">
              {canUpdateTasks ? (
                <>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-muted-foreground">Completion Progress</span>
                      <span className="font-mono font-bold text-primary">{taskProgress}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={taskProgress}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setTaskProgress(val);
                        setTaskStatus(val >= 100 ? "completed" : val > 0 ? "in_progress" : "todo");
                      }}
                      className="w-full accent-primary"
                    />
                    <div className="grid grid-cols-5 gap-1.5">
                      {[0, 25, 50, 75, 100].map((pct) => (
                        <Button
                          key={pct}
                          type="button"
                          size="sm"
                          variant={taskProgress === pct ? "default" : "outline"}
                          className="h-7 text-[11px] px-0 rounded-lg"
                          onClick={() => {
                            setTaskProgress(pct);
                            setTaskStatus(pct >= 100 ? "completed" : pct > 0 ? "in_progress" : "todo");
                          }}
                        >
                          {pct}%
                        </Button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="font-semibold text-muted-foreground block">Status</label>
                    <select
                      value={taskStatus}
                      onChange={(e) => {
                        const st = e.target.value;
                        setTaskStatus(st);
                        if (st === "completed") setTaskProgress(100);
                      }}
                      className="w-full h-9 rounded-lg border border-input bg-background px-2.5 text-xs font-medium"
                    >
                      <option value="todo">To Do</option>
                      <option value="in_progress">In Progress</option>
                      <option value="review">Ready for Check</option>
                      <option value="completed">Completed</option>
                    </select>
                  </div>
                </>
              ) : (
                <div className="p-3 rounded-xl bg-muted/40 border space-y-1">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Status</span>
                    <span className="font-semibold capitalize">{(selectedTask.status || "todo").replace(/_/g, " ")}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Progress</span>
                    <span className="font-mono font-bold">{selectedTask.progress ?? 0}%</span>
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter className="flex flex-row gap-2 sm:justify-between">
            {selectedTask?.projectId && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-xl gap-1 text-xs"
                onClick={() => {
                  const pid = selectedTask.projectId;
                  setSelectedTask(null);
                  setLocation(`/projects/${pid}`);
                }}
              >
                <span>Open Project</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Button>
            )}
            {canUpdateTasks && (
              <Button
                type="button"
                size="sm"
                disabled={updateTask.isPending}
                className="flex-1 rounded-xl font-semibold text-xs"
                onClick={async () => {
                  if (!selectedTask) return;
                  try {
                    await updateTask.mutateAsync({
                      id: selectedTask.id,
                      data: {
                        title: selectedTask.title,
                        projectId: selectedTask.projectId,
                        progress: taskProgress,
                        status: taskStatus as any,
                      } as any,
                    });
                    await refetchTasks();
                    queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
                    toast({
                      title: "Task Updated",
                      description: `${selectedTask.title} saved at ${taskProgress}%.`,
                    });
                    setSelectedTask(null);
                  } catch (err: any) {
                    toast({
                      title: "Update Failed",
                      description: formatFriendlyErrorMessage(err, "Could not update task."),
                      variant: "destructive",
                    });
                  }
                }}
              >
                {updateTask.isPending ? "Saving..." : "Save Progress"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
