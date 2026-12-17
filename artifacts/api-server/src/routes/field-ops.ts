import { Router, type IRouter } from "express";
import { eq, desc, and, gte, sql, or, isNull, inArray } from "drizzle-orm";
import {
  db,
  communicationsTable,
  projectsTable,
  usersTable,
  materialRequestsTable,
  materialRequestItemsTable,
  expensesTable,
  raBillsTable,
  materialsTable,
  purchaseOrdersTable,
  tasksTable,
  vendorsTable,
  punchListItemsTable,
  variationOrdersTable,
  variationOrderItemsTable,
  measurementBooksTable,
  measurementBookItemsTable,
} from "@workspace/db";
import { getCurrentUser } from "../lib/session";
import { requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { normalizeModuleKeys } from "../lib/saas-domains";
import { numKeys } from "../lib/transforms";
import { parseLeadershipAssignments } from "../lib/project-visibility";
import { isProjectVisibleToUser, ensureProjectAccess, getUserScope } from "./projects";
import {
  calculateAttendanceDay,
  extractAttendanceSessions,
  formatAttendanceDateKey,
  normalizeGpsPayload,
  type AttendanceSession,
} from "../lib/attendance-helpers";
import { assertTransition, requireParamId } from "../lib/request-helpers";
import { sendRouteError } from "../lib/error-handler";
import { emitWorkflowEvent, recomputeProjectProgress } from "../lib/workflow-events";
import { insertReturning, updateReturning } from "../lib/db-helpers";

const router: IRouter = Router();

router.use(
  ["/dpr", "/field/store-overview", "/field/store-receive", "/field/store-issue", "/field/subcontractor-portal", "/field/supervisor-summary"],
  async (req, res, next) => {
    try {
      const pid = (req.query.projectId as string) || req.body?.projectId;
      if (pid && !(await ensureProjectAccess(req, res, pid))) return;
      next();
    } catch (err) {
      next(err);
    }
  }
);

async function resolveProjectForUser(reqProjectId: any, userId?: number, tenantId?: number): Promise<number> {
  if (reqProjectId) return Number(reqProjectId);
  if (userId) {
    const conds: any[] = [
      or(
        eq(projectsTable.siteEngineerId, userId),
        eq(projectsTable.siteSupervisorId, userId),
        eq(projectsTable.projectManagerId, userId),
        eq(projectsTable.qaEngineerId, userId),
        eq(projectsTable.createdById, userId)
      ),
    ];
    if (tenantId) conds.push(eq(projectsTable.tenantId, tenantId));
    const [assigned] = await db
      .select({ id: projectsTable.id })
      .from(projectsTable)
      .where(and(...conds))
      .limit(1);
    if (assigned) return assigned.id;
  }
  const firstQuery = tenantId
    ? db.select({ id: projectsTable.id }).from(projectsTable).where(eq(projectsTable.tenantId, tenantId)).limit(1)
    : db.select({ id: projectsTable.id }).from(projectsTable).limit(1);
  const [first] = await firstQuery;
  return first ? first.id : 1;
}

// Helper to extract metadata block (case-insensitive tag support for seeded & live logs)
function extractMeta<T = any>(content: string | null | undefined, tag: string): T | null {
  if (!content) return null;
  const regex = new RegExp(`\\[${tag}\\]([\\s\\S]*?)\\[\\/${tag}\\]`, "i");
  const match = content.match(regex);
  if (!match || !match[1]) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function updateMetaBlock(content: string, tag: string, newMeta: any): string {
  const metaString = `[${tag}]${JSON.stringify(newMeta)}[/${tag}]`;
  const regex = new RegExp(`\\[${tag}\\][\\s\\S]*?\\[\\/${tag}\\]`);
  if (regex.test(content)) {
    return content.replace(regex, metaString);
  }
  return `${metaString}\n\n${content}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. ATTENDANCE & IN/OUT DAY CALCULATION ENDPOINTS
// ─────────────────────────────────────────────────────────────────────────────

function collectProjectMemberIds(project: any): number[] {
  const ids = new Set<number>();
  for (const id of [
    project.projectManagerId,
    project.siteEngineerId,
    project.siteSupervisorId,
    project.qaEngineerId,
    project.storekeeperId,
    project.accountantId,
    project.procurementOfficerId,
    project.salesManagerId,
    project.subcontractorId,
    project.createdById,
  ]) {
    if (id != null && Number(id) > 0) ids.add(Number(id));
  }
  const extra = parseLeadershipAssignments(project.leadershipAssignments);
  for (const val of Object.values(extra)) {
    if (val > 0) ids.add(val);
  }
  return Array.from(ids);
}

async function findUserAttendanceForDate(userId: number, dateKey: string) {
  const rows = await db
    .select({
      c: communicationsTable,
      pName: projectsTable.name,
    })
    .from(communicationsTable)
    .leftJoin(projectsTable, eq(projectsTable.id, communicationsTable.projectId))
    .where(
      and(
        eq(communicationsTable.createdById, userId),
        eq(communicationsTable.communicationType, "site_attendance")
      )
    )
    .orderBy(desc(communicationsTable.communicationDate))
    .limit(10);

  return rows.find((r) => {
    const meta = extractMeta(r.c.content, "ATTENDANCE_META") || {};
    const recordDateKey =
      typeof meta.attendanceDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(meta.attendanceDate)
        ? meta.attendanceDate
        : formatAttendanceDateKey(r.c.communicationDate);
    return recordDateKey === dateKey;
  });
}

// GET /api/attendance/today
router.get("/attendance/today", async (req, res): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const dateParam = typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : formatAttendanceDateKey();

    const todayRecord = await findUserAttendanceForDate(me.id, dateParam);

    if (!todayRecord) {
      res.json({
        date: dateParam,
        ...calculateAttendanceDay([]),
      });
      return;
    }

    const meta = extractMeta(todayRecord.c.content, "ATTENDANCE_META") || {};
    const sessions = extractAttendanceSessions(meta, todayRecord.c.communicationDate);
    const calc = calculateAttendanceDay(sessions);
    const activeSession = sessions[sessions.length - 1];

    res.json({
      date: dateParam,
      recordId: todayRecord.c.id,
      ...calc,
      checkInTime: calc.firstCheckInTime,
      checkOutTime: calc.lastCheckOutTime,
      projectId: activeSession?.projectId ?? todayRecord.c.projectId,
      projectName: todayRecord.pName || activeSession?.projectName || meta.projectName || "Field Site",
      location: activeSession?.location || meta.location || "Main Site",
      gps: activeSession?.gps || meta.gps || null,
      notes: activeSession?.notes || meta.notes || null,
      sessions,
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// POST /api/attendance/check-in
router.post("/attendance/check-in", async (req, res): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const b = req.body ?? {};
    const projectId = b.projectId ? parseInt(b.projectId, 10) : null;
    if (projectId && !(await ensureProjectAccess(req, res, projectId))) return;

    const todayKey = formatAttendanceDateKey();
    const now = new Date();
    const nowIso = now.toISOString();

    let projectName = "Field Site";
    let projectLocation = "Main Site";
    if (projectId) {
      const [proj] = await db.select().from(projectsTable).where(eq(projectsTable.id, projectId));
      if (proj) {
        projectName = proj.name;
        projectLocation = proj.location || projectLocation;
      }
    }

    const gps = normalizeGpsPayload(b);
    const location = b.locationName || projectLocation;
    const notes = b.notes || null;

    const existing = await findUserAttendanceForDate(me.id, todayKey);
    if (existing) {
      const currentMeta = extractMeta(existing.c.content, "ATTENDANCE_META") || {};
      const sessions = extractAttendanceSessions(currentMeta, existing.c.communicationDate);
      const existingCalc = calculateAttendanceDay(sessions, now);

      if (existingCalc.checkedIn) {
        res.json({
          success: true,
          recordId: existing.c.id,
          ...existingCalc,
          checkInTime: existingCalc.firstCheckInTime,
          checkOutTime: existingCalc.lastCheckOutTime,
          projectId: existing.c.projectId ?? projectId,
          projectName: existing.pName || currentMeta.projectName || projectName,
          location: currentMeta.location || location,
          gps: currentMeta.gps || gps,
        });
        return;
      }

      const newSession: AttendanceSession = {
        checkInTime: nowIso,
        checkOutTime: null,
        projectId,
        projectName,
        location,
        gps,
        notes,
      };
      const updatedSessions = [...sessions, newSession];
      const calc = calculateAttendanceDay(updatedSessions, now);

      const updatedMeta = {
        ...currentMeta,
        attendanceDate: todayKey,
        status: "checked_in",
        checkInTime: calc.firstCheckInTime,
        checkOutTime: null,
        projectId: projectId ?? currentMeta.projectId ?? null,
        projectName,
        location,
        gps: gps || currentMeta.gps || null,
        sessions: updatedSessions,
        totalMinutes: calc.totalMinutes,
        hoursWorked: calc.hoursWorked,
        dayValue: calc.dayValue,
        dayLabel: calc.dayLabel,
        dayStatus: calc.status,
      };

      const updatedContent =
        updateMetaBlock(existing.c.content || "", "ATTENDANCE_META", updatedMeta) +
        `\n\n**Resumed shift:** ${now.toLocaleTimeString("en-IN")} @ ${projectName}.`;

      await db
        .update(communicationsTable)
        .set({
          projectId: projectId ?? existing.c.projectId,
          content: updatedContent,
          subject: `Attendance Active: ${me.name} @ ${projectName}`,
        })
        .where(eq(communicationsTable.id, existing.c.id));

      res.status(200).json({
        success: true,
        recordId: existing.c.id,
        ...calc,
        checkInTime: calc.firstCheckInTime,
        checkOutTime: calc.lastCheckOutTime,
        projectId: projectId ?? existing.c.projectId,
        projectName,
        location,
        gps,
      });
      return;
    }

    const firstSession: AttendanceSession = {
      checkInTime: nowIso,
      checkOutTime: null,
      projectId,
      projectName,
      location,
      gps,
      notes,
    };
    const calc = calculateAttendanceDay([firstSession], now);
    const meta = {
      attendanceDate: todayKey,
      status: "checked_in",
      checkInTime: nowIso,
      checkOutTime: null,
      projectId,
      projectName,
      location,
      gps,
      notes,
      sessions: [firstSession],
      totalMinutes: calc.totalMinutes,
      hoursWorked: calc.hoursWorked,
      dayValue: calc.dayValue,
      dayLabel: calc.dayLabel,
      dayStatus: calc.status,
    };

    const content = `[ATTENDANCE_META]${JSON.stringify(meta)}[/ATTENDANCE_META]\n\n**Site Attendance Log:**\n${me.name} checked in at ${now.toLocaleTimeString("en-IN")} on ${projectName}.`;

    const [record] = await insertReturning(db, communicationsTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId,
      communicationType: "site_attendance",
      subject: `Attendance Check-In: ${me.name} @ ${projectName}`,
      content,
      communicationDate: now,
      participants: me.name,
      createdById: me.id,
    });

    res.status(201).json({
      success: true,
      recordId: record!.id,
      ...calc,
      checkInTime: calc.firstCheckInTime,
      checkOutTime: calc.lastCheckOutTime,
      projectId,
      projectName,
      location,
      gps,
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// POST /api/attendance/check-out
router.post("/attendance/check-out", async (req, res): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const b = req.body ?? {};
    const recordId = b.recordId ? parseInt(b.recordId, 10) : null;
    const todayKey = formatAttendanceDateKey();

    let targetRecord: any = null;
    if (recordId) {
      const [rec] = await db
        .select()
        .from(communicationsTable)
        .where(eq(communicationsTable.id, recordId));
      if (rec && rec.createdById !== me.id && me.activeRole !== "admin" && me.activeRole !== "project_manager") {
        res.status(403).json({ error: "Access denied. You can only check out your own attendance record." });
        return;
      }
      targetRecord = rec;
    } else {
      const found = await findUserAttendanceForDate(me.id, todayKey);
      targetRecord = found?.c || null;
    }

    if (!targetRecord) {
      res.status(404).json({ error: "No active check-in found for today" });
      return;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const currentMeta = extractMeta(targetRecord.content, "ATTENDANCE_META") || {};
    const sessions = extractAttendanceSessions(currentMeta, targetRecord.communicationDate);
    const openIdx = sessions.findIndex((s) => !s.checkOutTime);
    if (openIdx === -1) {
      const alreadyCalc = calculateAttendanceDay(sessions, now);
      res.json({
        success: true,
        recordId: targetRecord.id,
        ...alreadyCalc,
        checkInTime: alreadyCalc.firstCheckInTime,
        checkOutTime: alreadyCalc.lastCheckOutTime,
      });
      return;
    }

    sessions[openIdx] = {
      ...sessions[openIdx],
      checkOutTime: nowIso,
      checkoutNotes: b.notes || null,
    };

    const calc = calculateAttendanceDay(sessions, now);
    const updatedMeta = {
      ...currentMeta,
      attendanceDate: currentMeta.attendanceDate || todayKey,
      status: "checked_out",
      checkInTime: calc.firstCheckInTime,
      checkOutTime: calc.lastCheckOutTime,
      hoursWorked: calc.hoursWorked,
      totalMinutes: calc.totalMinutes,
      dayValue: calc.dayValue,
      dayLabel: calc.dayLabel,
      dayStatus: calc.status,
      overtimeHours: calc.overtimeHours,
      checkoutNotes: b.notes || null,
      sessions,
    };

    const updatedContent =
      updateMetaBlock(targetRecord.content || "", "ATTENDANCE_META", updatedMeta) +
      `\n\n**Checked out:** ${now.toLocaleTimeString("en-IN")} (${calc.hoursWorked} hrs · ${calc.dayLabel}).`;

    await db
      .update(communicationsTable)
      .set({
        content: updatedContent,
        subject: `Attendance Completed: ${me.name} (${calc.hoursWorked} hrs · ${calc.dayLabel})`,
      })
      .where(eq(communicationsTable.id, targetRecord.id));

    res.json({
      success: true,
      recordId: targetRecord.id,
      ...calc,
      checkInTime: calc.firstCheckInTime,
      checkOutTime: calc.lastCheckOutTime,
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// POST /api/attendance/quick-toggle (1-Tap Clock-In/Clock-Out)
router.post("/attendance/quick-toggle", async (req, res): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const todayKey = formatAttendanceDateKey();
    const b = req.body ?? {};
    const projectId = b.projectId ? parseInt(b.projectId, 10) : null;
    if (projectId && !(await ensureProjectAccess(req, res, projectId))) return;

    const todayRecord = await findUserAttendanceForDate(me.id, todayKey);
    const now = new Date();
    const nowIso = now.toISOString();

    if (todayRecord) {
      const currentMeta = extractMeta(todayRecord.c.content, "ATTENDANCE_META") || {};
      const sessions = extractAttendanceSessions(currentMeta, todayRecord.c.communicationDate);
      const openIdx = sessions.findIndex((s) => !s.checkOutTime);

      if (openIdx !== -1) {
        sessions[openIdx] = { ...sessions[openIdx], checkOutTime: nowIso };
        const calc = calculateAttendanceDay(sessions, now);
        const updatedMeta = {
          ...currentMeta,
          attendanceDate: currentMeta.attendanceDate || todayKey,
          status: "checked_out",
          checkInTime: calc.firstCheckInTime,
          checkOutTime: calc.lastCheckOutTime,
          hoursWorked: calc.hoursWorked,
          totalMinutes: calc.totalMinutes,
          dayValue: calc.dayValue,
          dayLabel: calc.dayLabel,
          dayStatus: calc.status,
          overtimeHours: calc.overtimeHours,
          sessions,
        };
        const updatedContent =
          updateMetaBlock(todayRecord.c.content || "", "ATTENDANCE_META", updatedMeta) +
          `\n\n**Checked out:** ${now.toLocaleTimeString("en-IN")} (${calc.hoursWorked} hrs · ${calc.dayLabel}).`;

        await db
          .update(communicationsTable)
          .set({
            content: updatedContent,
            subject: `Attendance Completed: ${me.name} (${calc.hoursWorked} hrs · ${calc.dayLabel})`,
          })
          .where(eq(communicationsTable.id, todayRecord.c.id));

        res.json({
          success: true,
          recordId: todayRecord.c.id,
          ...calc,
          checkInTime: calc.firstCheckInTime,
          checkOutTime: calc.lastCheckOutTime,
          message: `Shift ended (${calc.hoursWorked} hrs · ${calc.dayLabel}).`,
        });
        return;
      }
    }

    let projectName = "Field Site";
    let projectLocation = "Main Site";
    if (projectId) {
      const [proj] = await db.select().from(projectsTable).where(eq(projectsTable.id, projectId));
      if (proj) {
        projectName = proj.name;
        projectLocation = proj.location || projectLocation;
      }
    }

    const gps = normalizeGpsPayload(b);
    const location = b.locationName || projectLocation;

    if (todayRecord) {
      const currentMeta = extractMeta(todayRecord.c.content, "ATTENDANCE_META") || {};
      const sessions = extractAttendanceSessions(currentMeta, todayRecord.c.communicationDate);
      const updatedSessions: AttendanceSession[] = [
        ...sessions,
        {
          checkInTime: nowIso,
          checkOutTime: null,
          projectId,
          projectName,
          location,
          gps,
          notes: b.notes || "Resumed shift",
        },
      ];
      const calc = calculateAttendanceDay(updatedSessions, now);
      const updatedMeta = {
        ...currentMeta,
        attendanceDate: todayKey,
        status: "checked_in",
        checkInTime: calc.firstCheckInTime,
        checkOutTime: null,
        projectId: projectId ?? currentMeta.projectId ?? null,
        projectName,
        location,
        gps: gps || currentMeta.gps || null,
        sessions: updatedSessions,
        totalMinutes: calc.totalMinutes,
        hoursWorked: calc.hoursWorked,
        dayValue: calc.dayValue,
        dayLabel: calc.dayLabel,
        dayStatus: calc.status,
      };
      const updatedContent =
        updateMetaBlock(todayRecord.c.content || "", "ATTENDANCE_META", updatedMeta) +
        `\n\n**Resumed shift:** ${now.toLocaleTimeString("en-IN")} @ ${projectName}.`;

      await db
        .update(communicationsTable)
        .set({
          projectId: projectId ?? todayRecord.c.projectId,
          content: updatedContent,
          subject: `Attendance Active: ${me.name} @ ${projectName}`,
        })
        .where(eq(communicationsTable.id, todayRecord.c.id));

      res.json({
        success: true,
        recordId: todayRecord.c.id,
        ...calc,
        checkInTime: calc.firstCheckInTime,
        checkOutTime: calc.lastCheckOutTime,
        projectId: projectId ?? todayRecord.c.projectId,
        projectName,
        location,
        gps,
        message: `Clocked in at ${projectName}.`,
      });
      return;
    }

    const firstSession: AttendanceSession = {
      checkInTime: nowIso,
      checkOutTime: null,
      projectId,
      projectName,
      location,
      gps,
      notes: b.notes || "1-Tap Quick Site Check-In",
    };
    const calc = calculateAttendanceDay([firstSession], now);
    const meta = {
      attendanceDate: todayKey,
      status: "checked_in",
      checkInTime: nowIso,
      checkOutTime: null,
      projectId,
      projectName,
      location,
      gps,
      notes: b.notes || "1-Tap Quick Site Check-In",
      sessions: [firstSession],
      totalMinutes: calc.totalMinutes,
      hoursWorked: calc.hoursWorked,
      dayValue: calc.dayValue,
      dayLabel: calc.dayLabel,
      dayStatus: calc.status,
    };

    const content = `[ATTENDANCE_META]${JSON.stringify(meta)}[/ATTENDANCE_META]\n\n**Site Attendance Log:**\n${me.name} clocked in at ${now.toLocaleTimeString("en-IN")} on ${projectName}.`;

    const [record] = await insertReturning(db, communicationsTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId,
      communicationType: "site_attendance",
      subject: `Attendance Check-In: ${me.name} @ ${projectName}`,
      content,
      communicationDate: now,
      participants: me.name,
      createdById: me.id,
    });

    res.status(201).json({
      success: true,
      recordId: record!.id,
      ...calc,
      checkInTime: calc.firstCheckInTime,
      checkOutTime: calc.lastCheckOutTime,
      projectId,
      projectName,
      location,
      gps,
      message: `Clocked in at ${projectName}.`,
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// GET /api/attendance/team?projectId=...&date=YYYY-MM-DD
router.get("/attendance/team", async (req, res): Promise<void> => {
  try {
    const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
    const role = me?.activeRole || "viewer";
    const isAdmin = role === "admin" || role === "super_admin";

    const filterProjectId = req.query.projectId ? parseInt(String(req.query.projectId), 10) : null;
    if (filterProjectId && !(await ensureProjectAccess(req, res, filterProjectId))) return;

    const targetDateKey =
      typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : formatAttendanceDateKey(new Date(), me?.timezone);
    const tenantId = Number(me?.tenantId) || 1;

    const allProjects = await db.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId));
    const visibleProjects = allProjects.filter((p) => {
      if (filterProjectId && p.id !== filterProjectId) return false;
      return isAdmin || isProjectVisibleToUser(p, me);
    });

    if (visibleProjects.length === 0) {
      res.json([]);
      return;
    }

    const visibleProjectIds = new Set(visibleProjects.map((p) => p.id));
    const memberPrimaryProjectMap = new Map<number, { projectId: number; projectName: string }>();

    for (const p of visibleProjects) {
      for (const uid of collectProjectMemberIds(p)) {
        if (!memberPrimaryProjectMap.has(uid)) {
          memberPrimaryProjectMap.set(uid, { projectId: p.id, projectName: p.name });
        }
      }
    }

    const allUsers = await db.select().from(usersTable).where(eq(usersTable.tenantId, tenantId));
    const excludedRoles = new Set(["viewer"]);
    const teamMembers = allUsers.filter((u) => {
      if (u.status === "inactive" || u.status === "suspended") return false;
      if (filterProjectId) {
        return memberPrimaryProjectMap.has(u.id);
      }
      if (!isAdmin && !memberPrimaryProjectMap.has(u.id)) {
        return false;
      }
      const uRoles = Array.isArray(u.roles) ? u.roles : [];
      const primaryRole = u.activeRole || uRoles[0] || "viewer";
      if (excludedRoles.has(primaryRole) && !memberPrimaryProjectMap.has(u.id)) return false;
      return true;
    });

    const attRecordsRaw = await db
      .select({
        c: communicationsTable,
        pName: projectsTable.name,
      })
      .from(communicationsTable)
      .leftJoin(projectsTable, eq(projectsTable.id, communicationsTable.projectId))
      .where(and(eq(communicationsTable.tenantId, tenantId), eq(communicationsTable.communicationType, "site_attendance")))
      .orderBy(desc(communicationsTable.communicationDate));

    const scopedAttRecords = attRecordsRaw.filter((a) => {
      const meta = extractMeta(a.c.content, "ATTENDANCE_META") || {};
      const recDateKey =
        typeof meta.attendanceDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(meta.attendanceDate)
          ? meta.attendanceDate
          : formatAttendanceDateKey(a.c.communicationDate);
      if (recDateKey !== targetDateKey) return false;
      if (filterProjectId) {
        return a.c.projectId === filterProjectId || Number(meta.projectId) === filterProjectId;
      }
      if (!isAdmin) {
        return a.c.projectId == null || visibleProjectIds.has(Number(a.c.projectId));
      }
      return true;
    });

    const dprsRaw = await db
      .select()
      .from(communicationsTable)
      .where(eq(communicationsTable.communicationType, "dpr"))
      .orderBy(desc(communicationsTable.communicationDate));

    const scopedDprs = dprsRaw.filter((d) => {
      const dKey = formatAttendanceDateKey(d.communicationDate);
      if (dKey !== targetDateKey) return false;
      if (filterProjectId) return d.projectId === filterProjectId;
      return isAdmin || (d.projectId != null && visibleProjectIds.has(Number(d.projectId)));
    });

    const now = new Date();
    const statusSortRank: Record<string, number> = {
      on_duty: 0,
      full_day: 1,
      half_day: 2,
      short_shift: 3,
      absent: 4,
    };

    const result = teamMembers
      .map((member) => {
        const userAtt = scopedAttRecords.find((a) => a.c.createdById === member.id);
        const meta = userAtt ? extractMeta(userAtt.c.content, "ATTENDANCE_META") || {} : {};
        const sessions = userAtt ? extractAttendanceSessions(meta, userAtt.c.communicationDate) : [];
        const calc = calculateAttendanceDay(sessions, now);

        const userDpr = scopedDprs.find((d) => d.createdById === member.id);
        const assignedProj = memberPrimaryProjectMap.get(member.id);

        return {
          userId: member.id,
          name: member.name,
          email: member.email,
          avatarUrl: member.avatarUrl,
          activeRole: member.activeRole,
          designation: member.designation,
          date: targetDateKey,
          ...calc,
          checkInTime: calc.firstCheckInTime,
          checkOutTime: calc.lastCheckOutTime,
          projectId: userAtt?.c.projectId ?? assignedProj?.projectId ?? null,
          projectName: userAtt?.pName || meta.projectName || assignedProj?.projectName || "Assigned Team",
          location: meta.location || "Site",
          gps: meta.gps || null,
          dprLoggedToday: Boolean(userDpr),
          dprStatus: userDpr ? (extractMeta(userDpr.content, "DPR_META")?.status || "submitted") : "not_started",
        };
      })
      .sort((a, b) => {
        const rankDiff = (statusSortRank[a.status] ?? 9) - (statusSortRank[b.status] ?? 9);
        if (rankDiff !== 0) return rankDiff;
        return a.name.localeCompare(b.name);
      });

    res.json(result);
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// GET /api/attendance/history?days=30
router.get("/attendance/history", async (req, res): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const days = Math.min(90, Math.max(1, parseInt(String(req.query.days || "30"), 10) || 30));
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);

    const rows = await db
      .select({
        c: communicationsTable,
        pName: projectsTable.name,
      })
      .from(communicationsTable)
      .leftJoin(projectsTable, eq(projectsTable.id, communicationsTable.projectId))
      .where(
        and(
          eq(communicationsTable.createdById, me.id),
          eq(communicationsTable.communicationType, "site_attendance"),
          gte(communicationsTable.communicationDate, cutoff)
        )
      )
      .orderBy(desc(communicationsTable.communicationDate));

    const now = new Date();
    const byDate = new Map<string, any>();

    for (const r of rows) {
      const meta = extractMeta(r.c.content, "ATTENDANCE_META") || {};
      const dateKey =
        typeof meta.attendanceDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(meta.attendanceDate)
          ? meta.attendanceDate
          : formatAttendanceDateKey(r.c.communicationDate);

      if (byDate.has(dateKey)) continue;
      const sessions = extractAttendanceSessions(meta, r.c.communicationDate);
      const calc = calculateAttendanceDay(sessions, now);

      byDate.set(dateKey, {
        recordId: r.c.id,
        date: dateKey,
        projectId: r.c.projectId ?? meta.projectId ?? null,
        projectName: r.pName || meta.projectName || "Field Site",
        location: meta.location || "Site",
        ...calc,
        checkInTime: calc.firstCheckInTime,
        checkOutTime: calc.lastCheckOutTime,
      });
    }

    const records = Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
    const fullDays = records.filter((r) => r.status === "full_day").length;
    const halfDays = records.filter((r) => r.status === "half_day").length;
    const shortShifts = records.filter((r) => r.status === "short_shift").length;
    const equivalentDays = Number(
      records.reduce((sum, r) => sum + Number(r.dayValue || 0), 0).toFixed(2)
    );
    const totalHours = Number(
      records.reduce((sum, r) => sum + Number(r.hoursWorked || 0), 0).toFixed(2)
    );

    res.json({
      days,
      summary: {
        totalDays: records.length,
        fullDays,
        halfDays,
        shortShifts,
        equivalentDays,
        totalHours,
      },
      records,
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. DAILY PROGRESS REPORT (DPR) LIFECYCLE
// ─────────────────────────────────────────────────────────────────────────────

// Helper to get YYYY-MM-DD key from a DPR row safely
function getDprDateKey(row: { content?: string | null; communicationDate: Date | string }): string {
  const meta = extractMeta(row.content, "DPR_META");
  if (meta?.date && typeof meta.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(meta.date)) {
    return meta.date;
  }
  return new Date(row.communicationDate).toISOString().slice(0, 10);
}

// GET /api/dpr/today?projectId=...&date=YYYY-MM-DD
router.get("/dpr/today", async (req, res): Promise<void> => {
  try {
    const projectId = req.query.projectId ? parseInt(req.query.projectId as string, 10) : null;
    if (!projectId) {
      res.status(400).json({ error: "projectId is required" });
      return;
    }

    const rawDate = typeof req.query.date === "string" ? req.query.date.trim() : "";
    const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? rawDate
      : new Date().toISOString().slice(0, 10);

    const dprs = await db
      .select({
        c: communicationsTable,
        pName: projectsTable.name,
      })
      .from(communicationsTable)
      .leftJoin(projectsTable, eq(projectsTable.id, communicationsTable.projectId))
      .where(
        and(
          eq(communicationsTable.projectId, projectId),
          eq(communicationsTable.communicationType, "dpr")
        )
      )
      .orderBy(desc(communicationsTable.communicationDate), desc(communicationsTable.id));

    const sameDay = dprs
      .filter((d) => getDprDateKey(d.c) === targetDate)
      .map((row) => {
        const meta = extractMeta(row.c.content, "DPR_META") || {};
        const status = String(meta.status || "submitted").toLowerCase();
        return { row, meta, status };
      });

    if (sameDay.length === 0) {
      res.json({
        exists: false,
        status: "not_started",
        date: targetDate,
        approvedCount: 0,
        totalTodayCount: 0,
        todayReports: [],
      });
      return;
    }

    // Prefer an active editable DPR (revision_requested > draft > submitted), else latest approved
    const activeEditable =
      sameDay.find((x) => x.status === "revision_requested") ||
      sameDay.find((x) => x.status === "draft") ||
      sameDay.find((x) => x.status === "submitted");
    const primary = activeEditable || sameDay[0];
    const approvedRows = sameDay.filter((x) => x.status === "approved");
    const latestApproved = approvedRows[0] || null;

    res.json({
      exists: true,
      recordId: primary.row.c.id,
      date: primary.row.c.communicationDate,
      dprDate: targetDate,
      subject: primary.row.c.subject,
      status: primary.status,
      meta: primary.meta,
      notes: primary.meta.revisionNotes || null,
      revisionNotes: primary.meta.revisionNotes || null,
      approvedBy: primary.meta.approvedBy || latestApproved?.meta?.approvedBy || null,
      approvedRecordId: latestApproved?.row.c.id || null,
      approvedCount: approvedRows.length,
      totalTodayCount: sameDay.length,
      todayReports: sameDay.map((x) => ({
        id: x.row.c.id,
        status: x.status,
        totalLabour: x.meta.totalLabour ?? 0,
        submittedAt: x.meta.submittedAt || null,
        submittedBy: x.meta.submittedBy || x.row.c.participants || null,
        approvedBy: x.meta.approvedBy || null,
        entryNumber: x.meta.entryNumber || null,
      })),
      projectName: primary.row.pName,
      rawContent: primary.row.c.content,
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// GET /api/dpr/yesterday?projectId=... (Fetch previous day's approved/submitted headcount for 1-tap copy)
router.get("/dpr/yesterday", async (req, res): Promise<void> => {
  try {
    const projectId = req.query.projectId ? parseInt(req.query.projectId as string, 10) : null;
    if (!projectId) {
      res.status(400).json({ error: "projectId is required" });
      return;
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const dprs = await db
      .select({
        c: communicationsTable,
        pName: projectsTable.name,
      })
      .from(communicationsTable)
      .leftJoin(projectsTable, eq(projectsTable.id, communicationsTable.projectId))
      .where(
        and(
          eq(communicationsTable.projectId, projectId),
          eq(communicationsTable.communicationType, "dpr")
        )
      )
      .orderBy(desc(communicationsTable.communicationDate));

    // Find the latest DPR before today (or most recent historical DPR)
    const pastDpr = dprs.find(
      (d) => new Date(d.c.communicationDate).toISOString().slice(0, 10) < todayStr
    ) || (dprs.length > 0 ? dprs[0] : null);

    if (!pastDpr) {
      res.json({ exists: false });
      return;
    }

    const meta = extractMeta(pastDpr.c.content, "DPR_META") || {};
    const defaultLabor = {
      mason: meta.skilledLabour ? Math.max(1, Math.round(meta.skilledLabour * 0.4)) : 6,
      carpenter: 4,
      barBender: 4,
      electrician: 2,
      plumber: 2,
      helper: meta.unSkilledLabour ? meta.unSkilledLabour : 10,
    };

    res.json({
      exists: true,
      recordId: pastDpr.c.id,
      date: pastDpr.c.communicationDate,
      meta,
      labor: meta.labor || defaultLabor,
      skilledLabour: meta.skilledLabour || 16,
      unSkilledLabour: meta.unSkilledLabour || 10,
      totalLabour: meta.totalLabour || 26,
      machinery: meta.machinery || "Standard site tooling",
      weather: meta.weather || "Clear / Sunny",
      supervisor: meta.supervisor || "",
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// POST /api/dpr/submit
router.post(
  "/dpr/submit",
  requireRole(["admin", "project_manager", "engineer", "qa_engineer", "supervisor"]),
  async (req, res): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const b = req.body ?? {};
    const projectId = parseInt(b.projectId, 10);
    if (!projectId) {
      res.status(400).json({ error: "projectId required" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, projectId))) return;

    const [project] = await db.select().from(projectsTable).where(eq(projectsTable.id, projectId));
    const dprDate = b.date || new Date().toISOString().slice(0, 10);
    const parsedDprCommDate = new Date(dprDate);
    if (Number.isNaN(parsedDprCommDate.getTime())) {
      res.status(400).json({ error: "Invalid DPR date" });
      return;
    }

    const requestedRecordId = b.recordId ? parseInt(String(b.recordId), 10) : null;
    const asNewEntry = Boolean(b.asNewEntry);
    const skilledLabour = parseInt(b.skilledLabour || 0, 10);
    const unSkilledLabour = parseInt(b.unSkilledLabour || 0, 10);
    const totalLabour = skilledLabour + unSkilledLabour;
    const weather = b.weather || "Clear / Sunny";
    const status = b.status === "draft" ? "draft" : "submitted";

    const safeStr = (val: any, fallback = ""): string => {
      if (typeof val === "string") return val;
      if (Array.isArray(val)) {
        return val
          .map((item) => {
            if (typeof item === "string") return item;
            if (item && typeof item === "object") return item.name || item.title || JSON.stringify(item);
            return String(item ?? "");
          })
          .filter(Boolean)
          .join(", ") || fallback;
      }
      if (val && typeof val === "object") return JSON.stringify(val);
      return val ? String(val) : fallback;
    };

    const workExecutedStr = safeStr(b.workExecuted);
    const machineryStr = safeStr(b.machinery, "Standard site tooling");
    const hindrancesStr = safeStr(b.hindrances || b.blockers, "None reported.");

    const existingRows = await db
      .select()
      .from(communicationsTable)
      .where(
        and(
          eq(communicationsTable.projectId, projectId),
          eq(communicationsTable.communicationType, "dpr")
        )
      )
      .orderBy(desc(communicationsTable.communicationDate), desc(communicationsTable.id));

    const editableStatuses = ["draft", "submitted", "revision_requested"];
    const withMeta = existingRows.map((row) => {
      const meta = extractMeta(row.content, "DPR_META") || {};
      return {
        row,
        meta,
        status: String(meta.status || "draft").toLowerCase(),
        dateKey: getDprDateKey(row),
      };
    });
    const sameDayRows = withMeta.filter((r) => r.dateKey === dprDate);

    let targetEntry: (typeof withMeta)[number] | null = null;
    if (requestedRecordId) {
      targetEntry = withMeta.find((r) => r.row.id === requestedRecordId) || null;
      if (!targetEntry) {
        res.status(404).json({ error: "DPR record not found" });
        return;
      }
      if (!assertTransition(res, targetEntry.status, editableStatuses, "update DPR", me?.activeRole, false)) {
        return;
      }
    } else if (!asNewEntry) {
      // Only update an existing editable DPR for this project & date; if earlier DPR(s) are already approved,
      // insert a fresh follow-up / additional shift DPR instead of mutating the approved record.
      targetEntry = sameDayRows.find((r) => editableStatuses.includes(r.status)) || null;
    }

    const entryNumber = targetEntry
      ? targetEntry.meta.entryNumber
      : sameDayRows.length > 0
      ? sameDayRows.length + 1
      : undefined;

    const existingMeta = targetEntry?.meta || {};
    const dprPayload: Record<string, any> = {
      date: dprDate,
      projectId,
      projectName: project?.name || `Project #${projectId}`,
      weather,
      skilledLabour,
      unSkilledLabour,
      totalLabour,
      supervisor: b.supervisor || me.name,
      workExecuted: workExecutedStr,
      machinery: machineryStr,
      hindrances: hindrancesStr,
      quantities: Array.isArray(b.quantities) ? b.quantities : (Array.isArray(b.tasksCompleted) ? b.tasksCompleted : []),
      photos: b.photos || [],
      gpsCoordinates:
        typeof b.gpsCoordinates === "string" && b.gpsCoordinates.trim()
          ? b.gpsCoordinates.trim()
          : existingMeta.gpsCoordinates,
      status, // 'draft' | 'submitted' | 'approved' | 'revision_requested'
      submittedAt: new Date().toISOString(),
      submittedBy: me.name,
      ...(entryNumber ? { entryNumber } : {}),
      ...(targetEntry?.status === "revision_requested"
        ? {
            previousRevisionNotes: existingMeta.revisionNotes,
            returnedBy: existingMeta.returnedBy,
            returnedAt: existingMeta.returnedAt,
            resubmittedAt: new Date().toISOString(),
          }
        : {}),
    };

    const formattedContent = `[DPR_META]${JSON.stringify(dprPayload)}[/DPR_META]

### Daily Site Execution Summary
**Work Executed Today:**
${workExecutedStr.trim() || "Work in progress."}

**Active Machinery & Tools:**
${machineryStr.trim() || "Standard site tooling"}

**Site Hindrances & Delays:**
${hindrancesStr.trim() || "None."}
`;

    const entrySuffix = entryNumber && entryNumber > 1 ? ` (Entry #${entryNumber})` : "";
    const subject = `DPR: ${new Date(dprDate).toLocaleDateString("en-IN", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })}${entrySuffix} — ${totalLabour} Workers (${weather}) [STATUS: ${status}]`;

    let savedRecord;
    if (targetEntry) {
      const [updated] = await updateReturning(db, communicationsTable, eq(communicationsTable.id, targetEntry.row.id), {
        subject,
        content: formattedContent,
        participants: me.name,
        communicationDate: parsedDprCommDate,
      });
      savedRecord = updated;
    } else {
      const [inserted] = await insertReturning(db, communicationsTable, {
        tenantId: Number(me.tenantId) || 1,
        projectId,
        communicationType: "dpr",
        subject,
        content: formattedContent,
        communicationDate: parsedDprCommDate,
        participants: me.name,
        createdById: me.id,
      });
      savedRecord = inserted;
    }

    await emitWorkflowEvent({
      type: "dpr_updated",
      projectId,
      actorId: me.id,
      targetRoles: status === "submitted" ? ["project_manager"] : [],
      entityType: "dpr",
      entityId: savedRecord!.id,
      title: `DPR ${status === "draft" ? "Saved" : "Submitted"}: ${project?.name || `Project #${projectId}`}`,
      message: `${me.name} logged DPR for ${dprDate} (${totalLabour} workers).`,
      link: `/projects/${projectId}?tab=dpr`,
      auditActivity: `DPR ${status} on project #${projectId} (${dprDate})`,
      payload: { status, recordId: savedRecord!.id, dprDate, totalLabour },
    });

    res.status(201).json({
      success: true,
      recordId: savedRecord!.id,
      meta: dprPayload,
      status,
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

function formatDprSummaryRow(r: {
  c: typeof communicationsTable.$inferSelect;
  pName: string | null;
  pLocation: string | null;
  uName: string | null;
  uAvatar: string | null;
}) {
  const meta = extractMeta(r.c.content, "DPR_META") || {};
  const skilled = Number(meta.skilledLabour || 0);
  const unskilled = Number(meta.unSkilledLabour || 0);
  const totalLabour = meta.totalLabour ?? meta.laborHeadcount ?? (skilled + unskilled);
  return {
    id: r.c.id,
    projectId: r.c.projectId,
    projectName: r.pName || "Turnkey Project",
    projectLocation: r.pLocation || "Site",
    engineerName: r.uName || r.c.participants || "Site Engineer",
    engineerAvatar: r.uAvatar,
    subject: r.c.subject,
    date: r.c.communicationDate,
    meta,
    status: meta.status || "submitted",
    workExecuted: meta.workExecuted || meta.workCompleted || "",
    hindrances: meta.hindrances || "",
    totalLabour,
    machinery: meta.machinery || "",
    photos: meta.photos || [],
    quantities: meta.quantities || [],
    revisionNotes: meta.revisionNotes || null,
    approvedBy: meta.approvedBy || null,
    approvedAt: meta.approvedAt || null,
    returnedBy: meta.returnedBy || null,
    returnedAt: meta.returnedAt || null,
    createdById: r.c.createdById,
  };
}

// GET /api/dpr/list - Cross-project DPR Register with optional projectId, status & search filters
router.get("/dpr/list", async (req, res): Promise<void> => {
  try {
    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin", "super_admin"]);
    const projectIdFilter = req.query.projectId ? Number(req.query.projectId) : null;
    const statusFilter = typeof req.query.status === "string" ? req.query.status.trim().toLowerCase() : "all";
    const searchFilter = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

    const rowsRaw = await db
      .select({
        c: communicationsTable,
        pName: projectsTable.name,
        pLocation: projectsTable.location,
        uName: usersTable.name,
        uAvatar: usersTable.avatarUrl,
      })
      .from(communicationsTable)
      .leftJoin(projectsTable, eq(projectsTable.id, communicationsTable.projectId))
      .leftJoin(usersTable, eq(usersTable.id, communicationsTable.createdById))
      .where(and(eq(communicationsTable.tenantId, tenantId), eq(communicationsTable.communicationType, "dpr")))
      .orderBy(desc(communicationsTable.communicationDate));

    const scopedRows = isOrgWide
      ? rowsRaw
      : rowsRaw.filter((r) => r.c.projectId != null && visibleProjectIds?.has(Number(r.c.projectId)));

    const list = scopedRows
      .map(formatDprSummaryRow)
      .filter((d) => !projectIdFilter || Number(d.projectId) === projectIdFilter)
      .filter((d) => !statusFilter || statusFilter === "all" || String(d.status).toLowerCase() === statusFilter)
      .filter((d) => {
        if (!searchFilter) return true;
        return (
          (d.subject || "").toLowerCase().includes(searchFilter) ||
          (d.projectName || "").toLowerCase().includes(searchFilter) ||
          (d.engineerName || "").toLowerCase().includes(searchFilter) ||
          (d.workExecuted || "").toLowerCase().includes(searchFilter)
        );
      });

    res.json(list);
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to load Daily Progress Reports right now.");
  }
});

// GET /api/dpr/pending-approvals
router.get("/dpr/pending-approvals", async (req, res): Promise<void> => {
  try {
    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin", "super_admin"]);
    const rowsRaw = await db
      .select({
        c: communicationsTable,
        pName: projectsTable.name,
        pLocation: projectsTable.location,
        uName: usersTable.name,
        uAvatar: usersTable.avatarUrl,
      })
      .from(communicationsTable)
      .leftJoin(projectsTable, eq(projectsTable.id, communicationsTable.projectId))
      .leftJoin(usersTable, eq(usersTable.id, communicationsTable.createdById))
      .where(and(eq(communicationsTable.tenantId, tenantId), eq(communicationsTable.communicationType, "dpr")))
      .orderBy(desc(communicationsTable.communicationDate));

    const rows = isOrgWide
      ? rowsRaw
      : rowsRaw.filter((r) => r.c.projectId != null && visibleProjectIds?.has(Number(r.c.projectId)));

    const pending = rows
      .map(formatDprSummaryRow)
      .filter((d) => d.status === "submitted" || d.status === "revision_requested");

    res.json(pending);
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// POST /api/dpr/:id/approve
router.post("/dpr/:id/approve", requireRole(["admin", "project_manager"]), async (req, res): Promise<void> => {
  try {
    const id = requireParamId(req, res);
    if (!id) return;
    const me = await resolveRequestUser(req);

    const [dpr] = await db
      .select()
      .from(communicationsTable)
      .where(eq(communicationsTable.id, id));

    if (!dpr) {
      res.status(404).json({ error: "DPR not found" });
      return;
    }
    if (dpr.projectId && !(await ensureProjectAccess(req, res, dpr.projectId))) return;

    const currentMeta = extractMeta(dpr.content, "DPR_META") || {};
    if (!assertTransition(res, currentMeta.status || "submitted", ["submitted", "revision_requested", "draft"], "approve DPR", me?.activeRole)) return;
    const updatedMeta = {
      ...currentMeta,
      status: "approved",
      approvedAt: new Date().toISOString(),
      approvedBy: me.name,
      approvedById: me.id,
    };

    const newContent = updateMetaBlock(dpr.content || "", "DPR_META", updatedMeta);
    const newSubject = dpr.subject.replace(/\[STATUS:[^\]]+\]/, "[STATUS: approved]");

    await db
      .update(communicationsTable)
      .set({
        content: newContent,
        subject: newSubject.includes("[STATUS:") ? newSubject : `${newSubject} [STATUS: approved]`,
      })
      .where(eq(communicationsTable.id, id));

    await emitWorkflowEvent({
      type: "dpr_updated",
      projectId: dpr.projectId,
      actorId: me.id,
      targetRoles: ["engineer", "supervisor"],
      targetUserIds: [dpr.createdById],
      entityType: "dpr",
      entityId: dpr.id,
      title: "DPR Approved",
      message: `${dpr.subject.replace(/\[STATUS:[^\]]+\]/, "").trim()} approved by ${me.name}.`,
      link: dpr.projectId ? `/projects/${dpr.projectId}?tab=dpr` : "/notifications",
      auditActivity: `Approved DPR #${dpr.id}`,
      payload: { status: "approved", recordId: dpr.id },
    });

    if (dpr.projectId) {
      await recomputeProjectProgress(Number(dpr.projectId));
    }

    res.json({ success: true, status: "approved" });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// POST /api/dpr/:id/request-revision
router.post("/dpr/:id/request-revision", requireRole(["admin", "project_manager"]), async (req, res): Promise<void> => {
  try {
    const id = requireParamId(req, res);
    if (!id) return;
    const me = await resolveRequestUser(req);
    const notes = req.body?.notes || "Please update site execution details.";

    const [dpr] = await db
      .select()
      .from(communicationsTable)
      .where(eq(communicationsTable.id, id));

    if (!dpr) {
      res.status(404).json({ error: "DPR not found" });
      return;
    }
    if (dpr.projectId && !(await ensureProjectAccess(req, res, dpr.projectId))) return;

    const currentMeta = extractMeta(dpr.content, "DPR_META") || {};
    if (!assertTransition(res, currentMeta.status || "submitted", ["submitted", "approved", "draft"], "request DPR revision", me?.activeRole)) return;
    const updatedMeta = {
      ...currentMeta,
      status: "revision_requested",
      revisionNotes: notes,
      returnedAt: new Date().toISOString(),
      returnedBy: me.name,
    };

    const newContent = updateMetaBlock(dpr.content || "", "DPR_META", updatedMeta);
    const newSubject = dpr.subject.replace(/\[STATUS:[^\]]+\]/, "[STATUS: revision_requested]");

    await db
      .update(communicationsTable)
      .set({
        content: newContent,
        subject: newSubject.includes("[STATUS:") ? newSubject : `${newSubject} [STATUS: revision_requested]`,
      })
      .where(eq(communicationsTable.id, id));

    await emitWorkflowEvent({
      type: "dpr_updated",
      projectId: dpr.projectId,
      actorId: me.id,
      targetRoles: ["engineer", "supervisor"],
      targetUserIds: [dpr.createdById],
      entityType: "dpr",
      entityId: dpr.id,
      title: "DPR Revision Requested",
      message: `${notes}`,
      link: dpr.projectId ? `/projects/${dpr.projectId}?tab=dpr` : "/notifications",
      auditActivity: `Requested revision on DPR #${dpr.id}`,
      payload: { status: "revision_requested", recordId: dpr.id, revisionNotes: notes },
    });

    res.json({ success: true, status: "revision_requested", revisionNotes: notes });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. CONSOLIDATED APPROVALS CENTRE (PM HUB)
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/approvals/summary
router.get("/approvals/summary", async (req, res): Promise<void> => {
  try {
    const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
    const tenantId = Number(me?.tenantId) || 1;
    const role = me?.activeRole || "viewer";
    const isAdmin = role === "admin" || role === "super_admin";
    const normalizedModules = me?.isSuperAdmin ? [] : normalizeModuleKeys(me?.enabledModules);
    const enabledSet = new Set(normalizedModules);
    const hasModule = (k: string) => enabledSet.size === 0 || enabledSet.has(k);

    let visibleProjectIds: Set<number> | null = null;
    if (!isAdmin && me) {
      const allProjects = await db.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId));
      const visible = allProjects.filter((p) => isProjectVisibleToUser(p, me));
      visibleProjectIds = new Set(visible.map((p) => p.id));
      if (visibleProjectIds.size === 0) {
        res.json({
          totalCount: 0,
          dprs: [],
          materialRequests: [],
          expenses: [],
          raBills: [],
          variationOrders: [],
          measurementBooks: [],
          tasksAwaitingReview: [],
        });
        return;
      }
    }

    // 1. Pending DPRs (gated by dpr module)
    const pendingDprs = hasModule("dpr")
      ? (await db
          .select({
            c: communicationsTable,
            pName: projectsTable.name,
            uName: usersTable.name,
          })
          .from(communicationsTable)
          .leftJoin(projectsTable, eq(projectsTable.id, communicationsTable.projectId))
          .leftJoin(usersTable, eq(usersTable.id, communicationsTable.createdById))
          .where(and(eq(communicationsTable.tenantId, tenantId), eq(communicationsTable.communicationType, "dpr")))
          .orderBy(desc(communicationsTable.communicationDate)))
          .filter((r) => !visibleProjectIds || (r.c.projectId != null && visibleProjectIds.has(Number(r.c.projectId))))
          .map((r) => {
            const meta = extractMeta(r.c.content, "DPR_META") || {};
            const subjectStatusMatch = String(r.c.subject || "").match(/\[STATUS:\s*([^\]]+)\]/i);
            const resolvedStatus = String(meta.status || meta.approvalStatus || subjectStatusMatch?.[1] || "submitted")
              .toLowerCase()
              .trim();
            const totalLabour =
              Number(meta.totalLabour) ||
              Number(meta.skilledLabour || 0) + Number(meta.unSkilledLabour || 0);
            return {
              id: r.c.id,
              type: "dpr" as const,
              title: String(r.c.subject || "").replace(/\s*\[STATUS:[^\]]+\]/i, "").trim() || r.c.subject,
              projectId: r.c.projectId,
              projectName: r.pName || "Project",
              submittedBy: r.uName || r.c.participants || "Site Engineer",
              date: r.c.communicationDate,
              status: resolvedStatus,
              totalLabour,
              laborHeadcount: totalLabour,
              pdfUrl: `/api/reports/dpr/${r.c.id}/pdf`,
              revisionNotes: meta.revisionNotes || null,
              approvedBy: meta.approvedBy || null,
              meta,
            };
          })
          .filter((d) => d.status === "submitted" || d.status === "revision_requested")
      : [];

    // 2. Pending Material Requests (gated by procurement module)
    let pendingMrs: any[] = [];
    if (hasModule("procurement")) {
      const mrRows = await db
        .select({
          mr: materialRequestsTable,
          pName: projectsTable.name,
          uName: usersTable.name,
        })
        .from(materialRequestsTable)
        .leftJoin(projectsTable, eq(projectsTable.id, materialRequestsTable.projectId))
        .leftJoin(usersTable, eq(usersTable.id, materialRequestsTable.createdById))
        .where(eq(materialRequestsTable.tenantId, tenantId))
        .orderBy(desc(materialRequestsTable.createdAt));

      const mrItemsAll = await db.select().from(materialRequestItemsTable).where(eq(materialRequestItemsTable.tenantId, tenantId));
      const mrItemsMap = new Map<number, typeof mrItemsAll>();
      for (const item of mrItemsAll) {
        const list = mrItemsMap.get(item.mrId) || [];
        list.push(item);
        mrItemsMap.set(item.mrId, list);
      }

      pendingMrs = mrRows
        .filter((r) => !visibleProjectIds || (r.mr.projectId != null && visibleProjectIds.has(Number(r.mr.projectId))))
        .filter((r) => r.mr.status === "pending" || r.mr.status === "submitted")
        .map((r) => {
          const items = mrItemsMap.get(r.mr.id) || [];
          return {
            id: r.mr.id,
            type: "material_request" as const,
            title: r.mr.title || `MR# ${r.mr.id}` || "Material Requisition",
            projectId: r.mr.projectId,
            projectName: r.pName || "Warehouse",
            submittedBy: r.uName || "Field Team",
            date: r.mr.createdAt,
            status: r.mr.status,
            urgency: (r.mr as any).urgency || (r.mr as any).priority || "normal",
            requiredDate: r.mr.requiredByDate,
            itemsCount: items.length > 0 ? items.length : 1,
            items,
            notes: r.mr.description,
          };
        });
    }

    // 3. Pending Field Expenses (gated by finance module)
    const pendingExpenses = hasModule("finance")
      ? (await db
          .select({
            e: expensesTable,
            pName: projectsTable.name,
            uName: usersTable.name,
          })
          .from(expensesTable)
          .leftJoin(projectsTable, eq(projectsTable.id, expensesTable.projectId))
          .leftJoin(usersTable, eq(usersTable.id, expensesTable.submittedById))
          .where(eq(expensesTable.tenantId, tenantId))
          .orderBy(desc(expensesTable.expenseDate)))
          .filter((r) => !visibleProjectIds || (r.e.projectId != null && visibleProjectIds.has(Number(r.e.projectId))))
          .filter((r) => r.e.status === "pending_approval" || r.e.status === "pending" || r.e.status === "submitted")
          .map((r) => ({
            id: r.e.id,
            type: "expense" as const,
            title: `Expense Claim: ${r.e.category.toUpperCase()} — ${r.e.billReferenceNumber || "Voucher"}`,
            amount: Number(r.e.amount || 0),
            category: r.e.category,
            referenceNumber: r.e.billReferenceNumber || `EXP-${r.e.id}`,
            projectId: r.e.projectId,
            projectName: r.pName || "Project Float",
            submittedBy: r.uName || "Field In-Charge",
            date: r.e.expenseDate,
            status: r.e.status,
            receiptUrl: r.e.receiptUrl,
            notes: r.e.description,
          }))
      : [];

    // 4. Pending RA Bills (gated by finance module)
    const pendingRaBills = hasModule("finance")
      ? (await db
          .select({
            ra: raBillsTable,
            pName: projectsTable.name,
          })
          .from(raBillsTable)
          .leftJoin(projectsTable, eq(projectsTable.id, raBillsTable.projectId))
          .where(eq(raBillsTable.tenantId, tenantId))
          .orderBy(desc(raBillsTable.createdAt)))
          .filter((r) => !visibleProjectIds || (r.ra.projectId != null && visibleProjectIds.has(Number(r.ra.projectId))))
          .filter((r) => ["submitted", "verified", "revision_requested"].includes(r.ra.status))
          .map((r) => ({
            id: r.ra.id,
            type: "ra_bill" as const,
            title: `RA Bill ${r.ra.billNumber}: ${r.ra.milestone || "Measurement Review"}`,
            amount: Number(r.ra.amount || 0),
            referenceNumber: r.ra.billNumber,
            projectId: r.ra.projectId,
            projectName: r.pName || "Project",
            date: r.ra.createdAt,
            status: r.ra.status,
            notes: (r.ra as any).notes || r.ra.milestone || undefined,
          }))
      : [];

    // 5. Pending Variation Orders (submitted / pm_approved, gated by finance module)
    let pendingVariationOrders: any[] = [];
    if (hasModule("finance")) {
      const voRows = (await db
        .select({
          vo: variationOrdersTable,
          pName: projectsTable.name,
          uName: usersTable.name,
        })
        .from(variationOrdersTable)
        .leftJoin(projectsTable, eq(projectsTable.id, variationOrdersTable.projectId))
        .leftJoin(usersTable, eq(usersTable.id, variationOrdersTable.createdById))
        .where(eq(variationOrdersTable.tenantId, tenantId))
        .orderBy(desc(variationOrdersTable.createdAt)))
        .filter((r) => !visibleProjectIds || (r.vo.projectId != null && visibleProjectIds.has(Number(r.vo.projectId))))
        .filter((r) => r.vo.status === "submitted" || r.vo.status === "pm_approved");

      const voIds = voRows.map((r) => r.vo.id);
      const voItemsMap = new Map<number, any[]>();
      if (voIds.length > 0) {
        const voItems = await db
          .select()
          .from(variationOrderItemsTable)
          .where(inArray(variationOrderItemsTable.voId, voIds));
        for (const item of voItems) {
          const list = voItemsMap.get(item.voId) || [];
          list.push(item);
          voItemsMap.set(item.voId, list);
        }
      }

      pendingVariationOrders = voRows.map((r) => ({
        id: r.vo.id,
        type: "variation_order" as const,
        title: `${r.vo.voNumber}: ${r.vo.title}`,
        amount: Number(r.vo.totalAmount || 0),
        projectId: r.vo.projectId,
        projectName: r.pName || "Project",
        submittedBy: r.uName || "Project Team",
        date: r.vo.createdAt,
        status: r.vo.status,
        referenceNumber: r.vo.voNumber,
        notes: r.vo.description,
        reason: (r.vo as any).reason || undefined,
        items: voItemsMap.get(r.vo.id) || [],
      }));
    }

    // 6. Pending Measurement Books (submitted / verified, gated by finance module)
    let pendingMeasurementBooks: any[] = [];
    if (hasModule("finance")) {
      const mbRows = (await db
        .select({
          mb: measurementBooksTable,
          pName: projectsTable.name,
          uName: usersTable.name,
        })
        .from(measurementBooksTable)
        .leftJoin(projectsTable, eq(projectsTable.id, measurementBooksTable.projectId))
        .leftJoin(usersTable, eq(usersTable.id, measurementBooksTable.subcontractorId))
        .where(eq(measurementBooksTable.tenantId, tenantId))
        .orderBy(desc(measurementBooksTable.createdAt)))
        .filter((r) => !visibleProjectIds || (r.mb.projectId != null && visibleProjectIds.has(Number(r.mb.projectId))))
        .filter((r) => r.mb.status === "submitted" || r.mb.status === "verified");

      const mbIds = mbRows.map((r) => r.mb.id);
      const mbItemsMap = new Map<number, any[]>();
      if (mbIds.length > 0) {
        const mbItems = await db
          .select()
          .from(measurementBookItemsTable)
          .where(inArray(measurementBookItemsTable.mbId, mbIds));
        for (const item of mbItems) {
          const list = mbItemsMap.get(item.mbId) || [];
          list.push(item);
          mbItemsMap.set(item.mbId, list);
        }
      }

      pendingMeasurementBooks = mbRows.map((r) => {
        const items = mbItemsMap.get(r.mb.id) || [];
        const totalQty = items.reduce((sum, it) => sum + Number(it.calculatedQty || 0) * (it.isDeduction ? -1 : 1), 0);
        return {
          id: r.mb.id,
          type: "measurement_book" as const,
          title: `Measurement Book ${r.mb.mbNumber}`,
          amount: 0,
          projectId: r.mb.projectId,
          projectName: r.pName || "Project",
          submittedBy: r.uName || "Site Team / Subcontractor",
          date: r.mb.date || r.mb.createdAt,
          status: r.mb.status,
          referenceNumber: r.mb.mbNumber,
          notes: r.mb.date ? `Measured on ${r.mb.date} · ${items.length} line item(s) · Net Qty ${totalQty.toFixed(2)}` : undefined,
          items,
        };
      });
    }

    // 7. Tasks submitted for PM / QC review ("review" status)
    const tasksAwaitingReview = hasModule("tasks")
      ? (await db
          .select({
            t: tasksTable,
            pName: projectsTable.name,
            uName: usersTable.name,
          })
          .from(tasksTable)
          .innerJoin(projectsTable, eq(projectsTable.id, tasksTable.projectId))
          .leftJoin(usersTable, eq(usersTable.id, tasksTable.assignedToId))
          .where(and(eq(projectsTable.tenantId, tenantId), eq(tasksTable.status, "review")))
          .orderBy(desc(tasksTable.id)))
          .filter((r) => !visibleProjectIds || visibleProjectIds.has(Number(r.t.projectId)))
          .map((r) => {
            const descText = String(r.t.description || "");
            const qtyMatch = descText.match(/\[Measured Qty:\s*([^\]]+)\]/i);
            return {
              id: r.t.id,
              type: "task_review" as const,
              title: r.t.title,
              description: descText.replace(/\n?\[Measured Qty:\s*[^\]]+\]/gi, "").trim(),
              measuredQty: qtyMatch?.[1]?.trim() || null,
              projectId: r.t.projectId,
              projectName: r.pName || "Project",
              submittedBy: r.uName || "Site Engineer",
              assignedToId: r.t.assignedToId,
              priority: r.t.priority || "medium",
              progress: Number(r.t.progress || 0),
              startDate: r.t.startDate,
              endDate: r.t.endDate,
              status: r.t.status,
              date: r.t.endDate || new Date().toISOString(),
            };
          })
      : [];

    const totalCount =
      pendingDprs.length +
      pendingMrs.length +
      pendingExpenses.length +
      pendingRaBills.length +
      pendingVariationOrders.length +
      pendingMeasurementBooks.length +
      tasksAwaitingReview.length;

    res.json({
      totalCount,
      dprs: pendingDprs,
      materialRequests: pendingMrs,
      expenses: pendingExpenses,
      raBills: pendingRaBills,
      variationOrders: pendingVariationOrders,
      measurementBooks: pendingMeasurementBooks,
      tasksAwaitingReview,
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. STOREKEEPER & MATERIAL CONTROLLER ENDPOINTS
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/field/store-overview
router.get("/field/store-overview", async (req, res): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;
    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    
    // 1. Fetch materials
    let allMaterials = await db.select().from(materialsTable).where(eq(materialsTable.tenantId, tenantId));
    if (!isOrgWide) {
      allMaterials = allMaterials.filter((m: any) => !m.projectId || visibleProjectIds?.has(Number(m.projectId)));
    }
    if (projectId) {
      allMaterials = allMaterials.filter((m: any) => !m.projectId || m.projectId === projectId);
    }

    const materials = allMaterials.map((m: any) => {
      const onHand = Number(m.quantityOnHand || 0);
      const minStock = Number(m.minimumStock || 0);
      const reorder = Number(m.reorderLevel || 0);
      let stockStatus: "ok" | "low" | "critical" = "ok";
      if (onHand <= minStock) {
        stockStatus = "critical";
      } else if (onHand <= reorder) {
        stockStatus = "low";
      }
      return {
        id: m.id,
        projectId: m.projectId,
        name: m.name,
        unit: m.unit,
        quantityOnHand: onHand,
        quantityConsumed: Number(m.quantityConsumed || 0),
        minimumStock: minStock,
        reorderLevel: reorder,
        unitCost: Number(m.unitCost || 0),
        locationType: m.locationType || "site",
        locationName: m.locationName || "Central Site Store",
        stockStatus,
      };
    });

    // 2. Pending arrivals / POs awaiting GRN
    const poRows = await db
      .select({
        po: purchaseOrdersTable,
        vendorName: vendorsTable.name,
      })
      .from(purchaseOrdersTable)
      .leftJoin(vendorsTable, eq(vendorsTable.id, purchaseOrdersTable.vendorId))
      .where(eq(purchaseOrdersTable.tenantId, tenantId))
      .orderBy(desc(purchaseOrdersTable.createdAt));

    const pendingArrivals = poRows
      .filter((r: any) => {
        if (!isOrgWide && r.po.projectId != null && !visibleProjectIds?.has(Number(r.po.projectId))) {
          return false;
        }
        const matchesProject = !projectId || r.po.projectId === projectId;
        const isPending =
          r.po.status === "issued" ||
          r.po.status === "approved" ||
          r.po.inspectionStatus === "pending";
        return matchesProject && isPending;
      })
      .slice(0, 10)
      .map((r: any) => ({
        id: r.po.id,
        poNumber: r.po.poNumber,
        projectId: r.po.projectId,
        vendorName: r.vendorName || "Supplier",
        totalAmount: Number(r.po.totalAmount || 0),
        description: r.po.description || "Consumables & Building Materials",
        deliveryDate: r.po.deliveryDate,
        status: r.po.status,
        inspectionStatus: r.po.inspectionStatus,
      }));

    // 3. Recent movements (GRN receipts & Issues) from communications
    const commRows = await db
      .select({
        c: communicationsTable,
        userName: usersTable.name,
      })
      .from(communicationsTable)
      .leftJoin(usersTable, eq(usersTable.id, communicationsTable.createdById))
      .where(eq(communicationsTable.communicationType, "note"))
      .orderBy(desc(communicationsTable.createdAt))
      .limit(30);

    const recentMovements: any[] = [];
    for (const row of commRows) {
      if (!isOrgWide && row.c.projectId != null && !visibleProjectIds?.has(Number(row.c.projectId))) continue;
      if (projectId && row.c.projectId && row.c.projectId !== projectId) continue;
      
      const grnMeta = extractMeta<any>(row.c.content, "STORE_GRN");
      if (grnMeta) {
        recentMovements.push({
          id: row.c.id,
          type: "receipt",
          materialName: grnMeta.materialName,
          quantity: grnMeta.quantity,
          unit: grnMeta.unit,
          reference: grnMeta.challanNumber || `GRN-${row.c.id}`,
          date: row.c.communicationDate || row.c.createdAt,
          user: row.userName || "Storekeeper",
          notes: grnMeta.notes,
          photoUrl: grnMeta.challanPhotoUrl,
        });
        continue;
      }

      const issueMeta = extractMeta<any>(row.c.content, "STORE_ISSUE");
      if (issueMeta) {
        recentMovements.push({
          id: row.c.id,
          type: "issue",
          materialName: issueMeta.materialName,
          quantity: issueMeta.quantity,
          unit: issueMeta.unit,
          reference: issueMeta.issuedTo || "Site Foreman",
          date: row.c.communicationDate || row.c.createdAt,
          user: row.userName || "Storekeeper",
          notes: issueMeta.remarks,
          photoUrl: issueMeta.photoUrl,
        });
      }
    }

    const lowStockCount = materials.filter((m: any) => m.stockStatus !== "ok").length;
    const pendingGrnCount = pendingArrivals.length;
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayIssuesCount = recentMovements.filter(
      (m) => m.type === "issue" && String(m.date).slice(0, 10) === todayStr
    ).length;

    res.json({
      materials,
      pendingArrivals,
      recentMovements: recentMovements.slice(0, 15),
      summary: {
        totalItems: materials.length,
        lowStockCount,
        pendingGrnCount,
        todayIssuesCount,
      },
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// POST /api/field/store-receive (GRN Receipt)
router.post(
  "/field/store-receive",
  requireRole(["admin", "storekeeper", "project_manager", "engineer"]),
  async (req, res): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const {
      projectId,
      poId,
      materialId,
      materialName,
      quantity,
      unit = "Units",
      challanNumber,
      challanPhotoUrl,
      notes,
    } = req.body;

    const qty = Number(quantity);
    if (!qty || qty <= 0) {
      res.status(400).json({ error: "Invalid receipt quantity" });
      return;
    }

    const tenantId = Number(me?.tenantId) || 1;
    const resolvedProject = await resolveProjectForUser(projectId, me?.id, tenantId);
    if (!(await ensureProjectAccess(req, res, resolvedProject))) return;
    let targetMaterial: any = null;
    let isNewMaterial = false;

    if (materialId) {
      const found = await db
        .select()
        .from(materialsTable)
        .where(
          and(
            eq(materialsTable.tenantId, tenantId),
            eq(materialsTable.id, Number(materialId)),
            or(eq(materialsTable.projectId, resolvedProject), isNull(materialsTable.projectId)),
          ),
        )
        .limit(1);
      targetMaterial = found[0];
    }

    if (!targetMaterial && materialName) {
      const match = await db
        .select()
        .from(materialsTable)
        .where(
          and(
            eq(materialsTable.tenantId, tenantId),
            or(eq(materialsTable.projectId, resolvedProject), isNull(materialsTable.projectId)),
            eq(materialsTable.name, String(materialName).trim()),
          ),
        )
        .limit(1);
      targetMaterial = match[0];
    }

    if (targetMaterial) {
      const currentQty = Number(targetMaterial.quantityOnHand || 0);
      const newQty = currentQty + qty;
      await db
        .update(materialsTable)
        .set({
          quantityOnHand: String(newQty),
        })
        .where(eq(materialsTable.id, targetMaterial.id));
    } else {
      // Create new material record in site store
      const inserted = await insertReturning(db, materialsTable, {
          tenantId: Number(me.tenantId) || 1,
          projectId: resolvedProject,
          name: materialName || "Site Material",
          description: notes || "Received via GRN mobile entry",
          unit: unit || "Units",
          locationType: "site",
          locationName: "Site Store",
          quantityOnHand: String(qty),
          quantityCommitted: "0",
          quantityConsumed: "0",
          minimumStock: "10",
          reorderLevel: "20",
        });
      targetMaterial = inserted[0];
      isNewMaterial = true;
    }

    // Update Purchase Order & linked MR if present
    let linkedPo: any = null;
    if (poId) {
      const [poRec] = await db
        .select()
        .from(purchaseOrdersTable)
        .where(eq(purchaseOrdersTable.id, Number(poId)))
        .limit(1);
      if (poRec) {
        if (poRec.projectId && !(await ensureProjectAccess(req, res, poRec.projectId))) return;
        const grnNum = challanNumber || `GRN-${Date.now().toString().slice(-6)}`;
        const [updPo] = await updateReturning(db, purchaseOrdersTable, eq(purchaseOrdersTable.id, Number(poId)), {
            grnNumber: grnNum,
            inspectionStatus: "passed",
            status: "delivered",
            inspectedById: me.id,
            inspectedAt: new Date(),
            inspectionNotes: notes || "Checked & received in full on site.",
          });
        linkedPo = updPo;
        if (poRec.materialRequestId) {
          await db
            .update(materialRequestsTable)
            .set({ status: "fulfilled" })
            .where(eq(materialRequestsTable.id, poRec.materialRequestId));
          await emitWorkflowEvent({
            type: "mr_updated",
            projectId: resolvedProject,
            actorId: me.id,
            targetRoles: ["procurement_officer", "project_manager"],
            entityType: "material_request",
            entityId: poRec.materialRequestId,
            auditActivity: `MR #${poRec.materialRequestId} fulfilled via Store GRN`,
            payload: { id: poRec.materialRequestId, status: "fulfilled" },
          });
        }
      }
    }

    // Record GRN audit entry
    const grnData = {
      materialId: targetMaterial?.id,
      materialName: targetMaterial?.name || materialName,
      quantity: qty,
      unit: targetMaterial?.unit || unit,
      poId: poId || null,
      challanNumber: linkedPo?.grnNumber || challanNumber || `DC-${Date.now().toString().slice(-6)}`,
      challanPhotoUrl: challanPhotoUrl || null,
      notes: notes || "",
      receivedBy: me.name,
      receivedAt: new Date().toISOString(),
    };

    await db.insert(communicationsTable).values({
      tenantId: Number(me.tenantId) || 1,
      projectId: resolvedProject,
      communicationType: "note",
      subject: `Store GRN: ${qty} ${grnData.unit} of ${grnData.materialName}`,
      content: `[STORE_GRN]${JSON.stringify(grnData)}[/STORE_GRN]\n\nChallan #${grnData.challanNumber} received and stock updated.`,
      communicationDate: new Date(),
      createdById: me.id,
    });

    await emitWorkflowEvent({
      type: "po_updated",
      projectId: resolvedProject,
      actorId: me.id,
      targetRoles: ["accountant", "project_manager", "procurement_officer"],
      entityType: "grn",
      entityId: linkedPo?.id ?? targetMaterial?.id ?? null,
      title: `Store GRN Recorded: ${grnData.challanNumber}`,
      message: `${qty} ${grnData.unit} of ${grnData.materialName} received at site store.`,
      link: `/procurement/stock`,
      auditActivity: `Store GRN ${grnData.challanNumber}: ${qty} ${grnData.unit} of ${grnData.materialName}`,
      payload: grnData,
    });

    res.json({
      success: true,
      grnNumber: grnData.challanNumber,
      materialName: grnData.materialName,
      quantityReceived: qty,
      newStock: isNewMaterial ? qty : (targetMaterial ? Number(targetMaterial.quantityOnHand || 0) + qty : qty),
      message: "Material received into site store inventory.",
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// POST /api/field/store-issue (Material Issue to Foreman/Work Package)
router.post(
  "/field/store-issue",
  requireRole(["admin", "storekeeper", "project_manager", "engineer"]),
  async (req, res): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const {
      projectId,
      materialId,
      materialName,
      quantity,
      unit = "Units",
      taskId,
      issuedTo,
      remarks,
      photoUrl,
    } = req.body;

    const qty = Number(quantity);
    if (!qty || qty <= 0) {
      res.status(400).json({ error: "Invalid issue quantity" });
      return;
    }

    const tenantId = Number(me?.tenantId) || 1;
    const resolvedProject = await resolveProjectForUser(projectId, me?.id, tenantId);
    if (!(await ensureProjectAccess(req, res, resolvedProject))) return;
    let targetMaterial: any = null;
    let isNewMaterial = false;

    if (materialId) {
      const found = await db
        .select()
        .from(materialsTable)
        .where(
          and(
            eq(materialsTable.tenantId, tenantId),
            eq(materialsTable.id, Number(materialId)),
            or(eq(materialsTable.projectId, resolvedProject), isNull(materialsTable.projectId)),
          ),
        )
        .limit(1);
      targetMaterial = found[0];
    } else if (materialName) {
      const match = await db
        .select()
        .from(materialsTable)
        .where(
          and(
            eq(materialsTable.tenantId, tenantId),
            or(eq(materialsTable.projectId, resolvedProject), isNull(materialsTable.projectId)),
            eq(materialsTable.name, String(materialName).trim()),
          ),
        )
        .limit(1);
      targetMaterial = match[0];
    }

    if (!targetMaterial) {
      res.status(404).json({ error: "Selected material not found in inventory" });
      return;
    }

    const currentQty = Number(targetMaterial.quantityOnHand || 0);
    const consumedQty = Number(targetMaterial.quantityConsumed || 0);
    const remainingQty = Math.max(0, currentQty - qty);
    const newConsumed = consumedQty + qty;

    await db
      .update(materialsTable)
      .set({
        quantityOnHand: String(remainingQty),
        quantityConsumed: String(newConsumed),
      })
      .where(eq(materialsTable.id, targetMaterial.id));

    // Record issue audit communication
    const issueData = {
      materialId: targetMaterial.id,
      materialName: targetMaterial.name,
      quantity: qty,
      unit: targetMaterial.unit || unit,
      taskId: taskId || null,
      issuedTo: issuedTo || "Foreman / Site Gang",
      remarks: remarks || "",
      photoUrl: photoUrl || null,
      issuedBy: me.name,
      issuedAt: new Date().toISOString(),
    };

    await db.insert(communicationsTable).values({
      tenantId: Number(me.tenantId) || 1,
      projectId: resolvedProject,
      communicationType: "note",
      subject: `Store Issue: ${qty} ${issueData.unit} of ${targetMaterial.name} to ${issueData.issuedTo}`,
      content: `[STORE_ISSUE]${JSON.stringify(issueData)}[/STORE_ISSUE]\n\nIssued from store to ${issueData.issuedTo}. Remaining stock: ${remainingQty} ${targetMaterial.unit}.`,
      communicationDate: new Date(),
      createdById: me.id,
    });

    await emitWorkflowEvent({
      type: "stock_transfer_updated",
      projectId: resolvedProject,
      actorId: me.id,
      targetRoles: ["engineer", "supervisor"],
      entityType: "material",
      entityId: targetMaterial.id,
      auditActivity: `Issued ${qty} ${targetMaterial.unit} of ${targetMaterial.name} to ${issueData.issuedTo}`,
      emitPerformanceUpdate: false,
      payload: { materialId: targetMaterial.id, remainingStock: remainingQty },
    });

    const issueNumber = `ISS-${Date.now().toString().slice(-6)}`;
    res.json({
      success: true,
      issueNumber,
      materialName: targetMaterial.name,
      issuedQuantity: qty,
      quantityIssued: qty,
      remainingStock: remainingQty,
      message: `Issued ${qty} ${targetMaterial.unit} to ${issueData.issuedTo}. Stock updated.`,
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. SUBCONTRACTOR WORKSPACE, MEASUREMENTS & BILLS
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/field/subcontractor-portal
router.get("/field/subcontractor-portal", async (req, res): Promise<void> => {
  try {
    const { me, tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;

    // 1. Fetch Assigned Work Packages (Tasks assigned to me or subcontractor scope)
    const taskRows = await db
      .select({
        task: tasksTable,
        projectName: projectsTable.name,
      })
      .from(tasksTable)
      .leftJoin(projectsTable, eq(projectsTable.id, tasksTable.projectId))
      .where(eq(tasksTable.tenantId, tenantId))
      .orderBy(desc(tasksTable.createdAt));

    // Filter tasks safely for subcontractor: only tasks relevant to them
    const workPackages = taskRows
      .filter((r: any) => {
        if (!isOrgWide && !visibleProjectIds?.has(Number(r.task.projectId))) return false;
        const matchesProject = !projectId || r.task.projectId === projectId;
        if (!matchesProject) return false;

        if (me.activeRole === "subcontractor") {
          if (r.task.assignedToId === me.id) return true;
          const desc = `${r.task.title} ${r.task.description || ""}`.toLowerCase();
          const isTradeMatch =
            desc.includes("mep") ||
            desc.includes("hvac") ||
            desc.includes("sprinkler") ||
            desc.includes("duct") ||
            desc.includes("electrical") ||
            desc.includes("piping") ||
            desc.includes("cable") ||
            desc.includes("conduit");
          return isTradeMatch;
        }
        return true;
      })
      .slice(0, 10)
      .map((r: any) => ({
        id: r.task.id,
        projectId: r.task.projectId,
        projectName: r.projectName || "Site",
        title: r.task.title,
        description: r.task.description || "Subcontract Work Package",
        status: r.task.status,
        priority: r.task.priority,
        progress: r.task.progress,
        startDate: r.task.startDate,
        endDate: r.task.endDate,
      }));

    // 2. Fetch Measurement Claims from communications with [SUBCON_CLAIM]
    const commRows = await db
      .select({
        c: communicationsTable,
        userName: usersTable.name,
      })
      .from(communicationsTable)
      .leftJoin(usersTable, eq(usersTable.id, communicationsTable.createdById))
      .where(and(eq(communicationsTable.tenantId, tenantId), eq(communicationsTable.communicationType, "note")))
      .orderBy(desc(communicationsTable.createdAt))
      .limit(50);

    const claims: any[] = [];
    for (const row of commRows) {
      if (!isOrgWide && row.c.projectId != null && !visibleProjectIds?.has(Number(row.c.projectId))) continue;
      if (projectId && row.c.projectId && row.c.projectId !== projectId) continue;
      const meta = extractMeta<any>(row.c.content, "SUBCON_CLAIM");
      if (meta) {
        claims.push({
          id: row.c.id,
          claimNumber: meta.claimNumber || `MC-${row.c.id}`,
          projectId: row.c.projectId,
          workItem: meta.workItem || row.c.subject,
          quantity: meta.quantity,
          unit: meta.unit,
          location: meta.location,
          notes: meta.notes,
          photoUrl: meta.photoUrl,
          status: meta.status || "pending_verification",
          submittedBy: meta.submittedBy || row.userName,
          submittedAt: meta.submittedAt || row.c.communicationDate || row.c.createdAt,
        });
      }
    }

    // 3. Fetch Subcontractor Bills (RA Bills)
    const raRows = await db
      .select({
        ra: raBillsTable,
        projectName: projectsTable.name,
      })
      .from(raBillsTable)
      .leftJoin(projectsTable, eq(projectsTable.id, raBillsTable.projectId))
      .where(eq(raBillsTable.tenantId, tenantId))
      .orderBy(desc(raBillsTable.createdAt));

    const bills = raRows
      .filter((r: any) => (isOrgWide || visibleProjectIds?.has(Number(r.ra.projectId))) && (!projectId || r.ra.projectId === projectId))
      .slice(0, 8)
      .map((r: any) => ({
        id: r.ra.id,
        projectId: r.ra.projectId,
        projectName: r.projectName,
        billNumber: r.ra.billNumber,
        milestone: r.ra.milestone || "Work Measurement",
        amount: Number(r.ra.amount || 0),
        status: r.ra.status,
        date: r.ra.createdAt,
      }));

    const pendingClaimsCount = claims.filter((c) => c.status === "pending_verification").length;
    const verifiedClaimsCount = claims.filter((c) => c.status === "verified" || c.status === "approved").length;

    res.json({
      workPackages,
      claims,
      bills,
      stats: {
        totalPackages: workPackages.length,
        pendingClaimsCount,
        verifiedClaimsCount,
        totalBillsCount: bills.length,
      },
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// POST /api/field/subcontractor-measurement
router.post(
  "/field/subcontractor-measurement",
  requireRole(["admin", "subcontractor", "engineer", "project_manager"]),
  async (req, res): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const {
      projectId,
      taskId,
      workItem,
      quantity,
      unit = "sqft",
      location = "Site Location",
      photoUrl,
      notes,
    } = req.body;

    const qty = Number(quantity);
    if (!qty || qty <= 0) {
      res.status(400).json({ error: "Please enter a valid claimed quantity" });
      return;
    }

    if (!workItem || !String(workItem).trim()) {
      res.status(400).json({ error: "Work item description is required" });
      return;
    }

    const resolvedProject = await resolveProjectForUser(projectId, me?.id, Number(me?.tenantId) || 1);
    if (!(await ensureProjectAccess(req, res, resolvedProject))) return;
    const claimNumber = `MC-${Date.now().toString().slice(-6)}`;

    const claimData = {
      claimNumber,
      taskId: taskId || null,
      workItem: String(workItem).trim(),
      quantity: qty,
      unit,
      location: String(location).trim(),
      photoUrl: photoUrl || null,
      notes: notes || "",
      status: "pending_verification",
      submittedBy: me.name,
      submittedById: me.id,
      submittedAt: new Date().toISOString(),
    };

    const [inserted] = await insertReturning(db, communicationsTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId: resolvedProject,
      communicationType: "note",
      subject: `Measurement Claim: ${claimNumber} - ${claimData.workItem}`,
      content: `[SUBCON_CLAIM]${JSON.stringify(claimData)}[/SUBCON_CLAIM]\n\nQuantity Claim: ${qty} ${unit} at ${location}. Pending verification by Site Engineer / PM.`,
      communicationDate: new Date(),
      createdById: me.id,
    });

    await emitWorkflowEvent({
      type: "mb_updated",
      projectId: resolvedProject,
      actorId: me.id,
      targetRoles: ["engineer", "qa_engineer", "project_manager"],
      entityType: "subcontractor_claim",
      entityId: inserted?.id ?? null,
      title: `Subcontractor Claim: ${claimNumber}`,
      message: `${claimData.workItem} (${qty} ${unit}) submitted for verification.`,
      link: `/projects/${resolvedProject}?tab=commercial-billing`,
      auditActivity: `Submitted Subcontractor Measurement Claim ${claimNumber}`,
      payload: claimData,
    });

    res.json({
      success: true,
      claimNumber,
      message: "Measurement sheet submitted successfully. Site Engineer has been notified for joint verification.",
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// POST /api/field/subcontractor-verify (Verify/Approve measurement by PM or Site Engineer)
router.post(
  "/field/subcontractor-verify",
  requireRole(["admin", "engineer", "qa_engineer", "project_manager"]),
  async (req, res): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const { communicationId, action, comment } = req.body;

    if (!communicationId || !action) {
      res.status(400).json({ error: "communicationId and action ('verify' | 'approve' | 'reject') required" });
      return;
    }

    const found = await db
      .select()
      .from(communicationsTable)
      .where(eq(communicationsTable.id, Number(communicationId)))
      .limit(1);

    if (!found[0]) {
      res.status(404).json({ error: "Claim record not found" });
      return;
    }
    if (found[0].projectId && !(await ensureProjectAccess(req, res, found[0].projectId))) return;

    const meta = extractMeta<any>(found[0].content, "SUBCON_CLAIM");
    if (!meta) {
      res.status(400).json({ error: "Record does not contain valid measurement claim" });
      return;
    }

    if (action === "approve" && me.activeRole !== "admin" && !me.activeRole?.includes("project_manager")) {
      res.status(403).json({ error: "Only Project Manager or Admin can final-approve subcontractor claims." });
      return;
    }

    meta.status = action === "approve" ? "approved" : action === "verify" ? "verified" : "rejected";
    meta.verifiedBy = me.name;
    meta.verifiedAt = new Date().toISOString();
    if (comment) {
      meta.verificationComment = comment;
    }

    const updatedContent = updateMetaBlock(found[0].content || "", "SUBCON_CLAIM", meta);

    await db
      .update(communicationsTable)
      .set({ content: updatedContent })
      .where(eq(communicationsTable.id, found[0].id));

    await emitWorkflowEvent({
      type: "mb_updated",
      projectId: found[0].projectId,
      actorId: me.id,
      targetRoles: action === "verify" ? ["project_manager"] : ["subcontractor", "accountant"],
      targetUserIds: [found[0].createdById, meta.submittedById],
      entityType: "subcontractor_claim",
      entityId: found[0].id,
      title: `Claim ${meta.status.toUpperCase()}: ${meta.claimNumber}`,
      message: `${meta.workItem} marked ${meta.status} by ${me.name}.`,
      link: found[0].projectId ? `/projects/${found[0].projectId}?tab=commercial-billing` : "/notifications",
      auditActivity: `Subcontractor Claim ${meta.claimNumber} -> ${meta.status}`,
      payload: meta,
    });

    res.json({
      success: true,
      status: meta.status,
      message: `Measurement claim ${meta.claimNumber} has been updated to ${meta.status}.`,
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 10. SUPERVISOR GANG ATTENDANCE & DAILY WORK SUMMARY
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/field/supervisor-summary
router.get("/field/supervisor-summary", async (req, res): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;
    const dateQuery = req.query.date ? String(req.query.date) : new Date().toISOString().slice(0, 10);
    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);

    const commRows = await db
      .select({
        c: communicationsTable,
        userName: usersTable.name,
      })
      .from(communicationsTable)
      .leftJoin(usersTable, eq(usersTable.id, communicationsTable.createdById))
      .where(and(eq(communicationsTable.tenantId, tenantId), or(eq(communicationsTable.communicationType, "note"), eq(communicationsTable.communicationType, "supervisor_log"))))
      .orderBy(desc(communicationsTable.createdAt))
      .limit(40);

    const logs: any[] = [];
    let todayGangTotal = 0;
    let masons = 0;
    let carpenters = 0;
    let barBenders = 0;
    let painters = 0;
    let electricians = 0;
    let helpers = 0;

    for (const row of commRows) {
      if (!isOrgWide && row.c.projectId != null && !visibleProjectIds?.has(Number(row.c.projectId))) continue;
      if (projectId && row.c.projectId && row.c.projectId !== projectId) continue;
      const meta = extractMeta<any>(row.c.content, "SUPERVISOR_LOG") || extractMeta<any>(row.c.content, "supervisor_meta");
      if (meta) {
        const logDate = String(meta.date || row.c.communicationDate || row.c.createdAt).slice(0, 10);
        if (logDate === dateQuery) {
          masons += Number(meta.gangHeadcount?.masons || 0);
          carpenters += Number(meta.gangHeadcount?.carpenters || 0);
          barBenders += Number(meta.gangHeadcount?.barBenders || 0);
          painters += Number(meta.gangHeadcount?.painters || 0);
          electricians += Number(meta.gangHeadcount?.electricians || 0);
          helpers += Number(meta.gangHeadcount?.helpers || 0);
        }
        logs.push({
          id: row.c.id,
          date: logDate,
          gangHeadcount: meta.gangHeadcount || {},
          workDone: meta.workDone || [],
          notes: meta.notes,
          photoUrl: meta.photoUrl,
          supervisor: meta.supervisor || row.userName,
          createdAt: row.c.createdAt,
        });
      }
    }

    todayGangTotal = masons + carpenters + barBenders + painters + electricians + helpers;

    // Fetch open punch/defect items for this project
    let punches = await db.select().from(punchListItemsTable).where(eq(punchListItemsTable.tenantId, tenantId)).orderBy(desc(punchListItemsTable.createdAt));
    punches = punches.filter((p: any) => (isOrgWide || visibleProjectIds?.has(Number(p.projectId))) && (!projectId || p.projectId === projectId));
    const openPunches = punches.filter((p: any) => p.status === "open").slice(0, 5);

    res.json({
      date: dateQuery,
      todayGang: {
        total: todayGangTotal,
        masons,
        carpenters,
        barBenders,
        painters,
        electricians,
        helpers,
      },
      logs: logs.slice(0, 10),
      workDoneToday: logs.slice(0, 10),
      openPunches: openPunches.map((p: any) => ({
        id: p.id,
        title: p.title,
        priority: p.priority,
        category: p.category,
        createdAt: p.createdAt,
      })),
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

// POST /api/field/supervisor-log
router.post(
  "/field/supervisor-log",
  requireRole(["admin", "supervisor", "engineer", "project_manager"]),
  async (req, res): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const {
      projectId,
      gangHeadcount = {},
      workDone = [],
      notes,
      photoUrl,
    } = req.body;

    const resolvedProject = await resolveProjectForUser(projectId, me?.id, Number(me?.tenantId) || 1);
    if (!(await ensureProjectAccess(req, res, resolvedProject))) return;
    const todayStr = new Date().toISOString().slice(0, 10);

    const logData = {
      date: todayStr,
      gangHeadcount: {
        masons: Number(gangHeadcount.masons || 0),
        carpenters: Number(gangHeadcount.carpenters || 0),
        barBenders: Number(gangHeadcount.barBenders || 0),
        painters: Number(gangHeadcount.painters || 0),
        electricians: Number(gangHeadcount.electricians || 0),
        helpers: Number(gangHeadcount.helpers || 0),
      },
      workDone: Array.isArray(workDone) ? workDone : [],
      notes: notes || "",
      photoUrl: photoUrl || null,
      supervisor: me.name,
      supervisorId: me.id,
      loggedAt: new Date().toISOString(),
    };

    const totalMen =
      logData.gangHeadcount.masons +
      logData.gangHeadcount.carpenters +
      logData.gangHeadcount.barBenders +
      logData.gangHeadcount.painters +
      logData.gangHeadcount.electricians +
      logData.gangHeadcount.helpers;

    await db.insert(communicationsTable).values({
      tenantId: Number(me.tenantId) || 1,
      projectId: resolvedProject,
      communicationType: "note",
      subject: `Supervisor Daily Log: ${totalMen} workers on site (${todayStr})`,
      content: `[SUPERVISOR_LOG]${JSON.stringify(logData)}[/SUPERVISOR_LOG]\n\nForeman daily muster logged for ${totalMen} crew members.`,
      communicationDate: new Date(),
      createdById: me.id,
    });

    await emitWorkflowEvent({
      type: "supervisor_log_added",
      projectId: resolvedProject,
      actorId: me.id,
      targetRoles: ["project_manager", "engineer"],
      entityType: "supervisor_log",
      title: `Supervisor Gang Log: ${totalMen} Workers`,
      message: `${me.name} logged daily gang headcount (${totalMen} crew) on site.`,
      link: `/projects/${resolvedProject}?tab=labour`,
      auditActivity: `Supervisor gang log (${totalMen} crew) on project #${resolvedProject}`,
      payload: logData,
    });

    res.json({
      success: true,
      totalWorkers: totalMen,
      message: `Supervisor gang muster (${totalMen} workers) & work items logged successfully.`,
    });
  } catch (err: any) {
    sendRouteError(res, err, "field-ops", "Unable to complete the site operation. Please check your entries and try again.");
  }
});

export default router;
