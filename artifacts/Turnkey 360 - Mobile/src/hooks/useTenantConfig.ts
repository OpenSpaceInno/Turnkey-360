import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useGetCurrentUser } from "@workspace/api-client-react";
import { parseJsonResponseSafely } from "@/lib/authFetch";
import { setRuntimeTenantCurrencyConfig, type CurrencyTenantConfig } from "@/lib/currency";

export interface TenantTaxConfig {
  taxSystem: string;
  taxLabel: string;
  taxIdLabel: string;
  defaultTaxRate: number;
  retentionRate: number;
  secondaryTaxLabel: string;
  retentionFormLabel: string;
  fiscalYearStartMonth?: number;
  countryCode: string;
}

export interface TenantConfig extends CurrencyTenantConfig {
  tenantId: number;
  tenantStatus: string;
  slug: string;
  name: string;
  domainKey: string;
  domainLabel?: string;
  productTitle: string;
  tagline: string;
  enabledModules: string[];
  terminology: Record<string, string>;
  presets: {
    machinery?: string[];
    delays?: string[];
    trades?: string[];
    activities?: string[];
  };
  navConfig?: {
    sections?: Record<string, string>;
    itemLabels?: Record<string, string>;
  };
  fieldOps: FieldOpsConfig;
  currency: string;
  currencySymbol: string;
  locale: string;
  timezone: string;
  taxConfig: TenantTaxConfig;
  branding: {
    logoUrl?: string;
    primaryColor?: string;
    accentColor?: string;
    footerNote?: string;
  };
  defaultPettyCashFloat: number;
  maxUsers: number;
  maxProjects: number;
  isModuleEnabled: (moduleKey: string) => boolean;
}

export interface FieldOpsConfig {
  defaultReporterRole: string;
  helperRoleDesc: string;
  machineryPlaceholder: string;
  delayPlaceholder: string;
  workExecutedPlaceholder: string;
  defectCategories: Array<{ id: string; label: string }>;
  defectChips: Array<{ text: string; cat: string; pri: "low" | "medium" | "high" | "critical" }>;
  defectPlaceholder: string;
  quickMaterials: Array<{
    name: string;
    defaultQty: number;
    unit: string;
    icon: string;
    quickOptions: number[];
  }>;
  expenseCategories: Array<{ id: string; label: string }>;
  noteTagChips: Array<{ label: string; badge: string; prefix: string }>;
  noteSubjectPlaceholder: string;
  noteBodyPlaceholder: string;
  attendanceLocationPlaceholder: string;
  quickActionCopy: {
    dprDesc: string;
    defectDesc: string;
    indentDesc: string;
    expenseDesc: string;
    noteDesc: string;
    drawingsDesc: string;
  };
}

const DEFAULT_TERMINOLOGY: Record<string, string> = {
  siteLabel: "Site",
  projectLabel: "Project",
  boqLabel: "BOQ",
  defectLabel: "Snag",
  dprLabel: "Daily Progress Report",
  workforceLabel: "Workforce",
  workshopLabel: "Workshop Production",
  clientPortalLabel: "Client Portal",
  materialLabel: "Materials",
};

const DEFAULT_PRESETS = {
  machinery: [
    "Concrete Mixer",
    "Tile Cutter",
    "Tower Crane",
    "Scaffold Hoist",
    "Diesel Generator",
    "Airless Paint Sprayer",
    "Core Cutting Drill",
    "Compactor Plate",
  ],
  delays: [
    "No Delays • Normal Progress",
    "Material Delivery Delayed",
    "Heavy Rainfall / Site Inundation",
    "Architect Design Clarification Pending",
    "Temporary Site Power Cut",
    "Labour Shortage / Festival Leave",
  ],
  trades: ["Trade Technician", "Supervisor", "Operator", "Helper"],
  activities: ["Mobilization & Survey", "Core Execution", "Services & Systems", "Quality Check", "Handover & Sign-Off"],
};

const DEFAULT_FIELD_OPS: FieldOpsConfig = {
  defaultReporterRole: "Field Engineer",
  helperRoleDesc: "Material Handling, Prep, Support Crew",
  machineryPlaceholder: "Other tools, testers, or equipment...",
  delayPlaceholder: "Specific operational delay or drawing hold...",
  workExecutedPlaceholder: "Describe work executed, outputs achieved, and quality observations...",
  defectCategories: [
    { id: "execution", label: "Execution" },
    { id: "finishes", label: "Finishes" },
    { id: "electrical", label: "Electrical" },
    { id: "mechanical", label: "Mechanical" },
    { id: "quality", label: "Quality QC" },
    { id: "safety", label: "Safety" },
  ],
  defectChips: [
    { text: "Dimensional Deviation", cat: "execution", pri: "high" },
    { text: "Surface Finish / Alignment Issue", cat: "finishes", pri: "medium" },
    { text: "Electrical Continuity / Power Issue", cat: "electrical", pri: "critical" },
    { text: "Safety Guard / Permit Missing", cat: "safety", pri: "critical" },
  ],
  defectPlaceholder: "Location / zone, inspection finding, and corrective action needed...",
  quickMaterials: [
    { name: "Fasteners & Anchors", defaultQty: 50, unit: "Sets", icon: "🔩", quickOptions: [25, 50, 100] },
    { name: "Sealant / Adhesive", defaultQty: 10, unit: "Tubes", icon: "🧴", quickOptions: [5, 10] },
    { name: "Electrical Cabling", defaultQty: 100, unit: "Mtr", icon: "🔌", quickOptions: [50, 100] },
    { name: "PPE & Safety Kit", defaultQty: 10, unit: "Sets", icon: "🦺", quickOptions: [5, 10] },
  ],
  expenseCategories: [
    { id: "consumables", label: "Consumables & Hardware" },
    { id: "fuel", label: "Fuel & Equipment" },
    { id: "wages", label: "Shift / Helper Wages" },
    { id: "freight", label: "Freight & Cartage" },
    { id: "welfare", label: "Crew Welfare" },
    { id: "repair", label: "Tool Maintenance" },
  ],
  noteTagChips: [
    { label: "+ Work Done", badge: "WORK DONE", prefix: "<strong>[WORK DONE]</strong> " },
    { label: "+ Blocker", badge: "BLOCKER", prefix: "<strong>[BLOCKER]</strong> " },
    { label: "+ Material Need", badge: "MATERIAL NEED", prefix: "<strong>[MATERIAL NEED]</strong> " },
    { label: "+ Safety Obs", badge: "SAFETY OBS", prefix: "<strong>[SAFETY OBS]</strong> " },
  ],
  noteSubjectPlaceholder: "e.g. Shift Execution & Inspection Note",
  noteBodyPlaceholder: "Write formatted field instructions, observations, or attach photos...",
  attendanceLocationPlaceholder: "e.g. Main Work Zone / Field Office",
  quickActionCopy: {
    dprDesc: "Record deployed crew, work completed & progress photos",
    defectDesc: "Snap a photo of any issue or QC item needing rectification",
    indentDesc: "Request consumables, components, or supplies for your team",
    expenseDesc: "Submit a petty cash bill or field voucher with receipt photo",
    noteDesc: "Publish formatted notes, checklists, or voice memos",
    drawingsDesc: "Open project drawings, schematics, and marked plans",
  },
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

const MODULE_ALIASES: Record<string, string> = {
  pre_construction: "leads",
  core_projects: "projects",
  tasks_schedule: "tasks",
  field_dpr: "dpr",
  quality_safety: "quality",
  workforce_attendance: "workforce",
  equipment_assets: "equipment",
  finance_billing: "finance",
  procurement_inventory: "procurement",
  collab_notes: "communications",
  collab_docs: "documents",
  multi_branch: "branches",
  audit_trail: "audit",
  erp_sync: "erp",
  workshop: "workshop_production",
  hr: "workforce",
  inventory: "procurement",
  commercial_billing: "finance",
  client_portal: "documents",
};

export function useTenantConfig(): TenantConfig {
  const { data: user } = useGetCurrentUser({
    query: { retry: false, staleTime: 30_000 },
  } as any);

  const u = user as any;
  const hasUserConfig = Boolean(u?.domainKey || Array.isArray(u?.enabledModules));

  const { data: workspaceConfig } = useQuery({
    queryKey: ["workspace_config"],
    queryFn: async () => {
      const res = await fetch("/api/workspace/config");
      if (!res.ok) return null;
      return parseJsonResponseSafely(res);
    },
    staleTime: 60_000,
    enabled: !hasUserConfig,
  });

  const rawModules: string[] = Array.isArray(u?.enabledModules)
    ? u.enabledModules
    : Array.isArray(workspaceConfig?.enabledModules)
    ? workspaceConfig.enabledModules
    : [];

  const enabledModules = Array.from(
    new Set(rawModules.map((m) => MODULE_ALIASES[String(m).toLowerCase()] || String(m).toLowerCase())),
  );

  const terminology: Record<string, string> = {
    ...DEFAULT_TERMINOLOGY,
    ...(workspaceConfig?.terminology || {}),
    ...(u?.terminology || {}),
  };

  const presets = {
    ...DEFAULT_PRESETS,
    ...(workspaceConfig?.presets || {}),
    ...(u?.presets || {}),
  };

  const rawFieldOps = u?.domainMaster?.fieldOps || workspaceConfig?.domainMaster?.fieldOps;
  const fieldOps: FieldOpsConfig = rawFieldOps
    ? {
        ...DEFAULT_FIELD_OPS,
        ...rawFieldOps,
        quickActionCopy: {
          ...DEFAULT_FIELD_OPS.quickActionCopy,
          ...(rawFieldOps.quickActionCopy || {}),
        },
      }
    : DEFAULT_FIELD_OPS;

  const currency = u?.currency || workspaceConfig?.currency || "INR";
  const currencySymbol = u?.currencySymbol || workspaceConfig?.currencySymbol || "₹";
  const locale = u?.locale || workspaceConfig?.locale || (currency === "INR" ? "en-IN" : "en-US");
  const taxConfig: TenantTaxConfig = {
    ...DEFAULT_TAX_CONFIG,
    ...(workspaceConfig?.taxConfig || {}),
    ...(u?.taxConfig || {}),
  };

  // Sync synchronously during render so child pages immediately format in tenant currency on first paint
  if (u?.currency || workspaceConfig?.currency) {
    setRuntimeTenantCurrencyConfig({ currency, currencySymbol, locale, taxConfig });
  }

  useEffect(() => {
    setRuntimeTenantCurrencyConfig({ currency, currencySymbol, locale, taxConfig });
  }, [currency, currencySymbol, locale, taxConfig.taxLabel, taxConfig.defaultTaxRate]);

  return {
    tenantId: Number(u?.tenantId || workspaceConfig?.tenantId || 1),
    tenantStatus: u?.tenantStatus || workspaceConfig?.tenantStatus || "active",
    slug: workspaceConfig?.slug || "kanak-turnkey",
    name: u?.tenantName || workspaceConfig?.tenantName || workspaceConfig?.name || "Workspace",
    domainKey: u?.domainKey || workspaceConfig?.domainKey || "construction",
    domainLabel: workspaceConfig?.domainLabel,
    productTitle: u?.productTitle || workspaceConfig?.productTitle || "Turnkey 360°",
    tagline: u?.tagline || workspaceConfig?.tagline || "Operations & ERP Suite",
    enabledModules,
    terminology,
    presets,
    fieldOps,
    navConfig: u?.navConfig || workspaceConfig?.navConfig || {},
    currency,
    currencySymbol,
    locale,
    timezone: u?.timezone || workspaceConfig?.timezone || "Asia/Kolkata",
    taxConfig,
    branding: u?.branding || workspaceConfig?.branding || {},
    defaultPettyCashFloat: Number(u?.defaultPettyCashFloat ?? workspaceConfig?.defaultPettyCashFloat ?? 50000),
    maxUsers: Number(u?.maxUsers ?? workspaceConfig?.maxUsers ?? 100),
    maxProjects: Number(u?.maxProjects ?? workspaceConfig?.maxProjects ?? 50),
    isModuleEnabled: (moduleKey: string) => {
      if (enabledModules.length === 0) return true;
      const norm = MODULE_ALIASES[moduleKey.toLowerCase()] || moduleKey.toLowerCase();
      return enabledModules.includes(norm);
    },
  };
}
