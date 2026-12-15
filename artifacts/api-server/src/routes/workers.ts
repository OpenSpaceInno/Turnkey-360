import { Router, Request, Response } from "express";
import { eq, and, desc, sql } from "drizzle-orm";
import {
  db,
  workersTable,
  workerAttendanceTable,
  vendorsTable,
  projectsTable,
  usersTable,
} from "@workspace/db";
import { authenticateUser, requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { emitWorkflowEvent } from "../lib/workflow-events";
import { ensureProjectAccess, getUserScope } from "./projects";
import { insertReturning, updateReturning } from "../lib/db-helpers";
import { assertSameTenant } from "../lib/request-helpers";
import { sendRouteError } from "../lib/error-handler";

const router = Router();

router.use("/workers", authenticateUser, async (req, res, next) => {
  const pid = (req.query.projectId as string) || req.body?.projectId;
  if (pid && !(await ensureProjectAccess(req, res, pid))) return;
  next();
});

// Helper to generate unique worker code WRK-001, WRK-002... per tenant
async function generateWorkerCode(tenantId: number): Promise<string> {
  const [latest] = await db
    .select({ workerCode: workersTable.workerCode })
    .from(workersTable)
    .where(eq(workersTable.tenantId, tenantId))
    .orderBy(desc(workersTable.id))
    .limit(1);

  if (!latest || !latest.workerCode) {
    return "WRK-001";
  }

  const match = latest.workerCode.match(/WRK-(\d+)/);
  if (!match) {
    return `WRK-${Date.now().toString().slice(-4)}`;
  }

  const nextSeq = parseInt(match[1], 10) + 1;
  return `WRK-${String(nextSeq).padStart(3, "0")}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. WORKER MASTER DIRECTORY
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/workers - List all registered workers
router.get("/workers", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    if (!isOrgWide && (!visibleProjectIds || visibleProjectIds.size === 0)) {
      res.json([]);
      return;
    }
    const trade = req.query.trade as string;
    const vendorId = req.query.vendorId ? Number(req.query.vendorId) : undefined;
    const status = (req.query.status as string) || "active";

    const rows = await db
      .select({
        worker: workersTable,
        vendorName: vendorsTable.name,
      })
      .from(workersTable)
      .leftJoin(vendorsTable, eq(vendorsTable.id, workersTable.vendorId))
      .where(eq(workersTable.tenantId, tenantId))
      .orderBy(desc(workersTable.id));
    let filtered = rows;

    if (!isOrgWide) {
      const assignedAttendance = await db
        .select({ workerId: workerAttendanceTable.workerId, projectId: workerAttendanceTable.projectId })
        .from(workerAttendanceTable)
        .where(eq(workerAttendanceTable.tenantId, tenantId));
      const visibleWorkerIds = new Set(
        assignedAttendance
          .filter((a) => visibleProjectIds?.has(Number(a.projectId)))
          .map((a) => a.workerId),
      );
      const me = (req as any).user;
      filtered = filtered.filter(
        (r) => visibleWorkerIds.has(r.worker.id) || (me?.id && r.worker.createdById === me.id),
      );
    }
    if (trade && trade !== "all") {
      filtered = filtered.filter((r) => r.worker.trade.toLowerCase() === trade.toLowerCase());
    }
    if (vendorId) {
      filtered = filtered.filter((r) => r.worker.vendorId === vendorId);
    }
    if (status && status !== "all") {
      filtered = filtered.filter((r) => r.worker.status === status);
    }

    const result = filtered.map((r) => ({
      ...r.worker,
      vendorName: r.vendorName || r.worker.agencyName || "Direct Site Labour",
    }));

    res.json(result);
  } catch (err: any) {
    console.error("GET /workers error:", err);
    res.status(500).json({ error: "Failed to fetch worker directory" });
  }
});

// POST /api/workers - Register a new worker profile
router.post("/workers", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const user = (req as any).user;
    const role = user?.activeRole || "viewer";
    if (!["admin", "project_manager", "engineer", "supervisor"].includes(role)) {
      res.status(403).json({ error: "Access denied. Only site/project personnel or admins can register workers." });
      return;
    }
    const {
      name,
      trade,
      vendorId,
      agencyName,
      phone,
      idProofType = "Aadhaar",
      idProofNumber,
      esicNumber,
      pfNumber,
      dailyWageRate = 750,
      photoUrl,
    } = req.body;

    if (!name || !trade) {
      res.status(400).json({ error: "Worker name and trade are required" });
      return;
    }

    const me = await resolveRequestUser(req);
    const tenantId = Number(me.tenantId) || 1;
    const workerCode = await generateWorkerCode(tenantId);

    const [created] = await insertReturning(db, workersTable, {
        tenantId,
        workerCode,
        name: name.trim(),
        trade: trade.trim(),
        vendorId: vendorId ? Number(vendorId) : null,
        agencyName: agencyName ? agencyName.trim() : null,
        phone: phone ? phone.trim() : null,
        idProofType,
        idProofNumber: idProofNumber ? idProofNumber.trim() : null,
        esicNumber: esicNumber ? esicNumber.trim() : null,
        pfNumber: pfNumber ? pfNumber.trim() : null,
        dailyWageRate: String(dailyWageRate),
        photoUrl: photoUrl || null,
        status: "active",
        createdById: user?.id || null,
      });

    await emitWorkflowEvent({
      type: "worker_registered",
      projectId: req.body?.projectId ? Number(req.body.projectId) : null,
      actorId: user?.id ?? null,
      targetUserIds: [user?.id],
      entityType: "worker",
      entityId: created.id,
      auditActivity: `Registered worker ${created.name} (${created.trade})`,
      payload: created,
    });
    res.status(201).json(created);
  } catch (err: any) {
    sendRouteError(res, err, "POST /workers", "Failed to register worker");
  }
});

// PATCH /api/workers/:id - Update worker KYC, trade, status or wage rate
router.patch("/workers/:id", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const user = (req as any).user;
    const role = user?.activeRole || "viewer";
    if (!["admin", "project_manager", "engineer", "supervisor"].includes(role)) {
      res.status(403).json({ error: "Access denied. Only site/project personnel or admins can update workers." });
      return;
    }
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid worker id" });
      return;
    }
    const body = req.body ?? {};
    const updates: Record<string, unknown> = {};
    for (const k of [
      "name",
      "trade",
      "agencyName",
      "phone",
      "idProofType",
      "idProofNumber",
      "esicNumber",
      "pfNumber",
      "photoUrl",
      "status",
    ]) {
      if (body[k] !== undefined) updates[k] = body[k];
    }

    if (body.dailyWageRate !== undefined && body.dailyWageRate !== "") {
      const rateNum = Number(body.dailyWageRate);
      if (!Number.isFinite(rateNum) || rateNum < 0) {
        res.status(400).json({ error: "Invalid dailyWageRate" });
        return;
      }
      updates.dailyWageRate = String(rateNum);
    }
    if (body.vendorId !== undefined) {
      updates.vendorId = body.vendorId ? Number(body.vendorId) : null;
    }

    if (Object.keys(updates).length === 0) {
      const [existing] = await db.select().from(workersTable).where(eq(workersTable.id, id)).limit(1);
      if (!existing) { res.status(404).json({ error: "Worker not found" }); return; }
      res.json(existing);
      return;
    }

    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    const [existingWorker] = await db.select().from(workersTable).where(eq(workersTable.id, id)).limit(1);
    if (!assertSameTenant(res, existingWorker, tenantId, "Worker")) {
      return;
    }
    if (!isOrgWide && existingWorker.createdById !== user?.id) {
      const attRows = await db
        .select({ projectId: workerAttendanceTable.projectId })
        .from(workerAttendanceTable)
        .where(eq(workerAttendanceTable.workerId, id));
      const allowed = attRows.some((a) => visibleProjectIds?.has(Number(a.projectId)));
      if (!allowed) {
        res.status(403).json({ error: "Access denied. Worker is not assigned to your projects." });
        return;
      }
    }

    const [updated] = await updateReturning(db, workersTable, eq(workersTable.id, id), updates);

    if (!updated) {
      res.status(404).json({ error: "Worker not found" });
      return;
    }

    await emitWorkflowEvent({
      type: "muster_roll_updated",
      projectId: null,
      actorId: user?.id ?? null,
      targetRoles: ["project_manager", "engineer", "supervisor"],
      entityType: "worker",
      entityId: updated.id,
      auditActivity: `Updated worker ${updated.name} (${updated.status})`,
      payload: updated,
    });
    res.json(updated);
  } catch (err: any) {
    sendRouteError(res, err, "PATCH /workers/:id", "Failed to update worker");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. DAILY WORKER MUSTER ROLL & ATTENDANCE
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/workers/attendance - Query attendance roster for a project & date
router.get("/workers/attendance", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;
    const date = (req.query.date as string) || new Date().toISOString().slice(0, 10);

    if (!projectId || !Number.isInteger(projectId) || projectId <= 0) {
      res.status(400).json({ error: "Valid projectId is required" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, projectId))) return;

    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    const meUser = (req as any).user;

    const rawWorkers = await db
      .select({
        worker: workersTable,
        vendorName: vendorsTable.name,
      })
      .from(workersTable)
      .leftJoin(vendorsTable, eq(vendorsTable.id, workersTable.vendorId))
      .where(and(eq(workersTable.tenantId, tenantId), eq(workersTable.status, "active")))
      .orderBy(workersTable.trade, workersTable.name);

    let allWorkers = rawWorkers;
    if (!isOrgWide) {
      const projAtt = await db
        .select({ workerId: workerAttendanceTable.workerId, projectId: workerAttendanceTable.projectId })
        .from(workerAttendanceTable)
        .where(eq(workerAttendanceTable.tenantId, tenantId));
      const allowedIds = new Set(
        projAtt.filter((a) => visibleProjectIds?.has(Number(a.projectId))).map((a) => a.workerId)
      );
      allWorkers = rawWorkers.filter(
        (w) => allowedIds.has(w.worker.id) || (meUser?.id && w.worker.createdById === meUser.id)
      );
    }

    // Fetch attendance records for this date & project
    const attendanceRecords = await db
      .select()
      .from(workerAttendanceTable)
      .where(
        and(
          eq(workerAttendanceTable.projectId, projectId),
          eq(workerAttendanceTable.attendanceDate, date)
        )
      );

    const recordMap = new Map<number, any>();
    for (const rec of attendanceRecords) {
      recordMap.set(rec.workerId, rec);
    }

    // Combine into complete roster
    const roster = allWorkers.map((r) => {
      const att = recordMap.get(r.worker.id);
      return {
        workerId: r.worker.id,
        workerCode: r.worker.workerCode,
        name: r.worker.name,
        trade: r.worker.trade,
        vendorName: r.vendorName || r.worker.agencyName || "Direct Labour",
        dailyWageRate: Number(r.worker.dailyWageRate),
        attendanceId: att?.id || null,
        status: att?.status || "unmarked",
        overtimeHours: Number(att?.overtimeHours || 0),
        shift: att?.shift || "day",
        remarks: att?.remarks || "",
      };
    });

    const summary = {
      total: roster.length,
      present: roster.filter((x) => x.status === "present").length,
      halfDay: roster.filter((x) => x.status === "half_day").length,
      absent: roster.filter((x) => x.status === "absent").length,
      unmarked: roster.filter((x) => x.status === "unmarked").length,
      totalOvertimeHours: roster.reduce((sum, x) => sum + x.overtimeHours, 0),
    };

    res.json({ date, projectId, summary, roster });
  } catch (err: any) {
    console.error("GET /workers/attendance error:", err);
    res.status(500).json({ error: "Failed to fetch worker attendance" });
  }
});

// POST /api/workers/attendance/bulk - Mark or update muster roll in bulk
router.post(
  "/workers/attendance/bulk",
  authenticateUser,
  requireRole(["admin", "project_manager", "engineer", "supervisor"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const user = (req as any).user;
    const tenantId = Number(user?.tenantId) || 1;
    const { projectId, date, records = [] } = req.body;

    if (!projectId || !date || !Array.isArray(records) || records.length === 0) {
      res.status(400).json({ error: "projectId, date, and records array are required" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, projectId))) return;

    const insertedOrUpdated: any[] = [];

    for (const item of records) {
      if (!item.workerId || !item.status) continue;

      // Check if existing record for this worker, project, date
      const [existing] = await db
        .select()
        .from(workerAttendanceTable)
        .where(
          and(
            eq(workerAttendanceTable.workerId, Number(item.workerId)),
            eq(workerAttendanceTable.projectId, Number(projectId)),
            eq(workerAttendanceTable.attendanceDate, date)
          )
        )
        .limit(1);

      if (existing) {
        const [updated] = await updateReturning(db, workerAttendanceTable, eq(workerAttendanceTable.id, existing.id), {
            status: item.status,
            overtimeHours: String(item.overtimeHours || 0),
            shift: item.shift || "day",
            remarks: item.remarks || null,
            supervisorId: user?.id || null,
          });
        insertedOrUpdated.push(updated);
      } else {
        const [inserted] = await insertReturning(db, workerAttendanceTable, {
            tenantId,
            workerId: Number(item.workerId),
            projectId: Number(projectId),
            attendanceDate: date,
            status: item.status,
            overtimeHours: String(item.overtimeHours || 0),
            shift: item.shift || "day",
            remarks: item.remarks || null,
            supervisorId: user?.id || null,
          });
        insertedOrUpdated.push(inserted);
      }
    }

    await emitWorkflowEvent({
      type: "muster_roll_updated",
      projectId: Number(projectId),
      actorId: user?.id ?? null,
      targetRoles: ["project_manager", "engineer", "accountant"],
      entityType: "attendance",
      entityId: Number(projectId),
      auditActivity: `Updated muster roll (${insertedOrUpdated.length} records on ${date})`,
      payload: { tenantId, projectId: Number(projectId), date, count: insertedOrUpdated.length },
    });
    await emitWorkflowEvent({
      type: "performance_updated",
      projectId: Number(projectId),
      actorId: user?.id ?? null,
      entityType: "attendance",
      entityId: Number(projectId),
      payload: { tenantId, projectId: Number(projectId), trigger: "muster_roll_updated" },
    });
    res.json({ success: true, count: insertedOrUpdated.length, records: insertedOrUpdated });
  } catch (err: any) {
    sendRouteError(res, err, "POST /workers/attendance/bulk", "Failed to update attendance");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. MONTHLY MUSTER ROLL & LABOUR COMPLIANCE REPORT
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/workers/muster-roll - Generates monthly muster roll statement
router.get("/workers/muster-roll", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;
    const month = req.query.month ? Number(req.query.month) : new Date().getMonth() + 1; // 1-12
    const year = req.query.year ? Number(req.query.year) : new Date().getFullYear();

    if (!projectId || !Number.isInteger(projectId) || projectId <= 0) {
      res.status(400).json({ error: "Please select a valid project." });
      return;
    }
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 2100) {
      res.status(400).json({ error: "Please provide a valid month (1-12) and year." });
      return;
    }

    // Days in specified month
    const totalDaysInMonth = new Date(year, month, 0).getDate();
    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const endDate = `${year}-${String(month).padStart(2, "0")}-${String(totalDaysInMonth).padStart(2, "0")}`;

    const { tenantId: musterTenantId, isOrgWide: musterOrgWide, visibleProjectIds: musterVisProj } = await getUserScope(req, ["admin"]);
    const musterMe = (req as any).user;
    if (!(await ensureProjectAccess(req, res, projectId))) return;

    const rawMusterWorkers = await db
      .select({
        worker: workersTable,
        vendorName: vendorsTable.name,
      })
      .from(workersTable)
      .leftJoin(vendorsTable, eq(vendorsTable.id, workersTable.vendorId))
      .where(and(eq(workersTable.tenantId, musterTenantId), eq(workersTable.status, "active")))
      .orderBy(workersTable.trade, workersTable.name);

    let workers = rawMusterWorkers;
    if (!musterOrgWide) {
      const projAtt = await db
        .select({ workerId: workerAttendanceTable.workerId, projectId: workerAttendanceTable.projectId })
        .from(workerAttendanceTable)
        .where(eq(workerAttendanceTable.tenantId, musterTenantId));
      const allowedIds = new Set(
        projAtt.filter((a) => musterVisProj?.has(Number(a.projectId))).map((a) => a.workerId)
      );
      workers = rawMusterWorkers.filter(
        (w) => allowedIds.has(w.worker.id) || (musterMe?.id && w.worker.createdById === musterMe.id)
      );
    }

    // Fetch all attendance records in date range
    const attendanceRows = await db
      .select()
      .from(workerAttendanceTable)
      .where(
        and(
          eq(workerAttendanceTable.projectId, projectId),
          sql`${workerAttendanceTable.attendanceDate} >= ${startDate}`,
          sql`${workerAttendanceTable.attendanceDate} <= ${endDate}`
        )
      );

    const workerAttMap = new Map<number, Map<string, any>>();
    for (const att of attendanceRows) {
      if (!workerAttMap.has(att.workerId)) {
        workerAttMap.set(att.workerId, new Map());
      }
      workerAttMap.get(att.workerId)!.set(att.attendanceDate, att);
    }

    let totalPayrollGross = 0;

    const musterLines = workers.map((w) => {
      const attMap = workerAttMap.get(w.worker.id) || new Map();
      let presentDays = 0;
      let halfDays = 0;
      let absentDays = 0;
      let totalOtHours = 0;

      for (let d = 1; d <= totalDaysInMonth; d++) {
        const dStr = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const rec = attMap.get(dStr);
        if (rec) {
          if (rec.status === "present") presentDays++;
          else if (rec.status === "half_day") halfDays++;
          else if (rec.status === "absent") absentDays++;
          totalOtHours += Number(rec.overtimeHours || 0);
        }
      }

      const effectiveDays = presentDays + halfDays * 0.5;
      const dailyWage = Number(w.worker.dailyWageRate || 750);
      const hourlyRate = dailyWage / 8;
      const normalWages = effectiveDays * dailyWage;
      const otWages = totalOtHours * (hourlyRate * 1.5); // Standard 1.5x overtime
      const grossWages = normalWages + otWages;

      totalPayrollGross += grossWages;

      return {
        workerId: w.worker.id,
        workerCode: w.worker.workerCode,
        name: w.worker.name,
        trade: w.worker.trade,
        vendor: w.vendorName || w.worker.agencyName || "Direct Labour",
        esicNumber: w.worker.esicNumber || "Pending",
        pfNumber: w.worker.pfNumber || "Pending",
        dailyWage,
        presentDays,
        halfDays,
        absentDays,
        effectiveDays,
        totalOtHours,
        normalWages,
        otWages,
        grossWages,
      };
    });

    res.json({
      month,
      year,
      monthName: new Date(year, month - 1, 1).toLocaleString("en-US", { month: "long" }),
      totalDaysInMonth,
      projectId,
      totalWorkers: musterLines.length,
      totalPayrollGross,
      lines: musterLines,
    });
  } catch (err: any) {
    console.error("GET /workers/muster-roll error:", err);
    res.status(500).json({ error: "Failed to generate monthly muster roll" });
  }
});

export default router;
