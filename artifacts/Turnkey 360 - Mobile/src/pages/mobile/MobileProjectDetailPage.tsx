import { useState, useEffect, useMemo } from "react";
import { useParams, useSearch, Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetProject,
  getGetProjectQueryKey,
  useListTasks,
  getListTasksQueryKey,
  useUpdateTask,
  useCreateTask,
  useListBudgetItems,
  getListBudgetItemsQueryKey,
  useListRaBills,
  getListRaBillsQueryKey,
  useListDocuments,
  getListDocumentsQueryKey,
  useListPunchListItems,
  getListPunchListItemsQueryKey,
  useUpdatePunchListItem,
  useListCommunications,
  getListCommunicationsQueryKey,
  useUpdateProject,
  useGetCurrentUser,
  type Project,
} from "@workspace/api-client-react";
import { canViewCommercials, getAllowedProjectTabsForRole } from "@/lib/role-navigation";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { downloadAuthenticated, formatFriendlyErrorMessage, parseJsonResponseSafely } from "@/lib/authFetch";
import { OperationalStatusReviewCard, ProjectFinancialComparisonPanel } from "@/components/projects/ProjectReviewPanels";
import { MySiteExpenseRequestsCard } from "@/components/field/MySiteExpenseRequestsCard";
import { useMobileProject } from "@/components/layout/mobile/MobileProjectContext";
import { PromptInputDialog } from "@/components/common/PromptInputDialog";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StepDprWizardModal } from "@/components/field/StepDprWizardModal";
import { QuickPunchDialog } from "@/components/field/QuickPunchDialog";
import { PocketDrawingsModal } from "@/components/field/PocketDrawingsModal";
import { ProjectQualityTab } from "@/components/field/ProjectQualityTab";
import { ProjectLabourTab } from "@/components/field/ProjectLabourTab";
import { ProjectEquipmentTab } from "@/components/field/ProjectEquipmentTab";
import { ClientTransparencyView } from "@/components/field/ClientTransparencyView";
import { ProjectVariationsTab } from "@/components/field/ProjectVariationsTab";
import { NewDocumentDialog } from "@/components/dialogs/communication-dialogs";
import { ResolvedImage } from "@/components/common/ResolvedImage";
import { RichTextViewer } from "@/components/mobile/RichTextViewer";
import {
  MobileApprovalDetailDialog,
  MobileApprovalItem,
} from "@/components/mobile/MobileApprovalDetailDialog";
import { invalidateWorkflowQueries } from "@/lib/queryInvalidation";
import { useToast } from "@/hooks/use-toast";
import {
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  MapPin,
  Calendar,
  CheckCircle2,
  AlertCircle,
  HardHat,
  ShieldCheck,
  Users,
  Truck,
  Banknote,
  FileText,
  Compass,
  Award,
  Scale,
  Plus,
  Download,
  Eye,
  ArrowRight,
  ClipboardList,
  CheckCheck,
} from "lucide-react";
import { formatMoney } from "@/lib/currency";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

const LIFECYCLE = [
  { key: "planning", label: "Planning" },
  { key: "procurement", label: "Procurement" },
  { key: "execution", label: "Execution" },
  { key: "qc", label: "QC & Testing" },
  { key: "handover", label: "Handover" },
  { key: "archived", label: "Archived" },
] as const;

type Stage = (typeof LIFECYCLE)[number]["key"];

function nextStage(current: string): Stage | null {
  const idx = LIFECYCLE.findIndex((s) => s.key === current);
  return idx >= 0 && idx < LIFECYCLE.length - 1 ? LIFECYCLE[idx + 1].key : null;
}

const INR = { format: (v: number) => formatMoney(v) };

function extractDprMeta(content?: string | null): any | null {
  if (!content) return null;
  const m = content.match(/\[DPR_META\]([\s\S]*?)\[\/DPR_META\]/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

export default function MobileProjectDetailPage() {
  const { id } = useParams();
  const searchStr = useSearch();
  const projectId = parseInt(id || "0", 10);
  const qc = useQueryClient();
  const { toast } = useToast();
  const { activeProjectId, selectProject } = useMobileProject();

  const { data: user } = useGetCurrentUser();
  const role = user?.activeRole || "viewer";
  const canSeeBudget = canViewCommercials(role);
  const { isModuleEnabled, terminology } = useTenantConfig();
  const dprLabel = terminology.dprLabel || "Daily Report";
  const defectLabel = terminology.defectLabel || "Snag";
  const workforceLabel = terminology.workforceLabel || "Workforce";
  const clientLabel = terminology.clientLabel || "Client";
  const projectLabel = terminology.projectLabel || "Project";
  const allowedTabs = useMemo(() => {
    const tabModuleMap: Record<string, string> = {
      tasks: "tasks",
      dpr: "dpr",
      punchlist: "quality",
      quality: "quality",
      labour: "workforce",
      equipment: "equipment",
      budget: "finance",
      variations: "finance",
      documents: "documents",
      "client-portal": "documents",
    };
    return new Set(
      getAllowedProjectTabsForRole(role).filter((tabId) => {
        const modKey = tabModuleMap[tabId];
        return !modKey || isModuleEnabled(modKey);
      })
    );
  }, [role, isModuleEnabled]);
  const canManageProject = ["super_admin", "admin", "project_manager"].includes(role);
  const canFieldExecute = ["super_admin", "admin", "project_manager", "engineer", "supervisor", "qa_engineer"].includes(role);
  const canUpdateTasks = ["super_admin", "admin", "project_manager", "engineer", "supervisor", "qa_engineer", "subcontractor"].includes(role);

  const { data: project, isLoading, isError, error: projectError, refetch: refetchProject } = useGetProject(projectId, {
    query: { enabled: !!projectId, queryKey: getGetProjectQueryKey(projectId) },
  });

  const enabled = !!projectId;
  const { data: tasks } = useListTasks({ projectId }, { query: { enabled: enabled && allowedTabs.has("tasks"), queryKey: getListTasksQueryKey({ projectId }) } });
  const { data: budgetItems } = useListBudgetItems(projectId, { query: { enabled: enabled && canSeeBudget && allowedTabs.has("budget"), queryKey: getListBudgetItemsQueryKey(projectId) } });
  const { data: raBills } = useListRaBills({ projectId }, { query: { enabled: enabled && canSeeBudget && allowedTabs.has("budget"), queryKey: getListRaBillsQueryKey({ projectId }) } });
  const { data: documents } = useListDocuments({ projectId }, { query: { enabled: enabled && allowedTabs.has("documents"), queryKey: getListDocumentsQueryKey({ projectId }) } });
  const { data: punchItems } = useListPunchListItems({ projectId }, { query: { enabled: enabled && allowedTabs.has("punchlist"), queryKey: getListPunchListItemsQueryKey({ projectId }) } });
  const { data: communications } = useListCommunications({ projectId }, { query: { enabled: enabled && allowedTabs.has("dpr") && isModuleEnabled("communications"), queryKey: getListCommunicationsQueryKey({ projectId }) } });

  const updateProject = useUpdateProject();
  const updateTask = useUpdateTask();
  const createTask = useCreateTask();
  const updatePunch = useUpdatePunchListItem();

  const [activeTab, setActiveTab] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const param = new URLSearchParams(window.location.search).get("tab");
      if (param) {
        if (param === "rabills" || param === "commercial-billing") return "budget";
        return param;
      }
    }
    return "overview";
  });

  useEffect(() => {
    const param = new URLSearchParams(searchStr).get("tab");
    if (param) {
      const normalized = param === "rabills" || param === "commercial-billing" ? "budget" : param;
      if (allowedTabs.has(normalized)) {
        setActiveTab(normalized);
      }
    }
  }, [searchStr, projectId, allowedTabs]);

  useEffect(() => {
    if (!allowedTabs.has(activeTab)) {
      setActiveTab("overview");
    }
  }, [allowedTabs, activeTab]);

  const handleTabChange = (tab: string) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.replaceState({}, "", url.toString());
    }
  };

  const [teamExpanded, setTeamExpanded] = useState(false);
  const [lifecycleExpanded, setLifecycleExpanded] = useState(false);
  const [dprOpen, setDprOpen] = useState(false);
  const [punchOpen, setPunchOpen] = useState(false);
  const [drawingsOpen, setDrawingsOpen] = useState(false);
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<any | null>(null);
  const [revisionDprTarget, setRevisionDprTarget] = useState<any | null>(null);
  const [submittingRevision, setSubmittingRevision] = useState(false);
  const [detailDprItem, setDetailDprItem] = useState<MobileApprovalItem | null>(null);

  const [selectedTask, setSelectedTask] = useState<any | null>(null);
  const [taskProgress, setTaskProgress] = useState(0);
  const [taskStatus, setTaskStatus] = useState("in_progress");

  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState("medium");

  const typedProject = project as Project | undefined;
  const projectTasks = useMemo(() => (tasks || []).filter((t) => t.projectId === projectId), [tasks, projectId]);
  const projectBudget = useMemo(() => (budgetItems || []).filter((b) => b.projectId === projectId), [budgetItems, projectId]);
  const projectRaBills = useMemo(() => (raBills || []).filter((r) => r.projectId === projectId), [raBills, projectId]);
  const projectDocs = useMemo(() => (documents || []).filter((d) => d.projectId === projectId), [documents, projectId]);
  const projectPunch = useMemo(() => (punchItems || []).filter((p) => p.projectId === projectId), [punchItems, projectId]);
  const projectDprs = useMemo(
    () =>
      (communications || []).filter(
        (c) =>
          c.projectId === projectId &&
          (String((c as any).communicationType || "").toLowerCase() === "dpr" ||
            String(c.subject || "").startsWith("DPR"))
      ),
    [communications, projectId]
  );

  if (isLoading) {
    return (
      <div className="space-y-3 pt-2 pb-6">
        <div className="h-32 rounded-2xl bg-muted/60 animate-pulse" />
        <div className="h-10 rounded-xl bg-muted/60 animate-pulse" />
        <div className="h-44 rounded-2xl bg-muted/60 animate-pulse" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-destructive">
          {formatFriendlyErrorMessage(projectError, "Unable to load this project right now.")}
        </p>
        <div className="flex justify-center gap-2">
          <Button size="sm" variant="outline" className="rounded-xl" onClick={() => refetchProject()}>
            Try Again
          </Button>
          <Link href="/projects">
            <Button size="sm" variant="ghost" className="rounded-xl">
              Back to Projects
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  if (!typedProject) {
    return (
      <div className="p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-destructive">Project not found or inaccessible.</p>
        <Link href="/projects">
          <Button size="sm" variant="outline" className="rounded-xl">
            Back to Projects
          </Button>
        </Link>
      </div>
    );
  }

  const openPunchCount = projectPunch.filter((p) => p.status === "open" || p.status === "in_progress").length;
  const completedTasksCount = projectTasks.filter((t) => t.status === "completed").length;
  const totalBudgeted = projectBudget.reduce((s, b) => s + Number(b.budgeted || 0), 0);
  const totalCommitted = projectBudget.reduce((s, b) => s + Number(b.committed || 0), 0);
  const totalActual = projectBudget.reduce((s, b) => s + Number(b.actual || 0), 0);
  const next = nextStage(typedProject.status);
  const currentStageIdx = LIFECYCLE.findIndex((s) => s.key === typedProject.status);
  const isCurrentActiveSite = activeProjectId === typedProject.id;

  const tabs = [
    { id: "overview", label: "Overview", icon: ClipboardList },
    { id: "tasks", label: `Tasks (${projectTasks.length})`, icon: CheckCircle2 },
    { id: "dpr", label: `${dprLabel} (${projectDprs.length})`, icon: HardHat },
    { id: "punchlist", label: `${defectLabel}s${openPunchCount > 0 ? ` (${openPunchCount})` : ""}`, icon: AlertCircle },
    { id: "quality", label: "Quality", icon: ShieldCheck },
    { id: "labour", label: workforceLabel, icon: Users },
    { id: "equipment", label: "Equipment", icon: Truck },
    ...(canSeeBudget
      ? [
          { id: "budget", label: "Money & Bills", icon: Banknote },
          { id: "variations", label: "Variations", icon: Scale },
        ]
      : []),
    { id: "documents", label: `Files (${projectDocs.length})`, icon: FileText },
    { id: "client-portal", label: `${clientLabel} Portal`, icon: Award },
  ].filter((t) => allowedTabs.has(t.id));

  const isImageFile = (name = "") => /\.(jpg|jpeg|png|webp|gif|heic|heif)$/i.test(name);

  return (
    <div className="space-y-3.5 pb-6 overflow-x-hidden">
      {/* Compact Top Navigation Row */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <Link href="/projects">
          <Button variant="ghost" size="sm" className="h-8 px-2 -ml-1 rounded-xl text-xs gap-1">
            <ChevronLeft className="w-4 h-4" />
            <span>Projects</span>
          </Button>
        </Link>

        <div className="flex items-center gap-1.5">
          {!isCurrentActiveSite && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 rounded-xl text-xs px-2.5"
              onClick={() => {
                selectProject(typedProject.id, typedProject.name);
                toast({ title: "Active Site Updated", description: typedProject.name });
              }}
            >
              Set Active Site
            </Button>
          )}
          {canManageProject && next && (
            <Button
              size="sm"
              className="h-8 rounded-xl text-xs px-2.5 gap-1"
              onClick={() => setAdvanceOpen(true)}
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>{LIFECYCLE.find((s) => s.key === next)?.label}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Hero Summary Card */}
      <Card className="rounded-2xl border-border/80 bg-card shadow-xs">
        <CardContent className="p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <Badge variant="secondary" className="capitalize text-[10px] px-2 py-0.5 font-semibold">
                  {typedProject.status.replace(/_/g, " ")}
                </Badge>
                {typedProject.type && (
                  <span className="text-[11px] font-medium text-muted-foreground">{typedProject.type}</span>
                )}
              </div>
              <h1 className="text-lg font-black tracking-tight text-foreground leading-snug break-words">
                {typedProject.name}
              </h1>
              {typedProject.clientName && (
                <p className="text-xs text-muted-foreground truncate">Client: {typedProject.clientName}</p>
              )}
            </div>

            <div className="flex flex-col items-center shrink-0">
              <div className="w-12 h-12 rounded-full bg-primary/10 border-2 border-primary/30 flex items-center justify-center">
                <span className="text-xs font-black text-primary">{typedProject.progress ?? 0}%</span>
              </div>
              <span className="text-[9px] text-muted-foreground mt-0.5">Done</span>
            </div>
          </div>

          <div className="pt-2 border-t border-border/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1 min-w-0 truncate">
              <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="truncate">{typedProject.location || "No location set"}</span>
            </span>
            {typedProject.endDate && (
              <span className="flex items-center gap-1 font-mono shrink-0">
                <Calendar className="w-3 h-3" />
                Due {typedProject.endDate}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Scrollable Mobile Section Pills (directly visible near top) */}
      <div
        role="tablist"
        aria-label="Project sections"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar touch-pan-x overscroll-x-contain py-0.5"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={(e) => {
                handleTabChange(tab.id);
                e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
              }}
              className={cn(
                "flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold shrink-0 transition-all border",
                active
                  ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                  : "bg-card text-muted-foreground border-border/80 hover:text-foreground"
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ── OVERVIEW TAB ── */}
      {activeTab === "overview" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Card className="rounded-xl border-border/80">
              <CardContent className="p-3">
                <span className="text-[10px] font-semibold uppercase text-muted-foreground">Tasks Done</span>
                <p className="text-base font-black text-foreground mt-0.5">
                  {completedTasksCount}/{projectTasks.length}
                </p>
                <Progress
                  value={projectTasks.length ? (completedTasksCount / projectTasks.length) * 100 : 0}
                  className="h-1.5 mt-1.5"
                />
              </CardContent>
            </Card>
            <Card className="rounded-xl border-border/80">
              <CardContent className="p-3">
                <span className="text-[10px] font-semibold uppercase text-muted-foreground">Open Snags</span>
                <p className="text-base font-black text-amber-600 mt-0.5">{openPunchCount}</p>
                <span className="text-[10px] text-muted-foreground">
                  {projectPunch.length - openPunchCount} resolved
                </span>
              </CardContent>
            </Card>
            {canSeeBudget && (
              <>
                <Card className="rounded-xl border-border/80">
                  <CardContent className="p-3">
                    <span className="text-[10px] font-semibold uppercase text-muted-foreground">Budget</span>
                    <p className="text-sm font-black font-mono text-foreground mt-0.5">
                      {INR.format(totalBudgeted || Number(typedProject.budget || 0))}
                    </p>
                  </CardContent>
                </Card>
                <Card className="rounded-xl border-border/80">
                  <CardContent className="p-3">
                    <span className="text-[10px] font-semibold uppercase text-muted-foreground">Spent</span>
                    <p
                      className={cn(
                        "text-sm font-black font-mono mt-0.5",
                        totalActual > totalBudgeted ? "text-destructive" : "text-emerald-600"
                      )}
                    >
                      {INR.format(totalActual)}
                    </p>
                  </CardContent>
                </Card>
              </>
            )}
          </div>

          {canFieldExecute && (
            <div className="grid grid-cols-2 gap-2">
              <Button
                size="sm"
                className="h-10 rounded-xl text-xs font-bold gap-1.5"
                onClick={() => setDprOpen(true)}
              >
                <HardHat className="w-4 h-4" /> Log Daily DPR
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-10 rounded-xl text-xs font-semibold gap-1.5"
                onClick={() => setPunchOpen(true)}
              >
                <AlertCircle className="w-4 h-4 text-rose-500" /> Report Snag
              </Button>
            </div>
          )}

          {typedProject.description && (
            <Card className="rounded-xl border-border/80">
              <CardContent className="p-3.5 space-y-1">
                <h3 className="text-xs font-bold text-foreground">Scope Summary</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{typedProject.description}</p>
              </CardContent>
            </Card>
          )}

          <OperationalStatusReviewCard
            compact
            review={(typedProject as any).operationalReview}
            onSelectTab={(tab) => handleTabChange(tab)}
          />

          {!["viewer", "subcontractor", "sales_manager"].includes(role) && (
            <MySiteExpenseRequestsCard
              projectId={projectId}
              compact
              maxItems={4}
              title="My Expense Requests"
            />
          )}

          {canSeeBudget && (typedProject as any).financialSummary && (
            <ProjectFinancialComparisonPanel
              compact
              financials={(typedProject as any).financialSummary}
            />
          )}

          {/* Collapsible Team Governance */}
          <Card className="rounded-xl border-border/80">
            <button
              type="button"
              onClick={() => setTeamExpanded((v) => !v)}
              className="w-full p-3.5 flex items-center justify-between text-left"
            >
              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <Users className="w-4 h-4 text-primary" /> Project Team
              </span>
              {teamExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {teamExpanded && (
              <CardContent className="px-3.5 pb-3.5 pt-0 divide-y divide-border/60 text-xs">
                {[
                  { label: "Project Manager", user: (typedProject as any).projectManager },
                  { label: "Site Engineer", user: (typedProject as any).siteEngineer },
                  { label: "Site Supervisor", user: (typedProject as any).siteSupervisor },
                  { label: "QA / QC Engineer", user: (typedProject as any).qaEngineer },
                  { label: "Storekeeper", user: (typedProject as any).storekeeper },
                  { label: "Subcontractor", user: (typedProject as any).subcontractor },
                  { label: "Accountant", user: (typedProject as any).accountant },
                  { label: "Procurement", user: (typedProject as any).procurementOfficer },
                  { label: "Sales Manager", user: (typedProject as any).salesManager },
                  { label: "Client / PMC", user: (typedProject as any).clientPmc },
                ].map((m) => (
                  <div key={m.label} className="py-2 flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{m.label}</span>
                    <span className="font-semibold text-foreground truncate">
                      {m.user?.name || "Unassigned"}
                    </span>
                  </div>
                ))}
              </CardContent>
            )}
          </Card>

          {/* Collapsible Lifecycle */}
          <Card className="rounded-xl border-border/80">
            <button
              type="button"
              onClick={() => setLifecycleExpanded((v) => !v)}
              className="w-full p-3.5 flex items-center justify-between text-left"
            >
              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <CheckCheck className="w-4 h-4 text-primary" /> Stage: {LIFECYCLE[currentStageIdx]?.label || typedProject.status}
              </span>
              {lifecycleExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {lifecycleExpanded && (
              <CardContent className="px-3.5 pb-3.5 pt-0 space-y-2 text-xs">
                {LIFECYCLE.map((st, idx) => {
                  const done = idx < currentStageIdx;
                  const current = idx === currentStageIdx;
                  return (
                    <div key={st.key} className="flex items-center gap-2.5">
                      <span
                        className={cn(
                          "w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0",
                          done
                            ? "bg-primary text-primary-foreground"
                            : current
                            ? "bg-amber-500 text-white"
                            : "bg-muted text-muted-foreground"
                        )}
                      >
                        {done ? "✓" : idx + 1}
                      </span>
                      <span className={cn("font-semibold", current ? "text-amber-600" : done ? "text-foreground" : "text-muted-foreground")}>
                        {st.label}
                      </span>
                    </div>
                  );
                })}
              </CardContent>
            )}
          </Card>
        </div>
      )}

      {/* ── TASKS TAB ── */}
      {activeTab === "tasks" && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {completedTasksCount}/{projectTasks.length} tasks done
            </span>
            {canManageProject && (
              <Button size="sm" className="h-8 rounded-xl text-xs gap-1" onClick={() => setNewTaskOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> Add Task
              </Button>
            )}
          </div>

          {projectTasks.length === 0 ? (
            <Card className="rounded-xl p-8 text-center text-xs text-muted-foreground">
              No tasks added to this project yet.
            </Card>
          ) : (
            projectTasks.map((t) => (
              <Card
                key={t.id}
                onClick={() => {
                  setSelectedTask(t);
                  setTaskProgress(Number(t.progress ?? 0));
                  setTaskStatus(t.status || "todo");
                }}
                className="rounded-xl border-border/80 cursor-pointer hover:border-primary/40 active:scale-[0.99] transition-all"
              >
                <CardContent className="p-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-foreground truncate">{t.title}</p>
                    <p className="text-[11px] text-muted-foreground capitalize mt-0.5 truncate">
                      {(t.status || "todo").replace(/_/g, " ")}
                      {t.assignedToName ? ` · ${t.assignedToName}` : ""}
                      {t.endDate ? ` · Due ${t.endDate.slice(0, 10)}` : ""}
                    </p>
                  </div>
                  <Badge
                    variant={t.status === "completed" ? "default" : "outline"}
                    className={cn("text-[10px] shrink-0", t.status === "completed" && "bg-emerald-600 text-white")}
                  >
                    {t.progress ?? 0}%
                  </Badge>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {/* ── DPR TAB ── */}
      {activeTab === "dpr" && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">{projectDprs.length} DPR report(s)</span>
            {canFieldExecute && (
              <Button size="sm" className="h-8 rounded-xl text-xs gap-1" onClick={() => setDprOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> Submit DPR
              </Button>
            )}
          </div>

          {projectDprs.length === 0 ? (
            <Card className="rounded-xl p-8 text-center text-xs text-muted-foreground">
              No DPR entries recorded yet.
            </Card>
          ) : (
            projectDprs.map((d) => {
              const meta = extractDprMeta(d.content);
              const dprPhotos: any[] = Array.isArray(meta?.photos) ? meta.photos : [];
              const statusMatch = (d.subject || "").match(/\[STATUS:\s*([^\]]+)\]/i);
              const dprStatus = String(meta?.status || statusMatch?.[1] || "submitted").toLowerCase().trim();
              const cleanSubject = (d.subject || "").replace(/\s*\[STATUS:[^\]]+\]/i, "").trim();
              const isPendingDpr = dprStatus === "submitted" || dprStatus === "revision_requested";

              const handleMobileDprAction = async (action: "approve" | "revision") => {
                if (action === "revision") {
                  setRevisionDprTarget(d);
                  return;
                }
                try {
                  const res = await fetch(`/api/dpr/${d.id}/approve`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "include",
                    body: JSON.stringify({}),
                  });
                  await parseJsonResponseSafely(res);
                  await invalidateWorkflowQueries(qc, projectId);
                  toast({
                    title: "DPR Approved",
                    description: `${projectLabel} progress verified and updated.`,
                  });
                } catch (err: any) {
                  toast({
                    title: "Action failed",
                    description: formatFriendlyErrorMessage(err, "Unable to update DPR."),
                    variant: "destructive",
                  });
                }
              };

              return (
                <Card key={d.id} className="rounded-xl border-border/80">
                  <CardContent className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">{cleanSubject || d.subject}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {d.communicationDate ? format(new Date(d.communicationDate), "dd MMM yyyy, h:mm a") : ""}
                          {meta?.totalLabour != null ? ` · ${meta.totalLabour} workers` : ""}
                          {dprStatus === "approved" && meta?.approvedBy ? ` · Approved by ${meta.approvedBy}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[9px] capitalize",
                            dprStatus === "approved"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                              : dprStatus === "revision_requested"
                                ? "bg-amber-50 text-amber-700 border-amber-300"
                                : "bg-blue-50 text-blue-700 border-blue-300"
                          )}
                        >
                          {dprStatus.replace(/_/g, " ")}
                        </Badge>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[10px] gap-1"
                          onClick={() =>
                            setDetailDprItem({
                              id: d.id,
                              type: "dpr",
                              title: cleanSubject || d.subject,
                              referenceNumber: `DPR-${String(d.id).padStart(4, "0")}`,
                              projectId,
                              projectName: typedProject.name,
                              requesterOrVendor: `Logged by ${meta?.supervisor || d.participants || "Site Engineer"}`,
                              amountOrQuantity: `${meta?.totalLabour ?? 0} Workers`,
                              status: dprStatus,
                              details: meta?.workExecuted || d.content || undefined,
                              photos: dprPhotos,
                              createdAt: d.communicationDate,
                              pdfUrl: `/api/reports/dpr/${d.id}/pdf`,
                              revisionNotes: meta?.revisionNotes || null,
                              rawMeta: meta,
                            })
                          }
                        >
                          <Eye className="w-3 h-3" /> View
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[10px] gap-1"
                          onClick={() => {
                            void downloadAuthenticated(`/api/reports/dpr/${d.id}/pdf`, { openInTab: true }).catch((e) =>
                              toast({
                                variant: "destructive",
                                title: "PDF Download Failed",
                                description: formatFriendlyErrorMessage(e, "Could not open PDF."),
                              })
                            );
                          }}
                        >
                          <Download className="w-3 h-3" /> PDF
                        </Button>
                      </div>
                    </div>

                    {meta && (meta.weather || meta.skilledLabour != null || meta.hindrances) && (
                      <div className="flex flex-wrap gap-1.5 text-[10px]">
                        {(meta.skilledLabour != null || meta.unSkilledLabour != null) && (
                          <Badge variant="secondary" className="text-[10px] font-normal">
                            Skilled {meta.skilledLabour ?? 0} · Unskilled {meta.unSkilledLabour ?? 0}
                          </Badge>
                        )}
                        {meta.weather && (
                          <Badge variant="outline" className="text-[10px] font-normal capitalize">
                            Weather: {meta.weather}
                          </Badge>
                        )}
                        {meta.hindrances && (
                          <Badge variant="outline" className="text-[10px] font-normal text-rose-700 border-rose-300 bg-rose-50">
                            Hindrance Logged
                          </Badge>
                        )}
                      </div>
                    )}

                    {dprStatus === "revision_requested" && meta?.revisionNotes && (
                      <div className="p-2 rounded-lg border border-amber-300 bg-amber-50/70 text-[11px] text-amber-900">
                        <span className="font-bold">Revision Requested: </span>
                        {meta.revisionNotes}
                      </div>
                    )}

                    {meta?.workExecuted ? (
                      <RichTextViewer content={meta.workExecuted} />
                    ) : (
                      <RichTextViewer content={d.content} />
                    )}
                    {dprPhotos.length > 0 && (
                      <div className="flex items-center gap-2 overflow-x-auto pt-1">
                        {dprPhotos.map((p, idx) => (
                          <div key={idx} className="w-16 h-16 rounded-lg overflow-hidden border shrink-0 bg-muted">
                            <ResolvedImage
                              src={typeof p === "string" ? p : p?.url}
                              alt={typeof p === "string" ? `DPR Photo ${idx + 1}` : p?.caption || "DPR Photo"}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {canManageProject && isPendingDpr && (
                      <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-border/50">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px] text-amber-700 border-amber-300"
                          onClick={() => void handleMobileDprAction("revision")}
                        >
                          Revise
                        </Button>
                        <Button
                          size="sm"
                          className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                          onClick={() => void handleMobileDprAction("approve")}
                        >
                          Approve
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* ── PUNCH LIST / SNAGS TAB ── */}
      {activeTab === "punchlist" && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {openPunchCount} open · {projectPunch.length - openPunchCount} resolved
            </span>
            {canFieldExecute && (
              <Button size="sm" className="h-8 rounded-xl text-xs gap-1" onClick={() => setPunchOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> Report Snag
              </Button>
            )}
          </div>

          {projectPunch.length === 0 ? (
            <Card className="rounded-xl p-8 text-center text-xs text-muted-foreground">
              No defects or punch list items logged.
            </Card>
          ) : (
            projectPunch.map((item) => {
              const isResolved = item.status === "resolved" || item.status === "closed";
              return (
                <Card key={item.id} className="rounded-xl border-border/80">
                  <CardContent className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground">{item.title}</p>
                        <p className="text-[10px] text-muted-foreground capitalize mt-0.5">
                          {item.category || "general"} · {item.priority || "medium"} priority
                        </p>
                      </div>
                      <Badge
                        variant={isResolved ? "secondary" : "outline"}
                        className={cn("text-[9px] capitalize shrink-0", !isResolved && "border-rose-400 text-rose-700")}
                      >
                        {(item.status || "open").replace(/_/g, " ")}
                      </Badge>
                    </div>
                    {item.description && <RichTextViewer content={item.description} />}
                    {canFieldExecute && (
                      <div className="pt-1 flex justify-end">
                        <Button
                          size="sm"
                          variant={isResolved ? "outline" : "secondary"}
                          className="h-7 text-[11px] rounded-lg"
                          disabled={updatePunch.isPending}
                          onClick={async () => {
                            try {
                              await updatePunch.mutateAsync({
                                id: item.id,
                                data: {
                                  title: item.title,
                                  projectId,
                                  status: (isResolved ? "open" : "resolved") as any,
                                } as any,
                              });
                              await invalidateWorkflowQueries(qc, projectId);
                              toast({ title: isResolved ? "Snag Reopened" : "Snag Marked Resolved" });
                            } catch {
                              toast({ title: "Could not update snag", variant: "destructive" });
                            }
                          }}
                        >
                          {isResolved ? "Reopen" : "Mark Resolved"}
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* ── QUALITY / WORKFORCE / EQUIPMENT / VARIATIONS / CLIENT PORTAL ── */}
      {activeTab === "quality" && (
        <ProjectQualityTab
          projectId={projectId}
          projectStage={typedProject.status}
          canManage={["super_admin", "admin", "qa_engineer", "engineer", "project_manager"].includes(role)}
        />
      )}
      {activeTab === "labour" && <ProjectLabourTab projectId={projectId} />}
      {activeTab === "equipment" && <ProjectEquipmentTab projectId={projectId} />}
      {activeTab === "variations" && canSeeBudget && <ProjectVariationsTab projectId={projectId} canManage={canSeeBudget} />}
      {activeTab === "client-portal" && (
        <ClientTransparencyView projectId={projectId} canViewFinancials={canSeeBudget || role === "viewer"} />
      )}

      {/* ── MONEY & BILLS (MOBILE CARDS) ── */}
      {activeTab === "budget" && canSeeBudget && (
        <div className="space-y-3">
          <ProjectFinancialComparisonPanel
            compact
            financials={(typedProject as any).financialSummary}
          />
          <div className="grid grid-cols-3 gap-2 text-center">
            <Card className="rounded-xl">
              <CardContent className="p-2.5">
                <span className="text-[10px] text-muted-foreground block">Budgeted</span>
                <span className="text-xs font-black font-mono">{INR.format(totalBudgeted)}</span>
              </CardContent>
            </Card>
            <Card className="rounded-xl">
              <CardContent className="p-2.5">
                <span className="text-[10px] text-muted-foreground block">Committed</span>
                <span className="text-xs font-black font-mono text-amber-600">{INR.format(totalCommitted)}</span>
              </CardContent>
            </Card>
            <Card className="rounded-xl">
              <CardContent className="p-2.5">
                <span className="text-[10px] text-muted-foreground block">Actual</span>
                <span className="text-xs font-black font-mono text-emerald-600">{INR.format(totalActual)}</span>
              </CardContent>
            </Card>
          </div>

          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Cost Codes ({projectBudget.length})
          </h3>
          {projectBudget.length === 0 ? (
            <Card className="rounded-xl p-6 text-center text-xs text-muted-foreground">No budget items yet.</Card>
          ) : (
            projectBudget.map((b) => (
              <Card key={b.id} className="rounded-xl border-border/80">
                <CardContent className="p-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-foreground truncate">{b.description}</p>
                    <p className="text-[10px] font-mono text-muted-foreground">{b.costCode}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-black font-mono block">{INR.format(b.budgeted)}</span>
                    <span className="text-[10px] text-muted-foreground">Spent {INR.format(b.actual)}</span>
                  </div>
                </CardContent>
              </Card>
            ))
          )}

          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground pt-1">
            RA Bills ({projectRaBills.length})
          </h3>
          {projectRaBills.length === 0 ? (
            <Card className="rounded-xl p-6 text-center text-xs text-muted-foreground">No RA bills raised yet.</Card>
          ) : (
            projectRaBills.map((ra) => (
              <Card key={ra.id} className="rounded-xl border-border/80">
                <CardContent className="p-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-foreground truncate">
                      {ra.billNumber} · {ra.description || "Running Bill"}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {ra.milestone || (ra.createdAt ? ra.createdAt.slice(0, 10) : "Current cycle")}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-black font-mono block">{INR.format(ra.amount)}</span>
                    <Badge variant="outline" className="text-[9px] capitalize mt-0.5">
                      {ra.status.replace(/_/g, " ")}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {/* ── DOCUMENTS & DRAWINGS ── */}
      {activeTab === "documents" && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <Button
              size="sm"
              variant="outline"
              className="h-8 rounded-xl text-xs gap-1"
              onClick={() => setDrawingsOpen(true)}
            >
              <Compass className="w-3.5 h-3.5 text-primary" /> Pocket Drawings
            </Button>
            <NewDocumentDialog
              trigger={
                <Button size="sm" className="h-8 rounded-xl text-xs gap-1">
                  <Plus className="w-3.5 h-3.5" /> Upload
                </Button>
              }
            />
          </div>

          {projectDocs.length === 0 ? (
            <Card className="rounded-xl p-8 text-center text-xs text-muted-foreground">
              No files uploaded for this site yet.
            </Card>
          ) : (
            projectDocs.map((doc) => (
              <Card key={doc.id} className="rounded-xl border-border/80">
                <CardContent className="p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-foreground truncate">{doc.fileName}</p>
                    <p className="text-[10px] text-muted-foreground capitalize">
                      {doc.category} · Rev {doc.version ?? 1}
                    </p>
                  </div>
                  {doc.fileUrl && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setPreviewDoc(doc)}>
                        <Eye className="w-4 h-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        onClick={async () => {
                          if (!doc.fileUrl) return;
                          try {
                            await downloadAuthenticated(doc.fileUrl, { filename: doc.fileName, openInTab: true });
                          } catch (err: any) {
                            toast({
                              title: "Unable to open file",
                              description: formatFriendlyErrorMessage(err, "Please try again."),
                              variant: "destructive",
                            });
                          }
                        }}
                      >
                        <Download className="w-4 h-4" />
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Modals */}
      {dprOpen && <StepDprWizardModal open={dprOpen} onOpenChange={setDprOpen} defaultProjectId={projectId} />}
      {punchOpen && <QuickPunchDialog open={punchOpen} onOpenChange={setPunchOpen} defaultProjectId={projectId} />}
      {drawingsOpen && (
        <PocketDrawingsModal
          open={drawingsOpen}
          onOpenChange={setDrawingsOpen}
          projectId={projectId}
          projectName={typedProject.name}
        />
      )}

      {/* Stage Advance Dialog */}
      <Dialog open={advanceOpen} onOpenChange={setAdvanceOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base">Advance Project Stage</DialogTitle>
            <DialogDescription className="text-xs">
              Move from <strong>{LIFECYCLE[currentStageIdx]?.label}</strong> to{" "}
              <strong>{LIFECYCLE.find((s) => s.key === next)?.label}</strong>?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-row gap-2">
            <Button variant="outline" size="sm" className="flex-1 rounded-xl" onClick={() => setAdvanceOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={updateProject.isPending}
              className="flex-1 rounded-xl"
              onClick={async () => {
                if (!next) return;
                try {
                  await updateProject.mutateAsync({
                    id: projectId,
                    data: { name: typedProject.name, status: next } as any,
                  });
                  await invalidateWorkflowQueries(qc, projectId);
                  setAdvanceOpen(false);
                  toast({ title: `Stage updated to ${LIFECYCLE.find((s) => s.key === next)?.label}` });
                } catch (err: any) {
                  toast({
                    title: "Cannot Advance Stage",
                    description: err?.message || "Update failed",
                    variant: "destructive",
                  });
                }
              }}
            >
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Task Progress Modal */}
      <Dialog open={Boolean(selectedTask)} onOpenChange={(o) => !o && setSelectedTask(null)}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base">{selectedTask?.title}</DialogTitle>
            <DialogDescription className="text-xs">
              {selectedTask?.assignedToName ? `Assigned to ${selectedTask.assignedToName}` : "Update completion percentage and status"}
              {selectedTask?.endDate ? ` · Due ${String(selectedTask.endDate).slice(0, 10)}` : ""}
            </DialogDescription>
          </DialogHeader>
          {selectedTask && (
            <div className="space-y-3 py-1 text-xs">
              {(selectedTask.description || selectedTask.priority) && (
                <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60 space-y-1.5">
                  <Badge variant="outline" className="text-[10px] capitalize">
                    Priority: {selectedTask.priority || "medium"}
                  </Badge>
                  {selectedTask.description && (
                    <p className="text-[11px] text-muted-foreground whitespace-pre-line leading-relaxed">
                      {String(selectedTask.description)}
                    </p>
                  )}
                </div>
              )}

              {canUpdateTasks ? (
                <>
                  <div className="flex justify-between font-semibold">
                    <span>Progress</span>
                    <span className="font-mono text-primary">{taskProgress}%</span>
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
                  <div className="grid grid-cols-5 gap-1">
                    {[0, 25, 50, 75, 100].map((pct) => (
                      <Button
                        key={pct}
                        type="button"
                        size="sm"
                        variant={taskProgress === pct ? "default" : "outline"}
                        className="h-7 text-[11px] px-0"
                        onClick={() => {
                          setTaskProgress(pct);
                          setTaskStatus(pct >= 100 ? "completed" : pct > 0 ? "in_progress" : "todo");
                        }}
                      >
                        {pct}%
                      </Button>
                    ))}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Status</Label>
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
                <p className="text-muted-foreground">
                  Status: {(selectedTask.status || "todo").replace(/_/g, " ")} ({selectedTask.progress ?? 0}%)
                </p>
              )}
            </div>
          )}
          <DialogFooter className="flex flex-row gap-2">
            <Button variant="outline" size="sm" className="flex-1 rounded-xl" onClick={() => setSelectedTask(null)}>
              Close
            </Button>
            {canUpdateTasks && (
              <Button
                size="sm"
                className="flex-1 rounded-xl"
                disabled={updateTask.isPending}
                onClick={async () => {
                  if (!selectedTask) return;
                  try {
                    await updateTask.mutateAsync({
                      id: selectedTask.id,
                      data: {
                        title: selectedTask.title,
                        projectId,
                        progress: taskProgress,
                        status: taskStatus as any,
                      } as any,
                    });
                    await invalidateWorkflowQueries(qc, projectId);
                    toast({ title: "Task Updated" });
                    setSelectedTask(null);
                  } catch {
                    toast({ title: "Failed to update task", variant: "destructive" });
                  }
                }}
              >
                Save Progress
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quick New Task Modal */}
      <Dialog open={newTaskOpen} onOpenChange={setNewTaskOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base">Add Project Task</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1 text-xs">
            <div className="space-y-1">
              <Label className="text-xs">Task Title</Label>
              <Input
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="e.g. Second floor electrical conduiting"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Priority</Label>
              <select
                value={newTaskPriority}
                onChange={(e) => setNewTaskPriority(e.target.value)}
                className="w-full h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>
          <DialogFooter className="flex flex-row gap-2">
            <Button variant="outline" size="sm" className="flex-1 rounded-xl" onClick={() => setNewTaskOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="flex-1 rounded-xl"
              disabled={!newTaskTitle.trim() || createTask.isPending}
              onClick={async () => {
                try {
                  await createTask.mutateAsync({
                    data: { projectId, title: newTaskTitle.trim(), priority: newTaskPriority as any, status: "todo" },
                  });
                  await invalidateWorkflowQueries(qc, projectId);
                  setNewTaskTitle("");
                  setNewTaskOpen(false);
                  toast({ title: "Task Created" });
                } catch (err: any) {
                  toast({
                    title: "Couldn't add task",
                    description: formatFriendlyErrorMessage(err, "Please check the task title and try again."),
                    variant: "destructive",
                  });
                }
              }}
            >
              Add Task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* File Preview Dialog */}
      <Dialog open={Boolean(previewDoc)} onOpenChange={(o) => !o && setPreviewDoc(null)}>
        <DialogContent className="max-w-sm rounded-2xl p-4">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold truncate">{previewDoc?.fileName}</DialogTitle>
          </DialogHeader>
          {previewDoc && (
            <div className="space-y-3">
              {isImageFile(previewDoc.fileName) ? (
                <ResolvedImage
                  src={previewDoc.fileUrl}
                  alt={previewDoc.fileName}
                  className="w-full max-h-[55dvh] object-contain rounded-xl border bg-muted/20"
                />
              ) : (
                <div className="p-6 text-center rounded-xl bg-muted/40 border text-xs text-muted-foreground">
                  {previewDoc.fileName}
                </div>
              )}
              <Button
                className="w-full rounded-xl text-xs gap-1.5"
                disabled={!previewDoc.fileUrl}
                onClick={async () => {
                  if (!previewDoc.fileUrl) return;
                  try {
                    await downloadAuthenticated(previewDoc.fileUrl, { filename: previewDoc.fileName, openInTab: true });
                  } catch (err: any) {
                    toast({
                      title: "Unable to open file",
                      description: formatFriendlyErrorMessage(err, "Please try again."),
                      variant: "destructive",
                    });
                  }
                }}
              >
                <Download className="w-4 h-4" /> Open / Download
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <MobileApprovalDetailDialog
        item={detailDprItem}
        open={Boolean(detailDprItem)}
        onOpenChange={(open) => {
          if (!open) setDetailDprItem(null);
        }}
        canAct={canManageProject}
        onActionComplete={() => {
          void refetchProject();
        }}
      />

      <PromptInputDialog
        open={Boolean(revisionDprTarget)}
        onOpenChange={(open) => {
          if (!open) setRevisionDprTarget(null);
        }}
        title="Request Report Revision"
        label="Revision notes for team"
        defaultValue="Please verify quantities and update photos."
        confirmLabel="Send for Revision"
        busy={submittingRevision}
        onConfirm={async (val) => {
          if (!revisionDprTarget) return;
          setSubmittingRevision(true);
          try {
            const res = await fetch(`/api/dpr/${revisionDprTarget.id}/request-revision`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              body: JSON.stringify({ notes: val || "Please update and resubmit report." }),
            });
            await parseJsonResponseSafely(res);
            await invalidateWorkflowQueries(qc, projectId);
            setRevisionDprTarget(null);
            toast({ title: "Revision Requested", description: "Returned to team for updates." });
          } catch (err: any) {
            toast({
              title: "Action failed",
              description: formatFriendlyErrorMessage(err, "Unable to request revision."),
              variant: "destructive",
            });
          } finally {
            setSubmittingRevision(false);
          }
        }}
      />
    </div>
  );
}
