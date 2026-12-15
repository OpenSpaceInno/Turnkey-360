import { Router, Request, Response } from "express";
import { eq, and, desc, sql } from "drizzle-orm";
import {
  db,
  equipmentTable,
  equipmentUsageLogsTable,
  vendorsTable,
  projectsTable,
  usersTable,
} from "@workspace/db";
import { authenticateUser, requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { emitWorkflowEvent } from "../lib/workflow-events";
import { ensureProjectAccess, getUserScope } from "./projects";
import { assertSameTenant, toDateOnlyOrNull } from "../lib/request-helpers";
import { insertReturning, updateReturning } from "../lib/db-helpers";
import { sendRouteError } from "../lib/error-handler";

const router = Router();

router.use("/equipment", authenticateUser, async (req, res, next) => {
  const pid = (req.query.projectId as string) || req.body?.projectId;
  if (pid && !(await ensureProjectAccess(req, res, pid))) return;
  next();
});

// Helper to generate unique equipment code EQ-001, EQ-002...
async function generateAssetCode(category: string, tenantId: number): Promise<string> {
  const prefix = category ? category.slice(0, 3).toUpperCase() : "EQP";
  const [latest] = await db
    .select({ assetCode: equipmentTable.assetCode })
    .from(equipmentTable)
    .where(and(eq(equipmentTable.tenantId, tenantId), sql`${equipmentTable.assetCode} LIKE ${prefix + "-%"}`))
    .orderBy(desc(equipmentTable.id))
    .limit(1);

  if (!latest || !latest.assetCode) {
    return `${prefix}-001`;
  }

  const match = latest.assetCode.match(/-(\d+)/);
  if (!match) {
    return `${prefix}-${Date.now().toString().slice(-4)}`;
  }

  const nextSeq = parseInt(match[1], 10) + 1;
  return `${prefix}-${String(nextSeq).padStart(3, "0")}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. PLANT & EQUIPMENT DIRECTORY
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/equipment - List all equipment assets
router.get("/equipment", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;
    const category = req.query.category as string;
    const status = req.query.status as string;

    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    const rows = await db
      .select({
        equipment: equipmentTable,
        vendorName: vendorsTable.name,
        projectName: projectsTable.name,
      })
      .from(equipmentTable)
      .leftJoin(vendorsTable, eq(vendorsTable.id, equipmentTable.vendorId))
      .leftJoin(projectsTable, eq(projectsTable.id, equipmentTable.projectId))
      .where(eq(equipmentTable.tenantId, tenantId))
      .orderBy(desc(equipmentTable.id));
    let filtered = isOrgWide
      ? rows
      : rows.filter((r) => r.equipment.projectId != null && visibleProjectIds?.has(Number(r.equipment.projectId)));

    if (projectId) {
      filtered = filtered.filter((r) => r.equipment.projectId === projectId);
    }
    if (category && category !== "all") {
      filtered = filtered.filter((r) => r.equipment.category.toLowerCase() === category.toLowerCase());
    }
    if (status && status !== "all") {
      filtered = filtered.filter((r) => r.equipment.status === status);
    }

    const result = filtered.map((r) => ({
      ...r.equipment,
      vendorName: r.vendorName || "Company Owned / In-House",
      projectName: r.projectName || "Unassigned / Central Yard",
    }));

    res.json(result);
  } catch (err: any) {
    console.error("GET /equipment error:", err);
    res.status(500).json({ error: "Failed to fetch equipment assets" });
  }
});

// POST /api/equipment - Register a new machinery or plant asset
router.post(
  "/equipment",
  authenticateUser,
  requireRole(["admin", "project_manager", "engineer", "supervisor", "storekeeper"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const user = (req as any).user;
    const {
      name,
      category = "tools",
      ownershipType = "hired",
      vendorId,
      rateType = "daily",
      rate = 0,
      projectId,
      operatorName,
      status = "operational",
    } = req.body;

    if (!name) {
      res.status(400).json({ error: "Equipment name is required" });
      return;
    }

    const me = await resolveRequestUser(req);
    const tenantId = Number(me.tenantId) || 1;
    const assetCode = await generateAssetCode(category, tenantId);

    const [created] = await insertReturning(db, equipmentTable, {
        tenantId,
        assetCode,
        name: name.trim(),
        category: category.toLowerCase(),
        ownershipType,
        vendorId: vendorId ? Number(vendorId) : null,
        rateType,
        rate: String(rate),
        projectId: projectId ? Number(projectId) : null,
        operatorName: operatorName ? operatorName.trim() : null,
        status,
        createdById: user?.id || null,
      });

    await emitWorkflowEvent({
      type: "equipment_registered",
      projectId: created.projectId ?? null,
      actorId: user?.id ?? null,
      targetRoles: ["project_manager", "engineer", "supervisor"],
      targetUserIds: [user?.id],
      entityType: "equipment",
      entityId: created.id,
      auditActivity: `Registered equipment ${created.name} (${created.category})`,
      payload: created,
    });
    res.status(201).json(created);
  } catch (err: any) {
    sendRouteError(res, err, "POST /equipment", "Failed to register equipment");
  }
});

// PATCH /api/equipment/:id - Update status, site assignment, operator or hire rate
router.patch(
  "/equipment/:id",
  authenticateUser,
  requireRole(["admin", "project_manager", "engineer", "supervisor", "storekeeper"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid equipment id" });
      return;
    }
    const [existing] = await db.select().from(equipmentTable).where(eq(equipmentTable.id, id)).limit(1);
    if (!assertSameTenant(res, existing, me.tenantId, "Equipment")) {
      return;
    }
    if (existing.projectId && !(await ensureProjectAccess(req, res, existing.projectId))) return;

    const body = req.body ?? {};
    const updates: Record<string, unknown> = {};
    for (const k of ["name", "category", "ownershipType", "rateType", "status"]) {
      if (body[k] !== undefined) updates[k] = body[k];
    }

    if (body.rate !== undefined && body.rate !== "") {
      const rateNum = Number(body.rate);
      if (!Number.isFinite(rateNum) || rateNum < 0) {
        res.status(400).json({ error: "Invalid equipment rate" });
        return;
      }
      updates.rate = String(rateNum);
    }
    if (body.projectId !== undefined) {
      const pidVal = body.projectId ? Number(body.projectId) : null;
      updates.projectId = pidVal;
      if (pidVal && !(await ensureProjectAccess(req, res, pidVal))) return;
    }
    if (body.vendorId !== undefined) {
      updates.vendorId = body.vendorId ? Number(body.vendorId) : null;
    }

    if (Object.keys(updates).length === 0) {
      res.json(existing);
      return;
    }

    const [updated] = await updateReturning(db, equipmentTable, eq(equipmentTable.id, id), updates);

    await emitWorkflowEvent({
      type: "equipment_updated",
      projectId: updated.projectId ?? null,
      actorId: me.id,
      targetRoles: ["project_manager", "engineer", "supervisor", "accountant"],
      entityType: "equipment",
      entityId: updated.id,
      auditActivity: `Updated equipment ${updated.name} -> ${updated.status}`,
      payload: updated,
    });
    res.json(updated);
  } catch (err: any) {
    sendRouteError(res, err, "PATCH /equipment/:id", "Failed to update equipment");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. DAILY USAGE & DIESEL LOGS
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/equipment/:id/logs - Fetch usage logs for an asset
router.get("/equipment/:id/logs", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const equipmentId = Number(req.params.id);
    if (!Number.isInteger(equipmentId) || equipmentId <= 0) {
      res.status(400).json({ error: "Invalid equipment id" });
      return;
    }
    const [eqRecord] = await db.select().from(equipmentTable).where(eq(equipmentTable.id, equipmentId)).limit(1);
    if (!assertSameTenant(res, eqRecord, me.tenantId, "Equipment")) {
      return;
    }
    if (eqRecord.projectId && !(await ensureProjectAccess(req, res, eqRecord.projectId))) return;
    const logs = await db
      .select({
        log: equipmentUsageLogsTable,
        loggerName: usersTable.name,
      })
      .from(equipmentUsageLogsTable)
      .leftJoin(usersTable, eq(usersTable.id, equipmentUsageLogsTable.loggedById))
      .where(eq(equipmentUsageLogsTable.equipmentId, equipmentId))
      .orderBy(desc(equipmentUsageLogsTable.logDate));

    const result = logs.map((l) => ({
      ...l.log,
      loggerName: l.loggerName || "Site Engineer",
    }));

    res.json(result);
  } catch (err: any) {
    console.error("GET /equipment/:id/logs error:", err);
    res.status(500).json({ error: "Failed to fetch equipment logs" });
  }
});

// POST /api/equipment/:id/logs - Log daily machine hours and diesel fuel
router.post(
  "/equipment/:id/logs",
  authenticateUser,
  requireRole(["admin", "project_manager", "engineer", "supervisor", "storekeeper"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const equipmentId = Number(req.params.id);
    if (!Number.isInteger(equipmentId) || equipmentId <= 0) {
      res.status(400).json({ error: "Invalid equipment id" });
      return;
    }
    const user = (req as any).user;
    const {
      projectId,
      logDate: rawLogDate,
      hoursOperated = 0,
      fuelConsumedLiters = 0,
      fuelCost = 0,
      breakdownHours = 0,
      operatorName,
      remarks,
    } = req.body;
    const logDate = toDateOnlyOrNull(rawLogDate) || new Date().toISOString().slice(0, 10);

    const pid = Number(projectId);
    if (!Number.isInteger(pid) || pid <= 0) {
      res.status(400).json({ error: "Valid projectId is required" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, pid))) return;

    const [eqItem] = await db
      .select()
      .from(equipmentTable)
      .where(eq(equipmentTable.id, equipmentId))
      .limit(1);

    const me = await resolveRequestUser(req);
    if (!assertSameTenant(res, eqItem, me.tenantId, "Equipment")) {
      return;
    }
    if (eqItem.projectId != null && Number(eqItem.projectId) !== pid) {
      res.status(403).json({ error: "Equipment is not assigned to this project" });
      return;
    }

    const resolvedFuelCost =
      fuelCost !== undefined && fuelCost !== null && fuelCost !== ""
        ? Number(fuelCost)
        : 0;

    const [createdLog] = await insertReturning(db, equipmentUsageLogsTable, {
        tenantId: Number(me.tenantId) || 1,
        equipmentId,
        projectId: pid,
        logDate,
        hoursOperated: String(hoursOperated),
        fuelConsumedLiters: String(fuelConsumedLiters),
        fuelCost: String(resolvedFuelCost),
        breakdownHours: String(breakdownHours),
        operatorName: operatorName ? operatorName.trim() : eqItem.operatorName,
        remarks: remarks || null,
        loggedById: user?.id || null,
      });

    // If breakdown reported, update equipment status
    if (Number(breakdownHours) > 0) {
      await db
        .update(equipmentTable)
        .set({ status: "breakdown" })
        .where(eq(equipmentTable.id, equipmentId));
    }

    await emitWorkflowEvent({
      type: "equipment_log_added",
      projectId: pid,
      actorId: user?.id ?? null,
      targetRoles: ["project_manager", "engineer", "accountant"],
      entityType: "equipment_log",
      entityId: createdLog.id,
      auditActivity: `Logged ${hoursOperated}h / ${fuelConsumedLiters}L fuel on ${eqItem.name}`,
      payload: createdLog,
    });
    await emitWorkflowEvent({
      type: "performance_updated",
      projectId: pid,
      actorId: user?.id ?? null,
      entityType: "equipment_log",
      entityId: createdLog.id,
      payload: { tenantId: Number(me.tenantId) || 1, projectId: pid, trigger: "equipment_log_added" },
    });
    res.status(201).json(createdLog);
  } catch (err: any) {
    sendRouteError(res, err, "POST /equipment/:id/logs", "Failed to record equipment log");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. PROJECT-LEVEL EQUIPMENT & PLANT COST ANALYTICS
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/equipment/cost-summary?projectId=...
router.get("/equipment/cost-summary", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;

    if (!projectId || !Number.isInteger(projectId) || projectId <= 0) {
      res.status(400).json({ error: "Valid projectId is required" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, projectId))) return;

    // Equipment assigned to this project
    const assignedEquipment = await db
      .select()
      .from(equipmentTable)
      .where(eq(equipmentTable.projectId, projectId));

    // All logs for this project
    const logs = await db
      .select()
      .from(equipmentUsageLogsTable)
      .where(eq(equipmentUsageLogsTable.projectId, projectId));

    const totalHoursOperated = logs.reduce((sum, l) => sum + Number(l.hoursOperated || 0), 0);
    const totalDieselLiters = logs.reduce((sum, l) => sum + Number(l.fuelConsumedLiters || 0), 0);
    const totalDieselCost = logs.reduce((sum, l) => sum + Number(l.fuelCost || 0), 0);
    const totalBreakdownHours = logs.reduce((sum, l) => sum + Number(l.breakdownHours || 0), 0);

    // Calculate approximate hire charges
    let totalHireCharges = 0;
    for (const eq of assignedEquipment) {
      if (eq.ownershipType === "hired") {
        const rate = Number(eq.rate || 0);
        // Map logs for this equipment
        const eqLogs = logs.filter((l) => l.equipmentId === eq.id);
        if (eq.rateType === "hourly") {
          const hours = eqLogs.reduce((sum, l) => sum + Number(l.hoursOperated || 0), 0);
          totalHireCharges += hours * rate;
        } else if (eq.rateType === "monthly") {
          const activeDays = new Set(eqLogs.map((l) => l.logDate)).size;
          totalHireCharges += Math.round((activeDays / 30) * rate);
        } else {
          // daily
          const activeDays = new Set(eqLogs.map((l) => l.logDate)).size;
          totalHireCharges += activeDays * rate;
        }
      }
    }

    res.json({
      projectId,
      assignedCount: assignedEquipment.length,
      operationalCount: assignedEquipment.filter((x) => x.status === "operational").length,
      breakdownCount: assignedEquipment.filter((x) => x.status === "breakdown").length,
      totalHoursOperated,
      totalDieselLiters,
      totalDieselCost,
      totalBreakdownHours,
      totalHireCharges,
      totalPlantCost: totalDieselCost + totalHireCharges,
    });
  } catch (err: any) {
    console.error("GET /equipment/cost-summary error:", err);
    res.status(500).json({ error: "Failed to compute equipment cost summary" });
  }
});

export default router;
