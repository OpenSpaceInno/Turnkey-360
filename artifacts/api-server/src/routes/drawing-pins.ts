import { Router, Request, Response } from "express";
import { eq, and, desc } from "drizzle-orm";
import { db, drawingPunchPinsTable, punchListItemsTable, documentsTable, usersTable } from "@workspace/db";
import { authenticateUser, requireRole } from "../lib/auth-middleware";
import { broadcastEvent } from "./events";
import { emitWorkflowEvent } from "../lib/workflow-events";
import { ensureProjectAccess } from "./projects";
import { requireParamId, parseFiniteNumber } from "../lib/request-helpers";
import { deleteReturning, insertReturning, updateReturning } from "../lib/db-helpers";
import { sendRouteError } from "../lib/error-handler";

const router = Router();

// GET /api/drawings/:documentId/pins - List all punch pins on a drawing document
router.get("/drawings/:documentId/pins", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const documentId = requireParamId(req, res, "documentId");
    if (documentId === null) return;

    const [doc] = await db.select().from(documentsTable).where(eq(documentsTable.id, documentId)).limit(1);
    if (doc?.projectId && !(await ensureProjectAccess(req, res, doc.projectId))) return;

    const pins = await db
      .select({
        pin: drawingPunchPinsTable,
        punch: punchListItemsTable,
        creatorName: usersTable.name,
      })
      .from(drawingPunchPinsTable)
      .leftJoin(punchListItemsTable, eq(punchListItemsTable.id, drawingPunchPinsTable.punchListItemId))
      .leftJoin(usersTable, eq(usersTable.id, drawingPunchPinsTable.createdById))
      .where(eq(drawingPunchPinsTable.documentId, documentId))
      .orderBy(desc(drawingPunchPinsTable.id));

    res.json(pins);
  } catch (err: any) {
    sendRouteError(res, err, "GET /drawings/:documentId/pins", "Unable to load drawing pins.");
  }
});

// POST /api/drawings/:documentId/pins - Drop a new pin (creates punch item if details provided, or links existing)
router.post("/drawings/:documentId/pins", authenticateUser, requireRole(["admin", "project_manager", "engineer", "qa_engineer", "supervisor"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const documentId = requireParamId(req, res, "documentId");
    if (documentId === null) return;
    const user = (req as any).user;
    const {
      projectId,
      punchListItemId,
      xPercent,
      yPercent,
      trade = "General",
      title,
      description,
      priority = "medium",
      assignedToId,
      dueDate,
    } = req.body ?? {};

    const pid = Number(projectId);
    const tenantId = Number(user?.tenantId) || 1;
    if (!Number.isInteger(pid) || pid <= 0 || xPercent === undefined || yPercent === undefined) {
      res.status(400).json({ error: "Valid projectId, xPercent, and yPercent are required" });
      return;
    }

    if (!(await ensureProjectAccess(req, res, pid))) return;

    const [doc] = await db.select().from(documentsTable).where(eq(documentsTable.id, documentId)).limit(1);
    if (doc && (Number(doc.tenantId) !== tenantId || (doc.projectId != null && Number(doc.projectId) !== pid))) {
      res.status(403).json({ error: "Drawing document does not belong to this project" });
      return;
    }

    const xNum = Number(xPercent);
    const yNum = Number(yPercent);
    if (!Number.isFinite(xNum) || !Number.isFinite(yNum) || xNum < 0 || xNum > 100 || yNum < 0 || yNum > 100) {
      res.status(400).json({ error: "xPercent and yPercent must be finite percentages between 0 and 100" });
      return;
    }

    let targetPunchId = punchListItemId ? Number(punchListItemId) : null;
    if (targetPunchId) {
      const [existingPunch] = await db.select().from(punchListItemsTable).where(eq(punchListItemsTable.id, targetPunchId)).limit(1);
      if (!existingPunch || Number(existingPunch.projectId) !== pid) {
        res.status(400).json({ error: "punchListItemId does not belong to this project" });
        return;
      }
    }

    // If no existing punch list item was selected, create a new punch list item
    if (!targetPunchId) {
      if (!title || !String(title).trim()) {
        res.status(400).json({ error: "Punch item title is required when creating a new pin" });
        return;
      }

      const [newPunch] = await insertReturning(db, punchListItemsTable, {
          tenantId,
          projectId: pid,
          title: String(title).trim(),
          description: description || `Pin drop on drawing sheet #${documentId} (${trade})`,
          category: String(trade).toLowerCase(),
          priority: priority || "medium",
          status: "open",
          assignedToId: assignedToId ? Number(assignedToId) : null,
          dueDate: dueDate || null,
          createdById: user?.id || null,
        });

      targetPunchId = newPunch.id;
    }

    // Count existing pins on this drawing to set pinNumber
    const existingPins = await db
      .select({ id: drawingPunchPinsTable.id })
      .from(drawingPunchPinsTable)
      .where(eq(drawingPunchPinsTable.documentId, documentId));

    const pinNumber = existingPins.length + 1;

    const [pin] = await insertReturning(db, drawingPunchPinsTable, {
        tenantId,
        documentId,
        punchListItemId: targetPunchId,
        projectId: pid,
        xPercent: xNum.toFixed(2),
        yPercent: yNum.toFixed(2),
        trade,
        pinNumber,
        createdById: user?.id || null,
      });

    // Query joined punch details to return complete object
    const [punch] = await db
      .select()
      .from(punchListItemsTable)
      .where(eq(punchListItemsTable.id, Number(targetPunchId)))
      .limit(1);

    await emitWorkflowEvent({
      type: "punch_pin_created",
      projectId: pid,
      actorId: user?.id ?? null,
      targetRoles: ["engineer", "qa_engineer", "project_manager"],
      entityType: "punch_pin",
      entityId: pin.id,
      title: `Drawing Snag Pin #${pinNumber} Logged`,
      message: `${punch?.title || trade} tagged on drawing #${documentId}.`,
      link: `/projects/${pid}?tab=quality`,
      auditActivity: `Pinned snag #${pinNumber} on drawing ${documentId}`,
      payload: { pin, punch, documentId, projectId: pid },
    });

    res.status(201).json({ pin, punch });
  } catch (err: any) {
    sendRouteError(res, err, "POST /drawings/:documentId/pins", "Unable to pin snag on drawing.");
  }
});

// PATCH /api/drawing-pins/:pinId - Move pin coordinates or change trade
router.patch("/drawing-pins/:pinId", authenticateUser, requireRole(["admin", "project_manager", "engineer", "qa_engineer", "supervisor"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const pinId = requireParamId(req, res, "pinId");
    if (pinId === null) return;
    const [existing] = await db.select().from(drawingPunchPinsTable).where(eq(drawingPunchPinsTable.id, pinId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: "Pin not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

    const { xPercent, yPercent, trade } = req.body;

    const updateData: any = {};
    if (xPercent !== undefined) updateData.xPercent = String(parseFiniteNumber(xPercent, 0).toFixed(2));
    if (yPercent !== undefined) updateData.yPercent = String(parseFiniteNumber(yPercent, 0).toFixed(2));
    if (trade) updateData.trade = trade;

    if (Object.keys(updateData).length === 0) {
      res.json(existing);
      return;
    }

    const [updated] = await updateReturning(db, drawingPunchPinsTable, eq(drawingPunchPinsTable.id, pinId), updateData);

    broadcastEvent("punch_pin_moved", updated, { projectId: existing.projectId, tenantId: existing.tenantId ?? 1 });
    res.json(updated);
  } catch (err: any) {
    sendRouteError(res, err, "PATCH /drawing-pins/:pinId", "Unable to move drawing pin.");
  }
});

// DELETE /api/drawing-pins/:pinId - Remove pin
router.delete("/drawing-pins/:pinId", authenticateUser, requireRole(["admin", "project_manager", "engineer", "qa_engineer"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const pinId = requireParamId(req, res, "pinId");
    if (pinId === null) return;
    const [existing] = await db.select().from(drawingPunchPinsTable).where(eq(drawingPunchPinsTable.id, pinId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: "Pin not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

    const [deleted] = await deleteReturning(db, drawingPunchPinsTable, eq(drawingPunchPinsTable.id, pinId));

    broadcastEvent("punch_pin_deleted", { pinId, projectId: existing.projectId, tenantId: existing.tenantId ?? 1 }, { projectId: existing.projectId, tenantId: existing.tenantId ?? 1 });
    res.json({ success: true, deletedPinId: pinId });
  } catch (err: any) {
    sendRouteError(res, err, "DELETE /drawing-pins/:pinId", "Unable to delete drawing pin.");
  }
});

export default router;
