export interface AttendanceSession {
  checkInTime: string;
  checkOutTime: string | null;
  projectId: number | null;
  projectName: string;
  location: string;
  gps: string | null;
  notes?: string | null;
  checkoutNotes?: string | null;
}

export type AttendanceDayStatus =
  | "on_duty"
  | "full_day"
  | "half_day"
  | "short_shift"
  | "absent";

export interface AttendanceDayCalculation {
  checkedIn: boolean;
  status: AttendanceDayStatus;
  firstCheckInTime: string | null;
  lastCheckOutTime: string | null;
  currentSessionStart: string | null;
  completedMinutes: number;
  totalMinutes: number;
  hoursWorked: number;
  dayValue: number;
  dayLabel: string;
  overtimeHours: number;
  sessionsCount: number;
}

const DEFAULT_TIMEZONE = process.env.ATTENDANCE_TIMEZONE || "Asia/Kolkata";

export function formatAttendanceDateKey(
  dateInput: Date | string = new Date(),
  timeZone = DEFAULT_TIMEZONE,
): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    return formatAttendanceDateKey(new Date(), timeZone);
  }
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || DEFAULT_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function normalizeGpsPayload(body: Record<string, any>): string | null {
  if (typeof body.gpsCoordinates === "string" && body.gpsCoordinates.trim()) {
    return body.gpsCoordinates.trim();
  }
  const lat = body.latitude ?? body.lat;
  const lng = body.longitude ?? body.lng;
  if (lat !== undefined && lat !== null && lng !== undefined && lng !== null && String(lat).trim() && String(lng).trim()) {
    return `${String(lat).trim()}, ${String(lng).trim()}`;
  }
  return null;
}

export function extractAttendanceSessions(meta: Record<string, any> | null, fallbackDate?: Date | string): AttendanceSession[] {
  if (!meta) return [];
  if (Array.isArray(meta.sessions) && meta.sessions.length > 0) {
    return meta.sessions.map((s: any) => ({
      checkInTime: String(s.checkInTime || fallbackDate || new Date().toISOString()),
      checkOutTime: s.checkOutTime ? String(s.checkOutTime) : null,
      projectId: s.projectId != null ? Number(s.projectId) : meta.projectId ?? null,
      projectName: String(s.projectName || meta.projectName || "Field Site"),
      location: String(s.location || meta.location || "Main Site"),
      gps: s.gps ?? meta.gps ?? null,
      notes: s.notes ?? null,
      checkoutNotes: s.checkoutNotes ?? null,
    }));
  }
  if (meta.checkInTime || fallbackDate) {
    return [
      {
        checkInTime: String(meta.checkInTime || (fallbackDate ? new Date(fallbackDate).toISOString() : new Date().toISOString())),
        checkOutTime: meta.checkOutTime ? String(meta.checkOutTime) : null,
        projectId: meta.projectId != null ? Number(meta.projectId) : null,
        projectName: String(meta.projectName || "Field Site"),
        location: String(meta.location || "Main Site"),
        gps: meta.gps ?? null,
        notes: meta.notes ?? null,
        checkoutNotes: meta.checkoutNotes ?? null,
      },
    ];
  }
  return [];
}

export function calculateAttendanceDay(
  sessions: AttendanceSession[],
  now: Date = new Date()
): AttendanceDayCalculation {
  if (!sessions || sessions.length === 0) {
    return {
      checkedIn: false,
      status: "absent",
      firstCheckInTime: null,
      lastCheckOutTime: null,
      currentSessionStart: null,
      completedMinutes: 0,
      totalMinutes: 0,
      hoursWorked: 0,
      dayValue: 0,
      dayLabel: "Not In Yet",
      overtimeHours: 0,
      sessionsCount: 0,
    };
  }

  let completedMs = 0;
  let openSession: AttendanceSession | null = null;

  for (const s of sessions) {
    const startMs = new Date(s.checkInTime).getTime();
    if (Number.isNaN(startMs)) continue;
    if (s.checkOutTime) {
      const endMs = new Date(s.checkOutTime).getTime();
      if (!Number.isNaN(endMs) && endMs > startMs) {
        completedMs += endMs - startMs;
      }
    } else {
      openSession = s;
    }
  }

  const completedMinutes = Math.max(0, Math.round(completedMs / 60000));
  const openMs = openSession
    ? Math.max(0, now.getTime() - new Date(openSession.checkInTime).getTime())
    : 0;
  const totalMs = completedMs + openMs;
  const totalMinutes = Math.max(sessions.length > 0 ? 1 : 0, Math.round(totalMs / 60000));
  const hoursWorked = Number((totalMinutes / 60).toFixed(2));
  const overtimeHours = hoursWorked > 9 ? Number((hoursWorked - 9).toFixed(2)) : 0;

  const checkedIn = Boolean(openSession);
  const completedHours = completedMinutes / 60;
  const creditHours = checkedIn ? completedHours : hoursWorked;

  let dayValue = 0;
  if (creditHours >= 8) dayValue = 1;
  else if (creditHours >= 4) dayValue = 0.5;

  let status: AttendanceDayStatus;
  let dayLabel: string;

  if (checkedIn) {
    status = "on_duty";
    dayLabel = dayValue >= 1 ? "On Site (1.0d+)" : dayValue >= 0.5 ? "On Site (0.5d+)" : "On Site";
  } else if (dayValue === 1) {
    status = "full_day";
    dayLabel = "Full Day (1.0)";
  } else if (dayValue === 0.5) {
    status = "half_day";
    dayLabel = "Half Day (0.5)";
  } else {
    status = "short_shift";
    dayLabel = "Short Shift (<4h)";
  }

  const closedSessions = sessions.filter((s) => Boolean(s.checkOutTime));
  const lastClosed = closedSessions.length > 0 ? closedSessions[closedSessions.length - 1] : null;

  return {
    checkedIn,
    status,
    firstCheckInTime: sessions[0]?.checkInTime || null,
    lastCheckOutTime: checkedIn ? null : lastClosed?.checkOutTime || null,
    currentSessionStart: openSession?.checkInTime || null,
    completedMinutes,
    totalMinutes,
    hoursWorked,
    dayValue,
    dayLabel,
    overtimeHours,
    sessionsCount: sessions.length,
  };
}
