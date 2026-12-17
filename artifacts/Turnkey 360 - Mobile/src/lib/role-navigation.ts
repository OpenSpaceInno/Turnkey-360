import {
  Shield,
  Briefcase,
  HardHat,
  Calculator,
  ShoppingCart,
  Eye,
  User as UserIcon,
  UserCheck,
  Building,
  Layers,
  CheckCircle2,
  LayoutDashboard,
  Briefcase as BriefcaseIcon,
  CheckSquare,
  FileText,
  Bell,
  Settings,
  MessageSquare,
  Warehouse,
  Receipt,
  ShieldCheck,
  TrendingUp,
  Users,
  Calendar,
  Building2,
  FileCheck,
  Factory,
  Banknote,
  LucideIcon,
} from "lucide-react";

export interface MobileMenuOption {
  href: string;
  label: string;
  icon: LucideIcon;
}

export interface RoleMeta {
  key: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  color: string;
  badgeClass: string;
  description: string;
}

export const ROLE_CONFIG: Record<string, RoleMeta> = {
  super_admin: {
    key: "super_admin",
    label: "Platform Super Admin",
    shortLabel: "Super Admin",
    icon: Shield,
    color: "text-amber-600",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-300",
    description: "SaaS tenant onboarding, industry domains, module governance & ERP connectors",
  },
  admin: {
    key: "admin",
    label: "Administrator",
    shortLabel: "Admin",
    icon: Shield,
    color: "text-purple-600",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
    description: "Complete ERP governance, user administration & executive audit controls",
  },
  project_manager: {
    key: "project_manager",
    label: "Project Manager",
    shortLabel: "PM",
    icon: Briefcase,
    color: "text-blue-600",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    description: "Project scheduling, milestone tracking, budget governance & DPR approvals",
  },
  engineer: {
    key: "engineer",
    label: "Site Engineer",
    shortLabel: "Engineer",
    icon: HardHat,
    color: "text-emerald-600",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    description: "Field measurement, daily site execution, task milestones & site issue reporting",
  },
  supervisor: {
    key: "supervisor",
    label: "Site Supervisor / Foreman",
    shortLabel: "Supervisor",
    icon: UserCheck,
    color: "text-amber-600",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-300",
    description: "Daily labour muster, trade contractor monitoring, work logs & site safety",
  },
  storekeeper: {
    key: "storekeeper",
    label: "Storekeeper / Material Controller",
    shortLabel: "Storekeeper",
    icon: ShoppingCart,
    color: "text-teal-600",
    badgeClass: "bg-teal-50 text-teal-800 border-teal-300",
    description: "Material receipt, GRN verification, site inventory transfers & stock dispatch",
  },
  subcontractor: {
    key: "subcontractor",
    label: "Subcontractor / Trade Partner",
    shortLabel: "Contractor",
    icon: Building,
    color: "text-orange-600",
    badgeClass: "bg-orange-50 text-orange-800 border-orange-300",
    description: "Assigned trade package execution, daily crew deployment & progress billing (AR)",
  },
  accountant: {
    key: "accountant",
    label: "Accountant / Finance Controller",
    shortLabel: "Accounts",
    icon: Calculator,
    color: "text-amber-600",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
    description: "Client billing (AR), vendor invoice verification (AP), petty cash & cash flow",
  },
  procurement_officer: {
    key: "procurement_officer",
    label: "Procurement Officer",
    shortLabel: "Procurement",
    icon: ShoppingCart,
    color: "text-teal-600",
    badgeClass: "bg-teal-50 text-teal-700 border-teal-200",
    description: "Material requisitions, RFQs, vendor comparisons & purchase order issuance",
  },
  sales_manager: {
    key: "sales_manager",
    label: "VP Sales / Business Development",
    shortLabel: "Sales",
    icon: UserIcon,
    color: "text-indigo-600",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
    description: "Commercial pipeline, client intake, initial site feasibility & BOQ estimations",
  },
  viewer: {
    key: "viewer",
    label: "Project Stakeholder / Viewer",
    shortLabel: "Viewer",
    icon: Eye,
    color: "text-slate-600",
    badgeClass: "bg-slate-50 text-slate-700 border-slate-200",
    description: "Read-only transparency across project health, schedules & documentation",
  },
  qa_engineer: {
    key: "qa_engineer",
    label: "QA / QC Engineer",
    shortLabel: "QA/QC",
    icon: CheckCircle2,
    color: "text-rose-600",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    description: "Quality ITP checklists, Hold point releases, NCR inspections, and material test certifications",
  },
};

export const ROLE_NAV_HREFS: Record<string, string[]> = {
  super_admin: [
    "/",
    "/super-admin",
    "/leads",
    "/projects",
    "/tasks",
    "/approvals",
    "/task-templates",
    "/workshop",
    "/finance",
    "/site-expenses",
    "/finance/ar",
    "/finance/ap",
    "/procurement",
    "/procurement/orders",
    "/procurement/stock",
    "/communications",
    "/meetings",
    "/documents",
    "/notifications",
    "/settings",
    "/branches",
    "/admin",
    "/audit-logs",
  ],
  admin: [
    "/",
    "/leads",
    "/projects",
    "/tasks",
    "/approvals",
    "/task-templates",
    "/workshop",
    "/finance",
    "/site-expenses",
    "/finance/ar",
    "/finance/ap",
    "/procurement",
    "/procurement/orders",
    "/procurement/stock",
    "/communications",
    "/meetings",
    "/documents",
    "/notifications",
    "/settings",
    "/branches",
    "/admin",
    "/audit-logs",
  ],
  project_manager: [
    "/",
    "/leads",
    "/projects",
    "/tasks",
    "/approvals",
    "/task-templates",
    "/workshop",
    "/finance",
    "/site-expenses",
    "/finance/ar",
    "/finance/ap",
    "/procurement",
    "/procurement/orders",
    "/procurement/stock",
    "/communications",
    "/meetings",
    "/documents",
    "/notifications",
    "/settings",
  ],
  engineer: [
    "/",
    "/projects",
    "/tasks",
    "/approvals",
    "/site-expenses",
    "/task-templates",
    "/workshop",
    "/procurement/stock",
    "/communications",
    "/meetings",
    "/documents",
    "/notifications",
    "/settings",
  ],
  supervisor: [
    "/",
    "/projects",
    "/tasks",
    "/approvals",
    "/site-expenses",
    "/workshop",
    "/procurement/stock",
    "/communications",
    "/meetings",
    "/documents",
    "/notifications",
    "/settings",
  ],
  storekeeper: [
    "/",
    "/procurement",
    "/procurement/orders",
    "/procurement/stock",
    "/site-expenses",
    "/workshop",
    "/projects",
    "/communications",
    "/documents",
    "/notifications",
    "/settings",
  ],
  subcontractor: [
    "/",
    "/projects",
    "/tasks",
    "/communications",
    "/documents",
    "/notifications",
    "/settings",
  ],
  accountant: [
    "/",
    "/finance",
    "/site-expenses",
    "/finance/ar",
    "/finance/ap",
    "/approvals",
    "/projects",
    "/communications",
    "/meetings",
    "/documents",
    "/notifications",
    "/settings",
  ],
  procurement_officer: [
    "/",
    "/procurement",
    "/procurement/orders",
    "/procurement/stock",
    "/site-expenses",
    "/projects",
    "/communications",
    "/meetings",
    "/documents",
    "/notifications",
    "/settings",
  ],
  sales_manager: [
    "/",
    "/leads",
    "/projects",
    "/communications",
    "/meetings",
    "/documents",
    "/notifications",
    "/settings",
  ],
  viewer: [
    "/",
    "/projects",
    "/tasks",
    "/communications",
    "/meetings",
    "/documents",
    "/notifications",
    "/settings",
  ],
  qa_engineer: [
    "/",
    "/projects",
    "/tasks",
    "/site-expenses",
    "/workshop",
    "/communications",
    "/meetings",
    "/documents",
    "/notifications",
    "/settings",
  ],
};

export const ROLE_MOBILE_MENU: Record<string, MobileMenuOption[]> = {
  super_admin: [
    { href: "/super-admin", label: "SaaS Control", icon: Shield },
    { href: "/", label: "Workspace Home", icon: LayoutDashboard },
    { href: "/projects", label: "Projects", icon: BriefcaseIcon },
    { href: "/tasks", label: "Tasks & Approvals", icon: FileCheck },
    { href: "/workshop", label: "Workshop Floor", icon: Factory },
    { href: "/finance", label: "Money Overview", icon: TrendingUp },
    { href: "/site-expenses", label: "Expense Requests", icon: Banknote },
    { href: "/procurement", label: "Procurement", icon: ShoppingCart },
    { href: "/communications", label: "Updates", icon: MessageSquare },
    { href: "/branches", label: "Branches", icon: Building2 },
    { href: "/audit-logs", label: "Audit Logs", icon: Shield },
    { href: "/settings", label: "Settings", icon: Settings },
  ],
  admin: [
    { href: "/", label: "Company Home", icon: LayoutDashboard },
    { href: "/projects", label: "Projects", icon: BriefcaseIcon },
    { href: "/tasks", label: "Tasks & Approvals", icon: FileCheck },
    { href: "/leads", label: "Sales Leads", icon: Users },
    { href: "/task-templates", label: "Task Templates", icon: Layers },
    { href: "/workshop", label: "Workshop Floor", icon: Factory },
    { href: "/finance", label: "Money Overview", icon: TrendingUp },
    { href: "/site-expenses", label: "Expense Requests", icon: Banknote },
    { href: "/finance/ar", label: "Client Bills (AR)", icon: Receipt },
    { href: "/finance/ap", label: "Vendor Bills (AP)", icon: ShieldCheck },
    { href: "/procurement", label: "Material Requests", icon: ShoppingCart },
    { href: "/procurement/orders", label: "Purchase Orders", icon: CheckCircle2 },
    { href: "/procurement/stock", label: "Site Stock", icon: Warehouse },
    { href: "/branches", label: "Branches", icon: Building2 },
    { href: "/documents", label: "Documents", icon: FileText },
    { href: "/communications", label: "Site Updates", icon: MessageSquare },
    { href: "/meetings", label: "Meetings", icon: Calendar },
    { href: "/audit-logs", label: "Audit Logs", icon: Shield },
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/settings", label: "Settings & Users", icon: Settings },
  ],
  project_manager: [
    { href: "/", label: "PM Home", icon: LayoutDashboard },
    { href: "/tasks", label: "Tasks & Approvals", icon: FileCheck },
    { href: "/projects", label: "Projects", icon: BriefcaseIcon },
    { href: "/task-templates", label: "Task Templates", icon: Layers },
    { href: "/leads", label: "Sales Leads", icon: Users },
    { href: "/workshop", label: "Workshop Floor", icon: Factory },
    { href: "/finance", label: "Money & Budgets", icon: TrendingUp },
    { href: "/site-expenses", label: "Expense Requests", icon: Banknote },
    { href: "/procurement", label: "Material Requests", icon: ShoppingCart },
    { href: "/procurement/orders", label: "Purchase Orders", icon: CheckCircle2 },
    { href: "/procurement/stock", label: "Site Stock", icon: Warehouse },
    { href: "/communications", label: "Site Updates", icon: MessageSquare },
    { href: "/meetings", label: "Meetings", icon: Calendar },
    { href: "/documents", label: "Documents", icon: FileText },
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/settings", label: "Settings", icon: Settings },
  ],
  engineer: [
    { href: "/", label: "Engineer Home", icon: LayoutDashboard },
    { href: "/tasks", label: "My Site Tasks", icon: CheckSquare },
    { href: "/projects", label: "My Projects", icon: BriefcaseIcon },
    { href: "/task-templates", label: "Task Templates", icon: Layers },
    { href: "/site-expenses", label: "Expense Requests", icon: Banknote },
    { href: "/workshop", label: "Workshop Floor", icon: Factory },
    { href: "/procurement/stock", label: "Site Stock", icon: Warehouse },
    { href: "/communications", label: "Site Updates", icon: MessageSquare },
    { href: "/meetings", label: "Meetings", icon: Calendar },
    { href: "/documents", label: "Drawings & Files", icon: FileText },
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/settings", label: "My Profile", icon: Settings },
  ],
  supervisor: [
    { href: "/", label: "Supervisor Home", icon: LayoutDashboard },
    { href: "/tasks", label: "Daily Work & Tasks", icon: CheckSquare },
    { href: "/projects", label: "My Sites", icon: BriefcaseIcon },
    { href: "/site-expenses", label: "Expense Requests", icon: Banknote },
    { href: "/workshop", label: "Workshop Floor", icon: Factory },
    { href: "/procurement/stock", label: "Site Materials", icon: Warehouse },
    { href: "/communications", label: "Site Updates", icon: MessageSquare },
    { href: "/meetings", label: "Meetings", icon: Calendar },
    { href: "/documents", label: "Drawings & Files", icon: FileText },
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/settings", label: "My Profile", icon: Settings },
  ],
  qa_engineer: [
    { href: "/", label: "QA / QC Home", icon: LayoutDashboard },
    { href: "/tasks", label: "Inspections & Tasks", icon: ShieldCheck },
    { href: "/projects", label: "My Projects", icon: BriefcaseIcon },
    { href: "/workshop", label: "Workshop Floor", icon: Factory },
    { href: "/site-expenses", label: "Expense Requests", icon: Banknote },
    { href: "/documents", label: "Drawings & Specs", icon: FileText },
    { href: "/communications", label: "Site Updates", icon: MessageSquare },
    { href: "/meetings", label: "Meetings", icon: Calendar },
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/settings", label: "My Profile", icon: Settings },
  ],
  storekeeper: [
    { href: "/", label: "Store Home", icon: LayoutDashboard },
    { href: "/procurement/stock", label: "Site Stock", icon: Warehouse },
    { href: "/procurement", label: "Material Requests", icon: ShoppingCart },
    { href: "/procurement/orders", label: "Purchase Orders", icon: CheckCircle2 },
    { href: "/workshop", label: "Workshop Floor", icon: Factory },
    { href: "/site-expenses", label: "Expense Requests", icon: Banknote },
    { href: "/projects", label: "Projects", icon: BriefcaseIcon },
    { href: "/communications", label: "Site Updates", icon: MessageSquare },
    { href: "/documents", label: "Challans & Files", icon: FileText },
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/settings", label: "My Profile", icon: Settings },
  ],
  subcontractor: [
    { href: "/", label: "Work Home", icon: LayoutDashboard },
    { href: "/tasks", label: "My Work & Claims", icon: CheckSquare },
    { href: "/projects", label: "Assigned Sites", icon: BriefcaseIcon },
    { href: "/documents", label: "Drawings & Files", icon: FileText },
    { href: "/communications", label: "Site Updates", icon: MessageSquare },
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/settings", label: "My Profile", icon: Settings },
  ],
  accountant: [
    { href: "/", label: "Accounts Home", icon: LayoutDashboard },
    { href: "/finance", label: "Money Overview", icon: TrendingUp },
    { href: "/site-expenses", label: "Expense Requests", icon: Banknote },
    { href: "/finance/ar", label: "Client Bills (AR)", icon: Receipt },
    { href: "/finance/ap", label: "Vendor Bills (AP)", icon: ShieldCheck },
    { href: "/projects", label: "Projects", icon: BriefcaseIcon },
    { href: "/communications", label: "Updates", icon: MessageSquare },
    { href: "/meetings", label: "Meetings", icon: Calendar },
    { href: "/documents", label: "Invoices & Files", icon: FileText },
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/settings", label: "Settings", icon: Settings },
  ],
  procurement_officer: [
    { href: "/", label: "Procurement Home", icon: LayoutDashboard },
    { href: "/procurement", label: "Material Requests", icon: ShoppingCart },
    { href: "/procurement/orders", label: "Purchase Orders", icon: CheckCircle2 },
    { href: "/procurement/stock", label: "Stock Levels", icon: Warehouse },
    { href: "/site-expenses", label: "Expense Requests", icon: Banknote },
    { href: "/projects", label: "Projects", icon: BriefcaseIcon },
    { href: "/communications", label: "Updates", icon: MessageSquare },
    { href: "/meetings", label: "Meetings", icon: Calendar },
    { href: "/documents", label: "Documents", icon: FileText },
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/settings", label: "Settings", icon: Settings },
  ],
  sales_manager: [
    { href: "/", label: "Sales Home", icon: LayoutDashboard },
    { href: "/leads", label: "Sales Leads", icon: Users },
    { href: "/projects", label: "Projects", icon: BriefcaseIcon },
    { href: "/communications", label: "Updates", icon: MessageSquare },
    { href: "/meetings", label: "Client Meetings", icon: Calendar },
    { href: "/documents", label: "Documents", icon: FileText },
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/settings", label: "Settings", icon: Settings },
  ],
  viewer: [
    { href: "/", label: "Project Home", icon: LayoutDashboard },
    { href: "/projects", label: "Project Progress", icon: BriefcaseIcon },
    { href: "/tasks", label: "Milestones & Work", icon: CheckSquare },
    { href: "/meetings", label: "Meetings", icon: Calendar },
    { href: "/documents", label: "Drawings & Photos", icon: FileText },
    { href: "/communications", label: "Updates", icon: MessageSquare },
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/settings", label: "My Profile", icon: Settings },
  ],
};

export function getEffectivePermissions(user: any): string[] {
  const raw = user?.rolePermissions ?? user?.permissions;
  return Array.isArray(raw) ? raw : [];
}

export function hasUserPermission(user: any, permKeys: string | string[]): boolean {
  if (!user) return false;
  if (user.isSuperAdmin || user.activeRole === "super_admin" || user.activeRole === "admin") {
    return true;
  }
  const perms = getEffectivePermissions(user);
  if (perms.includes("all")) return true;
  const targets = Array.isArray(permKeys) ? permKeys : [permKeys];
  return targets.some((k) => perms.includes(k));
}

const ROUTE_PERMISSION_MAP: Array<{ prefix: string; keys: string[] }> = [
  { prefix: "/leads", keys: ["leads:view", "leads:create", "leads:edit", "boq:manage", "leads:convert"] },
  { prefix: "/projects", keys: ["projects:view", "projects:manage", "dpr:create", "quality:inspect", "workforce:attendance", "field:muster", "field:snags", "equipment:manage", "drawings:manage"] },
  { prefix: "/tasks", keys: ["tasks:manage", "projects:view", "approvals:manage", "subcontractor:claims", "quality:inspect"] },
  { prefix: "/approvals", keys: ["approvals:manage", "tasks:manage", "procurement:approve_mr", "finance:ar_manage", "finance:ap_manage"] },
  { prefix: "/task-templates", keys: ["tasks:manage", "projects:manage"] },
  { prefix: "/workshop", keys: ["workshop:view", "workshop:manage", "tasks:manage", "stock:view"] },
  { prefix: "/finance/ar", keys: ["finance:ar_view", "finance:ar_manage"] },
  { prefix: "/finance/ap", keys: ["finance:ap_view", "finance:ap_manage"] },
  { prefix: "/finance", keys: ["finance:ar_view", "finance:ar_manage", "finance:ap_view", "finance:ap_manage", "finance:petty_cash", "finance:instruments"] },
  { prefix: "/site-expenses", keys: ["expenses:write", "field:write", "dpr:create", "field:muster", "quality:inspect", "store:grn", "store:issue", "procurement:requests", "finance:petty_cash", "projects:view"] },
  { prefix: "/procurement/orders", keys: ["procurement:po", "procurement:rfq_quotes", "store:grn"] },
  { prefix: "/procurement/stock", keys: ["stock:view", "stock:transfer", "store:grn", "store:issue"] },
  { prefix: "/procurement", keys: ["procurement:requests", "procurement:approve_mr", "procurement:rfq_quotes", "procurement:po", "stock:view"] },
  { prefix: "/communications", keys: ["communications:post", "projects:view", "read:all"] },
  { prefix: "/meetings", keys: ["meetings:manage", "projects:view", "read:all"] },
  { prefix: "/documents", keys: ["drawings:manage", "projects:view", "read:all"] },
  { prefix: "/audit-logs", keys: ["audit:view"] },
  { prefix: "/branches", keys: ["branches:manage", "company:configure", "users:manage"] },
  { prefix: "/admin", keys: ["users:manage", "roles:manage"] },
];

const ROUTE_MODULE_MAP: Array<{ prefix: string; moduleKey: string }> = [
  { prefix: "/leads", moduleKey: "leads" },
  { prefix: "/projects", moduleKey: "projects" },
  { prefix: "/tasks", moduleKey: "tasks" },
  { prefix: "/approvals", moduleKey: "approvals" },
  { prefix: "/task-templates", moduleKey: "tasks" },
  { prefix: "/workshop", moduleKey: "workshop_production" },
  { prefix: "/finance", moduleKey: "finance" },
  { prefix: "/site-expenses", moduleKey: "finance" },
  { prefix: "/procurement", moduleKey: "procurement" },
  { prefix: "/communications", moduleKey: "communications" },
  { prefix: "/meetings", moduleKey: "meetings" },
  { prefix: "/documents", moduleKey: "documents" },
  { prefix: "/branches", moduleKey: "branches" },
  { prefix: "/audit-logs", moduleKey: "audit" },
];

const CLIENT_MODULE_ALIASES: Record<string, string> = {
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

function isPathAllowedByModules(path: string, enabledModules?: string[] | null): boolean {
  if (!Array.isArray(enabledModules) || enabledModules.length === 0) return true;
  const match = ROUTE_MODULE_MAP.find((r) => path === r.prefix || path.startsWith(`${r.prefix}/`));
  if (!match) return true;
  const normalized = enabledModules.map((k) => CLIENT_MODULE_ALIASES[k] || k);
  return normalized.includes(match.moduleKey);
}

const LEGACY_PERMISSION_SUFFIXES = [":write", ":read", ":approve"];

function isPathAllowedByGranularPermissions(path: string, permissions?: string[] | null): boolean {
  if (!Array.isArray(permissions) || permissions.length === 0) return true;
  if (permissions.includes("all") || permissions.includes("read:all")) return true;
  // Seeded system roles store legacy shorthand tokens (e.g. "projects:write", "finance:read", "dpr:approve"),
  // which RoleManagementTab preserves alongside any newly checked granular keys.
  // Restrict routes strictly by granular AVAILABLE_PERMISSIONS keys only when no legacy tokens are present.
  const hasLegacyTokens = permissions.some(
    (p) => LEGACY_PERMISSION_SUFFIXES.some((suffix) => p.endsWith(suffix)) || p === "materials:request"
  );
  if (hasLegacyTokens) return true;
  const rule = ROUTE_PERMISSION_MAP.find((r) => path === r.prefix || path.startsWith(`${r.prefix}/`));
  if (!rule) return true;
  return rule.keys.some((k) => permissions.includes(k));
}

const ALL_CUSTOM_ROLE_MOBILE_MENU: MobileMenuOption[] = [
  { href: "/", label: "Home Dashboard", icon: LayoutDashboard },
  { href: "/projects", label: "Projects", icon: BriefcaseIcon },
  { href: "/tasks", label: "Tasks & Ops", icon: CheckSquare },
  { href: "/leads", label: "Sales Leads", icon: Users },
  { href: "/workshop", label: "Workshop Floor", icon: Factory },
  { href: "/finance", label: "Finance Overview", icon: TrendingUp },
  { href: "/site-expenses", label: "Expense Requests", icon: Banknote },
  { href: "/finance/ar", label: "Client Bills (AR)", icon: Receipt },
  { href: "/finance/ap", label: "Vendor Bills (AP)", icon: ShieldCheck },
  { href: "/procurement", label: "Material Requests", icon: ShoppingCart },
  { href: "/procurement/orders", label: "Purchase Orders", icon: CheckCircle2 },
  { href: "/procurement/stock", label: "Site Stock", icon: Warehouse },
  { href: "/communications", label: "Site Updates", icon: MessageSquare },
  { href: "/meetings", label: "Meetings", icon: Calendar },
  { href: "/documents", label: "Documents", icon: FileText },
  { href: "/branches", label: "Branches", icon: Building2 },
  { href: "/audit-logs", label: "Audit Logs", icon: Shield },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/settings", label: "Profile & Settings", icon: Settings },
];

export function getMobileMenuForRole(
  role?: string | null,
  permissions?: string[] | null,
  enabledModules?: string[] | null
): MobileMenuOption[] {
  const resolvedRole = role || "viewer";
  const isBuiltIn = Boolean(ROLE_MOBILE_MENU[resolvedRole]);
  const baseMenu = isBuiltIn ? ROLE_MOBILE_MENU[resolvedRole]! : ALL_CUSTOM_ROLE_MOBILE_MENU;
  return baseMenu.filter(
    (item) =>
      (resolvedRole === "super_admin" || isPathAllowedByModules(item.href, enabledModules)) &&
      (resolvedRole === "admin" || resolvedRole === "super_admin" || isPathAllowedByGranularPermissions(item.href, permissions))
  );
}

function hasExplicitGranularGrant(path: string, permissions?: string[] | null): boolean {
  if (!Array.isArray(permissions) || permissions.length === 0) return false;
  if (permissions.includes("all") || permissions.includes("read:all")) return true;
  const rule = ROUTE_PERMISSION_MAP.find((r) => path === r.prefix || path.startsWith(`${r.prefix}/`));
  if (!rule) return false;
  return rule.keys.some((k) => permissions.includes(k));
}

export function isRouteAllowedForRole(
  role: string,
  path: string,
  permissions?: string[] | null,
  enabledModules?: string[] | null
): boolean {
  if (role === "super_admin") return true;
  if (path.startsWith("/super-admin")) return false;
  if (!isPathAllowedByModules(path, enabledModules)) return false;
  if (role === "admin") return true;
  if (path === "/" || path === "" || path === "/notifications" || path === "/settings") return true;

  const isBuiltInRole = Boolean(ROLE_NAV_HREFS[role]);
  if (isBuiltInRole) {
    const allowed = ROLE_NAV_HREFS[role]!;
    const allowedByRole = allowed.some((h) => {
      if (h === "/") return path === "/";
      return path === h || path.startsWith(`${h}/`);
    });
    if (!Array.isArray(permissions) || permissions.length === 0) {
      return allowedByRole;
    }
    // Allow if role defaults allow it (and granular perms don't revoke it) OR an explicit granular perm grants it
    return (allowedByRole && isPathAllowedByGranularPermissions(path, permissions)) || hasExplicitGranularGrant(path, permissions);
  }

  // Custom Roles: evaluate dynamically from granted permissions + enabled SaaS modules
  return isPathAllowedByGranularPermissions(path, permissions);
}

export const ROLE_PROJECT_TABS: Record<string, string[]> = {
  super_admin: ["overview", "tasks", "dpr", "punchlist", "quality", "labour", "equipment", "budget", "variations", "documents", "client-portal"],
  admin: ["overview", "tasks", "dpr", "punchlist", "quality", "labour", "equipment", "budget", "variations", "documents", "client-portal"],
  project_manager: ["overview", "tasks", "dpr", "punchlist", "quality", "labour", "equipment", "budget", "variations", "documents", "client-portal"],
  engineer: ["overview", "tasks", "dpr", "punchlist", "quality", "labour", "equipment", "documents"],
  supervisor: ["overview", "tasks", "dpr", "punchlist", "labour", "equipment", "documents"],
  qa_engineer: ["overview", "tasks", "dpr", "punchlist", "quality", "documents"],
  storekeeper: ["overview", "tasks", "equipment", "documents"],
  subcontractor: ["overview", "tasks", "punchlist", "documents"],
  accountant: ["overview", "budget", "variations", "documents"],
  procurement_officer: ["overview", "tasks", "documents"],
  sales_manager: ["overview", "tasks", "documents", "client-portal"],
  viewer: ["overview", "tasks", "documents", "client-portal"],
};

export function getAllowedProjectTabsForRole(role?: string | null): string[] {
  if (!role) return ROLE_PROJECT_TABS.viewer;
  return ROLE_PROJECT_TABS[role] || ROLE_PROJECT_TABS.viewer;
}

// ─── Commercial & Budget Permissions ─────────────────────────────────────────

/**
 * Roles authorized to see project budgets, financial summaries, expenses,
 * company billing totals, and overall project commercials.
 * Field/operational roles (engineer, supervisor, storekeeper, subcontractor, viewer)
 * MUST NEVER see project commercial budgets or company financials.
 */
export const COMMERCIAL_ROLES = ["super_admin", "admin", "accountant", "project_manager"];

export function canViewCommercials(role?: string | null): boolean {
  if (!role) return false;
  return COMMERCIAL_ROLES.includes(role);
}

/**
 * Roles authorized to see sales pipeline value and client deal estimates.
 */
export function canViewSalesCommercials(role?: string | null): boolean {
  if (!role) return false;
  return ["super_admin", "admin", "sales_manager"].includes(role);
}

/**
 * Roles authorized to see procurement purchase order amounts.
 */
export function canViewProcurementCommercials(role?: string | null): boolean {
  if (!role) return false;
  return ["super_admin", "admin", "accountant", "procurement_officer", "project_manager"].includes(role);
}


