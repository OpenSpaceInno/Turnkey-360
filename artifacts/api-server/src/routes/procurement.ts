import { Router, type IRouter } from "express";
import { eq, desc, and, isNull, type SQL } from "drizzle-orm";
import {
  db,
  vendorsTable,
  materialRequestsTable,
  materialRequestItemsTable,
  rfqsTable,
  quotationsTable,
  purchaseOrdersTable,
  materialsTable,
  stockTransfersTable,
  projectsTable,
  usersTable,
  budgetItemsTable,
  notificationsTable,
  auditLogsTable,
} from "@workspace/db";
import { numKeys, formatTenantMoney } from "../lib/transforms";
import { getCurrentUser } from "../lib/session";
import { generateNumber } from "../lib/numbers";
import { ensureProcurementFlowSeed } from "../seed";
import { gateInProduction, resolveRequestUser } from "../lib/auth-middleware";
import { ensureProjectAccess, getUserScope } from "./projects";
import { assertSameTenant, assertTransition, parseOptionalPositiveIntQuery, parsePositiveIntId, requireParamId, toDateOnlyOrNull } from "../lib/request-helpers";
import { emitWorkflowEvent } from "../lib/workflow-events";
import { insertReturning, updateReturning } from "../lib/db-helpers";
import { emitErpWebhookEvent } from "../lib/erp-webhooks";

const router: IRouter = Router();

router.post("/procurement/seed-demo-flow", gateInProduction, async (_req, res): Promise<void> => {
  await ensureProcurementFlowSeed();
  res.json({ success: true, message: "Procurement demo flow seeded" });
});

router.use(
  [
    "/vendors",
    "/material-requests",
    "/procurement/requests",
    "/stock-transfers",
    "/procurement/transfers",
    "/rfqs",
    "/quotations",
    "/purchase-orders",
    "/procurement/orders",
    "/materials",
    "/procurement/materials",
  ],
  async (req, res, next) => {
    try {
      if (req.method === "GET" || req.method === "HEAD") return next();
      const me = await resolveRequestUser(req);
      const role = me?.activeRole || "viewer";
      const p = req.originalUrl.split("?")[0].replace(/^\/api(?=\/|$)/, "");
      const isProcOrPm =
        role === "admin" ||
        role === "procurement_officer" ||
        role === "project_manager" ||
        role.includes("project_manager");

      if (p.startsWith("/vendors")) {
        if (!isProcOrPm && role !== "accountant") {
          res.status(403).json({ error: "Access denied for vendor management." });
          return;
        }
      } else if (p === "/material-requests" || p === "/procurement/requests") {
        if (!isProcOrPm && !["engineer", "supervisor", "storekeeper"].includes(role)) {
          res.status(403).json({ error: "Access denied for material requisitions." });
          return;
        }
      } else if (p.startsWith("/material-requests/") || p.startsWith("/stock-transfers") || p.startsWith("/procurement/transfers")) {
        if (!isProcOrPm && role !== "storekeeper") {
          res.status(403).json({ error: "Access denied for requisition/transfer action." });
          return;
        }
      } else if (p.startsWith("/materials") || p.startsWith("/procurement/materials")) {
        if (!isProcOrPm && !["storekeeper", "engineer", "supervisor"].includes(role)) {
          res.status(403).json({ error: "Access denied for material inventory mutation." });
          return;
        }
      } else if (p.endsWith("/receive")) {
        if (!isProcOrPm && !["storekeeper", "engineer"].includes(role)) {
          res.status(403).json({ error: "Access denied for PO receiving." });
          return;
        }
      } else if (p.endsWith("/inspect")) {
        if (!isProcOrPm && !["qa_engineer", "engineer", "storekeeper"].includes(role)) {
          res.status(403).json({ error: "Access denied for PO quality inspection." });
          return;
        }
      } else if (!isProcOrPm && role !== "accountant") {
        res.status(403).json({ error: "Access denied for RFQ/PO operation." });
        return;
      }

      const orgWideProcRoles = ["admin", "procurement_officer"];
      if (req.body?.projectId && !(await ensureProjectAccess(req, res, req.body.projectId, orgWideProcRoles))) {
        return;
      }

      const normalizedRes = p
        .replace(/^\/procurement\/requests(?=\/|$)/, "/material-requests")
        .replace(/^\/procurement\/transfers(?=\/|$)/, "/stock-transfers")
        .replace(/^\/procurement\/orders(?=\/|$)/, "/purchase-orders")
        .replace(/^\/procurement\/materials(?=\/|$)/, "/materials");
      const idMatch = normalizedRes.match(/^\/(material-requests|stock-transfers|rfqs|quotations|purchase-orders|materials)\/(\d+)/);
      if (idMatch) {
        const [, resource, rawId] = idMatch;
        const rid = Number(rawId);
        const tblMap: Record<string, any> = {
          "material-requests": materialRequestsTable,
          "stock-transfers": stockTransfersTable,
          rfqs: rfqsTable,
          quotations: quotationsTable,
          "purchase-orders": purchaseOrdersTable,
          materials: materialsTable,
        };
        const tbl = tblMap[resource!];
        if (tbl) {
          const [rec] = await db.select().from(tbl).where(eq(tbl.id, rid)).limit(1);
          if (!rec) {
            res.status(404).json({ error: "Record not found" });
            return;
          }
          let projectIdToCheck: number | null = (rec as any).projectId ?? null;
          if (resource === "stock-transfers") {
            projectIdToCheck = (rec as any).toProjectId ?? (rec as any).fromProjectId ?? null;
          } else if (resource === "quotations" && (rec as any).rfqId) {
            const [parentRfq] = await db.select().from(rfqsTable).where(eq(rfqsTable.id, (rec as any).rfqId)).limit(1);
            projectIdToCheck = parentRfq?.projectId ?? null;
          }
          if (projectIdToCheck && !(await ensureProjectAccess(req, res, projectIdToCheck, orgWideProcRoles))) {
            return;
          }
        }
      }

      next();
    } catch (err) {
      next(err);
    }
  }
);

const fVendor = (r: Record<string, unknown>) => numKeys(r, ["rating"]);
const fMatReq = (r: Record<string, unknown>) =>
  numKeys(r, [
    "quantity",
    "siteStockAtRequest",
    "warehouseStockAtRequest",
    "toProcureQuantity",
  ]);
const fQuote = (r: Record<string, unknown>) =>
  numKeys(r, ["amount", "unitPrice", "taxAmount", "freightCharges"]);
const fPo = (r: Record<string, unknown>) => numKeys(r, ["totalAmount"]);
const fMat = (r: Record<string, unknown>) =>
  numKeys(r, [
    "quantityOnHand",
    "quantityCommitted",
    "quantityConsumed",
    "minimumStock",
    "reorderLevel",
    "unitCost",
  ]);
const fTransfer = (r: Record<string, unknown>) => numKeys(r, ["quantity"]);

// ============================================================================
// 1. Unified Stock Matrix & Deficit Overview
// ============================================================================
router.get("/procurement/stock-matrix", async (req, res): Promise<void> => {
  const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin", "procurement_officer"]);
  const allMaterialsRaw = await db
    .select({
      m: materialsTable,
      projectName: projectsTable.name,
    })
    .from(materialsTable)
    .leftJoin(projectsTable, eq(projectsTable.id, materialsTable.projectId))
    .where(eq(materialsTable.tenantId, tenantId));

  const allProjectsRaw = await db.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId)).orderBy(projectsTable.name);
  const pendingMrsRaw = await db.select().from(materialRequestsTable).where(eq(materialRequestsTable.tenantId, tenantId));
  const activePosRaw = await db.select().from(purchaseOrdersTable).where(eq(purchaseOrdersTable.tenantId, tenantId));

  const allMaterials = isOrgWide
    ? allMaterialsRaw
    : allMaterialsRaw.filter((row) => row.m.projectId != null && visibleProjectIds?.has(Number(row.m.projectId)));
  const allProjects = isOrgWide
    ? allProjectsRaw
    : allProjectsRaw.filter((p) => visibleProjectIds?.has(p.id));
  const pendingMrs = isOrgWide
    ? pendingMrsRaw
    : pendingMrsRaw.filter((mr) => mr.projectId != null && visibleProjectIds?.has(Number(mr.projectId)));
  const activePos = isOrgWide
    ? activePosRaw
    : activePosRaw.filter((po) => po.projectId != null && visibleProjectIds?.has(Number(po.projectId)));

  // Group materials by name (case-insensitive) & unit
  const groupMap = new Map<string, {
    materialName: string;
    unit: string;
    inHouseStock: number;
    siteStock: number;
    totalOnHand: number;
    minimumStock: number;
    reorderLevel: number;
    unitCost: number;
    openMrQuantity: number;
    inTransitPoQuantity: number;
    toProcureQuantity: number;
    sites: Array<{ projectId: number | null; projectName: string; quantity: number }>;
  }>();

  for (const row of allMaterials) {
    const key = `${row.m.name.trim().toLowerCase()}||${row.m.unit.trim().toLowerCase()}`;
    const onHand = Number(row.m.quantityOnHand || 0);
    const isWarehouse = row.m.locationType === "warehouse" || row.m.projectId === null;

    if (!groupMap.has(key)) {
      groupMap.set(key, {
        materialName: row.m.name,
        unit: row.m.unit,
        inHouseStock: 0,
        siteStock: 0,
        totalOnHand: 0,
        minimumStock: Number(row.m.minimumStock || 0),
        reorderLevel: Number(row.m.reorderLevel || 0),
        unitCost: Number(row.m.unitCost || 0),
        openMrQuantity: 0,
        inTransitPoQuantity: 0,
        toProcureQuantity: 0,
        sites: [],
      });
    }

    const item = groupMap.get(key)!;
    if (isWarehouse) {
      item.inHouseStock += onHand;
    } else {
      item.siteStock += onHand;
      item.sites.push({
        projectId: row.m.projectId,
        projectName: row.projectName || `Project #${row.m.projectId}`,
        quantity: onHand,
      });
    }
    item.totalOnHand = item.inHouseStock + item.siteStock;
    if (Number(row.m.minimumStock || 0) > item.minimumStock) {
      item.minimumStock = Number(row.m.minimumStock || 0);
    }
    if (Number(row.m.reorderLevel || 0) > item.reorderLevel) {
      item.reorderLevel = Number(row.m.reorderLevel || 0);
    }
    if (Number(row.m.unitCost || 0) > 0) {
      item.unitCost = Number(row.m.unitCost || 0);
    }
  }

  // Aggregate pending MR quantities
  for (const mr of pendingMrs) {
    if (mr.status === "pending" || mr.status === "approved") {
      for (const [key, item] of groupMap.entries()) {
        if (mr.title.toLowerCase().includes(item.materialName.toLowerCase())) {
          item.openMrQuantity += Number(mr.quantity || 0);
        }
      }
    }
  }

  // Aggregate in-transit PO quantities
  for (const po of activePos) {
    if (["issued", "acknowledged", "in_transit"].includes(po.status)) {
      for (const [key, item] of groupMap.entries()) {
        if (po.description?.toLowerCase().includes(item.materialName.toLowerCase())) {
          item.inTransitPoQuantity += 1;
        }
      }
    }
  }

  // Compute Net To Procure
  for (const item of groupMap.values()) {
    const demand = Math.max(item.minimumStock, item.openMrQuantity);
    item.toProcureQuantity = Math.max(0, demand - item.totalOnHand);
  }

  res.json({
    summary: {
      totalMaterialsTracked: groupMap.size,
      totalInHouseValuation: Array.from(groupMap.values()).reduce(
        (sum, m) => sum + m.inHouseStock * (m.unitCost || 0),
        0
      ),
      totalSiteStockValuation: Array.from(groupMap.values()).reduce(
        (sum, m) => sum + m.siteStock * (m.unitCost || 0),
        0
      ),
      itemsNeedingProcurement: Array.from(groupMap.values()).filter(
        (m) => m.toProcureQuantity > 0
      ).length,
    },
    materials: Array.from(groupMap.values()),
    projects: allProjects,
  });
});

// ============================================================================
// 2. Vendors
// ============================================================================
router.get(["/vendors", "/procurement/vendors"], async (req, res): Promise<void> => {
  const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin", "procurement_officer"]);
  if (!isOrgWide && (!visibleProjectIds || visibleProjectIds.size === 0)) {
    res.json([]);
    return;
  }
  const rows = await db.select().from(vendorsTable).where(eq(vendorsTable.tenantId, tenantId)).orderBy(vendorsTable.name);
  res.json(rows.map(fVendor));
});

router.post(["/vendors", "/procurement/vendors"], async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const me = await resolveRequestUser(req);
  const [v] = await insertReturning(db, vendorsTable, {
      tenantId: Number(me.tenantId) || 1,
      name: b.name,
      contactPerson: b.contactPerson ?? null,
      email: b.email ?? null,
      phone: b.phone ?? null,
      address: b.address ?? null,
      category: b.category ?? null,
      rating: b.rating != null ? String(b.rating) : "0",
      status: b.status ?? "active",
    });
  res.status(201).json(fVendor(v!));
});

router.patch("/vendors/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid vendor id" }); return; }
  const me = await resolveRequestUser(req);
  const [existingPre] = await db.select().from(vendorsTable).where(eq(vendorsTable.id, id)).limit(1);
  if (!assertSameTenant(res, existingPre, me.tenantId, "Vendor")) {
    return;
  }
  const b = req.body ?? {};
  const update: Record<string, unknown> = {};
  for (const k of [
    "name",
    "contactPerson",
    "email",
    "phone",
    "address",
    "category",
    "status",
  ]) {
    if (b[k] !== undefined) update[k] = b[k];
  }
  if (b.rating !== undefined) update.rating = String(b.rating);
  if (Object.keys(update).length === 0) {
    res.json(fVendor(existingPre));
    return;
  }
  const [v] = await updateReturning(db, vendorsTable, and(eq(vendorsTable.id, id), eq(vendorsTable.tenantId, me.tenantId)), update);
  if (!v) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(fVendor(v));
});

// ============================================================================
// 3. Material Requests (Requisition & Approval Flow)
// ============================================================================
router.get(["/material-requests", "/procurement/requests"], async (req, res): Promise<void> => {
  const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin", "procurement_officer"]);
  const projectId = parseOptionalPositiveIntQuery(req, res, "projectId");
  if (projectId === null) return;
  const status = req.query.status as string | undefined;

  if (projectId && !isOrgWide && !visibleProjectIds?.has(projectId)) {
    res.json([]);
    return;
  }

  const conditions: SQL[] = [eq(materialRequestsTable.tenantId, tenantId)];
  if (projectId) conditions.push(eq(materialRequestsTable.projectId, projectId));
  if (status) conditions.push(eq(materialRequestsTable.status, status));

  const baseQuery = db
    .select({
      m: materialRequestsTable,
      p: projectsTable.name,
      u: usersTable.name,
      approver: usersTable.name,
    })
    .from(materialRequestsTable)
    .leftJoin(projectsTable, eq(projectsTable.id, materialRequestsTable.projectId))
    .leftJoin(usersTable, eq(usersTable.id, materialRequestsTable.createdById));

  const rows = conditions.length > 0
    ? await baseQuery.where(and(...conditions)).orderBy(desc(materialRequestsTable.createdAt))
    : await baseQuery.orderBy(desc(materialRequestsTable.createdAt));

  const filtered = isOrgWide
    ? rows
    : rows.filter((r) => r.m.projectId != null && visibleProjectIds?.has(Number(r.m.projectId)));

  res.json(
    filtered.map((r) => ({
      ...fMatReq(r.m),
      projectName: r.p,
      createdByName: r.u,
    }))
  );
});

router.post(["/material-requests", "/procurement/requests"], async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const me = await resolveRequestUser(req);
  const projectIdNum = parsePositiveIntId(b.projectId);
  if (!projectIdNum) {
    res.status(400).json({ error: "Please select a valid project for this material request." });
    return;
  }
  if (!(await ensureProjectAccess(req, res, projectIdNum, ["admin", "procurement_officer"]))) return;

  const firstItem = Array.isArray(b.items) && b.items.length > 0 ? b.items[0] : null;
  const title = b.title || (firstItem ? (b.items.length > 1 ? `${firstItem.materialName || firstItem.title} (+${b.items.length - 1} items)` : (firstItem.materialName || firstItem.title)) : "Material Indent");
  const quantity = b.quantity !== undefined ? String(b.quantity) : (firstItem ? String(firstItem.quantity || 1) : "1");
  const unit = b.unit || (firstItem ? (firstItem.unit || "Nos") : "Nos");

  // Check live warehouse and site stock
  const [siteMat] = await db
    .select()
    .from(materialsTable)
    .where(
      and(
        eq(materialsTable.projectId, projectIdNum),
        eq(materialsTable.name, title)
      )
    )
    .limit(1);

  const tenantId = Number(me.tenantId) || 1;
  const [warehouseMat] = await db
    .select()
    .from(materialsTable)
    .where(
      and(
        eq(materialsTable.tenantId, tenantId),
        isNull(materialsTable.projectId),
        eq(materialsTable.name, title)
      )
    )
    .limit(1);

  const siteStock = Number(siteMat?.quantityOnHand || 0);
  const warehouseStock = Number(warehouseMat?.quantityOnHand || 0);
  const reqQty = Number(quantity || 0);
  const toProcure = Math.max(0, reqQty - (siteStock + warehouseStock));

  const [m] = await insertReturning(db, materialRequestsTable, {
      tenantId,
      projectId: projectIdNum,
      title,
      description: b.description ?? null,
      quantity,
      unit,
      priority: b.priority ?? "medium",
      requiredByDate: toDateOnlyOrNull(b.requiredByDate),
      siteStockAtRequest: String(siteStock),
      warehouseStockAtRequest: String(warehouseStock),
      toProcureQuantity: String(toProcure),
      budgetItemId: b.budgetItemId ? Number(b.budgetItemId) : null,
      createdById: me.id,
    });

  if (m && Array.isArray(b.items) && b.items.length > 0) {
    const itemRows = b.items.map((item: any) => ({
      tenantId,
      mrId: m.id,
      materialName: item.materialName || item.title || "Material Item",
      quantity: String(item.quantity || 1),
      unit: item.unit || "Nos",
      specification: item.specification || null,
      requiredByDate: toDateOnlyOrNull(item.requiredByDate),
    }));
    await db.insert(materialRequestItemsTable).values(itemRows);
  }

  if (m) {
    await emitWorkflowEvent({
      type: "material_request_updated",
      projectId: m.projectId,
      actorId: me.id,
      targetRoles: ["project_manager", "storekeeper"],
      entityType: "material_request",
      entityId: m.id,
      title: `Material Requisition: ${m.title}`,
      message: `${m.quantity} ${m.unit} requested by ${me.name || "Site Engineer"}.`,
      link: `/procurement`,
      auditActivity: `Submitted Material Request #${m.id}: ${m.title}`,
      payload: { status: m.status, title: m.title },
    });
  }

  res.status(201).json(fMatReq(m!));
});

router.get("/material-requests/:id/items", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid material request id" }); return; }
  const [mr] = await db.select().from(materialRequestsTable).where(eq(materialRequestsTable.id, id)).limit(1);
  if (!mr) { res.status(404).json({ error: "Not found" }); return; }
  if (mr.projectId && !(await ensureProjectAccess(req, res, mr.projectId, ["admin", "procurement_officer"]))) return;
  const items = await db
    .select()
    .from(materialRequestItemsTable)
    .where(eq(materialRequestItemsTable.mrId, id));
  res.json(items);
});

router.post("/material-requests/:id/approve", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(materialRequestsTable).where(eq(materialRequestsTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "Material request not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["pending", "submitted"], "approve material request", me?.activeRole)) return;

  const [m] = await updateReturning(db, materialRequestsTable, eq(materialRequestsTable.id, id), {
      status: "approved",
      approvedById: me.id,
      approvedAt: new Date(),
    });

  await emitWorkflowEvent({
    type: "mr_updated",
    projectId: m!.projectId,
    actorId: me.id,
    targetRoles: ["procurement_officer", "storekeeper"],
    targetUserIds: [m!.createdById],
    entityType: "material_request",
    entityId: m!.id,
    title: "Material Request Approved",
    message: `MR "${m!.title}" (${m!.quantity} ${m!.unit}) approved by ${me.name} and queued for fulfillment/RFQ.`,
    link: `/procurement`,
    auditActivity: `Approved Material Request #${m!.id}: ${m!.title}`,
    payload: { status: "approved", mrId: m!.id },
  });

  res.json(fMatReq(m!));
});

router.post("/material-requests/:id/reject", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(materialRequestsTable).where(eq(materialRequestsTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "Material request not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["pending", "submitted"], "reject material request", me?.activeRole)) return;
  const reason = (req.body?.reason || "Material request rejected by reviewer.").toString();

  const [m] = await updateReturning(db, materialRequestsTable, eq(materialRequestsTable.id, id), {
      status: "rejected",
      rejectionReason: reason,
      approvedById: me.id,
      approvedAt: new Date(),
    });

  await emitWorkflowEvent({
    type: "mr_updated",
    projectId: m!.projectId,
    actorId: me.id,
    targetUserIds: [m!.createdById],
    entityType: "material_request",
    entityId: m!.id,
    title: "Material Request Rejected",
    message: `Your request "${m!.title}" was rejected: ${reason}`,
    link: `/procurement`,
    auditActivity: `Rejected Material Request #${m!.id}: ${reason}`,
    payload: { status: "rejected", mrId: m!.id, reason },
  });

  res.json(fMatReq(m!));
});

router.post("/material-requests/:id/transfer", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);

  const [mr] = await db
    .select()
    .from(materialRequestsTable)
    .where(eq(materialRequestsTable.id, id));

  if (!mr) {
    res.status(404).json({ error: "Material request not found" });
    return;
  }

  const transferQty = req.body?.quantity != null ? String(req.body.quantity) : mr.quantity;
  const transferNum = await generateNumber("TR", stockTransfersTable);

  const [transfer] = await insertReturning(db, stockTransfersTable, {
      tenantId: Number(me.tenantId) || 1,
      transferNumber: transferNum,
      materialName: mr.title,
      fromProjectId: null, // Central Warehouse
      toProjectId: mr.projectId,
      quantity: transferQty,
      unit: mr.unit,
      status: "pending",
      notes: `Initiated from Material Request #${mr.id}`,
      createdById: me.id,
    });

  // Mark MR approved/in-flight rather than prematurely fulfilled before physical receipt
  if (mr.status === "pending") {
    await db
      .update(materialRequestsTable)
      .set({ status: "approved", approvedById: me.id, approvedAt: new Date() })
      .where(eq(materialRequestsTable.id, id));
  }

  res.status(201).json(fTransfer(transfer!));
});

router.patch("/material-requests/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid material request id" }); return; }
  const update: Record<string, unknown> = {};
  if (req.body?.status !== undefined) update.status = req.body.status;
  if (req.body?.priority !== undefined) update.priority = req.body.priority;
  if (req.body?.rejectionReason !== undefined) update.rejectionReason = req.body.rejectionReason;
  if (Object.keys(update).length === 0) {
    const [existing] = await db.select().from(materialRequestsTable).where(eq(materialRequestsTable.id, id)).limit(1);
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }
    res.json(fMatReq(existing));
    return;
  }

  const [m] = await updateReturning(db, materialRequestsTable, eq(materialRequestsTable.id, id), update);

  if (!m) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await emitWorkflowEvent({
    type: "mr_updated",
    tenantId: m.tenantId,
    projectId: m.projectId,
    entityType: "material_request",
    entityId: m.id,
    title: `Material Request Updated: ${m.title}`,
    message: `${m.title} status is now ${m.status}.`,
    link: `/projects/${m.projectId}`,
    payload: { id: m.id, status: m.status },
  });
  res.json(fMatReq(m));
});

// ============================================================================
// 4. Stock Transfers (In-House Warehouse <-> Project Sites)
// ============================================================================
router.get(["/stock-transfers", "/procurement/transfers"], async (req, res): Promise<void> => {
  const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin", "procurement_officer"]);
  const rows = await db
    .select({
      t: stockTransfersTable,
      toProject: projectsTable.name,
      creator: usersTable.name,
    })
    .from(stockTransfersTable)
    .leftJoin(projectsTable, eq(projectsTable.id, stockTransfersTable.toProjectId))
    .leftJoin(usersTable, eq(usersTable.id, stockTransfersTable.createdById))
    .where(eq(stockTransfersTable.tenantId, tenantId))
    .orderBy(desc(stockTransfersTable.createdAt));

  const filtered = isOrgWide
    ? rows
    : rows.filter(
        (r) =>
          (r.t.toProjectId != null && visibleProjectIds?.has(Number(r.t.toProjectId))) ||
          (r.t.fromProjectId != null && visibleProjectIds?.has(Number(r.t.fromProjectId)))
      );

  res.json(
    filtered.map((r) => ({
      ...fTransfer(r.t),
      fromLocationName: r.t.fromProjectId ? `Project #${r.t.fromProjectId}` : "Central In-House Warehouse",
      toLocationName: r.toProject || `Project #${r.t.toProjectId}`,
      createdByName: r.creator,
    }))
  );
});

router.post(["/stock-transfers", "/procurement/transfers"], async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const me = await resolveRequestUser(req);
  const transferNum = await generateNumber("TR", stockTransfersTable);

  const [t] = await insertReturning(db, stockTransfersTable, {
      tenantId: Number(me.tenantId) || 1,
      transferNumber: transferNum,
      materialName: b.materialName,
      fromProjectId: b.fromProjectId ?? null,
      toProjectId: b.toProjectId,
      quantity: String(b.quantity),
      unit: b.unit,
      status: "pending",
      notes: b.notes ?? null,
      createdById: me.id,
    });

  if (t) {
    await emitWorkflowEvent({
      type: "stock_transfer_updated",
      tenantId: Number(me.tenantId) || 1,
      projectId: Number(b.toProjectId) || null,
      actorId: me.id,
      targetRoles: ["admin", "project_manager", "storekeeper", "procurement_officer"],
      entityType: "stock_transfer",
      entityId: t.id,
      title: `Stock Transfer Created: ${t.transferNumber}`,
      message: `${t.quantity} ${t.unit} of ${t.materialName} requested by ${me.name}.`,
      link: `/procurement/stock`,
      auditActivity: `Created stock transfer ${t.transferNumber}`,
      payload: { id: t.id, status: t.status },
    });
  }

  res.status(201).json(fTransfer(t!));
});

router.post("/stock-transfers/:id/dispatch", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [pre] = await db.select().from(stockTransfersTable).where(eq(stockTransfersTable.id, id));
  if (!pre) {
    res.status(404).json({ error: "Transfer not found" });
    return;
  }
  if (!assertTransition(res, pre.status, ["pending"], "dispatch stock transfer", me?.activeRole)) return;

  const updated = await db.transaction(async (tx) => {
    const [t] = await tx.select().from(stockTransfersTable).where(eq(stockTransfersTable.id, id));
    if (!t) return null;

    // Deduct from source warehouse or site
    const sourceCondition = t.fromProjectId
      ? and(eq(materialsTable.projectId, t.fromProjectId), eq(materialsTable.name, t.materialName))
      : and(isNull(materialsTable.projectId), eq(materialsTable.name, t.materialName));

    const [sourceMat] = await tx.select().from(materialsTable).where(sourceCondition).limit(1);

    if (sourceMat) {
      const cur = Number(sourceMat.quantityOnHand || 0);
      const toDeduct = Number(t.quantity);
      await tx
        .update(materialsTable)
        .set({ quantityOnHand: String(Math.max(0, cur - toDeduct)) })
        .where(eq(materialsTable.id, sourceMat.id));
    }

    const [upd] = await updateReturning(tx, stockTransfersTable, eq(stockTransfersTable.id, id), {
        status: "dispatched",
        dispatchDate: new Date(),
      });

    return upd;
  });

  if (!updated) {
    res.status(404).json({ error: "Transfer not found" });
    return;
  }

  await emitWorkflowEvent({
    type: "stock_transfer_updated",
    projectId: updated.toProjectId,
    actorId: me.id,
    targetRoles: ["storekeeper"],
    entityType: "stock_transfer",
    entityId: updated.id,
    title: `Stock Dispatched: ${updated.transferNumber}`,
    message: `${updated.quantity} ${updated.unit} of ${updated.materialName} dispatched to site.`,
    link: `/procurement/stock`,
    auditActivity: `Dispatched Stock Transfer ${updated.transferNumber}`,
    payload: { status: updated.status },
  });

  res.json(fTransfer(updated));
});

router.post("/stock-transfers/:id/receive", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [pre] = await db.select().from(stockTransfersTable).where(eq(stockTransfersTable.id, id));
  if (!pre) {
    res.status(404).json({ error: "Transfer not found" });
    return;
  }
  if (!assertTransition(res, pre.status, ["dispatched"], "receive stock transfer", me?.activeRole)) return;

  const updated = await db.transaction(async (tx) => {
    const [t] = await tx.select().from(stockTransfersTable).where(eq(stockTransfersTable.id, id));
    if (!t) return null;

    // Credit to destination project site
    const destCondition = and(
      eq(materialsTable.projectId, t.toProjectId),
      eq(materialsTable.name, t.materialName)
    );
    const [destMat] = await tx.select().from(materialsTable).where(destCondition).limit(1);

    if (destMat) {
      const cur = Number(destMat.quantityOnHand || 0);
      await tx
        .update(materialsTable)
        .set({ quantityOnHand: String(cur + Number(t.quantity)) })
        .where(eq(materialsTable.id, destMat.id));
    } else {
      await tx.insert(materialsTable).values({
        projectId: t.toProjectId,
        name: t.materialName,
        unit: t.unit,
        locationType: "site",
        quantityOnHand: String(t.quantity),
        quantityCommitted: "0",
        quantityConsumed: "0",
        minimumStock: "0",
        reorderLevel: "0",
      });
    }

    const [upd] = await updateReturning(tx, stockTransfersTable, eq(stockTransfersTable.id, id), {
        status: "received",
        receivedDate: new Date(),
      });

    // If transfer was created from an approved Material Request, mark it fulfilled upon physical receipt
    const mrMatch = t.notes?.match(/Material Request #(\d+)/i);
    if (mrMatch && mrMatch[1]) {
      await tx
        .update(materialRequestsTable)
        .set({ status: "fulfilled" })
        .where(eq(materialRequestsTable.id, Number(mrMatch[1])));
    }

    return upd;
  });

  if (!updated) {
    res.status(404).json({ error: "Transfer not found" });
    return;
  }

  await emitWorkflowEvent({
    type: "stock_transfer_updated",
    projectId: updated.toProjectId,
    actorId: me.id,
    targetRoles: ["project_manager", "procurement_officer"],
    targetUserIds: [updated.createdById],
    entityType: "stock_transfer",
    entityId: updated.id,
    title: `Stock Transfer Received: ${updated.transferNumber}`,
    message: `${updated.quantity} ${updated.unit} of ${updated.materialName} credited to site store.`,
    link: `/procurement/stock`,
    auditActivity: `Received Stock Transfer ${updated.transferNumber}`,
    payload: { status: updated.status },
  });

  res.json(fTransfer(updated));
});

// ============================================================================
// 5. RFQs & Quotation Comparison (L1 Matrix)
// ============================================================================
router.get("/rfqs", async (req, res): Promise<void> => {
  const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin", "procurement_officer"]);
  const rows = await db
    .select({ r: rfqsTable, p: projectsTable.name })
    .from(rfqsTable)
    .leftJoin(projectsTable, eq(projectsTable.id, rfqsTable.projectId))
    .where(eq(rfqsTable.tenantId, tenantId))
    .orderBy(desc(rfqsTable.createdAt));
  const filtered = isOrgWide
    ? rows
    : rows.filter((r) => r.r.projectId != null && visibleProjectIds?.has(Number(r.r.projectId)));
  res.json(filtered.map((r) => ({ ...r.r, projectName: r.p })));
});

router.post("/rfqs", async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const me = await resolveRequestUser(req);
  if (b.projectId && !(await ensureProjectAccess(req, res, b.projectId, ["admin", "procurement_officer"]))) return;
  const [r] = await insertReturning(db, rfqsTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId: b.projectId,
      materialRequestId: b.materialRequestId ?? null,
      title: b.title,
      description: b.description ?? null,
      deadlineDate: toDateOnlyOrNull(b.deadlineDate),
      termsAndConditions: b.termsAndConditions ?? null,
      invitedVendorIds: b.invitedVendorIds ? JSON.stringify(b.invitedVendorIds) : null,
      createdById: me.id,
    });
  if (r) {
    await emitWorkflowEvent({
      type: "rfq_updated",
      tenantId: Number(me.tenantId) || 1,
      projectId: r.projectId,
      actorId: me.id,
      targetRoles: ["admin", "project_manager", "procurement_officer"],
      entityType: "rfq",
      entityId: r.id,
      auditActivity: `Created RFQ '${r.title}'`,
      payload: { id: r.id, status: r.status },
    });
  }
  res.status(201).json(r);
});

router.get("/rfqs/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid RFQ id" }); return; }
  const [r] = await db
    .select({ r: rfqsTable, p: projectsTable.name })
    .from(rfqsTable)
    .leftJoin(projectsTable, eq(projectsTable.id, rfqsTable.projectId))
    .where(eq(rfqsTable.id, id));

  if (!r) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (r.r.projectId && !(await ensureProjectAccess(req, res, r.r.projectId, ["admin", "procurement_officer"]))) return;

  const quotations = await db
    .select({
      q: quotationsTable,
      vn: vendorsTable.name,
      rating: vendorsTable.rating,
    })
    .from(quotationsTable)
    .leftJoin(vendorsTable, eq(vendorsTable.id, quotationsTable.vendorId))
    .where(eq(quotationsTable.rfqId, id))
    .orderBy(quotationsTable.amount);

  // Mark lowest quote as L1
  const sortedQuotes = quotations.map((q, idx) => ({
    ...fQuote(q.q),
    vendorName: q.vn,
    vendorRating: Number(q.rating || 0),
    isL1: idx === 0,
  }));

  res.json({
    ...r.r,
    projectName: r.p,
    quotations: sortedQuotes,
  });
});

router.post("/rfqs/:id/send", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(rfqsTable).where(eq(rfqsTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "RFQ not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["draft", "sent"], "send RFQ", me?.activeRole)) return;
  const vendorIds = req.body?.vendorIds;

  const [r] = await updateReturning(db, rfqsTable, eq(rfqsTable.id, id), {
      status: "sent",
      invitedVendorIds: vendorIds ? JSON.stringify(vendorIds) : undefined,
    });

  await emitWorkflowEvent({
    type: "rfq_updated",
    projectId: r!.projectId,
    actorId: me.id,
    targetRoles: ["procurement_officer", "project_manager"],
    entityType: "rfq",
    entityId: r!.id,
    auditActivity: `Sent RFQ #${r!.id}: ${r!.title}`,
    payload: { status: r!.status },
  });
  res.json(r);
});

router.post("/rfqs/:id/convert-to-po", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);

  const [rfq] = await db.select().from(rfqsTable).where(eq(rfqsTable.id, id));
  if (!rfq) {
    res.status(404).json({ error: "RFQ not found" });
    return;
  }
  if (!assertTransition(res, rfq.status, ["draft", "sent", "quotes_received"], "convert RFQ to PO", me?.activeRole, false)) return;

  // Find selected quote or specified quote
  let quoteId = req.body?.quotationId;
  let quote;
  if (quoteId) {
    [quote] = await db
      .select()
      .from(quotationsTable)
      .where(and(eq(quotationsTable.id, Number(quoteId)), eq(quotationsTable.rfqId, id)));
  } else {
    [quote] = await db
      .select()
      .from(quotationsTable)
      .where(and(eq(quotationsTable.rfqId, id), eq(quotationsTable.isSelected, true)));
  }

  if (!quote) {
    // Fall back to lowest quote
    const [lowest] = await db
      .select()
      .from(quotationsTable)
      .where(eq(quotationsTable.rfqId, id))
      .orderBy(quotationsTable.amount)
      .limit(1);
    quote = lowest;
  }

  if (!quote) {
    res.status(400).json({ error: "No quotations received for this RFQ yet." });
    return;
  }

  // Mark winning quote as selected
  await db.update(quotationsTable).set({ isSelected: false }).where(eq(quotationsTable.rfqId, id));
  await db.update(quotationsTable).set({ isSelected: true }).where(eq(quotationsTable.id, quote.id));

  const poNumber = await generateNumber("PO", purchaseOrdersTable);
  const deliveryDays = quote.deliveryDays || 7;
  const targetDate = new Date(Date.now() + deliveryDays * 86400000).toISOString().split("T")[0];

  let linkedBudgetItemId: number | null = null;
  if (rfq.materialRequestId) {
    const [linkedMr] = await db
      .select({ budgetItemId: materialRequestsTable.budgetItemId })
      .from(materialRequestsTable)
      .where(eq(materialRequestsTable.id, rfq.materialRequestId))
      .limit(1);
    linkedBudgetItemId = linkedMr?.budgetItemId ?? null;
  }

  const [po] = await insertReturning(db, purchaseOrdersTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId: rfq.projectId,
      vendorId: quote.vendorId,
      poNumber,
      description: `Purchase for ${rfq.title}`,
      totalAmount: quote.amount,
      deliveryDate: targetDate,
      status: "issued",
      inspectionStatus: "pending",
      rfqId: rfq.id,
      quotationId: quote.id,
      materialRequestId: rfq.materialRequestId,
      budgetItemId: linkedBudgetItemId,
      createdById: me.id,
    });

  await db.update(rfqsTable).set({ status: "awarded" }).where(eq(rfqsTable.id, id));
  if (rfq.materialRequestId) {
    await db
      .update(materialRequestsTable)
      .set({ status: "ordered" })
      .where(eq(materialRequestsTable.id, rfq.materialRequestId));
  }

  const poAmtStr = await formatTenantMoney(po!.totalAmount, Number(me.tenantId) || 1);
  await emitWorkflowEvent({
    type: "po_updated",
    projectId: po!.projectId,
    actorId: me.id,
    targetRoles: ["project_manager", "storekeeper", "accountant"],
    entityType: "purchase_order",
    entityId: po!.id,
    title: `Purchase Order Issued: ${po!.poNumber}`,
    message: `${po!.poNumber} (${poAmtStr}) awarded from ${rfq.title}.`,
    link: `/procurement/orders`,
    auditActivity: `Awarded RFQ #${rfq.id} -> PO ${po!.poNumber}`,
    payload: { status: po!.status, poNumber: po!.poNumber },
  });

  res.status(201).json(fPo(po!));
});

router.patch("/rfqs/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid RFQ id" }); return; }
  const b = req.body ?? {};
  const update: Record<string, unknown> = {};
  for (const k of ["status", "title", "description", "deadlineDate", "termsAndConditions"]) {
    if (b[k] !== undefined) update[k] = b[k];
  }
  if (Object.keys(update).length === 0) {
    const [existing] = await db.select().from(rfqsTable).where(eq(rfqsTable.id, id)).limit(1);
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }
    res.json(existing);
    return;
  }
  const [r] = await updateReturning(db, rfqsTable, eq(rfqsTable.id, id), update);
  if (!r) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(r);
});

router.post("/rfqs/:rfqId/quotations", async (req, res): Promise<void> => {
  const rfqId = requireParamId(req, res, "rfqId");
  if (rfqId === null) return;
  const me = await resolveRequestUser(req);
  const b = req.body ?? {};
  const vendorIdNum = parsePositiveIntId(b.vendorId);
  const amountNum = Number(b.amount);
  if (!vendorIdNum || !Number.isFinite(amountNum) || amountNum < 0) {
    res.status(400).json({ error: "Please select a valid vendor and enter a valid quotation amount." });
    return;
  }

  const [q] = await insertReturning(db, quotationsTable, {
      tenantId: Number(me.tenantId) || 1,
      rfqId,
      vendorId: vendorIdNum,
      amount: String(amountNum),
      unitPrice: b.unitPrice != null ? String(b.unitPrice) : null,
      taxAmount: b.taxAmount != null ? String(b.taxAmount) : null,
      freightCharges: b.freightCharges != null ? String(b.freightCharges) : null,
      deliveryDays: b.deliveryDays || 7,
      paymentTerms: b.paymentTerms ?? null,
      notes: b.notes ?? null,
    });

  await db
    .update(rfqsTable)
    .set({ status: "quotes_received" })
    .where(eq(rfqsTable.id, rfqId));

  res.status(201).json(fQuote(q!));
});

router.post("/quotations/:id/select", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const [q] = await db
    .select()
    .from(quotationsTable)
    .where(eq(quotationsTable.id, id));
  if (!q) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await db
    .update(quotationsTable)
    .set({ isSelected: false })
    .where(eq(quotationsTable.rfqId, q.rfqId));
  const [updated] = await updateReturning(db, quotationsTable, eq(quotationsTable.id, id), { isSelected: true });
  await db
    .update(rfqsTable)
    .set({ status: "awarded" })
    .where(eq(rfqsTable.id, q.rfqId));
  res.json(fQuote(updated!));
});

// ============================================================================
// 6. Purchase Orders (PO Tracking, Inspection, & Auto-Fulfillment)
// ============================================================================
router.get(["/purchase-orders", "/procurement/orders"], async (req, res): Promise<void> => {
  const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin", "procurement_officer"]);
  const rows = await db
    .select({
      po: purchaseOrdersTable,
      p: projectsTable.name,
      vn: vendorsTable.name,
    })
    .from(purchaseOrdersTable)
    .leftJoin(projectsTable, eq(projectsTable.id, purchaseOrdersTable.projectId))
    .leftJoin(vendorsTable, eq(vendorsTable.id, purchaseOrdersTable.vendorId))
    .where(eq(purchaseOrdersTable.tenantId, tenantId))
    .orderBy(desc(purchaseOrdersTable.createdAt));
  const filtered = isOrgWide
    ? rows
    : rows.filter((r) => r.po.projectId != null && visibleProjectIds?.has(Number(r.po.projectId)));
  res.json(
    filtered.map((r) => ({ ...fPo(r.po), projectName: r.p, vendorName: r.vn }))
  );
});

router.post(["/purchase-orders", "/procurement/orders"], async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const me = await resolveRequestUser(req);
  const tenantId = Number(me.tenantId) || 1;
  const projectIdNum = parsePositiveIntId(b.projectId);
  const vendorIdNum = parsePositiveIntId(b.vendorId);
  const totalAmountNum = Number(b.totalAmount);
  if (!projectIdNum || !vendorIdNum || !Number.isFinite(totalAmountNum) || totalAmountNum < 0) {
    res.status(400).json({ error: "Please select a valid project, vendor, and purchase order amount." });
    return;
  }
  if (!(await ensureProjectAccess(req, res, projectIdNum, ["admin", "procurement_officer"]))) return;
  const poNumber =
    b.poNumber || (await generateNumber("PO", purchaseOrdersTable));
  const [po] = await insertReturning(db, purchaseOrdersTable, {
      tenantId,
      projectId: projectIdNum,
      vendorId: vendorIdNum,
      materialRequestId: b.materialRequestId ? Number(b.materialRequestId) : null,
      budgetItemId: b.budgetItemId ? Number(b.budgetItemId) : null,
      rfqId: b.rfqId ? Number(b.rfqId) : null,
      quotationId: b.quotationId ? Number(b.quotationId) : null,
      poNumber,
      description: b.description ?? null,
      totalAmount: String(totalAmountNum),
      deliveryDate: toDateOnlyOrNull(b.deliveryDate),
      deliveryDestination: b.deliveryDestination ?? "site",
      status: b.status ?? "draft",
      createdById: me.id,
    });
  if (po && po.status === "issued") {
    emitErpWebhookEvent(tenantId, "po.issued", {
      poId: po.id,
      poNumber: po.poNumber,
      projectId: po.projectId,
      vendorId: po.vendorId,
      totalAmount: Number(po.totalAmount),
    });
  }
  if (po) {
    await emitWorkflowEvent({
      type: "po_updated",
      tenantId,
      projectId: po.projectId,
      actorId: me.id,
      targetRoles: ["admin", "project_manager", "engineer", "storekeeper", "accountant"],
      entityType: "purchase_order",
      entityId: po.id,
      title: `Purchase Order ${po.status === "issued" ? "Issued" : "Created"}: ${po.poNumber}`,
      message: `${po.poNumber} created by ${me.name}.`,
      link: `/procurement/orders`,
      auditActivity: `Created PO ${po.poNumber} (${po.status})`,
      payload: { id: po.id, status: po.status },
    });
  }
  res.status(201).json(fPo(po!));
});

router.post("/purchase-orders/:id/issue", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(purchaseOrdersTable).where(eq(purchaseOrdersTable.id, id)).limit(1);
  if (!assertSameTenant(res, existing, me.tenantId, "Purchase Order")) {
    return;
  }
  if (!assertTransition(res, existing.status, ["draft"], "issue purchase order", me?.activeRole)) return;
  const [po] = await updateReturning(db, purchaseOrdersTable, and(eq(purchaseOrdersTable.id, id), eq(purchaseOrdersTable.tenantId, me.tenantId)), { status: "issued" });
  if (po) {
    emitErpWebhookEvent(me.tenantId, "po.issued", {
      poId: po.id,
      poNumber: po.poNumber,
      projectId: po.projectId,
      vendorId: po.vendorId,
      totalAmount: Number(po.totalAmount),
    });
    await emitWorkflowEvent({
      type: "po_updated",
      tenantId: me.tenantId,
      projectId: po.projectId,
      actorId: me.id,
      targetRoles: ["admin", "project_manager", "engineer", "storekeeper", "accountant"],
      entityType: "purchase_order",
      entityId: po.id,
      title: `PO Issued: ${po.poNumber}`,
      message: `${po.poNumber} was issued to vendor by ${me.name}.`,
      link: `/procurement/orders`,
      auditActivity: `Issued PO ${po.poNumber}`,
      payload: { id: po.id, status: "issued" },
    });
  }
  res.json(fPo(po!));
});

router.post("/purchase-orders/:id/acknowledge", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const today = new Date().toISOString().split("T")[0];

  const [po] = await updateReturning(db, purchaseOrdersTable, eq(purchaseOrdersTable.id, id), {
      status: "acknowledged",
      acknowledgmentDate: today,
    });

  if (!po) {
    res.status(404).json({ error: "PO not found" });
    return;
  }
  await emitWorkflowEvent({
    type: "po_updated",
    tenantId: po.tenantId,
    projectId: po.projectId,
    entityType: "purchase_order",
    entityId: po.id,
    title: `PO Acknowledged: ${po.poNumber}`,
    message: `Vendor acknowledged ${po.poNumber}.`,
    link: `/procurement/orders`,
    payload: { id: po.id, status: "acknowledged" },
  });
  res.json(fPo(po));
});

router.post("/purchase-orders/:id/track", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const b = req.body ?? {};

  const [po] = await updateReturning(db, purchaseOrdersTable, eq(purchaseOrdersTable.id, id), {
      status: "in_transit",
      trackingNumber: b.trackingNumber ?? undefined,
      transporterName: b.transporterName ?? undefined,
      deliveryDate: b.expectedDeliveryDate !== undefined ? toDateOnlyOrNull(b.expectedDeliveryDate) : undefined,
    });

  if (!po) {
    res.status(404).json({ error: "PO not found" });
    return;
  }
  await emitWorkflowEvent({
    type: "po_updated",
    tenantId: po.tenantId,
    projectId: po.projectId,
    entityType: "purchase_order",
    entityId: po.id,
    title: `PO Acknowledged: ${po.poNumber}`,
    message: `Vendor acknowledged ${po.poNumber}.`,
    link: `/procurement/orders`,
    payload: { id: po.id, status: "acknowledged" },
  });
  res.json(fPo(po));
});

router.post("/purchase-orders/:id/follow-up", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const [existing] = await db.select().from(purchaseOrdersTable).where(eq(purchaseOrdersTable.id, id));

  if (!existing) {
    res.status(404).json({ error: "PO not found" });
    return;
  }

  const count = (existing.followUpCount || 0) + 1;
  const newNotes = req.body?.notes
    ? `${existing.followUpNotes ? existing.followUpNotes + "\n" : ""}[${new Date().toLocaleDateString()}] ${req.body.notes}`
    : existing.followUpNotes;

  const [po] = await updateReturning(db, purchaseOrdersTable, eq(purchaseOrdersTable.id, id), {
      followUpCount: count,
      lastFollowUpDate: new Date(),
      followUpNotes: newNotes,
    });

  res.json(fPo(po!));
});

router.post("/purchase-orders/:id/receive", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const [existing] = await db.select().from(purchaseOrdersTable).where(eq(purchaseOrdersTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "PO not found" });
    return;
  }
  if (!assertTransition(res, existing.status, ["issued", "acknowledged", "in_transit"], "mark PO received", me?.activeRole)) return;

  const [po] = await updateReturning(db, purchaseOrdersTable, eq(purchaseOrdersTable.id, id), { status: "received" });

  await emitWorkflowEvent({
    type: "po_updated",
    projectId: po!.projectId,
    actorId: me.id,
    targetRoles: ["qa_engineer", "engineer", "procurement_officer"],
    entityType: "purchase_order",
    entityId: po!.id,
    title: `PO Received at Site Gate: ${po!.poNumber}`,
    message: `${po!.poNumber} logged as received; pending QC/GRN inspection.`,
    link: `/procurement/orders`,
    auditActivity: `Marked PO ${po!.poNumber} received at gate`,
    payload: { status: po!.status, poNumber: po!.poNumber },
  });
  res.json(fPo(po!));
});

router.post("/purchase-orders/:id/inspect", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const { passed, notes, quantityReceived } = req.body ?? {};

  const [po] = await db.select().from(purchaseOrdersTable).where(eq(purchaseOrdersTable.id, id));
  if (!po) {
    res.status(404).json({ error: "PO not found" });
    return;
  }
  if (!assertTransition(res, po.inspectionStatus || "pending", ["pending", "not_inspected", "failed", "partial"], "inspect purchase order", me?.activeRole, false)) {
    return;
  }

  if (passed) {
    const grnNumber = await generateNumber("GRN", purchaseOrdersTable);
    const updatedPo = await db.transaction(async (tx) => {
      const [upd] = await updateReturning(tx, purchaseOrdersTable, eq(purchaseOrdersTable.id, id), {
          inspectionStatus: "passed",
          status: "delivered",
          inspectedById: me.id,
          inspectedAt: new Date(),
          inspectionNotes: notes || "Quality check approved. All materials conforming to specification.",
          grnNumber,
        });

      // 1. Credit Stock (Site or Central Warehouse)
      const targetProjectId = po.deliveryDestination === "warehouse" ? null : po.projectId;
      const cleanedDesc = (po.description || "").replace(/^(Purchase for |PO for |RFQ:\s*)/i, "").trim();
      const materialName = (req.body?.materialName && String(req.body.materialName).trim()) || cleanedDesc || "Procured Material";
      const materialUnit = (req.body?.unit && String(req.body.unit).trim()) || "Nos";
      const parsedQty = Number(quantityReceived);
      const qtyToAdd = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 1;

      const condition = targetProjectId
        ? and(eq(materialsTable.tenantId, Number(me.tenantId) || 1), eq(materialsTable.projectId, targetProjectId), eq(materialsTable.name, materialName))
        : and(eq(materialsTable.tenantId, Number(me.tenantId) || 1), isNull(materialsTable.projectId), eq(materialsTable.name, materialName));

      const [existingMat] = await tx.select().from(materialsTable).where(condition).limit(1);

      if (existingMat) {
        await tx
          .update(materialsTable)
          .set({
            quantityOnHand: String(Number(existingMat.quantityOnHand || 0) + qtyToAdd),
          })
          .where(eq(materialsTable.id, existingMat.id));
      } else {
        await tx.insert(materialsTable).values({
          tenantId: Number(me.tenantId) || 1,
          projectId: targetProjectId,
          name: materialName,
          unit: materialUnit,
          locationType: targetProjectId ? "site" : "warehouse",
          quantityOnHand: String(qtyToAdd),
          quantityCommitted: "0",
          quantityConsumed: "0",
          minimumStock: "10",
          reorderLevel: "5",
          unitCost: String(Math.round(Number(po.totalAmount) / qtyToAdd)),
        });
      }

      // 2. Mark linked MR fulfilled if exists
      if (po.materialRequestId) {
        await tx
          .update(materialRequestsTable)
          .set({ status: "fulfilled" })
          .where(eq(materialRequestsTable.id, po.materialRequestId));
      }

      // 3. Reserve committed budget cleanly without double-counting AP actual spend
      if (po.projectId) {
        const projectBudgets = await tx
          .select()
          .from(budgetItemsTable)
          .where(eq(budgetItemsTable.projectId, po.projectId));
        const budgetItem =
          (po.budgetItemId ? projectBudgets.find((b) => Number(b.id) === Number(po.budgetItemId)) : undefined) ||
          projectBudgets[0];

        if (budgetItem) {
          const curCommitted = Number(budgetItem.committed || 0);
          await tx
            .update(budgetItemsTable)
            .set({
              committed: String(curCommitted + Number(po.totalAmount)),
            })
            .where(eq(budgetItemsTable.id, budgetItem.id));
        }
      }

      // 4. Log Audit
      await tx.insert(auditLogsTable).values({
        userId: me.id,
        activity: `Quality Inspection Passed for ${po.poNumber} (GRN: ${grnNumber}). Stock credited & commitment logged.`,
        resourceType: "purchase_order",
        resourceId: po.id,
        status: "success",
      });

      return upd;
    });

    await emitWorkflowEvent({
      type: "po_updated",
      projectId: po.projectId,
      actorId: me.id,
      targetRoles: ["accountant", "project_manager", "procurement_officer"],
      entityType: "purchase_order",
      entityId: po.id,
      title: `GRN Inspection Passed: ${po.poNumber}`,
      message: `${po.poNumber} inspected & passed (${grnNumber}). Ready for 3-way AP invoice matching.`,
      link: `/finance/ap`,
      payload: { status: updatedPo!.status, inspectionStatus: "passed", grnNumber },
    });

    res.json(fPo(updatedPo!));
  } else {
    // Quality Rejected branch in atomic transaction
    const updatedPo = await db.transaction(async (tx) => {
      const [upd] = await updateReturning(tx, purchaseOrdersTable, eq(purchaseOrdersTable.id, id), {
          inspectionStatus: "failed",
          status: "rejected_and_returned",
          inspectedById: me.id,
          inspectedAt: new Date(),
          inspectionNotes: notes || "Quality check failed. Material returned to vendor.",
        });

      await tx.insert(auditLogsTable).values({
        userId: me.id,
        activity: `Quality Inspection Rejected for ${po.poNumber}. Material returned to vendor.`,
        resourceType: "purchase_order",
        resourceId: po.id,
        status: "rejected",
      });

      return upd;
    });

    await emitWorkflowEvent({
      type: "po_updated",
      projectId: po.projectId,
      actorId: me.id,
      targetRoles: ["procurement_officer", "project_manager"],
      entityType: "purchase_order",
      entityId: po.id,
      title: `GRN Inspection Failed: ${po.poNumber}`,
      message: `${po.poNumber} failed QC and was returned to vendor.`,
      link: `/procurement/orders`,
      payload: { status: updatedPo!.status, inspectionStatus: "failed" },
    });

    res.json(fPo(updatedPo!));
  }
});

router.patch("/purchase-orders/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid PO id" }); return; }
  const b = req.body ?? {};
  const update: Record<string, unknown> = {};
  if (b.status !== undefined) update.status = b.status;
  if (b.inspectionStatus !== undefined) update.inspectionStatus = b.inspectionStatus;
  if (b.trackingNumber !== undefined) update.trackingNumber = b.trackingNumber;
  if (b.transporterName !== undefined) update.transporterName = b.transporterName;
  if (Object.keys(update).length === 0) {
    const [existing] = await db.select().from(purchaseOrdersTable).where(eq(purchaseOrdersTable.id, id)).limit(1);
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }
    res.json(fPo(existing));
    return;
  }

  const [po] = await updateReturning(db, purchaseOrdersTable, eq(purchaseOrdersTable.id, id), update);

  if (!po) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await emitWorkflowEvent({
    type: "po_updated",
    tenantId: po.tenantId,
    projectId: po.projectId,
    entityType: "purchase_order",
    entityId: po.id,
    title: b.status ? `PO Status Updated: ${po.poNumber}` : undefined,
    message: b.status ? `${po.poNumber} status changed to ${po.status}.` : undefined,
    link: `/procurement/orders`,
    payload: { id: po.id, status: po.status },
  });
  res.json(fPo(po));
});

// ============================================================================
// 7. Materials & Site Consumption
// ============================================================================
router.get(["/materials", "/procurement/materials"], async (req, res): Promise<void> => {
  const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin", "procurement_officer"]);
  const rows = await db
    .select({ m: materialsTable, p: projectsTable.name })
    .from(materialsTable)
    .leftJoin(projectsTable, eq(projectsTable.id, materialsTable.projectId))
    .where(eq(materialsTable.tenantId, tenantId))
    .orderBy(materialsTable.name);
  const filtered = isOrgWide
    ? rows
    : rows.filter((r) => r.m.projectId != null && visibleProjectIds?.has(Number(r.m.projectId)));
  res.json(filtered.map((r) => ({ ...fMat(r.m), projectName: r.p })));
});

router.post(["/materials", "/procurement/materials"], async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const me = await resolveRequestUser(req);
  if (b.projectId && !(await ensureProjectAccess(req, res, b.projectId, ["admin", "procurement_officer"]))) return;
  const [m] = await insertReturning(db, materialsTable, {
      tenantId: Number(me.tenantId) || 1,
      projectId: b.projectId ?? null,
      name: b.name,
      description: b.description ?? null,
      unit: b.unit,
      locationType: b.projectId ? "site" : "warehouse",
      locationName: b.locationName ?? null,
      quantityOnHand: String(b.quantityOnHand ?? 0),
      quantityCommitted: String(b.quantityCommitted ?? 0),
      quantityConsumed: String(b.quantityConsumed ?? 0),
      minimumStock: String(b.minimumStock ?? 0),
      reorderLevel: String(b.reorderLevel ?? 0),
      unitCost: String(b.unitCost ?? 0),
    });
  res.status(201).json(fMat(m!));
});

router.post("/materials/:id/consume", async (req, res): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const me = await resolveRequestUser(req);
  const qtyToConsume = Number(req.body?.quantity);
  if (!Number.isFinite(qtyToConsume) || qtyToConsume <= 0) {
    res.status(400).json({ error: "Positive numeric quantity is required" });
    return;
  }

  const [mat] = await db.select().from(materialsTable).where(eq(materialsTable.id, id));
  if (!assertSameTenant(res, mat, me.tenantId, "Material")) {
    return;
  }

  const currentOnHand = Number(mat.quantityOnHand || 0);
  const currentConsumed = Number(mat.quantityConsumed || 0);
  const newOnHand = Math.max(0, currentOnHand - qtyToConsume);
  const newConsumed = currentConsumed + qtyToConsume;

  const [updated] = await updateReturning(db, materialsTable, eq(materialsTable.id, id), {
      quantityOnHand: String(newOnHand),
      quantityConsumed: String(newConsumed),
    });

  await db.insert(auditLogsTable).values({
    tenantId: Number(me.tenantId) || 1,
    userId: me.id,
    activity: `Consumed ${qtyToConsume} ${mat.unit} of "${mat.name}" on site.`,
    resourceType: "material",
    resourceId: mat.id,
    status: "success",
  });

  if (mat.projectId) {
    await emitWorkflowEvent({
      type: "stock_transfer_updated",
      projectId: mat.projectId,
      actorId: me.id,
      entityType: "material",
      entityId: mat.id,
      auditActivity: `Consumed ${qtyToConsume} ${mat.unit} of ${mat.name}`,
      emitPerformanceUpdate: false,
    });
  }

  res.json(fMat(updated!));
});

router.patch("/materials/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  if (Number.isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid material id" }); return; }
  const me = await resolveRequestUser(req);
  const [existingMatPre] = await db.select().from(materialsTable).where(eq(materialsTable.id, id)).limit(1);
  if (!assertSameTenant(res, existingMatPre, me.tenantId, "Material")) {
    return;
  }
  const b = req.body ?? {};
  const update: Record<string, unknown> = {};
  for (const k of ["projectId", "name", "description", "unit", "locationType", "locationName"]) {
    if (b[k] !== undefined) update[k] = b[k];
  }
  for (const k of [
    "quantityOnHand",
    "quantityCommitted",
    "quantityConsumed",
    "minimumStock",
    "reorderLevel",
    "unitCost",
  ]) {
    if (b[k] !== undefined) update[k] = String(b[k]);
  }
  if (Object.keys(update).length === 0) {
    const [existing] = await db.select().from(materialsTable).where(eq(materialsTable.id, id)).limit(1);
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }
    res.json(fMat(existing));
    return;
  }
  const [m] = await updateReturning(db, materialsTable, eq(materialsTable.id, id), update);
  if (!m) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(fMat(m));
});

export default router;
