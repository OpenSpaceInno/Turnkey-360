import { Router, type IRouter } from "express";
import { db, rolesTable, usersTable, auditLogsTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { requirePermission, resolveRequestUser } from "../lib/auth-middleware";
import { insertReturning, updateReturning } from "../lib/db-helpers";
import { assertSameTenant } from "../lib/request-helpers";

const router: IRouter = Router();

export const AVAILABLE_PERMISSIONS = [
  // Module: Pre-Construction & Sales
  { key: "leads:view", label: "View Leads & Prospects", module: "Pre-Construction & Leads", moduleKey: "leads", platforms: ["web", "mobile"], description: "View inquiry list, site visit records, and activity logs" },
  { key: "leads:create", label: "Create Leads", module: "Pre-Construction & Leads", moduleKey: "leads", platforms: ["web", "mobile"], description: "Register new customer inquiries and project requests" },
  { key: "leads:edit", label: "Edit Leads", module: "Pre-Construction & Leads", moduleKey: "leads", platforms: ["web", "mobile"], description: "Update lead stage, priority, assign owners, and add notes" },
  { key: "boq:manage", label: "Manage BOQ & Estimation", module: "Pre-Construction & Leads", moduleKey: "leads", platforms: ["web"], description: "Create/edit line items, units, quantities, margins, and taxes" },
  { key: "leads:convert", label: "Convert to Project", module: "Pre-Construction & Leads", moduleKey: "leads", platforms: ["web"], description: "Convert won leads into active execution projects" },

  // Module: Projects, Tasks & Field Ops
  { key: "projects:view", label: "View Projects & Overview", module: "Projects & Field Execution", moduleKey: "projects", platforms: ["web", "mobile"], description: "Access project dashboard, schedule, and team view" },
  { key: "projects:manage", label: "Manage Projects", module: "Projects & Field Execution", moduleKey: "projects", platforms: ["web", "mobile"], description: "Create, configure project parameters, budget, and dates" },
  { key: "tasks:manage", label: "Manage Tasks & Milestones", module: "Projects & Field Execution", moduleKey: "tasks", platforms: ["web", "mobile"], description: "Create, assign, update progress and schedule on Gantt/Kanban" },
  { key: "approvals:manage", label: "Approve Reports & Requests", module: "Projects & Field Execution", moduleKey: "approvals", platforms: ["web", "mobile"], description: "Review and approve daily progress reports, claims, and workflows" },
  { key: "dpr:create", label: "Log Daily Progress (DPR)", module: "Projects & Field Execution", moduleKey: "dpr", platforms: ["web", "mobile"], description: "Record daily workforce counts, machinery, impediments, and work narrative" },
  { key: "quality:inspect", label: "Quality Checklists & NCR", module: "Projects & Field Execution", moduleKey: "quality", platforms: ["web", "mobile"], description: "Execute ITP inspections, hold-point checks, safety briefings, and NCRs" },
  { key: "field:snags", label: "Snap Site Defects & Snags", module: "Projects & Field Execution", moduleKey: "quality", platforms: ["web", "mobile"], description: "Capture site punch items with camera proof and severity tag" },
  { key: "field:muster", label: "Log Trade Gang Muster", module: "Projects & Field Execution", moduleKey: "workforce", platforms: ["web", "mobile"], description: "Record daily labor gang counts and attendance IN/OUT" },
  { key: "equipment:manage", label: "Plant & Equipment Logs", module: "Projects & Field Execution", moduleKey: "equipment", platforms: ["web", "mobile"], description: "Allocate machinery, log operating hours, and track fuel/maintenance" },

  // Module: Workshop & Manufacturing
  { key: "workshop:view", label: "View Workshop Floor Queue", module: "Workshop & Manufacturing", moduleKey: "workshop_production", platforms: ["web", "mobile"], description: "Monitor factory work orders, batch WIP, and dispatch readiness" },
  { key: "workshop:manage", label: "Manage Workshop Production", module: "Workshop & Manufacturing", moduleKey: "workshop_production", platforms: ["web", "mobile"], description: "Issue, stage-advance, QC, and dispatch manufacturing orders" },

  // Module: Procurement & Stock
  { key: "procurement:requests", label: "Raise Material Requests", module: "Procurement & Inventory", moduleKey: "procurement", platforms: ["web", "mobile"], description: "Create site material indent requests for BOM items" },
  { key: "procurement:approve_mr", label: "Approve Material Requests", module: "Procurement & Inventory", moduleKey: "procurement", platforms: ["web", "mobile"], description: "Review, approve or reject indented material requests" },
  { key: "procurement:rfq_quotes", label: "RFQs & Comparative Analysis", module: "Procurement & Inventory", moduleKey: "procurement", platforms: ["web"], description: "Create RFQs, invite vendors, enter quotes and evaluate landed cost" },
  { key: "procurement:po", label: "Issue Purchase Orders (PO)", module: "Procurement & Inventory", moduleKey: "procurement", platforms: ["web", "mobile"], description: "Generate official POs, dispatch to vendors, log GRN receipts" },
  { key: "store:grn", label: "Goods Receipt Notes (GRN)", module: "Procurement & Inventory", moduleKey: "procurement", platforms: ["web", "mobile"], description: "Receive inbound PO consignments, verify delivery challans, and update store inventory" },
  { key: "store:issue", label: "Issue Site Materials", module: "Procurement & Inventory", moduleKey: "procurement", platforms: ["web", "mobile"], description: "Issue stock consumables from site store to foremen and active work packages" },
  { key: "stock:view", label: "View Inventory & Stock", module: "Procurement & Inventory", moduleKey: "procurement", platforms: ["web", "mobile"], description: "Monitor site & warehouse stock levels, buffer reorder alerts" },
  { key: "stock:transfer", label: "Transfer Materials", module: "Procurement & Inventory", moduleKey: "procurement", platforms: ["web", "mobile"], description: "Transfer stock between central warehouse and project sites" },

  // Module: Finance & Accounts
  { key: "finance:ar_view", label: "View Client Billing (AR)", module: "Finance & Billing (AR/AP)", moduleKey: "finance", platforms: ["web", "mobile"], description: "View Running Account (RA) bills, tax invoices, and collection aging" },
  { key: "finance:ar_manage", label: "Manage Client Billing (AR)", module: "Finance & Billing (AR/AP)", moduleKey: "finance", platforms: ["web", "mobile"], description: "Generate RA bills, approve measurements, issue tax invoices, record receipts" },
  { key: "subcontractor:claims", label: "Submit Measurement Claims", module: "Finance & Billing (AR/AP)", moduleKey: "finance", platforms: ["web", "mobile"], description: "Submit completed work quantity measurements and physical sheets for verification" },
  { key: "finance:ap_view", label: "View Vendor Invoicing (AP)", module: "Finance & Billing (AR/AP)", moduleKey: "finance", platforms: ["web", "mobile"], description: "View vendor invoices, 3-way match validation, and payout schedules" },
  { key: "finance:ap_manage", label: "Manage Vendor Invoicing (AP)", module: "Finance & Billing (AR/AP)", moduleKey: "finance", platforms: ["web", "mobile"], description: "Resolve discrepancies, issue debit notes, and execute payment payouts" },
  { key: "finance:petty_cash", label: "Site Petty Cash & Imprest", module: "Finance & Billing (AR/AP)", moduleKey: "finance", platforms: ["web", "mobile"], description: "Log field cash purchases, disburse floats, and reconcile imprest vouchers" },
  { key: "finance:instruments", label: "Financial Instruments & Retentions", module: "Finance & Billing (AR/AP)", moduleKey: "finance", platforms: ["web"], description: "Manage bank guarantees, retention money deductions, and release settlements" },

  // Module: Collaboration & Docs
  { key: "communications:post", label: "Site Updates & Rich Notes", module: "Collaboration & Documents", moduleKey: "communications", platforms: ["web", "mobile"], description: "Post field notes, mentions, checklists, and team updates" },
  { key: "meetings:manage", label: "Meetings & MOM", module: "Collaboration & Documents", moduleKey: "meetings", platforms: ["web", "mobile"], description: "Schedule coordination meetings and record action minutes" },
  { key: "drawings:manage", label: "Drawings & Document Vault", module: "Collaboration & Documents", moduleKey: "documents", platforms: ["web", "mobile"], description: "Upload architectural, MEP, structural revisions and markup pins" },

  // Module: Governance, Multi-Branch & ERP
  { key: "users:manage", label: "Manage Users", module: "Settings & Governance", moduleKey: "projects", platforms: ["web", "mobile"], description: "Invite, create, edit, deactivate users and reset passwords" },
  { key: "roles:manage", label: "Manage Roles & Permissions", module: "Settings & Governance", moduleKey: "projects", platforms: ["web"], description: "Create custom roles and configure web/mobile permission matrices" },
  { key: "company:configure", label: "Company Currency & Tax Settings", module: "Settings & Governance", moduleKey: "projects", platforms: ["web"], description: "Configure corporate profile, country, currency, tax IDs, and banking details" },
  { key: "branches:manage", label: "Multi-Branch Operations", module: "Settings & Governance", moduleKey: "branches", platforms: ["web", "mobile"], description: "View and manage regional branches, offices, and consolidated budgets" },
  { key: "audit:view", label: "View Audit Trail Logs", module: "Settings & Governance", moduleKey: "audit", platforms: ["web", "mobile"], description: "Inspect system security events, changes, and user activities" },
  { key: "erp:manage", label: "ERP Connectors & Exports", module: "Settings & Governance", moduleKey: "erp", platforms: ["web"], description: "Export accounting journals and configure generic ERP webhooks/keys" },
];

router.get("/permissions", async (_req, res): Promise<void> => {
  res.json(AVAILABLE_PERMISSIONS);
});

router.get("/roles", async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req);
  const roles = await db.select().from(rolesTable).where(eq(rolesTable.tenantId, me.tenantId)).orderBy(rolesTable.id);
  const users = await db.select({ roles: usersTable.roles }).from(usersTable).where(eq(usersTable.tenantId, me.tenantId));

  const roleCounts: Record<string, number> = {};
  for (const u of users) {
    if (Array.isArray(u.roles)) {
      for (const r of u.roles) {
        roleCounts[r] = (roleCounts[r] || 0) + 1;
      }
    }
  }

  res.json(
    roles.map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      permissions: r.permissions ?? [],
      userCount: roleCounts[r.key] || 0,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    })),
  );
});

router.post("/roles", requirePermission(["roles:manage"], ["admin"]), async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req);
  const { name, key, description, permissions = [] } = req.body || {};
  if (!name) {
    res.status(400).json({ error: "Role name is required" });
    return;
  }

  const roleKey = (key || name.toLowerCase().replace(/[^a-z0-9_]/g, "_")).trim();
  const [existing] = await db
    .select()
    .from(rolesTable)
    .where(and(eq(rolesTable.tenantId, me.tenantId), eq(rolesTable.key, roleKey)))
    .limit(1);
  if (existing) {
    res.status(409).json({ error: "A role with this key or identifier already exists" });
    return;
  }

  const [newRole] = await insertReturning(db, rolesTable, [
      {
        tenantId: me.tenantId,
        key: roleKey,
        name: name.trim(),
        description: description || null,
        isSystem: false,
        permissions: Array.isArray(permissions) ? permissions : [],
      },
    ]);

  await db.insert(auditLogsTable).values([
    {
      tenantId: me.tenantId,
      userId: me.id,
      activity: `Created role: ${newRole!.name} (${newRole!.key})`,
      resourceType: "role",
      resourceId: newRole!.id,
      status: "success",
    },
  ]);

  res.status(201).json({
    ...newRole,
    userCount: 0,
  });
});

router.patch("/roles/:id", requirePermission(["roles:manage"], ["admin"]), async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req);
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0]! : req.params.id!, 10);
  const [role] = await db.select().from(rolesTable).where(eq(rolesTable.id, id)).limit(1);
  if (!assertSameTenant(res, role, me.tenantId, "Role")) {
    return;
  }

  const updates: any = {};
  if (req.body.name !== undefined) updates.name = req.body.name.trim();
  if (req.body.description !== undefined) updates.description = req.body.description;
  if (req.body.permissions !== undefined && Array.isArray(req.body.permissions)) {
    updates.permissions = req.body.permissions;
  }

  const [updatedRole] = await updateReturning(db, rolesTable, and(eq(rolesTable.id, id), eq(rolesTable.tenantId, me.tenantId)), updates);

  await db.insert(auditLogsTable).values([
    {
      tenantId: me.tenantId,
      userId: me.id,
      activity: `Updated role permissions: ${updatedRole!.name}`,
      resourceType: "role",
      resourceId: updatedRole!.id,
      status: "success",
    },
  ]);

  res.json(updatedRole);
});

router.delete("/roles/:id", requirePermission(["roles:manage"], ["admin"]), async (req, res): Promise<void> => {
  const me = await resolveRequestUser(req);
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0]! : req.params.id!, 10);
  const [role] = await db.select().from(rolesTable).where(eq(rolesTable.id, id)).limit(1);
  if (!assertSameTenant(res, role, me.tenantId, "Role")) {
    return;
  }

  if (role.isSystem) {
    res.status(400).json({ error: "System roles cannot be deleted" });
    return;
  }

  const usersWithRole = await db.select().from(usersTable).where(eq(usersTable.tenantId, me.tenantId));
  const isAssigned = usersWithRole.some((u) => u.roles?.includes(role.key));
  if (isAssigned) {
    res.status(400).json({ error: "Cannot delete a role that is currently assigned to users. Reassign users first." });
    return;
  }

  await db.delete(rolesTable).where(and(eq(rolesTable.id, id), eq(rolesTable.tenantId, me.tenantId)));

  await db.insert(auditLogsTable).values([
    {
      tenantId: me.tenantId,
      userId: me.id,
      activity: `Deleted role: ${role.name}`,
      resourceType: "role",
      resourceId: id,
      status: "success",
    },
  ]);

  res.json({ success: true, message: "Role deleted successfully" });
});

export default router;

