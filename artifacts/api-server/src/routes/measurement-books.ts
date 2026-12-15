import { Router } from "express";
import { db } from "@workspace/db";
import { measurementBooksTable, measurementBookItemsTable, raBillsTable, tasksTable, usersTable } from "@workspace/db";
import { eq, and, desc, like } from "drizzle-orm";
import { authenticateUser, requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { ensureProjectAccess } from "./projects";
import { assertTransition, requireParamId } from "../lib/request-helpers";
import { emitWorkflowEvent } from "../lib/workflow-events";
import { sendRouteError } from "../lib/error-handler";
import { insertReturning, updateReturning } from "../lib/db-helpers";
import { formatTenantMoney } from "../lib/transforms";

const router = Router();

router.use("/measurement-books", authenticateUser, async (req, res, next) => {
  const pid = (req.query.projectId as string) || req.body?.projectId;
  if (pid && !(await ensureProjectAccess(req, res, pid))) return;
  next();
});

// Auto-generate MB number: MB-{year}-{seq3}
async function generateMbNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const [latest] = await db
    .select({ id: measurementBooksTable.id })
    .from(measurementBooksTable)
    .orderBy(desc(measurementBooksTable.id))
    .limit(1);
  const seq = (latest?.id ?? 0) + 1;
  return `MB-${year}-${String(seq).padStart(3, "0")}`;
}

// GET /api/measurement-books?projectId=&status=
router.get("/measurement-books", authenticateUser, async (req, res): Promise<void> => {
  try {
    const { projectId, status } = req.query as { projectId?: string; status?: string };
    if (!projectId) {
      res.status(400).json({ error: "projectId is required" });
      return;
    }
    const conditions: any[] = [eq(measurementBooksTable.projectId, Number(projectId))];
    if (status) conditions.push(eq(measurementBooksTable.status, status));

    const mbs = await db
      .select()
      .from(measurementBooksTable)
      .where(and(...conditions))
      .orderBy(desc(measurementBooksTable.createdAt));

    // Fetch items for each MB
    const result = await Promise.all(
      mbs.map(async (mb) => {
        const items = await db
          .select()
          .from(measurementBookItemsTable)
          .where(eq(measurementBookItemsTable.mbId, mb.id))
          .orderBy(measurementBookItemsTable.sortOrder);
        return { ...mb, items };
      })
    );

    res.json(result);
  } catch (err: any) {
    sendRouteError(res, err, "GET /measurement-books", "Unable to load measurement books.");
  }
});

// POST /api/measurement-books
router.post(
  "/measurement-books",
  authenticateUser,
  requireRole(["admin", "subcontractor", "engineer", "project_manager"]),
  async (req, res): Promise<void> => {
  try {
    const { projectId, subcontractorId, items = [], raBillId } = req.body;
    const date = req.body.date || new Date().toISOString().slice(0, 10);
    if (!projectId || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: "projectId and at least one item are required" });
      return;
    }

    const mbNumber = await generateMbNumber();
    const user = (req as any).user;
    const tenantId = Number(user?.tenantId) || 1;

    const [mb] = await insertReturning(db, measurementBooksTable, {
        tenantId,
        projectId: Number(projectId),
        subcontractorId: subcontractorId ? Number(subcontractorId) : user?.id ?? null,
        mbNumber,
        date,
        status: "draft",
        raBillId: raBillId ? Number(raBillId) : null,
        createdById: user?.id ?? null,
      });

    // Insert items with calculated qty
    if (items.length > 0) {
      const itemRows = items.map((item: any, idx: number) => {
        const nos = Number.isFinite(Number(item.nos ?? 1)) ? Number(item.nos ?? 1) : 1;
        const length = Number.isFinite(Number(item.length ?? 1)) ? Number(item.length ?? 1) : 1;
        const breadth = Number.isFinite(Number(item.breadth ?? 1)) ? Number(item.breadth ?? 1) : 1;
        const depth = Number.isFinite(Number(item.depth ?? 1)) ? Number(item.depth ?? 1) : 1;
        const calculatedQty = nos * length * breadth * depth;
        return {
          mbId: mb.id,
          boqItemId: item.boqItemId ? Number(item.boqItemId) : null,
          taskId: item.taskId ? Number(item.taskId) : null,
          description: item.description,
          locationTag: item.locationTag ?? null,
          nos: String(nos),
          length: item.length != null ? String(item.length) : null,
          breadth: item.breadth != null ? String(item.breadth) : null,
          depth: item.depth != null ? String(item.depth) : null,
          calculatedQty: String(calculatedQty),
          unit: item.unit,
          isDeduction: item.isDeduction === true,
          previousQty: "0",
          sortOrder: idx,
        };
      });
      await db.insert(measurementBookItemsTable).values(itemRows);
    }

    const insertedItems = await db
      .select()
      .from(measurementBookItemsTable)
      .where(eq(measurementBookItemsTable.mbId, mb.id));

    await emitWorkflowEvent({
      type: "mb_updated",
      projectId: Number(projectId),
      actorId: user?.id ?? null,
      targetRoles: ["engineer", "project_manager", "accountant"],
      entityType: "measurement_book",
      entityId: mb.id,
      auditActivity: `Created Measurement Book ${mbNumber}`,
      payload: { id: mb.id, mbNumber, status: mb.status },
    });

    res.status(201).json({ ...mb, items: insertedItems });
  } catch (err: any) {
    sendRouteError(res, err, "POST /measurement-books", "Unable to create measurement book.");
  }
});

// POST /api/measurement-books/:id/submit
router.post(
  "/measurement-books/:id/submit",
  authenticateUser,
  requireRole(["admin", "subcontractor", "engineer", "project_manager"]),
  async (req, res): Promise<void> => {
  try {
    const id = requireParamId(req, res);
    if (!id) return;
    const [existing] = await db.select().from(measurementBooksTable).where(eq(measurementBooksTable.id, id)).limit(1);
    if (!existing) { res.status(404).json({ error: "MB not found" }); return; }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

    const user = await resolveRequestUser(req);
    if (!assertTransition(res, existing.status, ["draft"], "submit measurement book", user?.activeRole)) return;

    const [mb] = await updateReturning(db, measurementBooksTable, eq(measurementBooksTable.id, id), { status: "submitted", submittedAt: new Date() });

    await emitWorkflowEvent({
      type: "mb_updated",
      projectId: mb.projectId,
      actorId: user?.id ?? null,
      targetRoles: ["engineer", "qa_engineer", "project_manager"],
      entityType: "measurement_book",
      entityId: mb.id,
      title: `Measurement Book Submitted: ${mb.mbNumber}`,
      message: `${mb.mbNumber} submitted for site quantity verification.`,
      link: `/projects/${mb.projectId}?tab=commercial-billing`,
      auditActivity: `Submitted Measurement Book ${mb.mbNumber}`,
      payload: { status: mb.status, mbNumber: mb.mbNumber },
    });

    res.json(mb);
  } catch (err: any) {
    console.error("POST /measurement-books/:id/submit:", err);
    res.status(500).json({ error: "Failed to submit MB" });
  }
});

// POST /api/measurement-books/:id/verify
router.post(
  "/measurement-books/:id/verify",
  authenticateUser,
  requireRole(["admin", "engineer", "qa_engineer", "project_manager"]),
  async (req, res): Promise<void> => {
  try {
    const id = requireParamId(req, res);
    if (!id) return;
    const [existing] = await db.select().from(measurementBooksTable).where(eq(measurementBooksTable.id, id)).limit(1);
    if (!existing) { res.status(404).json({ error: "MB not found" }); return; }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

    const user = await resolveRequestUser(req);
    if (!assertTransition(res, existing.status, ["submitted"], "verify measurement book", user?.activeRole)) return;

    const { itemVerifications = [] } = req.body;

    // Update verified qty on each item strictly scoped to this MB
    for (const v of itemVerifications as Array<{ itemId: number; verifiedQty: string }>) {
      const itemId = Number(v.itemId);
      if (!Number.isInteger(itemId) || itemId <= 0) continue;
      await db
        .update(measurementBookItemsTable)
        .set({ verifiedQty: String(v.verifiedQty) })
        .where(and(eq(measurementBookItemsTable.id, itemId), eq(measurementBookItemsTable.mbId, id)));
    }

    const [mb] = await updateReturning(db, measurementBooksTable, eq(measurementBooksTable.id, id), { status: "verified", verifiedById: user?.id ?? null, verifiedAt: new Date() });

    await emitWorkflowEvent({
      type: "mb_updated",
      projectId: mb.projectId,
      actorId: user?.id ?? null,
      targetRoles: ["project_manager", "accountant"],
      targetUserIds: [existing.subcontractorId, existing.createdById],
      entityType: "measurement_book",
      entityId: mb.id,
      title: `Measurement Book Verified: ${mb.mbNumber}`,
      message: `${mb.mbNumber} quantities verified on site and ready for PM certification.`,
      link: `/projects/${mb.projectId}?tab=commercial-billing`,
      auditActivity: `Verified Measurement Book ${mb.mbNumber}`,
      payload: { status: mb.status, mbNumber: mb.mbNumber },
    });

    res.json(mb);
  } catch (err: any) {
    console.error("POST /measurement-books/:id/verify:", err);
    res.status(500).json({ error: "Failed to verify MB" });
  }
});

// POST /api/measurement-books/:id/certify
router.post(
  "/measurement-books/:id/certify",
  authenticateUser,
  requireRole(["admin", "project_manager", "accountant"]),
  async (req, res): Promise<void> => {
  try {
    const id = requireParamId(req, res);
    if (!id) return;
    const [existing] = await db.select().from(measurementBooksTable).where(eq(measurementBooksTable.id, id)).limit(1);
    if (!existing) { res.status(404).json({ error: "MB not found" }); return; }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

    const user = await resolveRequestUser(req);
    if (!assertTransition(res, existing.status, ["verified"], "certify measurement book", user?.activeRole)) return;

    const { raBillId } = req.body;
    const updateData: any = { status: "certified" };
    if (raBillId) updateData.raBillId = Number(raBillId);

    const [mb] = await updateReturning(db, measurementBooksTable, eq(measurementBooksTable.id, id), updateData);

    await emitWorkflowEvent({
      type: "mb_updated",
      projectId: mb.projectId,
      actorId: user?.id ?? null,
      targetRoles: ["accountant"],
      targetUserIds: [existing.subcontractorId, existing.createdById],
      entityType: "measurement_book",
      entityId: mb.id,
      title: `Measurement Book Certified: ${mb.mbNumber}`,
      message: `${mb.mbNumber} certified for progressive billing.`,
      link: `/projects/${mb.projectId}?tab=commercial-billing`,
      auditActivity: `Certified Measurement Book ${mb.mbNumber}`,
      payload: { status: mb.status, mbNumber: mb.mbNumber, raBillId: mb.raBillId },
    });

    res.json(mb);
  } catch (err: any) {
    console.error("POST /measurement-books/:id/certify:", err);
    res.status(500).json({ error: "Failed to certify MB" });
  }
});

// POST /api/measurement-books/:id/convert-to-ra-bill
router.post(
  "/measurement-books/:id/convert-to-ra-bill",
  authenticateUser,
  requireRole(["admin", "project_manager", "accountant"]),
  async (req, res): Promise<void> => {
    try {
      const id = requireParamId(req, res);
      if (!id) return;
      const [existing] = await db.select().from(measurementBooksTable).where(eq(measurementBooksTable.id, id)).limit(1);
      if (!existing) { res.status(404).json({ error: "MB not found" }); return; }
      if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

      const user = await resolveRequestUser(req);
      if (!assertTransition(res, existing.status, ["verified", "certified"], "convert MB to RA Bill", user?.activeRole)) return;

      if (existing.raBillId) {
        const [linkedBill] = await db.select().from(raBillsTable).where(eq(raBillsTable.id, existing.raBillId)).limit(1);
        if (linkedBill) {
          res.json({ mb: existing, raBill: linkedBill, alreadyConverted: true });
          return;
        }
      }

      const items = await db.select().from(measurementBookItemsTable).where(eq(measurementBookItemsTable.mbId, id));
      const { grossAmount: bodyAmount, milestone, retentionPercent = 5 } = req.body ?? {};
      const computedQtySum = items.reduce((sum, item) => {
        const q = Number(item.verifiedQty || item.calculatedQty || 0);
        return sum + (item.isDeduction ? -q : q);
      }, 0);
      const gross = Number(bodyAmount) > 0 ? Number(bodyAmount) : Math.max(0, computedQtySum * 100);
      if (gross <= 0) {
        res.status(400).json({ error: "Positive grossAmount is required to generate an RA Bill from this MB" });
        return;
      }

      const retPct = Number(retentionPercent);
      const retAmt = (gross * retPct) / 100;
      const netBillable = Math.max(0, gross - retAmt);

      const [latestBill] = await db
        .select({ id: raBillsTable.id })
        .from(raBillsTable)
        .orderBy(desc(raBillsTable.id))
        .limit(1);
      const billNumber = `RA-${existing.projectId}-${String((latestBill?.id ?? 0) + 1).padStart(3, "0")}`;

      const result = await db.transaction(async (tx: any) => {
        const [bill] = await insertReturning(tx, raBillsTable, {
            tenantId: Number(user?.tenantId) || 1,
            projectId: existing.projectId,
            billNumber,
            milestone: milestone || `Certified Measurement Sheet ${existing.mbNumber}`,
            description: `Generated from Measurement Book ${existing.mbNumber} (${items.length} measured line items)`,
            grossAmount: String(gross),
            retentionPercent: String(retPct),
            retentionAmount: String(retAmt),
            advanceDeduction: "0",
            netBillableAmount: String(netBillable),
            amount: String(netBillable),
            status: "submitted",
            submittedById: user?.id ?? null,
            submittedAt: new Date(),
            createdById: user?.id ?? null,
          });

        const [updatedMb] = await updateReturning(tx, measurementBooksTable, eq(measurementBooksTable.id, id), { status: "certified", raBillId: bill.id });

        return { mb: updatedMb, raBill: bill };
      });

      const grossStr = await formatTenantMoney(gross, Number(user?.tenantId) || 1);
      await emitWorkflowEvent({
        type: "ra_bill_updated",
        projectId: existing.projectId,
        actorId: user?.id ?? null,
        targetRoles: ["project_manager", "accountant"],
        targetUserIds: [existing.subcontractorId],
        entityType: "ra_bill",
        entityId: result.raBill.id,
        title: `RA Bill Rolled Up from ${existing.mbNumber}: ${result.raBill.billNumber}`,
        message: `${result.raBill.billNumber} (${grossStr}) created from certified measurement book.`,
        link: `/finance/ar`,
        auditActivity: `Converted ${existing.mbNumber} into RA Bill ${result.raBill.billNumber}`,
        payload: { status: result.raBill.status, billNumber: result.raBill.billNumber, mbId: id },
      });

      res.status(201).json(result);
    } catch (err: any) {
      console.error("POST /measurement-books/:id/convert-to-ra-bill:", err);
      res.status(500).json({ error: "Failed to convert MB to RA Bill" });
    }
  },
);

export default router;
