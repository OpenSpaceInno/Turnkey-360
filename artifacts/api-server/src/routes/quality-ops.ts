import { Router, Request, Response } from "express";
import { eq, and, desc } from "drizzle-orm";
import {
  db,
  qualityChecklistsTable,
  nonConformanceReportsTable,
  safetyBriefingsTable,
  usersTable,
  tenantsTable,
  projectsTable,
} from "@workspace/db";
import { authenticateUser, requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { broadcastEvent } from "./events";
import { ensureProjectAccess } from "./projects";
import { emitWorkflowEvent } from "../lib/workflow-events";
import { assertTransition, toDateOnlyOrNull } from "../lib/request-helpers";
import { insertReturning, updateReturning } from "../lib/db-helpers";
import { sendRouteError } from "../lib/error-handler";
import { getDomainMasterData } from "../lib/domain-master-data";

const router = Router();

router.use("/quality", authenticateUser, async (req, res, next) => {
  const pid = (req.query.projectId as string) || req.body?.projectId;
  if (pid && !(await ensureProjectAccess(req, res, pid))) return;
  next();
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. QUALITY INSPECTION & TEST PLAN (ITP) CHECKLISTS
// ─────────────────────────────────────────────────────────────────────────────

// Standard ITP templates are sourced dynamically per domain from lib/domain-master-data.ts
async function resolveQualityDomainMaster(tenantIdFallback: number, projectId?: number | null) {
  let tenantId = tenantIdFallback || 1;
  if (projectId && projectId > 0) {
    const [proj] = await db
      .select({ tenantId: projectsTable.tenantId })
      .from(projectsTable)
      .where(eq(projectsTable.id, projectId))
      .limit(1);
    if (proj?.tenantId) tenantId = Number(proj.tenantId);
  }
  const [tenantRow] = await db
    .select({ domainKey: tenantsTable.domainKey })
    .from(tenantsTable)
    .where(eq(tenantsTable.id, tenantId))
    .limit(1);
  const domainKey = tenantRow?.domainKey || "construction";
  return { tenantId, domainKey, master: getDomainMasterData(domainKey) };
}

// GET /api/quality/itp-templates - Domain-scoped ITP quality checklist presets
router.get("/quality/itp-templates", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : null;
    const tenantId = Number((req as any).user?.tenantId) || 1;
    const { domainKey, master } = await resolveQualityDomainMaster(tenantId, projectId);
    res.json({
      domainKey,
      templates: master.itpTemplates,
    });
  } catch (err: any) {
    sendRouteError(res, err, "quality-ops", "Unable to complete quality or safety operation. Please try again.");
  }
});

// POST /api/quality/checklists/seed - Auto-seed domain-specific ITP checklists for a project
router.post(
  "/quality/checklists/seed",
  authenticateUser,
  requireRole(["admin", "qa_engineer", "engineer", "project_manager"]),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const projectId = Number(req.body?.projectId);
      if (!projectId) {
        res.status(400).json({ error: "projectId is required" });
        return;
      }
      if (!(await ensureProjectAccess(req, res, projectId))) return;
      const tenantIdFallback = Number((req as any).user?.tenantId) || 1;
      const { tenantId, domainKey, master } = await resolveQualityDomainMaster(tenantIdFallback, projectId);

      const existing = await db
        .select({ title: qualityChecklistsTable.title })
        .from(qualityChecklistsTable)
        .where(eq(qualityChecklistsTable.projectId, projectId));
      const existingTitles = new Set(existing.map((e) => e.title.toLowerCase()));

      const created: any[] = [];
      for (const tpl of master.itpTemplates) {
        if (existingTitles.has(tpl.title.toLowerCase())) continue;
        const [row] = await insertReturning(db, qualityChecklistsTable, {
          tenantId,
          projectId,
          trade: tpl.trade,
          title: tpl.title,
          stage: tpl.stage,
          isHoldPoint: tpl.isHoldPoint,
          status: "pending",
          checkItems: JSON.stringify(tpl.checkItems),
        });
        if (row) created.push(row);
      }

      res.status(201).json({
        domainKey,
        seededCount: created.length,
        items: created,
      });
    } catch (err: any) {
      sendRouteError(res, err, "quality-ops.seed", "Unable to initialize quality checklists.");
    }
  },
);

// GET /api/quality/checklists - List checklists for project
router.get("/quality/checklists", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : null;
    if (!projectId) {
      res.status(400).json({ error: "projectId query param is required" });
      return;
    }
    const { ensureProjectAccess } = await import("./projects");
    if (!(await ensureProjectAccess(req, res, projectId))) return;

    const { stage, trade, status } = req.query;

    let items = await db
      .select({
        c: qualityChecklistsTable,
        inspectorName: usersTable.name,
      })
      .from(qualityChecklistsTable)
      .leftJoin(usersTable, eq(usersTable.id, qualityChecklistsTable.inspectedById))
      .where(eq(qualityChecklistsTable.projectId, projectId))
      .orderBy(desc(qualityChecklistsTable.isHoldPoint), desc(qualityChecklistsTable.id));

    if (stage) items = items.filter((x) => x.c.stage === stage);
    if (trade) items = items.filter((x) => x.c.trade.toLowerCase() === String(trade).toLowerCase());
    if (status) items = items.filter((x) => x.c.status === status);

    res.json(items.map((x) => ({ ...x.c, inspectorName: x.inspectorName })));
  } catch (err: any) {
    console.error("GET /quality/checklists error:", err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/quality/checklists - Create new custom ITP checklist
router.post(
  "/quality/checklists",
  authenticateUser,
  requireRole(["admin", "qa_engineer", "engineer", "project_manager"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const { projectId, trade, title, stage = "execution", isHoldPoint = false, checkItems } = req.body;
    if (!projectId || !trade || !title) {
      res.status(400).json({ error: "projectId, trade, and title are required" });
      return;
    }
    const { ensureProjectAccess } = await import("./projects");
    if (!(await ensureProjectAccess(req, res, projectId))) return;
    const tenantId = Number((req as any).user?.tenantId) || 1;

    const [item] = await insertReturning(db, qualityChecklistsTable, {
        tenantId,
        projectId: Number(projectId),
        trade,
        title,
        stage,
        isHoldPoint: Boolean(isHoldPoint),
        status: "pending",
        checkItems: typeof checkItems === "string" ? checkItems : JSON.stringify(checkItems || []),
      });

    await emitWorkflowEvent({
      type: "quality_checklist_created",
      projectId: Number(projectId),
      actorId: (req as any).user?.id ?? null,
      targetRoles: ["qa_engineer", "engineer", "project_manager"],
      entityType: "quality_checklist",
      entityId: item.id,
      auditActivity: `Created quality checklist '${item.title}'`,
      payload: item,
    });
    res.status(201).json(item);
  } catch (err: any) {
    console.error("POST /quality/checklists error:", err);
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/quality/checklists/:id/inspect - Sign off inspection
router.patch(
  "/quality/checklists/:id/inspect",
  authenticateUser,
  requireRole(["admin", "qa_engineer", "engineer", "project_manager"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid checklist id" });
      return;
    }
    const [existing] = await db.select().from(qualityChecklistsTable).where(eq(qualityChecklistsTable.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: "Checklist not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

    const user = (req as any).user;
    const { status, remarks, photoUrls, checkItems } = req.body;

    if (!["passed", "failed", "waived", "pending"].includes(status)) {
      res.status(400).json({ error: "Invalid status. Must be passed, failed, waived, or pending" });
      return;
    }

    const updateData: any = {
      status,
      remarks: remarks ?? null,
      inspectedById: user?.id || null,
      inspectedAt: new Date(),
    };

    if (photoUrls) {
      updateData.photoUrls = typeof photoUrls === "string" ? photoUrls : JSON.stringify(photoUrls);
    }
    if (checkItems) {
      updateData.checkItems = typeof checkItems === "string" ? checkItems : JSON.stringify(checkItems);
    }

    const [updated] = await updateReturning(db, qualityChecklistsTable, eq(qualityChecklistsTable.id, id), updateData);

    await emitWorkflowEvent({
      type: "quality_checklist_inspected",
      projectId: updated.projectId,
      actorId: user?.id ?? null,
      targetRoles: status === "failed" ? ["project_manager", "engineer", "supervisor"] : ["project_manager"],
      entityType: "quality_checklist",
      entityId: updated.id,
      title: `ITP ${status.toUpperCase()}: ${updated.title}`,
      message: `${updated.title} (${updated.trade}) marked ${status}.`,
      link: `/projects/${updated.projectId}?tab=quality`,
      auditActivity: `Inspected ITP '${updated.title}' -> ${status}`,
      payload: updated,
    });
    res.json(updated);
  } catch (err: any) {
    console.error("PATCH /quality/checklists/:id/inspect error:", err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/quality/hold-points - Evaluate stage gate advancement
router.get("/quality/hold-points", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : null;
    const stage = (req.query.stage as string) || "execution";

    if (!projectId) {
      res.status(400).json({ error: "projectId query param is required" });
      return;
    }

    const holdPoints = await db
      .select()
      .from(qualityChecklistsTable)
      .where(
        and(
          eq(qualityChecklistsTable.projectId, projectId),
          eq(qualityChecklistsTable.stage, stage),
          eq(qualityChecklistsTable.isHoldPoint, true)
        )
      );

    const pendingOrFailed = holdPoints.filter((h) => h.status !== "passed" && h.status !== "waived");
    const canAdvance = pendingOrFailed.length === 0;

    res.json({
      projectId,
      stage,
      totalHoldPoints: holdPoints.length,
      clearedHoldPoints: holdPoints.length - pendingOrFailed.length,
      canAdvance,
      blockingItems: pendingOrFailed,
    });
  } catch (err: any) {
    console.error("GET /quality/hold-points error:", err);
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. NON-CONFORMANCE REPORTS (NCR)
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/quality/ncr - List NCRs
router.get("/quality/ncr", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : null;
    if (!projectId) {
      res.status(400).json({ error: "projectId query param is required" });
      return;
    }
    const { ensureProjectAccess } = await import("./projects");
    if (!(await ensureProjectAccess(req, res, projectId))) return;

    const ncrs = await db
      .select({
        ncr: nonConformanceReportsTable,
        raisedByName: usersTable.name,
      })
      .from(nonConformanceReportsTable)
      .leftJoin(usersTable, eq(usersTable.id, nonConformanceReportsTable.raisedById))
      .where(eq(nonConformanceReportsTable.projectId, projectId))
      .orderBy(desc(nonConformanceReportsTable.id));

    res.json(ncrs.map((x) => ({ ...x.ncr, raisedByName: x.raisedByName })));
  } catch (err: any) {
    console.error("GET /quality/ncr error:", err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/quality/ncr - Raise NCR
router.post(
  "/quality/ncr",
  authenticateUser,
  requireRole(["admin", "qa_engineer", "engineer", "supervisor", "project_manager"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const user = (req as any).user;
    const {
      projectId,
      title,
      description,
      trade,
      severity = "minor",
      costImpact = 0,
      attributedTo,
      rootCauseAnalysis,
      correctiveAction,
    } = req.body;

    if (!projectId || !title || !trade) {
      res.status(400).json({ error: "projectId, title, and trade are required" });
      return;
    }

    const existing = await db
      .select({ id: nonConformanceReportsTable.id })
      .from(nonConformanceReportsTable)
      .where(eq(nonConformanceReportsTable.projectId, Number(projectId)));

    const ncrNumber = `NCR-2026-${String(existing.length + 1).padStart(3, "0")}`;

    const [ncr] = await insertReturning(db, nonConformanceReportsTable, {
        projectId: Number(projectId),
        ncrNumber,
        title: title.trim(),
        description: description || null,
        trade,
        severity,
        costImpact: String(costImpact || 0),
        attributedTo: attributedTo || null,
        rootCauseAnalysis: rootCauseAnalysis || null,
        correctiveAction: correctiveAction || null,
        status: "open",
        raisedById: user?.id || null,
      });

    await emitWorkflowEvent({
      type: "ncr_raised",
      projectId: Number(projectId),
      actorId: user?.id ?? null,
      targetRoles: ["project_manager", "engineer", "qa_engineer", "subcontractor"],
      entityType: "quality_ncr",
      entityId: ncr.id,
      title: `NCR Raised: ${ncr.ncrNumber}`,
      message: `${ncr.title} (${ncr.trade}, ${ncr.severity}) requires CAPA.`,
      link: `/projects/${projectId}?tab=quality`,
      auditActivity: `Raised NCR ${ncr.ncrNumber}: ${ncr.title}`,
      payload: ncr,
    });
    res.status(201).json(ncr);
  } catch (err: any) {
    console.error("POST /quality/ncr error:", err);
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/quality/ncr/:id - Update status / CAPA
router.patch(
  "/quality/ncr/:id",
  authenticateUser,
  requireRole(["admin", "qa_engineer", "engineer", "project_manager"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid NCR id" });
      return;
    }
    const [existing] = await db.select().from(nonConformanceReportsTable).where(eq(nonConformanceReportsTable.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: "NCR not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

    const user = (req as any).user;
    const { status, rootCauseAnalysis, correctiveAction, costImpact, attributedTo } = req.body ?? {};
    if (status && !["open", "capa_submitted", "rectified", "verified", "closed"].includes(status)) {
      res.status(400).json({ error: "Invalid NCR status. Allowed: open, capa_submitted, rectified, verified, closed" });
      return;
    }
    if (status && !assertTransition(res, existing.status, ["open", "capa_submitted", "rectified", "verified"], "update NCR status", user?.activeRole, false)) {
      return;
    }

    const updateData: any = {};
    if (status) updateData.status = status;
    if (rootCauseAnalysis !== undefined) updateData.rootCauseAnalysis = rootCauseAnalysis;
    if (correctiveAction !== undefined) updateData.correctiveAction = correctiveAction;
    if (costImpact !== undefined) updateData.costImpact = String(costImpact);
    if (attributedTo !== undefined) updateData.attributedTo = attributedTo;

    if (status === "closed") {
      updateData.closedById = user?.id || null;
      updateData.closedAt = new Date();
    }

    if (Object.keys(updateData).length === 0) {
      res.json(existing);
      return;
    }

    const [updated] = await updateReturning(db, nonConformanceReportsTable, eq(nonConformanceReportsTable.id, id), updateData);

    await emitWorkflowEvent({
      type: "ncr_status_updated",
      projectId: updated.projectId,
      actorId: user?.id ?? null,
      targetRoles: status === "closed" ? ["project_manager", "engineer"] : ["qa_engineer", "project_manager"],
      targetUserIds: [existing.raisedById],
      entityType: "quality_ncr",
      entityId: updated.id,
      title: `NCR ${updated.status.toUpperCase()}: ${updated.ncrNumber}`,
      message: `${updated.title} moved to ${updated.status}.`,
      link: `/projects/${updated.projectId}?tab=quality`,
      auditActivity: `Updated NCR ${updated.ncrNumber} -> ${updated.status}`,
      payload: updated,
    });
    res.json(updated);
  } catch (err: any) {
    console.error("PATCH /quality/ncr/:id error:", err);
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. TOOLBOX TALKS (TBT) DAILY SAFETY BRIEFINGS
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/quality/safety-briefings
router.get("/quality/safety-briefings", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : null;
    if (!projectId) {
      res.status(400).json({ error: "projectId query param is required" });
      return;
    }
    const { ensureProjectAccess } = await import("./projects");
    if (!(await ensureProjectAccess(req, res, projectId))) return;

    const briefings = await db
      .select({
        b: safetyBriefingsTable,
        conductedByName: usersTable.name,
      })
      .from(safetyBriefingsTable)
      .leftJoin(usersTable, eq(usersTable.id, safetyBriefingsTable.conductedById))
      .where(eq(safetyBriefingsTable.projectId, projectId))
      .orderBy(desc(safetyBriefingsTable.briefingDate), desc(safetyBriefingsTable.id));

    res.json(briefings.map((x) => ({ ...x.b, conductedByName: x.conductedByName })));
  } catch (err: any) {
    console.error("GET /quality/safety-briefings error:", err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/quality/safety-briefings - 1-Tap TBT Log
router.post(
  "/quality/safety-briefings",
  authenticateUser,
  requireRole(["admin", "qa_engineer", "engineer", "supervisor", "project_manager"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const user = (req as any).user;
    const {
      projectId,
      topic = "Daily Safety & PPE Adherence",
      attendeeCount = 15,
      keyNotes,
      photoUrl,
      briefingDate = new Date().toISOString().slice(0, 10),
    } = req.body;

    if (!projectId) {
      res.status(400).json({ error: "projectId is required" });
      return;
    }

    const safeBriefingDate = toDateOnlyOrNull(briefingDate) || new Date().toISOString().slice(0, 10);

    const [briefing] = await insertReturning(db, safetyBriefingsTable, {
        projectId: Number(projectId),
        briefingDate: safeBriefingDate,
        topic,
        attendeeCount: Number(attendeeCount),
        keyNotes: keyNotes || `Toolbox talk conducted on ${topic}. Strict PPE enforcement affirmed.`,
        photoUrl: photoUrl || null,
        conductedById: user?.id || null,
        status: "conducted",
      });

    broadcastEvent("safety_briefing_conducted", briefing, { projectId: Number(projectId) });
    res.status(201).json(briefing);
  } catch (err: any) {
    console.error("POST /quality/safety-briefings error:", err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
