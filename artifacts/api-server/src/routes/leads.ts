import { Router, type IRouter } from "express";
import { and, eq, sql, asc, desc, inArray } from "drizzle-orm";
import {
  db,
  leadsTable,
  leadActivitiesTable,
  siteVisitsTable,
  drawingsTable,
  boqsTable,
  boqItemsTable,
  negotiationsTable,
  usersTable,
  projectsTable,
  tasksTable,
  stakeholdersTable,
  budgetItemsTable,
  notificationsTable,
  auditLogsTable,
  tenantsTable,
} from "@workspace/db";
import { numKeys, num } from "../lib/transforms";
import { getCurrentUser } from "../lib/session";
import { gateInProduction, requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { emitWorkflowEvent } from "../lib/workflow-events";
import { deleteReturning, insertReturning, updateReturning } from "../lib/db-helpers";
import { parsePositiveIntId, toDateOnlyOrNull } from "../lib/request-helpers";
import { getDomainMasterData } from "../lib/domain-master-data";

const router: IRouter = Router();

const PRECON_ROLES = new Set(["admin", "sales_manager", "project_manager", "engineer"]);
const LEAD_WRITE_ROLES = new Set(["admin", "sales_manager", "project_manager"]);

router.use(["/leads", "/site-visits", "/drawings", "/boqs", "/boq-items", "/negotiations"], async (req, res, next) => {
  try {
    const me = await resolveRequestUser(req);
    const role = me?.activeRole || "viewer";
    if (!PRECON_ROLES.has(role) && !me.roles?.some((r) => PRECON_ROLES.has(r))) {
      res.status(403).json({ error: "Access denied. Pre-construction module requires admin, sales manager, PM, or engineer role." });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
});

async function ensureLeadAccess(req: any, res: any, leadId: number): Promise<boolean> {
  const me = await resolveRequestUser(req);
  const tenantId = Number(me?.tenantId) || 1;
  const role = me?.activeRole || "viewer";
  const [lead] = await db.select().from(leadsTable).where(eq(leadsTable.id, leadId)).limit(1);
  if (!lead) {
    res.status(404).json({ error: "Lead not found" });
    return false;
  }
  if (Number(lead.tenantId) !== tenantId) {
    res.status(403).json({ error: "Cross-tenant access denied for Lead." });
    return false;
  }
  if (role === "admin" || role === "super_admin" || role === "sales_manager" || role === "project_manager") return true;
  if (lead.ownerId !== me.id) {
    res.status(403).json({ error: "Access denied. You do not own this lead." });
    return false;
  }
  return true;
}

const NUMERIC_LEAD = ["budgetEstimate"] as const;
const NUMERIC_BOQ = ["subtotal", "taxTotal", "marginTotal", "grandTotal"] as const;
const NUMERIC_BOQ_ITEM = [
  "quantity",
  "unitPrice",
  "taxPercent",
  "marginPercent",
  "totalPrice",
] as const;
const NUMERIC_NEG = ["revisedAmount", "discountPercent"] as const;

const formatLead = (l: Record<string, unknown>) => numKeys(l, [...NUMERIC_LEAD]);
const formatBoq = (b: Record<string, unknown>) => numKeys(b, [...NUMERIC_BOQ]);
const formatBoqItem = (i: Record<string, unknown>) =>
  numKeys(i, [...NUMERIC_BOQ_ITEM]);
const formatNeg = (n: Record<string, unknown>) => numKeys(n, [...NUMERIC_NEG]);

const genLeadNumber = async (tenantId: number): Promise<string> => {
  const today = new Date();
  const ymd = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, "0")}${String(today.getDate()).padStart(2, "0")}`;
  const [latest] = await db
    .select({ id: leadsTable.id })
    .from(leadsTable)
    .where(eq(leadsTable.tenantId, tenantId))
    .orderBy(desc(leadsTable.id))
    .limit(1);
  const seq = String((latest?.id ?? 0) + 1).padStart(4, "0");
  return `LD-${ymd}-${seq}`;
};

const recomputeBoq = async (boqId: number) => {
  const items = await db
    .select()
    .from(boqItemsTable)
    .where(eq(boqItemsTable.boqId, boqId));
  let subtotal = 0;
  let taxTotal = 0;
  let marginTotal = 0;
  for (const i of items) {
    const q = num(i.quantity) ?? 0;
    const up = num(i.unitPrice) ?? 0;
    const tax = num(i.taxPercent) ?? 0;
    const margin = num(i.marginPercent) ?? 0;
    const base = q * up;
    const taxAmt = (base * tax) / 100;
    const marginAmt = (base * margin) / 100;
    subtotal += base;
    taxTotal += taxAmt;
    marginTotal += marginAmt;
  }
  const grandTotal = subtotal + taxTotal + marginTotal;
  await db
    .update(boqsTable)
    .set({
      subtotal: subtotal.toFixed(2),
      taxTotal: taxTotal.toFixed(2),
      marginTotal: marginTotal.toFixed(2),
      grandTotal: grandTotal.toFixed(2),
    })
    .where(eq(boqsTable.id, boqId));
};

router.get("/leads", async (req, res): Promise<void> => {
  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const role = me?.activeRole || "viewer";
  const canSeeAllLeads = role === "admin" || role === "super_admin" || role === "sales_manager" || role === "project_manager";

  const baseQuery = db
    .select({
      l: leadsTable,
      ownerName: usersTable.name,
    })
    .from(leadsTable)
    .leftJoin(usersTable, eq(usersTable.id, leadsTable.ownerId));

  const rows = canSeeAllLeads
    ? await baseQuery.where(eq(leadsTable.tenantId, Number(me?.tenantId) || 1)).orderBy(desc(leadsTable.createdAt))
    : await baseQuery.where(and(eq(leadsTable.tenantId, Number(me?.tenantId) || 1), eq(leadsTable.ownerId, me.id))).orderBy(desc(leadsTable.createdAt));
  res.json(rows.map((r) => ({ ...formatLead(r.l), ownerName: r.ownerName })));
});

router.get("/leads/summary", async (req, res): Promise<void> => {
  const me = req.user || (await getCurrentUser(req.headers["x-user-id"] as string));
  const tenantId = Number(me?.tenantId) || 1;
  const role = me?.activeRole || "viewer";
  const canSeeAllLeads = role === "admin" || role === "super_admin" || role === "sales_manager" || role === "project_manager";

  const [totals] = canSeeAllLeads
    ? await db
        .select({
          total: sql<number>`CAST(COUNT(*) AS SIGNED)`,
          qualified: sql<number>`CAST(COALESCE(SUM(CASE WHEN status = 'qualified' THEN 1 ELSE 0 END), 0) AS SIGNED)`,
          won: sql<number>`CAST(COALESCE(SUM(CASE WHEN status = 'won' THEN 1 ELSE 0 END), 0) AS SIGNED)`,
          pipeline: sql<string>`CAST(COALESCE(SUM(CASE WHEN status NOT IN ('lost', 'won') THEN budget_estimate ELSE 0 END), 0) AS CHAR)`,
        })
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))
    : await db
        .select({
          total: sql<number>`CAST(COUNT(*) AS SIGNED)`,
          qualified: sql<number>`CAST(COALESCE(SUM(CASE WHEN status = 'qualified' THEN 1 ELSE 0 END), 0) AS SIGNED)`,
          won: sql<number>`CAST(COALESCE(SUM(CASE WHEN status = 'won' THEN 1 ELSE 0 END), 0) AS SIGNED)`,
          pipeline: sql<string>`CAST(COALESCE(SUM(CASE WHEN status NOT IN ('lost', 'won') THEN budget_estimate ELSE 0 END), 0) AS CHAR)`,
        })
        .from(leadsTable)
        .where(and(eq(leadsTable.tenantId, tenantId), eq(leadsTable.ownerId, me.id)));

  const byStage = canSeeAllLeads
    ? await db
        .select({
          stage: leadsTable.stage,
          count: sql<number>`CAST(COUNT(*) AS SIGNED)`,
          value: sql<string>`CAST(COALESCE(SUM(budget_estimate), 0) AS CHAR)`,
        })
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))
        .groupBy(leadsTable.stage)
    : await db
        .select({
          stage: leadsTable.stage,
          count: sql<number>`CAST(COUNT(*) AS SIGNED)`,
          value: sql<string>`CAST(COALESCE(SUM(budget_estimate), 0) AS CHAR)`,
        })
        .from(leadsTable)
        .where(and(eq(leadsTable.tenantId, tenantId), eq(leadsTable.ownerId, me.id)))
        .groupBy(leadsTable.stage);

  const byStatus = canSeeAllLeads
    ? await db
        .select({
          status: leadsTable.status,
          count: sql<number>`CAST(COUNT(*) AS SIGNED)`,
        })
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))
        .groupBy(leadsTable.status)
    : await db
        .select({
          status: leadsTable.status,
          count: sql<number>`CAST(COUNT(*) AS SIGNED)`,
        })
        .from(leadsTable)
        .where(and(eq(leadsTable.tenantId, tenantId), eq(leadsTable.ownerId, me.id)))
        .groupBy(leadsTable.status);
  res.json({
    totalLeads: totals?.total ?? 0,
    pipelineValue: num(totals?.pipeline) ?? 0,
    conversionRate:
      totals && totals.total > 0 ? (totals.won / totals.total) * 100 : 0,
    qualifiedLeads: totals?.qualified ?? 0,
    byStage: byStage.map((s) => ({
      stage: s.stage,
      count: s.count,
      value: num(s.value) ?? 0,
    })),
    byStatus,
  });
});

router.get("/leads/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid lead id" }); return; }
  if (!(await ensureLeadAccess(req, res, id))) return;
  const [row] = await db
    .select({ l: leadsTable, ownerName: usersTable.name })
    .from(leadsTable)
    .leftJoin(usersTable, eq(usersTable.id, leadsTable.ownerId))
    .where(eq(leadsTable.id, id));
  if (!row) {
    res.status(404).json({ error: "Lead not found" });
    return;
  }
  const activities = await db
    .select({ a: leadActivitiesTable, u: usersTable.name })
    .from(leadActivitiesTable)
    .leftJoin(usersTable, eq(usersTable.id, leadActivitiesTable.createdById))
    .where(eq(leadActivitiesTable.leadId, id))
    .orderBy(desc(leadActivitiesTable.createdAt));
  const siteVisits = await db
    .select({ s: siteVisitsTable, e: usersTable.name })
    .from(siteVisitsTable)
    .leftJoin(usersTable, eq(usersTable.id, siteVisitsTable.engineerId))
    .where(eq(siteVisitsTable.leadId, id))
    .orderBy(desc(siteVisitsTable.visitDate));
  const drawings = await db
    .select({ d: drawingsTable, u: usersTable.name })
    .from(drawingsTable)
    .leftJoin(usersTable, eq(usersTable.id, drawingsTable.uploadedById))
    .where(eq(drawingsTable.leadId, id))
    .orderBy(desc(drawingsTable.uploadedAt));
  const boqs = await db
    .select()
    .from(boqsTable)
    .where(eq(boqsTable.leadId, id))
    .orderBy(desc(boqsTable.version));
  const negotiations = await db
    .select()
    .from(negotiationsTable)
    .where(eq(negotiationsTable.leadId, id))
    .orderBy(asc(negotiationsTable.roundNumber));
  res.json({
    ...formatLead(row.l),
    ownerName: row.ownerName,
    activities: activities.map((a) => ({ ...a.a, createdByName: a.u })),
    siteVisits: siteVisits.map((s) => ({ ...s.s, engineerName: s.e })),
    drawings: drawings.map((d) => ({ ...d.d, uploadedByName: d.u })),
    boqs: boqs.map(formatBoq),
    negotiations: negotiations.map(formatNeg),
  });
});

router.post("/leads", async (req, res): Promise<void> => {
  const body = req.body ?? {};
  if (!body.customerName) {
    res.status(400).json({ error: "customerName required" });
    return;
  }
  const me = await resolveRequestUser(req);
  const tenantId = Number(me.tenantId) || 1;
  const leadNumber = await genLeadNumber(tenantId);
  const [lead] = await insertReturning(db, leadsTable, {
      tenantId,
      leadNumber,
      customerName: body.customerName,
      company: body.company ?? null,
      contactEmail: body.contactEmail ?? null,
      contactPhone: body.contactPhone ?? null,
      projectType: body.projectType ?? null,
      location: body.location ?? null,
      budgetEstimate:
        body.budgetEstimate != null ? String(body.budgetEstimate) : null,
      leadSource: body.leadSource ?? null,
      status: body.status ?? "new",
      stage: body.stage ?? "lead_creation",
      priority: body.priority ?? "medium",
      ownerId: body.ownerId ?? me.id,
      expectedClosureDate: toDateOnlyOrNull(body.expectedClosureDate),
      notes: body.notes ?? null,
    });
  res.status(201).json(formatLead(lead!));
});

router.patch("/leads/:id/stage", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid lead id" }); return; }
  if (!(await ensureLeadAccess(req, res, id))) return;
  const { stage, notes } = req.body ?? {};
  if (!stage) {
    res.status(400).json({ error: "stage is required" });
    return;
  }
  const [lead] = await updateReturning(db, leadsTable, eq(leadsTable.id, id), { stage, ...(notes ? { notes } : {}) });
  if (!lead) {
    res.status(404).json({ error: "Lead not found" });
    return;
  }
  res.json(formatLead(lead));
});

router.patch("/leads/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid lead id" }); return; }
  if (!(await ensureLeadAccess(req, res, id))) return;
  const body = req.body ?? {};
  const update: Record<string, unknown> = {};
  for (const k of [
    "customerName",
    "company",
    "contactEmail",
    "contactPhone",
    "projectType",
    "location",
    "leadSource",
    "status",
    "stage",
    "priority",
    "ownerId",
    "expectedClosureDate",
    "wonProjectId",
    "notes",
  ]) {
    if (body[k] !== undefined) {
      update[k] = k === "expectedClosureDate" ? toDateOnlyOrNull(body[k]) : body[k];
    }
  }
  if (body.budgetEstimate !== undefined) {
    update.budgetEstimate =
      body.budgetEstimate == null ? null : String(body.budgetEstimate);
  }
  if (Object.keys(update).length === 0) {
    const [existing] = await db.select().from(leadsTable).where(eq(leadsTable.id, id)).limit(1);
    if (!existing) { res.status(404).json({ error: "Lead not found" }); return; }
    res.json(formatLead(existing));
    return;
  }
  const [lead] = await updateReturning(db, leadsTable, eq(leadsTable.id, id), update);
  if (!lead) {
    res.status(404).json({ error: "Lead not found" });
    return;
  }
  res.json(formatLead(lead));
});

router.delete("/leads/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid lead id" }); return; }
  const me = await resolveRequestUser(req);
  if (!LEAD_WRITE_ROLES.has(me.activeRole)) {
    res.status(403).json({ error: "Access denied. Only admin, sales manager, or PM can delete leads." });
    return;
  }
  if (!(await ensureLeadAccess(req, res, id))) return;
  await db.transaction(async (tx) => {
    const boqs = await tx.select({ id: boqsTable.id }).from(boqsTable).where(eq(boqsTable.leadId, id));
    const boqIds = boqs.map((b) => b.id);
    if (boqIds.length > 0) {
      await tx.delete(boqItemsTable).where(inArray(boqItemsTable.boqId, boqIds));
    }
    await tx.delete(boqsTable).where(eq(boqsTable.leadId, id));
    await tx.delete(negotiationsTable).where(eq(negotiationsTable.leadId, id));
    await tx.delete(drawingsTable).where(eq(drawingsTable.leadId, id));
    await tx.delete(siteVisitsTable).where(eq(siteVisitsTable.leadId, id));
    await tx.delete(leadActivitiesTable).where(eq(leadActivitiesTable.leadId, id));
    await tx.delete(leadsTable).where(eq(leadsTable.id, id));
  });
  res.sendStatus(204);
});

router.get("/leads/:leadId/activities", async (req, res): Promise<void> => {
  const leadId = parsePositiveIntId(req.params.leadId);
  if (!leadId) { res.status(400).json({ error: "Invalid leadId" }); return; }
  if (!(await ensureLeadAccess(req, res, leadId))) return;
  const rows = await db
    .select({ a: leadActivitiesTable, u: usersTable.name })
    .from(leadActivitiesTable)
    .leftJoin(usersTable, eq(usersTable.id, leadActivitiesTable.createdById))
    .where(eq(leadActivitiesTable.leadId, leadId))
    .orderBy(desc(leadActivitiesTable.createdAt));
  res.json(rows.map((r) => ({ ...r.a, createdByName: r.u })));
});

router.post("/leads/:leadId/activities", async (req, res): Promise<void> => {
  const leadId = parsePositiveIntId(req.params.leadId);
  if (!leadId) { res.status(400).json({ error: "Invalid leadId" }); return; }
  if (!(await ensureLeadAccess(req, res, leadId))) return;
  const me = await resolveRequestUser(req);
  const tenantId = Number(me.tenantId) || 1;
  const [act] = await insertReturning(db, leadActivitiesTable, {
      tenantId,
      leadId,
      activityType: req.body?.activityType ?? "note",
      title: req.body?.title ?? "",
      description: req.body?.description ?? null,
      createdById: me.id,
    });
  res.status(201).json({ ...act, createdByName: me.name });
});

router.get("/leads/:leadId/site-visits", async (req, res): Promise<void> => {
  const leadId = parsePositiveIntId(req.params.leadId);
  if (!leadId) { res.status(400).json({ error: "Invalid leadId" }); return; }
  if (!(await ensureLeadAccess(req, res, leadId))) return;
  const rows = await db
    .select({ s: siteVisitsTable, e: usersTable.name })
    .from(siteVisitsTable)
    .leftJoin(usersTable, eq(usersTable.id, siteVisitsTable.engineerId))
    .where(eq(siteVisitsTable.leadId, leadId))
    .orderBy(desc(siteVisitsTable.visitDate));
  res.json(rows.map((r) => ({ ...r.s, engineerName: r.e })));
});

router.post("/leads/:leadId/site-visits", async (req, res): Promise<void> => {
  const leadId = parsePositiveIntId(req.params.leadId);
  if (!leadId) { res.status(400).json({ error: "Invalid leadId" }); return; }
  if (!(await ensureLeadAccess(req, res, leadId))) return;
  const me = await resolveRequestUser(req);
  const tenantId = Number(me.tenantId) || 1;
  const b = req.body ?? {};
  const photoTags = Array.isArray(b.photos) && b.photos.length > 0
    ? "\n" + b.photos.filter(Boolean).map((u: string, i: number) => `[PHOTO_${i + 1}: ${u}]`).join("\n")
    : "";
  const observations = `${b.observations ?? ""}${photoTags}`.trim() || null;
  const [v] = await insertReturning(db, siteVisitsTable, {
      tenantId,
      leadId,
      visitDate: toDateOnlyOrNull(b.visitDate) || new Date().toISOString().slice(0, 10),
      visitTime: b.visitTime ?? null,
      engineerId: b.engineerId ?? null,
      siteAddress: b.siteAddress ?? null,
      latitude: b.latitude ?? null,
      longitude: b.longitude ?? null,
      measurements: b.measurements ?? null,
      observations,
      status: b.status ?? "pending",
    });
  res.status(201).json(v);
});

router.patch("/site-visits/:id", async (req, res): Promise<void> => {
  const id = parsePositiveIntId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid site visit id" }); return; }
  const [svExisting] = await db.select().from(siteVisitsTable).where(eq(siteVisitsTable.id, id)).limit(1);
  if (!svExisting) { res.status(404).json({ error: "Not found" }); return; }
  if (!(await ensureLeadAccess(req, res, svExisting.leadId))) return;
  const b = req.body ?? {};
  const update: Record<string, unknown> = {};
  for (const k of [
    "visitDate",
    "visitTime",
    "engineerId",
    "siteAddress",
    "latitude",
    "longitude",
    "measurements",
    "observations",
    "status",
  ]) {
    if (b[k] !== undefined) {
      update[k] = k === "visitDate" ? (toDateOnlyOrNull(b[k]) || svExisting.visitDate) : b[k];
    }
  }
  if (Object.keys(update).length === 0) {
    res.json(svExisting);
    return;
  }
  const [v] = await updateReturning(db, siteVisitsTable, eq(siteVisitsTable.id, id), update);
  if (!v) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(v);
});

router.get("/leads/:leadId/drawings", async (req, res): Promise<void> => {
  const leadId = parsePositiveIntId(req.params.leadId);
  if (!leadId) { res.status(400).json({ error: "Invalid leadId" }); return; }
  if (!(await ensureLeadAccess(req, res, leadId))) return;
  const rows = await db
    .select({ d: drawingsTable, u: usersTable.name })
    .from(drawingsTable)
    .leftJoin(usersTable, eq(usersTable.id, drawingsTable.uploadedById))
    .where(eq(drawingsTable.leadId, leadId))
    .orderBy(desc(drawingsTable.uploadedAt));
  res.json(rows.map((r) => ({ ...r.d, uploadedByName: r.u })));
});

router.post("/leads/:leadId/drawings", async (req, res): Promise<void> => {
  const leadId = parsePositiveIntId(req.params.leadId);
  if (!leadId) { res.status(400).json({ error: "Invalid leadId" }); return; }
  if (!(await ensureLeadAccess(req, res, leadId))) return;
  const me = await resolveRequestUser(req);
  const tenantId = Number(me.tenantId) || 1;
  const b = req.body ?? {};
  const [d] = await insertReturning(db, drawingsTable, {
      tenantId,
      leadId,
      fileName: b.fileName,
      fileType: b.fileType ?? null,
      fileSize: b.fileSize ?? null,
      fileUrl: b.fileUrl ?? null,
      version: b.version ?? 1,
      uploadedById: me.id,
    });
  res.status(201).json({ ...d, uploadedByName: me.name });
});

router.patch("/drawings/:id", async (req, res): Promise<void> => {
  const id = parsePositiveIntId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid drawing id" }); return; }
  const [drwExisting] = await db.select().from(drawingsTable).where(eq(drawingsTable.id, id)).limit(1);
  if (!drwExisting) { res.status(404).json({ error: "Not found" }); return; }
  if (!(await ensureLeadAccess(req, res, drwExisting.leadId))) return;
  const me = await resolveRequestUser(req);
  const b = req.body ?? {};
  const update: Record<string, unknown> = {};
  if (b.status !== undefined) {
    update.status = b.status;
    if (["approved", "revision_requested", "rejected"].includes(b.status)) {
      update.reviewedById = me.id;
    }
  }
  if (b.reviewerComments !== undefined) {
    update.reviewerComments = b.reviewerComments;
    update.reviewedById = me.id;
  }
  if (Object.keys(update).length === 0) {
    res.json(drwExisting);
    return;
  }
  const [d] = await updateReturning(db, drawingsTable, eq(drawingsTable.id, id), update);
  if (!d) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(d);
});

router.get("/leads/:leadId/boqs", async (req, res): Promise<void> => {
  const leadId = parseInt(req.params.leadId as string, 10);
  if (!(await ensureLeadAccess(req, res, leadId))) return;
  const boqs = await db
    .select()
    .from(boqsTable)
    .where(eq(boqsTable.leadId, leadId))
    .orderBy(desc(boqsTable.version));
  res.json(boqs.map(formatBoq));
});

router.post("/leads/:leadId/boqs", async (req, res): Promise<void> => {
  const leadId = parseInt(req.params.leadId as string, 10);
  if (!(await ensureLeadAccess(req, res, leadId))) return;
  const me = await resolveRequestUser(req);
  const tenantId = Number(me.tenantId) || 1;
  const b = req.body ?? {};
  const existing = await db
    .select({ v: boqsTable.version })
    .from(boqsTable)
    .where(eq(boqsTable.leadId, leadId));
  const nextV = b.version ?? (existing.reduce((a, x) => Math.max(a, x.v), 0) + 1);
  const [boq] = await insertReturning(db, boqsTable, { tenantId, leadId, version: nextV, createdById: me.id });
  res.status(201).json(formatBoq(boq!));
});

router.get("/boqs/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const [boq] = await db.select().from(boqsTable).where(eq(boqsTable.id, id));
  if (!boq) {
    res.status(404).json({ error: "BOQ not found" });
    return;
  }
  if (!(await ensureLeadAccess(req, res, boq.leadId))) return;
  const items = await db
    .select()
    .from(boqItemsTable)
    .where(eq(boqItemsTable.boqId, id))
    .orderBy(asc(boqItemsTable.sortOrder), asc(boqItemsTable.id));
  res.json({ ...formatBoq(boq), items: items.map(formatBoqItem) });
});

router.patch("/boqs/:id", async (req, res): Promise<void> => {
  const id = parsePositiveIntId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid BOQ id" }); return; }
  const [boqExisting] = await db.select().from(boqsTable).where(eq(boqsTable.id, id)).limit(1);
  if (!boqExisting) { res.status(404).json({ error: "Not found" }); return; }
  if (!(await ensureLeadAccess(req, res, boqExisting.leadId))) return;
  const me = await resolveRequestUser(req);
  const update: Record<string, unknown> = {};
  if (req.body?.status !== undefined) {
    update.status = req.body.status;
    if (req.body.status === "approved") {
      update.approvedById = me.id;
    }
  }
  if (Object.keys(update).length === 0) {
    res.json(formatBoq(boqExisting));
    return;
  }
  const [boq] = await updateReturning(db, boqsTable, eq(boqsTable.id, id), update);
  if (!boq) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(formatBoq(boq));
});

router.post("/boqs/:boqId/items", async (req, res): Promise<void> => {
  const boqId = parsePositiveIntId(req.params.boqId);
  if (!boqId) { res.status(400).json({ error: "Invalid BOQ id" }); return; }
  const [parentBoq] = await db.select().from(boqsTable).where(eq(boqsTable.id, boqId)).limit(1);
  if (!parentBoq) { res.status(404).json({ error: "BOQ not found" }); return; }
  if (!(await ensureLeadAccess(req, res, parentBoq.leadId))) return;
  const me = await resolveRequestUser(req);
  const tenantId = Number(me.tenantId) || 1;
  const b = req.body ?? {};
  const q = Number(b.quantity ?? 0);
  const up = Number(b.unitPrice ?? b.rate ?? b.estimatedRate ?? 0);
  const tax = Number(b.taxPercent ?? 0);
  const margin = Number(b.marginPercent ?? b.markupPercent ?? 0);
  const base = q * up;
  const total = base + (base * tax) / 100 + (base * margin) / 100;
  const itemName = (b.itemName || b.description || b.name || "BOQ Item").trim();
  const [item] = await insertReturning(db, boqItemsTable, {
      tenantId,
      boqId,
      itemName,
      category: b.category ?? "General",
      quantity: String(q),
      unit: b.unit ?? "unit",
      unitPrice: String(up),
      taxPercent: String(tax),
      marginPercent: String(margin),
      totalPrice: total.toFixed(2),
      sortOrder: b.sortOrder ?? 0,
    });
  await recomputeBoq(boqId);
  res.status(201).json(formatBoqItem(item!));
});

router.delete("/boq-items/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid BOQ item id" }); return; }
  const [existing] = await db.select().from(boqItemsTable).where(eq(boqItemsTable.id, id)).limit(1);
  if (!existing) { res.sendStatus(204); return; }
  const [boq] = await db.select().from(boqsTable).where(eq(boqsTable.id, existing.boqId)).limit(1);
  if (boq && !(await ensureLeadAccess(req, res, boq.leadId))) return;
  const [item] = await deleteReturning(db, boqItemsTable, eq(boqItemsTable.id, id));
  if (item) await recomputeBoq(item.boqId);
  res.sendStatus(204);
});

router.patch("/boq-items/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid BOQ item id" }); return; }
  const [existing] = await db.select().from(boqItemsTable).where(eq(boqItemsTable.id, id));
  if (!existing) {
    res.status(404).json({ error: "BOQ item not found" });
    return;
  }
  const [boq] = await db.select().from(boqsTable).where(eq(boqsTable.id, existing.boqId)).limit(1);
  if (boq && !(await ensureLeadAccess(req, res, boq.leadId))) return;
  const b = req.body ?? {};
  const q = b.quantity !== undefined ? Number(b.quantity) : Number(existing.quantity);
  const up = b.unitPrice !== undefined ? Number(b.unitPrice) : Number(existing.unitPrice);
  const tax = b.taxPercent !== undefined ? Number(b.taxPercent) : Number(existing.taxPercent);
  const margin = b.marginPercent !== undefined ? Number(b.marginPercent) : Number(existing.marginPercent);
  const base = q * up;
  const total = base + (base * tax) / 100 + (base * margin) / 100;

  const update: Record<string, unknown> = {
    quantity: String(q),
    unitPrice: String(up),
    taxPercent: String(tax),
    marginPercent: String(margin),
    totalPrice: total.toFixed(2),
  };
  if (b.itemName !== undefined) update.itemName = b.itemName;
  if (b.category !== undefined) update.category = b.category;
  if (b.unit !== undefined) update.unit = b.unit;
  if (b.sortOrder !== undefined) update.sortOrder = b.sortOrder;

  const [item] = await updateReturning(db, boqItemsTable, eq(boqItemsTable.id, id), update);

  await recomputeBoq(existing.boqId);
  res.json(formatBoqItem(item!));
});

router.get("/leads/:leadId/negotiations", async (req, res): Promise<void> => {
  const leadId = parseInt(req.params.leadId as string, 10);
  if (!(await ensureLeadAccess(req, res, leadId))) return;
  const rows = await db
    .select()
    .from(negotiationsTable)
    .where(eq(negotiationsTable.leadId, leadId))
    .orderBy(asc(negotiationsTable.roundNumber));
  res.json(rows.map(formatNeg));
});

router.post("/leads/:leadId/negotiations", async (req, res): Promise<void> => {
  const leadId = parseInt(req.params.leadId as string, 10);
  if (!(await ensureLeadAccess(req, res, leadId))) return;
  const me = await resolveRequestUser(req);
  const tenantId = Number(me.tenantId) || 1;
  const b = req.body ?? {};
  const existing = await db
    .select({ r: negotiationsTable.roundNumber })
    .from(negotiationsTable)
    .where(eq(negotiationsTable.leadId, leadId));
  const nextR = existing.reduce((a, x) => Math.max(a, x.r), 0) + 1;
  const requiresApproval = b.requiresApproval ?? Number(b.discountPercent ?? 0) > 10;
  const [neg] = await insertReturning(db, negotiationsTable, {
      tenantId,
      leadId,
      roundNumber: nextR,
      revisedAmount:
        b.revisedAmount != null ? String(b.revisedAmount) : null,
      discountPercent:
        b.discountPercent != null ? String(b.discountPercent) : null,
      requiresApproval,
      notes: b.notes ?? null,
      createdById: me.id,
    });
  res.status(201).json(formatNeg(neg!));
});

router.patch("/negotiations/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid negotiation id" }); return; }
  const [existing] = await db.select().from(negotiationsTable).where(eq(negotiationsTable.id, id)).limit(1);
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  if (!(await ensureLeadAccess(req, res, existing.leadId))) return;
  const me = await resolveRequestUser(req);
  const update: Record<string, unknown> = {};
  if (req.body?.status !== undefined) {
    if (existing.requiresApproval && req.body.status === "approved" && !["admin", "sales_manager"].includes(me.activeRole)) {
      res.status(403).json({ error: "Discounts >10% require Admin or Sales Manager approval." });
      return;
    }
    update.status = req.body.status;
    if (req.body.status === "approved") {
      update.approvedById = me.id;
    }
  }
  if (req.body?.notes !== undefined) update.notes = req.body.notes;
  if (Object.keys(update).length === 0) {
    res.json(formatNeg(existing));
    return;
  }
  const [neg] = await updateReturning(db, negotiationsTable, eq(negotiationsTable.id, id), update);
  if (!neg) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(formatNeg(neg));
});

// Default lifecycle of tasks seeded when a lead is converted to a project.
// Each task is offset (in days) from the project start. Phase=parent grouper.
const PROJECT_LIFECYCLE: Array<{
  title: string;
  description: string;
  startOffset: number;
  durationDays: number;
  phase: string;
}> = [
  {
    title: "Project kickoff & contract sign-off",
    description: "Confirm scope, sign contract, mobilize core team.",
    startOffset: 0,
    durationDays: 7,
    phase: "Initiation",
  },
  {
    title: "Site mobilization & survey",
    description: "Set up site office, fencing, utilities; topographic survey.",
    startOffset: 5,
    durationDays: 14,
    phase: "Initiation",
  },
  {
    title: "Statutory approvals & permits",
    description: "Building permit, environmental clearance, labour licence.",
    startOffset: 7,
    durationDays: 30,
    phase: "Planning",
  },
  {
    title: "Detailed design, architecture & specifications",
    description: "Scope blueprints, technical specs, and execution schedule baseline.",
    startOffset: 14,
    durationDays: 21,
    phase: "Planning",
  },
  {
    title: "Procurement of key materials & resources",
    description: "Issue POs, allocate vendors, and onboard long-lead licenses/assets.",
    startOffset: 25,
    durationDays: 30,
    phase: "Procurement",
  },
  {
    title: "Core execution — Phase 1 mobilization",
    description: "Primary build, initial packages, or foundation deliverables.",
    startOffset: 40,
    durationDays: 45,
    phase: "Execution",
  },
  {
    title: "Core execution — Phase 2 integration",
    description: "Secondary systems, finishes, or integration sprints.",
    startOffset: 80,
    durationDays: 45,
    phase: "Execution",
  },
  {
    title: "Quality assurance, testing & snag closure",
    description: "Run ITP checklists, QA sign-offs, and defect resolution.",
    startOffset: 120,
    durationDays: 14,
    phase: "Closeout",
  },
  {
    title: "Client handover & warranty/DLP start",
    description:
      "Final walkthrough, handover manuals, and post-delivery support period begins.",
    startOffset: 134,
    durationDays: 7,
    phase: "Closeout",
  },
];

const addDays = (base: Date, days: number): string => {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

router.post("/leads/:id/convert", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid lead id" }); return; }
  const body = req.body ?? {};
  const me = await resolveRequestUser(req);
  if (!LEAD_WRITE_ROLES.has(me.activeRole)) {
    res.status(403).json({ error: "Access denied. Only admin, sales manager, or PM can convert leads." });
    return;
  }
  if (!(await ensureLeadAccess(req, res, id))) return;

  const [lead] = await db
    .select()
    .from(leadsTable)
    .where(eq(leadsTable.id, id));
  if (!lead) {
    res.status(404).json({ error: "Lead not found" });
    return;
  }
  if (lead.wonProjectId) {
    res.status(409).json({
      error: "Lead already converted",
      projectId: lead.wonProjectId,
    });
    return;
  }

  // Pick a sensible project name & start date.
  const projectName: string =
    (typeof body.projectName === "string" && body.projectName.trim()) ||
    `${lead.customerName}${
      lead.projectType ? ` — ${lead.projectType}` : ""
    }`;
  const startDateStr: string =
    (typeof body.startDate === "string" && body.startDate) ||
    new Date().toISOString().slice(0, 10);
  const startBase = new Date(`${startDateStr}T00:00:00.000Z`);
  const fallbackEnd = addDays(startBase, 300);
  const endDateStr: string =
    (typeof body.endDate === "string" && body.endDate) || fallbackEnd;

  // 1. Source final negotiated contract value and approved cost budget:
  const leadNegotiations = await db
    .select()
    .from(negotiationsTable)
    .where(eq(negotiationsTable.leadId, lead.id))
    .orderBy(desc(negotiationsTable.roundNumber));
  const approvedNeg = leadNegotiations.find((n) => n.status === "approved") || leadNegotiations[0];
  const negotiatedValue = approvedNeg?.revisedAmount != null ? num(approvedNeg.revisedAmount) : null;

  // Try to source the budget from the latest BOQ (sum of grandTotal).
  const leadBoqs = await db
    .select()
    .from(boqsTable)
    .where(eq(boqsTable.leadId, lead.id))
    .orderBy(desc(boqsTable.version));
  const latestBoq = leadBoqs[0];
  const contractFromBoq = latestBoq ? num(latestBoq.grandTotal) : null;
  const costBudgetFromBoq = latestBoq ? (num(latestBoq.subtotal) ?? num(latestBoq.grandTotal)) : null;
  const leadEstimate = num(lead.budgetEstimate as unknown);

  const bodyContractVal = num(body.contractValue);
  const bodyApprovedBudget = num(body.approvedBudget);

  // Contract Value = Payload override OR Approved Negotiation revised amount OR latest BOQ grand total OR lead estimate
  const finalContractValue =
    (bodyContractVal != null && bodyContractVal > 0 ? bodyContractVal : null) ??
    negotiatedValue ??
    contractFromBoq ??
    leadEstimate ??
    null;

  // Approved Cost Budget = Payload override OR latest BOQ pre-tax subtotal OR lead estimate
  const finalApprovedBudget =
    (bodyApprovedBudget != null && bodyApprovedBudget > 0 ? bodyApprovedBudget : null) ??
    costBudgetFromBoq ??
    leadEstimate ??
    null;

  const projectBudget = finalApprovedBudget ?? finalContractValue;

  const tenantUsers = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.tenantId, Number(me.tenantId) || 1));
  const validTenantUserIds = new Set(tenantUsers.map((u) => Number(u.id)));
  const pickTenantUserId = (raw: unknown): number | null => {
    const n = raw ? Number(raw) : NaN;
    return Number.isInteger(n) && n > 0 && validTenantUserIds.has(n) ? n : null;
  };
  const projectManagerId = pickTenantUserId(body.projectManagerId);
  const siteEngineerId = pickTenantUserId(body.siteEngineerId);
  const siteSupervisorId = pickTenantUserId(body.siteSupervisorId);
  const qaEngineerId = pickTenantUserId(body.qaEngineerId);
  const subcontractorId = pickTenantUserId(body.subcontractorId);
  const accountantId = pickTenantUserId(body.accountantId);
  const storekeeperId = pickTenantUserId(body.storekeeperId);
  const procurementOfficerId = pickTenantUserId(body.procurementOfficerId);
  const clientPmcId = pickTenantUserId(body.clientPmcId);

  // Create Project, Stakeholder, Cost Budget, Tasks & Lead linkage atomically in one MySQL transaction
  const project = await db.transaction(async (tx) => {
    const tenantId = Number(me.tenantId) || 1;
    const [createdProj] = await insertReturning(tx, projectsTable, {
        tenantId,
        name: projectName,
        type: lead.projectType ?? null,
        location: lead.location ?? null,
        clientName: (lead.company as string | null) ?? lead.customerName,
        startDate: startDateStr,
        endDate: endDateStr,
        budget: projectBudget != null ? String(projectBudget) : null,
        contractValue: finalContractValue != null ? String(finalContractValue) : null,
        approvedBudget: finalApprovedBudget != null ? String(finalApprovedBudget) : null,
        projectManagerId,
        siteEngineerId,
        siteSupervisorId,
        qaEngineerId,
        subcontractorId,
        accountantId,
        storekeeperId,
        procurementOfficerId,
        clientPmcId,
        description: `Converted from lead ${lead.leadNumber}.`,
        status: "planning",
        progress: 0,
        teamSize: null,
        createdById: me.id,
      });
    if (!createdProj) return null;

    await tx.insert(stakeholdersTable).values({
      tenantId: Number(me.tenantId) || 1,
      projectId: createdProj.id,
      name: lead.customerName,
      email: (lead.contactEmail as string | null) ?? null,
      phone: (lead.contactPhone as string | null) ?? null,
      organization: (lead.company as string | null) ?? null,
      role: "Client",
      accessLevel: "read",
    });

    if (latestBoq) {
      const items = await tx
        .select()
        .from(boqItemsTable)
        .where(eq(boqItemsTable.boqId, latestBoq.id));
      if (items.length) {
        // Seed internal cost budget by category using pre-tax/pre-margin baseAmount when available
        const grouped = new Map<string, number>();
        for (const it of items) {
          const cat = ((it.category as string | null) ?? "General").trim();
          const baseAmt = (num(it.quantity) ?? 0) * (num(it.unitPrice) ?? 0);
          const amt = baseAmt > 0 ? baseAmt : (num(it.totalPrice) ?? 0);
          grouped.set(cat, (grouped.get(cat) ?? 0) + amt);
        }
        let i = 1;
        for (const [cat, total] of grouped) {
          await tx.insert(budgetItemsTable).values({
            tenantId: Number(me.tenantId) || 1,
            projectId: createdProj.id,
            costCode: `BOQ-${String(i).padStart(3, "0")}`,
            description: cat,
            budgeted: total.toFixed(2),
            actual: "0",
            committed: "0",
          });
          i += 1;
        }
      } else if (projectBudget != null) {
        await tx.insert(budgetItemsTable).values({
          tenantId,
          projectId: createdProj.id,
          costCode: "BOQ-001",
          description: "Project total (from BOQ)",
          budgeted: projectBudget.toFixed(2),
          actual: "0",
          committed: "0",
        });
      }
    } else if (projectBudget != null) {
      await tx.insert(budgetItemsTable).values({
        tenantId,
        projectId: createdProj.id,
        costCode: "EST-001",
        description: "Initial estimate (from lead)",
        budgeted: projectBudget.toFixed(2),
        actual: "0",
        committed: "0",
      });
    }

    const [tenantRow] = await tx
      .select({ domainKey: tenantsTable.domainKey })
      .from(tenantsTable)
      .where(eq(tenantsTable.id, tenantId))
      .limit(1);
    const domainMaster = getDomainMasterData(tenantRow?.domainKey);
    const starterItems = domainMaster.taskTemplates[0]?.items || [];

    let taskRows: Array<typeof tasksTable.$inferInsert>;
    if (starterItems.length > 0) {
      let runningOffset = 0;
      taskRows = starterItems.map((tpl) => {
        const startOffset = runningOffset;
        const durationDays = Math.max(1, Number(tpl.estimatedDays) || 7);
        runningOffset += durationDays;
        return {
          tenantId,
          projectId: createdProj.id,
          title: tpl.title,
          description: `[${tpl.phase}] ${tpl.description || tpl.title}`,
          assignedToId: null,
          startDate: addDays(startBase, startOffset),
          endDate: addDays(startBase, startOffset + durationDays),
          priority: (tpl.priority || "medium") as "low" | "medium" | "high",
          status: "todo" as const,
          progress: 0,
          parentTaskId: null,
          createdById: me.id,
        };
      });
    } else {
      taskRows = PROJECT_LIFECYCLE.map((tpl) => ({
        tenantId,
        projectId: createdProj.id,
        title: tpl.title,
        description: `[${tpl.phase}] ${tpl.description}`,
        assignedToId: null,
        startDate: addDays(startBase, tpl.startOffset),
        endDate: addDays(startBase, tpl.startOffset + tpl.durationDays),
        priority: "medium" as const,
        status: "todo" as const,
        progress: 0,
        parentTaskId: null,
        createdById: me.id,
      }));
    }
    await tx.insert(tasksTable).values(taskRows);

    await tx
      .update(leadsTable)
      .set({
        status: "won",
        stage: "finalization",
        wonProjectId: createdProj.id,
      })
      .where(eq(leadsTable.id, lead.id));

    return createdProj;
  });

  if (!project) {
    res.status(500).json({ error: "Failed to create project" });
    return;
  }

  // 6. Audit log + notifications to lead owner & assigned project execution team + SSE
  await emitWorkflowEvent({
    type: "project_created",
    projectId: project.id,
    actorId: me.id,
    targetUserIds: [
      lead.ownerId,
      project.projectManagerId,
      project.siteEngineerId,
      project.siteSupervisorId,
      project.qaEngineerId,
    ],
    entityType: "project",
    entityId: project.id,
    title: "Lead converted to active project",
    message: `${lead.customerName} (${lead.leadNumber}) is now project "${project.name}". Execution lifecycle seeded.`,
    link: `/projects/${project.id}`,
    auditActivity: `Converted lead ${lead.leadNumber} → project ${project.name}`,
    payload: { leadId: lead.id, projectId: project.id, name: project.name },
  });

  res.status(201).json(numKeys(project, ["budget", "contractValue", "approvedBudget"]));
});

router.post("/leads/ensure-seed", gateInProduction, requireRole(["admin", "sales_manager"]), async (_req, res): Promise<void> => {
  const { ensurePreConstructionSeed } = await import("../seed");
  await ensurePreConstructionSeed();
  res.json({ success: true, message: "Pre-construction pipeline seed ensured" });
});

export default router;
