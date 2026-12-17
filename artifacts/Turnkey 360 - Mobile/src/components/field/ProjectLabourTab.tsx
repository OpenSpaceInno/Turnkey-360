import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Users,
  UserPlus,
  Calendar,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  FileText,
  Filter,
  DollarSign,
  ShieldCheck,
  Building2,
  HardHat,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatMoney, getCurrencySymbol } from "@/lib/currency";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface ProjectLabourTabProps {
  projectId: number;
}

const DEFAULT_TRADES = [
  "Mason",
  "Carpenter",
  "Electrician",
  "Plumber",
  "Welder",
  "Painter",
  "Barbender",
  "Helper",
];

export const ProjectLabourTab: React.FC<ProjectLabourTabProps> = ({ projectId }) => {
  const queryClient = useQueryClient();
  const { presets, taxConfig } = useTenantConfig();
  const isIndia = (taxConfig.countryCode || "IN").toUpperCase() === "IN";
  const domainTrades = Array.isArray(presets?.trades) && presets.trades.length > 0 ? presets.trades : DEFAULT_TRADES;
  const TRADES = ["All", ...domainTrades];
  const [activeSubTab, setActiveSubTab] = useState<"muster" | "directory" | "monthly">("muster");
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [selectedTrade, setSelectedTrade] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);

  // Form state for new worker registration
  const [newWorker, setNewWorker] = useState({
    name: "",
    trade: domainTrades[0] || "Specialist",
    agencyName: "",
    phone: "",
    idProofType: isIndia ? "Aadhaar" : "National ID",
    idProofNumber: "",
    esicNumber: "",
    pfNumber: "",
    dailyWageRate: 850,
  });

  // Local attendance state for the muster roll grid
  const [attendanceDraft, setAttendanceDraft] = useState<Record<number, { status: string; overtimeHours: number }>>({});

  // Query daily attendance roster
  const { data: attendanceData, isLoading: isAttendanceLoading, isError: isAttendanceError, error: attendanceError, refetch: refetchAttendance } = useQuery({
    queryKey: ["worker-attendance", projectId, selectedDate],
    queryFn: async () => {
      const res = await fetch(`/api/workers/attendance?projectId=${projectId}&date=${selectedDate}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // Query worker master directory
  const { data: workersDirectory = [], isLoading: isWorkersLoading } = useQuery({
    queryKey: ["workers-directory"],
    queryFn: async () => {
      const res = await fetch("/api/workers", { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // Query monthly muster roll report
  const currentMonth = new Date().getMonth() + 1;
  const currentYear = new Date().getFullYear();
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);

  const { data: monthlyMusterData, isLoading: isMonthlyLoading } = useQuery({
    queryKey: ["monthly-muster", projectId, selectedMonth, currentYear],
    queryFn: async () => {
      const res = await fetch(`/api/workers/muster-roll?projectId=${projectId}&month=${selectedMonth}&year=${currentYear}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // Save bulk muster roll mutation
  const saveAttendanceMutation = useMutation({
    mutationFn: async () => {
      const roster = attendanceData?.roster || [];
      const records = roster.map((w: any) => {
        const draft = attendanceDraft[w.workerId];
        return {
          workerId: w.workerId,
          status: draft?.status || (w.status !== "unmarked" ? w.status : "present"),
          overtimeHours: draft !== undefined ? draft.overtimeHours : w.overtimeHours,
          shift: "day",
        };
      });

      const res = await fetch("/api/workers/attendance/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          projectId,
          date: selectedDate,
          records,
        }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["worker-attendance"] });
      queryClient.invalidateQueries({ queryKey: ["monthly-muster"] });
      setAttendanceDraft({});
    },
  });

  // Register worker mutation
  const registerWorkerMutation = useMutation({
    mutationFn: async (payload: typeof newWorker) => {
      const res = await fetch("/api/workers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workers-directory"] });
      queryClient.invalidateQueries({ queryKey: ["worker-attendance"] });
      setIsRegisterOpen(false);
      setNewWorker({
        name: "",
        trade: "Mason",
        agencyName: "",
        phone: "",
        idProofType: "Aadhaar",
        idProofNumber: "",
        esicNumber: "",
        pfNumber: "",
        dailyWageRate: 850,
      });
    },
  });

  const handleStatusToggle = (workerId: number, currentStatus: string, nextStatus: string) => {
    const existing = attendanceDraft[workerId] || { status: currentStatus, overtimeHours: 0 };
    setAttendanceDraft((prev) => ({
      ...prev,
      [workerId]: {
        ...existing,
        status: nextStatus,
      },
    }));
  };

  const handleOtChange = (workerId: number, currentStatus: string, otHours: number) => {
    const existing = attendanceDraft[workerId] || { status: currentStatus, overtimeHours: 0 };
    setAttendanceDraft((prev) => ({
      ...prev,
      [workerId]: {
        ...existing,
        overtimeHours: otHours,
      },
    }));
  };

  // Filter roster items
  const rawRoster = attendanceData?.roster || [];
  const filteredRoster = rawRoster.filter((w: any) => {
    const matchesTrade = selectedTrade === "All" || w.trade.toLowerCase() === selectedTrade.toLowerCase();
    const matchesSearch =
      w.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      w.workerCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      w.vendorName.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesTrade && matchesSearch;
  });

  const summary = attendanceData?.summary || { total: 0, present: 0, halfDay: 0, absent: 0, unmarked: 0, totalOvertimeHours: 0 };

  return (
    <div className="space-y-6">
      {isAttendanceError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 flex items-center justify-between gap-2 text-xs text-destructive">
          <span>{formatFriendlyErrorMessage(attendanceError, "Unable to load worker attendance right now.")}</span>
          <Button size="sm" variant="outline" onClick={() => refetchAttendance()}>Retry</Button>
        </div>
      )}
      {/* Subtab Header Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b pb-3">
        <div
          role="tablist"
          aria-label="Workforce views"
          className="flex items-center gap-2 overflow-x-auto no-scrollbar touch-pan-x overscroll-x-contain w-full sm:w-auto pb-1"
        >
          <Button
            role="tab"
            aria-selected={activeSubTab === "muster"}
            variant={activeSubTab === "muster" ? "default" : "outline"}
            size="sm"
            onClick={(e) => {
              setActiveSubTab("muster");
              e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
            }}
            className="gap-1.5 shrink-0"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" /> Daily Muster Roll
          </Button>
          <Button
            role="tab"
            aria-selected={activeSubTab === "directory"}
            variant={activeSubTab === "directory" ? "default" : "outline"}
            size="sm"
            onClick={(e) => {
              setActiveSubTab("directory");
              e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
            }}
            className="gap-1.5 shrink-0"
          >
            <Users className="w-4 h-4 shrink-0" /> Worker Master Register ({workersDirectory.length})
          </Button>
          <Button
            role="tab"
            aria-selected={activeSubTab === "monthly"}
            variant={activeSubTab === "monthly" ? "default" : "outline"}
            size="sm"
            onClick={(e) => {
              setActiveSubTab("monthly");
              e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
            }}
            className="gap-1.5 shrink-0"
          >
            <FileText className="w-4 h-4 shrink-0" /> Monthly Muster &amp; Payroll
          </Button>
        </div>

        <Button
          size="sm"
          onClick={() => setIsRegisterOpen(true)}
          className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white w-full sm:w-auto shrink-0"
        >
          <UserPlus className="w-4 h-4" /> Register New Worker
        </Button>
      </div>

      {/* ─────────────────────────────────────────────────────────────────────────────
          SUBTAB 1: DAILY MUSTER ROLL
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeSubTab === "muster" && (
        <div className="space-y-4">
          {/* Top Controls: Date Picker & KPI Badges */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
            <div className="col-span-2 md:col-span-1 p-3 bg-card border rounded-lg flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium">Selected Date</p>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="font-bold text-sm bg-transparent border-0 p-0 focus:ring-0 text-foreground cursor-pointer"
                />
              </div>
              <Calendar className="w-5 h-5 text-primary" />
            </div>

            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg flex items-center justify-between">
              <div>
                <p className="text-xs text-emerald-700 font-medium">Present Workers</p>
                <p className="text-xl font-bold text-emerald-700">{summary.present} / {summary.total}</p>
              </div>
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            </div>

            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg flex items-center justify-between">
              <div>
                <p className="text-xs text-amber-700 font-medium">Half Day (4 hrs)</p>
                <p className="text-xl font-bold text-amber-700">{summary.halfDay}</p>
              </div>
              <Clock className="w-5 h-5 text-amber-600" />
            </div>

            <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg flex items-center justify-between">
              <div>
                <p className="text-xs text-red-700 font-medium">Absent Gang</p>
                <p className="text-xl font-bold text-red-700">{summary.absent}</p>
              </div>
              <XCircle className="w-5 h-5 text-red-600" />
            </div>

            <div className="p-3 bg-blue-500/10 border border-blue-500/20 rounded-lg flex items-center justify-between">
              <div>
                <p className="text-xs text-blue-700 font-medium">Total Overtime</p>
                <p className="text-xl font-bold text-blue-700">{summary.totalOvertimeHours} Hrs</p>
              </div>
              <Clock className="w-5 h-5 text-blue-600" />
            </div>
          </div>

          {/* Trade Filter Pills & Search */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar touch-pan-x overscroll-x-contain w-full sm:w-auto pb-1">
              {TRADES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={(e) => {
                    setSelectedTrade(t);
                    e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
                  }}
                  className={`px-3 py-1.5 text-xs rounded-full whitespace-nowrap shrink-0 font-medium transition-colors ${
                    selectedTrade === t
                      ? "bg-primary text-primary-foreground font-semibold"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto justify-end">
              <div className="relative flex-1 sm:w-48">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search worker / agency..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full text-xs pl-8 pr-2 py-1.5 rounded-md border bg-card"
                />
              </div>

              <Button
                size="sm"
                onClick={() => saveAttendanceMutation.mutate()}
                disabled={saveAttendanceMutation.isPending}
                className="bg-primary text-primary-foreground text-xs h-8 px-4 shrink-0"
              >
                {saveAttendanceMutation.isPending ? "Saving..." : "Save Daily Muster Roll"}
              </Button>
            </div>
          </div>

          {/* Attendance Roster Table */}
          <div className="border rounded-lg overflow-x-auto touch-pan-x bg-card">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted text-muted-foreground font-semibold border-b">
                <tr>
                  <th className="py-2.5 px-3">Worker ID & Name</th>
                  <th className="py-2.5 px-3">Trade</th>
                  <th className="py-2.5 px-3">Contractor / Agency</th>
                  <th className="py-2.5 px-3 text-right">Daily Rate</th>
                  <th className="py-2.5 px-3 text-center">Attendance Status</th>
                  <th className="py-2.5 px-3 text-center">Overtime (Hrs)</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {isAttendanceLoading ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-muted-foreground">
                      Loading daily muster roll...
                    </td>
                  </tr>
                ) : filteredRoster.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-muted-foreground">
                      No active workers match trade or query.
                    </td>
                  </tr>
                ) : (
                  filteredRoster.map((w: any) => {
                    const draft = attendanceDraft[w.workerId];
                    const currentStatus = draft?.status || (w.status !== "unmarked" ? w.status : "present");
                    const currentOt = draft?.overtimeHours !== undefined ? draft.overtimeHours : w.overtimeHours;

                    return (
                      <tr key={w.workerId} className="hover:bg-muted/30 transition-colors">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-foreground">{w.name}</div>
                          <span className="text-[10px] text-muted-foreground font-mono">{w.workerCode}</span>
                        </td>
                        <td className="py-2.5 px-3">
                          <Badge variant="outline" className="text-[10px] font-normal">
                            {w.trade}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground">{w.vendorName}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-medium">{formatMoney(Number(w.dailyWageRate))}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleStatusToggle(w.workerId, currentStatus, "present")}
                              className={`px-2.5 py-1 rounded text-[11px] font-bold border transition-colors ${
                                currentStatus === "present"
                                  ? "bg-emerald-600 text-white border-emerald-600"
                                  : "bg-muted/40 text-muted-foreground hover:bg-emerald-50 border-transparent"
                              }`}
                            >
                              Present
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStatusToggle(w.workerId, currentStatus, "half_day")}
                              className={`px-2 py-1 rounded text-[11px] font-bold border transition-colors ${
                                currentStatus === "half_day"
                                  ? "bg-amber-500 text-white border-amber-500"
                                  : "bg-muted/40 text-muted-foreground hover:bg-amber-50 border-transparent"
                              }`}
                            >
                              Half-Day
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStatusToggle(w.workerId, currentStatus, "absent")}
                              className={`px-2 py-1 rounded text-[11px] font-bold border transition-colors ${
                                currentStatus === "absent"
                                  ? "bg-red-600 text-white border-red-600"
                                  : "bg-muted/40 text-muted-foreground hover:bg-red-50 border-transparent"
                              }`}
                            >
                              Absent
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <input
                              type="number"
                              min="0"
                              max="12"
                              step="0.5"
                              value={currentOt}
                              onChange={(e) => handleOtChange(w.workerId, currentStatus, parseFloat(e.target.value) || 0)}
                              className="w-14 text-center text-xs py-1 border rounded bg-background"
                            />
                            <span className="text-[10px] text-muted-foreground">hrs</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          SUBTAB 2: WORKER MASTER DIRECTORY
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeSubTab === "directory" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {workersDirectory.map((w: any) => (
              <div key={w.id} className="p-4 bg-card border rounded-lg space-y-2.5">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-semibold text-sm text-foreground">{w.name}</h4>
                      <Badge variant="outline" className="text-[10px]">
                        {w.trade}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground font-mono">{w.workerCode}</p>
                  </div>
                  <Badge variant={w.status === "active" ? "default" : "secondary"} className="text-[10px] uppercase">
                    {w.status}
                  </Badge>
                </div>

                <div className="text-xs space-y-1 text-muted-foreground">
                  <div className="flex items-center justify-between">
                    <span>Agency / Vendor:</span>
                    <span className="font-medium text-foreground">{w.vendorName}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Daily Wage:</span>
                    <span className="font-mono font-bold text-foreground">{formatMoney(Number(w.dailyWageRate))} / day</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Aadhaar / ID:</span>
                    <span className="font-mono">{w.idProofNumber || "Verified"}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>ESIC No:</span>
                    <span className="font-mono">{w.esicNumber || "Pending"}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>PF / UAN:</span>
                    <span className="font-mono">{w.pfNumber || "Pending"}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          SUBTAB 3: MONTHLY MUSTER & COMPLIANCE PAYROLL
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeSubTab === "monthly" && (
        <div className="space-y-4">
          <div className="p-4 bg-card border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-bold text-sm text-foreground">
                Monthly Form D Muster Roll — {monthlyMusterData?.monthName} {currentYear}
              </h3>
              <p className="text-xs text-muted-foreground">
                Statutory Wage Register & ESI/PF Contribution Statement under Building & Other Construction Workers (BOCW) Act
              </p>
            </div>

            <div className="flex items-center gap-3">
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="text-xs font-semibold border rounded px-2.5 py-1.5 bg-background"
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    {new Date(currentYear, m - 1, 1).toLocaleString("en-US", { month: "long" })}
                  </option>
                ))}
              </select>

              <div className="text-right">
                <span className="text-[10px] text-muted-foreground uppercase block font-semibold">Total Gross Wages</span>
                <span className="text-lg font-bold font-mono text-emerald-700">
                  {formatMoney(monthlyMusterData?.totalPayrollGross || 0)}
                </span>
              </div>
            </div>
          </div>

          <div className="border rounded-lg overflow-x-auto touch-pan-x bg-card">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted text-muted-foreground font-semibold border-b">
                <tr>
                  <th className="py-2.5 px-3">Worker</th>
                  <th className="py-2.5 px-3">Trade</th>
                  <th className="py-2.5 px-3">ESIC / PF</th>
                  <th className="py-2.5 px-3 text-center">Days (P / HD)</th>
                  <th className="py-2.5 px-3 text-center">Effective Days</th>
                  <th className="py-2.5 px-3 text-center">OT Hrs</th>
                  <th className="py-2.5 px-3 text-right">Daily Rate</th>
                  <th className="py-2.5 px-3 text-right">OT Pay</th>
                  <th className="py-2.5 px-3 text-right font-bold">Gross Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y font-mono">
                {isMonthlyLoading ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-muted-foreground font-sans">
                      Calculating monthly muster roll...
                    </td>
                  </tr>
                ) : !monthlyMusterData?.lines?.length ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-muted-foreground font-sans">
                      No attendance data recorded for this month.
                    </td>
                  </tr>
                ) : (
                  monthlyMusterData.lines.map((l: any) => (
                    <tr key={l.workerId} className="hover:bg-muted/30">
                      <td className="py-2.5 px-3 font-sans">
                        <div className="font-semibold text-foreground">{l.name}</div>
                        <span className="text-[10px] text-muted-foreground font-mono">{l.workerCode}</span>
                      </td>
                      <td className="py-2.5 px-3 font-sans">{l.trade}</td>
                      <td className="py-2.5 px-3 text-[10px] text-muted-foreground">
                        {l.esicNumber !== "Pending" ? l.esicNumber : "ESI Pending"}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {l.presentDays}P / {l.halfDays}HD
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-foreground">{l.effectiveDays}</td>
                      <td className="py-2.5 px-3 text-center text-blue-600 font-semibold">{l.totalOtHours}</td>
                      <td className="py-2.5 px-3 text-right">{formatMoney(l.dailyWage)}</td>
                      <td className="py-2.5 px-3 text-right text-blue-600">{formatMoney(Math.round(l.otWages || 0))}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-700">{formatMoney(Math.round(l.grossWages || 0))}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          REGISTRATION MODAL
         ───────────────────────────────────────────────────────────────────────────── */}
      <Dialog open={isRegisterOpen} onOpenChange={setIsRegisterOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <HardHat className="w-5 h-5 text-emerald-600" /> Register Site Worker Profile
            </DialogTitle>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              registerWorkerMutation.mutate(newWorker);
            }}
            className="space-y-3 pt-2 text-xs"
          >
            <div>
              <label className="font-semibold block mb-1">Worker Full Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Ramesh Kumar"
                value={newWorker.name}
                onChange={(e) => setNewWorker({ ...newWorker, name: e.target.value })}
                className="w-full border rounded p-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Trade / Skill *</label>
                <select
                  value={newWorker.trade}
                  onChange={(e) => setNewWorker({ ...newWorker, trade: e.target.value })}
                  className="w-full border rounded p-2 text-xs"
                >
                  {TRADES.filter((t) => t !== "All").map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold block mb-1">Daily Wage Rate ({getCurrencySymbol()}) *</label>
                <input
                  type="number"
                  min="400"
                  max="3000"
                  required
                  value={newWorker.dailyWageRate}
                  onChange={(e) => setNewWorker({ ...newWorker, dailyWageRate: parseFloat(e.target.value) || 0 })}
                  className="w-full border rounded p-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold block mb-1">Subcontractor / Team Agency</label>
              <input
                type="text"
                placeholder="e.g. Specialist Trade Partner or Direct Crew"
                value={newWorker.agencyName}
                onChange={(e) => setNewWorker({ ...newWorker, agencyName: e.target.value })}
                className="w-full border rounded p-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">National / Gov ID Number</label>
                <input
                  type="text"
                  placeholder="xxxx xxxx xxxx"
                  value={newWorker.idProofNumber}
                  onChange={(e) => setNewWorker({ ...newWorker, idProofNumber: e.target.value })}
                  className="w-full border rounded p-2 text-xs font-mono"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Mobile Contact</label>
                <input
                  type="tel"
                  placeholder="+91 xxxxx xxxxx"
                  value={newWorker.phone}
                  onChange={(e) => setNewWorker({ ...newWorker, phone: e.target.value })}
                  className="w-full border rounded p-2 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">ESIC Insurance No</label>
                <input
                  type="text"
                  placeholder="31001234560000001"
                  value={newWorker.esicNumber}
                  onChange={(e) => setNewWorker({ ...newWorker, esicNumber: e.target.value })}
                  className="w-full border rounded p-2 text-xs font-mono"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">PF / UAN Account</label>
                <input
                  type="text"
                  placeholder="MH/PUN/0012345/..."
                  value={newWorker.pfNumber}
                  onChange={(e) => setNewWorker({ ...newWorker, pfNumber: e.target.value })}
                  className="w-full border rounded p-2 text-xs font-mono"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsRegisterOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={registerWorkerMutation.isPending} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                {registerWorkerMutation.isPending ? "Registering..." : "Save Worker Profile"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};
