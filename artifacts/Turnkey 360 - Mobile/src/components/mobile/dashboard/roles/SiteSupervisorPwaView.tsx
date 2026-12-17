import { useState, useMemo, useEffect, useRef } from "react";
import { consumePendingMobileAction, MOBILE_ACTION_EVENT } from "@/lib/mobile-actions";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PwaKpiGrid, PwaKpiItem } from "../PwaKpiGrid";
import { NoProjectAssignedCard } from "@/components/mobile/NoProjectAssignedCard";
import { QuickPunchDialog } from "@/components/field/QuickPunchDialog";
import { QuickMaterialRequestDialog } from "@/components/field/QuickMaterialRequestDialog";
import { MySiteExpenseRequestsCard } from "@/components/field/MySiteExpenseRequestsCard";
import { MyMaterialRequestsCard } from "@/components/field/MyMaterialRequestsCard";
import { PocketDrawingsModal } from "@/components/field/PocketDrawingsModal";
import { QuickRichNoteDialog } from "@/components/field/QuickRichNoteDialog";
import { useLocation } from "wouter";
import { ArrowUpRight } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { invalidateWorkflowQueries } from "@/lib/queryInvalidation";
import {
  Users,
  HardHat,
  Camera,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Minus,
  Sparkles,
  Zap,
  FolderGit2,
  Package,
  RotateCw,
  Hammer,
  FileText,
} from "lucide-react";

interface SiteSupervisorPwaViewProps {
  user: any;
  activeProject: any;
  onOpenProjectSheet: () => void;
}

const TRADE_PRESETS = [
  { id: "brick", name: "Brickwork 9-inch", unit: "sqft", defaultQty: 120 },
  { id: "slab", name: "Slab Concreting", unit: "cum", defaultQty: 25 },
  { id: "plaster", name: "Internal Plaster", unit: "sqft", defaultQty: 200 },
  { id: "tiles", name: "Floor Tiling", unit: "sqft", defaultQty: 150 },
  { id: "rebar", name: "Steel Rebar Tying", unit: "MT", defaultQty: 2.5 },
];

export function SiteSupervisorPwaView({
  activeProject,
  onOpenProjectSheet,
}: SiteSupervisorPwaViewProps) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { presets, isModuleEnabled } = useTenantConfig();
  const procurementEnabled = isModuleEnabled("procurement");
  const financeEnabled = isModuleEnabled("finance");
  const activityPresets = useMemo(() => {
    const acts = presets?.activities;
    if (Array.isArray(acts) && acts.length > 0) {
      return acts.map((name, idx) => ({
        id: `act_${idx}`,
        name,
        unit: "units",
        defaultQty: 10,
      }));
    }
    return TRADE_PRESETS;
  }, [presets?.activities]);

  const projectId = activeProject?.id as number | undefined;

  // Dialog states
  const [punchOpen, setPunchOpen] = useState(false);
  const [mrOpen, setMrOpen] = useState(false);
  const [drawingsOpen, setDrawingsOpen] = useState(false);
  const [richNoteOpen, setRichNoteOpen] = useState(false);
  const musterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const focusMuster = () => {
      setTimeout(() => {
        musterRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 100);
    };
    if (consumePendingMobileAction(["supervisor_muster"])) focusMuster();
    const onEvent = (ev: Event) => {
      if ((ev as CustomEvent)?.detail?.action === "supervisor_muster") {
        try {
          sessionStorage.removeItem("kanak_pending_mobile_action");
        } catch {}
        focusMuster();
      }
    };
    window.addEventListener(MOBILE_ACTION_EVENT, onEvent);
    return () => window.removeEventListener(MOBILE_ACTION_EVENT, onEvent);
  }, []);

  // Gang Headcount Stepper State
  const [masons, setMasons] = useState<number>(4);
  const [carpenters, setCarpenters] = useState<number>(6);
  const [barBenders, setBarBenders] = useState<number>(5);
  const [painters, setPainters] = useState<number>(2);
  const [electricians, setElectricians] = useState<number>(2);
  const [helpers, setHelpers] = useState<number>(12);

  const totalWorkers = masons + carpenters + barBenders + painters + electricians + helpers;
  const baselineFromProject = Number(activeProject?.teamSize || 0);
  const plannedTarget = baselineFromProject > 0 ? baselineFromProject : Math.max(totalWorkers, 1);

  // Work Log State
  const [selectedTrade, setSelectedTrade] = useState<string>("");
  const activeTradeId = activityPresets.some((t) => t.id === selectedTrade) ? selectedTrade : (activityPresets[0]?.id || "brick");
  const [workQty, setWorkQty] = useState<number>(120);
  const [workUnit, setWorkUnit] = useState<string>("sqft");
  const [workLocation, setWorkLocation] = useState<string>("1st Floor");

  // Fetch Supervisor summary
  const {
    data: supervisorData,
    isLoading: loadingSupervisor,
    refetch: refetchSupervisor,
  } = useQuery({
    queryKey: ["supervisor-summary", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/field/supervisor-summary?projectId=${projectId}`);
      return parseJsonResponseSafely(res);
    },
    enabled: Boolean(projectId),
  });

  // Submit Gang Muster Mutation
  const logMusterMutation = useMutation({
    mutationFn: async () => {
      const activePreset = activityPresets.find((t) => t.id === activeTradeId) || activityPresets[0];
      const res = await fetch("/api/field/supervisor-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          gangHeadcount: {
            masons,
            carpenters,
            barBenders,
            painters,
            electricians,
            helpers,
          },
          workDone: [
            {
              trade: activePreset?.name || selectedTrade,
              quantity: workQty,
              unit: workUnit,
              location: workLocation,
            },
          ],
          notes: `Field muster of ${totalWorkers} workers on site.`,
        }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: (data) => {
      toast({
        title: "⚡ Gang Muster & Work Saved!",
        description: data.message || `Saved attendance for ${totalWorkers} workers.`,
      });
      refetchSupervisor();
      void invalidateWorkflowQueries(queryClient, projectId);
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "Submission Failed",
        description: formatFriendlyErrorMessage(err, "Failed to log muster."),
      });
    },
  });

  const openPunches = Array.isArray(supervisorData?.openPunches) ? supervisorData.openPunches : [];
  const loggedTrades = Array.isArray(supervisorData?.workDoneToday) ? supervisorData.workDoneToday : [];

  // 1. KPI Cards (Section B)
  const kpiItems: PwaKpiItem[] = [
    {
      id: "muster",
      title: "Gang Attendance",
      value: `${totalWorkers} Workers`,
      sub: `Target: ${plannedTarget} • ${Math.round((totalWorkers / plannedTarget) * 100)}%`,
      badge: totalWorkers >= plannedTarget ? "Full Muster" : "Shortfall",
      variant: totalWorkers >= plannedTarget ? "success" : "warning",
      icon: Users,
    },
    {
      id: "trades-done",
      title: "Work Output",
      value: `${workQty} ${workUnit}`,
      sub: `${activityPresets.find((t) => t.id === activeTradeId)?.name || "Activity"}`,
      badge: "Today",
      variant: "info",
      icon: Hammer,
    },
    {
      id: "snags",
      title: "Field Snags",
      value: `${openPunches.length}`,
      sub: "Open QC Observations",
      badge: openPunches.length > 0 ? "Pending" : "Zero",
      variant: openPunches.length > 0 ? "warning" : "success",
      icon: AlertTriangle,
      onClick: () => setPunchOpen(true),
    },
    {
      id: "materials",
      title: "Logged Today",
      value: `${Array.isArray(supervisorData?.logs) ? supervisorData.logs.length : 0} Logs`,
      sub: `${loggedTrades.length} Trade Outputs`,
      badge: supervisorData?.logs?.length ? "Recorded" : "Pending",
      variant: supervisorData?.logs?.length ? "success" : "default",
      icon: Package,
      onClick: () => setMrOpen(true),
    },
  ];

  if (!projectId) {
    return (
      <NoProjectAssignedCard
        roleLabel="your Site Supervisor account"
        onCheckStatus={onOpenProjectSheet}
        secondaryActionLabel="Notifications"
        secondaryActionHref="/notifications"
      />
    );
  }

  return (
    <div className="space-y-3.5">
      <Card
        onClick={() => setLocation(`/projects/${projectId}`)}
        className="rounded-2xl border-slate-800 bg-gradient-to-r from-slate-900 via-slate-800 to-amber-950 text-white p-4 shadow-sm cursor-pointer active:scale-[0.99] transition-all"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-amber-300">
              Active Work Site
            </span>
            <h3 className="text-base font-bold text-white mt-0.5 truncate">
              {activeProject.name}
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Today's Workers: <strong className="text-amber-400">{totalWorkers} in crew</strong>
            </p>
          </div>
          <span className="text-xs font-semibold text-amber-200 flex items-center gap-0.5 shrink-0">
            Open Site <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </Card>

      <PwaKpiGrid
        items={kpiItems.map((k) => ({
          ...k,
          onClick:
            k.onClick ||
            (() => setLocation(k.id === "materials" ? "/procurement/stock" : `/projects/${projectId}?tab=labour`)),
        }))}
        columns={2}
      />

      {/* ── 4. 1-Tap Gang Headcount Stepper (Section D) ── */}
      <Card ref={musterRef} id="supervisor-muster-card" className="rounded-xl border border-border/80 bg-card p-3.5 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-amber-500" />
              1-Tap Gang Headcount Muster
            </h4>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Tap buttons to record trade roll-call: <strong className="text-foreground">{totalWorkers} Total</strong>
            </p>
          </div>

          <Button
            size="sm"
            disabled={logMusterMutation.isPending}
            onClick={() => logMusterMutation.mutate()}
            className="h-8 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg gap-1 shadow-2xs"
          >
            {logMusterMutation.isPending ? <RotateCw className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
            <span>Save Muster</span>
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          {[
            { label: presets?.trades?.[0] || "Lead Trade", count: masons, setCount: setMasons },
            { label: presets?.trades?.[1] || "Specialists", count: carpenters, setCount: setCarpenters },
            { label: presets?.trades?.[2] || "Fabrication", count: barBenders, setCount: setBarBenders },
            { label: presets?.trades?.[3] || "Electrical / MEP", count: electricians, setCount: setElectricians },
            { label: presets?.trades?.[4] || "Finishing", count: painters, setCount: setPainters },
            { label: "Helpers & Support", count: helpers, setCount: setHelpers },
          ].map((item) => (
            <div
              key={item.label}
              className="p-2 rounded-xl border border-border/70 bg-card flex items-center justify-between shadow-2xs"
            >
              <span className="font-semibold text-xs text-foreground truncate">{item.label}</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => item.setCount(Math.max(0, item.count - 1))}
                  className="w-6 h-6 rounded-lg bg-muted flex items-center justify-center text-foreground hover:bg-muted/80 active:scale-95 text-xs font-bold"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="w-6 text-center font-mono font-bold text-xs">{item.count}</span>
                <button
                  type="button"
                  onClick={() => item.setCount(item.count + 1)}
                  className="w-6 h-6 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center hover:bg-amber-500/20 active:scale-95 text-xs font-bold"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* ── 5. Record Work Done (Preset Picker) ── */}
      <Card className="rounded-xl border border-border/80 bg-card p-3.5 shadow-2xs space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Hammer className="w-3.5 h-3.5 text-amber-500" />
          Record Work Done Today
        </h4>

        {/* Trade Selector Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {activityPresets.map((preset) => (
            <button
              key={preset.id}
              onClick={() => {
                setSelectedTrade(preset.id);
                setWorkUnit(preset.unit);
                setWorkQty(preset.defaultQty);
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                activeTradeId === preset.id
                  ? "bg-amber-600 text-white shadow-2xs"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              {preset.name}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex-1">
            <span className="text-[10px] text-muted-foreground block mb-0.5">Quantity Completed</span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                value={workQty}
                onChange={(e) => setWorkQty(Number(e.target.value))}
                className="w-full h-8 px-2 rounded-lg border text-xs font-mono font-bold bg-background"
              />
              <span className="text-xs font-semibold text-muted-foreground">{workUnit}</span>
            </div>
          </div>

          <div className="flex-1">
            <span className="text-[10px] text-muted-foreground block mb-0.5">Location</span>
            <input
              type="text"
              value={workLocation}
              onChange={(e) => setWorkLocation(e.target.value)}
              className="w-full h-8 px-2 rounded-lg border text-xs font-semibold bg-background"
            />
          </div>
        </div>
      </Card>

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

      {/* Modals */}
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
    </div>
  );
}

