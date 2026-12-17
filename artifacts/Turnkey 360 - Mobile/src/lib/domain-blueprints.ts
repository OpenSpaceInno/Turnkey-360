import {
  LayoutDashboard,
  Users,
  Briefcase,
  CheckSquare,
  FileText,
  DollarSign,
  TrendingUp,
  Receipt,
  ShieldCheck,
  ShoppingCart,
  Warehouse,
  Layers,
  MessageSquare,
  Calendar,
  Factory,
  CheckCircle2,
  Banknote,
  type LucideIcon,
} from "lucide-react";

export interface NavChildItem {
  name: string;
  href: string;
  icon: LucideIcon;
  moduleKey?: string;
}

export interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  section?: string;
  moduleKey?: string;
  children?: NavChildItem[];
}

export interface DomainBlueprintMeta {
  domainKey: string;
  shortSubtitle: string;
  sectionLabels: {
    overview: string;
    commercial: string;
    execution: string;
    manufacturing: string;
    finance: string;
    supply: string;
    collaboration: string;
  };
  itemLabels: {
    leads?: string;
    projects?: string;
    tasks?: string;
    approvals?: string;
    workshop?: string;
    finance?: string;
    procurement?: string;
  };
}

export const DOMAIN_BLUEPRINTS: Record<string, DomainBlueprintMeta> = {
  construction: {
    domainKey: "construction",
    shortSubtitle: "Contracting ERP",
    sectionLabels: {
      overview: "Overview",
      commercial: "Commercial & Sales",
      execution: "Site Operations",
      manufacturing: "Production",
      finance: "Financial Management",
      supply: "Supply Chain & Site Stores",
      collaboration: "Collaboration",
    },
    itemLabels: {
      leads: "Leads & Bids",
      projects: "Construction Sites",
      tasks: "Site Tasks & DPR",
      approvals: "PM Approvals",
    },
  },
  interiors: {
    domainKey: "interiors",
    shortSubtitle: "Interiors Studio ERP",
    sectionLabels: {
      overview: "Overview",
      commercial: "Studio CRM & Estimates",
      execution: "Design & Execution",
      manufacturing: "Custom Millwork",
      finance: "Client & Vendor Billing",
      supply: "Material & FF&E Sourcing",
      collaboration: "Client & Team Sync",
    },
    itemLabels: {
      leads: "Design Leads & BOQ",
      projects: "Interior Projects",
      tasks: "Fit-Out & Checklists",
      approvals: "Design & Bill Sign-Off",
      workshop: "Joinery & Millwork",
    },
  },
  furniture: {
    domainKey: "furniture",
    shortSubtitle: "Modular Furniture ERP",
    sectionLabels: {
      overview: "Overview",
      commercial: "Showroom & Configurator",
      execution: "Delivery & Installation",
      manufacturing: "Factory & Dispatch",
      finance: "Invoices & Collections",
      supply: "Hardware & Board Stores",
      collaboration: "Coordination",
    },
    itemLabels: {
      leads: "Showroom Orders & Quotes",
      projects: "Installations & Dispatches",
      tasks: "Assembly & Snags",
      approvals: "Order Sign-Offs",
      workshop: "Factory Production",
    },
  },
  furniture_manufacturing: {
    domainKey: "furniture_manufacturing",
    shortSubtitle: "Manufacturing & Shopfloor",
    sectionLabels: {
      overview: "Overview",
      commercial: "B2B Dealers & Quotes",
      execution: "Site Fitment",
      manufacturing: "Shopfloor Production",
      finance: "Costing & Ledgers",
      supply: "Raw Material & Timber",
      collaboration: "Engineering & QC",
    },
    itemLabels: {
      leads: "B2B Orders & BOMs",
      projects: "Turnkey Installations",
      tasks: "QC & Dispatch Checklists",
      approvals: "Batch Releases",
      workshop: "Workshop Floor (WIP)",
    },
  },
  mep: {
    domainKey: "mep",
    shortSubtitle: "MEP & Engineering ERP",
    sectionLabels: {
      overview: "Overview",
      commercial: "Tenders & Estimation",
      execution: "Field Engineering & QA",
      manufacturing: "Prefab & Ducting",
      finance: "RA Billing & Retentions",
      supply: "Equipment & Consumables",
      collaboration: "Technical Docs",
    },
    itemLabels: {
      leads: "Tenders & Technical Bids",
      projects: "MEP Packages",
      tasks: "Testing & Commissioning",
      approvals: "Technical Sign-Offs",
      workshop: "Duct & Panel Prefab",
    },
  },
  pmc_engineering: {
    domainKey: "pmc_engineering",
    shortSubtitle: "PMC & Architecture",
    sectionLabels: {
      overview: "Overview",
      commercial: "Client Proposals",
      execution: "Project Governance",
      manufacturing: "Mockups",
      finance: "Fee Milestones",
      supply: "Vendor Coordination",
      collaboration: "RFIs, MOM & Drawings",
    },
    itemLabels: {
      leads: "RFPs & Proposals",
      projects: "Managed Portfolios",
      tasks: "Inspections & Audits",
      approvals: "Design & Change Sign-Off",
    },
  },
  renewable_epc: {
    domainKey: "renewable_epc",
    shortSubtitle: "Solar & Renewable EPC",
    sectionLabels: {
      overview: "Overview",
      commercial: "PPA & Solar Bids",
      execution: "Plant Construction",
      manufacturing: "String & Combiner Prefab",
      finance: "EPC Milestone Billing",
      supply: "Modules, Inverters & BOS",
      collaboration: "Site Engineering",
    },
    itemLabels: {
      leads: "Solar RFPs & Surveys",
      projects: "Solar & BESS Plants",
      tasks: "Erection & Commissioning",
      approvals: "Utility & PM Approvals",
    },
  },
  retail_fixtures: {
    domainKey: "retail_fixtures",
    shortSubtitle: "Retail & Display Rollouts",
    sectionLabels: {
      overview: "Overview",
      commercial: "Brand Rollout Accounts",
      execution: "Store Fit-Outs",
      manufacturing: "Fixture Fabrication",
      finance: "Rollout Billing",
      supply: "Displays & Signage Stock",
      collaboration: "Store Handover Docs",
    },
    itemLabels: {
      leads: "Brand RFPs & Rollouts",
      projects: "Store Locations",
      tasks: "Store Night-Install Tasks",
      approvals: "Store Handover Approvals",
      workshop: "Fixture Fabrication",
    },
  },
  architecture: {
    domainKey: "architecture",
    shortSubtitle: "Architecture & Design Studio",
    sectionLabels: {
      overview: "Studio Hub",
      commercial: "Commissions & Briefs",
      execution: "Design Studios",
      manufacturing: "Model & Material Lab",
      finance: "Stage Fee Billing",
      supply: "Samples & Swatches",
      collaboration: "GFC Drawings & MOM",
    },
    itemLabels: {
      leads: "Design Inquiries",
      projects: "Design Commissions",
      tasks: "Deliverables & GFC",
      approvals: "Design Approvals",
    },
  },
  infrastructure: {
    domainKey: "infrastructure",
    shortSubtitle: "Civil Infra & Highways",
    sectionLabels: {
      overview: "Overview",
      commercial: "Tenders & Bids",
      execution: "Infra Packages",
      manufacturing: "Batching & Crusher",
      finance: "IPC & SOR Billing",
      supply: "Aggregates & Fleet",
      collaboration: "Alignment & Docs",
    },
    itemLabels: {
      leads: "Authority Tenders",
      projects: "Infra Packages",
      tasks: "Chainage & WBS",
      approvals: "IE & PM Approvals",
    },
  },
  software_it: {
    domainKey: "software_it",
    shortSubtitle: "Software & IT Delivery",
    sectionLabels: {
      overview: "Delivery Hub",
      commercial: "RFPs & Discovery",
      execution: "Engagements & Sprints",
      manufacturing: "CI / Build Pipeline",
      finance: "Milestone Billing",
      supply: "Licenses & Cloud Assets",
      collaboration: "Specs & Release Notes",
    },
    itemLabels: {
      leads: "RFPs & Discovery",
      projects: "Delivery Engagements",
      tasks: "Sprints & Backlog",
      approvals: "Release Approvals",
    },
  },
};

const FRONTEND_DOMAIN_ALIASES: Record<string, string> = {
  turnkey_construction: "construction",
  residential_interiors: "interiors",
  modular_furniture: "furniture",
  mep_contracting: "mep",
  architectural_studio: "architecture",
  design_studio: "architecture",
  civil_infra: "infrastructure",
  highways: "infrastructure",
  bridges: "infrastructure",
  it_services: "software_it",
  software: "software_it",
  saas_delivery: "software_it",
};

export interface NavConfigOverride {
  sections?: {
    overview?: string;
    preExecution?: string;
    execution?: string;
    field?: string;
    commercial?: string;
    collab?: string;
    enterprise?: string;
    manufacturing?: string;
    finance?: string;
    supply?: string;
    collaboration?: string;
  };
  itemLabels?: Record<string, string>;
}

/**
 * Resolves dynamic domain-aware navigation items for Desktop Sidenav & Mobile Menus.
 */
export function buildTenantNavItems(params: {
  domainKey?: string | null;
  terminology?: Record<string, any> | null;
  navConfig?: NavConfigOverride | null;
}): NavItem[] {
  const rawKey = (params.domainKey || "construction").trim().toLowerCase();
  const canonicalKey = FRONTEND_DOMAIN_ALIASES[rawKey] || rawKey;
  const key = DOMAIN_BLUEPRINTS[canonicalKey] ? canonicalKey : "construction";
  const bp = DOMAIN_BLUEPRINTS[key] || DOMAIN_BLUEPRINTS.construction;
  const term = params.terminology || {};
  const overrideLabels = params.navConfig?.itemLabels || {};
  const overrideSections = params.navConfig?.sections || {};

  const projectLabel = overrideLabels.projects || term.projectsLabel || bp.itemLabels.projects || "Projects";
  const leadsLabel = overrideLabels.leads || term.leadsLabel || bp.itemLabels.leads || "Leads & Bids";
  const tasksLabel = overrideLabels.tasks || bp.itemLabels.tasks || "Tasks & Operations";
  const approvalsLabel = overrideLabels.approvals || bp.itemLabels.approvals || "Approvals Queue";
  const workshopLabel = overrideLabels.workshop_production || overrideLabels.workshop || bp.itemLabels.workshop || "Workshop Production";

  return [
    {
      name: "Dashboard",
      href: "/",
      icon: LayoutDashboard,
      section: overrideSections.overview || bp.sectionLabels.overview,
    },
    {
      name: leadsLabel,
      href: "/leads",
      icon: Users,
      section: overrideSections.preExecution || bp.sectionLabels.commercial,
      moduleKey: "leads",
    },
    {
      name: projectLabel,
      href: "/projects",
      icon: Briefcase,
      section: overrideSections.execution || bp.sectionLabels.execution,
      moduleKey: "projects",
    },
    {
      name: tasksLabel,
      href: "/tasks",
      icon: CheckSquare,
      section: overrideSections.execution || bp.sectionLabels.execution,
      moduleKey: "tasks",
      children: [
        { name: "All Tasks & Ops", href: "/tasks", icon: CheckSquare, moduleKey: "tasks" },
        { name: approvalsLabel, href: "/approvals", icon: CheckCircle2, moduleKey: "approvals" },
        { name: "Work Templates", href: "/task-templates", icon: Layers, moduleKey: "tasks" },
      ],
    },
    {
      name: `${term.siteLabel || "Site"} Expenses`,
      href: "/site-expenses",
      icon: Banknote,
      section: overrideSections.execution || bp.sectionLabels.execution,
      moduleKey: "finance",
    },
    {
      name: workshopLabel,
      href: "/workshop",
      icon: Factory,
      section: overrideSections.manufacturing || bp.sectionLabels.manufacturing,
      moduleKey: "workshop_production",
    },
    {
      name: overrideLabels.finance || "Finance & Accounts",
      href: "/finance",
      icon: DollarSign,
      section: overrideSections.finance || overrideSections.commercial || bp.sectionLabels.finance,
      moduleKey: "finance",
      children: [
        { name: "Overview & Cash Flow", href: "/finance", icon: TrendingUp, moduleKey: "finance" },
        { name: "Client Billing (AR)", href: "/finance/ar", icon: Receipt, moduleKey: "finance" },
        { name: "Vendor Invoicing (AP)", href: "/finance/ap", icon: ShieldCheck, moduleKey: "finance" },
      ],
    },
    {
      name: overrideLabels.procurement || "Procurement & Stock",
      href: "/procurement",
      icon: ShoppingCart,
      section: overrideSections.supply || overrideSections.commercial || bp.sectionLabels.supply,
      moduleKey: "procurement",
      children: [
        { name: "Requisitions Pipeline", href: "/procurement", icon: Layers, moduleKey: "procurement" },
        { name: "Purchasing & POs", href: "/procurement/orders", icon: ShoppingCart, moduleKey: "procurement" },
        { name: "Stock & Warehouse", href: "/procurement/stock", icon: Warehouse, moduleKey: "procurement" },
      ],
    },
    {
      name: "Communications",
      href: "/communications",
      icon: MessageSquare,
      section: overrideSections.collab || overrideSections.collaboration || bp.sectionLabels.collaboration,
      moduleKey: "communications",
    },
    {
      name: "Meetings & MOM",
      href: "/meetings",
      icon: Calendar,
      section: overrideSections.collab || overrideSections.collaboration || bp.sectionLabels.collaboration,
      moduleKey: "meetings",
    },
    {
      name: "Documents",
      href: "/documents",
      icon: FileText,
      section: overrideSections.collab || overrideSections.collaboration || bp.sectionLabels.collaboration,
      moduleKey: "documents",
    },
  ];
}

export function getDomainSubtitle(domainKey?: string | null): string {
  if (domainKey && DOMAIN_BLUEPRINTS[domainKey]) {
    return DOMAIN_BLUEPRINTS[domainKey].shortSubtitle;
  }
  return DOMAIN_BLUEPRINTS.construction.shortSubtitle;
}
