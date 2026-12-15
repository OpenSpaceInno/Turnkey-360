import { useState, useEffect } from "react";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { offlineFetch } from "@/lib/offlineQueue";
import { detectDeviceGps, getCachedDeviceGps } from "@/lib/deviceLocation";
import { useListProjects } from "@workspace/api-client-react";
import {
  MapPin,
  Clock,
  CheckCircle2,
  LogOut,
  LogIn,
  Navigation,
  ShieldCheck,
} from "lucide-react";
import { format } from "date-fns";

interface QuickAttendanceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultProjectId?: number;
}

export function QuickAttendanceDialog({
  open,
  onOpenChange,
  defaultProjectId,
}: QuickAttendanceDialogProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { terminology, fieldOps } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const projectLabel = terminology.projectLabel || "Project";
  const { data: projects } = useListProjects();

  const { data: attendance, refetch } = useQuery({
    queryKey: ["attendance_today"],
    queryFn: async () => {
      const res = await fetch("/api/attendance/today");
      if (!res.ok) return null;
      return parseJsonResponseSafely<any>(res);
    },
    enabled: open,
  });

  const [projectId, setProjectId] = useState<number>(defaultProjectId || 0);
  const [locationName, setLocationName] = useState("");
  const [notes, setNotes] = useState("");
  const [gpsCoordinates, setGpsCoordinates] = useState<string | null>(() => getCachedDeviceGps()?.formatted ?? null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(() => getCachedDeviceGps()?.accuracyMeters ?? null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (defaultProjectId) {
      setProjectId(defaultProjectId);
    } else if (projects && projects.length > 0 && !projectId) {
      setProjectId(projects[0].id);
    }
  }, [defaultProjectId, projects, projectId]);

  const selectedProject = projects?.find((p) => p.id === projectId);

  useEffect(() => {
    if (selectedProject?.location) {
      setLocationName(selectedProject.location);
    }
  }, [selectedProject]);

  const acquireGps = async (forceFresh = true, silent = false) => {
    setGpsLoading(true);
    try {
      const detected = await detectDeviceGps({ forceFresh });
      if (detected) {
        setGpsCoordinates(detected.formatted);
        setGpsAccuracy(detected.accuracyMeters);
        if (!silent) {
          toast({ title: "Device GPS Detected", description: detected.formatted });
        }
      } else if (!silent) {
        toast({ title: "GPS Signal Unavailable", description: "Allow location permission or retry outdoors." });
      }
    } finally {
      setGpsLoading(false);
    }
  };

  useEffect(() => {
    if (!open || attendance?.checkedIn) return;
    acquireGps(false, true).catch(() => {});
  }, [open, attendance?.checkedIn]);

  const handleCheckIn = async () => {
    if (!projectId) {
      toast({ title: "Select a project", description: "Please wait for assigned projects or select one.", variant: "destructive" });
      return;
    }
    setIsSubmitting(true);
    try {
      const result = await offlineFetch("/api/attendance/check-in", {
        method: "POST",
        body: {
          projectId,
          locationName: locationName || selectedProject?.location || `Field ${siteLabel}`,
          gpsCoordinates,
          notes,
        },
        label: `Attendance Check-In (${selectedProject?.name || siteLabel})`,
      });

      if (!result.ok) {
        throw new Error(result.data?.error || result.data?.message || "Check-in failed");
      }

      if (result.queued) {
        toast({
          title: "Clock IN Queued Offline",
          description: "Saved offline and will sync automatically when connected.",
        });
        onOpenChange(false);
        return;
      }

      queryClient.invalidateQueries();
      await refetch();
      toast({
        title: "Clocked IN",
        description: `Started at ${format(new Date(), "h:mm a")} on ${selectedProject?.name || "Site"}.`,
      });
      onOpenChange(false);
    } catch (err: any) {
      toast({
        title: "Check-in Error",
        description: formatFriendlyErrorMessage(err, "Check-in failed"),
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCheckOut = async () => {
    setIsSubmitting(true);
    try {
      const result = await offlineFetch("/api/attendance/check-out", {
        method: "POST",
        body: {
          recordId: attendance?.recordId,
          notes,
        },
        label: "Attendance Check-Out",
      });

      if (!result.ok) {
        throw new Error(result.data?.error || result.data?.message || "Check-out failed");
      }

      if (result.queued) {
        toast({
          title: "Clock OUT Queued Offline",
          description: "Saved offline and will sync automatically when connected.",
        });
        onOpenChange(false);
        return;
      }

      const updated = result.data || {};
      queryClient.invalidateQueries();
      await refetch();
      toast({
        title: "Clocked OUT",
        description: `${updated?.hoursWorked || 0} hrs recorded · ${updated?.dayLabel || "Shift completed"}.`,
      });
      onOpenChange(false);
    } catch (err: any) {
      toast({
        title: "Check-out Error",
        description: formatFriendlyErrorMessage(err, "Check-out failed"),
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isCheckedIn = attendance?.checkedIn;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 overflow-hidden sm:rounded-2xl max-h-[90vh] flex flex-col">
        <div className={`p-4 text-white shrink-0 ${isCheckedIn ? "bg-emerald-950" : "bg-slate-900"}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className={`p-1.5 rounded-lg border ${isCheckedIn ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30" : "bg-primary/20 text-primary border-primary/30"}`}>
                <Clock className="w-4 h-4" />
              </span>
              <div>
                <DialogTitle className="text-base font-bold text-white">
                  Daily Attendance (IN / OUT)
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-300">
                  {format(new Date(), "EEEE, MMMM d, yyyy")}
                </DialogDescription>
              </div>
            </div>

            <Badge
              variant="outline"
              className={`text-xs capitalize font-bold ${
                isCheckedIn
                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                  : "bg-slate-800 text-slate-400 border-slate-700"
              }`}
            >
              {isCheckedIn ? "On Site" : attendance?.dayLabel || "Not In Yet"}
            </Badge>
          </div>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto flex-1 min-h-0">
          {isCheckedIn ? (
            /* Checked In State */
            <div className="space-y-4 text-center py-2">
              <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 mx-auto flex items-center justify-center">
                <ShieldCheck className="w-8 h-8" />
              </div>

              <div>
                <h3 className="font-bold text-base text-foreground">You are currently Checked In</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Logged in at <span className="font-bold text-foreground">{attendance.checkInTime ? format(new Date(attendance.checkInTime), "h:mm a") : "Morning"}</span> on <span className="font-bold text-foreground">{attendance.projectName}</span>
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Location: {attendance.location}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-muted/40 border text-xs text-left space-y-1">
                <span className="font-semibold text-foreground">End of Shift Notes (Optional)</span>
                <Input
                  placeholder="e.g. Handed over site keys to night security..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="h-8 text-xs bg-background"
                />
              </div>

              <Button
                onClick={handleCheckOut}
                disabled={isSubmitting}
                className="w-full gap-2 bg-rose-600 hover:bg-rose-700 text-white font-bold h-11 rounded-xl shadow-sm cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                {isSubmitting ? "Recording..." : "Clock Out / End Shift"}
              </Button>
            </div>
          ) : (
            /* Check In Form */
            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Assigned {projectLabel} / {siteLabel}</Label>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-lg border text-xs font-medium bg-background"
                >
                  {(projects || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">{siteLabel} Station / Zone</Label>
                <div className="flex gap-2">
                  <Input
                    placeholder={fieldOps.attendanceLocationPlaceholder}
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                    className="h-9 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => acquireGps(true, false)}
                    disabled={gpsLoading}
                    aria-label="Refresh device GPS"
                    className="shrink-0 gap-1 text-xs h-9 px-2.5"
                  >
                    <Navigation className="w-3.5 h-3.5 text-primary" />
                    {gpsLoading ? "Locating..." : gpsCoordinates ? "Refresh" : "Detect GPS"}
                  </Button>
                </div>
                {gpsCoordinates ? (
                  <p className="text-[11px] text-emerald-600 font-mono flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    <span>
                      GPS: {gpsCoordinates}
                      {gpsAccuracy != null ? ` (±${gpsAccuracy}m)` : ""}
                    </span>
                  </p>
                ) : gpsLoading ? (
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <Navigation className="w-3 h-3 animate-pulse" />
                    Detecting device GPS coordinates...
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Shift Remarks (Optional)</Label>
                <Input
                  placeholder="e.g. Concrete pour shift today"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <Button
                onClick={handleCheckIn}
                disabled={isSubmitting}
                className="w-full gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-11 rounded-xl shadow-sm cursor-pointer mt-2"
              >
                <LogIn className="w-4 h-4" />
                {isSubmitting ? "Clocking In..." : "Clock In / Start Site Shift"}
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

