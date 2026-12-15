import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Clock, LogIn, LogOut, MapPin, CalendarDays, Navigation } from "lucide-react";
import { detectDeviceGps, getCachedDeviceGps, type DeviceGpsCoordinates } from "@/lib/deviceLocation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { offlineFetch } from "@/lib/offlineQueue";

interface MobileAttendanceWidgetProps {
  projectId?: number;
  projectName?: string;
}

function formatTimeShort(val?: string | null): string {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatElapsed(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

export function MobileAttendanceWidget({
  projectId,
  projectName = "No project assigned",
}: MobileAttendanceWidgetProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [submitting, setSubmitting] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deviceGps, setDeviceGps] = useState<DeviceGpsCoordinates | null>(() => getCachedDeviceGps());
  const [tick, setTick] = useState(0);

  useEffect(() => {
    detectDeviceGps({ forceFresh: false })
      .then((coords) => {
        if (coords) setDeviceGps(coords);
      })
      .catch(() => {});
  }, []);

  const { data: historyData, isLoading: historyLoading } = useQuery<any>({
    queryKey: ["attendance_history"],
    queryFn: async () => {
      const res = await fetch("/api/attendance/history?days=30", {
        credentials: "include",
      });
      if (!res.ok) return null;
      return parseJsonResponseSafely<any>(res);
    },
    enabled: historyOpen,
  });

  const { data: todayData, refetch } = useQuery({
    queryKey: ["attendance_today"],
    queryFn: async () => {
      const uid = localStorage.getItem("kanak_current_user_id");
      const headers: Record<string, string> = {};
      if (uid) headers["x-user-id"] = uid;
      const res = await fetch("/api/attendance/today", { headers });
      if (!res.ok) return null;
      return parseJsonResponseSafely<any>(res);
    },
    refetchInterval: 60000,
  });

  const isCheckedIn = Boolean(todayData?.checkedIn);
  const hasStartedToday = Boolean(todayData?.firstCheckInTime || todayData?.checkInTime);

  // Live minute ticker while on duty
  useEffect(() => {
    if (!isCheckedIn) return;
    const id = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(id);
  }, [isCheckedIn]);

  const liveMinutes = (() => {
    if (!todayData) return 0;
    if (isCheckedIn && todayData.currentSessionStart) {
      const openMins = Math.max(
        0,
        Math.round((Date.now() - new Date(todayData.currentSessionStart).getTime()) / 60000)
      );
      return Number(todayData.completedMinutes || 0) + openMins + tick * 0;
    }
    if (typeof todayData.totalMinutes === "number") return todayData.totalMinutes;
    return Math.round(Number(todayData.hoursWorked || 0) * 60);
  })();

  const handleToggleAttendance = async () => {
    if (!projectId && !isCheckedIn) {
      toast({
        title: "No Project Assigned Yet",
        description: "Ask your Project Manager or Administrator to assign you to a site before clocking IN.",
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);
    try {
      let latitude = deviceGps?.latitude;
      let longitude = deviceGps?.longitude;
      let gpsCoordinates = deviceGps?.formatted;

      if (!isCheckedIn && !gpsCoordinates) {
        const fresh = await detectDeviceGps({ forceFresh: true, timeoutMs: 4000 });
        if (fresh) {
          setDeviceGps(fresh);
          latitude = fresh.latitude;
          longitude = fresh.longitude;
          gpsCoordinates = fresh.formatted;
        }
      }

      const uid = localStorage.getItem("kanak_current_user_id");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (uid) headers["x-user-id"] = uid;

      const endpoint = isCheckedIn ? "/api/attendance/check-out" : "/api/attendance/check-in";
      const result = await offlineFetch(endpoint, {
        method: "POST",
        headers,
        body: isCheckedIn
          ? { recordId: todayData?.recordId, notes: "Clocked out via mobile app" }
          : {
              projectId,
              latitude,
              longitude,
              gpsCoordinates,
              notes: "Clocked in via mobile app",
            },
        label: isCheckedIn ? "Attendance Check-Out" : `Attendance Check-In (${projectName})`,
      });

      if (!result.ok) {
        throw new Error(result.data?.error || result.data?.message || "Could not update attendance.");
      }

      if (result.queued) {
        toast({
          title: isCheckedIn ? "Check-Out Queued Offline" : "Check-In Queued Offline",
          description: "Punch saved offline and will sync automatically when signal returns.",
        });
        return;
      }

      const updated = result.data || {};
      toast({
        title: updated.checkedIn ? "Clocked IN" : "Clocked OUT",
        description: updated.checkedIn
          ? `Started work at ${updated.projectName || projectName}`
          : `Worked ${formatElapsed(updated.totalMinutes || 0)} · ${updated.dayLabel}`,
      });

      await refetch();
      queryClient.invalidateQueries({ queryKey: ["attendance_today"] });
      queryClient.invalidateQueries({ queryKey: ["attendance_team"] });
      queryClient.invalidateQueries({ queryKey: ["attendance_history"] });
    } catch (err: any) {
      toast({
        title: "Attendance Not Saved",
        description: formatFriendlyErrorMessage(err, "Could not update attendance. Please try again."),
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const badgeClass = isCheckedIn
    ? "bg-emerald-600 text-white"
    : todayData?.status === "full_day"
    ? "bg-blue-600 text-white"
    : todayData?.status === "half_day"
    ? "bg-amber-500 text-white"
    : todayData?.status === "short_shift"
    ? "bg-slate-600 text-white"
    : "bg-muted text-muted-foreground";

  const statusText = isCheckedIn
    ? "On Site"
    : todayData?.dayLabel || "Not Clocked In";

  return (
    <Card className="rounded-2xl border-border/80 shadow-xs overflow-hidden bg-card">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5">
              <span
                className={cn(
                  "w-2 h-2 rounded-full shrink-0",
                  isCheckedIn ? "bg-emerald-500 animate-pulse" : "bg-muted-foreground/40"
                )}
              />
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Today's Attendance
              </span>
            </div>
            <h3 className="font-bold text-sm text-foreground truncate flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="truncate">{todayData?.projectName && hasStartedToday ? todayData.projectName : projectName}</span>
            </h3>
            {deviceGps && (
              <p className="text-[10px] font-mono text-emerald-600 flex items-center gap-1 truncate">
                <Navigation className="w-2.5 h-2.5 shrink-0" />
                <span>GPS: {deviceGps.formatted}</span>
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-muted hover:bg-muted/80 text-foreground flex items-center gap-1"
            >
              <CalendarDays className="w-3 h-3 text-primary" />
              My Log
            </button>
            <Badge className={cn("px-2.5 py-0.5 text-[11px] font-bold rounded-full shrink-0", badgeClass)}>
              {statusText}
            </Badge>
          </div>
        </div>

        {/* IN / OUT Time & Day Calculation Summary */}
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/50 border border-border/60 p-2.5 text-center">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">IN</span>
            <span className="text-xs font-bold text-foreground font-mono">
              {formatTimeShort(todayData?.firstCheckInTime || todayData?.checkInTime)}
            </span>
          </div>
          <div className="border-x border-border/60">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">OUT</span>
            <span className="text-xs font-bold text-foreground font-mono">
              {isCheckedIn ? "Active" : formatTimeShort(todayData?.lastCheckOutTime || todayData?.checkOutTime)}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">Total Time</span>
            <span className="text-xs font-bold text-foreground font-mono flex items-center justify-center gap-1">
              <Clock className="w-3 h-3 text-primary" />
              {hasStartedToday ? formatElapsed(liveMinutes) : "0m"}
            </span>
          </div>
        </div>

        {/* Big Plain-English Action Button */}
        {!projectId && !isCheckedIn ? (
          <div className="rounded-xl border border-dashed border-amber-300/80 bg-amber-50/40 dark:bg-amber-950/20 px-3 py-2.5 text-center">
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
              No project assigned yet
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Once a Project Manager assigns you to a site, you can Clock IN here.
            </p>
          </div>
        ) : (
          <Button
            size="lg"
            onClick={handleToggleAttendance}
            disabled={submitting}
            className={cn(
              "w-full h-11 rounded-xl text-sm font-bold gap-2 shadow-xs active:scale-[0.98] transition-all",
              isCheckedIn
                ? "bg-amber-600 hover:bg-amber-700 text-white"
                : "bg-emerald-600 hover:bg-emerald-700 text-white"
            )}
          >
            {isCheckedIn ? (
              <>
                <LogOut className="w-4 h-4" />
                {submitting ? "Ending Shift..." : "Clock OUT (End Day)"}
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4" />
                {submitting
                  ? "Starting Shift..."
                  : hasStartedToday
                  ? "Clock IN Again"
                  : "Clock IN (Start Day)"}
              </>
            )}
          </Button>
        )}
      </CardContent>

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-w-sm rounded-2xl max-h-[85dvh] flex flex-col p-4 overflow-hidden">
          <DialogHeader className="text-left pb-2 border-b shrink-0">
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-primary" />
              My Attendance Log (Last 30 Days)
            </DialogTitle>
            <DialogDescription className="text-xs">
              Daily IN / OUT punches and calculated workday totals
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-3 py-2">
            {historyData?.summary && (
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="p-2 rounded-xl bg-muted/50 border">
                  <span className="text-[10px] text-muted-foreground block">Eq. Days</span>
                  <span className="text-sm font-black text-foreground">{historyData.summary.equivalentDays}</span>
                </div>
                <div className="p-2 rounded-xl bg-blue-50/70 border border-blue-200/70">
                  <span className="text-[10px] text-blue-700 block">Full</span>
                  <span className="text-sm font-black text-blue-800">{historyData.summary.fullDays}</span>
                </div>
                <div className="p-2 rounded-xl bg-amber-50/70 border border-amber-200/70">
                  <span className="text-[10px] text-amber-700 block">Half</span>
                  <span className="text-sm font-black text-amber-800">{historyData.summary.halfDays}</span>
                </div>
                <div className="p-2 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
                  <span className="text-[10px] text-emerald-700 block">Hours</span>
                  <span className="text-sm font-black text-emerald-800">{historyData.summary.totalHours}h</span>
                </div>
              </div>
            )}

            {historyLoading ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                Loading your attendance history...
              </div>
            ) : !historyData?.records?.length ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                No attendance punches recorded in the last 30 days.
              </div>
            ) : (
              <div className="divide-y divide-border/60 border rounded-xl overflow-hidden bg-card">
                {historyData.records.map((rec: any) => (
                  <div key={rec.date} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-foreground font-mono">{rec.date}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {rec.projectName} · IN {formatTimeShort(rec.checkInTime)}
                        {rec.checkOutTime ? ` → OUT ${formatTimeShort(rec.checkOutTime)}` : ""}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <Badge variant="outline" className="text-[10px] font-semibold">
                        {rec.dayLabel}
                      </Badge>
                      <span className="block text-[10px] font-mono text-muted-foreground mt-0.5">
                        {formatElapsed(rec.totalMinutes || 0)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

