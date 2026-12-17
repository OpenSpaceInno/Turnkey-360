import { formatMoney, getCurrencySymbol } from "@/lib/currency";
import React, { useState, useEffect } from "react";
import {
  Calendar,
  AlertTriangle,
  TrendingUp,
  Clock,
  CheckCircle2,
  Filter,
  Plus,
  ArrowRight,
  ShieldAlert,
  BarChart3,
  Layers,
  ChevronRight,
  FileSpreadsheet,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

interface CpmTask {
  id: number;
  wbsCode: string;
  name: string;
  trade: string;
  durationDays: number;
  plannedStart: string;
  plannedFinish: string;
  actualStart?: string | null;
  actualFinish?: string | null;
  progressPercent: string | number;
  predecessorIds: string;
  predecessors?: number[];
  earlyStart: number;
  earlyFinish: number;
  lateStart: number;
  lateFinish: number;
  totalFloat: number;
  isCritical: boolean;
  status: "not_started" | "in_progress" | "completed" | "delayed";
}

interface EvmData {
  bac: number;
  pv: number;
  ev: number;
  ac: number;
  cv: number;
  sv: number;
  cpi: number;
  spi: number;
  eac: number;
  vac: number;
  costHealth: string;
  scheduleHealth: string;
  scurveData: Array<{
    month: string;
    plannedCumulativePercent: number;
    actualCumulativePercent: number | null;
    forecastCumulativePercent: number;
    plannedValueInLakhs: number;
    actualCostInLakhs: number | null;
  }>;
}

export function GanttCpmScheduler({ projectId }: { projectId: number }) {
  const { toast } = useToast();
  const [tasks, setTasks] = useState<CpmTask[]>([]);
  const [evmData, setEvmData] = useState<EvmData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filterCriticalOnly, setFilterCriticalOnly] = useState(false);
  const [tradeFilter, setTradeFilter] = useState("all");
  const [addTaskOpen, setAddTaskOpen] = useState(false);
  const [projectDuration, setProjectDuration] = useState(27);
  const [criticalWbs, setCriticalWbs] = useState("");
  const [complianceBadge, setComplianceBadge] = useState("FIDIC / CPWD Compliant");
  const [domainTrades, setDomainTrades] = useState<string[]>([]);

  // Form state
  const [newTask, setNewTask] = useState({
    wbsCode: "",
    name: "",
    trade: "General",
    durationDays: 5,
    plannedStart: new Date().toISOString().slice(0, 10),
    plannedFinish: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    predecessorIds: [] as number[],
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const [cpmRes, evmRes] = await Promise.all([
        fetch(`/api/enterprise/projects/${projectId}/cpm-schedule`, { credentials: "include" }),
        fetch(`/api/enterprise/projects/${projectId}/evm-scurve`, { credentials: "include" }),
      ]);

      if (!cpmRes.ok) {
        const errJson = await cpmRes.json().catch(() => ({}));
        throw new Error(errJson.error || `Failed to load CPM schedule (${cpmRes.status})`);
      }

      const cpmJson = await cpmRes.json();
      if (cpmJson.success) {
        setTasks(cpmJson.data.tasks || []);
        setProjectDuration(cpmJson.data.projectDurationDays || 27);
        setCriticalWbs(cpmJson.data.criticalPathWbs || "");
        if (cpmJson.data.complianceBadge) setComplianceBadge(cpmJson.data.complianceBadge);
        if (Array.isArray(cpmJson.data.domainTrades) && cpmJson.data.domainTrades.length > 0) {
          setDomainTrades(cpmJson.data.domainTrades);
          setNewTask((prev) => ({
            ...prev,
            trade: prev.trade === "General" ? cpmJson.data.domainTrades[0] : prev.trade,
          }));
        }
      }

      if (evmRes.ok) {
        const evmJson = await evmRes.json();
        if (evmJson.success) {
          setEvmData(evmJson.data);
        }
      }
    } catch (err: any) {
      setLoadError(err?.message || "Unable to load CPM schedule and S-Curve data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [projectId]);

  const handleCreateTask = async () => {
    if (!newTask.wbsCode || !newTask.name) {
      toast({ title: "Validation Error", description: "WBS code and Task name are required.", variant: "destructive" });
      return;
    }

    try {
      const res = await fetch(`/api/enterprise/projects/${projectId}/cpm-schedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(newTask),
      });

      if (res.ok) {
        toast({ title: "Task Added", description: `Task ${newTask.wbsCode} added to CPM network.` });
        setAddTaskOpen(false);
        setNewTask({
          wbsCode: "",
          name: "",
          trade: domainTrades[0] || "General",
          durationDays: 5,
          plannedStart: new Date().toISOString().slice(0, 10),
          plannedFinish: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
          predecessorIds: [],
        });
        fetchData();
      } else {
        const data = await res.json();
        toast({ title: "Error", description: data.error || "Failed to add task", variant: "destructive" });
      }
    } catch (err: any) {
      toast({ title: "Network Error", description: err.message, variant: "destructive" });
    }
  };

  const handleUpdateProgress = async (taskId: number, newProgress: number) => {
    try {
      const status = newProgress >= 100 ? "completed" : newProgress > 0 ? "in_progress" : "not_started";
      const res = await fetch(`/api/enterprise/projects/${projectId}/cpm-schedule/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ progressPercent: newProgress, status }),
      });

      if (res.ok) {
        toast({ title: "Progress Updated", description: `Task progress updated to ${newProgress}%.` });
        fetchData();
      }
    } catch (err: any) {
      toast({ title: "Update Failed", description: err.message, variant: "destructive" });
    }
  };

  const filteredTasks = tasks.filter((t) => {
    if (filterCriticalOnly && !t.isCritical) return false;
    if (tradeFilter !== "all" && t.trade !== tradeFilter) return false;
    return true;
  });

  const trades = Array.from(new Set(tasks.map((t) => t.trade)));
  const selectableTrades = Array.from(
    new Set([...domainTrades, ...trades, "Engineering", "Procurement", "Execution", "QC & Handover"]),
  );

  const formatLakhs = (amt: number) => formatMoney(amt, undefined, { compact: true });

  return (
    <div className="space-y-6">
      {/* ─── Top Header & Controls ─────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-4 rounded-xl border shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              CPM Critical Path Schedule & S-Curve Forecasting
            </h2>
            <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
              {complianceBadge}
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Forward & backward pass topological scheduling with float calculations and Earned Value Management (EVM).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant={filterCriticalOnly ? "destructive" : "outline"}
            size="sm"
            onClick={() => setFilterCriticalOnly(!filterCriticalOnly)}
            className="text-xs gap-1.5"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            {filterCriticalOnly ? "Showing Critical Path (Float = 0)" : "Highlight Critical Path"}
          </Button>
          <Button size="sm" onClick={() => setAddTaskOpen(true)} className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1.5">
            <Plus className="w-3.5 h-3.5" /> Add CPM Task
          </Button>
        </div>
      </div>

      {/* ─── Critical Path Banner ────────────────────────────────────────────── */}
      {loadError && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3 flex items-center justify-between gap-2 text-xs text-destructive">
          <span>{loadError}</span>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void fetchData()}>
            Retry
          </Button>
        </div>
      )}
      {loading && tasks.length === 0 && !loadError && (
        <div className="bg-white border rounded-xl p-6 text-center text-xs text-slate-500">
          Calculating CPM schedule &amp; earned value forecast...
        </div>
      )}
      {criticalWbs && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-center justify-between text-xs text-red-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span className="font-semibold">Critical Path Sequence:</span>
            <span className="font-mono bg-white px-2 py-0.5 rounded border border-red-200 text-red-700">
              {criticalWbs}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span>Project Baseline Duration: <strong>{projectDuration} Days</strong></span>
            <span>Zero-Float Tasks: <strong>{tasks.filter((t) => t.isCritical).length}</strong></span>
          </div>
        </div>
      )}

      {/* ─── EVM Performance KPI Matrix ──────────────────────────────────────── */}
      {evmData && (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
          <Card className="bg-slate-50 border-slate-200">
            <CardContent className="p-3">
              <span className="text-[10px] uppercase font-bold text-slate-500">Budget (BAC)</span>
              <p className="text-sm font-bold text-slate-900 mt-0.5">{formatLakhs(evmData.bac)}</p>
            </CardContent>
          </Card>
          <Card className="bg-blue-50/50 border-blue-200">
            <CardContent className="p-3">
              <span className="text-[10px] uppercase font-bold text-blue-600">Planned (PV)</span>
              <p className="text-sm font-bold text-blue-900 mt-0.5">{formatLakhs(evmData.pv)}</p>
            </CardContent>
          </Card>
          <Card className="bg-emerald-50/50 border-emerald-200">
            <CardContent className="p-3">
              <span className="text-[10px] uppercase font-bold text-emerald-600">Earned (EV)</span>
              <p className="text-sm font-bold text-emerald-900 mt-0.5">{formatLakhs(evmData.ev)}</p>
            </CardContent>
          </Card>
          <Card className="bg-amber-50/50 border-amber-200">
            <CardContent className="p-3">
              <span className="text-[10px] uppercase font-bold text-amber-600">Actual (AC)</span>
              <p className="text-sm font-bold text-amber-900 mt-0.5">{formatLakhs(evmData.ac)}</p>
            </CardContent>
          </Card>
          <Card className={`border ${evmData.cpi >= 1.0 ? "bg-emerald-50/60 border-emerald-300" : "bg-red-50/60 border-red-300"}`}>
            <CardContent className="p-3">
              <span className="text-[10px] uppercase font-bold text-slate-600">Cost Index (CPI)</span>
              <div className="flex items-center justify-between mt-0.5">
                <span className={`text-base font-black ${evmData.cpi >= 1.0 ? "text-emerald-700" : "text-red-700"}`}>
                  {evmData.cpi}
                </span>
                <Badge variant="outline" className="text-[9px] h-4 px-1">
                  {evmData.cpi >= 1.0 ? "Under Budget" : "Over Budget"}
                </Badge>
              </div>
            </CardContent>
          </Card>
          <Card className={`border ${evmData.spi >= 1.0 ? "bg-emerald-50/60 border-emerald-300" : "bg-amber-50/60 border-amber-300"}`}>
            <CardContent className="p-3">
              <span className="text-[10px] uppercase font-bold text-slate-600">Schedule (SPI)</span>
              <div className="flex items-center justify-between mt-0.5">
                <span className={`text-base font-black ${evmData.spi >= 1.0 ? "text-emerald-700" : "text-amber-700"}`}>
                  {evmData.spi}
                </span>
                <Badge variant="outline" className="text-[9px] h-4 px-1">
                  {evmData.spi >= 1.0 ? "Ahead" : "Slight Lag"}
                </Badge>
              </div>
            </CardContent>
          </Card>
          <Card className="bg-purple-50/50 border-purple-200">
            <CardContent className="p-3">
              <span className="text-[10px] uppercase font-bold text-purple-600">Est. at End (EAC)</span>
              <p className="text-sm font-bold text-purple-900 mt-0.5">{formatLakhs(evmData.eac)}</p>
            </CardContent>
          </Card>
          <Card className="bg-indigo-50/50 border-indigo-200">
            <CardContent className="p-3">
              <span className="text-[10px] uppercase font-bold text-indigo-600">Variance (VAC)</span>
              <p className="text-sm font-bold text-indigo-900 mt-0.5">{formatLakhs(evmData.vac)}</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ─── Main Tabs: CPM Gantt Schedule vs. S-Curve Forecasting ───────────── */}
      <Tabs defaultValue="gantt" className="space-y-4">
        <div className="flex items-center justify-between">
          <TabsList>
            <TabsTrigger value="gantt" className="text-xs gap-1.5">
              <Calendar className="w-3.5 h-3.5" /> CPM Gantt Timeline
            </TabsTrigger>
            <TabsTrigger value="scurve" className="text-xs gap-1.5">
              <TrendingUp className="w-3.5 h-3.5" /> Cash Flow S-Curve Analysis
            </TabsTrigger>
          </TabsList>

          <div className="flex items-center gap-2">
            <Select value={tradeFilter} onValueChange={setTradeFilter}>
              <SelectTrigger className="w-[140px] h-8 text-xs">
                <SelectValue placeholder="All Trades" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Trades</SelectItem>
                {trades.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* ─── TAB 1: CPM Gantt Network Table & Timeline Visualizer ───────────── */}
        <TabsContent value="gantt" className="space-y-4">
          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100/75 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="py-2.5 px-3 w-16">WBS</th>
                      <th className="py-2.5 px-3 min-w-[220px]">Task Description</th>
                      <th className="py-2.5 px-3 w-24">Trade</th>
                      <th className="py-2.5 px-3 w-16 text-center">Dur (d)</th>
                      <th className="py-2.5 px-3 w-24">Early (ES/EF)</th>
                      <th className="py-2.5 px-3 w-24">Late (LS/LF)</th>
                      <th className="py-2.5 px-3 w-16 text-center">Float</th>
                      <th className="py-2.5 px-3 w-24">Progress</th>
                      <th className="py-2.5 px-3 min-w-[240px]">CPM Visual Timeline Bar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTasks.map((task) => {
                      const progress = Number(task.progressPercent || 0);
                      const barLeftPercent = Math.min(100, Math.max(0, (task.earlyStart / projectDuration) * 100));
                      const barWidthPercent = Math.min(100, Math.max(4, (task.durationDays / projectDuration) * 100));

                      return (
                        <tr
                          key={task.id}
                          className={`hover:bg-slate-50 transition-colors ${
                            task.isCritical ? "bg-red-50/30" : ""
                          }`}
                        >
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-800">
                            {task.wbsCode}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-slate-900">{task.name}</span>
                              {task.isCritical && (
                                <Badge className="bg-red-600 hover:bg-red-700 text-white text-[9px] h-4 px-1">
                                  CRITICAL
                                </Badge>
                              )}
                            </div>
                            <span className="text-[10px] text-slate-400">
                              {task.plannedStart} to {task.plannedFinish}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <Badge variant="outline" className="text-[10px]">
                              {task.trade}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-3 text-center font-semibold text-slate-700">
                            {task.durationDays}d
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                            {task.earlyStart} ➔ {task.earlyFinish}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                            {task.lateStart} ➔ {task.lateFinish}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${
                                task.totalFloat === 0
                                  ? "bg-red-100 text-red-800"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {task.totalFloat}d
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-1.5">
                              <div className="w-16 bg-slate-200 h-2 rounded-full overflow-hidden">
                                <div
                                  className={`h-full ${
                                    progress >= 100 ? "bg-emerald-500" : "bg-blue-600"
                                  }`}
                                  style={{ width: `${progress}%` }}
                                />
                              </div>
                              <span className="text-[10px] font-bold text-slate-700 w-7">{progress}%</span>
                              {progress < 100 && (
                                <button
                                  type="button"
                                  onClick={() => void handleUpdateProgress(task.id, Math.min(100, progress + 25))}
                                  className="px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-indigo-50 text-[10px] font-semibold text-indigo-700"
                                  title="Advance progress by 25%"
                                >
                                  +25%
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            {/* Gantt Bar Visualizer Container */}
                            <div className="relative w-full bg-slate-100 h-6 rounded flex items-center px-1">
                              {/* Background grid markings */}
                              <div className="absolute inset-0 grid grid-cols-4 pointer-events-none opacity-20 divide-x divide-slate-400" />

                              {/* Task Bar */}
                              <div
                                className={`absolute h-4 rounded text-[9px] font-bold flex items-center px-1 text-white shadow-sm transition-all overflow-hidden whitespace-nowrap ${
                                  task.isCritical ? "bg-red-600" : "bg-indigo-600"
                                }`}
                                style={{
                                  left: `${barLeftPercent}%`,
                                  width: `${barWidthPercent}%`,
                                }}
                                title={`${task.wbsCode}: Day ${task.earlyStart} to Day ${task.earlyFinish}`}
                              >
                                {task.wbsCode} ({task.durationDays}d)
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ─── TAB 2: Cash Flow S-Curve Visualization ─────────────────────────── */}
        <TabsContent value="scurve" className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex justify-between items-center">
                <div>
                  <CardTitle className="text-base font-bold text-slate-900">
                    Cumulative Cash Flow S-Curve (Planned vs Actual vs Projected)
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Shows financial burn velocity across 12-month delivery timeline.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-blue-600 inline-block" />
                    <span>Baseline Planned Curve</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block" />
                    <span>Actual Cumulative Incurred</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-indigo-400 border border-dashed border-indigo-600 inline-block" />
                    <span>Projected EAC Forecast</span>
                  </div>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-6 pt-4">
              {/* Visual S-Curve SVG Chart */}
              <div className="bg-slate-50 border rounded-xl p-4">
                <div className="relative h-64 w-full">
                  <svg className="w-full h-full" viewBox="0 0 800 240" preserveAspectRatio="none">
                    {/* Grid lines */}
                    {[0, 25, 50, 75, 100].map((val) => {
                      const y = 220 - (val / 100) * 190;
                      return (
                        <g key={val}>
                          <line x1="40" y1={y} x2="780" y2={y} stroke="#e2e8f0" strokeDasharray="3,3" />
                          <text x="10" y={y + 4} fill="#94a3b8" fontSize="10">
                            {val}%
                          </text>
                        </g>
                      );
                    })}

                    {(() => {
                      const pts: any[] = evmData?.scurveData || [];
                      if (pts.length === 0) return null;
                      const xFor = (i: number) => 50 + (i / Math.max(1, pts.length - 1)) * 700;
                      const yFor = (pct: number) => 220 - (Math.max(0, Math.min(100, pct)) / 100) * 190;
                      const plannedPts = pts.map((p, i) => `${xFor(i)},${yFor(Number(p.plannedCumulativePercent || 0))}`).join(" ");
                      const forecastPts = pts.map((p, i) => `${xFor(i)},${yFor(Number(p.forecastCumulativePercent || 0))}`).join(" ");
                      const actualEntries = pts
                        .map((p, i) => (p.actualCumulativePercent !== null && p.actualCumulativePercent !== undefined ? { i, pct: Number(p.actualCumulativePercent), costL: Number(p.actualCostInLakhs || 0) } : null))
                        .filter((x): x is { i: number; pct: number; costL: number } => x !== null);
                      const actualPts = actualEntries.map((a) => `${xFor(a.i)},${yFor(a.pct)}`).join(" ");
                      const latest = actualEntries[actualEntries.length - 1];
                      const lx = latest ? xFor(latest.i) : 50;
                      const ly = latest ? yFor(latest.pct) : 220;
                      return (
                        <>
                          <polyline points={plannedPts} fill="none" stroke="#2563eb" strokeWidth="3" />
                          <polyline points={forecastPts} fill="none" stroke="#818cf8" strokeWidth="2.5" strokeDasharray="5,5" />
                          {actualPts && <polyline points={actualPts} fill="none" stroke="#10b981" strokeWidth="3.5" />}
                          {latest && (
                            <>
                              <circle cx={lx} cy={ly} r="5" fill="#10b981" stroke="#ffffff" strokeWidth="2" />
                              <text x={Math.min(620, lx + 10)} y={Math.max(20, ly - 6)} fill="#065f46" fontWeight="bold" fontSize="11">
                                Current: {latest.pct}% ({formatMoney(latest.costL * 100000, undefined, { compact: true })})
                              </text>
                            </>
                          )}
                        </>
                      );
                    })()}
                  </svg>
                </div>

                <div className="flex justify-between text-xs text-slate-500 font-medium px-4 mt-2">
                  <span>M1 (Kickoff)</span>
                  <span>M3 (Framing)</span>
                  <span>M6 (Mid-Stage)</span>
                  <span>M9 (Finishes)</span>
                  <span>M12 (Handover)</span>
                </div>
              </div>

              {/* Monthly Breakdown Table */}
              {evmData?.scurveData && (
                <div className="overflow-x-auto border rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 font-semibold border-b">
                        <th className="py-2 px-3">Milestone</th>
                        <th className="py-2 px-3 text-right">Planned %</th>
                        <th className="py-2 px-3 text-right">Actual %</th>
                        <th className="py-2 px-3 text-right">Forecast %</th>
                        <th className="py-2 px-3 text-right">Planned Value</th>
                        <th className="py-2 px-3 text-right">Actual Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {evmData.scurveData.map((row) => (
                        <tr key={row.month} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-semibold text-slate-900">{row.month}</td>
                          <td className="py-2 px-3 text-right font-mono text-blue-700">
                            {row.plannedCumulativePercent}%
                          </td>
                          <td className="py-2 px-3 text-right font-mono">
                            {row.actualCumulativePercent !== null ? (
                              <span className="font-bold text-emerald-700">{row.actualCumulativePercent}%</span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-indigo-600">
                            {row.forecastCumulativePercent}%
                          </td>
                          <td className="py-2 px-3 text-right font-mono">{formatMoney(Number(row.plannedValueInLakhs) * 100000, undefined, { compact: true })}</td>
                          <td className="py-2 px-3 text-right font-mono font-semibold">
                            {row.actualCostInLakhs !== null ? formatMoney(Number(row.actualCostInLakhs) * 100000, undefined, { compact: true }) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ─── Modal: Add CPM Task ───────────────────────────────────────────── */}
      <Dialog open={addTaskOpen} onOpenChange={setAddTaskOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Critical Path (CPM) Task</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Define task work breakdown structure (WBS), trade category, duration, and dependencies.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">WBS Code</Label>
                <Input
                  placeholder="e.g. 3.3"
                  value={newTask.wbsCode}
                  onChange={(e) => setNewTask({ ...newTask, wbsCode: e.target.value })}
                  className="h-8 text-xs font-mono"
                />
              </div>
              <div>
                <Label className="text-xs">Trade Category</Label>
                <Select value={newTask.trade} onValueChange={(v) => setNewTask({ ...newTask, trade: v })}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {selectableTrades.map((tr) => (
                      <SelectItem key={tr} value={tr}>
                        {tr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label className="text-xs">Task Name / Description</Label>
              <Input
                placeholder="e.g. Copper refrigerant piping pressure hold testing"
                value={newTask.name}
                onChange={(e) => setNewTask({ ...newTask, name: e.target.value })}
                className="h-8 text-xs"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label className="text-xs">Duration (Days)</Label>
                <Input
                  type="number"
                  min="1"
                  value={newTask.durationDays}
                  onChange={(e) => setNewTask({ ...newTask, durationDays: Number(e.target.value) })}
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <Label className="text-xs">Planned Start</Label>
                <Input
                  type="date"
                  value={newTask.plannedStart}
                  onChange={(e) => setNewTask({ ...newTask, plannedStart: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <Label className="text-xs">Planned Finish</Label>
                <Input
                  type="date"
                  value={newTask.plannedFinish}
                  onChange={(e) => setNewTask({ ...newTask, plannedFinish: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setAddTaskOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleCreateTask} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              Save to CPM Network
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
