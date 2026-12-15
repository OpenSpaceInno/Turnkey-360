import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ROLE_CONFIG } from "@/lib/role-navigation";
import { parseJsonResponseSafely } from "@/lib/authFetch";
import { Users, RefreshCw, Clock, CheckCircle2, UserX, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";

interface MobileTeamAttendanceSectionProps {
  projectId?: number;
  projectName?: string;
  defaultCollapsed?: boolean;
}

function getLocalDateKey(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  try {
    return new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function formatClockTime(val?: string | null): string {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDuration(totalMinutes?: number, hoursWorked?: number): string {
  if (typeof totalMinutes === "number" && totalMinutes > 0) {
    const hrs = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  }
  if (typeof hoursWorked === "number" && hoursWorked > 0) {
    const mins = Math.round(hoursWorked * 60);
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return hrs > 0 ? `${hrs}h ${rem}m` : `${rem}m`;
  }
  return "0m";
}

export function MobileTeamAttendanceSection({
  projectId,
  projectName = "All Projects",
  defaultCollapsed = false,
}: MobileTeamAttendanceSectionProps) {
  const [expanded, setExpanded] = useState(!defaultCollapsed);
  const todayKey = useMemo(() => getLocalDateKey(0), []);
  const yesterdayKey = useMemo(() => getLocalDateKey(-1), []);

  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [statusFilter, setStatusFilter] = useState<"all" | "present" | "absent">("all");

  const {
    data: team = [],
    isLoading,
    isFetching,
    refetch,
  } = useQuery<any[]>({
    queryKey: ["attendance_team", projectId || "all", selectedDate],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (projectId) params.set("projectId", String(projectId));
      params.set("date", selectedDate);
      const res = await fetch(`/api/attendance/team?${params.toString()}`, {
        credentials: "include",
      });
      if (!res.ok) return [];
      const data = await parseJsonResponseSafely<any[]>(res);
      return Array.isArray(data) ? data : [];
    },
  });

  const stats = useMemo(() => {
    const onDuty = team.filter((m) => m.status === "on_duty").length;
    const completed = team.filter(
      (m) => m.status === "full_day" || m.status === "half_day" || m.status === "short_shift"
    ).length;
    const notIn = team.filter((m) => m.status === "absent" || (!m.checkedIn && !m.checkInTime)).length;
    return {
      total: team.length,
      present: onDuty + completed,
      onDuty,
      completed,
      notIn,
    };
  }, [team]);

  const filteredMembers = useMemo(() => {
    if (statusFilter === "present") {
      return team.filter((m) => m.status !== "absent");
    }
    if (statusFilter === "absent") {
      return team.filter((m) => m.status === "absent");
    }
    return team;
  }, [team, statusFilter]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="min-w-0 flex items-center gap-2 text-left flex-1"
        >
          <div className="min-w-0">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-primary shrink-0" />
              Team Attendance ({stats.present}/{stats.total} In)
            </h4>
            <p className="text-[11px] text-muted-foreground truncate">
              {projectName}
            </p>
          </div>
          <span className="text-[11px] font-semibold text-primary flex items-center gap-0.5 shrink-0">
            {expanded ? (
              <>Hide <ChevronUp className="w-3.5 h-3.5" /></>
            ) : (
              <>View <ChevronDown className="w-3.5 h-3.5" /></>
            )}
          </span>
        </button>

        {expanded && (
          <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedDate(todayKey)}
            className={cn(
              "px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors",
              selectedDate === todayKey
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground"
            )}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(yesterdayKey)}
            className={cn(
              "px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors",
              selectedDate === yesterdayKey
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground"
            )}
          >
            Yesterday
          </button>
          <input
            type="date"
            max={todayKey}
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(e.target.value);
            }}
            aria-label="Pick attendance date"
            className="h-7 px-1.5 rounded-lg border border-border bg-card text-[11px] font-mono text-foreground"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => refetch()}
            className="h-7 w-7 rounded-lg"
            aria-label="Refresh attendance"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", isFetching && "animate-spin")} />
          </Button>
          </div>
        )}
      </div>

      {!expanded ? null : (
        <>

      {/* Summary Bar */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === "present" ? "all" : "present")}
          className={cn(
            "p-2.5 rounded-xl border text-left transition-all",
            statusFilter === "present" ? "border-emerald-500 bg-emerald-50/50" : "bg-card border-border"
          )}
        >
          <span className="text-[10px] font-semibold text-muted-foreground flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            On Site
          </span>
          <span className="text-base font-black text-foreground block mt-0.5">{stats.onDuty}</span>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("all")}
          className={cn(
            "p-2.5 rounded-xl border text-left transition-all",
            statusFilter === "all" ? "border-primary/40 bg-primary/5" : "bg-card border-border"
          )}
        >
          <span className="text-[10px] font-semibold text-muted-foreground flex items-center gap-1">
            <Clock className="w-3 h-3 text-blue-600" />
            Checked Out
          </span>
          <span className="text-base font-black text-foreground block mt-0.5">{stats.completed}</span>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === "absent" ? "all" : "absent")}
          className={cn(
            "p-2.5 rounded-xl border text-left transition-all",
            statusFilter === "absent" ? "border-amber-500 bg-amber-50/50" : "bg-card border-border"
          )}
        >
          <span className="text-[10px] font-semibold text-muted-foreground flex items-center gap-1">
            <UserX className="w-3 h-3 text-amber-600" />
            Not In Yet
          </span>
          <span className="text-base font-black text-foreground block mt-0.5">{stats.notIn}</span>
        </button>
      </div>

      {/* Member Rows */}
      <Card className="rounded-2xl border-border/80 shadow-xs overflow-hidden">
        <CardContent className="p-2.5 divide-y divide-border/60">
          {isLoading ? (
            <div className="p-5 text-center text-xs text-muted-foreground">
              Loading team attendance...
            </div>
          ) : filteredMembers.length === 0 ? (
            <div className="p-5 text-center text-xs text-muted-foreground">
              No team members in this filter.
            </div>
          ) : (
            filteredMembers.map((member) => {
              const roleMeta = ROLE_CONFIG[member.activeRole] || {
                shortLabel: (member.activeRole || "Staff").replace(/_/g, " "),
              };

              const badgeStyle =
                member.status === "on_duty"
                  ? "bg-emerald-600 text-white border-emerald-600"
                  : member.status === "full_day"
                  ? "bg-blue-600 text-white border-blue-600"
                  : member.status === "half_day"
                  ? "bg-amber-500 text-white border-amber-500"
                  : member.status === "short_shift"
                  ? "bg-slate-600 text-white border-slate-600"
                  : "bg-muted text-muted-foreground border-border";

              return (
                <div
                  key={member.userId}
                  className="py-2.5 px-1.5 flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0">
                      {String(member.name || "?").charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">
                        {member.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {roleMeta.shortLabel}
                        {member.checkInTime ? (
                          <>
                            {" · "}IN {formatClockTime(member.checkInTime)}
                            {member.checkOutTime ? ` → OUT ${formatClockTime(member.checkOutTime)}` : ""}
                          </>
                        ) : (
                          ` · ${member.projectName}`
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-0.5">
                    <Badge className={cn("text-[10px] font-bold px-2 py-0.5", badgeStyle)}>
                      {member.dayLabel || (member.checkedIn ? "On Site" : "Not In Yet")}
                    </Badge>
                    {(member.totalMinutes > 0 || member.hoursWorked > 0) && (
                      <span className="text-[10px] font-mono text-muted-foreground block">
                        {formatDuration(member.totalMinutes, member.hoursWorked)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
        </>
      )}
    </div>
  );
}
