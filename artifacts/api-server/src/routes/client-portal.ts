import { Router, Request, Response } from "express";
import { eq, and, desc, sql } from "drizzle-orm";
import {
  db,
  projectsTable,
  tasksTable,
  raBillsTable,
  invoicesTable,
  communicationsTable,
  punchListItemsTable,
  variationOrdersTable,
  clientMaterialApprovalsTable,
  clientHandoverItemsTable,
  clientRfisTable,
  clientDlpDefectsTable,
  budgetItemsTable,
  usersTable,
} from "@workspace/db";
import { authenticateUser, requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { broadcastEvent } from "./events";
import { ensureProjectAccess } from "./projects";
import { assertTransition, parsePositiveIntId, requireParamId, toDateOnlyOrNull } from "../lib/request-helpers";
import { emitWorkflowEvent } from "../lib/workflow-events";
import { insertReturning, updateReturning } from "../lib/db-helpers";
import { formatTenantMoney } from "../lib/transforms";

const router = Router();

router.use("/client-portal", authenticateUser, async (req, res, next) => {
  const pid = (req.query.projectId as string) || req.body?.projectId;
  if (pid && !(await ensureProjectAccess(req, res, pid))) return;
  next();
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. CLIENT TRANSPARENCY DASHBOARD (COMMERCIAL-MASKED)
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/client-portal/dashboard?projectId=...
router.get("/client-portal/dashboard", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;
    if (!projectId) {
      res.status(400).json({ error: "projectId is required" });
      return;
    }
    const { resolveRequestUser } = await import("../lib/auth-middleware");
    const me = await resolveRequestUser(req);

    const [project] = await db
      .select()
      .from(projectsTable)
      .where(eq(projectsTable.id, projectId))
      .limit(1);

    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    if (Number(project.tenantId) !== Number(me.tenantId || 1)) {
      res.status(403).json({ error: "Cross-tenant access denied" });
      return;
    }

    // Tasks & completion calculation
    const tasks = await db
      .select()
      .from(tasksTable)
      .where(eq(tasksTable.projectId, projectId));

    const totalTasks = tasks.length;
    const completedTasks = tasks.filter((t) => t.status === "completed").length;
    const overallProgressPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    // Milestone tasks (high/urgent priority or parent milestone tasks)
    const milestones = tasks
      .filter((t) => !t.parentTaskId || t.priority === "high" || t.priority === "urgent")
      .slice(0, 6)
      .map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        progress: t.progress,
        targetDate: t.endDate,
      }));

    // Commercial Masking: Client contract value & progressive billing
    // Note: NEVER expose internal cost budgets, buy rates, or profit margins to clients!
    const contractValue = Number(project.contractValue || project.budget || 0);

    // Variation orders approved
    const approvedVos = await db
      .select()
      .from(variationOrdersTable)
      .where(
        and(
          eq(variationOrdersTable.projectId, projectId),
          eq(variationOrdersTable.status, "client_approved")
        )
      );

    const approvedVariationsValue = approvedVos.reduce((sum, v) => sum + Number(v.totalAmount || 0), 0);
    const revisedContractValue = contractValue + approvedVariationsValue;

    // Certified RA Bills
    const raBills = await db
      .select()
      .from(raBillsTable)
      .where(eq(raBillsTable.projectId, projectId));

    const certifiedBilled = raBills
      .filter((b) =>
        ["approved", "pm_approved", "client_approved", "invoiced", "paid", "certified"].includes(b.status)
      )
      .reduce((sum, b) => sum + Number(b.netBillableAmount || b.grossAmount || 0), 0);

    // Client Invoices & collections
    const invoices = await db
      .select()
      .from(invoicesTable)
      .where(eq(invoicesTable.projectId, projectId));

    const totalInvoiced = invoices.reduce((sum, i) => sum + Number(i.totalWithTax || i.amount || 0), 0);
    const totalCollected = invoices
      .filter((i) => ["paid", "settled", "reconciled", "closed"].includes(i.status))
      .reduce((sum, i) => sum + Number(i.netReceivedAmount || i.totalWithTax || i.amount || 0), 0);
    const balanceReceivable = Math.max(0, totalInvoiced - totalCollected);

    // Curated site photos from DPR communications
    const dprCommunications = await db
      .select({
        c: communicationsTable,
        author: usersTable.name,
      })
      .from(communicationsTable)
      .leftJoin(usersTable, eq(usersTable.id, communicationsTable.createdById))
      .where(
        and(
          eq(communicationsTable.projectId, projectId),
          eq(communicationsTable.communicationType, "dpr")
        )
      )
      .orderBy(desc(communicationsTable.id))
      .limit(8);

    const sitePhotoGallery: any[] = [];
    for (const dpr of dprCommunications) {
      const contentText = dpr.c.content || "";
      const match = contentText.match(/\[(?:DPR_META|dpr_meta)\]([\s\S]*?)\[\/(?:DPR_META|dpr_meta)\]/);
      if (match && match[1]) {
        try {
          const meta = JSON.parse(match[1].trim());
          if (Array.isArray(meta.photos) && meta.photos.length > 0) {
            for (const p of meta.photos) {
              sitePhotoGallery.push({
                photoUrl: p.url || p,
                caption: p.caption || (meta.workExecuted || meta.workCompleted)?.slice(0, 80) || "Site Progress",
                date: dpr.c.createdAt,
                author: dpr.author || "Site Engineer",
              });
            }
          }
        } catch {}
      }
    }

    // Site photo gallery comes strictly from uploaded DPR photos (no fake placeholder URLs)

    // Snags & Quality summary
    const snags = await db
      .select()
      .from(punchListItemsTable)
      .where(eq(punchListItemsTable.projectId, projectId));

    const totalSnags = snags.length;
    const closedSnags = snags.filter((s) => s.status === "closed" || s.status === "resolved").length;
    const openSnags = totalSnags - closedSnags;

    res.json({
      project: {
        id: project.id,
        name: project.name,
        clientName: project.clientName,
        location: project.location,
        startDate: project.startDate,
        endDate: project.endDate,
        stage: project.status,
        overallProgressPercent,
      },
      commercialSummary: {
        originalContractValue: contractValue,
        approvedVariationsValue,
        revisedContractValue,
        certifiedBilled,
        totalInvoiced,
        totalCollected,
        balanceReceivable,
        collectionPercentage: totalInvoiced > 0 ? Math.round((totalCollected / totalInvoiced) * 100) : 0,
      },
      milestones,
      openInvoices: invoices
        .filter((i) => !["paid", "settled", "reconciled", "closed"].includes(String(i.status || "")))
        .map((i) => ({
          id: i.id,
          invoiceNumber: i.invoiceNumber,
          raBillId: i.raBillId,
          totalWithTax: Number(i.totalWithTax || i.amount || 0),
          status: i.status,
        })),
      openRaBills: raBills
        .filter((b) => ["approved", "pm_approved", "client_approved", "invoiced"].includes(String(b.status || "")))
        .map((b) => ({
          id: b.id,
          billNumber: b.billNumber,
          milestone: b.milestone,
          netBillableAmount: Number(b.netBillableAmount || b.amount || 0),
          status: b.status,
        })),
      snags: {
        total: totalSnags,
        open: openSnags,
        closed: closedSnags,
        resolutionRatePercent: totalSnags > 0 ? Math.round((closedSnags / totalSnags) * 100) : 100,
      },
      sitePhotoGallery: sitePhotoGallery.slice(0, 12),
    });
  } catch (err: any) {
    console.error("GET /client-portal/dashboard error:", err);
    res.status(500).json({ error: "Failed to assemble client portal dossier" });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. MATERIAL FINISH SELECTION & CLIENT SIGN-OFF
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/client-portal/materials?projectId=...
router.get("/client-portal/materials", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;
    if (!projectId) {
      res.status(400).json({ error: "projectId is required" });
      return;
    }

    const items = await db
      .select()
      .from(clientMaterialApprovalsTable)
      .where(eq(clientMaterialApprovalsTable.projectId, projectId))
      .orderBy(desc(clientMaterialApprovalsTable.id));

    res.json(items);
  } catch (err: any) {
    console.error("GET /client-portal/materials error:", err);
    res.status(500).json({ error: "Failed to fetch material finish approvals" });
  }
});

// POST /api/client-portal/materials - Submit a sample specification for client approval
router.post(
  "/client-portal/materials",
  authenticateUser,
  requireRole(["admin", "project_manager", "engineer", "qa_engineer"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const user = (req as any).user;
    const {
      projectId,
      category = "flooring",
      itemDescription,
      brandSpecification,
      samplePhotoUrl,
      locationTag,
    } = req.body;

    if (!projectId || !itemDescription || !brandSpecification) {
      res.status(400).json({ error: "projectId, itemDescription, and brandSpecification are required" });
      return;
    }

    const [created] = await insertReturning(db, clientMaterialApprovalsTable, {
        tenantId: Number(user?.tenantId) || 1,
        projectId: Number(projectId),
        category: category.toLowerCase(),
        itemDescription: itemDescription.trim(),
        brandSpecification: brandSpecification.trim(),
        samplePhotoUrl: samplePhotoUrl || null,
        locationTag: locationTag || null,
        clientStatus: "pending",
        submittedById: user?.id || null,
      });

    broadcastEvent("client_material_submitted", created, { projectId: Number(projectId) });
    await emitWorkflowEvent({
      type: "client_material_submitted",
      projectId: Number(projectId),
      actorId: user?.id ?? null,
      targetRoles: ["viewer"],
      entityType: "client_material",
      entityId: created.id,
      title: `Finish Sample Submitted: ${created.itemDescription}`,
      message: `${created.brandSpecification} submitted for client sign-off.`,
      link: `/projects/${projectId}?tab=client-portal`,
      auditActivity: `Submitted material finish sample #${created.id}`,
      payload: created,
    });
    res.status(201).json(created);
  } catch (err: any) {
    console.error("POST /client-portal/materials error:", err);
    res.status(500).json({ error: err.message || "Failed to submit material sample" });
  }
});

// PATCH /api/client-portal/materials/:id/action - Client action (approve, reject, sample_requested)
router.patch(
  "/client-portal/materials/:id/action",
  authenticateUser,
  requireRole(["admin", "viewer"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid material approval id" });
      return;
    }
    const [existing] = await db
      .select()
      .from(clientMaterialApprovalsTable)
      .where(eq(clientMaterialApprovalsTable.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: "Material approval item not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

    const { action, remarks } = req.body; // action: "approved" | "rejected" | "sample_requested"

    if (!["approved", "rejected", "sample_requested"].includes(action)) {
      res.status(400).json({ error: "Invalid action. Must be 'approved', 'rejected', or 'sample_requested'" });
      return;
    }

    const [updated] = await updateReturning(db, clientMaterialApprovalsTable, eq(clientMaterialApprovalsTable.id, id), {
        clientStatus: action,
        clientRemarks: remarks || null,
        clientActionAt: new Date(),
      });

    broadcastEvent("client_material_actioned", updated, { projectId: updated.projectId });
    await emitWorkflowEvent({
      type: "client_material_actioned",
      projectId: updated.projectId,
      actorId: (req as any).user?.id ?? null,
      targetRoles: ["project_manager", "engineer"],
      targetUserIds: [existing.submittedById],
      entityType: "client_material",
      entityId: updated.id,
      title: `Finish ${action.toUpperCase()}: ${updated.itemDescription}`,
      message: `Client marked "${updated.itemDescription}" as ${action.replace(/_/g, " ")}.`,
      link: `/projects/${updated.projectId}?tab=client-portal`,
      auditActivity: `Client action '${action}' on finish sample #${updated.id}`,
      payload: updated,
    });
    res.json(updated);
  } catch (err: any) {
    console.error("PATCH /client-portal/materials/:id/action error:", err);
    res.status(500).json({ error: err.message || "Failed to update material approval action" });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. DIGITAL HANDOVER DOSSIER
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/client-portal/handover?projectId=...
router.get("/client-portal/handover", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;
    if (!projectId) {
      res.status(400).json({ error: "projectId is required" });
      return;
    }

    const items = await db
      .select()
      .from(clientHandoverItemsTable)
      .where(eq(clientHandoverItemsTable.projectId, projectId))
      .orderBy(clientHandoverItemsTable.category, desc(clientHandoverItemsTable.id));

    res.json(items);
  } catch (err: any) {
    console.error("GET /client-portal/handover error:", err);
    res.status(500).json({ error: "Failed to fetch handover dossier" });
  }
});

// POST /api/client-portal/handover - Add document to handover set
router.post(
  "/client-portal/handover",
  authenticateUser,
  requireRole(["admin", "project_manager", "engineer", "qa_engineer"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      projectId,
      category = "warranty_cert",
      title,
      documentUrl,
      vendorName,
      warrantyPeriodYears,
      verified = true,
    } = req.body;

    if (!projectId || !title || !documentUrl) {
      res.status(400).json({ error: "projectId, title, and documentUrl are required" });
      return;
    }

    const user = await resolveRequestUser(req);
    const [created] = await insertReturning(db, clientHandoverItemsTable, {
        tenantId: Number(user?.tenantId) || 1,
        projectId: Number(projectId),
        category,
        title: title.trim(),
        documentUrl,
        vendorName: vendorName || null,
        warrantyPeriodYears: warrantyPeriodYears ? String(warrantyPeriodYears) : null,
        verified: verified === true,
      });

    res.status(201).json(created);
  } catch (err: any) {
    console.error("POST /client-portal/handover error:", err);
    res.status(500).json({ error: err.message || "Failed to add handover document" });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. CLIENT REQUESTS FOR INFORMATION (RFI) CHANNEL (Sprint 5)
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/client-portal/rfis?projectId=...
router.get("/client-portal/rfis", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;
    if (!projectId) {
      res.status(400).json({ error: "projectId is required" });
      return;
    }

    let items = await db
      .select({
        rfi: clientRfisTable,
        responderName: usersTable.name,
      })
      .from(clientRfisTable)
      .leftJoin(usersTable, eq(usersTable.id, clientRfisTable.respondedById))
      .where(eq(clientRfisTable.projectId, projectId))
      .orderBy(desc(clientRfisTable.id));

    res.json(items.map((i) => ({ ...i.rfi, responderName: i.responderName || "Lead Project Architect" })));
  } catch (err: any) {
    console.error("GET /client-portal/rfis error:", err);
    res.status(500).json({ error: "Failed to fetch client RFIs" });
  }
});

// POST /api/client-portal/rfis - Submit client query
router.post(
  "/client-portal/rfis",
  authenticateUser,
  requireRole(["admin", "viewer", "project_manager", "engineer", "qa_engineer"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await resolveRequestUser(req);
    const {
      projectId,
      subject,
      category = "general",
      question,
      proposedSolution,
      drawingReference,
      clientContactName,
      clientContactEmail,
      priority = "medium",
      dueDate,
    } = req.body;

    if (!projectId || !subject || !question) {
      res.status(400).json({ error: "projectId, subject, and question are required" });
      return;
    }

    const [latestRfi] = await db
      .select({ id: clientRfisTable.id })
      .from(clientRfisTable)
      .orderBy(desc(clientRfisTable.id))
      .limit(1);
    const rfiNumber = `RFI-CLI-${new Date().getFullYear()}-${String((latestRfi?.id ?? 0) + 1).padStart(3, "0")}`;

    const [created] = await insertReturning(db, clientRfisTable, {
        tenantId: Number(user?.tenantId) || 1,
        projectId: Number(projectId),
        rfiNumber,
        subject: subject.trim(),
        category,
        question: question.trim(),
        proposedSolution: proposedSolution || null,
        drawingReference: drawingReference || null,
        clientContactName: clientContactName || "Client Representative",
        clientContactEmail: clientContactEmail || null,
        priority,
        dueDate: dueDate || null,
        status: "submitted",
        submittedById: user?.id ?? null,
      });

    await emitWorkflowEvent({
      type: "client_rfi_submitted",
      projectId: created.projectId,
      actorId: user?.id ?? null,
      targetRoles: ["project_manager", "engineer", "qa_engineer"],
      entityType: "client_rfi",
      entityId: created.id,
      title: `Client RFI Logged: ${created.rfiNumber}`,
      message: `${created.subject} requires technical response.`,
      link: `/projects/${created.projectId}?tab=client-portal`,
      auditActivity: `Submitted Client RFI ${created.rfiNumber}`,
      payload: created,
    });
    res.status(201).json(created);
  } catch (err: any) {
    console.error("POST /client-portal/rfis error:", err);
    res.status(500).json({ error: err.message || "Failed to submit client RFI" });
  }
});

// PATCH /api/client-portal/rfis/:id/respond - Contractor responds
router.patch(
  "/client-portal/rfis/:id/respond",
  authenticateUser,
  requireRole(["admin", "project_manager", "engineer", "qa_engineer"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const user = (req as any).user;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid RFI id" });
      return;
    }
    const [existing] = await db.select().from(clientRfisTable).where(eq(clientRfisTable.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: "Client RFI not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

    const { response, status = "responded" } = req.body ?? {};
    if (!["open", "in_review", "responded", "closed"].includes(status)) {
      res.status(400).json({ error: "Invalid RFI status. Allowed: open, in_review, responded, closed" });
      return;
    }
    if (!assertTransition(res, existing.status, ["submitted", "open", "in_review", "responded"], "respond to client RFI", user?.activeRole)) {
      return;
    }

    if (!response) {
      res.status(400).json({ error: "response text is required" });
      return;
    }

    const [updated] = await updateReturning(db, clientRfisTable, eq(clientRfisTable.id, id), {
        response: response.trim(),
        status,
        respondedById: user?.id || null,
        respondedAt: new Date(),
        closedAt: status === "closed" ? new Date() : existing.closedAt,
        updatedAt: new Date(),
      });

    if (!updated) {
      res.status(404).json({ error: "Client RFI not found" });
      return;
    }

    await emitWorkflowEvent({
      type: "client_rfi_responded",
      projectId: updated.projectId,
      actorId: user?.id ?? null,
      targetRoles: ["viewer", "project_manager"],
      targetUserIds: [existing.submittedById],
      entityType: "client_rfi",
      entityId: updated.id,
      title: `RFI Responded: ${updated.rfiNumber}`,
      message: `${updated.subject} answered by ${user?.name || "Engineering Team"}.`,
      link: `/projects/${updated.projectId}?tab=client-portal`,
      auditActivity: `Responded to Client RFI ${updated.rfiNumber}`,
      payload: updated,
    });
    res.json(updated);
  } catch (err: any) {
    console.error("PATCH /client-portal/rfis/:id/respond error:", err);
    res.status(500).json({ error: "Failed to respond to client RFI" });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. CLIENT DEFECT LIABILITY PERIOD (DLP) SNAGGING (Sprint 5)
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/client-portal/dlp-defects?projectId=...
router.get("/client-portal/dlp-defects", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;
    if (!projectId) {
      res.status(400).json({ error: "projectId is required" });
      return;
    }

    const items = await db
      .select()
      .from(clientDlpDefectsTable)
      .where(eq(clientDlpDefectsTable.projectId, projectId))
      .orderBy(desc(clientDlpDefectsTable.id));

    res.json(items);
  } catch (err: any) {
    console.error("GET /client-portal/dlp-defects error:", err);
    res.status(500).json({ error: "Failed to fetch DLP defects" });
  }
});

// POST /api/client-portal/dlp-defects - Client logs warranty snag
router.post(
  "/client-portal/dlp-defects",
  authenticateUser,
  requireRole(["admin", "viewer", "project_manager", "qa_engineer"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      projectId,
      title,
      location,
      trade = "Finishes",
      description,
      photoUrl,
      severity = "minor",
      assignedToId,
      reportedByClientName,
    } = req.body;

    if (!projectId || !title || !location || !description) {
      res.status(400).json({ error: "projectId, title, location, and description are required" });
      return;
    }

    const [latestDef] = await db
      .select({ id: clientDlpDefectsTable.id })
      .from(clientDlpDefectsTable)
      .orderBy(desc(clientDlpDefectsTable.id))
      .limit(1);
    const defectNumber = `DEF-${new Date().getFullYear()}-${String((latestDef?.id ?? 0) + 1).padStart(3, "0")}`;

    const user = await resolveRequestUser(req);
    const [created] = await insertReturning(db, clientDlpDefectsTable, {
        tenantId: Number(user?.tenantId) || 1,
        projectId: Number(projectId),
        defectNumber,
        title: title.trim(),
        location: location.trim(),
        trade,
        description: description.trim(),
        photoUrl: photoUrl || null,
        severity,
        assignedToId: assignedToId ? Number(assignedToId) : null,
        reportedByClientName: reportedByClientName || user?.name || "Client Facilities Lead",
        reportedDate: new Date().toISOString().slice(0, 10),
        status: "reported",
      });

    await emitWorkflowEvent({
      type: "client_defect_logged",
      projectId: created.projectId,
      actorId: user?.id ?? null,
      targetRoles: ["project_manager", "qa_engineer", "engineer"],
      entityType: "client_dlp_defect",
      entityId: created.id,
      title: `DLP Defect Reported: ${created.defectNumber}`,
      message: `${created.title} at ${created.location} (${created.severity}).`,
      link: `/projects/${created.projectId}?tab=client-portal`,
      auditActivity: `Logged Client DLP Defect ${created.defectNumber}`,
      payload: created,
    });
    res.status(201).json(created);
  } catch (err: any) {
    console.error("POST /client-portal/dlp-defects error:", err);
    res.status(500).json({ error: err.message || "Failed to log DLP defect" });
  }
});

// PATCH /api/client-portal/dlp-defects/:id/action - Rectify or Client Sign-Off
router.patch("/client-portal/dlp-defects/:id/action", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await resolveRequestUser(req);
    const role = user?.activeRole || "viewer";
    const id = requireParamId(req, res);
    if (!id) return;
    const [existing] = await db.select().from(clientDlpDefectsTable).where(eq(clientDlpDefectsTable.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: "DLP defect not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, existing.projectId))) return;

    const { action, rectificationNotes, rectifiedPhotoUrl } = req.body; // rectify | verify_close

    const updates: any = {
      updatedAt: new Date(),
    };

    if (action === "rectify") {
      if (!["admin", "project_manager", "engineer", "qa_engineer", "supervisor"].includes(role)) {
        res.status(403).json({ error: "Only execution or QA team members can mark DLP defects as rectified." });
        return;
      }
      if (!assertTransition(res, existing.status, ["reported", "in_progress"], "rectify DLP defect", role)) return;
      updates.status = "rectified";
      updates.rectifiedById = user?.id ?? null;
      updates.rectifiedDate = new Date().toISOString().slice(0, 10);
      updates.rectificationNotes = rectificationNotes || "Defect rectified by turnkey service technician";
      if (rectifiedPhotoUrl) updates.rectifiedPhotoUrl = rectifiedPhotoUrl;
    } else if (action === "verify_close") {
      if (!["admin", "viewer"].includes(role)) {
        res.status(403).json({ error: "Only Client Representatives or Admins can verify and close DLP defects." });
        return;
      }
      if (!assertTransition(res, existing.status, ["rectified"], "verify-close DLP defect", role)) return;
      updates.status = "verified_closed";
      updates.verifiedByClientAt = new Date();
    } else {
      res.status(400).json({ error: "Invalid action. Must be 'rectify' or 'verify_close'" });
      return;
    }

    const [updated] = await updateReturning(db, clientDlpDefectsTable, eq(clientDlpDefectsTable.id, id), updates);

    if (!updated) {
      res.status(404).json({ error: "DLP defect not found" });
      return;
    }

    await emitWorkflowEvent({
      type: "client_defect_actioned",
      projectId: updated.projectId,
      actorId: user?.id ?? null,
      targetRoles: action === "rectify" ? ["viewer"] : ["project_manager", "qa_engineer"],
      entityType: "client_dlp_defect",
      entityId: updated.id,
      title: `DLP ${action === "rectify" ? "Rectified" : "Closed"}: ${updated.defectNumber}`,
      message: `${updated.title} moved to ${updated.status}.`,
      link: `/projects/${updated.projectId}?tab=client-portal`,
      auditActivity: `DLP defect ${updated.defectNumber} -> ${updated.status}`,
      payload: updated,
    });
    res.json(updated);
  } catch (err: any) {
    console.error("PATCH /client-portal/dlp-defects/:id/action error:", err);
    res.status(500).json({ error: "Failed to update DLP defect status" });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. CLIENT VARIATION ORDER DIGITAL SIGN-OFF (Sprint 5)
// ─────────────────────────────────────────────────────────────────────────────

// PATCH /api/client-portal/variations/:id/action
router.patch(
  "/client-portal/variations/:id/action",
  authenticateUser,
  requireRole(["admin", "viewer"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await resolveRequestUser(req);
    const id = requireParamId(req, res);
    if (!id) return;
    const { action, clientName, clientRemarks } = req.body; // client_approve | client_reject

    if (!["client_approve", "client_reject"].includes(action)) {
      res.status(400).json({ error: "Invalid action. Must be 'client_approve' or 'client_reject'" });
      return;
    }

    const [vo] = await db.select().from(variationOrdersTable).where(eq(variationOrdersTable.id, id)).limit(1);
    if (!vo) {
      res.status(404).json({ error: "Variation order not found" });
      return;
    }
    if (!(await ensureProjectAccess(req, res, vo.projectId))) return;

    if (action === "client_approve" && vo.status === "client_approved") {
      res.json(vo);
      return;
    }

    if (action === "client_approve" && !assertTransition(res, vo.status, ["pm_approved"], "client-approve variation order", user?.activeRole, false)) {
      return;
    }
    if (action === "client_reject" && !assertTransition(res, vo.status, ["draft", "submitted", "pm_approved"], "client-reject variation order", user?.activeRole, false)) {
      return;
    }

    const updated = await db.transaction(async (tx: any) => {
      const updates: any = {
        clientRemarks: clientRemarks || null,
        clientApprovedByName: clientName || user?.name || "Authorized Client Signatory",
        updatedAt: new Date(),
      };

      if (action === "client_approve") {
        updates.status = "client_approved";
        updates.clientApprovedAt = new Date();

        const voAmount = Number(vo.totalAmount || 0);
        const daysExt = Number(vo.daysExtension || 0);
        await tx.insert(budgetItemsTable).values({
          tenantId: Number(user?.tenantId) || 1,
          projectId: vo.projectId,
          costCode: `VO-${vo.voNumber}`,
          description: `Variation Order: ${vo.title}`,
          budgeted: String(voAmount),
          actual: "0.00",
          committed: "0.00",
        });

        const [project] = await tx.select().from(projectsTable).where(eq(projectsTable.id, vo.projectId)).limit(1);
        if (project) {
          const projUpdate: Record<string, unknown> = {
            budget: String(Math.max(0, Number(project.budget || 0) + voAmount)),
            contractValue: String(Math.max(0, Number(project.contractValue || project.budget || 0) + voAmount)),
            approvedBudget: String(Math.max(0, Number(project.approvedBudget || project.budget || 0) + voAmount)),
            updatedAt: new Date(),
          };
          if (daysExt > 0 && project.endDate) {
            const dt = new Date(project.endDate);
            if (!Number.isNaN(dt.getTime())) {
              dt.setDate(dt.getDate() + daysExt);
              projUpdate.endDate = dt.toISOString().slice(0, 10);
            }
          }
          await tx.update(projectsTable).set(projUpdate).where(eq(projectsTable.id, vo.projectId));
        }
      } else {
        updates.status = "rejected";
        updates.rejectionReason = clientRemarks || "Client requested revision to scope specification";
      }

      const [resVo] = await updateReturning(tx, variationOrdersTable, eq(variationOrdersTable.id, id), updates);
      return resVo;
    });

    await emitWorkflowEvent({
      type: "vo_client_actioned",
      projectId: updated.projectId,
      actorId: user?.id ?? null,
      targetRoles: ["project_manager", "accountant"],
      targetUserIds: [vo.createdById],
      entityType: "variation_order",
      entityId: updated.id,
      title: `VO Client ${action === "client_approve" ? "Approved" : "Rejected"}: ${updated.voNumber}`,
      message: `${updated.title} updated to ${updated.status}.`,
      link: `/projects/${updated.projectId}?tab=variations`,
      auditActivity: `Client portal VO ${action} on ${updated.voNumber}`,
      payload: updated,
    });
    res.json(updated);
  } catch (err: any) {
    console.error("PATCH /client-portal/variations/:id/action error:", err);
    res.status(500).json({ error: "Failed to process client VO action" });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. CLIENT PAYMENT ADVICE & DIRECT IPC SETTLEMENT (Sprint 5)
// ─────────────────────────────────────────────────────────────────────────────

// POST /api/client-portal/payment-advice
router.post(
  "/client-portal/payment-advice",
  authenticateUser,
  requireRole(["admin", "viewer"]),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await resolveRequestUser(req);
    const {
      projectId,
      raBillId,
      invoiceId,
      paidAmount,
      paymentReference,
      paymentDate,
      paymentMode = "neft",
      remarks,
    } = req.body ?? {};

    if (!projectId || !paidAmount || !paymentReference) {
      res.status(400).json({ error: "projectId, paidAmount, and paymentReference are required" });
      return;
    }

    const pid = parsePositiveIntId(projectId);
    const amt = Number(paidAmount);
    if (!pid || !Number.isFinite(amt) || amt <= 0) {
      res.status(400).json({ error: "Valid projectId and positive paidAmount are required" });
      return;
    }

    let resolvedInvoiceId = invoiceId ? parsePositiveIntId(invoiceId) : null;
    let resolvedRaBillId = raBillId ? parsePositiveIntId(raBillId) : null;
    const safePayDate = toDateOnlyOrNull(paymentDate) || new Date().toISOString().slice(0, 10);
    const noteSuffix = remarks ? ` — ${String(remarks).trim()}` : "";

    // Update invoice only if strictly belonging to this project
    if (resolvedInvoiceId) {
      const [inv] = await db
        .select()
        .from(invoicesTable)
        .where(and(eq(invoicesTable.id, resolvedInvoiceId), eq(invoicesTable.projectId, pid)))
        .limit(1);
      if (!inv) {
        res.status(404).json({ error: "Linked invoice not found in this project" });
        return;
      }
      if (!resolvedRaBillId && inv.raBillId) {
        resolvedRaBillId = inv.raBillId;
      }
      await db
        .update(invoicesTable)
        .set({
          status: "paid",
          paymentReference: String(paymentReference).slice(0, 128),
          paymentDate: safePayDate,
          netReceivedAmount: String(amt),
          reconciled: true,
          reconciledAt: new Date(),
        })
        .where(and(eq(invoicesTable.id, resolvedInvoiceId), eq(invoicesTable.projectId, pid)));
    }

    // Update RA bill only if strictly belonging to this project
    if (resolvedRaBillId) {
      const [bill] = await db
        .select()
        .from(raBillsTable)
        .where(and(eq(raBillsTable.id, resolvedRaBillId), eq(raBillsTable.projectId, pid)))
        .limit(1);
      if (!bill) {
        res.status(404).json({ error: "Linked RA bill not found in this project" });
        return;
      }
      if (!resolvedInvoiceId && bill.invoiceId) {
        await db
          .update(invoicesTable)
          .set({
            status: "paid",
            paymentReference: String(paymentReference).slice(0, 128),
            paymentDate: safePayDate,
            netReceivedAmount: String(amt),
            reconciled: true,
            reconciledAt: new Date(),
          })
          .where(and(eq(invoicesTable.id, bill.invoiceId), eq(invoicesTable.projectId, pid)));
      }
      await db
        .update(raBillsTable)
        .set({
          status: "paid",
          paidAt: new Date(),
          revisionRemarks: `Settled via ${String(paymentMode).toUpperCase()} Ref: ${paymentReference}${noteSuffix}`,
        })
        .where(and(eq(raBillsTable.id, resolvedRaBillId), eq(raBillsTable.projectId, pid)));
    }

    const amtStr = await formatTenantMoney(paidAmount, Number(user?.tenantId) || 1);
    await emitWorkflowEvent({
      type: "invoice_updated",
      projectId: pid,
      actorId: user?.id ?? null,
      targetRoles: ["accountant", "project_manager"],
      entityType: "payment_advice",
      entityId: invoiceId ? Number(invoiceId) : raBillId ? Number(raBillId) : null,
      title: `Client Payment Advice Received`,
      message: `${amtStr} logged (${paymentReference}).`,
      link: `/finance/ar`,
      auditActivity: `Client payment advice ${paymentReference} (${amtStr}) on project #${pid}`,
      payload: { paymentReference, paidAmount, invoiceId, raBillId },
    });

    res.json({
      success: true,
      message: "Client payment advice successfully recorded and reconciled with progressive billing ledger",
      paymentReference,
      paidAmount,
      settlementDate: paymentDate || new Date().toISOString().slice(0, 10),
    });
  } catch (err: any) {
    console.error("POST /client-portal/payment-advice error:", err);
    res.status(500).json({ error: "Failed to record client payment advice" });
  }
});

export default router;
