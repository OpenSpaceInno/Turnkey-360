import {
  db,
  usersTable,
  rolesTable,
  tenantsTable,
  domainConfigsTable,
} from "@workspace/db";
import { and, eq } from "drizzle-orm";
import {
  ALL_MODULE_KEYS,
  getDomainDefinitionFallback,
  normalizeModuleKeys,
  resolveCanonicalDomainKey,
  upgradeLegacyPermissions,
} from "./saas-domains";
import { getDomainMasterData, type DomainFieldOpsConfig } from "./domain-master-data";

export interface TenantTaxConfig {
  taxSystem: string;
  taxLabel: string;
  taxIdLabel: string;
  defaultTaxRate: number;
  retentionRate: number;
  secondaryTaxLabel: string;
  retentionFormLabel: string;
  fiscalYearStartMonth: number;
  countryCode: string;
}

export interface TenantBrandingConfig {
  logoUrl?: string;
  primaryColor?: string;
  accentColor?: string;
  footerNote?: string;
}

export type CurrentUser = {
  id: number;
  email: string;
  name: string;
  avatarUrl: string | null;
  roles: string[];
  activeRole: string;
  rolePermissions: string[];
  permissions?: string[];
  tenantId: number;
  tenantStatus: string;
  tenantName: string;
  isSuperAdmin: boolean;
  scope?: "platform" | "tenant";
  previewTenant?: boolean;
  domainKey: string;
  productTitle: string;
  tagline: string;
  enabledModules: string[];
  terminology: Record<string, string>;
  presets: {
    machinery: string[];
    delays: string[];
    trades: string[];
    activities: string[];
  };
  navConfig?: {
    sections?: Record<string, string>;
    itemLabels?: Record<string, string>;
  };
  domainMaster?: {
    projectTypes: string[];
    phases: string[];
    cpmTrades: string[];
    cpmComplianceBadge: string;
    defaultSpaceType: string;
    boqCategoryLabel: string;
    fieldOps?: DomainFieldOpsConfig;
  };
  currency: string;
  currencySymbol: string;
  locale: string;
  timezone: string;
  taxConfig: TenantTaxConfig;
  branding: TenantBrandingConfig;
  defaultPettyCashFloat: number;
  maxUsers: number;
  maxProjects: number;
  phone: string;
  designation: string;
  department: string;
  status: string;
  hasPasswordSet: boolean;
  createdAt?: Date | string;
};

const DEFAULT_TAX_CONFIG: TenantTaxConfig = {
  taxSystem: "GST",
  taxLabel: "Tax",
  taxIdLabel: "Tax Registration ID",
  defaultTaxRate: 18,
  retentionRate: 5,
  secondaryTaxLabel: "TDS",
  retentionFormLabel: "Statutory Retention Form",
  fiscalYearStartMonth: 4,
  countryCode: "IN",
};

export function clearUserCache() {
  // No persistent memory cache needed across short-lived checks
}

function mapDbUser(user: any): Omit<
  CurrentUser,
  | "rolePermissions"
  | "permissions"
  | "tenantStatus"
  | "tenantName"
  | "domainKey"
  | "productTitle"
  | "tagline"
  | "enabledModules"
  | "terminology"
  | "presets"
  | "navConfig"
  | "domainMaster"
  | "currency"
  | "currencySymbol"
  | "locale"
  | "timezone"
  | "taxConfig"
  | "branding"
  | "defaultPettyCashFloat"
  | "maxUsers"
  | "maxProjects"
> {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl ?? null,
    roles: user.roles ?? [],
    activeRole: user.activeRole,
    tenantId: Number(user.tenantId) || 1,
    isSuperAdmin: Boolean(user.isSuperAdmin) || (Array.isArray(user.roles) && user.roles.includes("super_admin")),
    phone: user.phone ?? "",
    designation: user.designation ?? "",
    department: user.department ?? "",
    status: user.status ?? "active",
    hasPasswordSet: Boolean(user.passwordHash && user.passwordSalt),
    createdAt: user.createdAt,
  };
}

export async function getTenantWorkspacePayload(tenantIdInput?: number | null) {
  const tenantId = Number(tenantIdInput) || 1;
  const [tenant] = await db
    .select()
    .from(tenantsTable)
    .where(eq(tenantsTable.id, tenantId))
    .limit(1);

  const canonicalDomainKey = resolveCanonicalDomainKey(tenant?.domainKey || "construction");
  const [domainCfg] = await db
    .select()
    .from(domainConfigsTable)
    .where(eq(domainConfigsTable.domainKey, canonicalDomainKey))
    .limit(1);

  const fallbackDomain = getDomainDefinitionFallback(canonicalDomainKey);
  const master = getDomainMasterData(canonicalDomainKey);
  const rawModules =
    Array.isArray(tenant?.enabledModules) && tenant.enabledModules.length > 0
      ? tenant.enabledModules
      : domainCfg?.defaultModules || fallbackDomain.defaultModules || ALL_MODULE_KEYS;

  const rawTax = (tenant?.taxConfigJson || {}) as Partial<TenantTaxConfig>;
  const taxConfig: TenantTaxConfig = {
    taxSystem: rawTax.taxSystem || DEFAULT_TAX_CONFIG.taxSystem,
    taxLabel: rawTax.taxLabel || DEFAULT_TAX_CONFIG.taxLabel,
    taxIdLabel: rawTax.taxIdLabel || DEFAULT_TAX_CONFIG.taxIdLabel,
    defaultTaxRate: Number.isFinite(Number(rawTax.defaultTaxRate)) ? Number(rawTax.defaultTaxRate) : DEFAULT_TAX_CONFIG.defaultTaxRate,
    retentionRate: Number.isFinite(Number(rawTax.retentionRate)) ? Number(rawTax.retentionRate) : DEFAULT_TAX_CONFIG.retentionRate,
    secondaryTaxLabel: rawTax.secondaryTaxLabel || DEFAULT_TAX_CONFIG.secondaryTaxLabel,
    retentionFormLabel: rawTax.retentionFormLabel || DEFAULT_TAX_CONFIG.retentionFormLabel,
    fiscalYearStartMonth: Number(rawTax.fiscalYearStartMonth) || DEFAULT_TAX_CONFIG.fiscalYearStartMonth,
    countryCode: rawTax.countryCode || DEFAULT_TAX_CONFIG.countryCode,
  };

  return {
    tenantId: tenant?.id || tenantId,
    tenantName: tenant?.name || "Turnkey Workspace",
    tenantStatus: tenant?.status || "active",
    domainKey: canonicalDomainKey,
    productTitle: tenant?.productTitle || "Turnkey 360°",
    tagline: tenant?.tagline || "Operations & ERP Suite",
    enabledModules: normalizeModuleKeys(rawModules),
    terminology: {
      ...fallbackDomain.terminology,
      ...(domainCfg?.terminology || {}),
      ...(tenant?.terminologyOverrides || {}),
    },
    presets: {
      machinery: tenant?.presetsJson?.machinery || domainCfg?.presets?.machinery || fallbackDomain.presets.machinery,
      delays: tenant?.presetsJson?.delays || domainCfg?.presets?.delays || fallbackDomain.presets.delays,
      trades: tenant?.presetsJson?.trades || domainCfg?.presets?.trades || fallbackDomain.presets.trades,
      activities: tenant?.presetsJson?.activities || domainCfg?.presets?.activities || fallbackDomain.presets.activities,
    },
    navConfig: fallbackDomain.navConfig || { sections: {} },
    domainMaster: {
      projectTypes: master.projectTypes,
      phases: master.phases,
      cpmTrades: master.cpmSchedule.trades,
      cpmComplianceBadge: master.cpmSchedule.complianceBadge,
      defaultSpaceType: master.boqTakeoff.defaultSpaceType,
      boqCategoryLabel: master.boqTakeoff.categoryLabel,
      fieldOps: master.fieldOps,
    },
    currency: tenant?.currency || "INR",
    currencySymbol: tenant?.currencySymbol || "₹",
    locale: tenant?.locale || "en-IN",
    timezone: tenant?.timezone || "Asia/Kolkata",
    taxConfig,
    branding: (tenant?.brandingJson || {}) as TenantBrandingConfig,
    defaultPettyCashFloat: Number(tenant?.defaultPettyCashFloat ?? 50000) || 50000,
    maxUsers: Number(tenant?.maxUsers ?? 100) || 100,
    maxProjects: Number(tenant?.maxProjects ?? 50) || 50,
  };
}

async function attachRolePermissions(
  baseUser: ReturnType<typeof mapDbUser>,
  tenantIdOverride?: number | null,
): Promise<CurrentUser> {
  const effectiveTenantId = Number(tenantIdOverride) || baseUser.tenantId || 1;
  let [roleRecord] = await db
    .select()
    .from(rolesTable)
    .where(and(eq(rolesTable.tenantId, effectiveTenantId), eq(rolesTable.key, baseUser.activeRole)))
    .limit(1);

  if (!roleRecord) {
    [roleRecord] = await db
      .select()
      .from(rolesTable)
      .where(eq(rolesTable.key, baseUser.activeRole))
      .limit(1);
  }

  let permissions = roleRecord?.permissions ?? [];
  if (baseUser.activeRole === "admin" || baseUser.activeRole === "super_admin" || baseUser.isSuperAdmin) {
    permissions = ["all"];
  } else if (permissions.length > 0) {
    permissions = upgradeLegacyPermissions(permissions).upgraded;
  }

  const workspace = await getTenantWorkspacePayload(effectiveTenantId);

  return {
    ...baseUser,
    ...workspace,
    tenantId: effectiveTenantId,
    rolePermissions: permissions,
    permissions,
  };
}

export async function findUserById(
  userId: number | string,
  tenantIdOverride?: number | null,
): Promise<CurrentUser | null> {
  const numId = Number(userId);
  if (Number.isNaN(numId) || numId <= 0) return null;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, numId)).limit(1);
  if (!user) return null;
  return attachRolePermissions(mapDbUser(user), tenantIdOverride);
}

export async function getCurrentUser(userIdOverride?: number | string | null): Promise<CurrentUser> {
  if (userIdOverride) {
    const found = await findUserById(userIdOverride);
    if (found) return found;
  }

  if (process.env.NODE_ENV === "production") {
    const err: any = new Error("Authentication required");
    err.status = 401;
    throw err;
  }

  const [user] = await db.select().from(usersTable).orderBy(usersTable.id).limit(1);
  if (!user) throw new Error("No seed user found");
  return attachRolePermissions(mapDbUser(user));
}

export async function setActiveRole(role: string, userIdOverride?: number | string | null): Promise<CurrentUser> {
  const current = await getCurrentUser(userIdOverride);
  await db
    .update(usersTable)
    .set({ activeRole: role })
    .where(eq(usersTable.id, current.id));
  return attachRolePermissions({ ...current, activeRole: role });
}

export function setSessionUser(user: any): Omit<
  CurrentUser,
  | "rolePermissions"
  | "permissions"
  | "tenantStatus"
  | "tenantName"
  | "domainKey"
  | "productTitle"
  | "tagline"
  | "enabledModules"
  | "terminology"
  | "presets"
  | "navConfig"
  | "domainMaster"
  | "currency"
  | "currencySymbol"
  | "locale"
  | "timezone"
  | "taxConfig"
  | "branding"
  | "defaultPettyCashFloat"
  | "maxUsers"
  | "maxProjects"
> {
  return mapDbUser(user);
}
