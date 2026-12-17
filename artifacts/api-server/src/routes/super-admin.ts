import { Router, type IRouter, type Request, type Response } from "express";
import crypto from "node:crypto";
import {
  db,
  domainConfigsTable,
  tenantsTable,
  usersTable,
  auditLogsTable,
  rolesTable,
  companySettingsTable,
  branchesTable,
  erpIntegrationsTable,
  taskTemplatesTable,
  taskTemplateItemsTable,
  platformAdminsTable,
  platformAuditLogsTable,
  projectsTable,
  leadsTable,
  leadActivitiesTable,
  siteVisitsTable,
  drawingsTable,
  boqsTable,
  boqItemsTable,
  negotiationsTable,
  tasksTable,
  budgetItemsTable,
  raBillsTable,
  invoicesTable,
  vendorsTable,
  materialRequestsTable,
  materialRequestItemsTable,
  rfqsTable,
  quotationsTable,
  purchaseOrdersTable,
  vendorInvoicesTable,
  materialsTable,
  stockTransfersTable,
  expensesTable,
  financialInstrumentsTable,
  stakeholdersTable,
  communicationsTable,
  meetingsTable,
  documentsTable,
  notificationsTable,
  punchListItemsTable,
  measurementBooksTable,
  measurementBookItemsTable,
  variationOrdersTable,
  variationOrderItemsTable,
  drawingPunchPinsTable,
  qualityChecklistsTable,
  nonConformanceReportsTable,
  safetyBriefingsTable,
  workersTable,
  workerAttendanceTable,
  equipmentTable,
  equipmentUsageLogsTable,
  bankReconciliationsTable,
  clientMaterialApprovalsTable,
  clientHandoverItemsTable,
  subcontractorWorkOrdersTable,
  subcontractorWorkOrderItemsTable,
  retentionRecordsTable,
  clientRfisTable,
  clientDlpDefectsTable,
  cpmScheduleTasksTable,
  projectRiskAssessmentsTable,
  boqTakeoffsTable,
  erpWebhooksTable,
  tenantApiKeysTable,
  workshopProductionOrdersTable,
} from "@workspace/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { authenticatePlatformAdmin, loginRateLimiter } from "../lib/auth-middleware";
import {
  ALL_MODULE_KEYS,
  DEFAULT_DOMAIN_DEFINITIONS,
  MODULE_CATALOG,
  getDomainDefinitionFallback,
  normalizeModuleKeys,
  resolveCanonicalDomainKey,
} from "../lib/saas-domains";
import { getTenantWorkspacePayload } from "../lib/session";
import {
  getAllDomainMasterSummaries,
  seedDomainTaskTemplatesForTenant,
} from "../lib/domain-master-data";
import { hashPassword, verifyPassword } from "../lib/password";
import { signToken } from "../lib/jwt";
import { insertReturning, updateReturning } from "../lib/db-helpers";
import { requireParamId } from "../lib/request-helpers";

const router: IRouter = Router();

// Public tenant workspace branding/domain/module payload (used by AppShell & Login)
router.get("/workspace/config", async (req: Request, res: Response): Promise<void> => {
  const requestedTenantId = req.query?.tenantId ? Number(req.query.tenantId) : null;
  const tenantId =
    (requestedTenantId && Number.isInteger(requestedTenantId) && requestedTenantId > 0 ? requestedTenantId : null) ||
    req.user?.tenantId ||
    1;

  const payload = await getTenantWorkspacePayload(tenantId);
  res.json({
    ...payload,
    allModulesCatalog: MODULE_CATALOG,
  });
});

// Separate Platform Super Admin Login (supports /super-admin/auth/login and /platform/auth/login)
async function handlePlatformLogin(req: Request, res: Response): Promise<void> {
  const { email, password } = req.body || {};
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedEmail || !password) {
    res.status(400).json({ error: "Super Admin email and password are required" });
    return;
  }

  const [pAdmin] = await db
    .select()
    .from(platformAdminsTable)
    .where(eq(platformAdminsTable.email, normalizedEmail))
    .limit(1);

  let authId = pAdmin?.id;
  let authEmail = pAdmin?.email;
  let authName = pAdmin?.name;
  let passwordHash: string | null | undefined = pAdmin?.passwordHash;
  let passwordSalt: string | null | undefined = pAdmin?.passwordSalt;
  let status = pAdmin?.status;

  // Fallback check on usersTable isSuperAdmin (and sync into platform_admins)
  const [linkedUser] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.email, normalizedEmail))
    .limit(1);

  if (!pAdmin && linkedUser) {
    const isSuper = Boolean(linkedUser.isSuperAdmin) || (linkedUser.roles || []).includes("super_admin");
    if (!isSuper) {
      res.status(403).json({ error: "This account does not have Super Admin / Product Admin access" });
      return;
    }
    authId = linkedUser.id;
    authEmail = linkedUser.email;
    authName = linkedUser.name;
    passwordHash = linkedUser.passwordHash ?? undefined;
    passwordSalt = linkedUser.passwordSalt ?? undefined;
    status = linkedUser.status;
  }

  if (!authEmail) {
    res.status(404).json({ error: "Super Admin account not found" });
    return;
  }

  if (status === "inactive" || status === "suspended") {
    res.status(403).json({ error: "Super Admin account is disabled" });
    return;
  }

  if (!passwordHash || !passwordSalt || !verifyPassword(String(password), passwordHash, passwordSalt)) {
    res.status(401).json({ error: "Invalid Super Admin credentials" });
    return;
  }

  if (pAdmin) {
    await db
      .update(platformAdminsTable)
      .set({ lastLoginAt: new Date() })
      .where(eq(platformAdminsTable.id, pAdmin.id));
  }

  const token = signToken({
    sub: linkedUser?.id || authId!,
    email: authEmail,
    name: authName || "Platform Super Admin",
    roles: ["super_admin"],
    activeRole: "super_admin",
    tenantId: linkedUser?.tenantId || 1,
    scope: "platform",
  });

  await db.insert(platformAuditLogsTable).values({
    actorEmail: authEmail,
    actorType: "platform_admin",
    action: "platform.login",
    targetTenantId: null,
    detailsJson: { email: authEmail },
  });

  res.cookie("kanak_token", token, {
    httpOnly: true,
    secure: req.secure || req.headers["x-forwarded-proto"] === "https",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  res.json({
    id: linkedUser?.id || authId,
    email: authEmail,
    name: authName || "Platform Super Admin",
    roles: ["super_admin"],
    activeRole: "super_admin",
    isSuperAdmin: true,
    scope: "platform",
    token,
  });
}

router.post("/super-admin/auth/login", loginRateLimiter, handlePlatformLogin);
router.post("/platform/auth/login", loginRateLimiter, handlePlatformLogin);

// Protected Platform Control-Plane Router (mounted under both /super-admin and /platform)
const platformRouter: IRouter = Router();
platformRouter.use(authenticatePlatformAdmin);

async function ensureMissingSystemDomains() {
  const existingRows = await db.select().from(domainConfigsTable);
  const existingKeys = new Set(existingRows.map((d) => String(d.domainKey)));
  for (const dom of DEFAULT_DOMAIN_DEFINITIONS) {
    if (!existingKeys.has(dom.domainKey)) {
      await db.insert(domainConfigsTable).values({
        domainKey: dom.domainKey,
        label: dom.label,
        description: dom.description,
        defaultModules: dom.defaultModules,
        terminology: dom.terminology,
        presets: dom.presets,
        defaultRoles: dom.defaultRoles,
        isSystem: true,
      });
    }
  }
  return db.select().from(domainConfigsTable).orderBy(domainConfigsTable.id);
}

platformRouter.get("/overview", async (_req: Request, res: Response): Promise<void> => {
  const domains = await ensureMissingSystemDomains();
  const tenants = await db.select().from(tenantsTable).orderBy(tenantsTable.id);
  const userCountsRaw = await db
    .select({ tenantId: usersTable.tenantId, cnt: sql<number>`COUNT(*)` })
    .from(usersTable)
    .groupBy(usersTable.tenantId);
  const projectCountsRaw = await db
    .select({ tenantId: projectsTable.tenantId, cnt: sql<number>`COUNT(*)` })
    .from(projectsTable)
    .groupBy(projectsTable.tenantId);

  const userCountMap = new Map(userCountsRaw.map((r) => [Number(r.tenantId), Number(r.cnt)]));
  const projectCountMap = new Map(projectCountsRaw.map((r) => [Number(r.tenantId), Number(r.cnt)]));

  const enrichedTenants = tenants.map((t) => ({
    ...t,
    userCount: userCountMap.get(t.id) || 0,
    projectCount: projectCountMap.get(t.id) || 0,
  }));

  const platformLogs = await db
    .select()
    .from(platformAuditLogsTable)
    .orderBy(desc(platformAuditLogsTable.id))
    .limit(40);

  res.json({
    domains,
    tenants: enrichedTenants,
    moduleCatalog: MODULE_CATALOG,
    masterSummaries: getAllDomainMasterSummaries(),
    auditLogs: platformLogs,
    stats: {
      totalDomains: domains.length,
      totalTenants: tenants.length,
      activeTenants: tenants.filter((t) => t.status === "active").length,
      suspendedTenants: tenants.filter((t) => t.status === "suspended").length,
      totalUsers: userCountsRaw.reduce((s, r) => s + Number(r.cnt), 0),
      totalProjects: projectCountsRaw.reduce((s, r) => s + Number(r.cnt), 0),
    },
  });
});

platformRouter.get("/domains", async (_req: Request, res: Response): Promise<void> => {
  const domains = await ensureMissingSystemDomains();
  res.json(domains);
});

platformRouter.post("/domains", async (req: Request, res: Response): Promise<void> => {
  const b = req.body || {};
  const domainKey = String(b.domainKey || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_");
  if (!domainKey || !b.label) {
    res.status(400).json({ error: "domainKey and label are required" });
    return;
  }

  const [existing] = await db
    .select()
    .from(domainConfigsTable)
    .where(eq(domainConfigsTable.domainKey, domainKey))
    .limit(1);
  if (existing) {
    res.status(409).json({ error: `Domain '${domainKey}' already exists` });
    return;
  }

  const [created] = await insertReturning(db, domainConfigsTable, {
    domainKey,
    label: String(b.label).trim(),
    description: b.description || "",
    defaultModules: Array.isArray(b.defaultModules) && b.defaultModules.length > 0 ? normalizeModuleKeys(b.defaultModules) : ALL_MODULE_KEYS,
    terminology: b.terminology || { siteLabel: "Site", projectLabel: "Project", boqLabel: "BOQ", defectLabel: "Snag" },
    presets: b.presets || { machinery: [], delays: [], trades: [], activities: [] },
    defaultRoles: Array.isArray(b.defaultRoles) ? b.defaultRoles : ["admin", "project_manager", "engineer", "viewer"],
    isSystem: false,
  });

  await db.insert(platformAuditLogsTable).values({
    actorEmail: req.platformAdmin!.email,
    actorType: "platform_admin",
    action: "domain.created",
    detailsJson: { domainKey, label: b.label },
  });

  res.status(201).json(created);
});

platformRouter.patch("/domains/:domainKey", async (req: Request, res: Response): Promise<void> => {
  const rawKey = Array.isArray(req.params.domainKey) ? req.params.domainKey[0]! : req.params.domainKey!;
  const domainKey = resolveCanonicalDomainKey(rawKey);
  const [existing] = await db
    .select()
    .from(domainConfigsTable)
    .where(eq(domainConfigsTable.domainKey, domainKey))
    .limit(1);
  if (!existing) {
    res.status(404).json({ error: "Domain not found" });
    return;
  }

  const b = req.body || {};
  const updates: Record<string, any> = {};
  if (b.label !== undefined) updates.label = String(b.label).trim();
  if (b.description !== undefined) updates.description = String(b.description);
  if (Array.isArray(b.defaultModules)) updates.defaultModules = normalizeModuleKeys(b.defaultModules);
  if (b.terminology && typeof b.terminology === "object") updates.terminology = b.terminology;
  if (b.presets && typeof b.presets === "object") updates.presets = b.presets;
  if (Array.isArray(b.defaultRoles)) updates.defaultRoles = b.defaultRoles;

  const [updated] = await updateReturning(db, domainConfigsTable, eq(domainConfigsTable.id, existing.id), updates);

  await db.insert(platformAuditLogsTable).values({
    actorEmail: req.platformAdmin!.email,
    actorType: "platform_admin",
    action: "domain.updated",
    detailsJson: { domainKey, fields: Object.keys(updates) },
  });

  res.json(updated);
});

platformRouter.get("/tenants", async (_req: Request, res: Response): Promise<void> => {
  const tenants = await db.select().from(tenantsTable).orderBy(tenantsTable.id);
  res.json(tenants);
});

// Atomic Tenant Provisioning: tenant + company_settings + HQ branch + starter roles + starter task templates + default ERP + optional tenant admin
platformRouter.post("/tenants", async (req: Request, res: Response): Promise<void> => {
  const b = req.body || {};
  const name = String(b.name || "").trim();
  const slug = String(b.slug || name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!name || !slug) {
    res.status(400).json({ error: "Tenant name and slug are required" });
    return;
  }

  const [dup] = await db.select().from(tenantsTable).where(eq(tenantsTable.slug, slug)).limit(1);
  if (dup) {
    res.status(409).json({ error: `Tenant slug '${slug}' already exists` });
    return;
  }

  const canonicalDomainKey = resolveCanonicalDomainKey(b.domainKey || "construction");
  const [dom] = await db
    .select()
    .from(domainConfigsTable)
    .where(eq(domainConfigsTable.domainKey, canonicalDomainKey))
    .limit(1);
  const domFallback = getDomainDefinitionFallback(canonicalDomainKey);

  const currency = String(b.currency || "INR").trim().toUpperCase();
  const locale = String(b.locale || (currency === "INR" ? "en-IN" : "en-US"));
  let derivedSymbol = currency;
  try {
    const parts = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
    }).formatToParts(0);
    const symPart = parts.find((p) => p.type === "currency")?.value;
    if (symPart) derivedSymbol = symPart;
  } catch {
    derivedSymbol = currency;
  }
  const currencySymbol = String(b.currencySymbol || derivedSymbol || currency);
  const timezone = String(b.timezone || (currency === "INR" ? "Asia/Kolkata" : "UTC"));
  const taxConfigJson = {
    taxSystem: b.taxConfig?.taxSystem || (currency === "INR" ? "GST" : "VAT"),
    taxLabel: b.taxConfig?.taxLabel || (currency === "INR" ? "GST" : "Tax"),
    taxIdLabel: b.taxConfig?.taxIdLabel || (currency === "INR" ? "GSTIN" : "Tax ID"),
    defaultTaxRate: Number.isFinite(Number(b.taxConfig?.defaultTaxRate)) ? Number(b.taxConfig.defaultTaxRate) : (currency === "INR" ? 18 : 10),
    retentionRate: Number.isFinite(Number(b.taxConfig?.retentionRate)) ? Number(b.taxConfig.retentionRate) : 5,
    secondaryTaxLabel: b.taxConfig?.secondaryTaxLabel || (currency === "INR" ? "TDS" : "Withholding Tax"),
    retentionFormLabel: b.taxConfig?.retentionFormLabel || "Statutory Retention Form",
    fiscalYearStartMonth: Number(b.taxConfig?.fiscalYearStartMonth) || 4,
    countryCode: b.taxConfig?.countryCode || (currency === "INR" ? "IN" : "US"),
  };

  let generatedTempPassword: string | null = null;
  const adminEmail = b.adminEmail ? String(b.adminEmail).trim().toLowerCase() : null;
  if (adminEmail) {
    const [dupEmail] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, adminEmail)).limit(1);
    if (dupEmail) {
      res.status(409).json({ error: `Admin email '${adminEmail}' is already registered` });
      return;
    }
  }

  const provisioned = await db.transaction(async (tx) => {
    const enabledModules = Array.isArray(b.enabledModules)
      ? normalizeModuleKeys(b.enabledModules)
      : normalizeModuleKeys(dom?.defaultModules || domFallback.defaultModules || ALL_MODULE_KEYS);

    const [created] = await insertReturning(tx, tenantsTable, {
      slug,
      name,
      domainKey: canonicalDomainKey,
      productTitle: String(b.productTitle || "Turnkey 360°").trim(),
      tagline: String(b.tagline || dom?.label || domFallback.label).trim(),
      planTier: String(b.planTier || "enterprise"),
      status: String(b.status || "active"),
      enabledModules,
      terminologyOverrides: b.terminologyOverrides || dom?.terminology || domFallback.terminology,
      presetsJson: b.presetsJson || dom?.presets || domFallback.presets,
      contactEmail: b.contactEmail || adminEmail || null,
      currency,
      currencySymbol,
      locale,
      timezone,
      taxConfigJson,
      brandingJson: b.branding || {},
      defaultPettyCashFloat: b.defaultPettyCashFloat ? String(b.defaultPettyCashFloat) : "50000.00",
      maxUsers: Number(b.maxUsers) || 100,
      maxProjects: Number(b.maxProjects) || 50,
    });

    const tenantId = created!.id;

    // 1. Clean neutral company_settings
    await tx.insert(companySettingsTable).values({
      tenantId,
      companyName: name,
      legalEntityType: "Private Limited",
      gstin: String(b.taxId || ""),
      pan: "",
      cin: "",
      email: b.contactEmail || adminEmail || "",
      phone: String(b.phone || ""),
      website: "",
      address: String(b.address || ""),
      city: String(b.city || ""),
      state: String(b.state || ""),
      pincode: "",
      country: taxConfigJson.countryCode || "",
      bankName: "",
      bankAccountName: name,
      bankAccountNumber: "",
      bankIfsc: "",
      bankBranch: "",
      currency,
      currencySymbol,
    });

    // 2. HQ Branch
    await tx.insert(branchesTable).values({
      tenantId,
      code: "HQ",
      name: `${name} HQ`,
      city: String(b.city || "Headquarters"),
      state: String(b.state || taxConfigJson.countryCode || "Primary"),
      gstin: String(b.taxId || ""),
      address: String(b.address || ""),
      email: b.contactEmail || adminEmail || null,
      isHeadquarters: true,
      status: "active",
    });

    // 3. Clone Tenant Roles (fallback to Tenant #1 baseline role definitions)
    const baseRoles = await db.select().from(rolesTable).where(eq(rolesTable.tenantId, 1));
    const roleSet = baseRoles.length > 0 ? baseRoles : [
      { key: "admin", name: "Tenant Administrator", description: "Full workspace control", permissions: ["all"] },
      { key: "project_manager", name: "Project Manager", description: "Project delivery & approvals", permissions: ["projects:view", "projects:manage", "tasks:manage", "dpr:create", "finance:ar_view", "finance:ar_manage"] },
      { key: "engineer", name: "Site Engineer", description: "Field execution & DPR", permissions: ["projects:view", "tasks:manage", "dpr:create", "field:muster", "field:snags", "drawings:manage"] },
      { key: "accountant", name: "Finance & Accounts", description: "AR/AP & ERP sync", permissions: ["projects:view", "finance:ar_view", "finance:ar_manage", "finance:ap_view", "finance:ap_manage", "finance:petty_cash"] },
      { key: "viewer", name: "Client / Stakeholder", description: "Read-only client portal", permissions: ["read:all", "projects:view"] },
    ];
    for (const r of roleSet) {
      await tx.insert(rolesTable).values({
        tenantId,
        key: r.key,
        name: r.name,
        description: r.description || "",
        isSystem: true,
        permissions: Array.isArray(r.permissions) ? r.permissions : ["read:all"],
      });
    }

    // 4. Seed Rich Domain Master Task Templates
    await seedDomainTaskTemplatesForTenant(tx, tenantId, canonicalDomainKey);

    // 5. Default Generic ERP Integration Profile
    await tx.insert(erpIntegrationsTable).values({
      tenantId,
      profileKey: "generic_json",
      name: "Standard Generic ERP (JSON)",
      providerType: "generic",
      format: "json",
      ledgerMappingJson: {
        salesRevenueLedger: "Project & Service Revenue",
        purchaseExpenseLedger: "Direct Material & Subcontract Cost",
        revenueAccount: "4000-REVENUE",
        receivableAccount: "1200-ACCOUNTS-RECEIVABLE",
        payableAccount: "2000-ACCOUNTS-PAYABLE",
        taxOutputAccount: "2200-OUTPUT-TAX",
        taxInputAccount: "1300-INPUT-TAX",
        retentionAccount: "1250-RETENTION-RECEIVABLE",
        cogsExpenseAccount: "5000-DIRECT-COGS",
        defaultCostCenter: "SITE-OPS",
      },
      fieldMappingJson: {
        voucherNumber: "document_no",
        partyName: "counterparty_name",
        grossAmount: "net_amount",
        taxAmount: "tax_total",
        totalAmount: "gross_total",
      },
      isDefault: true,
      isActive: true,
    });

    // 6. Optional Initial Tenant Admin
    let initialAdmin: { id: number; email: string; name: string; temporaryPassword?: string } | null = null;
    if (adminEmail) {
      const chosenPassword =
        typeof b.adminPassword === "string" && b.adminPassword.length >= 6
          ? b.adminPassword
          : (generatedTempPassword = `T360!${crypto.randomBytes(6).toString("base64url")}`);
      const { hash, salt } = hashPassword(chosenPassword);
      const [createdAdmin] = await insertReturning(tx, usersTable, {
        tenantId,
        email: adminEmail,
        name: String(b.adminName || `${name} Admin`).trim(),
        roles: ["admin"],
        activeRole: "admin",
        isSuperAdmin: false,
        passwordHash: hash,
        passwordSalt: salt,
        designation: "Tenant Administrator",
        department: "Administration",
        status: "active",
      });
      initialAdmin = {
        id: createdAdmin!.id,
        email: createdAdmin!.email,
        name: createdAdmin!.name,
        ...(generatedTempPassword ? { temporaryPassword: generatedTempPassword } : {}),
      };
    }

    await tx.insert(platformAuditLogsTable).values({
      actorEmail: req.platformAdmin!.email,
      actorType: "platform_admin",
      action: "tenant.created",
      targetTenantId: tenantId,
      detailsJson: { name, slug, domainKey: canonicalDomainKey, currency, adminEmail },
    });

    return { tenant: created, initialAdmin };
  });

  res.status(201).json({
    ...provisioned.tenant,
    ...(provisioned.initialAdmin ? { initialAdmin: provisioned.initialAdmin } : {}),
  });
});

platformRouter.patch("/tenants/:id", async (req: Request, res: Response): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;

  const [existing] = await db.select().from(tenantsTable).where(eq(tenantsTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "Tenant not found" });
    return;
  }

  const b = req.body || {};
  const updates: Record<string, any> = {};
  if (b.name !== undefined) updates.name = String(b.name).trim();
  if (b.productTitle !== undefined) updates.productTitle = String(b.productTitle).trim();
  if (b.tagline !== undefined) updates.tagline = String(b.tagline).trim();
  if (b.planTier !== undefined) updates.planTier = String(b.planTier);
  if (b.status !== undefined) updates.status = String(b.status);
  if (b.contactEmail !== undefined) updates.contactEmail = b.contactEmail || null;
  if (b.currency !== undefined) updates.currency = String(b.currency).trim().toUpperCase();
  if (b.currencySymbol !== undefined) updates.currencySymbol = String(b.currencySymbol);
  if (b.locale !== undefined) updates.locale = String(b.locale);
  if (b.timezone !== undefined) updates.timezone = String(b.timezone);
  if (b.taxConfigJson !== undefined) updates.taxConfigJson = b.taxConfigJson;
  if (b.taxConfig !== undefined) updates.taxConfigJson = b.taxConfig;
  if (b.brandingJson !== undefined) updates.brandingJson = b.brandingJson;
  if (b.branding !== undefined) updates.brandingJson = b.branding;
  if (b.defaultPettyCashFloat !== undefined) updates.defaultPettyCashFloat = String(b.defaultPettyCashFloat);
  if (b.maxUsers !== undefined) updates.maxUsers = Number(b.maxUsers) || existing.maxUsers;
  if (b.maxProjects !== undefined) updates.maxProjects = Number(b.maxProjects) || existing.maxProjects;

  if (b.domainKey !== undefined) {
    const nextDomainKey = resolveCanonicalDomainKey(b.domainKey);
    updates.domainKey = nextDomainKey;
    const [dom] = await db
      .select()
      .from(domainConfigsTable)
      .where(eq(domainConfigsTable.domainKey, nextDomainKey))
      .limit(1);
    const domFallback = getDomainDefinitionFallback(nextDomainKey);
    if (b.applyDomainDefaults) {
      updates.enabledModules = normalizeModuleKeys(dom?.defaultModules || domFallback.defaultModules);
      updates.terminologyOverrides = dom?.terminology || domFallback.terminology;
      updates.presetsJson = dom?.presets || domFallback.presets;
      updates.tagline = dom?.label || domFallback.label;
    }
  }

  if (Array.isArray(b.enabledModules)) updates.enabledModules = normalizeModuleKeys(b.enabledModules);
  if (b.terminologyOverrides && typeof b.terminologyOverrides === "object") {
    updates.terminologyOverrides = b.terminologyOverrides;
  }
  if (b.presetsJson && typeof b.presetsJson === "object") {
    updates.presetsJson = b.presetsJson;
  }

  const [updated] = await updateReturning(db, tenantsTable, eq(tenantsTable.id, id), updates);

  // Sync currency onto tenant company_settings if updated
  if (updates.currency || updates.currencySymbol) {
    await db
      .update(companySettingsTable)
      .set({
        ...(updates.currency ? { currency: updates.currency } : {}),
        ...(updates.currencySymbol ? { currencySymbol: updates.currencySymbol } : {}),
      })
      .where(eq(companySettingsTable.tenantId, id));
  }

  await db.insert(platformAuditLogsTable).values({
    actorEmail: req.platformAdmin!.email,
    actorType: "platform_admin",
    action: "tenant.updated",
    targetTenantId: id,
    detailsJson: { changedFields: Object.keys(updates), status: updates.status, domainKey: updates.domainKey },
  });

  res.json(updated);
});

platformRouter.delete("/tenants/:id", async (req: Request, res: Response): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  if (id === 1) {
    res.status(400).json({ error: "Primary tenant #1 cannot be deleted" });
    return;
  }

  const [existing] = await db.select().from(tenantsTable).where(eq(tenantsTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "Tenant not found" });
    return;
  }

  await db.transaction(async (tx) => {
    const tenantTablesToClean = [
      leadActivitiesTable,
      siteVisitsTable,
      drawingsTable,
      boqItemsTable,
      boqsTable,
      negotiationsTable,
      leadsTable,
      workshopProductionOrdersTable,
      measurementBookItemsTable,
      measurementBooksTable,
      variationOrderItemsTable,
      variationOrdersTable,
      materialRequestItemsTable,
      quotationsTable,
      rfqsTable,
      purchaseOrdersTable,
      stockTransfersTable,
      materialsTable,
      materialRequestsTable,
      vendorsTable,
      raBillsTable,
      invoicesTable,
      vendorInvoicesTable,
      expensesTable,
      financialInstrumentsTable,
      bankReconciliationsTable,
      subcontractorWorkOrderItemsTable,
      subcontractorWorkOrdersTable,
      retentionRecordsTable,
      drawingPunchPinsTable,
      qualityChecklistsTable,
      nonConformanceReportsTable,
      safetyBriefingsTable,
      workerAttendanceTable,
      workersTable,
      equipmentUsageLogsTable,
      equipmentTable,
      clientMaterialApprovalsTable,
      clientHandoverItemsTable,
      clientRfisTable,
      clientDlpDefectsTable,
      cpmScheduleTasksTable,
      projectRiskAssessmentsTable,
      boqTakeoffsTable,
      punchListItemsTable,
      tasksTable,
      budgetItemsTable,
      stakeholdersTable,
      communicationsTable,
      meetingsTable,
      documentsTable,
      notificationsTable,
      auditLogsTable,
      taskTemplateItemsTable,
      taskTemplatesTable,
      erpWebhooksTable,
      tenantApiKeysTable,
      erpIntegrationsTable,
      projectsTable,
      branchesTable,
      rolesTable,
      companySettingsTable,
      usersTable,
    ];
    for (const tbl of tenantTablesToClean) {
      await tx.delete(tbl).where(eq(tbl.tenantId, id));
    }
    await tx.delete(tenantsTable).where(eq(tenantsTable.id, id));
    await tx.insert(platformAuditLogsTable).values({
      actorEmail: req.platformAdmin!.email,
      actorType: "platform_admin",
      action: "tenant.deleted",
      targetTenantId: id,
      detailsJson: { slug: existing.slug, name: existing.name },
    });
  });

  res.json({ success: true, deletedId: id });
});

platformRouter.post("/switch-tenant", async (req: Request, res: Response): Promise<void> => {
  const tenantId = Number(req.body?.tenantId);
  if (!tenantId || Number.isNaN(tenantId)) {
    res.status(400).json({ error: "Valid tenantId required" });
    return;
  }

  const [tenant] = await db.select().from(tenantsTable).where(eq(tenantsTable.id, tenantId)).limit(1);
  if (!tenant) {
    res.status(404).json({ error: "Tenant not found" });
    return;
  }

  // Keep Super Admin's home usersTable row untouched; encode preview context strictly in JWT
  const switchedToken = signToken({
    sub: req.user?.id || req.platformAdmin!.id || 1,
    email: req.platformAdmin!.email,
    name: req.platformAdmin!.name || "Platform Super Admin",
    roles: ["super_admin"],
    activeRole: "super_admin",
    tenantId: tenant.id,
    scope: "platform",
    previewTenant: true,
  });

  res.cookie("kanak_token", switchedToken, {
    httpOnly: true,
    secure: req.secure || req.headers["x-forwarded-proto"] === "https",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  await db.insert(platformAuditLogsTable).values({
    actorEmail: req.platformAdmin!.email,
    actorType: "platform_admin",
    action: "tenant.switched_context",
    targetTenantId: tenant.id,
    detailsJson: { slug: tenant.slug },
  });

  res.json({
    success: true,
    tenantId: tenant.id,
    tenantName: tenant.name,
    domainKey: tenant.domainKey,
    previewTenant: true,
    token: switchedToken,
  });
});

platformRouter.post("/exit-tenant", async (req: Request, res: Response): Promise<void> => {
  const platformToken = signToken({
    sub: req.user?.id || req.platformAdmin!.id || 1,
    email: req.platformAdmin!.email,
    name: req.platformAdmin!.name || "Platform Super Admin",
    roles: ["super_admin"],
    activeRole: "super_admin",
    tenantId: 1,
    scope: "platform",
    previewTenant: false,
  });

  res.cookie("kanak_token", platformToken, {
    httpOnly: true,
    secure: req.secure || req.headers["x-forwarded-proto"] === "https",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  res.json({
    success: true,
    previewTenant: false,
    token: platformToken,
  });
});

platformRouter.get("/tenants/:id/roles", async (req: Request, res: Response): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const roles = await db.select().from(rolesTable).where(eq(rolesTable.tenantId, id)).orderBy(rolesTable.id);
  const users = await db.select({ roles: usersTable.roles }).from(usersTable).where(eq(usersTable.tenantId, id));
  const counts: Record<string, number> = {};
  for (const u of users) {
    for (const r of u.roles || []) counts[r] = (counts[r] || 0) + 1;
  }
  res.json(roles.map((r) => ({ ...r, userCount: counts[r.key] || 0 })));
});

platformRouter.post("/tenants/:id/roles", async (req: Request, res: Response): Promise<void> => {
  const id = requireParamId(req, res);
  if (id === null) return;
  const { name, key, description, permissions = [] } = req.body || {};
  if (!name) {
    res.status(400).json({ error: "Role name is required" });
    return;
  }
  const roleKey = String(key || name.toLowerCase().replace(/[^a-z0-9_]/g, "_")).trim();
  const [dup] = await db
    .select()
    .from(rolesTable)
    .where(and(eq(rolesTable.tenantId, id), eq(rolesTable.key, roleKey)))
    .limit(1);
  if (dup) {
    res.status(409).json({ error: `Role '${roleKey}' already exists for tenant` });
    return;
  }
  const [created] = await insertReturning(db, rolesTable, {
    tenantId: id,
    key: roleKey,
    name: String(name).trim(),
    description: description || null,
    isSystem: false,
    permissions: Array.isArray(permissions) ? permissions : [],
  });
  await db.insert(platformAuditLogsTable).values({
    actorEmail: req.platformAdmin!.email,
    actorType: "platform_admin",
    action: "tenant.role_created",
    targetTenantId: id,
    detailsJson: { roleKey, permissionsCount: Array.isArray(permissions) ? permissions.length : 0 },
  });
  res.status(201).json({ ...created, userCount: 0 });
});

platformRouter.patch("/tenants/:id/roles/:roleId", async (req: Request, res: Response): Promise<void> => {
  const id = requireParamId(req, res);
  const roleId = Number(req.params.roleId);
  if (id === null || !Number.isInteger(roleId) || roleId <= 0) {
    res.status(400).json({ error: "Valid tenant and role ID required" });
    return;
  }
  const [role] = await db
    .select()
    .from(rolesTable)
    .where(and(eq(rolesTable.id, roleId), eq(rolesTable.tenantId, id)))
    .limit(1);
  if (!role) {
    res.status(404).json({ error: "Role not found for tenant" });
    return;
  }
  const updates: Record<string, any> = {};
  if (req.body.name !== undefined) updates.name = String(req.body.name).trim();
  if (req.body.description !== undefined) updates.description = req.body.description;
  if (Array.isArray(req.body.permissions)) updates.permissions = req.body.permissions;

  const [updated] = await updateReturning(db, rolesTable, and(eq(rolesTable.id, roleId), eq(rolesTable.tenantId, id)), updates);
  await db.insert(platformAuditLogsTable).values({
    actorEmail: req.platformAdmin!.email,
    actorType: "platform_admin",
    action: "tenant.role_updated",
    targetTenantId: id,
    detailsJson: { roleKey: role.key, permissionsCount: updates.permissions?.length ?? role.permissions?.length ?? 0 },
  });
  res.json(updated);
});

platformRouter.get("/audit", async (_req: Request, res: Response): Promise<void> => {
  const platformLogs = await db
    .select()
    .from(platformAuditLogsTable)
    .orderBy(desc(platformAuditLogsTable.id))
    .limit(100);
  const workspaceLogs = await db
    .select()
    .from(auditLogsTable)
    .orderBy(desc(auditLogsTable.id))
    .limit(100);
  res.json({ platformLogs, workspaceLogs });
});

router.use("/super-admin", platformRouter);
router.use("/platform", platformRouter);

export default router;
