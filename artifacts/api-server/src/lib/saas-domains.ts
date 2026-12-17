export interface StarterTaskTemplateDef {
  name: string;
  category: string;
  items: Array<{ title: string; stage: string; estimatedHours: number }>;
}

export interface DomainNavConfig {
  sections: {
    overview?: string;
    preExecution?: string;
    execution?: string;
    field?: string;
    commercial?: string;
    collab?: string;
    enterprise?: string;
  };
  itemLabels?: Record<string, string>;
}

export interface DomainDefinition {
  domainKey: string;
  aliases?: string[];
  label: string;
  description: string;
  defaultModules: string[];
  terminology: Record<string, string>;
  presets: {
    machinery: string[];
    delays: string[];
    trades: string[];
    activities: string[];
  };
  defaultRoles: string[];
  navConfig?: DomainNavConfig;
  starterTaskTemplates?: StarterTaskTemplateDef[];
}

export const MODULE_CATALOG: Array<{
  key: string;
  aliases?: string[];
  label: string;
  category: string;
  description: string;
}> = [
  { key: "leads", aliases: ["pre_construction"], label: "Pre-Construction & Leads", category: "Commercial", description: "Client inquiries, feasibility visits, BOQ/BOM estimates, and proposals" },
  { key: "projects", aliases: ["core_projects"], label: "Projects & Operations", category: "Core", description: "Project workspaces, stages, team assignments, and client portals" },
  { key: "tasks", aliases: ["tasks_schedule"], label: "Tasks & Schedule", category: "Core", description: "Milestones, schedules, templates, and task progress tracking" },
  { key: "approvals", label: "Approvals Queue", category: "Core", description: "Unified approval center for reports, claims, requisitions, and bills" },
  { key: "dpr", aliases: ["field_dpr"], label: "Daily Progress Reports", category: "Field", description: "Daily work logs, headcount, tools, and photo evidence" },
  { key: "quality", aliases: ["quality_safety"], label: "Quality, ITP & Safety", category: "Field", description: "Quality checklists, inspections, NCRs, and safety briefings" },
  { key: "workforce", aliases: ["workforce_attendance"], label: "Workforce & Attendance", category: "Field", description: "Daily IN/OUT attendance, muster logs, and trade contractor tracking" },
  { key: "equipment", aliases: ["equipment_assets"], label: "Plant & Equipment", category: "Field", description: "Machinery allocation, operating hours, and utilization logs" },
  { key: "finance", aliases: ["finance_billing"], label: "Finance & Billing (AR/AP)", category: "Financial", description: "Billing, invoices, vendor payouts, petty cash, and bank reconciliation" },
  { key: "procurement", aliases: ["procurement_inventory"], label: "Procurement & Inventory", category: "Supply Chain", description: "Material requests, RFQs, purchase orders, GRN, and stock transfers" },
  { key: "workshop_production", aliases: ["workshop"], label: "Workshop & Manufacturing", category: "Manufacturing", description: "Factory BOM, CNC cutting/edge-banding queue, QC, and site dispatch" },
  { key: "communications", aliases: ["collab_notes"], label: "Updates & Notes", category: "Collaboration", description: "Rich notes, site logs, checklists, and team communications" },
  { key: "meetings", label: "Meetings & MOM", category: "Collaboration", description: "Client/team coordination meetings and minutes" },
  { key: "documents", aliases: ["collab_docs"], label: "Drawings & Documents", category: "Collaboration", description: "Plans, CAD/PDF files, specifications, and markup pins" },
  { key: "branches", aliases: ["multi_branch"], label: "Multi-Branch Hubs", category: "Enterprise", description: "Regional branches, consolidated budgets, and cross-branch rollups" },
  { key: "audit", aliases: ["audit_trail"], label: "Audit Trail Logs", category: "Governance", description: "Immutable security, permission, and workflow audit trails" },
  { key: "erp", aliases: ["erp_sync"], label: "Generic ERP Connectors", category: "Integrations", description: "Configurable JSON, CSV, XML, Tally XML, webhooks & scoped API keys" },
];

export const MODULE_KEY_ALIASES: Record<string, string> = {};
for (const mod of MODULE_CATALOG) {
  MODULE_KEY_ALIASES[mod.key] = mod.key;
  for (const alias of mod.aliases || []) {
    MODULE_KEY_ALIASES[alias] = mod.key;
  }
}

export function normalizeModuleKey(key: string): string {
  const k = String(key || "").trim().toLowerCase();
  return MODULE_KEY_ALIASES[k] || k;
}

export function normalizeModuleKeys(keys: unknown): string[] {
  if (!Array.isArray(keys)) return [];
  const out = new Set<string>();
  for (const k of keys) {
    const norm = normalizeModuleKey(String(k));
    if (norm) out.add(norm);
  }
  return Array.from(out);
}

export const ALL_MODULE_KEYS = MODULE_CATALOG.map((m) => m.key);
export const STANDARD_TURNKEY_MODULES = MODULE_CATALOG
  .filter((m) => m.key !== "workshop_production")
  .map((m) => m.key);

export const DEFAULT_DOMAIN_DEFINITIONS: DomainDefinition[] = [
  {
    domainKey: "construction",
    aliases: ["turnkey_construction"],
    label: "Turnkey Construction & Civil",
    description: "End-to-end civil construction, structural works, MEP coordination, and site execution.",
    defaultModules: [...STANDARD_TURNKEY_MODULES],
    terminology: {
      siteLabel: "Site",
      projectLabel: "Project",
      boqLabel: "BOQ",
      defectLabel: "Snag",
      dprLabel: "Daily Progress Report",
      workforceLabel: "Workforce",
      workshopLabel: "Precast Yard",
      clientPortalLabel: "Client Portal",
      materialLabel: "Materials",
    },
    presets: {
      machinery: [
        "Concrete Mixer", "Tile Cutter", "Tower Crane", "Scaffold Hoist",
        "Diesel Generator", "Airless Paint Sprayer", "Core Cutting Drill", "Compactor Plate",
      ],
      delays: [
        "No Delays • Normal Progress", "Material Delivery Delayed",
        "Heavy Rainfall / Site Inundation", "Architect Design Clarification Pending",
        "Temporary Site Power Cut", "Labour Shortage / Festival Leave",
      ],
      trades: ["Mason", "Carpenter", "Bar Bender", "Electrician", "Plumber", "Painter", "Helper"],
      activities: ["Excavation & PCC", "RCC Slab Casting", "Brickwork & AAC Blocks", "Plastering", "Waterproofing", "Tiling"],
    },
    defaultRoles: ["admin", "project_manager", "engineer", "supervisor", "qa_engineer", "storekeeper", "subcontractor", "accountant", "procurement_officer", "sales_manager", "viewer"],
    navConfig: {
      sections: {
        overview: "Executive",
        preExecution: "Pre-Construction",
        execution: "Site Operations",
        field: "Field Logs & Quality",
        commercial: "Commercial & Supply",
        collab: "Drawings & Comms",
        enterprise: "Enterprise & Admin",
      },
    },
    starterTaskTemplates: [
      {
        name: "Standard Turnkey Civil Sequence",
        category: "Civil & Structural",
        items: [
          { title: "Site Barricading & Soil Leveling", stage: "site_prep", estimatedHours: 24 },
          { title: "Excavation, PCC & Footing Reinforcement", stage: "foundation", estimatedHours: 72 },
          { title: "Plinth Beam & Slab Pouring", stage: "structure", estimatedHours: 96 },
          { title: "AAC Block Masonry & Internal Plaster", stage: "finishes", estimatedHours: 120 },
          { title: "MEP Rough-In & Handover Snag Clearance", stage: "handover", estimatedHours: 48 },
        ],
      },
    ],
  },
  {
    domainKey: "interiors",
    aliases: ["residential_interiors"],
    label: "Luxury & Residential Interiors",
    description: "Turnkey interior fit-outs, false ceilings, bespoke finishes, lighting, and client material approvals.",
    defaultModules: [...STANDARD_TURNKEY_MODULES],
    terminology: {
      siteLabel: "Site / Space",
      projectLabel: "Fit-Out Project",
      boqLabel: "BOQ / Specification",
      defectLabel: "Finishing Snag",
      dprLabel: "Daily Fit-Out Log",
      workforceLabel: "Artisans & Crew",
      workshopLabel: "Joinery Workshop",
      clientPortalLabel: "Design Sign-Off Portal",
      materialLabel: "Finishes & Materials",
    },
    presets: {
      machinery: ["Laser Level", "Miter Saw", "Airless Paint Sprayer", "Marble Polishing Machine", "Scissor Lift", "Edge Banding Tool", "Core Cutting Drill"],
      delays: ["No Delays • Normal Progress", "Client Finish Approval Awaited", "Custom Veneer / Stone Delivery Pending", "GFC Drawing Revision Awaited", "Building Management Work Permit Delay", "Artisan / Crew Availability"],
      trades: ["POP / Gypsum", "Carpenter", "Polisher", "Painter", "Electrical", "Glass & Metal", "Helper"],
      activities: ["Gypsum Ceiling Grid", "Modular Paneling", "Veneer & Laminate", "Italian Marble Laying", "PU Polish Coat", "Lighting Fixation"],
    },
    defaultRoles: ["admin", "project_manager", "engineer", "supervisor", "qa_engineer", "storekeeper", "subcontractor", "accountant", "procurement_officer", "sales_manager", "viewer"],
    navConfig: {
      sections: {
        overview: "Studio Control",
        preExecution: "Client Brief & Design",
        execution: "Fit-Out Execution",
        field: "Site Logs & Snags",
        commercial: "Procurement & Finishes",
        collab: "Moodboards & Docs",
        enterprise: "Enterprise & Admin",
      },
      itemLabels: {
        leads: "Client Briefs & Leads",
        projects: "Fit-Out Projects",
        dpr: "Daily Fit-Out Logs",
        quality: "Finishing QC & Snags",
        procurement: "Finishes & Material Orders",
      },
    },
    starterTaskTemplates: [
      {
        name: "Turnkey Interior Fit-Out Sequence",
        category: "Interior Fit-Out",
        items: [
          { title: "Laser Measurement & Demolition / Civil Prep", stage: "site_prep", estimatedHours: 16 },
          { title: "Electrical Conduiting & Plumbing First-Fix", stage: "mep_first_fix", estimatedHours: 40 },
          { title: "Gypsum False Ceiling & Cove Framing", stage: "ceiling", estimatedHours: 48 },
          { title: "Custom Joinery, Veneer & Wardrobe Install", stage: "joinery", estimatedHours: 80 },
          { title: "PU Polish, Lighting Trim & Client Handover", stage: "handover", estimatedHours: 32 },
        ],
      },
    ],
  },
  {
    domainKey: "furniture",
    aliases: ["modular_furniture"],
    label: "Modular Furniture Fitout & Installation",
    description: "Kitchens, wardrobes, office workstations, hardware procurement, and precision site installation.",
    defaultModules: [
      "leads", "projects", "tasks", "approvals", "dpr", "quality", "workforce",
      "workshop_production", "finance", "procurement", "communications", "meetings", "documents", "audit", "erp",
    ],
    terminology: {
      siteLabel: "Installation Site",
      projectLabel: "Fitout Order",
      boqLabel: "Cut-List / BOM",
      defectLabel: "Alignment Defect",
      dprLabel: "Daily Install Log",
      workforceLabel: "Installers & Technicians",
      workshopLabel: "Fabrication Bay",
      clientPortalLabel: "Client Handover Portal",
      materialLabel: "Boards & Hardware",
    },
    presets: {
      machinery: ["Track Saw", "Edge Bander", "Multi-Boring Jig", "Laser Level", "Vacuum Lifter", "Hinge Press"],
      delays: ["No Delays • On Schedule", "Hardware / Hinges Backorder", "Site Readiness Hold", "Cut-List Client Sign-Off Pending", "Transport / Dispatch Hold"],
      trades: ["Modular Installer", "Cabinet Maker", "Hardware Fitter", "Quartz / Countertop Fitter", "QC Technician", "Helper"],
      activities: ["Laser Site Validation", "Carcass Leveling", "Shutter & Hinge Alignment", "Soft-Close Channel Tuning", "Countertop Silicone Sealing", "Cleanroom Handover"],
    },
    defaultRoles: ["admin", "project_manager", "engineer", "supervisor", "qa_engineer", "storekeeper", "accountant", "procurement_officer", "sales_manager", "viewer"],
    navConfig: {
      sections: {
        overview: "Operations Hub",
        preExecution: "Custom Inquiries",
        execution: "Installations & Tasks",
        field: "Install Logs & QC",
        commercial: "Hardware & Billing",
        collab: "Cut-Lists & Drawings",
        enterprise: "Enterprise & Admin",
      },
      itemLabels: {
        leads: "Client Orders & Leads",
        projects: "Installation Jobs",
        dpr: "Daily Install Logs",
        procurement: "Boards & Hardware",
      },
    },
    starterTaskTemplates: [
      {
        name: "Modular Kitchen & Wardrobe Installation",
        category: "Modular Furniture",
        items: [
          { title: "Site Measurement & Wall Plumb Check", stage: "survey", estimatedHours: 8 },
          { title: "Carcass & Tall Unit Leveling", stage: "assembly", estimatedHours: 16 },
          { title: "Shutter, Drawer & Blum/Hettich Hardware Fitment", stage: "hardware", estimatedHours: 16 },
          { title: "Final QC & Client Sign-Off", stage: "handover", estimatedHours: 6 },
        ],
      },
    ],
  },
  {
    domainKey: "furniture_manufacturing",
    label: "Furniture Manufacturing & Factory ERP",
    description: "End-to-end factory production orders, raw board/hardware BOM, CNC nesting, edge-banding, QC, and dispatch.",
    defaultModules: [
      "leads", "projects", "tasks", "approvals", "dpr", "quality", "workforce", "equipment",
      "finance", "procurement", "workshop_production", "communications", "meetings", "documents", "branches", "audit", "erp",
    ],
    terminology: {
      siteLabel: "Factory Floor / Site",
      projectLabel: "Production Batch",
      boqLabel: "Bill of Materials (BOM)",
      defectLabel: "QC Rework",
      dprLabel: "Shift Production Log",
      workforceLabel: "Shopfloor Operators",
      workshopLabel: "Workshop Production",
      clientPortalLabel: "Dealer / Client Portal",
      materialLabel: "Raw Boards & Hardware",
    },
    presets: {
      machinery: ["CNC Nesting Router", "Beam Panel Saw", "Thru-Feed Edge Bander", "Multi-Boring Press", "PU Spray Booth", "Hot / Cold Veneer Press", "Sanding Line"],
      delays: ["No Delays • Line Running", "Laminate / Veneer Lot Pending", "CNC Tooling Calibration", "Spray Booth Curing Hold", "Packing & Crate Dispatch Hold"],
      trades: ["CNC Operator", "Panel Saw Operator", "Edge Bander", "Cabinet Maker", "Spray Finisher", "Upholsterer", "QC Inspector"],
      activities: ["Board Nesting & Cutting", "Edge Banding", "Multi-Boring & Doweling", "Trial Carcass Assembly", "Sanding & PU Coat", "Flat-Pack Crating & Dispatch"],
    },
    defaultRoles: ["admin", "project_manager", "engineer", "supervisor", "qa_engineer", "storekeeper", "accountant", "procurement_officer", "sales_manager", "viewer"],
    navConfig: {
      sections: {
        overview: "Factory Overview",
        preExecution: "Custom Orders & Quotes",
        execution: "Workshop & Batches",
        field: "Shopfloor Logs & QC",
        commercial: "Raw Stock & Finance",
        collab: "CAD Cut-Lists & Docs",
        enterprise: "Plant & Governance",
      },
      itemLabels: {
        projects: "Production Batches",
        workshop_production: "Workshop Floor Queue",
        dpr: "Shift Production Logs",
        procurement: "Raw Stock & Hardware",
        equipment: "CNC & Plant Machines",
      },
    },
    starterTaskTemplates: [
      {
        name: "Factory Batch Fabrication Pipeline",
        category: "Factory Manufacturing",
        items: [
          { title: "CAD Cut-List & Nesting Sheet Release", stage: "engineering", estimatedHours: 8 },
          { title: "Panel Cutting & Edge Banding", stage: "fabrication", estimatedHours: 24 },
          { title: "Multi-Boring, Mock Assembly & Finishing", stage: "finishing", estimatedHours: 32 },
          { title: "Dimensional QC, Barcoding & Dispatch", stage: "dispatch", estimatedHours: 12 },
        ],
      },
    ],
  },
  {
    domainKey: "mep",
    aliases: ["mep_contracting"],
    label: "MEP & HVAC Contracting",
    description: "Electrical HT/LT panels, HVAC chillers & ducting, plumbing, fire-fighting, and testing & commissioning.",
    defaultModules: [...STANDARD_TURNKEY_MODULES],
    terminology: {
      siteLabel: "Plant / Site",
      projectLabel: "MEP Package",
      boqLabel: "Schedule of Quantities",
      defectLabel: "Commissioning Issue",
      dprLabel: "Daily Installation Log",
      workforceLabel: "Technicians & Fitters",
      workshopLabel: "Duct Fabrication Shop",
      clientPortalLabel: "Client Sign-Off Portal",
      materialLabel: "Pipes, Cables & Equipment",
    },
    presets: {
      machinery: ["Megger & Earth Tester", "Vacuum Pump & Manifold", "Hydrostatic Test Pump", "Threading Machine", "Pipe Welding Rig", "Boom Lift"],
      delays: ["No Delays • Normal Progress", "Civil Front Clearance Pending", "OEM Panel / Chiller Delivery Hold", "Shutdown / LOTO Permit Pending", "Consultants Witness Testing Awaited"],
      trades: ["HVAC Fitter", "Electrical Technician", "Welder", "Plumber", "BMS Controls", "Helper"],
      activities: ["Duct Fabrication & Hanging", "Cable Tray Routing", "Chilled Water Piping", "Pressure Hold Test", "Panel Termination", "TAB Commissioning"],
    },
    defaultRoles: ["admin", "project_manager", "engineer", "supervisor", "qa_engineer", "storekeeper", "subcontractor", "accountant", "procurement_officer", "sales_manager", "viewer"],
    navConfig: {
      sections: {
        overview: "Engineering Command",
        preExecution: "Tenders & Estimation",
        execution: "MEP Packages",
        field: "T&C Logs & Safety",
        commercial: "Supply & Subcontracts",
        collab: "Shop Drawings & RFIs",
        enterprise: "Enterprise & Admin",
      },
    },
    starterTaskTemplates: [
      {
        name: "MEP Package Execution & Commissioning",
        category: "MEP & HVAC",
        items: [
          { title: "Shop Drawing Coordination & Builder's Work Openings", stage: "engineering", estimatedHours: 24 },
          { title: "First-Fix Cable Trays, Conduits & Risers", stage: "first_fix", estimatedHours: 64 },
          { title: "Chiller, AHU & Panel Erection", stage: "equipment", estimatedHours: 48 },
          { title: "Hydrostatic / Megger Testing & TAB Commissioning", stage: "commissioning", estimatedHours: 32 },
        ],
      },
    ],
  },
  {
    domainKey: "pmc_engineering",
    aliases: [],
    label: "PMC & Engineering Consultancy",
    description: "Owner's representative PMC, GFC drawing reviews, contractor billing certification, RFIs, and QA audits.",
    defaultModules: [
      "leads", "projects", "tasks", "approvals", "dpr", "quality", "finance",
      "communications", "meetings", "documents", "audit", "erp",
    ],
    terminology: {
      siteLabel: "Supervised Site",
      projectLabel: "PMC Mandate",
      boqLabel: "Cost Plan / Estimate",
      defectLabel: "Inspection Observation",
      dprLabel: "Site Inspection Report",
      workforceLabel: "Consultants & Resident Engineers",
      workshopLabel: "Design Review",
      clientPortalLabel: "Owner Executive Portal",
      materialLabel: "Approved Samples",
    },
    presets: {
      machinery: ["Laser Distance Meter", "3D Site Scanner", "Thermal Moisture Camera", "Concrete Rebound Hammer", "CAD Review Station"],
      delays: ["No Delays • On Schedule", "Contractor Mobilization Lag", "Statutory Clearance Pending", "GFC Structural Revision Pending", "Owner Sample Approval Awaited"],
      trades: ["Resident Engineer", "QA/QC Auditor", "QS / Billing Engineer", "Safety Officer", "MEP Coordinator", "Planner"],
      activities: ["GFC Drawing Peer Review", "Rebar & Pour Sign-off", "Contractor RA Bill Audit", "Monthly Progress Audit", "Owner Steering Review", "Final Handover Certification"],
    },
    defaultRoles: ["admin", "project_manager", "engineer", "qa_engineer", "accountant", "sales_manager", "viewer"],
    navConfig: {
      sections: {
        overview: "PMC Executive",
        preExecution: "Mandates & Proposals",
        execution: "Monitored Projects",
        field: "Inspections & Audits",
        commercial: "Bill Certification",
        collab: "GFC Drawings & MOM",
        enterprise: "Governance",
      },
      itemLabels: {
        leads: "Client Mandates",
        projects: "Supervised Sites",
        dpr: "Site Inspection Reports",
        quality: "QA Audits & NCRs",
      },
    },
    starterTaskTemplates: [
      {
        name: "PMC Governance & Supervision Checklist",
        category: "PMC Consultancy",
        items: [
          { title: "Baseline Schedule & Contractor Mobilization Audit", stage: "mobilization", estimatedHours: 16 },
          { title: "Weekly Structural & MEP Witness Inspections", stage: "supervision", estimatedHours: 40 },
          { title: "Contractor RA Bill Measurement Certification", stage: "certification", estimatedHours: 16 },
          { title: "Pre-Handover Snag Walk & Closeout Dossier", stage: "closeout", estimatedHours: 24 },
        ],
      },
    ],
  },
  {
    domainKey: "renewable_epc",
    label: "Solar & Renewable EPC",
    description: "Rooftop & utility-scale solar PV, inverter/BESS integration, grid net-metering, and plant commissioning.",
    defaultModules: [...STANDARD_TURNKEY_MODULES],
    terminology: {
      siteLabel: "Plant / Array Site",
      projectLabel: "EPC Plant",
      boqLabel: "Plant BOM",
      defectLabel: "String / Inverter Fault",
      dprLabel: "Daily Erection Report",
      workforceLabel: "Solar Technicians",
      workshopLabel: "Pre-Assembly Bay",
      clientPortalLabel: "Offtaker / Client Portal",
      materialLabel: "Modules, Inverters & MMS",
    },
    presets: {
      machinery: ["Torque Wrench Set", "IV Curve Tracer", "Thermal IR Camera", "MC4 Crimping Rig", "Megger Insulation Tester", "Boom Crane"],
      delays: ["No Delays • On Schedule", "PV Module Container Clearance Hold", "DISCOM / Grid Shutdown Pending", "Roof Waterproofing Readiness Hold", "High Wind / Lightning Hold"],
      trades: ["MMS Structure Fitter", "Module Mounter", "DC String Electrician", "AC / HT Technician", "SCADA Engineer", "Safety Steward"],
      activities: ["MMS Anchor & Mounting", "PV Module Clamping", "DC Combiner & String Cabling", "Inverter & Transformer Erection", "Earthing & LA Pit Testing", "DISCOM Synchronization"],
    },
    defaultRoles: ["admin", "project_manager", "engineer", "supervisor", "qa_engineer", "storekeeper", "subcontractor", "accountant", "procurement_officer", "sales_manager", "viewer"],
    navConfig: {
      sections: {
        overview: "Plant Portfolio",
        preExecution: "Feasibility & Bids",
        execution: "EPC Plants",
        field: "Erection & Safety Logs",
        commercial: "BOM Supply & Billing",
        collab: "SLD Drawings & Docs",
        enterprise: "Enterprise & Admin",
      },
    },
    starterTaskTemplates: [
      {
        name: "Solar PV EPC Commissioning Flow",
        category: "Solar EPC",
        items: [
          { title: "Shadow Analysis, Pull-Out Test & Layout Marking", stage: "engineering", estimatedHours: 16 },
          { title: "MMS Erection & PV Module Mounting", stage: "mechanical", estimatedHours: 48 },
          { title: "DC/AC Cabling, Inverter & Earthing Pit Setup", stage: "electrical", estimatedHours: 40 },
          { title: "CEIG Inspection & Grid Synchronization", stage: "commissioning", estimatedHours: 16 },
        ],
      },
    ],
  },
  {
    domainKey: "retail_fixtures",
    label: "Commercial Fit-Outs & Retail Fixtures",
    description: "Fast-track mall stores, bank branches, QSR rollouts, display fixtures, and overnight installation sprints.",
    defaultModules: [...STANDARD_TURNKEY_MODULES],
    terminology: {
      siteLabel: "Store / Branch",
      projectLabel: "Store Rollout",
      boqLabel: "Rollout BOQ",
      defectLabel: "Merchandising Snag",
      dprLabel: "Night Shift Progress",
      workforceLabel: "Rollout Crew",
      workshopLabel: "Fixture Fabrication",
      clientPortalLabel: "Brand Rollout Portal",
      materialLabel: "Fixtures & Signage",
    },
    presets: {
      machinery: ["Laser Level", "Cordless Impact Kit", "Aluminum Profile Saw", "Glass Suction Lifter", "Scissor Lift"],
      delays: ["No Delays • On Track", "Mall Landlord NOC / Work Permit Hold", "Brand Graphic Print Revision", "Fixture Crate Transit Delay", "HVAC / Sprinkler NOC Pending"],
      trades: ["Fixture Installer", "Signage Technician", "Vinyl / Graphic Applicator", "Electrician", "Glazier", "Painter"],
      activities: ["Mall Hoarding Setup", "Wall Cladding & Gondola Install", "POS Counter & Cash Wrap", "Track & Accent Lighting", "LED Signage & Brand Graphics", "Brand Audit Handover"],
    },
    defaultRoles: ["admin", "project_manager", "engineer", "supervisor", "qa_engineer", "storekeeper", "subcontractor", "accountant", "procurement_officer", "sales_manager", "viewer"],
    navConfig: {
      sections: {
        overview: "Rollout Dashboard",
        preExecution: "Store Surveys",
        execution: "Store Rollouts",
        field: "Shift Logs & Audits",
        commercial: "Fixtures & Invoicing",
        collab: "Brand Specs & Docs",
        enterprise: "Hubs & Governance",
      },
    },
    starterTaskTemplates: [
      {
        name: "30-Day Retail Store Fast-Track Rollout",
        category: "Retail Rollout",
        items: [
          { title: "Mall Hoarding, NOC & Laser Survey", stage: "mobilization", estimatedHours: 12 },
          { title: "Flooring, Ceiling & Electrical Rough-In", stage: "shell", estimatedHours: 60 },
          { title: "Display Fixture, POS Counter & Signage Install", stage: "fixtures", estimatedHours: 48 },
          { title: "Visual Merchandising QC & Launch Handover", stage: "launch", estimatedHours: 16 },
        ],
      },
    ],
  },
  {
    domainKey: "architecture",
    aliases: ["architectural_studio", "design_studio"],
    label: "Architecture & Urban Design Studio",
    description: "Architectural studios covering concept design, schematic approvals, GFC packages, BIM coordination, and periodic site supervision.",
    defaultModules: [
      "leads", "projects", "tasks", "approvals", "dpr", "quality", "finance",
      "communications", "meetings", "documents", "audit", "erp",
    ],
    terminology: {
      siteLabel: "Studio / Site",
      projectLabel: "Design Commission",
      boqLabel: "Fee & Deliverable Schedule",
      defectLabel: "RFI / Design Observation",
      dprLabel: "Site Visit & Studio Log",
      workforceLabel: "Architects & BIM Team",
      workshopLabel: "Model & Material Lab",
      clientPortalLabel: "Client Design Portal",
      materialLabel: "Sample Swatches & Specs",
    },
    presets: {
      machinery: ["3D Laser Scanner", "Large-Format Plotter", "VR Walkthrough Rig", "Lux / Acoustics Meter", "BIM Workstation"],
      delays: ["No Delays • On Studio Schedule", "Client Concept Sign-Off Pending", "Statutory / Municipal Approval Hold", "Structural / MEP Consultant Input Awaited", "GFC Package Revision Requested"],
      trades: ["Principal Architect", "Project Architect", "BIM / Revit Lead", "Interior Architect", "Site Observation Architect", "Visualizer"],
      activities: ["Concept Massing & Moodboard", "Schematic Area Programming", "Statutory Submission Set", "BIM Clash Resolution", "GFC Tender Package Issue", "Periodic Site Art Direction"],
    },
    defaultRoles: ["admin", "project_manager", "engineer", "qa_engineer", "accountant", "sales_manager", "viewer"],
    navConfig: {
      sections: {
        overview: "Studio Command",
        preExecution: "Commissions & Briefs",
        execution: "Design Studios",
        field: "Site Visits & RFIs",
        commercial: "Stage Fee Billing",
        collab: "GFC Drawings & MOM",
        enterprise: "Studio Governance",
      },
      itemLabels: {
        leads: "Design Inquiries",
        projects: "Design Commissions",
        tasks: "Deliverables & GFC",
        dpr: "Site Observation Logs",
        quality: "Design QA & RFIs",
      },
    },
    starterTaskTemplates: [
      {
        name: "RIBA / COA Architectural Stage Delivery",
        category: "Architecture",
        items: [
          { title: "Site Survey, Brief & Concept Design Presentation", stage: "concept", estimatedHours: 40 },
          { title: "Schematic Design & Statutory Approval Drawings", stage: "schematic", estimatedHours: 56 },
          { title: "Detailed Design, BIM Coordination & Tender Specs", stage: "detailed", estimatedHours: 80 },
          { title: "Good-for-Construction (GFC) Issue & Periodic Site Visits", stage: "gfc", estimatedHours: 48 },
        ],
      },
    ],
  },
  {
    domainKey: "infrastructure",
    aliases: ["civil_infra", "highways", "bridges"],
    label: "Civil Infrastructure & Highway EPC",
    description: "Roads, bridges, water pipelines, earthworks, batching plant supply, chainage progress, and IPC billing.",
    defaultModules: [...STANDARD_TURNKEY_MODULES],
    terminology: {
      siteLabel: "Chainage / Stretch",
      projectLabel: "Infra Package",
      boqLabel: "Contract BOQ / SOR",
      defectLabel: "NCR / Mix Deviation",
      dprLabel: "Daily Chainage Log",
      workforceLabel: "Crews & Operators",
      workshopLabel: "Batching & Crusher Yard",
      clientPortalLabel: "Authority / IE Portal",
      materialLabel: "Aggregates, Bitumen & Steel",
    },
    presets: {
      machinery: ["Batching Plant", "Asphalt Paver", "Motor Grader", "Vibratory Roller", "Excavator 20T", "Transit Mixer", "Tipper Truck"],
      delays: ["No Delays • On Chainage Target", "Right-of-Way (ROW) / Utility Shifting Hold", "Monsoon / Rain Stoppage", "Borrow Pit / Aggregate Royalty Delay", "IE Lab Test Clearance Awaited"],
      trades: ["Highway Engineer", "Survey Crew", "Equipment Operator", "Bridge / Culvert Mason", "QC Lab Technician", "Safety Marshal"],
      activities: ["Clearing & Grubbing", "Embankment & GSB Compaction", "WMM Laying & Rolling", "DBM / BC Bituminous Paving", "Box Culvert / Pier Concreting", "Road Markings & Crash Barriers"],
    },
    defaultRoles: ["admin", "project_manager", "engineer", "supervisor", "qa_engineer", "storekeeper", "subcontractor", "accountant", "procurement_officer", "sales_manager", "viewer"],
    navConfig: {
      sections: {
        overview: "Command",
        preExecution: "Tenders & Bids",
        execution: "Infra Packages",
        field: "Chainage DPR & Lab QC",
        commercial: "SOR Billing & Plant",
        collab: "Alignment Plans & MOM",
        enterprise: "Enterprise & Admin",
      },
      itemLabels: {
        leads: "Authority Tenders",
        projects: "Infra Packages",
        dpr: "Daily Chainage Logs",
        quality: "Lab QC & NCRs",
      },
    },
    starterTaskTemplates: [
      {
        name: "Highway & Culvert Package Sequence",
        category: "Infrastructure",
        items: [
          { title: "ROW Handover, Topographic Survey & Utility Shifting", stage: "mobilization", estimatedHours: 48 },
          { title: "Subgrade Preparation, GSB & WMM Compaction", stage: "earthworks", estimatedHours: 120 },
          { title: "CD Structures, Culverts & Drain Works", stage: "structures", estimatedHours: 96 },
          { title: "Bituminous Surfacing, Signage & IE Provisional Cert", stage: "handover", estimatedHours: 64 },
        ],
      },
    ],
  },
  {
    domainKey: "software_it",
    aliases: ["it_services", "software", "saas_delivery"],
    label: "Software & IT Turnkey Delivery",
    description: "Custom software, enterprise ERP/cloud rollouts, sprints, release QA, infrastructure provisioning, and milestone billing.",
    defaultModules: [
      "leads", "projects", "tasks", "approvals", "dpr", "quality", "workforce",
      "finance", "procurement", "communications", "meetings", "documents", "branches", "audit", "erp",
    ],
    terminology: {
      siteLabel: "Environment / Squad",
      projectLabel: "Delivery Engagement",
      boqLabel: "Effort & Cloud Estimate",
      defectLabel: "QA Bug / Defect",
      dprLabel: "Daily Standup / Release Log",
      workforceLabel: "Engineers & Squads",
      workshopLabel: "Build & CI Pipeline",
      clientPortalLabel: "Client UAT Portal",
      materialLabel: "Licenses, Cloud & Hardware",
    },
    presets: {
      machinery: ["CI/CD Build Runner", "Kubernetes Cluster", "Load Test Harness", "Security Scanner", "Staging Sandbox"],
      delays: ["No Blockers • Sprint On Track", "Third-Party API Credentials Awaited", "Client UAT Sign-Off Pending", "Environment Provisioning Hold", "Scope Change Review Required"],
      trades: ["Tech Lead", "Full-Stack Developer", "QA Automation", "DevOps Engineer", "UI/UX Designer", "Scrum Master"],
      activities: ["Architecture & API Contract", "Backend & DB Sprint Build", "Frontend Integration", "Automated Regression & UAT", "Security & Performance Audit", "Production Cutover"],
    },
    defaultRoles: ["admin", "project_manager", "engineer", "qa_engineer", "accountant", "procurement_officer", "sales_manager", "viewer"],
    navConfig: {
      sections: {
        overview: "Delivery Hub",
        preExecution: "RFPs & Discovery",
        execution: "Engagements & Sprints",
        field: "Standups & QA",
        commercial: "Licenses & Milestones",
        collab: "Specs & Release Notes",
        enterprise: "Platform Governance",
      },
      itemLabels: {
        leads: "RFPs & Discovery",
        projects: "Delivery Engagements",
        tasks: "Sprints & Backlog",
        dpr: "Daily Delivery Logs",
        quality: "QA Bugs & Sign-Off",
      },
    },
    starterTaskTemplates: [
      {
        name: "Agile Turnkey Software Release",
        category: "Software & IT",
        items: [
          { title: "Discovery Workshop, SRS & System Architecture", stage: "discovery", estimatedHours: 32 },
          { title: "Core API, Database Schema & Auth Implementation", stage: "build", estimatedHours: 80 },
          { title: "UI Modules, Integration & Automated QA Suite", stage: "qa", estimatedHours: 64 },
          { title: "Client UAT Sign-Off, Cutover & Hypercare Handover", stage: "release", estimatedHours: 24 },
        ],
      },
    ],
  },
];

// Keep backward-compatible lookup across canonical and alias domain keys
export const DOMAIN_KEY_ALIASES: Record<string, string> = {};
for (const dom of DEFAULT_DOMAIN_DEFINITIONS) {
  DOMAIN_KEY_ALIASES[dom.domainKey] = dom.domainKey;
  for (const a of dom.aliases || []) {
    DOMAIN_KEY_ALIASES[a] = dom.domainKey;
  }
}

export function resolveCanonicalDomainKey(rawKey: string | null | undefined): string {
  const k = String(rawKey || "construction").trim().toLowerCase();
  return DOMAIN_KEY_ALIASES[k] || k || "construction";
}

export function getDomainDefinitionFallback(rawKey: string | null | undefined): DomainDefinition {
  const canonical = resolveCanonicalDomainKey(rawKey);
  return (
    DEFAULT_DOMAIN_DEFINITIONS.find((d) => d.domainKey === canonical) ||
    DEFAULT_DOMAIN_DEFINITIONS[0]!
  );
}

export const LEGACY_TO_GRANULAR_PERMISSIONS: Record<string, string[]> = {
  "all": ["all"],
  "read:all": ["read:all"],
  "projects:write": ["projects:view", "projects:manage"],
  "tasks:write": ["tasks:manage"],
  "approvals:write": ["procurement:approve_mr", "finance:ar_manage", "finance:ap_manage"],
  "dpr:approve": ["dpr:create", "projects:view"],
  "finance:read": ["finance:ar_view", "finance:ap_view"],
  "finance:write": ["finance:ar_view", "finance:ar_manage", "finance:ap_view", "finance:ap_manage", "finance:petty_cash", "finance:instruments"],
  "billing:write": ["finance:ar_view", "finance:ar_manage"],
  "invoices:write": ["finance:ar_manage", "finance:ap_manage"],
  "expenses:approve": ["finance:petty_cash", "finance:ap_manage"],
  "dpr:write": ["projects:view", "tasks:manage", "dpr:create"],
  "punch:write": ["field:snags"],
  "drawings:read": ["drawings:manage", "projects:view"],
  "drawings:write": ["drawings:manage", "projects:view"],
  "attendance:write": ["field:muster"],
  "materials:read": ["stock:view"],
  "materials:request": ["procurement:requests", "stock:view"],
  "materials:write": ["stock:view", "store:grn", "store:issue"],
  "gang:write": ["projects:view", "tasks:manage", "field:muster"],
  "inventory:write": ["projects:view", "stock:view", "store:grn", "store:issue"],
  "grn:write": ["store:grn", "procurement:po"],
  "transfer:write": ["stock:transfer"],
  "subcontractor:write": ["projects:view", "tasks:manage", "subcontractor:claims"],
  "claims:write": ["subcontractor:claims"],
  "procurement:write": ["projects:view", "procurement:requests", "procurement:approve_mr", "procurement:rfq_quotes", "procurement:po", "stock:view"],
  "rfq:write": ["procurement:rfq_quotes"],
  "po:write": ["procurement:po"],
  "vendors:write": ["procurement:rfq_quotes"],
  "leads:write": ["leads:view", "leads:create", "leads:edit", "projects:view"],
  "precon:write": ["leads:view", "leads:convert"],
  "boq:write": ["boq:manage"],
  "quality:write": ["projects:view", "tasks:manage", "field:snags", "dpr:create"],
  "ncr:write": ["field:snags"],
  "holdpoint:approve": ["tasks:manage"],
  "po:inspect": ["procurement:po"],
};

export function upgradeLegacyPermissions(perms: string[] | null | undefined): { upgraded: string[]; changed: boolean } {
  if (!Array.isArray(perms) || perms.length === 0) return { upgraded: [], changed: false };
  const result = new Set<string>();
  let hadLegacy = false;
  for (const token of perms) {
    if (LEGACY_TO_GRANULAR_PERMISSIONS[token] && token !== "all" && token !== "read:all") {
      hadLegacy = true;
      for (const mapped of LEGACY_TO_GRANULAR_PERMISSIONS[token]) {
        result.add(mapped);
      }
    } else {
      result.add(token);
    }
  }
  return { upgraded: Array.from(result), changed: hadLegacy };
}
