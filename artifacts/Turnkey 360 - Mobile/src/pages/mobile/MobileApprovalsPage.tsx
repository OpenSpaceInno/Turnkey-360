import { useEffect, useState } from "react";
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
import { mapApprovalsSummaryToItems } from "@/components/mobile/MobileApprovalDetailDialog";
import { invalidateWorkflowQueries } from "@/lib/queryInvalidation";
import { DprRegisterPanel } from "@/components/field/DprRegisterPanel";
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
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { CheckSquare, FileCheck, Check, ArrowUpRight, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/currency";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";

export default function MobileApprovalsPage({ defaultTab }: { defaultTab?: "approvals" | "tasks" } = {}) {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: user } = useGetCurrentUser();
  const { terminology, isModuleEnabled } = useTenantConfig();
  const projectLabel = terminology.projectLabel || "Project";
  const dprLabel = terminology.dprLabel || "DPR";
  const procurementEnabled = isModuleEnabled("procurement");
  const dprEnabled = isModuleEnabled("dpr");
  const financeEnabled = isModuleEnabled("finance");
  const tasksEnabled = isModuleEnabled("tasks");
  const role = (user?.activeRole as string) || "viewer";
  const canApprove = ["admin", "super_admin", "project_manager", "accountant"].includes(role);
  const canViewDprRegister = dprEnabled && ["admin", "super_admin", "project_manager", "engineer", "supervisor"].includes(role);
  const canUpdateTasks = ["admin", "super_admin", "project_manager", "engineer", "supervisor", "qa_engineer", "subcontractor"].includes(role);
  const resolvedDefaultTab = defaultTab || (canApprove ? "approvals" : "tasks");
  const [activeTab, setActiveTab] = useState<string>(resolvedDefaultTab);

  useEffect(() => {
    if (defaultTab) {
      setActiveTab(defaultTab);
    }
  }, [defaultTab]);
  const [approvalCategory, setApprovalCategory] = useState<string>("all");
  const [taskLimit, setTaskLimit] = useState(20);
  const [approvalLimit, setApprovalLimit] = useState(20);

  const [selectedTask, setSelectedTask] = useState<any | null>(null);
  const [taskProgress, setTaskProgress] = useState<number>(0);
  const [taskStatus, setTaskStatus] = useState<string>("in_progress");
  const updateTask = useUpdateTask();

  const { data: tasks, isLoading: tasksLoading, refetch: refetchTasks } = useListTasks(
    undefined,
    { query: { enabled: tasksEnabled } as any }
  );
  const { data: materialRequests, isLoading: mrLoading, refetch: refetchMrs } = useListMaterialRequests(
    { query: { enabled: canApprove && procurementEnabled } as any }
  );
  const { data: purchaseOrders, isLoading: poLoading, refetch: refetchPos } = useListPurchaseOrders(
    { query: { enabled: canApprove && procurementEnabled } as any }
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

  // Build consolidated approval items scoped by tenant enabledModules
  const mappedSummaryItems = mapApprovalsSummaryToItems(summary, {
    projectLabel,
    formatMoney,
  }).filter((item) => {
    if (item.type === "dpr") return dprEnabled;
    if (item.type === "task_review") return tasksEnabled;
    if (item.type === "material_request") return procurementEnabled;
    if (["expense", "ra_bill", "variation_order", "measurement_book"].includes(item.type)) return financeEnabled;
    return true;
  });

  const approvalItems: MobileApprovalItem[] = [...mappedSummaryItems];

  if (procurementEnabled) {
    (materialRequests || [])
      .filter((mr) => mr.status === "pending" || (mr.status as string) === "submitted")
      .forEach((mr) => {
        if (approvalItems.some((existing) => existing.type === "material_request" && existing.id === mr.id)) {
          return;
        }
        approvalItems.push({
          id: mr.id,
          type: "material_request",
          title: mr.title || mr.description || "Material Requisition",
          referenceNumber: `MR-${String(mr.id).padStart(4, "0")}`,
          projectId: mr.projectId,
          projectName: mr.projectName || `${projectLabel} #${mr.projectId}`,
          requesterOrVendor: `Requested by ${mr.createdByName || "Field Team"}`,
          amountOrQuantity: `${mr.quantity || 0} ${mr.unit || "Nos"}`,
          status: mr.status,
          details: mr.description || undefined,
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
          projectId: po.projectId,
          projectName: po.projectName || `${projectLabel} #${po.projectId}`,
          requesterOrVendor: po.vendorName || "Vendor",
          amountOrQuantity: formatMoney(po.totalAmount || 0),
          status: po.status,
          details: po.description || undefined,
        });
      });
  }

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
      <Tabs value={canApprove || (canViewDprRegister && activeTab === "dprs") ? activeTab : "tasks"} onValueChange={setActiveTab} className="w-full">
        {(canApprove || canViewDprRegister) && (
          <TabsList className={cn("grid w-full h-10 rounded-xl bg-muted/60 p-1", canApprove && canViewDprRegister ? "grid-cols-3" : "grid-cols-2")}>
            {canApprove && (
              <TabsTrigger
                value="approvals"
                className="rounded-lg text-xs font-semibold data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs flex items-center gap-1"
              >
                <FileCheck className="w-3.5 h-3.5" />
                Approvals
                {approvalItems.length > 0 && (
                  <Badge className="bg-amber-500 text-white text-[10px] px-1.5 py-0 ml-0.5">
                    {approvalItems.length}
                  </Badge>
                )}
              </TabsTrigger>
            )}

            <TabsTrigger
              value="tasks"
              className="rounded-lg text-xs font-semibold data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs flex items-center gap-1"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              Tasks
              <Badge variant="secondary" className="text-[10px] px-1.5 py-0 ml-0.5">
                {tasks?.length || 0}
              </Badge>
            </TabsTrigger>

            {canViewDprRegister && (
              <TabsTrigger
                value="dprs"
                className="rounded-lg text-xs font-semibold data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs flex items-center gap-1"
              >
                DPR List
              </TabsTrigger>
            )}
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
        {canApprove && (() => {
          const filteredApprovalItems = approvalCategory === "all"
            ? approvalItems
            : approvalItems.filter((item) => item.type === approvalCategory);
          const categoryPills: Array<{ key: string; label: string }> = [{ key: "all", label: "All" }];
          if (dprEnabled) categoryPills.push({ key: "dpr", label: "Logs / DPR" });
          if (tasksEnabled) categoryPills.push({ key: "task_review", label: "Task Review" });
          if (procurementEnabled) categoryPills.push({ key: "material_request", label: "Indents" });
          if (financeEnabled) {
            categoryPills.push({ key: "expense", label: "Expenses" });
            categoryPills.push({ key: "ra_bill", label: "RA Bills" });
            categoryPills.push({ key: "variation_order", label: "Variations" });
            categoryPills.push({ key: "measurement_book", label: "MBs" });
          }
          if (procurementEnabled) categoryPills.push({ key: "purchase_order", label: "POs" });
          return (
            <TabsContent value="approvals" className="space-y-2.5 mt-3">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {categoryPills.map((cat) => {
                  const cnt = cat.key === "all"
                    ? approvalItems.length
                    : approvalItems.filter((i) => i.type === cat.key).length;
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => setApprovalCategory(cat.key)}
                      className={cn(
                        "px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 transition-colors",
                        approvalCategory === cat.key
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-card text-muted-foreground border-border"
                      )}
                    >
                      {cat.label} ({cnt})
                    </button>
                  );
                })}
              </div>

              {mrLoading || poLoading || summaryLoading ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Checking approvals...
                </div>
              ) : filteredApprovalItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground bg-card rounded-2xl border border-border flex flex-col items-center justify-center gap-2">
                  <Check className="w-8 h-8 text-emerald-500/80" />
                  <span>You're all caught up! Nothing pending approval in this category.</span>
                </div>
              ) : (
                filteredApprovalItems.slice(0, approvalLimit).map((item) => (
                  <MobileApprovalCard
                    key={`${item.type}-${item.id}`}
                    item={item}
                    onActionComplete={(pid) => {
                      refetchMrs();
                      refetchPos();
                      refetchSummary();
                      void invalidateWorkflowQueries(queryClient, pid);
                    }}
                  />
                ))
              )}
              {!mrLoading && !poLoading && !summaryLoading && filteredApprovalItems.length > approvalLimit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full h-9 rounded-xl text-xs"
                  onClick={() => setApprovalLimit((n) => n + 20)}
                >
                  Show More Approvals ({filteredApprovalItems.length - approvalLimit} remaining)
                </Button>
              )}
            </TabsContent>
          );
        })()}

        {/* Tab 3: Cross-Project Site DPR List */}
        {canViewDprRegister && (
          <TabsContent value="dprs" className="mt-3">
            <DprRegisterPanel compact />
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
              {(selectedTask.description || selectedTask.priority) && (
                <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <Badge variant="outline" className="text-[10px] capitalize">
                      Priority: {selectedTask.priority || "medium"}
                    </Badge>
                    {selectedTask.projectName && (
                      <span className="text-[11px] font-semibold text-foreground truncate">
                        {selectedTask.projectName}
                      </span>
                    )}
                  </div>
                  {selectedTask.description && (
                    <p className="text-[11px] text-muted-foreground whitespace-pre-line leading-relaxed">
                      {String(selectedTask.description)}
                    </p>
                  )}
                </div>
              )}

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
                      <option value="blocked">Blocked / On Hold</option>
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
                  setLocation(`/projects/${pid}?tab=tasks`);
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
                    await invalidateWorkflowQueries(queryClient, selectedTask.projectId);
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
