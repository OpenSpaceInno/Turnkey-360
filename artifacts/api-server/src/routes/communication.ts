import { Router, type IRouter } from "express";
import { and, eq, desc } from "drizzle-orm";
import {
  db,
  communicationsTable,
  meetingsTable,
  documentsTable,
  projectsTable,
  usersTable,
} from "@workspace/db";
import { resolveRequestUser, requireRole } from "../lib/auth-middleware";
import { ensureProjectAccess, getUserScope } from "./projects";
import { insertReturning, updateReturning } from "../lib/db-helpers";
import { assertSameTenant, parsePositiveIntId } from "../lib/request-helpers";
import { emitWorkflowEvent } from "../lib/workflow-events";

const TEAM_WRITE_ROLES = [
  "admin",
  "project_manager",
  "engineer",
  "qa_engineer",
  "supervisor",
  "accountant",
  "procurement_officer",
  "sales_manager",
];

const router: IRouter = Router();

const INTERNAL_COMM_TAGS = [
  "[ATTENDANCE_META]",
  "[SUPERVISOR_LOG]",
  "[STORE_GRN]",
  "[STORE_ISSUE]",
  "[SUBCON_CLAIM]",
  "[DPR_META]",
];

function normalizeCommType(t: string): string {
  return t === "site_note" ? "note" : t;
}

router.get("/communications", async (req, res): Promise<void> => {
  const { me, tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
  const includeSystem = req.query.includeSystem === "true";
  let projectId: number | null = null;
  if (req.query.projectId !== undefined && req.query.projectId !== "") {
    projectId = parsePositiveIntId(req.query.projectId);
    if (!projectId) {
      res.status(400).json({ error: "Invalid projectId" });
      return;
    }
  }
  if (projectId && !isOrgWide && !visibleProjectIds?.has(projectId)) {
    res.json([]);
    return;
  }
  const baseQuery = db
    .select({ c: communicationsTable, p: projectsTable.name })
    .from(communicationsTable)
    .leftJoin(
      projectsTable,
      eq(projectsTable.id, communicationsTable.projectId),
    );
  const rows = projectId
    ? await baseQuery
        .where(and(eq(communicationsTable.tenantId, tenantId), eq(communicationsTable.projectId, projectId)))
        .orderBy(desc(communicationsTable.communicationDate))
    : await baseQuery.where(eq(communicationsTable.tenantId, tenantId)).orderBy(desc(communicationsTable.communicationDate));
  const filtered = rows
    .filter((r) => {
      if (!isOrgWide) {
        const allowed =
          r.c.projectId != null
            ? visibleProjectIds?.has(Number(r.c.projectId))
            : r.c.createdById === me.id;
        if (!allowed) return false;
      }
      if (!includeSystem && r.c.content) {
        if (INTERNAL_COMM_TAGS.some((tag) => r.c.content!.includes(tag))) {
          return false;
        }
      }
      return true;
    })
    .map((r) => ({
      ...r.c,
      communicationType: normalizeCommType(r.c.communicationType),
      projectName: r.p,
    }));
  res.json(filtered);
});

router.post("/communications", async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const me = await resolveRequestUser(req);
  if (b.projectId && !(await ensureProjectAccess(req, res, b.projectId))) return;
  const commDate = b.communicationDate && !isNaN(new Date(b.communicationDate).getTime())
    ? new Date(b.communicationDate)
    : new Date();
  const commType = normalizeCommType((b.communicationType || b.type || "email").toString());
  const subject = (b.subject || b.title || "General Communication").toString().trim();
  const [c] = await insertReturning(db, communicationsTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId: b.projectId ? parseInt(String(b.projectId), 10) : null,
      stakeholderId: b.stakeholderId ? parseInt(String(b.stakeholderId), 10) : null,
      communicationType: commType,
      subject,
      content: b.content ?? null,
      communicationDate: commDate,
      participants: b.participants ?? null,
      createdById: me.id,
    });
  if (c.projectId) {
    await emitWorkflowEvent({
      type: "communication_added",
      projectId: c.projectId,
      actorId: me.id,
      entityType: "communication",
      entityId: c.id,
      title: subject,
      message: `${me.name || "Team"} logged a communication update.`,
      link: `/projects/${c.projectId}`,
      auditActivity: `Logged communication: ${subject}`,
      emitPerformanceUpdate: false,
    });
  }
  res.status(201).json(c);
});

router.get("/meetings", async (req, res): Promise<void> => {
  const { me, tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
  let projectId: number | null = null;
  if (req.query.projectId !== undefined && req.query.projectId !== "") {
    projectId = parsePositiveIntId(req.query.projectId);
    if (!projectId) {
      res.status(400).json({ error: "Invalid projectId" });
      return;
    }
  }
  if (projectId && !isOrgWide && !visibleProjectIds?.has(projectId)) {
    res.json([]);
    return;
  }
  const baseQuery = db
    .select({ m: meetingsTable, p: projectsTable.name })
    .from(meetingsTable)
    .leftJoin(projectsTable, eq(projectsTable.id, meetingsTable.projectId));
  const rows = projectId
    ? await baseQuery
        .where(and(eq(meetingsTable.tenantId, tenantId), eq(meetingsTable.projectId, projectId)))
        .orderBy(desc(meetingsTable.meetingDate))
    : await baseQuery.where(eq(meetingsTable.tenantId, tenantId)).orderBy(desc(meetingsTable.meetingDate));
  const filtered = isOrgWide
    ? rows
    : rows.filter((r) =>
        r.m.projectId != null
          ? visibleProjectIds?.has(Number(r.m.projectId))
          : r.m.createdById === me.id
      );
  res.json(
    filtered.map((r) => {
      const start = r.m.meetingDate;
      const end = new Date(start.getTime() + r.m.duration * 60_000);
      return {
        ...r.m,
        projectName: r.p,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        meetingLink: null,
      };
    }),
  );
});

router.post("/meetings", requireRole(TEAM_WRITE_ROLES), async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const me = await resolveRequestUser(req);
  if (!b.title || !String(b.title).trim()) {
    res.status(400).json({ error: "Meeting title is required" });
    return;
  }
  const parsedDate = b.meetingDate ? new Date(b.meetingDate) : null;
  if (!parsedDate || isNaN(parsedDate.getTime())) {
    res.status(400).json({ error: "Valid meetingDate is required" });
    return;
  }
  const pid = parsePositiveIntId(b.projectId);
  if (!pid) {
    res.status(400).json({ error: "Valid projectId is required" });
    return;
  }
  if (!(await ensureProjectAccess(req, res, pid))) return;
  const [m] = await insertReturning(db, meetingsTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId: pid,
      title: String(b.title).trim(),
      meetingDate: parsedDate,
      duration: b.duration ?? 60,
      location: b.location ?? null,
      agenda: b.agenda ?? null,
      minutes: b.minutes ?? null,
      participants: b.participants ?? null,
      createdById: me.id,
    });
  if (m.projectId) {
    await emitWorkflowEvent({
      type: "meeting_scheduled",
      projectId: m.projectId,
      actorId: me.id,
      entityType: "meeting",
      entityId: m.id,
      title: `Meeting: ${m.title}`,
      message: `Scheduled by ${me.name || "Team"}.`,
      link: `/meetings`,
      auditActivity: `Scheduled meeting: ${m.title}`,
      emitPerformanceUpdate: false,
    });
  }
  res.status(201).json(m);
});

router.patch("/meetings/:id", requireRole(TEAM_WRITE_ROLES), async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) {
    res.status(400).json({ error: "Invalid meeting id" });
    return;
  }
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(meetingsTable).where(eq(meetingsTable.id, id)).limit(1);
  if (!assertSameTenant(res, existing, me.tenantId, "Meeting")) {
    return;
  }
  if (existing.projectId && !(await ensureProjectAccess(req, res, existing.projectId))) return;

  const b = req.body ?? {};
  const update: Record<string, unknown> = {};
  for (const k of [
    "title",
    "duration",
    "location",
    "agenda",
    "minutes",
    "participants",
  ]) {
    if (b[k] !== undefined) update[k] = b[k];
  }
  if (b.meetingDate !== undefined) {
    const parsed = new Date(b.meetingDate);
    if (isNaN(parsed.getTime())) {
      res.status(400).json({ error: "Invalid meetingDate" });
      return;
    }
    update.meetingDate = parsed;
  }
  if (Object.keys(update).length === 0) {
    res.json(existing);
    return;
  }
  const [m] = await updateReturning(db, meetingsTable, eq(meetingsTable.id, id), update);
  res.json(m);
});

router.get("/documents", async (req, res): Promise<void> => {
  const { me, tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
  let projectId: number | null = null;
  if (req.query.projectId !== undefined && req.query.projectId !== "") {
    projectId = parsePositiveIntId(req.query.projectId);
    if (!projectId) {
      res.status(400).json({ error: "Invalid projectId" });
      return;
    }
  }
  if (projectId && !isOrgWide && !visibleProjectIds?.has(projectId)) {
    res.json([]);
    return;
  }
  const baseQuery = db
    .select({
      d: documentsTable,
      p: projectsTable.name,
      u: usersTable.name,
    })
    .from(documentsTable)
    .leftJoin(projectsTable, eq(projectsTable.id, documentsTable.projectId))
    .leftJoin(usersTable, eq(usersTable.id, documentsTable.uploadedById));
  const rows = projectId
    ? await baseQuery
        .where(and(eq(documentsTable.tenantId, tenantId), eq(documentsTable.projectId, projectId)))
        .orderBy(desc(documentsTable.uploadedAt))
    : await baseQuery.where(eq(documentsTable.tenantId, tenantId)).orderBy(desc(documentsTable.uploadedAt));
  const filtered = isOrgWide
    ? rows
    : rows.filter((r) =>
        r.d.projectId != null
          ? visibleProjectIds?.has(Number(r.d.projectId))
          : r.d.uploadedById === me.id
      );
  res.json(
    filtered.map((r) => ({
      ...r.d,
      projectName: r.p,
      uploadedByName: r.u,
      title: r.d.fileName,
      createdAt: r.d.uploadedAt.toISOString(),
    })),
  );
});

router.post("/documents", requireRole(TEAM_WRITE_ROLES), async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const me = await resolveRequestUser(req);
  const pid = parseInt(String(b.projectId), 10);
  if (Number.isNaN(pid) || pid <= 0) {
    res.status(400).json({ error: "Valid projectId is required" });
    return;
  }
  if (!(await ensureProjectAccess(req, res, pid))) return;
  const fileName = (b.fileName || b.name || b.title || `Document-${Date.now()}`).toString().trim();
  const version = parseInt(String(b.version ?? 1), 10) || 1;
  const [d] = await insertReturning(db, documentsTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId: pid,
      fileName,
      fileType: b.fileType ?? null,
      fileSize: b.fileSize ? parseInt(String(b.fileSize), 10) : null,
      fileUrl: b.fileUrl ?? null,
      category: b.category ?? "general",
      version,
      status: b.status ?? "active",
      uploadedById: me.id,
    });
  res.status(201).json({ ...d, uploadedByName: me.name });
});

export default router;
