import { eq } from "drizzle-orm";
import { db, tenantsTable, taskTemplatesTable, taskTemplateItemsTable } from "@workspace/db";
import { insertReturning } from "./db-helpers";
import { resolveCanonicalDomainKey } from "./saas-domains";

export interface DomainTaskTemplateItemSpec {
  phase: string;
  title: string;
  priority: "low" | "medium" | "high";
  estimatedDays: number;
  description?: string;
}

export interface DomainTaskTemplateSpec {
  name: string;
  description: string;
  projectType: string;
  isDefault: boolean;
  items: DomainTaskTemplateItemSpec[];
}

export interface DomainCpmTaskSpec {
  wbsCode: string;
  name: string;
  trade: string;
  durationDays: number;
  startOffsetDays: number;
  progressPercent: string;
  predIndices: number[];
  isCritical: boolean;
  status: "completed" | "in_progress" | "not_started";
}

export interface DomainCpmTemplate {
  complianceBadge: string;
  trades: string[];
  tasks: DomainCpmTaskSpec[];
}

export interface DomainBimMetricDef {
  key: "metric1" | "metric2" | "metric3" | "metric4";
  label: string;
  unit: string;
  layerKey: "architectural" | "mepHvac" | "mepElectrical" | "fireProtection" | "furniture";
  color: "blue" | "amber" | "red" | "purple";
}

export interface DomainBimLayerDef {
  key: "architectural" | "mepHvac" | "mepElectrical" | "fireProtection" | "furniture";
  label: string;
}

export interface DomainBimZoneSpec {
  id: string;
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  areaSqft: number;
  finishSpec: string;
  telemetry: {
    metric1: number | string;
    metric2: number | string;
    metric3: number | string;
    metric4: number | string;
  };
  /** Backward-compatible numeric structure consumed by legacy/field callers */
  mep: {
    hvacTr: number;
    lightsCount: number;
    sprinklersCount: number;
    smokeDetectors: number;
  };
  progressThresholdVerified: number;
  progressThresholdInProgress: number;
}

export interface DomainBimTemplate {
  modelTitle: string;
  badgeLabel: string;
  levelLabel: string;
  areaUnitLabel: string;
  metricDefinitions: [DomainBimMetricDef, DomainBimMetricDef, DomainBimMetricDef, DomainBimMetricDef];
  layers: [DomainBimLayerDef, DomainBimLayerDef, DomainBimLayerDef, DomainBimLayerDef, DomainBimLayerDef];
  zones: DomainBimZoneSpec[];
}

export interface DomainBoqItemSpec {
  itemCode: string;
  trade: string;
  description: string;
  unit: string;
  /** Quantity per sqft/unit area multiplier or divisor logic */
  qtyFactor: number;
  minQty?: number;
  unitRate: number;
}

export interface DomainBoqTemplate {
  categoryLabel: string;
  defaultSpaceType: string;
  defaultPromptPrefix: string;
  items: DomainBoqItemSpec[];
}

export interface DomainItpTemplateSpec {
  trade: string;
  title: string;
  stage: "execution" | "qc" | "handover";
  isHoldPoint: boolean;
  checkItems: Array<{ item: string; pass: boolean }>;
}

export interface DomainFieldOpsConfig {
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

export interface DomainMasterBlueprint {
  domainKey: string;
  projectTypes: string[];
  phases: string[];
  taskTemplates: DomainTaskTemplateSpec[];
  cpmSchedule: DomainCpmTemplate;
  bimSpace: DomainBimTemplate;
  boqTakeoff: DomainBoqTemplate;
  itpTemplates: DomainItpTemplateSpec[];
  fieldOps: DomainFieldOpsConfig;
  riskFocus: {
    primaryTradeRisk: string;
    complianceRisk: string;
    procurementRisk: string;
  };
}

export const DOMAIN_MASTER_DATA: Record<string, DomainMasterBlueprint> = {
  // ───────────────────────────────────────────────────────────────────────────
  // 1. CIVIL & TURNKEY CONSTRUCTION
  // ───────────────────────────────────────────────────────────────────────────
  construction: {
    domainKey: "construction",
    projectTypes: ["Residential", "Commercial", "Industrial", "Infrastructure", "Renovation", "Other"],
    phases: ["Initiation", "Design", "Procurement", "Civil Works", "MEP", "Finishing", "QC & Handover"],
    taskTemplates: [
      {
        name: "Residential / Villa Turnkey Construction",
        description: "Full structural & civil lifecycle for villas, residences, and mid-rise buildings.",
        projectType: "Residential",
        isDefault: true,
        items: [
          { phase: "Initiation", title: "Obtain building plan approval & soil geotech report", priority: "high", estimatedDays: 21 },
          { phase: "Initiation", title: "Site clearing, temporary power/water & barricading", priority: "high", estimatedDays: 5 },
          { phase: "Design", title: "Architectural & structural GFC drawings sign-off", priority: "high", estimatedDays: 14 },
          { phase: "Design", title: "MEP sleeve & shaft coordination drawings", priority: "medium", estimatedDays: 10 },
          { phase: "Procurement", title: "BOQ finalization & rate contract for steel/cement/RMC", priority: "high", estimatedDays: 7 },
          { phase: "Procurement", title: "Long-lead POs — lifts, uPVC windows & waterproofing", priority: "high", estimatedDays: 7 },
          { phase: "Civil Works", title: "Foundation excavation, PCC & isolated/raft footing concrete", priority: "high", estimatedDays: 18 },
          { phase: "Civil Works", title: "Plinth beam, backfilling & anti-termite treatment", priority: "high", estimatedDays: 10 },
          { phase: "Civil Works", title: "Superstructure columns, beams & slab concreting", priority: "high", estimatedDays: 45 },
          { phase: "Civil Works", title: "AAC block masonry, lintels & roof waterproofing", priority: "medium", estimatedDays: 21 },
          { phase: "MEP", title: "Concealed electrical conduits, DBs & plumbing rough-in", priority: "high", estimatedDays: 18 },
          { phase: "MEP", title: "HVAC refrigerant piping & fire suppression risers", priority: "medium", estimatedDays: 12 },
          { phase: "Finishing", title: "Internal/external plastering & putty primer base", priority: "medium", estimatedDays: 18 },
          { phase: "Finishing", title: "Vitrified/marble flooring, doors, glazing & paint coats", priority: "medium", estimatedDays: 21 },
          { phase: "QC & Handover", title: "Structural audit, hydrostatic ponding test & snag closure", priority: "high", estimatedDays: 10 },
          { phase: "QC & Handover", title: "Occupancy certificate & as-built handover dossier", priority: "high", estimatedDays: 7 },
        ],
      },
      {
        name: "Commercial Core & Shell + Fitout",
        description: "Multi-story commercial structural shell, facade glazing, and common-area MEP.",
        projectType: "Commercial",
        isDefault: false,
        items: [
          { phase: "Initiation", title: "Piling layout & statutory Fire/AERA NOC clearances", priority: "high", estimatedDays: 14 },
          { phase: "Design", title: "Post-tensioned slab & structural facade wind-load design", priority: "high", estimatedDays: 21 },
          { phase: "Procurement", title: "Tower crane mobilization, RMC batching & structural steel", priority: "high", estimatedDays: 14 },
          { phase: "Civil Works", title: "Retaining wall, basement raft & shear core lift shaft", priority: "high", estimatedDays: 35 },
          { phase: "Civil Works", title: "Typical floor slabs & peripheral curtain wall brackets", priority: "high", estimatedDays: 45 },
          { phase: "MEP", title: "Busduct rising mains, fire pump room & basement ventilation", priority: "high", estimatedDays: 24 },
          { phase: "Finishing", title: "Structural glazing curtain wall & lobby granite cladding", priority: "medium", estimatedDays: 21 },
          { phase: "QC & Handover", title: "Third-party ultrasonic concrete test & client handover", priority: "high", estimatedDays: 7 },
        ],
      },
    ],
    cpmSchedule: {
      complianceBadge: "IS 456 / CPWD & FIDIC Compliant",
      trades: ["Civil", "Formwork", "MEP", "HVAC", "Fire Fighting", "Finishing", "QC & Handover"],
      tasks: [
        { wbsCode: "1.1", name: "Site Clearing, Excavation & Centreline Marking", trade: "Civil", durationDays: 10, startOffsetDays: -32, progressPercent: "100.00", predIndices: [], isCritical: true, status: "completed" },
        { wbsCode: "1.2", name: "RCC Footings, Plinth Beam & Anti-Termite Base", trade: "Civil", durationDays: 14, startOffsetDays: -22, progressPercent: "100.00", predIndices: [0], isCritical: true, status: "completed" },
        { wbsCode: "1.3", name: "Superstructure Column, Slab Shuttering & Pouring", trade: "Formwork", durationDays: 18, startOffsetDays: -8, progressPercent: "65.00", predIndices: [1], isCritical: true, status: "in_progress" },
        { wbsCode: "2.1", name: "Concealed Electrical Conduits & Plumbing Shafts", trade: "MEP", durationDays: 12, startOffsetDays: -4, progressPercent: "40.00", predIndices: [1], isCritical: false, status: "in_progress" },
        { wbsCode: "2.2", name: "AAC Block Masonry & Roof Waterproofing Ponding", trade: "Civil", durationDays: 12, startOffsetDays: 10, progressPercent: "0.00", predIndices: [2], isCritical: true, status: "not_started" },
        { wbsCode: "3.1", name: "Fire Risers, Hydro-Testing & HVAC Duct Rough-in", trade: "Fire Fighting", durationDays: 10, startOffsetDays: 10, progressPercent: "0.00", predIndices: [2, 3], isCritical: false, status: "not_started" },
        { wbsCode: "3.2", name: "Internal Plaster, Flooring & Exterior Cladding", trade: "Finishing", durationDays: 14, startOffsetDays: 22, progressPercent: "0.00", predIndices: [4], isCritical: true, status: "not_started" },
        { wbsCode: "4.1", name: "Glazing, Painting & OC Snag Sign-Off", trade: "QC & Handover", durationDays: 9, startOffsetDays: 36, progressPercent: "0.00", predIndices: [5, 6], isCritical: true, status: "not_started" },
      ],
    },
    bimSpace: {
      modelTitle: "Structural & MEP Building Envelope — Typical Floor / Core",
      badgeLabel: "BIM Structural Twin",
      levelLabel: "Structural Grid & MEP Riser Coordination",
      areaUnitLabel: "sqft",
      metricDefinitions: [
        { key: "metric1", label: "Concrete Grade", unit: "Grade", layerKey: "architectural", color: "blue" },
        { key: "metric2", label: "Rebar Steel", unit: "MT", layerKey: "mepElectrical", color: "amber" },
        { key: "metric3", label: "Fire Hydrants", unit: "Points", layerKey: "fireProtection", color: "red" },
        { key: "metric4", label: "MEP Sleeves", unit: "Nos", layerKey: "mepHvac", color: "purple" },
      ],
      layers: [
        { key: "architectural", label: "RCC Structure & Masonry" },
        { key: "mepHvac", label: "HVAC & Shaft Risers" },
        { key: "mepElectrical", label: "Electrical Conduits" },
        { key: "fireProtection", label: "Fire Hydrants & Sprinklers" },
        { key: "furniture", label: "Waterproofing & Facade" },
      ],
      zones: [
        { id: "zone-1", name: "Shear Core & Lift Shaft Bank", type: "shear_core", x: 4, y: 8, width: 24, height: 28, areaSqft: 520, finishSpec: "M40 RCC Shear Wall, Fe550D Rebar, Fire-Rated Lift Lobby Doors", telemetry: { metric1: "M40", metric2: 18.5, metric3: 4, metric4: 12 }, mep: { hvacTr: 4, lightsCount: 18, sprinklersCount: 4, smokeDetectors: 12 }, progressThresholdVerified: 75, progressThresholdInProgress: 30 },
        { id: "zone-2", name: "North Structural Slab Grid (A1–D4)", type: "structural_bay", x: 32, y: 8, width: 64, height: 40, areaSqft: 3100, finishSpec: "200mm Post-Tensioned RCC Slab, AAC Block Infill, Exposed Conduit", telemetry: { metric1: "M30", metric2: 34.2, metric3: 10, metric4: 28 }, mep: { hvacTr: 30, lightsCount: 34, sprinklersCount: 10, smokeDetectors: 28 }, progressThresholdVerified: 70, progressThresholdInProgress: 35 },
        { id: "zone-3", name: "Main Wet Utility & Drainage Shaft", type: "wet_shaft", x: 4, y: 40, width: 24, height: 24, areaSqft: 380, finishSpec: "Crystalline Waterproofing, SWR Stack Sleeves, Access Catwalk", telemetry: { metric1: "M30", metric2: 4.8, metric3: 2, metric4: 18 }, mep: { hvacTr: 2, lightsCount: 5, sprinklersCount: 2, smokeDetectors: 18 }, progressThresholdVerified: 80, progressThresholdInProgress: 40 },
        { id: "zone-4", name: "Electrical & LV Rising Mains Shaft", type: "mep_riser", x: 4, y: 68, width: 24, height: 26, areaSqft: 320, finishSpec: "Fire-Seal Slab Cutouts, 1600A Aluminium Busduct Brackets", telemetry: { metric1: "M30", metric2: 3.6, metric3: 3, metric4: 24 }, mep: { hvacTr: 2, lightsCount: 4, sprinklersCount: 3, smokeDetectors: 24 }, progressThresholdVerified: 75, progressThresholdInProgress: 45 },
        { id: "zone-5", name: "South Structural Slab Grid (E1–H4)", type: "structural_bay", x: 32, y: 52, width: 42, height: 42, areaSqft: 2400, finishSpec: "200mm Two-Way Slab, Cement Screed Finish, Perimeter Tie-Beams", telemetry: { metric1: "M30", metric2: 26.4, metric3: 8, metric4: 20 }, mep: { hvacTr: 24, lightsCount: 26, sprinklersCount: 8, smokeDetectors: 20 }, progressThresholdVerified: 65, progressThresholdInProgress: 25 },
        { id: "zone-6", name: "Perimeter Cantilever & Curtain Wall Edge", type: "facade_edge", x: 78, y: 52, width: 18, height: 42, areaSqft: 860, finishSpec: "Embedded Facade Anchor Channels, Bituminous Coping, Drip Mould", telemetry: { metric1: "M35", metric2: 9.2, metric3: 2, metric4: 8 }, mep: { hvacTr: 8, lightsCount: 9, sprinklersCount: 2, smokeDetectors: 8 }, progressThresholdVerified: 85, progressThresholdInProgress: 50 },
      ],
    },
    boqTakeoff: {
      categoryLabel: "Structural & Civil Turnkey Takeoff",
      defaultSpaceType: "residential_structural_rcc",
      defaultPromptPrefix: "RCC Frame, Masonry, Waterproofing & MEP Civil Takeoff",
      items: [
        { itemCode: "CIV-RMC-01", trade: "Concrete & Substructure", description: "Ready-Mix Concrete M25/M30 pumped including vibrator compaction and curing", unit: "cum", qtyFactor: 0.042, minQty: 25, unitRate: 6400 },
        { itemCode: "CIV-STL-01", trade: "Reinforcement Steel", description: "Fe500D TMT Reinforcement bars cut, bent, and tied with cover blocks", unit: "kg", qtyFactor: 4.8, minQty: 1500, unitRate: 78 },
        { itemCode: "CIV-MAS-01", trade: "Masonry & Plaster", description: "200mm AAC Blockwork in polymer-modified mortar + 15mm internal/external plaster", unit: "sqft", qtyFactor: 1.85, unitRate: 165 },
        { itemCode: "CIV-WP-01", trade: "Waterproofing", description: "2-coat elastomeric polymer cementitious waterproofing for sunken slabs & terrace", unit: "sqft", qtyFactor: 0.45, unitRate: 110 },
        { itemCode: "MEP-RGH-01", trade: "Electrical & Plumbing Rough-In", description: "PVC heavy-gauge conduits, CPVC/SWR stack piping & earthing pit provisions", unit: "sqft", qtyFactor: 1.0, unitRate: 245 },
        { itemCode: "FIN-FLR-01", trade: "Flooring & Paint", description: "Vitrified double-charge 800x800mm tiles + exterior weather-shield paint", unit: "sqft", qtyFactor: 1.05, unitRate: 225 },
      ],
    },
    itpTemplates: [
      { trade: "Civil", title: "Pre-Pour RCC & Formwork Inspection", stage: "execution", isHoldPoint: true, checkItems: [{ item: "Formwork alignment, plumb & props bracing verified", pass: false }, { item: "Rebar spacing, lap lengths & clear cover blocks verified", pass: false }, { item: "MEP conduits and slab sleeves cast-in checked", pass: false }, { item: "Debris & standing water removed prior to pour", pass: false }] },
      { trade: "Waterproofing", title: "Wet Areas & Terrace 24-Hour Ponding Test", stage: "execution", isHoldPoint: true, checkItems: [{ item: "Surface cleaned, junction fillets coved & primer cured", pass: false }, { item: "Water filled to 50mm minimum depth for 24h continuous", pass: false }, { item: "Soffit slab underside inspected — zero dampness", pass: false }] },
      { trade: "Plumbing", title: "Hydrostatic Pipe Pressure Test (1.5x)", stage: "qc", isHoldPoint: true, checkItems: [{ item: "CPVC/PPR risers pressurized to 1.5x working pressure", pass: false }, { item: "Zero gauge pressure drop over 24 hours", pass: false }, { item: "All solvent/threaded joints inspected dry", pass: false }] },
      { trade: "Electrical", title: "Conduit Continuity & Earth Pit Resistance", stage: "qc", isHoldPoint: false, checkItems: [{ item: "Conduit routing matches GFC drawings", pass: false }, { item: "Earth pit resistance tested < 1.0 Ohm", pass: false }, { item: "Megger insulation > 1000 MΩ between phases", pass: false }] },
    ],
    fieldOps: {
      defaultReporterRole: "Site Engineer",
      helperRoleDesc: "Excavation, Curing, Material Shifting",
      machineryPlaceholder: "Other machinery or batching rigs...",
      delayPlaceholder: "Specific civil hindrance or drawing hold...",
      workExecutedPlaceholder: "Describe structural concrete pours, masonry bays, plastering, and site progress...",
      defectCategories: [
        { id: "civil", label: "Civil / RCC" },
        { id: "finishing", label: "Finishes" },
        { id: "waterproofing", label: "Waterproofing" },
        { id: "electrical", label: "Electrical" },
        { id: "plumbing", label: "Plumbing" },
        { id: "safety", label: "Safety" },
      ],
      defectChips: [
        { text: "Honeycomb in RCC Concrete", cat: "civil", pri: "critical" },
        { text: "Tile Hollow Sound / Debonding", cat: "finishing", pri: "high" },
        { text: "Wet Area Water Seepage", cat: "waterproofing", pri: "critical" },
        { text: "Plaster Surface Uneven", cat: "finishing", pri: "medium" },
        { text: "Plumbing Joint Leakage", cat: "plumbing", pri: "high" },
        { text: "Missing Scaffold Guardrail", cat: "safety", pri: "critical" },
      ],
      defectPlaceholder: "Location grid, slab level, and rectification details...",
      quickMaterials: [
        { name: "OPC 53 Cement", defaultQty: 50, unit: "Bags", icon: "🧱", quickOptions: [50, 100] },
        { name: "TMT Steel Fe550D", defaultQty: 1, unit: "MT", icon: "🔩", quickOptions: [1, 2, 5] },
        { name: "River / M-Sand", defaultQty: 2, unit: "Brass", icon: "⏳", quickOptions: [1, 2] },
        { name: "20mm Aggregates", defaultQty: 2, unit: "Brass", icon: "🪨", quickOptions: [1, 2] },
        { name: "AAC Blocks 6-inch", defaultQty: 500, unit: "Blocks", icon: "🧱", quickOptions: [500, 1000] },
        { name: "Waterproofing Compound", defaultQty: 20, unit: "Litres", icon: "💧", quickOptions: [20, 40] },
      ],
      expenseCategories: [
        { id: "local_hardware", label: "Local Hardware" },
        { id: "fuel", label: "Fuel & Generator" },
        { id: "labour_wages", label: "Daily Gang Wages" },
        { id: "cartage", label: "Sand / Freight Cartage" },
        { id: "welfare", label: "Site Welfare" },
        { id: "repair", label: "Equipment Repair" },
      ],
      noteTagChips: [
        { label: "+ Work Done", badge: "WORK DONE", prefix: "<strong>[WORK DONE]</strong> " },
        { label: "+ Blocker", badge: "BLOCKER", prefix: "<strong>[BLOCKER]</strong> " },
        { label: "+ Material Need", badge: "MATERIAL NEED", prefix: "<strong>[MATERIAL NEED]</strong> " },
        { label: "+ Safety Obs", badge: "SAFETY OBS", prefix: "<strong>[SAFETY OBS]</strong> " },
      ],
      noteSubjectPlaceholder: "e.g. Slab Pour / Column Alignment Check",
      noteBodyPlaceholder: "Type civil site instructions, pour observations, or attach photos...",
      attendanceLocationPlaceholder: "e.g. North Gate / Block A Site Office",
      quickActionCopy: {
        dprDesc: "Log crew count, concreting/masonry work & progress photos",
        defectDesc: "Snap a photo of any structural or finishing snag",
        indentDesc: "Request cement, TMT steel, sand, or site supplies",
        expenseDesc: "Submit local hardware, cartage, or petty cash bill",
        noteDesc: "Publish formatted civil notes, checklists & voice logs",
        drawingsDesc: "Open structural & architectural GFC drawings",
      },
    },
    riskFocus: {
      primaryTradeRisk: "Structural concrete curing cycles, formwork availability, and shuttering sequence.",
      complianceRisk: "Statutory municipal approvals, slump/cube test compliance, and slab hold-point sign-offs.",
      procurementRisk: "Steel TMT bar & Ready-Mix Concrete price variance and long-lead elevator delivery.",
    },
  },

  // ───────────────────────────────────────────────────────────────────────────
  // 2. TURNKEY INTERIORS & FITOUT
  // ───────────────────────────────────────────────────────────────────────────
  interiors: {
    domainKey: "interiors",
    projectTypes: ["Commercial Office", "Luxury Residential", "Hospitality / Lounge", "Healthcare Clinic", "Experience Center"],
    phases: ["Site Survey & Moodboard", "3D Renders & GFC", "Partitions & Shell", "MEP & Ceiling", "Millwork & Finishes", "Snag & Handover"],
    taskTemplates: [
      {
        name: "Corporate Office Turnkey Fitout",
        description: "Fast-track Grade-A office fitout covering acoustic partitions, VRV HVAC, DALI lighting, and joinery.",
        projectType: "Commercial Office",
        isDefault: true,
        items: [
          { phase: "Site Survey & Moodboard", title: "Laser total-station site measurement & bare-shell audit", priority: "high", estimatedDays: 3 },
          { phase: "Site Survey & Moodboard", title: "Base-build landlord NOC & mall/park fitout permit", priority: "high", estimatedDays: 7 },
          { phase: "3D Renders & GFC", title: "Space planning, 3D renders & material moodboard approval", priority: "high", estimatedDays: 10 },
          { phase: "3D Renders & GFC", title: "GFC reflected ceiling, power, IT & partition drawings", priority: "high", estimatedDays: 10 },
          { phase: "Partitions & Shell", title: "Floor screeding, anti-fracture base & floor trunking", priority: "high", estimatedDays: 7 },
          { phase: "Partitions & Shell", title: "Gypsum drywall framing with acoustic rockwool infill", priority: "medium", estimatedDays: 10 },
          { phase: "MEP & Ceiling", title: "VRV outdoor/cassette placement & GI thermal ducting", priority: "high", estimatedDays: 14 },
          { phase: "MEP & Ceiling", title: "Electrical DBs, FRLS copper wiring & Cat6A IT racks", priority: "high", estimatedDays: 12 },
          { phase: "MEP & Ceiling", title: "Fire sprinkler drops, FAS detectors & Armstrong/gypsum ceiling", priority: "high", estimatedDays: 10 },
          { phase: "Millwork & Finishes", title: "12mm toughened acoustic glass partitions & aluminium slimline frames", priority: "medium", estimatedDays: 7 },
          { phase: "Millwork & Finishes", title: "Italian marble lobby, carpet tiles & reception stone counter", priority: "medium", estimatedDays: 10 },
          { phase: "Millwork & Finishes", title: "Modular workstations, MD cabin paneling & acoustic pods", priority: "medium", estimatedDays: 10 },
          { phase: "Millwork & Finishes", title: "Primer + two-coat luxury emulsion & accent wallcoverings", priority: "low", estimatedDays: 7 },
          { phase: "Snag & Handover", title: "Air balancing, lux-level verification & acoustic testing", priority: "high", estimatedDays: 4 },
          { phase: "Snag & Handover", title: "Snag closure walkthrough, deep clean & keys handover", priority: "high", estimatedDays: 3 },
        ],
      },
      {
        name: "Luxury Residential Interior & Styling",
        description: "End-to-end apartment/villa interior transformation including bespoke millwork & soft furnishings.",
        projectType: "Luxury Residential",
        isDefault: false,
        items: [
          { phase: "Site Survey & Moodboard", title: "Measured survey, lifestyle brief & material swatch board", priority: "high", estimatedDays: 5 },
          { phase: "3D Renders & GFC", title: "Room-by-room photorealistic renders & lighting scene plan", priority: "high", estimatedDays: 14 },
          { phase: "Partitions & Shell", title: "Internal masonry alterations, marble laying & bathroom cladding", priority: "high", estimatedDays: 16 },
          { phase: "MEP & Ceiling", title: "Automation KNX/Lutron wiring, concealed AC grills & cove ceiling", priority: "high", estimatedDays: 14 },
          { phase: "Millwork & Finishes", title: "Fluted veneer paneling, wardrobes, kitchen & brass trims", priority: "medium", estimatedDays: 18 },
          { phase: "Snag & Handover", title: "Curtains, designer luminaires, loose furniture & handover styling", priority: "medium", estimatedDays: 6 },
        ],
      },
    ],
    cpmSchedule: {
      complianceBadge: "NBC Interior & ASHRAE Fitout Norms",
      trades: ["Civil", "Ceilings", "Electrical", "HVAC", "Fire Fighting", "Carpentry", "Finishing", "Painting"],
      tasks: [
        { wbsCode: "1.1", name: "Site Handover, Protection & Bare-Shell Levelling", trade: "Civil", durationDays: 5, startOffsetDays: -28, progressPercent: "100.00", predIndices: [], isCritical: true, status: "completed" },
        { wbsCode: "1.2", name: "Floor Trunking, Screeding & Drywall Track Marking", trade: "Civil", durationDays: 6, startOffsetDays: -23, progressPercent: "100.00", predIndices: [0], isCritical: true, status: "completed" },
        { wbsCode: "2.1", name: "Primary Gypsum & Baffle Ceiling Framework", trade: "Ceilings", durationDays: 7, startOffsetDays: -17, progressPercent: "100.00", predIndices: [1], isCritical: false, status: "completed" },
        { wbsCode: "2.2", name: "VRV Refrigerant Piping, GI Ducting & Dampers", trade: "HVAC", durationDays: 9, startOffsetDays: -17, progressPercent: "85.00", predIndices: [1], isCritical: true, status: "in_progress" },
        { wbsCode: "3.1", name: "Electrical Conduits, UPS Bus & Cat6A Data Cabling", trade: "Electrical", durationDays: 7, startOffsetDays: -8, progressPercent: "60.00", predIndices: [3], isCritical: true, status: "in_progress" },
        { wbsCode: "3.2", name: "Fire Sprinkler Drops & Addressable Smoke Loops", trade: "Fire Fighting", durationDays: 5, startOffsetDays: -8, progressPercent: "40.00", predIndices: [2, 3], isCritical: false, status: "in_progress" },
        { wbsCode: "4.1", name: "12mm Toughened Acoustic Glass & Door Frames", trade: "Finishing", durationDays: 6, startOffsetDays: -1, progressPercent: "10.00", predIndices: [4], isCritical: true, status: "in_progress" },
        { wbsCode: "4.2", name: "Executive Cabin Veneer Joinery & Workstations", trade: "Carpentry", durationDays: 8, startOffsetDays: 5, progressPercent: "0.00", predIndices: [6], isCritical: true, status: "not_started" },
        { wbsCode: "5.1", name: "DALI Lighting, Luxury Paint & Client Snag Handover", trade: "Painting", durationDays: 5, startOffsetDays: 13, progressPercent: "0.00", predIndices: [5, 7], isCritical: true, status: "not_started" },
      ],
    },
    bimSpace: {
      modelTitle: "Interactive Interior Spatial Fitout & Services Navigator",
      badgeLabel: "CAD / BIM Interior Fitout",
      levelLabel: "Primary Fitout Floor Plate — Ref. Ceiling & Partition Layer",
      areaUnitLabel: "sqft",
      metricDefinitions: [
        { key: "metric1", label: "HVAC Capacity", unit: "TR", layerKey: "mepHvac", color: "blue" },
        { key: "metric2", label: "Light Points", unit: "Fixtures", layerKey: "mepElectrical", color: "amber" },
        { key: "metric3", label: "Sprinklers", unit: "Heads", layerKey: "fireProtection", color: "red" },
        { key: "metric4", label: "Smoke Detectors", unit: "Sensors", layerKey: "fireProtection", color: "purple" },
      ],
      layers: [
        { key: "architectural", label: "Walls & Acoustic Glass" },
        { key: "mepHvac", label: "HVAC Ducts & VRV" },
        { key: "mepElectrical", label: "Lighting & Power" },
        { key: "fireProtection", label: "Fire Sprinklers & FAS" },
        { key: "furniture", label: "Loose & Modular Furniture" },
      ],
      zones: [
        { id: "zone-1", name: "MD & Executive Director Cabins", type: "executive_cabin", x: 4, y: 8, width: 26, height: 24, areaSqft: 650, finishSpec: "Italian Dyna Marble, Acoustic Fabric Panelling, VRV Cassette", telemetry: { metric1: 4.0, metric2: 8, metric3: 4, metric4: 2 }, mep: { lightsCount: 8, hvacTr: 4.0, sprinklersCount: 4, smokeDetectors: 2 }, progressThresholdVerified: 80, progressThresholdInProgress: 30 },
        { id: "zone-2", name: "Open Collaborative Workstation Bay", type: "workstations", x: 34, y: 8, width: 62, height: 48, areaSqft: 2800, finishSpec: "Mineral Tile Ceiling, Modular Carpet Tiles, Linear Desks", telemetry: { metric1: 18.0, metric2: 32, metric3: 16, metric4: 8 }, mep: { lightsCount: 32, hvacTr: 18.0, sprinklersCount: 16, smokeDetectors: 8 }, progressThresholdVerified: 60, progressThresholdInProgress: 25 },
        { id: "zone-3", name: "Main Executive Boardroom", type: "boardroom", x: 4, y: 36, width: 26, height: 28, areaSqft: 750, finishSpec: "12mm Toughened Acoustic Glass, Baffle Ceiling & AV Credenza", telemetry: { metric1: 5.5, metric2: 12, metric3: 6, metric4: 3 }, mep: { lightsCount: 12, hvacTr: 5.5, sprinklersCount: 6, smokeDetectors: 3 }, progressThresholdVerified: 70, progressThresholdInProgress: 30 },
        { id: "zone-4", name: "Server & Telecom Hub", type: "server_room", x: 4, y: 68, width: 18, height: 26, areaSqft: 420, finishSpec: "Anti-Static Access Flooring, Clean-Agent Gas Suppression, PAC", telemetry: { metric1: 6.0, metric2: 4, metric3: 0, metric4: 4 }, mep: { lightsCount: 4, hvacTr: 6.0, sprinklersCount: 0, smokeDetectors: 4 }, progressThresholdVerified: 75, progressThresholdInProgress: 35 },
        { id: "zone-5", name: "Employee Cafeteria & Acoustic Pods", type: "cafeteria", x: 26, y: 62, width: 36, height: 32, areaSqft: 1100, finishSpec: "Vitrified Anti-Skid Tiles, Acoustic Baffles & Corian Serving Bar", telemetry: { metric1: 7.0, metric2: 16, metric3: 8, metric4: 4 }, mep: { lightsCount: 16, hvacTr: 7.0, sprinklersCount: 8, smokeDetectors: 4 }, progressThresholdVerified: 50, progressThresholdInProgress: 20 },
        { id: "zone-6", name: "Welcome Lobby & Reception Lounge", type: "reception", x: 66, y: 62, width: 30, height: 32, areaSqft: 950, finishSpec: "Fluted Marble Feature Wall, Custom Brass Reception Desk, Cove LED", telemetry: { metric1: 6.0, metric2: 14, metric3: 6, metric4: 3 }, mep: { lightsCount: 14, hvacTr: 6.0, sprinklersCount: 6, smokeDetectors: 3 }, progressThresholdVerified: 90, progressThresholdInProgress: 40 },
      ],
    },
    boqTakeoff: {
      categoryLabel: "Turnkey Interiors & Fitout BOQ",
      defaultSpaceType: "commercial_office_fitout",
      defaultPromptPrefix: "Acoustic Drywall, False Ceiling, Flooring, Glazing & Modular Fitout BOQ",
      items: [
        { itemCode: "CIV-01", trade: "Flooring & Stone", description: "Italian Bottochino / Dyna Marble flooring with adhesive bedding & diamond polish", unit: "sqft", qtyFactor: 1.05, unitRate: 380 },
        { itemCode: "CEIL-01", trade: "False Ceiling", description: "Armstrong Mineral Fiber Acoustic Ceiling 600x600mm grid & perimeter gypsum", unit: "sqft", qtyFactor: 0.92, unitRate: 135 },
        { itemCode: "GLZ-01", trade: "Glazing & Partitions", description: "12mm Toughened Clear Acoustic Glass partitions with slimline matte-black track", unit: "sqft", qtyFactor: 0.28, unitRate: 290 },
        { itemCode: "HVAC-01", trade: "HVAC & Ventilation", description: "VRV Cassette / Ductable units with insulated GI ducting & linear diffusers", unit: "TR", qtyFactor: 1 / 160, minQty: 2, unitRate: 52000 },
        { itemCode: "ELEC-01", trade: "Electrical & Data", description: "FRLS copper wiring, DALI LED architectural fixtures & Cat6A dual data points", unit: "points", qtyFactor: 1 / 45, minQty: 12, unitRate: 1750 },
        { itemCode: "FURN-01", trade: "Modular Joinery", description: "Ergonomic workstations with fabric pinboards, wire raceways & executive storage", unit: "seats", qtyFactor: 1 / 75, minQty: 4, unitRate: 19500 },
        { itemCode: "PNT-01", trade: "Finishing & Paint", description: "Two-coat premium luxury emulsion over acrylic putty & acoustic sealant", unit: "sqft", qtyFactor: 2.6, unitRate: 48 },
      ],
    },
    itpTemplates: [
      { trade: "Finishes", title: "Drywall Framing & Acoustic Batt Verification", stage: "execution", isHoldPoint: true, checkItems: [{ item: "GI studs spaced strictly at 600mm c/c", pass: false }, { item: "48kg/m³ rockwool insulation placed with zero gaps", pass: false }, { item: "Perimeter acoustic sealant applied to tracks", pass: false }] },
      { trade: "HVAC", title: "SMACNA Duct Leakage & VRV Pressure Test", stage: "qc", isHoldPoint: true, checkItems: [{ item: "Nitrogen holding test at 600 PSI for 24h passed", pass: false }, { item: "Nitrile rubber insulation vapor barrier intact", pass: false }, { item: "Fire dampers linked with Fire Alarm Panel", pass: false }] },
      { trade: "Carpentry", title: "Bespoke Joinery & Hardware Alignment Check", stage: "qc", isHoldPoint: false, checkItems: [{ item: "Veneer grain matching and PU gloss finish defect-free", pass: false }, { item: "2mm uniform shutter reveal & soft-close smooth", pass: false }, { item: "Power grommets & cable management aligned", pass: false }] },
    ],
    fieldOps: {
      defaultReporterRole: "Interior Site Lead",
      helperRoleDesc: "Floor Protection, Putty Sanding, Debris Clearing",
      machineryPlaceholder: "Other interior tools or lifts...",
      delayPlaceholder: "Landlord permit hold, material shade wait, or service clash...",
      workExecutedPlaceholder: "Describe drywall partitions, false ceiling framing, veneer joinery, marble/carpet, and paint progress...",
      defectCategories: [
        { id: "drywall_ceiling", label: "Drywall & Ceiling" },
        { id: "glazing", label: "Glazing" },
        { id: "carpentry", label: "Joinery" },
        { id: "mep_hvac", label: "HVAC & Lights" },
        { id: "painting_flooring", label: "Paint & Floor" },
        { id: "safety", label: "Safety" },
      ],
      defectChips: [
        { text: "Gypsum Joint Wave / Crack", cat: "drywall_ceiling", pri: "medium" },
        { text: "Acoustic Glass Edge Gap", cat: "glazing", pri: "high" },
        { text: "VRV Drain Slope / Drip", cat: "mep_hvac", pri: "critical" },
        { text: "Veneer / Laminate Shade Mismatch", cat: "carpentry", pri: "high" },
        { text: "Paint Roller Lap Marks", cat: "painting_flooring", pri: "low" },
        { text: "Loose Floor Box / DALI Fixture", cat: "mep_hvac", pri: "high" },
      ],
      defectPlaceholder: "Zone/cabin name, finish spec mismatch, and rectification note...",
      quickMaterials: [
        { name: "Gypsum Boards 12.5mm", defaultQty: 40, unit: "Sheets", icon: "📐", quickOptions: [20, 40, 80] },
        { name: "GI Studs & Channels", defaultQty: 50, unit: "Lengths", icon: "🔩", quickOptions: [25, 50] },
        { name: "Acoustic Rockwool Batts", defaultQty: 20, unit: "Rolls", icon: "🔇", quickOptions: [10, 20] },
        { name: "Luxury Emulsion Paint", defaultQty: 40, unit: "Litres", icon: "🎨", quickOptions: [20, 40] },
        { name: "BWR Plywood 18mm", defaultQty: 20, unit: "Sheets", icon: "🪵", quickOptions: [10, 20] },
        { name: "Tile / Stone Adhesive", defaultQty: 30, unit: "Bags", icon: "🧱", quickOptions: [15, 30] },
      ],
      expenseCategories: [
        { id: "consumables", label: "Consumables & Blades" },
        { id: "hardware", label: "Hardware & Fasteners" },
        { id: "porterage", label: "Night-Shift Porterage" },
        { id: "transport", label: "Transport & Unloading" },
        { id: "touchup", label: "Touch-Up Paint" },
        { id: "tool_hire", label: "Tool Hire" },
      ],
      noteTagChips: [
        { label: "+ Fitout Progress", badge: "FITOUT", prefix: "<strong>[FITOUT PROGRESS]</strong> " },
        { label: "+ Service Clash", badge: "CLASH", prefix: "<strong>[SERVICE CLASH]</strong> " },
        { label: "+ Finish Hold", badge: "FINISH HOLD", prefix: "<strong>[FINISH HOLD]</strong> " },
        { label: "+ Client Sign-Off", badge: "SIGN-OFF", prefix: "<strong>[CLIENT SIGN-OFF]</strong> " },
      ],
      noteSubjectPlaceholder: "e.g. Level 4 Boardroom Acoustic & Ceiling Log",
      noteBodyPlaceholder: "Type fitout zone observations, finish approvals, or snag follow-ups...",
      attendanceLocationPlaceholder: "e.g. Level 4 Fitout Floor / Lobby",
      quickActionCopy: {
        dprDesc: "Log fitout trades, ceiling/joinery work & zone photos",
        defectDesc: "Flag finish snags, glass/joinery gaps, or VRV clashes",
        indentDesc: "Request gypsum boards, rockwool, paint, or hardware",
        expenseDesc: "Submit fitout consumables, porterage, or petty bill",
        noteDesc: "Publish fitout notes, finish checklists & voice logs",
        drawingsDesc: "Open reflected ceiling, partition & GFC plans",
      },
    },
    riskFocus: {
      primaryTradeRisk: "Ceiling service clash between HVAC ducts, sprinkler drops, and linear lighting.",
      complianceRisk: "Landlord fitout NOC, fire sprinkler hydro-test, and acoustic partition isolation.",
      procurementRisk: "Imported marble lot variance, custom glass lead time, and modular seat fabric delays.",
    },
  },

  // ───────────────────────────────────────────────────────────────────────────
  // 3. MODULAR FURNITURE & JOINERY
  // ───────────────────────────────────────────────────────────────────────────
  furniture: {
    domainKey: "furniture",
    projectTypes: ["Residential Kitchen & Wardrobes", "Commercial Workstations", "Hospitality Casegoods", "Bespoke Solid Wood"],
    phases: ["Laser Site Survey", "3D & Shop Drawings", "Factory Production", "Site Delivery", "Hardware Install & Handover"],
    taskTemplates: [
      {
        name: "Residential Kitchen, Wardrobes & Vanity Package",
        description: "End-to-end modular carcass fabrication, quartz countertops, and soft-close site fitment.",
        projectType: "Residential Kitchen & Wardrobes",
        isDefault: true,
        items: [
          { phase: "Laser Site Survey", title: "Laser plumb check, electrical/plumbing cutout mapping", priority: "high", estimatedDays: 2 },
          { phase: "3D & Shop Drawings", title: "Kitchen carcass & wardrobe elevation shop drawing sign-off", priority: "high", estimatedDays: 4 },
          { phase: "3D & Shop Drawings", title: "Laminate, acrylic, veneer & quartz swatch finalization", priority: "medium", estimatedDays: 3 },
          { phase: "Factory Production", title: "BWP ply & HDHMR carcass cutting + 2mm PUR edge-banding", priority: "high", estimatedDays: 8 },
          { phase: "Factory Production", title: "Shutter lacquering / PU polish & Blum hardware pre-boring", priority: "high", estimatedDays: 7 },
          { phase: "Site Delivery", title: "Flat-pack barcoded transit & floor protection setup", priority: "medium", estimatedDays: 2 },
          { phase: "Hardware Install & Handover", title: "Base carcass levelling, tandem boxes & appliance cut-ins", priority: "high", estimatedDays: 5 },
          { phase: "Hardware Install & Handover", title: "Quartz countertop jointing & LED profile sensor tie-in", priority: "medium", estimatedDays: 3 },
          { phase: "Hardware Install & Handover", title: "2mm shutter gap calibration, clean-down & client sign-off", priority: "high", estimatedDays: 2 },
        ],
      },
      {
        name: "Commercial Modular Workstations & Storage Rollout",
        description: "Office linear/cluster desks, acoustic screens, pedestals, and boardroom tables.",
        projectType: "Commercial Workstations",
        isDefault: false,
        items: [
          { phase: "Laser Site Survey", title: "Floor box raceway alignment & column dimension audit", priority: "high", estimatedDays: 2 },
          { phase: "3D & Shop Drawings", title: "Seating cluster CAD & powder-coat leg finish sign-off", priority: "high", estimatedDays: 4 },
          { phase: "Factory Production", title: "CRCA steel understructure welding & epoxy powder coat", priority: "high", estimatedDays: 7 },
          { phase: "Factory Production", title: "25mm EPLB tabletops & acoustic felt desk dividers", priority: "high", estimatedDays: 6 },
          { phase: "Hardware Install & Handover", title: "Night delivery, desk cluster assembly & wire basket install", priority: "high", estimatedDays: 5 },
          { phase: "Hardware Install & Handover", title: "Chair ergonomics & lockable pedestal key handover", priority: "medium", estimatedDays: 2 },
        ],
      },
    ],
    cpmSchedule: {
      complianceBadge: "EN 14749 / BIFMA Joinery Standards",
      trades: ["Site Survey", "CAD Design", "Factory Production", "Polishing", "Logistics", "Joinery Install", "QC & Handover"],
      tasks: [
        { wbsCode: "1.1", name: "Laser Plumb Audit & Kitchen/Wardrobe Cutout Survey", trade: "Site Survey", durationDays: 3, startOffsetDays: -18, progressPercent: "100.00", predIndices: [], isCritical: true, status: "completed" },
        { wbsCode: "1.2", name: "Shop Drawings & Laminate/Quartz Swatch Approval", trade: "CAD Design", durationDays: 4, startOffsetDays: -15, progressPercent: "100.00", predIndices: [0], isCritical: true, status: "completed" },
        { wbsCode: "2.1", name: "HDHMR / BWP Carcass Sizing & PUR Edge-Banding", trade: "Factory Production", durationDays: 7, startOffsetDays: -11, progressPercent: "90.00", predIndices: [1], isCritical: true, status: "in_progress" },
        { wbsCode: "2.2", name: "PU Fluted Shutter Polishing & Back-Painted Glass", trade: "Polishing", durationDays: 6, startOffsetDays: -11, progressPercent: "70.00", predIndices: [1], isCritical: false, status: "in_progress" },
        { wbsCode: "3.1", name: "Barcode Flat-Pack Dispatch & Site Unboxing", trade: "Logistics", durationDays: 2, startOffsetDays: -4, progressPercent: "50.00", predIndices: [2], isCritical: true, status: "in_progress" },
        { wbsCode: "3.2", name: "Carcass Levelling, Tandem Channels & Tall Units", trade: "Joinery Install", durationDays: 6, startOffsetDays: -2, progressPercent: "15.00", predIndices: [3, 4], isCritical: true, status: "in_progress" },
        { wbsCode: "4.1", name: "Quartz Countertop, Sensor LEDs & Shutter Calibration", trade: "QC & Handover", durationDays: 3, startOffsetDays: 4, progressPercent: "0.00", predIndices: [5], isCritical: true, status: "not_started" },
      ],
    },
    bimSpace: {
      modelTitle: "Bespoke Modular Joinery & Millwork Placement — Unit Plan",
      badgeLabel: "Joinery CAD Layout",
      levelLabel: "Elevation & Casework Zone Breakdown",
      areaUnitLabel: "sqft",
      metricDefinitions: [
        { key: "metric1", label: "Board Area", unit: "Sq.Ft", layerKey: "architectural", color: "blue" },
        { key: "metric2", label: "Hardware Sets", unit: "Sets", layerKey: "furniture", color: "amber" },
        { key: "metric3", label: "LED Profile", unit: "R.Mtr", layerKey: "mepElectrical", color: "purple" },
        { key: "metric4", label: "Utility Cutouts", unit: "Points", layerKey: "mepHvac", color: "red" },
      ],
      layers: [
        { key: "architectural", label: "Carcass & Core Cabinets" },
        { key: "mepHvac", label: "Appliance & Hood Cutouts" },
        { key: "mepElectrical", label: "Cabinet Profile LEDs" },
        { key: "fireProtection", label: "Countertops & Quartz" },
        { key: "furniture", label: "Blum / Hettich Hardware" },
      ],
      zones: [
        { id: "zone-1", name: "Island Kitchen & Tall Pantry Unit", type: "island_kitchen", x: 4, y: 8, width: 44, height: 38, areaSqft: 340, finishSpec: "BWP Marine Ply, Fluted PU Shutters, Calacatta Quartz Island, Blum Legrabox", telemetry: { metric1: 520, metric2: 46, metric3: 18, metric4: 7 }, mep: { hvacTr: 520, lightsCount: 46, sprinklersCount: 7, smokeDetectors: 18 }, progressThresholdVerified: 80, progressThresholdInProgress: 30 },
        { id: "zone-2", name: "Master Walk-In Sliding Wardrobe", type: "walk_in_wardrobe", x: 52, y: 8, width: 44, height: 38, areaSqft: 290, finishSpec: "HDHMR Carcass, Bronze Tinted Glass Shutters, Pull-Down Lift & Jewellery Tray", telemetry: { metric1: 440, metric2: 34, metric3: 24, metric4: 2 }, mep: { hvacTr: 440, lightsCount: 34, sprinklersCount: 2, smokeDetectors: 24 }, progressThresholdVerified: 75, progressThresholdInProgress: 30 },
        { id: "zone-3", name: "Executive Study Library & Credenza", type: "study_credenza", x: 4, y: 50, width: 32, height: 42, areaSqft: 220, finishSpec: "Smoked Oak Veneer, Matte Black Metal Bookshelf Frame, Concealed Raceway", telemetry: { metric1: 280, metric2: 20, metric3: 14, metric4: 4 }, mep: { hvacTr: 280, lightsCount: 20, sprinklersCount: 4, smokeDetectors: 14 }, progressThresholdVerified: 70, progressThresholdInProgress: 25 },
        { id: "zone-4", name: "Floating Bathroom Vanity Suite", type: "vanity_unit", x: 40, y: 50, width: 26, height: 22, areaSqft: 110, finishSpec: "HDHMR Moisture-Shield Core, Thermoformed Corian Basin, Backlit Mirror", telemetry: { metric1: 115, metric2: 8, metric3: 6, metric4: 3 }, mep: { hvacTr: 115, lightsCount: 8, sprinklersCount: 3, smokeDetectors: 6 }, progressThresholdVerified: 85, progressThresholdInProgress: 40 },
        { id: "zone-5", name: "Utility Tall Storage & Washer Bay", type: "utility_bay", x: 40, y: 74, width: 26, height: 18, areaSqft: 95, finishSpec: "Synchronous Walnut Laminate, Broom Tall Locker, 2mm ABS Edging", telemetry: { metric1: 130, metric2: 10, metric3: 4, metric4: 3 }, mep: { hvacTr: 130, lightsCount: 10, sprinklersCount: 3, smokeDetectors: 4 }, progressThresholdVerified: 75, progressThresholdInProgress: 35 },
        { id: "zone-6", name: "Foyer Veneer Paneling & Shoe Console", type: "foyer_console", x: 70, y: 50, width: 26, height: 42, areaSqft: 150, finishSpec: "CNC Fluted Teak Veneer, Perforated Breathable Shoe Racks, Brass Inlay", telemetry: { metric1: 195, metric2: 14, metric3: 10, metric4: 2 }, mep: { hvacTr: 195, lightsCount: 14, sprinklersCount: 2, smokeDetectors: 10 }, progressThresholdVerified: 80, progressThresholdInProgress: 40 },
      ],
    },
    boqTakeoff: {
      categoryLabel: "Modular Furniture & Millwork BOM",
      defaultSpaceType: "modular_joinery_package",
      defaultPromptPrefix: "BWP / HDHMR Carcass, Hardware Channels & Countertop Joinery BOM",
      items: [
        { itemCode: "JOIN-CAR-01", trade: "Carcass & Core", description: "18mm BWP Marine Ply / HDHMR carcass boxes with inner frosty white laminate & PUR edging", unit: "sqft", qtyFactor: 1.45, unitRate: 1350 },
        { itemCode: "JOIN-SHT-01", trade: "Shutters & Facia", description: "High-gloss PU / Acrylic laminated shutters with CNC groove finger-pull profile", unit: "sqft", qtyFactor: 0.65, unitRate: 1680 },
        { itemCode: "JOIN-HDW-01", trade: "Hardware & Mechanisms", description: "Soft-close concealed hinges, full-extension tandem drawers & corner magic racks", unit: "sets", qtyFactor: 1 / 25, minQty: 12, unitRate: 4200 },
        { itemCode: "JOIN-TOP-01", trade: "Stone Countertops", description: "20mm Calacatta Engineered Quartz counter with 40mm bullnose edge & sink cutout", unit: "sqft", qtyFactor: 0.18, minQty: 18, unitRate: 890 },
        { itemCode: "JOIN-LED-01", trade: "Cabinet Lighting", description: "Recessed aluminum profile 3000K LED strips with IR door-trigger sensors", unit: "rmtr", qtyFactor: 0.08, minQty: 10, unitRate: 950 },
      ],
    },
    itpTemplates: [
      { trade: "Site Survey", title: "Wall Plumb, Floor Level & Cutout Audit", stage: "execution", isHoldPoint: true, checkItems: [{ item: "Wall corners verified within 3mm plumb over 2400mm", pass: false }, { item: "Plumbing & electrical outlets match shop drawing grid", pass: false }] },
      { trade: "Joinery Install", title: "Shutter Reveal & Soft-Close Tolerance Sign-Off", stage: "qc", isHoldPoint: true, checkItems: [{ item: "Uniform 2mm vertical/horizontal gap across shutter banks", pass: false }, { item: "Zero rack/bind across all tandem drawers at 30kg load", pass: false }, { item: "Quartz joints color-matched and silicone sealed", pass: false }] },
    ],
    fieldOps: {
      defaultReporterRole: "Installation Lead",
      helperRoleDesc: "Flat-Pack Carrying, Floor Protection, Deep Cleaning",
      machineryPlaceholder: "Other carpentry routers or polish tools...",
      delayPlaceholder: "Wall out-of-plumb, missing hardware pack, or utility cutout hold...",
      workExecutedPlaceholder: "Describe carcass assembly, Blum/Hettich channels, shutter alignment, quartz joints, and LED strips...",
      defectCategories: [
        { id: "carcass_sizing", label: "Carcass & Sizing" },
        { id: "shutters_finish", label: "Shutters & PU" },
        { id: "hardware", label: "Hardware" },
        { id: "countertop", label: "Countertop" },
        { id: "lighting", label: "Profile LED" },
        { id: "damage", label: "Transit Damage" },
      ],
      defectChips: [
        { text: "Shutter Gap Uneven (>2mm)", cat: "shutters_finish", pri: "high" },
        { text: "Soft-Close Hinge Binding", cat: "hardware", pri: "high" },
        { text: "Edge-Band Chip / Delamination", cat: "carcass_sizing", pri: "critical" },
        { text: "PU Finish Surface Scratch", cat: "damage", pri: "high" },
        { text: "Quartz Joint Misalignment", cat: "countertop", pri: "high" },
        { text: "Missing LED Driver / Sensor", cat: "lighting", pri: "medium" },
      ],
      defectPlaceholder: "Unit/room code (e.g. Island Kitchen), panel piece ID & issue...",
      quickMaterials: [
        { name: "Soft-Close Hinges 110°", defaultQty: 20, unit: "Sets", icon: "🔩", quickOptions: [10, 20, 40] },
        { name: "Tandem Drawer Channels", defaultQty: 10, unit: "Pairs", icon: "🗄️", quickOptions: [5, 10] },
        { name: "2mm PVC Edge-Band Roll", defaultQty: 100, unit: "Mtr", icon: "📏", quickOptions: [50, 100] },
        { name: "PU Clear Matte Sealer", defaultQty: 10, unit: "Litres", icon: "✨", quickOptions: [5, 10] },
        { name: "Profile LED Strip 3000K", defaultQty: 20, unit: "Mtr", icon: "💡", quickOptions: [10, 20] },
        { name: "Neutral Silicone Sealant", defaultQty: 12, unit: "Tubes", icon: "🧴", quickOptions: [6, 12] },
      ],
      expenseCategories: [
        { id: "hardware_screws", label: "Hardware & Screws" },
        { id: "polish_abrasives", label: "Polish & Sandpaper" },
        { id: "packaging", label: "Packaging & Foam" },
        { id: "porterage", label: "Delivery Porterage" },
        { id: "local_freight", label: "Local Freight" },
        { id: "tool_consumables", label: "Tool Consumables" },
      ],
      noteTagChips: [
        { label: "+ Unit Installed", badge: "INSTALLED", prefix: "<strong>[UNIT INSTALLED]</strong> " },
        { label: "+ Hardware Short", badge: "SHORTAGE", prefix: "<strong>[HARDWARE SHORT]</strong> " },
        { label: "+ Plumb Issue", badge: "PLUMB HOLD", prefix: "<strong>[SITE PLUMB]</strong> " },
        { label: "+ Handover Ready", badge: "HANDOVER", prefix: "<strong>[READY FOR SIGN-OFF]</strong> " },
      ],
      noteSubjectPlaceholder: "e.g. Master Wardrobe Shutter Gap Calibration",
      noteBodyPlaceholder: "Log carcass progress, missing hardware packs, or countertop notes...",
      attendanceLocationPlaceholder: "e.g. Unit 402 / Modular Kitchen Fitment",
      quickActionCopy: {
        dprDesc: "Log joinery crew, unit assembly & finished shutter photos",
        defectDesc: "Flag shutter gap, edge-band, or hardware alignment defects",
        indentDesc: "Request hinges, tandem channels, edge-band, or silicone",
        expenseDesc: "Submit hardware fasteners, polish, or unloading voucher",
        noteDesc: "Publish joinery fitment logs, hardware notes & voice memos",
        drawingsDesc: "Open 3D elevations & shop-drawing cut dimensions",
      },
    },
    riskFocus: {
      primaryTradeRisk: "Out-of-plumb site walls forcing site-end filler scribing and shutter re-sizing.",
      complianceRisk: "Zero-defect PU lacquer finish and BWP moisture warranty certification.",
      procurementRisk: "Imported Blum/Hettich tall pantry hardware and matching veneer batch availability.",
    },
  },

  // ───────────────────────────────────────────────────────────────────────────
  // 4. FURNITURE MANUFACTURING & MILLWORK PLANT
  // ───────────────────────────────────────────────────────────────────────────
  furniture_manufacturing: {
    domainKey: "furniture_manufacturing",
    projectTypes: ["Batch Casegoods Production", "Custom Hospitality Millwork", "OEM Metal & Wood Run", "Export Flat-Pack Line"],
    phases: ["BOM & Nesting Engg", "Panel Sizing & CNC", "Edge-Banding & Boring", "Veneer & Spray Booth", "Mockup & AQL QC", "Packing & Dispatch"],
    taskTemplates: [
      {
        name: "Batch Production Order — Modular Casegoods Line",
        description: "Factory-floor shop order routing from Cut-List nesting to CNC, PUR edge-banding, PU curing, and barcoded flat-pack dispatch.",
        projectType: "Batch Casegoods Production",
        isDefault: true,
        items: [
          { phase: "BOM & Nesting Engg", title: "Explode production BOM, optimize cut-list & generate sheet barcodes", priority: "high", estimatedDays: 2 },
          { phase: "BOM & Nesting Engg", title: "Issue E0/E1 MDF, BWP ply & laminate batches from board store", priority: "high", estimatedDays: 1 },
          { phase: "Panel Sizing & CNC", title: "Beam saw panel sizing & first-article dimensional calibration", priority: "high", estimatedDays: 3 },
          { phase: "Panel Sizing & CNC", title: "5-Axis CNC nesting, pocket milling & hinge pocket routing", priority: "high", estimatedDays: 4 },
          { phase: "Edge-Banding & Boring", title: "PUR zero-joint 2mm ABS edge-banding across visible edges", priority: "high", estimatedDays: 3 },
          { phase: "Edge-Banding & Boring", title: "Multi-spindle dowel & cam-lock boring line run", priority: "medium", estimatedDays: 2 },
          { phase: "Veneer & Spray Booth", title: "Hydraulic hot-press veneer bonding & calibration sanding", priority: "medium", estimatedDays: 3 },
          { phase: "Veneer & Spray Booth", title: "Base sealer coat, sanding & 2K PU matte coat in dust-free booth", priority: "high", estimatedDays: 4 },
          { phase: "Mockup & AQL QC", title: "Pilot trial assembly check & AQL Level-II defect sampling", priority: "high", estimatedDays: 2 },
          { phase: "Packing & Dispatch", title: "Corner protectors, EPE wrap, 5-ply carton & dispatch manifest", priority: "high", estimatedDays: 2 },
        ],
      },
      {
        name: "Custom Solid-Wood & Metal Hospitality Run",
        description: "Multi-material contract manufacturing for hotel rooms, restaurant booths, and architectural millwork.",
        projectType: "Custom Hospitality Millwork",
        isDefault: false,
        items: [
          { phase: "BOM & Nesting Engg", title: "Prototype fixture sample & fabrication jigs sign-off", priority: "high", estimatedDays: 5 },
          { phase: "Panel Sizing & CNC", title: "Kiln moisture check (<10% MC) & solid timber mortise/tenon milling", priority: "high", estimatedDays: 6 },
          { phase: "Edge-Banding & Boring", title: "TIG welding & brass/powder-coat finish on steel frames", priority: "high", estimatedDays: 5 },
          { phase: "Veneer & Spray Booth", title: "PU topcoat & upholstery foam/FR-fabric stitching", priority: "medium", estimatedDays: 5 },
          { phase: "Packing & Dispatch", title: "ISTA drop-tested export crating & container loading checklist", priority: "high", estimatedDays: 3 },
        ],
      },
    ],
    cpmSchedule: {
      complianceBadge: "ISO 9001 Factory MES & BIFMA Batch QC",
      trades: ["Production Engg", "CNC Bay", "Edge-Banding", "Metal Shop", "Finishing Line", "Assembly QC", "Dispatch"],
      tasks: [
        { wbsCode: "1.1", name: "BOM Explosion, Sheet Nesting & Barcode Tag Generation", trade: "Production Engg", durationDays: 2, startOffsetDays: -14, progressPercent: "100.00", predIndices: [], isCritical: true, status: "completed" },
        { wbsCode: "1.2", name: "Beam Saw Sizing & 5-Axis CNC Pocket Routing", trade: "CNC Bay", durationDays: 5, startOffsetDays: -12, progressPercent: "100.00", predIndices: [0], isCritical: true, status: "completed" },
        { wbsCode: "2.1", name: "PUR Edge-Banding & Multi-Spindle Dowel Boring", trade: "Edge-Banding", durationDays: 4, startOffsetDays: -7, progressPercent: "85.00", predIndices: [1], isCritical: true, status: "in_progress" },
        { wbsCode: "2.2", name: "MS Understructure Fabrication & Matte Powder Coating", trade: "Metal Shop", durationDays: 4, startOffsetDays: -7, progressPercent: "60.00", predIndices: [0], isCritical: false, status: "in_progress" },
        { wbsCode: "3.1", name: "2K PU Booth Lacquering & IR Oven Curing", trade: "Finishing Line", durationDays: 5, startOffsetDays: -3, progressPercent: "25.00", predIndices: [2], isCritical: true, status: "in_progress" },
        { wbsCode: "3.2", name: "Trial Pilot Assembly & Cross-Hatch Adhesion QC", trade: "Assembly QC", durationDays: 2, startOffsetDays: 2, progressPercent: "0.00", predIndices: [3, 4], isCritical: true, status: "not_started" },
        { wbsCode: "4.1", name: "EPE Flat-Pack Cartoning & Dock Manifest Dispatch", trade: "Dispatch", durationDays: 2, startOffsetDays: 4, progressPercent: "0.00", predIndices: [5], isCritical: true, status: "not_started" },
      ],
    },
    bimSpace: {
      modelTitle: "Automated Millwork Plant Floor — Production Bays & WIP Flow",
      badgeLabel: "Factory Floor Twin",
      levelLabel: "Shop-Floor Line Balancing & Machine Bay Layout",
      areaUnitLabel: "sqft",
      metricDefinitions: [
        { key: "metric1", label: "Shift Output", unit: "Boards/Day", layerKey: "furniture", color: "blue" },
        { key: "metric2", label: "Machine Load", unit: "kW", layerKey: "mepElectrical", color: "amber" },
        { key: "metric3", label: "Dust Extraction", unit: "CFM", layerKey: "mepHvac", color: "purple" },
        { key: "metric4", label: "Safety Sprinklers", unit: "Heads", layerKey: "fireProtection", color: "red" },
      ],
      layers: [
        { key: "architectural", label: "Bay Partitions & Safety Aisles" },
        { key: "mepHvac", label: "Dust Collector & Compressed Air" },
        { key: "mepElectrical", label: "3-Phase Machine Busbars" },
        { key: "fireProtection", label: "Spark Arrestors & Sprinklers" },
        { key: "furniture", label: "WIP Racks & Roller Conveyors" },
      ],
      zones: [
        { id: "zone-1", name: "Climate-Controlled Raw Board & Veneer Store", type: "raw_store", x: 4, y: 8, width: 22, height: 42, areaSqft: 1400, finishSpec: "RH 45–55% Dehumidified Rack Bays, Cantilever Lift & Barcode Scanner", telemetry: { metric1: 240, metric2: 12, metric3: 1500, metric4: 10 }, mep: { hvacTr: 240, lightsCount: 12, sprinklersCount: 10, smokeDetectors: 1500 }, progressThresholdVerified: 80, progressThresholdInProgress: 30 },
        { id: "zone-2", name: "Beam Saw & 5-Axis CNC Nesting Bay", type: "cnc_bay", x: 30, y: 8, width: 32, height: 42, areaSqft: 1850, finishSpec: "Auto-Loader CNC Routers, Vacuum Beds, Central Cyclone Dust Line", telemetry: { metric1: 180, metric2: 85, metric3: 8500, metric4: 12 }, mep: { hvacTr: 180, lightsCount: 85, sprinklersCount: 12, smokeDetectors: 8500 }, progressThresholdVerified: 75, progressThresholdInProgress: 30 },
        { id: "zone-3", name: "PUR Edge-Banding & Dowel Boring Line", type: "edge_banding", x: 66, y: 8, width: 30, height: 42, areaSqft: 1300, finishSpec: "High-Speed PUR Pre-Melt Edgebanders + Dual CNC Point-to-Point Borers", telemetry: { metric1: 210, metric2: 64, metric3: 4800, metric4: 8 }, mep: { hvacTr: 210, lightsCount: 64, sprinklersCount: 8, smokeDetectors: 4800 }, progressThresholdVerified: 75, progressThresholdInProgress: 30 },
        { id: "zone-4", name: "Pressurized PU Spray Booth & UV Curing", type: "spray_booth", x: 4, y: 54, width: 36, height: 40, areaSqft: 1600, finishSpec: "Positive-Pressure Water-Curtain Spray Booth + IR Flash-Off Tunnel", telemetry: { metric1: 95, metric2: 48, metric3: 12000, metric4: 16 }, mep: { hvacTr: 95, lightsCount: 48, sprinklersCount: 16, smokeDetectors: 12000 }, progressThresholdVerified: 80, progressThresholdInProgress: 40 },
        { id: "zone-5", name: "Trial Assembly & AQL Inspection Bay", type: "qc_bay", x: 44, y: 54, width: 26, height: 40, areaSqft: 980, finishSpec: "Anti-Static Assembly Tables, 1000-Lux Inspection Canopy, Gauge Bench", telemetry: { metric1: 42, metric2: 14, metric3: 1200, metric4: 6 }, mep: { hvacTr: 42, lightsCount: 14, sprinklersCount: 6, smokeDetectors: 1200 }, progressThresholdVerified: 85, progressThresholdInProgress: 45 },
        { id: "zone-6", name: "Flat-Pack Shrink-Wrap & Loading Dock", type: "dispatch_dock", x: 74, y: 54, width: 22, height: 40, areaSqft: 1100, finishSpec: "Automatic Carton Taper, Barcode Palletizer & 2 Hydraulic Dock Levelers", telemetry: { metric1: 150, metric2: 18, metric3: 800, metric4: 8 }, mep: { hvacTr: 150, lightsCount: 18, sprinklersCount: 8, smokeDetectors: 800 }, progressThresholdVerified: 90, progressThresholdInProgress: 50 },
      ],
    },
    boqTakeoff: {
      categoryLabel: "Factory Millwork Production BOM Takeoff",
      defaultSpaceType: "batch_casegoods_order",
      defaultPromptPrefix: "Raw Board Sheets, Veneer, PUR Adhesive, 2K PU Coating & Export Packaging BOM",
      items: [
        { itemCode: "MFG-BRD-01", trade: "Core Panels", description: "18mm E1 Grade Moisture-Resistant Pre-Laminated MDF / Birch Ply (8x4 ft sheets)", unit: "sheets", qtyFactor: 0.045, minQty: 20, unitRate: 2450 },
        { itemCode: "MFG-VEN-01", trade: "Veneer & Laminates", description: "0.6mm Natural Crown Teak Veneer / Anti-Fingerprint Matt Laminate sheets", unit: "sheets", qtyFactor: 0.032, minQty: 15, unitRate: 1850 },
        { itemCode: "MFG-EDG-01", trade: "PUR Edge-Banding", description: "2mm matching ABS edge-banding tape + high-heat PUR reactive hot-melt adhesive", unit: "rmtr", qtyFactor: 0.9, minQty: 150, unitRate: 62 },
        { itemCode: "MFG-COAT-01", trade: "PU Finishing", description: "Italian 2K Polyester Sealer + Dead-Matt PU Topcoat (3 coats spray-cured)", unit: "sqft", qtyFactor: 0.55, unitRate: 185 },
        { itemCode: "MFG-PKG-01", trade: "Packaging & Hardware", description: "Minifix cam-locks, dowels, 5-ply honeycomb export boxes & foam corner guards", unit: "kits", qtyFactor: 0.025, minQty: 10, unitRate: 980 },
      ],
    },
    itpTemplates: [
      { trade: "CNC Bay", title: "Board Moisture, Caliper & First-Article CNC Check", stage: "execution", isHoldPoint: true, checkItems: [{ item: "Timber/panel moisture tested 6%–9% prior to milling", pass: false }, { item: "CNC first-article cut dimensions within ±0.3mm tolerance", pass: false }, { item: "Edge-band peel test clean with zero glue line", pass: false }] },
      { trade: "Finishing Line", title: "Cross-Hatch Adhesion, Gloss & Pack Drop QC", stage: "qc", isHoldPoint: true, checkItems: [{ item: "ASTM D3359 cross-hatch adhesion 5B/4B passed", pass: false }, { item: "60° Gloss meter matches approved master swatch (±3 GU)", pass: false }, { item: "Carton barcode & hardware pouch count 100% verified", pass: false }] },
    ],
    fieldOps: {
      defaultReporterRole: "Shop-Floor Supervisor",
      helperRoleDesc: "Board Feeding, Intermediate Sanding, EPE Cartoning",
      machineryPlaceholder: "Other CNC heads, compressors, or kilns...",
      delayPlaceholder: "Board moisture hold, CNC spindle downtime, or booth compressor trip...",
      workExecutedPlaceholder: "Log boards cut on Beam Saw, CNC nested batches, PUR edge-banding output, spray booth coats & packs dispatched...",
      defectCategories: [
        { id: "cnc_routing", label: "CNC & Sizing" },
        { id: "edge_banding", label: "PUR Edge-Band" },
        { id: "veneer_press", label: "Veneer Press" },
        { id: "pu_finishing", label: "PU Spray QC" },
        { id: "assembly_qc", label: "Trial Assembly" },
        { id: "packaging", label: "Packing & Dock" },
      ],
      defectChips: [
        { text: "CNC Bore Offset (>0.3mm)", cat: "cnc_routing", pri: "critical" },
        { text: "PUR Glue Line Visible", cat: "edge_banding", pri: "high" },
        { text: "Veneer Bubble / Delamination", cat: "veneer_press", pri: "critical" },
        { text: "PU Coat Orange Peel / Dust", cat: "pu_finishing", pri: "high" },
        { text: "Cross-Hatch Adhesion Fail", cat: "pu_finishing", pri: "critical" },
        { text: "Missing Cam-Lock / Carton Label", cat: "packaging", pri: "medium" },
      ],
      defectPlaceholder: "Batch/Job ID, workstation (e.g. CNC Bay 2), and AQL defect code...",
      quickMaterials: [
        { name: "18mm E1 Pre-Lam MDF", defaultQty: 25, unit: "Sheets", icon: "🪵", quickOptions: [10, 25, 50] },
        { name: "0.6mm Teak Veneer", defaultQty: 15, unit: "Sheets", icon: "📜", quickOptions: [10, 15, 30] },
        { name: "PUR Reactive Hot-Melt", defaultQty: 20, unit: "Kg", icon: "🧪", quickOptions: [10, 20] },
        { name: "2K PU Matte Hardener", defaultQty: 20, unit: "Litres", icon: "🎨", quickOptions: [10, 20] },
        { name: "Minifix Cam & Dowel Kits", defaultQty: 200, unit: "Sets", icon: "⚙️", quickOptions: [100, 200] },
        { name: "5-Ply Export Cartons", defaultQty: 50, unit: "Boxes", icon: "📦", quickOptions: [25, 50] },
      ],
      expenseCategories: [
        { id: "cnc_bits", label: "CNC Bits & Blades" },
        { id: "abrasives_solvents", label: "Sandpaper & Solvents" },
        { id: "booth_filters", label: "Booth Filters & PPE" },
        { id: "machine_maint", label: "Machine Maintenance" },
        { id: "forklift_fuel", label: "Forklift / Diesel" },
        { id: "dispatch_freight", label: "Freight & Dispatch" },
      ],
      noteTagChips: [
        { label: "+ Batch Run", badge: "BATCH RUN", prefix: "<strong>[BATCH RUN]</strong> " },
        { label: "+ Machine Hold", badge: "MACHINE HOLD", prefix: "<strong>[MACHINE HOLD]</strong> " },
        { label: "+ Board Shortage", badge: "BOM SHORT", prefix: "<strong>[BOARD SHORTAGE]</strong> " },
        { label: "+ AQL Passed", badge: "AQL PASS", prefix: "<strong>[AQL PASSED]</strong> " },
      ],
      noteSubjectPlaceholder: "e.g. CNC Bay Lot #14 First-Article QC",
      noteBodyPlaceholder: "Enter shift output, machine stops, PU booth temp/RH, or AQL findings...",
      attendanceLocationPlaceholder: "e.g. Factory Bay B — CNC & Edge-Banding",
      quickActionCopy: {
        dprDesc: "Log shift operators, boards processed, booth output & packs",
        defectDesc: "Flag CNC offset, PUR glue line, PU coat, or AQL defects",
        indentDesc: "Requisition MDF sheets, PUR glue, 2K PU coat, or cartons",
        expenseDesc: "Submit router bits, abrasives, filters, or maintenance voucher",
        noteDesc: "Publish shift handovers, machine holds & AQL voice logs",
        drawingsDesc: "Open BOM nesting sheets, cam-boring & CAD files",
      },
    },
    riskFocus: {
      primaryTradeRisk: "CNC nesting bottleneck, spray-booth humidity spikes, or veneer shade mismatch across lots.",
      complianceRisk: "VOC booth emission limits, spark-arrestor checks, and AQL export inspection passes.",
      procurementRisk: "E0 low-emission board imports and custom matched ABS edge-band minimum order lead times.",
    },
  },

  // ───────────────────────────────────────────────────────────────────────────
  // 5. MEP ENGINEERING & CONTRACTING
  // ───────────────────────────────────────────────────────────────────────────
  mep: {
    domainKey: "mep",
    projectTypes: ["Commercial MEP Turnkey", "Chiller & HVAC Plant", "HT/LT Substation", "Hospital / Cleanroom MEP", "Fire & Life Safety"],
    phases: ["Load Calc & BIM Clash", "Long-Lead Procurement", "HT/LT Electrical", "Chiller & HVAC", "Plumbing & Fire", "TAB & Statutory NOC"],
    taskTemplates: [
      {
        name: "Commercial & High-Rise MEP Turnkey Package",
        description: "Integrated Mechanical, Electrical, Plumbing & Fire Protection installation with BIM clash sign-off and TAB commissioning.",
        projectType: "Commercial MEP Turnkey",
        isDefault: true,
        items: [
          { phase: "Load Calc & BIM Clash", title: "Electrical demand load, heat-load & hydraulic calc freeze", priority: "high", estimatedDays: 5 },
          { phase: "Load Calc & BIM Clash", title: "Navisworks composite MEP clash detection & builder's work sleeves", priority: "high", estimatedDays: 7 },
          { phase: "Long-Lead Procurement", title: "PO & factory witness test — Chillers, Transformers & DG Sets", priority: "high", estimatedDays: 30 },
          { phase: "HT/LT Electrical", title: "Transformer, 11kV VCB, PCC & APFC panel installation", priority: "high", estimatedDays: 14 },
          { phase: "HT/LT Electrical", title: "Rising busduct, perforated cable trays & armoured XLPE laying", priority: "high", estimatedDays: 14 },
          { phase: "Chiller & HVAC", title: "Chiller skid, primary/secondary pumps & VFD panel erection", priority: "high", estimatedDays: 14 },
          { phase: "Chiller & HVAC", title: "AHU/FCU hanging, GI insulated ducting & chiller water piping", priority: "high", estimatedDays: 16 },
          { phase: "Plumbing & Fire", title: "Fire pump house (Main/Jockey/Diesel) & sprinkler headers", priority: "high", estimatedDays: 14 },
          { phase: "Plumbing & Fire", title: "Hydro-pneumatic domestic boosters, WTP/STP & drainage stacks", priority: "medium", estimatedDays: 14 },
          { phase: "TAB & Statutory NOC", title: "SMACNA duct leakage, 1.5x pipe hydro-test & Megger IR >1000MΩ", priority: "high", estimatedDays: 7 },
          { phase: "TAB & Statutory NOC", title: "TAB air/water balancing, BMS loop check & Chief Fire/CEIG NOC", priority: "high", estimatedDays: 7 },
        ],
      },
      {
        name: "Hospital / Cleanroom HVAC & Medical Gas Retrofit",
        description: "ISO-class cleanroom AHUs, HEPA plenums, differential pressure cascades, and medical copper gas lines.",
        projectType: "Hospital / Cleanroom MEP",
        isDefault: false,
        items: [
          { phase: "Load Calc & BIM Clash", title: "Air-change (ACH) & positive/negative pressure cascade matrix", priority: "high", estimatedDays: 6 },
          { phase: "Chiller & HVAC", title: "Double-skin hygienic AHU & terminal HEPA box erection", priority: "high", estimatedDays: 14 },
          { phase: "Plumbing & Fire", title: "Nitrogen-purged medical copper brazing & vacuum manifold", priority: "high", estimatedDays: 12 },
          { phase: "TAB & Statutory NOC", title: "DOP aerosol HEPA integrity & particle count validation", priority: "high", estimatedDays: 5 },
        ],
      },
    ],
    cpmSchedule: {
      complianceBadge: "ASHRAE / NFPA / IEC MEP Compliant",
      trades: ["Engineering", "Procurement", "Electrical", "HVAC", "Fire Fighting", "Plumbing", "Commissioning"],
      tasks: [
        { wbsCode: "1.1", name: "Heat Load, Single-Line Diagram & BIM Clash Sign-Off", trade: "Engineering", durationDays: 7, startOffsetDays: -34, progressPercent: "100.00", predIndices: [], isCritical: true, status: "completed" },
        { wbsCode: "1.2", name: "Chiller, 11kV Transformer & Fire Pump Delivery", trade: "Procurement", durationDays: 15, startOffsetDays: -27, progressPercent: "100.00", predIndices: [0], isCritical: true, status: "completed" },
        { wbsCode: "2.1", name: "Main PCC, Busduct Risers & Heavy Cable Trays", trade: "Electrical", durationDays: 12, startOffsetDays: -12, progressPercent: "90.00", predIndices: [1], isCritical: true, status: "in_progress" },
        { wbsCode: "2.2", name: "Fire Pump House Headers & Wet Riser Mains", trade: "Fire Fighting", durationDays: 10, startOffsetDays: -12, progressPercent: "70.00", predIndices: [1], isCritical: false, status: "in_progress" },
        { wbsCode: "3.1", name: "Chiller Plant, AHU Erection & Chilled Water Insulation", trade: "HVAC", durationDays: 14, startOffsetDays: 0, progressPercent: "25.00", predIndices: [2], isCritical: true, status: "in_progress" },
        { wbsCode: "3.2", name: "Hydro-Pneumatic Boosters & BMS/DDC Interlocking", trade: "Plumbing", durationDays: 8, startOffsetDays: 0, progressPercent: "15.00", predIndices: [3], isCritical: false, status: "in_progress" },
        { wbsCode: "4.1", name: "TAB Balancing, Megger IR Test & Statutory CEIG/Fire NOC", trade: "Commissioning", durationDays: 8, startOffsetDays: 14, progressPercent: "0.00", predIndices: [4, 5], isCritical: true, status: "not_started" },
      ],
    },
    bimSpace: {
      modelTitle: "MEP Plant Room & Main Service Riser — Isometric Coordination",
      badgeLabel: "MEP BIM Coordination",
      levelLabel: "Central Plant, Electrical Vault & Riser Shafts",
      areaUnitLabel: "sqft",
      metricDefinitions: [
        { key: "metric1", label: "Cooling Load", unit: "TR", layerKey: "mepHvac", color: "blue" },
        { key: "metric2", label: "Connected Load", unit: "kW", layerKey: "mepElectrical", color: "amber" },
        { key: "metric3", label: "Fire Flow Rate", unit: "LPM", layerKey: "fireProtection", color: "red" },
        { key: "metric4", label: "BMS I/O Points", unit: "Pts", layerKey: "furniture", color: "purple" },
      ],
      layers: [
        { key: "architectural", label: "Plant Plinths & Louvers" },
        { key: "mepHvac", label: "Chilled Water & GI Ducts" },
        { key: "mepElectrical", label: "HT/LT Busduct & Trays" },
        { key: "fireProtection", label: "Fire Headers & Sprinklers" },
        { key: "furniture", label: "BMS Sensors & Actuators" },
      ],
      zones: [
        { id: "zone-1", name: "Water-Cooled Chiller & Cooling Tower Deck", type: "chiller_plant", x: 4, y: 8, width: 44, height: 38, areaSqft: 1450, finishSpec: "2x250 TR Screw Chillers, Inertia Plinths, Motorized Butterfly Valves", telemetry: { metric1: 500, metric2: 420, metric3: 0, metric4: 64 }, mep: { hvacTr: 500, lightsCount: 420, sprinklersCount: 0, smokeDetectors: 64 }, progressThresholdVerified: 80, progressThresholdInProgress: 30 },
        { id: "zone-2", name: "11kV Transformer, PCC & APFC Panel Room", type: "ht_lt_room", x: 52, y: 8, width: 44, height: 38, areaSqft: 980, finishSpec: "1600kVA Dry-Type Cast Resin Transformer, IP54 PCC, Sand Buckets", telemetry: { metric1: 12, metric2: 1450, metric3: 0, metric4: 48 }, mep: { hvacTr: 12, lightsCount: 1450, sprinklersCount: 0, smokeDetectors: 48 }, progressThresholdVerified: 85, progressThresholdInProgress: 35 },
        { id: "zone-3", name: "Variable-Flow AHU & VFD Control Bay", type: "ahu_bay", x: 4, y: 50, width: 32, height: 44, areaSqft: 640, finishSpec: "Double-Skin 50mm PUF AHU, VFD Drives, Canvas Connectors, Acoustic Lining", telemetry: { metric1: 120, metric2: 45, metric3: 450, metric4: 32 }, mep: { hvacTr: 120, lightsCount: 45, sprinklersCount: 450, smokeDetectors: 32 }, progressThresholdVerified: 70, progressThresholdInProgress: 25 },
        { id: "zone-4", name: "Main Electric, Diesel & Jockey Fire Pump Room", type: "fire_pump_room", x: 40, y: 50, width: 30, height: 44, areaSqft: 720, finishSpec: "NFPA-20 UL/FM Pumps, 2850 LPM Main & Diesel Standby, Auto Pressure Switch", telemetry: { metric1: 4, metric2: 110, metric3: 2850, metric4: 26 }, mep: { hvacTr: 4, lightsCount: 110, sprinklersCount: 2850, smokeDetectors: 26 }, progressThresholdVerified: 80, progressThresholdInProgress: 35 },
        { id: "zone-5", name: "PHE Hydro-Pneumatic & WTP Filtration Skid", type: "phe_plant", x: 74, y: 50, width: 22, height: 22, areaSqft: 420, finishSpec: "SS316 Triplex Booster Pumps, PSF/ACF Vessels & UV Disinfection", telemetry: { metric1: 0, metric2: 32, metric3: 320, metric4: 18 }, mep: { hvacTr: 0, lightsCount: 32, sprinklersCount: 320, smokeDetectors: 18 }, progressThresholdVerified: 75, progressThresholdInProgress: 30 },
        { id: "zone-6", name: "Central BMS & Fire Command Control Room", type: "bms_ctrl", x: 74, y: 74, width: 22, height: 20, areaSqft: 310, finishSpec: "BACnet IP Server Rack, Repeater Fire Panel, Dual UPS Redundancy", telemetry: { metric1: 6, metric2: 18, metric3: 0, metric4: 180 }, mep: { hvacTr: 6, lightsCount: 18, sprinklersCount: 0, smokeDetectors: 180 }, progressThresholdVerified: 90, progressThresholdInProgress: 40 },
      ],
    },
    boqTakeoff: {
      categoryLabel: "MEP Engineering Services BOQ",
      defaultSpaceType: "mep_plant_distribution",
      defaultPromptPrefix: "Chiller/VRV HVAC, HT/LT Electrical, Fire Suppression & Plumbing BOQ",
      items: [
        { itemCode: "MEP-HVAC-01", trade: "HVAC Plant & Ducting", description: "VRV / Chilled Water FCU + factory-fabricated 22G/24G GI ducting with nitrile insulation", unit: "TR", qtyFactor: 1 / 150, minQty: 4, unitRate: 64000 },
        { itemCode: "MEP-ELEC-01", trade: "HT/LT Electrical", description: "Armoured XLPE aluminium/copper mains, rising busduct, DBs & dual earth pits", unit: "kW", qtyFactor: 0.012, minQty: 25, unitRate: 11500 },
        { itemCode: "MEP-FIRE-01", trade: "Fire Suppression", description: "Schedule-40 MS black steel wet risers, UL upright/pendant sprinklers & addressable FAS", unit: "sqft", qtyFactor: 1.0, unitRate: 195 },
        { itemCode: "MEP-PHE-01", trade: "Plumbing & Hydro", description: "CPVC/PPR pressure water lines, SWR silent drainage & hydro-pneumatic booster valves", unit: "sqft", qtyFactor: 0.65, unitRate: 140 },
        { itemCode: "MEP-BMS-01", trade: "BMS & TAB", description: "DDC controllers, motorized dampers, BTU meters & third-party TAB certification", unit: "pts", qtyFactor: 0.015, minQty: 20, unitRate: 4800 },
      ],
    },
    itpTemplates: [
      { trade: "HVAC", title: "SMACNA Class-3 Duct Leakage & Chilled Pipe Hydro-Test", stage: "execution", isHoldPoint: true, checkItems: [{ item: "Duct pressure test witnessed within SMACNA Class-3 leakage limit", pass: false }, { item: "Chilled water pipes pressurized to 1.5x working pressure for 24h", pass: false }, { item: "Closed-cell elastomeric insulation vapor-sealed at hangers", pass: false }] },
      { trade: "Electrical", title: "Megger IR Test, Earth Grid & Torque Verification", stage: "qc", isHoldPoint: true, checkItems: [{ item: "Phase-to-earth & phase-to-phase IR > 1000 MΩ", pass: false }, { item: "Earth pit grid resistance < 1.0 Ohm verified on calibrated tester", pass: false }, { item: "Busbar joints torqued and marked with torque lacquer", pass: false }] },
      { trade: "Fire Fighting", title: "Fire Pump Auto-Start & Sprinkler Zone Flow Witness", stage: "handover", isHoldPoint: true, checkItems: [{ item: "Jockey, Main Electric & Diesel Backup auto-cut-in pressure verified", pass: false }, { item: "Inspectors test valve flow switch triggers FACP within 60s", pass: false }] },
    ],
    fieldOps: {
      defaultReporterRole: "MEP Site Engineer",
      helperRoleDesc: "Pipe Insulation, Cable Pulling, Core Sleeve Sealing",
      machineryPlaceholder: "Other test rigs, vacuum pumps, or cranes...",
      delayPlaceholder: "Builder's work sleeve pending, chiller delivery hold, or shutdown permit...",
      workExecutedPlaceholder: "Log chilled water brazing, GI duct erection, HT/LT cable laying, sprinkler headers, and test readings...",
      defectCategories: [
        { id: "hvac_ducting", label: "HVAC & Ducts" },
        { id: "electrical_panels", label: "HT/LT Electrical" },
        { id: "fire_protection", label: "Fire & Sprinkler" },
        { id: "plumbing_hydro", label: "PHE & Hydro" },
        { id: "bms_controls", label: "BMS Controls" },
        { id: "safety", label: "LOTO & Safety" },
      ],
      defectChips: [
        { text: "Duct Air Leakage at Flange", cat: "hvac_ducting", pri: "high" },
        { text: "Pipe Hydro Pressure Drop", cat: "fire_protection", pri: "critical" },
        { text: "Megger IR Below Threshold", cat: "electrical_panels", pri: "critical" },
        { text: "Fire Damper Not Interlocked", cat: "bms_controls", pri: "critical" },
        { text: "Damaged Vapor Barrier Insulation", cat: "hvac_ducting", pri: "medium" },
        { text: "Panel Torque / Cable Gland Missing", cat: "electrical_panels", pri: "high" },
      ],
      defectPlaceholder: "Riser/Plant room, pressure/Megger gauge value & rectification note...",
      quickMaterials: [
        { name: "22G GI Ducting Sheets", defaultQty: 40, unit: "Sheets", icon: "🌬️", quickOptions: [20, 40] },
        { name: "Nitrile Thermal Insulation", defaultQty: 30, unit: "Rolls", icon: "🧊", quickOptions: [15, 30] },
        { name: "XLPE Armoured Cable", defaultQty: 200, unit: "Mtr", icon: "⚡", quickOptions: [100, 200] },
        { name: "Sch-40 MS Fire Pipe 50mm", defaultQty: 30, unit: "Lengths", icon: "🔥", quickOptions: [15, 30] },
        { name: "CPVC Pipe SDR-11 25mm", defaultQty: 40, unit: "Lengths", icon: "🚿", quickOptions: [20, 40] },
        { name: "Silver Brazing & Nitrogen", defaultQty: 10, unit: "Boxes", icon: "🔧", quickOptions: [5, 10] },
      ],
      expenseCategories: [
        { id: "brazing_gas", label: "Nitrogen & Brazing Gas" },
        { id: "lugs_glands", label: "Glands, Lugs & Clamps" },
        { id: "test_kits", label: "Calibration & Test Kits" },
        { id: "rigging", label: "Crane / Rigging Shift" },
        { id: "transport", label: "Transport & Freight" },
        { id: "tool_repair", label: "Tool Repair" },
      ],
      noteTagChips: [
        { label: "+ Service Tested", badge: "TESTED", prefix: "<strong>[TESTED]</strong> " },
        { label: "+ Clash / RFI", badge: "CLASH", prefix: "<strong>[MEP CLASH]</strong> " },
        { label: "+ LOTO / Permit", badge: "LOTO", prefix: "<strong>[SHUTDOWN PERMIT]</strong> " },
        { label: "+ Witness Ready", badge: "WITNESS", prefix: "<strong>[READY FOR WITNESS]</strong> " },
      ],
      noteSubjectPlaceholder: "e.g. Chiller Plant Hydrostatic 1.5x Hold Log",
      noteBodyPlaceholder: "Log Megger IR readings, TAB airflows, brazing joints, or shaft clearances...",
      attendanceLocationPlaceholder: "e.g. Basement Chiller Plant / HT Vault",
      quickActionCopy: {
        dprDesc: "Log HVAC, electrical, fire & plumbing crew + test progress",
        defectDesc: "Flag duct leaks, hydro pressure drops, Megger/BMS faults",
        indentDesc: "Request GI sheets, nitrile insulation, XLPE cable, or valves",
        expenseDesc: "Submit nitrogen gas, lugs/glands, rigging, or test voucher",
        noteDesc: "Publish plant-room test logs, clashes & voice checklists",
        drawingsDesc: "Open Navisworks composite MEP & SLD schematics",
      },
    },
    riskFocus: {
      primaryTradeRisk: "Ceiling service elevation clashes and delayed builder's work wall/slab sleeves.",
      complianceRisk: "CEIG electrical inspectorate, Fire NOC pressure witness, and TAB sign-offs.",
      procurementRisk: "12–16 week manufacturing lead time for Chillers, Transformers, and UL/FM Fire Pumps.",
    },
  },

  // ───────────────────────────────────────────────────────────────────────────
  // 6. PROJECT MANAGEMENT CONSULTANCY & AUDITS
  // ───────────────────────────────────────────────────────────────────────────
  pmc_engineering: {
    domainKey: "pmc_engineering",
    projectTypes: ["Owner's Engineer PMC", "Technical Due Diligence", "QA/QC & EHS Audit", "Cost & Claim Advisory"],
    phases: ["PMO Charter & Baseline", "Tender & Contractor Award", "Design Peer Review", "QA/QC & EVM Witness", "IPC Verification", "Closeout & DLP Audit"],
    taskTemplates: [
      {
        name: "Owner's Engineer — End-to-End PMC Governance",
        description: "Client-side project management covering baseline scheduling, tender evaluation, IPC verification, and quality hold-point governance.",
        projectType: "Owner's Engineer PMC",
        isDefault: true,
        items: [
          { phase: "PMO Charter & Baseline", title: "Establish Project Execution Plan (PEP), RACI & risk register", priority: "high", estimatedDays: 5 },
          { phase: "PMO Charter & Baseline", title: "Audit master WBS, critical path baseline & cashflow S-curve", priority: "high", estimatedDays: 7 },
          { phase: "Tender & Contractor Award", title: "Scrutinize GFC BOQ quantities, pre-bid queries & bid leveling", priority: "high", estimatedDays: 10 },
          { phase: "Tender & Contractor Award", title: "Negotiate SLA milestones, liquidated damages & LoA award", priority: "high", estimatedDays: 5 },
          { phase: "Design Peer Review", title: "Coordinate RFI turnaround SLA & structural/MEP peer sign-offs", priority: "high", estimatedDays: 14 },
          { phase: "QA/QC & EVM Witness", title: "Enforce contractor ITP hold-point witnessing & third-party lab cube tests", priority: "high", estimatedDays: 30 },
          { phase: "QA/QC & EVM Witness", title: "Weekly EHS safety walk, scaffold tagging & PTW compliance audit", priority: "high", estimatedDays: 7 },
          { phase: "IPC Verification", title: "Joint measurement book (MB) check & IPC interim bill certification", priority: "high", estimatedDays: 7 },
          { phase: "Closeout & DLP Audit", title: "Compile consolidated snag register, statutory OC & DLP bank guarantees", priority: "high", estimatedDays: 10 },
        ],
      },
      {
        name: "Technical Due Diligence & Quality Audit",
        description: "Rapid asset condition, structural NDT, MEP performance, and cost-to-complete audit.",
        projectType: "Technical Due Diligence",
        isDefault: false,
        items: [
          { phase: "PMO Charter & Baseline", title: "Statutory approvals, structural stability & FSI compliance check", priority: "high", estimatedDays: 4 },
          { phase: "QA/QC & EVM Witness", title: "Ultrasonic pulse velocity, rebound hammer & core NDT testing", priority: "high", estimatedDays: 7 },
          { phase: "QA/QC & EVM Witness", title: "Thermography electrical panel scan & chiller COP benchmark", priority: "medium", estimatedDays: 4 },
          { phase: "Closeout & DLP Audit", title: "Balance CapEx valuation & remedial CAPA roadmap report", priority: "high", estimatedDays: 5 },
        ],
      },
    ],
    cpmSchedule: {
      complianceBadge: "PMI PMBOK / ISO 21502 PMO Standard",
      trades: ["PMO Setup", "Contracts", "Design Audit", "QA/QC Audit", "Cost Control", "EHS Audit", "Handover Audit"],
      tasks: [
        { wbsCode: "1.1", name: "Project Charter, Baseline Schedule & Risk Matrix Sign-Off", trade: "PMO Setup", durationDays: 7, startOffsetDays: -30, progressPercent: "100.00", predIndices: [], isCritical: true, status: "completed" },
        { wbsCode: "1.2", name: "Tender Bid Leveling & Main Contractor LoA Execution", trade: "Contracts", durationDays: 10, startOffsetDays: -23, progressPercent: "100.00", predIndices: [0], isCritical: true, status: "completed" },
        { wbsCode: "2.1", name: "GFC Design Peer Review & Contractor RFI Closure", trade: "Design Audit", durationDays: 9, startOffsetDays: -13, progressPercent: "90.00", predIndices: [1], isCritical: false, status: "in_progress" },
        { wbsCode: "2.2", name: "Stage-Gate Structural & MEP Hold-Point Witness Audits", trade: "QA/QC Audit", durationDays: 18, startOffsetDays: -13, progressPercent: "55.00", predIndices: [1], isCritical: true, status: "in_progress" },
        { wbsCode: "3.1", name: "Monthly EVM S-Curve Variance & IPC Bill Certification", trade: "Cost Control", durationDays: 10, startOffsetDays: -2, progressPercent: "30.00", predIndices: [2], isCritical: false, status: "in_progress" },
        { wbsCode: "3.2", name: "EHS Safety Gate Review & Statutory Fire Compliance Check", trade: "EHS Audit", durationDays: 6, startOffsetDays: 5, progressPercent: "0.00", predIndices: [3], isCritical: true, status: "not_started" },
        { wbsCode: "4.1", name: "Independent Snag Closure, As-Built & DLP Closeout Report", trade: "Handover Audit", durationDays: 8, startOffsetDays: 11, progressPercent: "0.00", predIndices: [4, 5], isCritical: true, status: "not_started" },
      ],
    },
    bimSpace: {
      modelTitle: "PMC Quality Gate & Risk Audit Matrix — Multi-Zone Inspection Twin",
      badgeLabel: "PMO Audit Matrix",
      levelLabel: "Hold-Point Governance & NCR Density Sectors",
      areaUnitLabel: "sqft",
      metricDefinitions: [
        { key: "metric1", label: "Audit Score", unit: "%", layerKey: "architectural", color: "blue" },
        { key: "metric2", label: "Pending RFIs", unit: "RFIs", layerKey: "mepElectrical", color: "amber" },
        { key: "metric3", label: "Open NCRs", unit: "NCRs", layerKey: "fireProtection", color: "red" },
        { key: "metric4", label: "Hold Points", unit: "Gates", layerKey: "furniture", color: "purple" },
      ],
      layers: [
        { key: "architectural", label: "Hold-Point Audit Zones" },
        { key: "mepHvac", label: "MEP Witness Sectors" },
        { key: "mepElectrical", label: "RFI & Drawing Holds" },
        { key: "fireProtection", label: "Safety & NCR Hotspots" },
        { key: "furniture", label: "IPC & Handover Sign-Off" },
      ],
      zones: [
        { id: "zone-1", name: "Structural Core & Lab Cube Audit Zone", type: "struct_audit", x: 4, y: 8, width: 30, height: 42, areaSqft: 1200, finishSpec: "Third-Party Concrete Core NDT, Rebar Pull-Out & Pour Card Hold Points", telemetry: { metric1: 96, metric2: 2, metric3: 1, metric4: 6 }, mep: { hvacTr: 96, lightsCount: 2, sprinklersCount: 1, smokeDetectors: 6 }, progressThresholdVerified: 80, progressThresholdInProgress: 30 },
        { id: "zone-2", name: "Envelope Glazing & Water-Tightness Sector", type: "envelope_audit", x: 38, y: 8, width: 28, height: 42, areaSqft: 950, finishSpec: "Hose-Test ASTM E1105 Curtain Wall Witness & Sealant Adhesion Audit", telemetry: { metric1: 91, metric2: 3, metric3: 2, metric4: 4 }, mep: { hvacTr: 91, lightsCount: 3, sprinklersCount: 2, smokeDetectors: 4 }, progressThresholdVerified: 75, progressThresholdInProgress: 25 },
        { id: "zone-3", name: "MEP Plant Commissioning Witness Bay", type: "mep_witness", x: 70, y: 8, width: 26, height: 42, areaSqft: 880, finishSpec: "TAB Balancing Witness, Chiller Performance & Megger Sign-Off Records", telemetry: { metric1: 94, metric2: 1, metric3: 0, metric4: 5 }, mep: { hvacTr: 94, lightsCount: 1, sprinklersCount: 0, smokeDetectors: 5 }, progressThresholdVerified: 75, progressThresholdInProgress: 30 },
        { id: "zone-4", name: "High-Risk EHS Scaffolding & PTW Perimeter", type: "safety_perim", x: 4, y: 54, width: 30, height: 40, areaSqft: 1100, finishSpec: "Height Work Permit, Scaffolding Green-Tag & Lifeline Inspection Grid", telemetry: { metric1: 98, metric2: 0, metric3: 0, metric4: 8 }, mep: { hvacTr: 98, lightsCount: 0, sprinklersCount: 0, smokeDetectors: 8 }, progressThresholdVerified: 85, progressThresholdInProgress: 40 },
        { id: "zone-5", name: "Measured BOQ & IPC Billing Verification", type: "cost_ipc", x: 38, y: 54, width: 28, height: 40, areaSqft: 1400, finishSpec: "Joint Measurement Cross-Check Against Approved GFC Drawings & BOQ", telemetry: { metric1: 95, metric2: 2, metric3: 1, metric4: 3 }, mep: { hvacTr: 95, lightsCount: 2, sprinklersCount: 1, smokeDetectors: 3 }, progressThresholdVerified: 80, progressThresholdInProgress: 35 },
        { id: "zone-6", name: "Client Snag Closure & OC Handover Sector", type: "handover_sector", x: 70, y: 54, width: 26, height: 40, areaSqft: 820, finishSpec: "As-Built Verification, O&M Dossier Completeness & DLP BG Escrow", telemetry: { metric1: 92, metric2: 1, metric3: 1, metric4: 4 }, mep: { hvacTr: 92, lightsCount: 1, sprinklersCount: 1, smokeDetectors: 4 }, progressThresholdVerified: 90, progressThresholdInProgress: 45 },
      ],
    },
    boqTakeoff: {
      categoryLabel: "PMC Consultancy & Technical Audit Scope",
      defaultSpaceType: "pmc_supervision_audit",
      defaultPromptPrefix: "Owner's Engineer PMC Retainer, NDT Lab Tests & Commissioning Audit Estimate",
      items: [
        { itemCode: "PMC-ENG-01", trade: "Site PMO Deployment", description: "Resident Construction Manager + QA/QC + MEP Engineer monthly supervision retainer", unit: "man-months", qtyFactor: 0.004, minQty: 6, unitRate: 185000 },
        { itemCode: "PMC-QS-01", trade: "QS & Cost Control", description: "BOQ validation, joint Measurement Book audits & IPC billing certification", unit: "sqft", qtyFactor: 1.0, unitRate: 28 },
        { itemCode: "PMC-NDT-01", trade: "Third-Party NDT & Labs", description: "Concrete cube crushing, UPV ultrasonic, rebar scanning & steel tensile tests", unit: "tests", qtyFactor: 0.008, minQty: 15, unitRate: 4500 },
        { itemCode: "PMC-EHS-01", trade: "Safety & Commissioning", description: "Monthly ISO 45001 EHS audits, thermal imaging & witness TAB sign-off", unit: "audits", qtyFactor: 0.003, minQty: 6, unitRate: 22000 },
      ],
    },
    itpTemplates: [
      { trade: "QA/QC Audit", title: "Independent Consultant Hold-Point Sign-Off", stage: "execution", isHoldPoint: true, checkItems: [{ item: "Contractor internal checklist cleared prior to consultant call", pass: false }, { item: "Latest stamped GFC revision available at inspection point", pass: false }, { item: "Third-party lab compliance certificates attached", pass: false }] },
      { trade: "Cost Control", title: "IPC & Joint Measurement Certification Audit", stage: "qc", isHoldPoint: true, checkItems: [{ item: "Physical work verified against signed MB sheets", pass: false }, { item: "Statutory retention & advance recovery math reconciled", pass: false }] },
    ],
    fieldOps: {
      defaultReporterRole: "Resident PMC Engineer",
      helperRoleDesc: "Cube Logging, Audit Documentation, Witness Tracking",
      machineryPlaceholder: "Other NDT scanners, survey or thermal meters...",
      delayPlaceholder: "Contractor mobilization gap, RFI reply overdue, or safety hold...",
      workExecutedPlaceholder: "Record contractor deployed strength vs plan, hold-points witnessed, joint MB checks & EHS audits...",
      defectCategories: [
        { id: "structural_qa", label: "Structural QA" },
        { id: "mep_witness", label: "MEP Witness" },
        { id: "ehs_safety", label: "EHS Safety" },
        { id: "documentation_rfi", label: "GFC / RFI" },
        { id: "cost_mb_audit", label: "MB / IPC Audit" },
        { id: "handover", label: "Handover Gate" },
      ],
      defectChips: [
        { text: "Concreting Without Pour Card", cat: "structural_qa", pri: "critical" },
        { text: "Missing Work-at-Height Permit", cat: "ehs_safety", pri: "critical" },
        { text: "Deviation From Stamped GFC", cat: "documentation_rfi", pri: "high" },
        { text: "Contractor NCR Unresolved", cat: "mep_witness", pri: "high" },
        { text: "MB Quantity Mismatch", cat: "cost_mb_audit", pri: "medium" },
        { text: "Calibrated Test Gauge Expired", cat: "structural_qa", pri: "medium" },
      ],
      defectPlaceholder: "Package/contractor name, non-conformance clause & CAPA deadline...",
      quickMaterials: [
        { name: "NDT Ultrasonic Couplant", defaultQty: 5, unit: "Litres", icon: "🔬", quickOptions: [2, 5] },
        { name: "Auditor PPE Visitor Kits", defaultQty: 10, unit: "Sets", icon: "🦺", quickOptions: [5, 10] },
        { name: "Core Sample Storage Bags", defaultQty: 25, unit: "Bags", icon: "🧪", quickOptions: [25, 50] },
        { name: "Red/Green Scaffold Tags", defaultQty: 100, unit: "Tags", icon: "🏷️", quickOptions: [50, 100] },
        { name: "Stamped GFC Print Sets", defaultQty: 5, unit: "Sets", icon: "📐", quickOptions: [3, 5] },
        { name: "Gauge Calibration Stickers", defaultQty: 50, unit: "Pcs", icon: "✅", quickOptions: [25, 50] },
      ],
      expenseCategories: [
        { id: "lab_testing", label: "3rd-Party Lab Testing" },
        { id: "printing", label: "GFC Drawing Prints" },
        { id: "conveyance", label: "Audit Travel / Mileage" },
        { id: "ppe_gear", label: "PPE & Safety Gear" },
        { id: "calibration", label: "Calibration Fees" },
        { id: "pmo_admin", label: "PMO Field Office" },
      ],
      noteTagChips: [
        { label: "+ Audit Obs", badge: "AUDIT OBS", prefix: "<strong>[AUDIT OBSERVATION]</strong> " },
        { label: "+ Hold Point Stop", badge: "HOLD STOP", prefix: "<strong>[HOLD-POINT STOP]</strong> " },
        { label: "+ EHS Violation", badge: "EHS ALERT", prefix: "<strong>[EHS VIOLATION]</strong> " },
        { label: "+ Witness Cleared", badge: "CLEARED", prefix: "<strong>[WITNESS CLEARED]</strong> " },
      ],
      noteSubjectPlaceholder: "e.g. Contractor NCR #12 Follow-Up Witness",
      noteBodyPlaceholder: "Record witness audit remarks, contractor SLA gaps, or IPC verifications...",
      attendanceLocationPlaceholder: "e.g. PMC Site Office / Audit Sector B",
      quickActionCopy: {
        dprDesc: "Verify contractor workforce audit, hold-points & site evidence",
        defectDesc: "Issue NCR / non-compliance notice with photo evidence",
        indentDesc: "Request lab test kits, PPE, or stamped GFC print sets",
        expenseDesc: "Submit third-party lab, printing, or audit travel voucher",
        noteDesc: "Publish PMC audit notes, RFI escalations & voice memos",
        drawingsDesc: "Open stamped GFC drawings & redline audit pins",
      },
    },
    riskFocus: {
      primaryTradeRisk: "Contractor schedule slippage masked by optimistic physical progress claims.",
      complianceRisk: "Unresolved NCR hold points being concreted or covered up prior to witness sign-off.",
      procurementRisk: "Long-lead GFC drawing RFI bottlenecks impacting contractor mobilization claims.",
    },
  },

  // ───────────────────────────────────────────────────────────────────────────
  // 7. RENEWABLE ENERGY & SOLAR EPC
  // ───────────────────────────────────────────────────────────────────────────
  renewable_epc: {
    domainKey: "renewable_epc",
    projectTypes: ["Utility Ground-Mount Solar", "C&I Rooftop + BESS", "Hybrid Wind-Solar Pooling", "EV Charging Microgrid"],
    phases: ["PVsyst & Geotech", "Civil & MMS Tracker", "PV Mounting & DC", "Inverter & Substation", "SCADA & Grid Sync"],
    taskTemplates: [
      {
        name: "Utility-Scale Solar PV + Pooling Substation EPC",
        description: "End-to-end solar EPC covering PVsyst yield study, pile foundations, HDG MMS, 1500V DC stringing, IDT pooling, and CEIG grid sync.",
        projectType: "Utility Ground-Mount Solar",
        isDefault: true,
        items: [
          { phase: "PVsyst & Geotech", title: "Topographic drone contour, soil resistivity & PVsyst yield report", priority: "high", estimatedDays: 7 },
          { phase: "PVsyst & Geotech", title: "1500V DC/AC single-line diagram & structural wind-load MMS sign-off", priority: "high", estimatedDays: 10 },
          { phase: "Civil & MMS Tracker", title: "Boundary fencing, haul roads & pile foundation augering/casting", priority: "high", estimatedDays: 18 },
          { phase: "Civil & MMS Tracker", title: "Hot-dip galvanized MMS purlin, rafter & single-axis tracker erection", priority: "high", estimatedDays: 16 },
          { phase: "PV Mounting & DC", title: "580Wp TOPCon bifacial PV module torquing & grounding jumpers", priority: "high", estimatedDays: 16 },
          { phase: "PV Mounting & DC", title: "Trenching, 1500V DC solar cable stringing & SMB combiner termination", priority: "high", estimatedDays: 14 },
          { phase: "Inverter & Substation", title: "Central inverter skid & Inverter Duty Transformer (IDT) plinth setup", priority: "high", estimatedDays: 12 },
          { phase: "Inverter & Substation", title: "33kV HT XLPE pooling cables, VCB switchgear & ABT metering bay", priority: "high", estimatedDays: 12 },
          { phase: "SCADA & Grid Sync", title: "Weather mast pyranometer, RS485/fiber SCADA & chemical earthing grid", priority: "medium", estimatedDays: 7 },
          { phase: "SCADA & Grid Sync", title: "IV-curve check, IR/Megger, CEIG statutory inspection & grid sync", priority: "high", estimatedDays: 6 },
        ],
      },
      {
        name: "C&I Rooftop Solar + LFP BESS Hybrid",
        description: "Industrial shed non-penetrating standing-seam solar array paired with Lithium-LFP battery storage.",
        projectType: "C&I Rooftop + BESS",
        isDefault: false,
        items: [
          { phase: "PVsyst & Geotech", title: "Shed purlin structural adequacy, pull-out & shadow shading study", priority: "high", estimatedDays: 5 },
          { phase: "Civil & MMS Tracker", title: "Anodized aluminium mini-rail / standing-seam clamp installation", priority: "high", estimatedDays: 8 },
          { phase: "PV Mounting & DC", title: "Module mounting, walkway trays, lifeline & DC SPD combiner", priority: "high", estimatedDays: 10 },
          { phase: "Inverter & Substation", title: "Hybrid inverter wall, LFP BESS rack tie-in & DG sync relay", priority: "high", estimatedDays: 7 },
          { phase: "SCADA & Grid Sync", title: "DISCOM net-metering, zero-export test & performance ratio trial", priority: "high", estimatedDays: 5 },
        ],
      },
    ],
    cpmSchedule: {
      complianceBadge: "IEC 62446 / MNRE & CEIG Grid Norms",
      trades: ["Engineering", "Civil & MMS", "Module Install", "DC Electrical", "AC & HV", "Instrumentation", "Grid Sync"],
      tasks: [
        { wbsCode: "1.1", name: "PVsyst Simulation, Geotech Resistivity & Pile Pull-Out Study", trade: "Engineering", durationDays: 7, startOffsetDays: -34, progressPercent: "100.00", predIndices: [], isCritical: true, status: "completed" },
        { wbsCode: "1.2", name: "Auger Piling, Concrete Caps & HDG MMS Table Erection", trade: "Civil & MMS", durationDays: 14, startOffsetDays: -27, progressPercent: "100.00", predIndices: [0], isCritical: true, status: "completed" },
        { wbsCode: "2.1", name: "580Wp TOPCon Bifacial PV Module Mounting & Torqueing", trade: "Module Install", durationDays: 12, startOffsetDays: -13, progressPercent: "80.00", predIndices: [1], isCritical: true, status: "in_progress" },
        { wbsCode: "2.2", name: "1500V DC Trenching, String Cabling & SMB Termination", trade: "DC Electrical", durationDays: 10, startOffsetDays: -13, progressPercent: "65.00", predIndices: [1], isCritical: false, status: "in_progress" },
        { wbsCode: "3.1", name: "Central Inverter Skid, IDT Transformer & 33kV AC Pooling", trade: "AC & HV", durationDays: 10, startOffsetDays: -1, progressPercent: "20.00", predIndices: [2, 3], isCritical: true, status: "in_progress" },
        { wbsCode: "3.2", name: "SCADA Fiber Ring, Weather Station & Earthing Mesh Test", trade: "Instrumentation", durationDays: 6, startOffsetDays: 2, progressPercent: "0.00", predIndices: [3], isCritical: false, status: "not_started" },
        { wbsCode: "4.1", name: "IV-Curve Tracing, CEIG Statutory Approval & Grid Sync", trade: "Grid Sync", durationDays: 6, startOffsetDays: 9, progressPercent: "0.00", predIndices: [4, 5], isCritical: true, status: "not_started" },
      ],
    },
    bimSpace: {
      modelTitle: "Solar PV Generation Block & Pooling Switchyard — Site Layout",
      badgeLabel: "Solar Plant Block Twin",
      levelLabel: "Array Blocks, Inverter Skids, BESS & 33kV Pooling Yard",
      areaUnitLabel: "sqft",
      metricDefinitions: [
        { key: "metric1", label: "Peak Capacity", unit: "kWp", layerKey: "architectural", color: "blue" },
        { key: "metric2", label: "String Voltage", unit: "VDC", layerKey: "mepElectrical", color: "amber" },
        { key: "metric3", label: "Earth Grid", unit: "Ω", layerKey: "fireProtection", color: "purple" },
        { key: "metric4", label: "SCADA Strings", unit: "Nos", layerKey: "furniture", color: "red" },
      ],
      layers: [
        { key: "architectural", label: "PV Arrays & MMS Tables" },
        { key: "mepHvac", label: "BESS Cooling & Containers" },
        { key: "mepElectrical", label: "1500V DC & 33kV AC Cabling" },
        { key: "fireProtection", label: "Lightning & Earth Mesh" },
        { key: "furniture", label: "SCADA & Pyranometer Bus" },
      ],
      zones: [
        { id: "zone-1", name: "Solar Array Block A — East Tracker Strings", type: "pv_array_east", x: 4, y: 8, width: 44, height: 38, areaSqft: 14500, finishSpec: "580Wp TOPCon Bifacial Modules, Single-Axis Tracker, 28 Modules/String", telemetry: { metric1: 1250, metric2: 1440, metric3: 0.65, metric4: 78 }, mep: { hvacTr: 1250, lightsCount: 1440, sprinklersCount: 78, smokeDetectors: 0.65 }, progressThresholdVerified: 80, progressThresholdInProgress: 30 },
        { id: "zone-2", name: "Solar Array Block B — West Fixed-Tilt", type: "pv_array_west", x: 52, y: 8, width: 44, height: 38, areaSqft: 14500, finishSpec: "15° HDG Galvalume Purlins, MC4 Tinned Copper Home-Runs, ESD Grounding", telemetry: { metric1: 1250, metric2: 1435, metric3: 0.72, metric4: 78 }, mep: { hvacTr: 1250, lightsCount: 1435, sprinklersCount: 78, smokeDetectors: 0.72 }, progressThresholdVerified: 75, progressThresholdInProgress: 30 },
        { id: "zone-3", name: "Central Inverter & String Combiner Skid", type: "inverter_skid", x: 4, y: 50, width: 28, height: 42, areaSqft: 680, finishSpec: "2x1250kVA Central Inverters, Type I+II Surge Arresters, Shade Canopy", telemetry: { metric1: 2500, metric2: 1500, metric3: 0.45, metric4: 24 }, mep: { hvacTr: 2500, lightsCount: 1500, sprinklersCount: 24, smokeDetectors: 0.45 }, progressThresholdVerified: 85, progressThresholdInProgress: 35 },
        { id: "zone-4", name: "Lithium-LFP BESS Container & HVAC Bay", type: "bess_container", x: 36, y: 50, width: 28, height: 22, areaSqft: 480, finishSpec: "2MWh LFP Battery Container, Aerosol Fire Suppression & Liquid Chiller", telemetry: { metric1: 2000, metric2: 1320, metric3: 0.5, metric4: 16 }, mep: { hvacTr: 2000, lightsCount: 1320, sprinklersCount: 16, smokeDetectors: 0.5 }, progressThresholdVerified: 80, progressThresholdInProgress: 40 },
        { id: "zone-5", name: "Main Control Room, SCADA & Weather Mast", type: "scada_mcr", x: 36, y: 74, width: 28, height: 18, areaSqft: 390, finishSpec: "Fiber SCADA Server, Class-A Pyranometer, Wind Speed/Module Temp Sensors", telemetry: { metric1: 0, metric2: 230, metric3: 0.4, metric4: 156 }, mep: { hvacTr: 0, lightsCount: 230, sprinklersCount: 156, smokeDetectors: 0.4 }, progressThresholdVerified: 90, progressThresholdInProgress: 45 },
        { id: "zone-6", name: "33kV Pooling Substation & IDT Switchyard", type: "substation_33kv", x: 68, y: 50, width: 28, height: 42, areaSqft: 920, finishSpec: "3.15MVA Inverter Duty Transformer, 33kV VCB, LA, Fence & Gravel Yard", telemetry: { metric1: 3150, metric2: 33000, metric3: 0.35, metric4: 12 }, mep: { hvacTr: 3150, lightsCount: 33000, sprinklersCount: 12, smokeDetectors: 0.35 }, progressThresholdVerified: 85, progressThresholdInProgress: 40 },
      ],
    },
    boqTakeoff: {
      categoryLabel: "Solar PV & Energy Storage EPC BOQ",
      defaultSpaceType: "solar_pv_epc_plant",
      defaultPromptPrefix: "TOPCon Bifacial PV Modules, HDG MMS, 1500V DC Cables, Inverters & Substation BOQ",
      items: [
        { itemCode: "SOL-MOD-01", trade: "PV Modules", description: "580Wp N-Type TOPCon Bifacial Glass-Glass Solar PV Modules (IEC 61215/61730)", unit: "kWp", qtyFactor: 0.01, minQty: 50, unitRate: 18500 },
        { itemCode: "SOL-MMS-01", trade: "MMS & Civil Piling", description: "Hot-dip galvanized C-purlin mounting structure (80 microns) + RCC auger piles", unit: "kWp", qtyFactor: 0.01, minQty: 50, unitRate: 4200 },
        { itemCode: "SOL-INV-01", trade: "Inverters & BESS", description: "1500V Grid-Tie Solar Inverters + AC combiner/protection switchgear", unit: "kW", qtyFactor: 0.009, minQty: 45, unitRate: 5600 },
        { itemCode: "SOL-CAB-01", trade: "DC/AC Cabling & Earth", description: "4/6 sqmm EN 50618 DC Solar Cable, 33kV XLPE AC pooling & chemical earthing pits", unit: "kWp", qtyFactor: 0.01, minQty: 50, unitRate: 3900 },
        { itemCode: "SOL-SCADA-01", trade: "SCADA & Telemetry", description: "Weather monitoring station, pyranometer & PPC grid-export controller", unit: "lot", qtyFactor: 0.0001, minQty: 1, unitRate: 245000 },
      ],
    },
    itpTemplates: [
      { trade: "Civil & MMS", title: "Pile Pull-Out & MMS Torque Verification", stage: "execution", isHoldPoint: true, checkItems: [{ item: "Lateral/uplift pile pull-out load test meets design factor", pass: false }, { item: "Galvanizing DFT thickness verified > 80 microns", pass: false }, { item: "SS304 fasteners torqued and marked per spec", pass: false }] },
      { trade: "DC Electrical", title: "String Polarity, VOC, IV-Curve & Megger Insulation", stage: "qc", isHoldPoint: true, checkItems: [{ item: "Open-circuit string VOC within ±2% of modeled PVsyst expectation", pass: false }, { item: "DC string Megger IR > 40 MΩ with zero ground fault", pass: false }, { item: "Chemical earthing grid resistance < 1.0 Ohm verified", pass: false }] },
      { trade: "Grid Sync", title: "CEIG Statutory & Anti-Islanding Witness Check", stage: "handover", isHoldPoint: true, checkItems: [{ item: "Anti-islanding trip < 2s verified during feeder cutout test", pass: false }, { item: "ABT bidirectional metering sealed & SCADA telemetry live", pass: false }] },
    ],
    fieldOps: {
      defaultReporterRole: "Solar Site Engineer",
      helperRoleDesc: "Module Carrying, Trench Backfill, Earthing Compaction",
      machineryPlaceholder: "Other trenchers, pile drivers, or IV testers...",
      delayPlaceholder: "High wind gust, customs module hold, or DISCOM feeder shutdown...",
      workExecutedPlaceholder: "Log auger piles cast, MMS tables erected, PV modules torqued, DC strings pulled & Megger/VOC checks...",
      defectCategories: [
        { id: "civil_mms", label: "Piling & MMS" },
        { id: "pv_modules", label: "PV Modules" },
        { id: "dc_cabling", label: "1500V DC" },
        { id: "inverters_bess", label: "Inverter & BESS" },
        { id: "earthing_hv", label: "Earthing & 33kV" },
        { id: "scada_ceig", label: "SCADA & CEIG" },
      ],
      defectChips: [
        { text: "Low String VOC / Reverse Polarity", cat: "dc_cabling", pri: "critical" },
        { text: "MC4 Connector Loose / Arc Risk", cat: "dc_cabling", pri: "critical" },
        { text: "MMS Bolt Torque Out of Spec", cat: "civil_mms", pri: "high" },
        { text: "PV Glass Micro-Crack / Hotspot", cat: "pv_modules", pri: "high" },
        { text: "Earth Pit Resistance > 1.0 Ω", cat: "earthing_hv", pri: "critical" },
        { text: "Inverter Comm / RS485 Offline", cat: "scada_ceig", pri: "medium" },
      ],
      defectPlaceholder: "Array block / Inverter Skid ID, string no. & measured VOC/IR...",
      quickMaterials: [
        { name: "4sqmm DC Solar Cable", defaultQty: 500, unit: "Mtr", icon: "☀️", quickOptions: [250, 500, 1000] },
        { name: "MC4 1500V Connectors", defaultQty: 100, unit: "Pairs", icon: "🔌", quickOptions: [50, 100] },
        { name: "HDG Fasteners SS304 M10", defaultQty: 200, unit: "Sets", icon: "🔩", quickOptions: [100, 200] },
        { name: "Chemical Earthing Backfill", defaultQty: 20, unit: "Bags", icon: "⚡", quickOptions: [10, 20] },
        { name: "UV Cable Ties & Warning Tape", defaultQty: 20, unit: "Rolls", icon: "⚠️", quickOptions: [10, 20] },
        { name: "UV Flexible Conduit Pipe", defaultQty: 100, unit: "Mtr", icon: "〰️", quickOptions: [50, 100] },
      ],
      expenseCategories: [
        { id: "solar_consumables", label: "Solar Ties & MC4" },
        { id: "trench_earth", label: "Trenching & Earth Pit" },
        { id: "auger_diesel", label: "Auger / Crane Diesel" },
        { id: "local_transport", label: "Array Site Transport" },
        { id: "calibration_ppe", label: "HV PPE & Calibration" },
        { id: "utility_liaison", label: "CEIG / DISCOM Coord" },
      ],
      noteTagChips: [
        { label: "+ Array Erection", badge: "ARRAY RUN", prefix: "<strong>[ARRAY PROGRESS]</strong> " },
        { label: "+ String Fault", badge: "DC FAULT", prefix: "<strong>[STRING FAULT]</strong> " },
        { label: "+ MMS / Civil Hold", badge: "MMS HOLD", prefix: "<strong>[MMS / PILING HOLD]</strong> " },
        { label: "+ Grid Sync Ready", badge: "CEIG READY", prefix: "<strong>[GRID SYNC READY]</strong> " },
      ],
      noteSubjectPlaceholder: "e.g. Block A String VOC & Earthing Audit",
      noteBodyPlaceholder: "Log string Megger tests, MMS wind torque, inverter alarms, or weather delays...",
      attendanceLocationPlaceholder: "e.g. Solar Block A / 33kV Pooling Yard",
      quickActionCopy: {
        dprDesc: "Log MMS/PV crew, modules torqued, strings pulled & array photos",
        defectDesc: "Flag string VOC faults, MC4 issues, micro-cracks, or earthing",
        indentDesc: "Request DC solar cable, MC4 pairs, SS304 bolts, or earthing fill",
        expenseDesc: "Submit auger diesel, trenching, or HV safety voucher",
        noteDesc: "Publish string test results, SCADA holds & field voice logs",
        drawingsDesc: "Open PV array string layouts & 33kV pooling SLDs",
      },
    },
    riskFocus: {
      primaryTradeRisk: "Monsoon soil trench collapse, wind uplift delays on MMS, and DC string mismatch.",
      complianceRisk: "CEIG electrical inspectorate clearance delays and DISCOM net/gross metering timelines.",
      procurementRisk: "PV module ALMM/customs clearance and Inverter Duty Transformer delivery lead times.",
    },
  },

  // ───────────────────────────────────────────────────────────────────────────
  // 8. RETAIL STORES, FIXTURES & SIGNAGE
  // ───────────────────────────────────────────────────────────────────────────
  retail_fixtures: {
    domainKey: "retail_fixtures",
    projectTypes: ["Flagship Mall Store Rollout", "Brand Kiosk / SIS", "F&B QSR Counter Fitout", "Luxury Showroom Display"],
    phases: ["Mall NOC & Hoarding", "Flooring & Bulkhead", "Storefront & Signage", "Gondola & Cash-Wrap", "POS IT & VM Launch"],
    taskTemplates: [
      {
        name: "28-Day Flagship Mall Store Fast-Track Rollout",
        description: "Rapid retail store launch workflow synchronizing factory fixtures, night-shift mall rules, backlit signage, and VM lighting.",
        projectType: "Flagship Mall Store Rollout",
        isDefault: true,
        items: [
          { phase: "Mall NOC & Hoarding", title: "Mall ops permit, hoarding graphic wrap & night-pass clearance", priority: "high", estimatedDays: 3 },
          { phase: "Mall NOC & Hoarding", title: "As-is laser measurement & mall chilled-water/sprinkler point check", priority: "high", estimatedDays: 2 },
          { phase: "Flooring & Bulkhead", title: "Sub-floor screeding, terrazzo/PU flooring & perimeter bulkhead frame", priority: "high", estimatedDays: 6 },
          { phase: "Flooring & Bulkhead", title: "CRI-95 track lighting busbar, speaker grid & mall fire sprinkler drop", priority: "high", estimatedDays: 5 },
          { phase: "Storefront & Signage", title: "12mm clear laminated shopfront portal & concealed motorized shutter", priority: "high", estimatedDays: 4 },
          { phase: "Storefront & Signage", title: "3D backlit acrylic brand fascia logo & digital window LED screen", priority: "high", estimatedDays: 3 },
          { phase: "Gondola & Cash-Wrap", title: "Perimeter slotted wall bays, SS304 PVD brass racks & trial rooms", priority: "high", estimatedDays: 5 },
          { phase: "Gondola & Cash-Wrap", title: "Corian cash-wrap counter, impulse display & BOH high-density racks", priority: "medium", estimatedDays: 4 },
          { phase: "POS IT & VM Launch", title: "POS LAN/Wi-Fi, EAS anti-theft pedestals & track spotlight aiming", priority: "high", estimatedDays: 3 },
          { phase: "POS IT & VM Launch", title: "Brand Visual Merchandising sign-off, Mall NOC & launch opening", priority: "high", estimatedDays: 2 },
        ],
      },
      {
        name: "Multi-City Brand Kiosk & Shop-in-Shop Deployment",
        description: "Pre-fabricated flat-pack retail island kiosk and perimeter SIS counter rollout.",
        projectType: "Brand Kiosk / SIS",
        isDefault: false,
        items: [
          { phase: "Mall NOC & Hoarding", title: "Mall atrium floor load & power stub verification", priority: "high", estimatedDays: 2 },
          { phase: "Gondola & Cash-Wrap", title: "Factory mock-up sign-off of kiosk plinth, glass showcases & storage", priority: "high", estimatedDays: 6 },
          { phase: "Storefront & Signage", title: "Edge-lit acrylic totems, digital screen bracket & vinyl wraps", priority: "medium", estimatedDays: 3 },
          { phase: "POS IT & VM Launch", title: "Overnight 48-hour on-site bolt-together assembly & launch audit", priority: "high", estimatedDays: 2 },
        ],
      },
    ],
    cpmSchedule: {
      complianceBadge: "Mall Fitout Handbook & NFPA Life Safety",
      trades: ["Permits", "Storefront", "Shell & Lighting", "Factory Millwork", "Fixture Install", "Retail Tech", "Launch"],
      tasks: [
        { wbsCode: "1.1", name: "Mall Operations Permit, Hoarding & Laser Survey", trade: "Permits", durationDays: 3, startOffsetDays: -20, progressPercent: "100.00", predIndices: [], isCritical: true, status: "completed" },
        { wbsCode: "1.2", name: "Shopfront Glass Portal & Motorized Rolling Shutter", trade: "Storefront", durationDays: 5, startOffsetDays: -17, progressPercent: "100.00", predIndices: [0], isCritical: true, status: "completed" },
        { wbsCode: "2.1", name: "Terrazzo Flooring, BOH Partition & CRI-95 Track Grid", trade: "Shell & Lighting", durationDays: 7, startOffsetDays: -12, progressPercent: "85.00", predIndices: [1], isCritical: true, status: "in_progress" },
        { wbsCode: "2.2", name: "Offsite Gondola, Wall-Bay & Cash-Wrap Fabrication", trade: "Factory Millwork", durationDays: 10, startOffsetDays: -17, progressPercent: "90.00", predIndices: [0], isCritical: false, status: "in_progress" },
        { wbsCode: "3.1", name: "Night-Shift Wall-Bays, Gondolas & 3D Backlit Fascia", trade: "Fixture Install", durationDays: 5, startOffsetDays: -5, progressPercent: "25.00", predIndices: [2, 3], isCritical: true, status: "in_progress" },
        { wbsCode: "3.2", name: "POS IT Rack, EAS Security Gates & Spotlight Aiming", trade: "Retail Tech", durationDays: 3, startOffsetDays: 0, progressPercent: "0.00", predIndices: [4], isCritical: true, status: "not_started" },
        { wbsCode: "4.1", name: "Brand Visual Merchandising Sign-Off & Mall Launch NOC", trade: "Launch", durationDays: 2, startOffsetDays: 3, progressPercent: "0.00", predIndices: [5], isCritical: true, status: "not_started" },
      ],
    },
    bimSpace: {
      modelTitle: "Retail Flagship Storefront & Merchandising Fixture Plan",
      badgeLabel: "Retail Rollout Plan",
      levelLabel: "Front-of-House Merchandising, Cash-Wrap & Back-of-House",
      areaUnitLabel: "sqft",
      metricDefinitions: [
        { key: "metric1", label: "Fixture Run", unit: "R.Ft", layerKey: "architectural", color: "blue" },
        { key: "metric2", label: "Track Spots", unit: "CRI95", layerKey: "mepElectrical", color: "amber" },
        { key: "metric3", label: "Sprinklers", unit: "Heads", layerKey: "fireProtection", color: "red" },
        { key: "metric4", label: "POS / EAS", unit: "Drops", layerKey: "furniture", color: "purple" },
      ],
      layers: [
        { key: "architectural", label: "Wall Bays & Gondolas" },
        { key: "mepHvac", label: "Mall Diffusers & Air Curtain" },
        { key: "mepElectrical", label: "CRI-95 Track & Accent LEDs" },
        { key: "fireProtection", label: "Mall Fire Sprinklers" },
        { key: "furniture", label: "Signage, POS & EAS Gates" },
      ],
      zones: [
        { id: "zone-1", name: "Shopfront Glass, 3D Fascia & Window Mannequins", type: "storefront", x: 4, y: 8, width: 92, height: 18, areaSqft: 320, finishSpec: "12mm Clear Laminated Glass, Edge-Lit Acrylic Brand Logo, Air Curtain", telemetry: { metric1: 42, metric2: 18, metric3: 4, metric4: 2 }, mep: { hvacTr: 42, lightsCount: 18, sprinklersCount: 4, smokeDetectors: 2 }, progressThresholdVerified: 80, progressThresholdInProgress: 30 },
        { id: "zone-2", name: "Central Hero Gondolas & Seasonal Display Tables", type: "hero_gondolas", x: 24, y: 30, width: 48, height: 34, areaSqft: 860, finishSpec: "SS304 PVD Brushed Champagne Metal Gondolas, Terrazzo Riser Plinths", telemetry: { metric1: 68, metric2: 24, metric3: 6, metric4: 0 }, mep: { hvacTr: 68, lightsCount: 24, sprinklersCount: 6, smokeDetectors: 0 }, progressThresholdVerified: 75, progressThresholdInProgress: 30 },
        { id: "zone-3", name: "Perimeter Illuminated Merchandising Wall Bays", type: "wall_bays", x: 4, y: 30, width: 16, height: 64, areaSqft: 440, finishSpec: "Slotted HDHMR Back-Panels, Concealed Shelf 4000K Strips, Hang Bars", telemetry: { metric1: 96, metric2: 22, metric3: 6, metric4: 0 }, mep: { hvacTr: 96, lightsCount: 22, sprinklersCount: 6, smokeDetectors: 0 }, progressThresholdVerified: 75, progressThresholdInProgress: 25 },
        { id: "zone-4", name: "Trial / Fitting Lounge & Bespoke Mirror Suites", type: "fitting_rooms", x: 76, y: 30, width: 20, height: 34, areaSqft: 290, finishSpec: "Acoustic Velvet Curtains, CRI-97 Halo Mirrors, Occupancy Indicators", telemetry: { metric1: 28, metric2: 12, metric3: 4, metric4: 0 }, mep: { hvacTr: 28, lightsCount: 12, sprinklersCount: 4, smokeDetectors: 0 }, progressThresholdVerified: 85, progressThresholdInProgress: 35 },
        { id: "zone-5", name: "Cash-Wrap Counter, POS Rack & LED Brand Wall", type: "cashwrap_pos", x: 24, y: 68, width: 48, height: 26, areaSqft: 380, finishSpec: "Monolithic Corian Cash-Wrap, Back-Wall P2.5 LED Screen, Dual POS Nodes", telemetry: { metric1: 24, metric2: 10, metric3: 4, metric4: 6 }, mep: { hvacTr: 24, lightsCount: 10, sprinklersCount: 4, smokeDetectors: 6 }, progressThresholdVerified: 85, progressThresholdInProgress: 40 },
        { id: "zone-6", name: "Back-of-House High-Density Inventory Racking", type: "boh_stock", x: 76, y: 68, width: 20, height: 26, areaSqft: 360, finishSpec: "Slotted Angle 5-Tier Stock Racks, Epoxy Floor, Staff Locker & Fire Exit", telemetry: { metric1: 54, metric2: 6, metric3: 4, metric4: 2 }, mep: { hvacTr: 54, lightsCount: 6, sprinklersCount: 4, smokeDetectors: 2 }, progressThresholdVerified: 90, progressThresholdInProgress: 45 },
      ],
    },
    boqTakeoff: {
      categoryLabel: "Retail Fixtures, Signage & Store Fitout BOQ",
      defaultSpaceType: "flagship_retail_store",
      defaultPromptPrefix: "Wall Bays, PVD Metal Gondolas, Cash-Wrap, 3D Fascia Signage & CRI-95 Lighting BOQ",
      items: [
        { itemCode: "RET-BAY-01", trade: "Perimeter Wall Bays", description: "Modular slotted wall-bay system with LED shelves & PVD brass hang-rails", unit: "rft", qtyFactor: 0.09, minQty: 30, unitRate: 14500 },
        { itemCode: "RET-GND-01", trade: "Floor Gondolas & Cash-Wrap", description: "Free-standing hero display tables + Corian Cash-Wrap POS counter unit", unit: "units", qtyFactor: 0.008, minQty: 6, unitRate: 48000 },
        { itemCode: "RET-SIG-01", trade: "Storefront & 3D Signage", description: "12mm laminated shopfront glass + CNC backlit 3D acrylic brand fascia", unit: "sqft", qtyFactor: 0.22, unitRate: 920 },
        { itemCode: "RET-LGT-01", trade: "VM Track Lighting", description: "3000K/4000K CRI-95 swivel track spotlights + recessed magnetic channels", unit: "fixtures", qtyFactor: 0.045, minQty: 20, unitRate: 3400 },
        { itemCode: "RET-FLR-01", trade: "Store Shell & Flooring", description: "Seamless terrazzo/epoxy flooring, perimeter bulkhead & mall fire sprinkler rework", unit: "sqft", qtyFactor: 1.0, unitRate: 460 },
      ],
    },
    itpTemplates: [
      { trade: "Permits", title: "Mall Hoarding, Fire Sprinkler & Night Hot-Work NOC", stage: "execution", isHoldPoint: true, checkItems: [{ item: "Mall fire NOC & smoke detector bypass/re-activation log signed", pass: false }, { item: "Hoarding seam clean and brand vinyl applied without bubbles", pass: false }] },
      { trade: "Fixture Install", title: "Signage Anchor Pull-Test & CRI-95 Lighting Aiming", stage: "qc", isHoldPoint: true, checkItems: [{ item: "Fascia anchor bolts load-tested & LED luminance uniform", pass: false }, { item: "Track light beam angles aimed onto key mannequin/gondola displays", pass: false }, { item: "POS network, thermal printer & EAS alarm gate verified live", pass: false }] },
    ],
    fieldOps: {
      defaultReporterRole: "Store Rollout Lead",
      helperRoleDesc: "Mall Night Haulage, Floor Protection, Merchandise Staging",
      machineryPlaceholder: "Other acrylic polishers, scissor lifts, or testers...",
      delayPlaceholder: "Mall night-pass delay, sprinkler shutdown hold, or crate transit damage...",
      workExecutedPlaceholder: "Log hoarding graphics, flooring/bulkhead, shopfront glazing, gondola bays, cash-wrap POS & backlit signage...",
      defectCategories: [
        { id: "storefront_signage", label: "Storefront & 3D Sign" },
        { id: "gondolas_millwork", label: "Gondolas & Bays" },
        { id: "vm_lighting", label: "VM Track Lighting" },
        { id: "cashwrap_pos", label: "Cash-Wrap & POS" },
        { id: "mall_fire_safety", label: "Mall Fire / NOC" },
        { id: "graphics", label: "Vinyl & Branding" },
      ],
      defectChips: [
        { text: "3D Signage LED Dark Spot", cat: "storefront_signage", pri: "high" },
        { text: "Fixture PVD Finish Scratch", cat: "gondolas_millwork", pri: "high" },
        { text: "Track Spot Missing CRI-95 Aim", cat: "vm_lighting", pri: "medium" },
        { text: "Shopfront Glass Silicone Gap", cat: "storefront_signage", pri: "high" },
        { text: "Vinyl Graphic Air Bubbles", cat: "graphics", pri: "low" },
        { text: "Cash-Wrap POS Drop Offline", cat: "cashwrap_pos", pri: "critical" },
      ],
      defectPlaceholder: "Store zone (e.g. Cash-Wrap / Wall Bay 3), brand fixture SKU & issue...",
      quickMaterials: [
        { name: "3M Structural VHB Tape", defaultQty: 20, unit: "Rolls", icon: "📏", quickOptions: [10, 20] },
        { name: "Track Light Clips / Joiners", defaultQty: 30, unit: "Pcs", icon: "💡", quickOptions: [15, 30] },
        { name: "SS304 PVD Shelf Brackets", defaultQty: 50, unit: "Sets", icon: "🔩", quickOptions: [25, 50] },
        { name: "24V LED Signage Drivers", defaultQty: 10, unit: "Units", icon: "🔌", quickOptions: [5, 10] },
        { name: "Neutral Clear Silicone", defaultQty: 12, unit: "Tubes", icon: "🧴", quickOptions: [6, 12] },
        { name: "Corrugated Floor Sheets", defaultQty: 20, unit: "Nos", icon: "📦", quickOptions: [10, 20] },
      ],
      expenseCategories: [
        { id: "mall_permits", label: "Mall Night Pass / Security" },
        { id: "floor_protect", label: "Packaging & Floor Protect" },
        { id: "local_electrical", label: "Local Electrical & Tape" },
        { id: "express_courier", label: "Freight & Express Courier" },
        { id: "deep_cleaning", label: "Cleaning & Pre-Launch" },
        { id: "fixture_hardware", label: "Fixture Hardware" },
      ],
      noteTagChips: [
        { label: "+ Night Shift Log", badge: "NIGHT SHIFT", prefix: "<strong>[NIGHT SHIFT]</strong> " },
        { label: "+ Mall NOC Hold", badge: "MALL NOC", prefix: "<strong>[MALL NOC HOLD]</strong> " },
        { label: "+ Signage / VM", badge: "VM FOCUS", prefix: "<strong>[SIGNAGE & VM]</strong> " },
        { label: "+ Store Ready", badge: "LAUNCH READY", prefix: "<strong>[LAUNCH READY]</strong> " },
      ],
      noteSubjectPlaceholder: "e.g. Night Shift Gondola & Cash-Wrap Fitment",
      noteBodyPlaceholder: "Log night-shift progress, mall sprinkler clearance, or VM lighting notes...",
      attendanceLocationPlaceholder: "e.g. Flagship Store Unit G-14 / Mall Gate",
      quickActionCopy: {
        dprDesc: "Log night-shift installers, fixtures erected & store photos",
        defectDesc: "Flag signage LED faults, PVD scratches, POS, or VM snags",
        indentDesc: "Request VHB tape, track joiners, LED drivers, or floor sheets",
        expenseDesc: "Submit mall permit, express freight, or launch clean voucher",
        noteDesc: "Publish night handover logs, mall NOC notes & voice memos",
        drawingsDesc: "Open store fixture layout, signage elevation & POS plans",
      },
    },
    riskFocus: {
      primaryTradeRisk: "Restricted night-only mall working hours (10 PM–6 AM) compressing installation windows.",
      complianceRisk: "Mall fire marshal sprinkler clearance, hot-work permits, and brand VM sign-off.",
      procurementRisk: "Custom PVD metal finish scratches in transit and LED fascia power-supply delays.",
    },
  },
  // ───────────────────────────────────────────────────────────────────────────
  // 9. ARCHITECTURE & URBAN DESIGN STUDIO
  // ───────────────────────────────────────────────────────────────────────────
  architecture: {
    domainKey: "architecture",
    projectTypes: ["Residential Architecture", "Commercial Tower", "Civic & Cultural", "Masterplan", "Interior Architecture", "Other"],
    phases: ["planning", "procurement", "execution", "qc", "handover"],
    taskTemplates: [
      {
        name: "Architectural Stage Delivery (Concept -> GFC -> Supervision)",
        description: "Studio deliverable sequence aligned with stage-wise architectural fee billing.",
        projectType: "Commercial Tower",
        isDefault: true,
        items: [
          { phase: "planning", title: "Site Survey, Brief & Concept Massing Presentation", priority: "high", estimatedDays: 10 },
          { phase: "planning", title: "Schematic Design & Statutory Approval Drawings", priority: "high", estimatedDays: 14 },
          { phase: "procurement", title: "MEP / Structural Coordination & BIM Clash Resolution", priority: "high", estimatedDays: 12 },
          { phase: "execution", title: "Good-for-Construction (GFC) Working Drawing Package", priority: "high", estimatedDays: 18 },
          { phase: "qc", title: "Periodic Site Art Direction & Sample Swatch Sign-Offs", priority: "medium", estimatedDays: 15 },
          { phase: "handover", title: "As-Built Studio Dossier & Completion Sign-Off", priority: "medium", estimatedDays: 7 },
        ],
      },
    ],
    cpmSchedule: {
      complianceBadge: "RIBA / COA Studio Workflow",
      trades: ["Concept Design", "Schematic", "BIM Coordination", "GFC Package", "Site Observation"],
      tasks: [
        { wbsCode: "ARC-1", name: "Brief, Site Analysis & Concept Design", trade: "Concept Design", durationDays: 10, startOffsetDays: 0, progressPercent: "100", predIndices: [], isCritical: true, status: "completed" },
        { wbsCode: "ARC-2", name: "Schematic Drawings & Municipal Set", trade: "Schematic", durationDays: 14, startOffsetDays: 10, progressPercent: "75", predIndices: [0], isCritical: true, status: "in_progress" },
        { wbsCode: "ARC-3", name: "BIM Structural & MEP Clash Audit", trade: "BIM Coordination", durationDays: 12, startOffsetDays: 24, progressPercent: "30", predIndices: [1], isCritical: true, status: "in_progress" },
        { wbsCode: "ARC-4", name: "GFC Elevations, Details & Material Specs", trade: "GFC Package", durationDays: 18, startOffsetDays: 36, progressPercent: "0", predIndices: [2], isCritical: true, status: "not_started" },
        { wbsCode: "ARC-5", name: "Periodic Site Supervision & Mockups", trade: "Site Observation", durationDays: 20, startOffsetDays: 54, progressPercent: "0", predIndices: [3], isCritical: false, status: "not_started" },
      ],
    },
    bimSpace: {
      modelTitle: "Studio Design Zoning & GFC Deliverable Matrix",
      badgeLabel: "Studio BIM Twin",
      levelLabel: "Concept, Schematic & GFC Coordination Zones",
      areaUnitLabel: "sqft",
      metricDefinitions: [
        { key: "metric1", label: "GFC Sheets", unit: "Dwgs", layerKey: "architectural", color: "blue" },
        { key: "metric2", label: "Clashes Open", unit: "RFIs", layerKey: "mepHvac", color: "red" },
        { key: "metric3", label: "Lighting Specs", unit: "Tags", layerKey: "mepElectrical", color: "amber" },
        { key: "metric4", label: "Material Boards", unit: "Approved", layerKey: "furniture", color: "purple" },
      ],
      layers: [
        { key: "architectural", label: "Architectural & Facade GFC" },
        { key: "mepHvac", label: "Structural & MEP Clashes" },
        { key: "mepElectrical", label: "RCP & Lighting Layout" },
        { key: "fireProtection", label: "Code & Egress Compliance" },
        { key: "furniture", label: "FF&E & Material Palette" },
      ],
      zones: [
        { id: "zone-1", name: "Facade Envelope & Louver Articulation", type: "facade", x: 5, y: 8, width: 90, height: 22, areaSqft: 3200, finishSpec: "Terracotta Baguette Louvers & Double-Glazed Unitized Curtain Wall", telemetry: { metric1: 24, metric2: 2, metric3: 18, metric4: 6 }, mep: { hvacTr: 24, lightsCount: 2, sprinklersCount: 18, smokeDetectors: 6 }, progressThresholdVerified: 80, progressThresholdInProgress: 30 },
        { id: "zone-2", name: "Atrium, Core & Vertical Circulation", type: "core", x: 25, y: 36, width: 50, height: 32, areaSqft: 2400, finishSpec: "Board-Formed Architectural Concrete, Glass Balustrade & Daylight Skylight", telemetry: { metric1: 32, metric2: 1, metric3: 28, metric4: 8 }, mep: { hvacTr: 32, lightsCount: 1, sprinklersCount: 28, smokeDetectors: 8 }, progressThresholdVerified: 85, progressThresholdInProgress: 35 },
        { id: "zone-3", name: "Typical Floorplate & Interior Architecture", type: "floorplate", x: 25, y: 72, width: 50, height: 22, areaSqft: 8400, finishSpec: "Acoustic Timber Baffles, Terrazzo Lobby & Modular Partition Grid", telemetry: { metric1: 48, metric2: 0, metric3: 64, metric4: 12 }, mep: { hvacTr: 48, lightsCount: 0, sprinklersCount: 64, smokeDetectors: 12 }, progressThresholdVerified: 75, progressThresholdInProgress: 25 },
      ],
    },
    boqTakeoff: {
      categoryLabel: "Architectural Design & Consultancy Stage Fee Schedule",
      defaultSpaceType: "architectural_commission",
      defaultPromptPrefix: "RIBA / COA Architectural Stage Fee Breakdown, BIM Coordination & Site Observation",
      items: [
        { itemCode: "ARC-STG-01", trade: "Concept Design", description: "Master planning, concept massing, 3D renders & brief alignment (Stage 1)", unit: "lumpsum", qtyFactor: 0.01, minQty: 1, unitRate: 250000 },
        { itemCode: "ARC-STG-02", trade: "Schematic Design", description: "Municipal submission drawings, area schedules & authority dossier (Stage 2)", unit: "lumpsum", qtyFactor: 0.01, minQty: 1, unitRate: 350000 },
        { itemCode: "ARC-STG-03", trade: "BIM & GFC Drawings", description: "Coordinated LOD-350 Revit BIM model & full GFC working drawing package (Stage 3)", unit: "sqft", qtyFactor: 1.0, unitRate: 45 },
        { itemCode: "ARC-STG-04", trade: "Site Observation", description: "Periodic site visits, sample swatch sign-off & as-built closeout", unit: "visits", qtyFactor: 0.005, minQty: 12, unitRate: 18000 },
      ],
    },
    itpTemplates: [
      { trade: "Design QA", title: "GFC Package Release & BIM Clash Gate", stage: "execution", isHoldPoint: true, checkItems: [{ item: "Zero critical structural-vs-MEP clashes in federated BIM", pass: false }, { item: "Title blocks, revision cloud & north arrow verified on all sheets", pass: false }] },
      { trade: "Site Visit", title: "Architectural Mockup & Swatch Approval", stage: "qc", isHoldPoint: true, checkItems: [{ item: "Material finish matches approved studio sample board", pass: false }, { item: "Reveal joints, shadow gaps & lighting alignment signed off", pass: false }] },
    ],
    fieldOps: {
      defaultReporterRole: "Site Architect",
      helperRoleDesc: "Plotter Prints, Model Lab Support & Sample Dispatch",
      machineryPlaceholder: "Laser scanner, lux meter, BIM workstation...",
      delayPlaceholder: "Client concept sign-off, statutory NOC, or consultant revision lag...",
      workExecutedPlaceholder: "Log site art-direction walk, sample mockup check, RFI responses & GFC sheets issued...",
      defectCategories: [
        { id: "gfc_rfi", label: "GFC / Drawing RFI" },
        { id: "finish_swatch", label: "Finish / Sample Mismatch" },
        { id: "bim_clash", label: "BIM Clash" },
        { id: "code_egress", label: "Code / Statutory" },
      ],
      defectChips: [
        { text: "Door Swing Conflicts w/ Switch", cat: "bim_clash", pri: "high" },
        { text: "Shadow-Gap Alignment Offset", cat: "finish_swatch", pri: "medium" },
        { text: "Missing Structural Sleeve Detail", cat: "gfc_rfi", pri: "high" },
        { text: "Handrail Height Below Code", cat: "code_egress", pri: "critical" },
      ],
      defectPlaceholder: "Grid / Elevation ref, drawing sheet # & architectural observation...",
      quickMaterials: [
        { name: "Stone & Veneer Sample Kit", defaultQty: 4, unit: "Sets", icon: "🪨", quickOptions: [2, 4] },
        { name: "A1 GFC Plotter Print Set", defaultQty: 2, unit: "Sets", icon: "📐", quickOptions: [1, 2] },
        { name: "RAL / NCS Paint Swatch Deck", defaultQty: 2, unit: "Nos", icon: "🎨", quickOptions: [1, 2] },
      ],
      expenseCategories: [
        { id: "plotting_prints", label: "Large-Format Plotting" },
        { id: "sample_couriers", label: "Material Sample Courier" },
        { id: "site_travel", label: "Studio Site Visit Travel" },
        { id: "model_lab", label: "Physical Scale Model Supplies" },
      ],
      noteTagChips: [
        { label: "+ Site Visit Note", badge: "SITE VISIT", prefix: "<strong>[SITE ART DIRECTION]</strong> " },
        { label: "+ GFC Revision", badge: "GFC REV", prefix: "<strong>[GFC REVISION]</strong> " },
        { label: "+ Sample Sign-Off", badge: "SWATCH", prefix: "<strong>[MATERIAL APPROVAL]</strong> " },
      ],
      noteSubjectPlaceholder: "e.g. Site Observation Walk — Facade Mockup & Lobby Level",
      noteBodyPlaceholder: "Record architectural clarifications, consultant RFIs, and client design approvals...",
      attendanceLocationPlaceholder: "e.g. Architecture Studio / Project Site Walk",
      quickActionCopy: {
        dprDesc: "Log site design visits, GFC sheet releases & studio hours",
        defectDesc: "Log RFI clarifications, BIM clashes & finish deviations",
        indentDesc: "Request GFC print sets, physical swatches & sample kits",
        expenseDesc: "Submit plotting, sample courier & site visit travel voucher",
        noteDesc: "Publish client design decisions, RFIs & art-direction notes",
        drawingsDesc: "View schematic sets, BIM clash plans & GFC packages",
      },
    },
    riskFocus: {
      primaryTradeRisk: "Uncoordinated consultant revisions triggering site rework and RFIs.",
      complianceRisk: "Municipal FAR, setback, fire egress, and statutory NOC delays.",
      procurementRisk: "Long-lead imported facade glazing & bespoke lighting fixture specification changes.",
    },
  },
  // ───────────────────────────────────────────────────────────────────────────
  // 10. CIVIL INFRASTRUCTURE & HIGHWAY EPC
  // ───────────────────────────────────────────────────────────────────────────
  infrastructure: {
    domainKey: "infrastructure",
    projectTypes: ["Highway & Expressways", "Bridges & Flyovers", "Water & Pipelines", "Rail & Metro Civil", "Industrial Corridor", "Other"],
    phases: ["planning", "procurement", "execution", "qc", "handover"],
    taskTemplates: [
      {
        name: "Highway & CD Structure Package Sequence",
        description: "End-to-end roadwork chainage sequence from survey & ROW to bituminous paving & IE certification.",
        projectType: "Highway & Expressways",
        isDefault: true,
        items: [
          { phase: "planning", title: "ROW Clearance, Alignment Survey & Utility Shifting", priority: "high", estimatedDays: 14 },
          { phase: "procurement", title: "Aggregate Crusher Tie-up & Batching Plant Mobilization", priority: "high", estimatedDays: 15 },
          { phase: "execution", title: "Embankment, Subgrade & GSB Compaction (Ch 0+000 - 5+000)", priority: "high", estimatedDays: 25 },
          { phase: "execution", title: "WMM Laying, Box Culverts & Side Drain Works", priority: "high", estimatedDays: 30 },
          { phase: "qc", title: "FDD Compaction, Core Density & Bitumen Extraction Lab QC", priority: "high", estimatedDays: 10 },
          { phase: "handover", title: "Road Markings, Crash Barriers & Independent Engineer Sign-Off", priority: "medium", estimatedDays: 10 },
        ],
      },
    ],
    cpmSchedule: {
      complianceBadge: "MoRTH / FIDIC Red Book CPM",
      trades: ["Survey & ROW", "Earthworks", "Structures / Culverts", "Paving & Surface", "Lab QC"],
      tasks: [
        { wbsCode: "INF-1", name: "ROW Survey & Clearing/Grubbing", trade: "Survey & ROW", durationDays: 10, startOffsetDays: 0, progressPercent: "100", predIndices: [], isCritical: true, status: "completed" },
        { wbsCode: "INF-2", name: "Subgrade & GSB Compaction", trade: "Earthworks", durationDays: 20, startOffsetDays: 10, progressPercent: "70", predIndices: [0], isCritical: true, status: "in_progress" },
        { wbsCode: "INF-3", name: "Box Culverts & Retaining Walls", trade: "Structures / Culverts", durationDays: 18, startOffsetDays: 14, progressPercent: "45", predIndices: [0], isCritical: false, status: "in_progress" },
        { wbsCode: "INF-4", name: "WMM & DBM/BC Bituminous Paving", trade: "Paving & Surface", durationDays: 15, startOffsetDays: 30, progressPercent: "0", predIndices: [1, 2], isCritical: true, status: "not_started" },
        { wbsCode: "INF-5", name: "Safety Furniture & IE Load/Core Cert", trade: "Lab QC", durationDays: 8, startOffsetDays: 45, progressPercent: "0", predIndices: [3], isCritical: true, status: "not_started" },
      ],
    },
    bimSpace: {
      modelTitle: "Corridor Chainage & Structure Progress Alignment",
      badgeLabel: "Chainage Twin",
      levelLabel: "Chainage Sections Ch 0+000 to Ch 5+000",
      areaUnitLabel: "R.m",
      metricDefinitions: [
        { key: "metric1", label: "Subgrade / GSB", unit: "m3", layerKey: "architectural", color: "blue" },
        { key: "metric2", label: "Asphalt / DBM", unit: "MT", layerKey: "mepHvac", color: "amber" },
        { key: "metric3", label: "Culvert Piers", unit: "Nos", layerKey: "fireProtection", color: "red" },
        { key: "metric4", label: "Crash Barriers", unit: "R.m", layerKey: "furniture", color: "purple" },
      ],
      layers: [
        { key: "architectural", label: "Earthworks & Pavement Crust" },
        { key: "mepHvac", label: "Utility Ducts & Stormwater" },
        { key: "mepElectrical", label: "Highway Street Lighting" },
        { key: "fireProtection", label: "Bridges, Culverts & Retaining" },
        { key: "furniture", label: "Safety Barriers & Signage" },
      ],
      zones: [
        { id: "zone-1", name: "Ch 0+000 – 1+500 (Four-Lane Pavement & Drain)", type: "highway_stretch", x: 4, y: 12, width: 92, height: 24, areaSqft: 1500, finishSpec: "200mm GSB + 250mm WMM + 80mm DBM + 40mm BC Wearing Coat", telemetry: { metric1: 4200, metric2: 1850, metric3: 2, metric4: 1400 }, mep: { hvacTr: 4200, lightsCount: 1850, sprinklersCount: 2, smokeDetectors: 1400 }, progressThresholdVerified: 80, progressThresholdInProgress: 30 },
        { id: "zone-2", name: "Ch 1+500 – 2+200 (Major Box Culvert & Approach)", type: "cd_structure", x: 4, y: 44, width: 44, height: 42, areaSqft: 700, finishSpec: "M35 RCC Twin-Cell Box Culvert with Gabion Wing Protection", telemetry: { metric1: 1600, metric2: 640, metric3: 6, metric4: 580 }, mep: { hvacTr: 1600, lightsCount: 640, sprinklersCount: 6, smokeDetectors: 580 }, progressThresholdVerified: 75, progressThresholdInProgress: 30 },
        { id: "zone-3", name: "Ch 2+200 – 5+000 (Cut/Fill Stretch & Toll Plaza)", type: "highway_stretch", x: 52, y: 44, width: 44, height: 42, areaSqft: 2800, finishSpec: "Controlled Blasting Rock Cut, Embankment & PQC Toll Apron", telemetry: { metric1: 7800, metric2: 3100, metric3: 3, metric4: 2600 }, mep: { hvacTr: 7800, lightsCount: 3100, sprinklersCount: 3, smokeDetectors: 2600 }, progressThresholdVerified: 75, progressThresholdInProgress: 25 },
      ],
    },
    boqTakeoff: {
      categoryLabel: "Highway, Earthwork & CD Structure SOR / BOQ",
      defaultSpaceType: "highway_epc_package",
      defaultPromptPrefix: "Subgrade, GSB, WMM, Bituminous Paving, Box Culverts & Highway Furniture SOR",
      items: [
        { itemCode: "INF-EW-01", trade: "Earthworks & Subgrade", description: "Excavation, embankment filling & 97% MDD subgrade compaction", unit: "cum", qtyFactor: 2.5, unitRate: 340 },
        { itemCode: "INF-PV-01", trade: "GSB & WMM Crust", description: "Granular Sub-Base & Wet Mix Macadam compaction by sensor paver", unit: "cum", qtyFactor: 1.2, unitRate: 1850 },
        { itemCode: "INF-BT-01", trade: "Bituminous DBM & BC", description: "Dense Bituminous Macadam + VG-40 Bituminous Concrete wearing course", unit: "cum", qtyFactor: 0.4, unitRate: 8400 },
        { itemCode: "INF-CD-01", trade: "CD Culverts & Concrete", description: "M35 RCC box culverts, wing walls & crash barrier kerbs", unit: "cum", qtyFactor: 0.3, unitRate: 7600 },
      ],
    },
    itpTemplates: [
      { trade: "Earthworks", title: "Field Dry Density (FDD) Sand Replacement Test", stage: "execution", isHoldPoint: true, checkItems: [{ item: "Moisture content within OMC +/- 2% before rolling", pass: false }, { item: "Achieved >= 97% Maximum Dry Density at Ch grid", pass: false }] },
      { trade: "Paving", title: "Hot-Mix Plant Temperature & Marshall Stability QC", stage: "qc", isHoldPoint: true, checkItems: [{ item: "Laying temperature verified 140-155 deg C at paver hopper", pass: false }, { item: "Core thickness and Marshall density verified by IE lab", pass: false }] },
    ],
    fieldOps: {
      defaultReporterRole: "Chainage Highway Engineer",
      helperRoleDesc: "Flagmen, Tipper Spotters & Grade Helpers",
      machineryPlaceholder: "Paver, vibratory roller, grader, transit mixer...",
      delayPlaceholder: "ROW obstruction, monsoon rain, crusher outage, or IE test hold...",
      workExecutedPlaceholder: "Log chainage start/end, layer laid (GSB/WMM/DBM/BC), culvert pour volume & roller passes...",
      defectCategories: [
        { id: "compaction", label: "Compaction / MDD" },
        { id: "mix_temp", label: "Bitumen Mix / Slump" },
        { id: "line_level", label: "Chainage Camber / Level" },
        { id: "traffic_safety", label: "Traffic / Barricading" },
      ],
      defectChips: [
        { text: "FDD Compaction Below 97%", cat: "compaction", pri: "critical" },
        { text: "Paver Hopp Temp Low", cat: "mix_temp", pri: "high" },
        { text: "Workzone Cones Missing", cat: "traffic_safety", pri: "high" },
        { text: "Superelevation Deviation", cat: "line_level", pri: "medium" },
      ],
      defectPlaceholder: "Chainage (e.g. Ch 1+420 LHS), layer & lab deviation...",
      quickMaterials: [
        { name: "VG-40 Bitumen Emulsion", defaultQty: 20, unit: "Drums", icon: "🛢️", quickOptions: [10, 20] },
        { name: "Crushed Stone Aggregate 20mm", defaultQty: 150, unit: "MT", icon: "🪨", quickOptions: [100, 150] },
        { name: "Reflective Delineator Cones", defaultQty: 50, unit: "Nos", icon: "🚧", quickOptions: [25, 50] },
      ],
      expenseCategories: [
        { id: "equipment_diesel", label: "Fleet Diesel & Lubricants" },
        { id: "royalty_permits", label: "Borrow / Aggregate Royalty" },
        { id: "lab_testing", label: "Third-Party Core / Soil Lab" },
        { id: "traffic_marshals", label: "Diversion & Traffic Marshals" },
      ],
      noteTagChips: [
        { label: "+ Chainage Update", badge: "CHAINAGE", prefix: "<strong>[CHAINAGE PROGRESS]</strong> " },
        { label: "+ ROW Hindrance", badge: "ROW HOLD", prefix: "<strong>[ROW OBSTRUCTION]</strong> " },
        { label: "+ IE Inspection", badge: "IE QC", prefix: "<strong>[IE LAB CHECK]</strong> " },
      ],
      noteSubjectPlaceholder: "e.g. Ch 0+800 to 1+400 WMM Rolling & FDD Test",
      noteBodyPlaceholder: "Log chainage output, machinery hours, weather impact & IE inspection notes...",
      attendanceLocationPlaceholder: "e.g. Camp Yard / Ch 1+200 Stretch",
      quickActionCopy: {
        dprDesc: "Log chainage progress, fleet hours, crusher output & photos",
        defectDesc: "Flag compaction failures, mix deviations & workzone safety",
        indentDesc: "Request bitumen, aggregates, cement, steel or fuel",
        expenseDesc: "Submit fleet diesel, lab test or road diversion voucher",
        noteDesc: "Publish chainage logs, ROW hindrances & IE notes",
        drawingsDesc: "View corridor alignment, L-sections & culvert GA plans",
      },
    },
    riskFocus: {
      primaryTradeRisk: "Monsoon stoppages and delayed Right-of-Way / utility shifting stalling critical path.",
      complianceRisk: "Independent Engineer (IE) lab test hold points and environmental crusher/quarry royalties.",
      procurementRisk: "Bitumen price escalation and diesel supply bottlenecks for heavy earthmoving fleet.",
    },
  },
  // ───────────────────────────────────────────────────────────────────────────
  // 11. SOFTWARE & IT TURNKEY DELIVERY
  // ───────────────────────────────────────────────────────────────────────────
  software_it: {
    domainKey: "software_it",
    projectTypes: ["Enterprise SaaS / ERP", "Custom Web & Mobile App", "Cloud Migration", "AI & Data Platform", "System Integration", "Other"],
    phases: ["planning", "procurement", "execution", "qc", "handover"],
    taskTemplates: [
      {
        name: "Agile Turnkey Software Release Sequence",
        description: "Full delivery lifecycle from discovery & architecture to UAT sign-off and production cutover.",
        projectType: "Enterprise SaaS / ERP",
        isDefault: true,
        items: [
          { phase: "planning", title: "Discovery Workshop, SRS & API Architecture Contract", priority: "high", estimatedDays: 7 },
          { phase: "procurement", title: "Cloud Infrastructure, Staging CI/CD & License Provisioning", priority: "medium", estimatedDays: 5 },
          { phase: "execution", title: "Core Backend Services, Auth & Data Model Sprints", priority: "high", estimatedDays: 18 },
          { phase: "execution", title: "Frontend Web/Mobile Modules & Third-Party API Sync", priority: "high", estimatedDays: 16 },
          { phase: "qc", title: "Automated Regression, VAPT Security & Client UAT", priority: "high", estimatedDays: 10 },
          { phase: "handover", title: "Production Cutover, Runbooks & Hypercare Handover", priority: "medium", estimatedDays: 5 },
        ],
      },
    ],
    cpmSchedule: {
      complianceBadge: "Agile Milestone & SLA Delivery",
      trades: ["Architecture", "DevOps", "Backend", "Frontend / Mobile", "QA & Security"],
      tasks: [
        { wbsCode: "IT-1", name: "SRS, Domain Model & OpenAPI Spec", trade: "Architecture", durationDays: 7, startOffsetDays: 0, progressPercent: "100", predIndices: [], isCritical: true, status: "completed" },
        { wbsCode: "IT-2", name: "Cloud VPC, DB & CI/CD Setup", trade: "DevOps", durationDays: 5, startOffsetDays: 7, progressPercent: "100", predIndices: [0], isCritical: false, status: "completed" },
        { wbsCode: "IT-3", name: "Core APIs, RBAC & Multi-Tenant Engine", trade: "Backend", durationDays: 16, startOffsetDays: 7, progressPercent: "70", predIndices: [0], isCritical: true, status: "in_progress" },
        { wbsCode: "IT-4", name: "Web Portal & Mobile Field App", trade: "Frontend / Mobile", durationDays: 14, startOffsetDays: 15, progressPercent: "40", predIndices: [2], isCritical: true, status: "in_progress" },
        { wbsCode: "IT-5", name: "E2E QA, VAPT Audit & Production Release", trade: "QA & Security", durationDays: 9, startOffsetDays: 29, progressPercent: "0", predIndices: [1, 3], isCritical: true, status: "not_started" },
      ],
    },
    bimSpace: {
      modelTitle: "System Architecture Topology & Environment Map",
      badgeLabel: "Architecture Twin",
      levelLabel: "Client, API Gateway, Data & Integration Modules",
      areaUnitLabel: "Services",
      metricDefinitions: [
        { key: "metric1", label: "API Endpoints", unit: "Routes", layerKey: "architectural", color: "blue" },
        { key: "metric2", label: "Test Coverage", unit: "%", layerKey: "fireProtection", color: "red" },
        { key: "metric3", label: "Pod Replicas", unit: "Nodes", layerKey: "mepHvac", color: "amber" },
        { key: "metric4", label: "Active Alerts", unit: "Rules", layerKey: "mepElectrical", color: "purple" },
      ],
      layers: [
        { key: "architectural", label: "Core Application Services" },
        { key: "mepHvac", label: "Cloud Compute & K8s" },
        { key: "mepElectrical", label: "Observability & Auth" },
        { key: "fireProtection", label: "WAF, VAPT & QA Gates" },
        { key: "furniture", label: "Third-Party Webhooks & SDKs" },
      ],
      zones: [
        { id: "zone-1", name: "Web & Capacitor Mobile Client Edge", type: "frontend", x: 4, y: 8, width: 92, height: 22, areaSqft: 12, finishSpec: "React Vite SPA + Offline Sync Queue + Push Service Worker", telemetry: { metric1: 28, metric2: 88, metric3: 3, metric4: 4 }, mep: { hvacTr: 28, lightsCount: 88, sprinklersCount: 3, smokeDetectors: 4 }, progressThresholdVerified: 80, progressThresholdInProgress: 30 },
        { id: "zone-2", name: "API Gateway, RBAC & Multi-Tenant Core", type: "backend", x: 4, y: 36, width: 44, height: 34, areaSqft: 24, finishSpec: "Node/Express API + JWT Auth + Role/Module Guard + Rate Limiter", telemetry: { metric1: 64, metric2: 92, metric3: 4, metric4: 8 }, mep: { hvacTr: 64, lightsCount: 92, sprinklersCount: 4, smokeDetectors: 8 }, progressThresholdVerified: 85, progressThresholdInProgress: 35 },
        { id: "zone-3", name: "Relational DB, Object Store & ERP Sync", type: "data", x: 52, y: 36, width: 44, height: 34, areaSqft: 8, finishSpec: "Managed MySQL + Automated Backups + Webhook Retry Worker", telemetry: { metric1: 18, metric2: 95, metric3: 2, metric4: 6 }, mep: { hvacTr: 18, lightsCount: 95, sprinklersCount: 2, smokeDetectors: 6 }, progressThresholdVerified: 90, progressThresholdInProgress: 40 },
      ],
    },
    boqTakeoff: {
      categoryLabel: "Software Engineering Effort & Cloud Licensing Schedule",
      defaultSpaceType: "enterprise_software_delivery",
      defaultPromptPrefix: "Discovery, Backend API, Web/Mobile UI, QA Automation & Production Cloud Setup",
      items: [
        { itemCode: "IT-DSC-01", trade: "Architecture & UX", description: "Product discovery, Figma UI/UX system & database/API blueprint", unit: "sprint", qtyFactor: 0.002, minQty: 1, unitRate: 180000 },
        { itemCode: "IT-ENG-01", trade: "Full-Stack Sprints", description: "Backend APIs, RBAC, frontend workflows & integrations", unit: "sprint", qtyFactor: 0.004, minQty: 4, unitRate: 320000 },
        { itemCode: "IT-QA-01", trade: "QA & VAPT", description: "Automated E2E test suite, load testing & security hardening", unit: "sprint", qtyFactor: 0.001, minQty: 2, unitRate: 140000 },
        { itemCode: "IT-CLD-01", trade: "Cloud & Licenses", description: "Managed DB, Kubernetes cluster, SSL, observability & CI/CD setup", unit: "months", qtyFactor: 0.003, minQty: 3, unitRate: 45000 },
      ],
    },
    itpTemplates: [
      { trade: "Release QA", title: "Pre-Production Release Gate & Security Checklist", stage: "qc", isHoldPoint: true, checkItems: [{ item: "100% critical E2E tests and typechecks passing", pass: false }, { item: "Zero P0 OWASP / secret exposure findings in build", pass: false }, { item: "Client UAT sign-off recorded in portal", pass: false }] },
      { trade: "Cutover", title: "Production Rollback & Health Probe Readiness", stage: "handover", isHoldPoint: true, checkItems: [{ item: "DB snapshot taken and verified prior to migration", pass: false }, { item: "/api/health returning HTTP 200 across all replicas", pass: false }] },
    ],
    fieldOps: {
      defaultReporterRole: "Engineering Tech Lead",
      helperRoleDesc: "QA Testers, Release Ops & Support Analysts",
      machineryPlaceholder: "CI runner, staging cluster, load test suite...",
      delayPlaceholder: "Client UAT review, external API keys, or scope freeze pending...",
      workExecutedPlaceholder: "Log sprint stories shipped, PRs merged, environment deploys, and QA pass rate...",
      defectCategories: [
        { id: "api_backend", label: "API / Backend Bug" },
        { id: "ui_ux", label: "Web / Mobile UI Defect" },
        { id: "security_auth", label: "Auth / Security" },
        { id: "perf_infra", label: "Latency / Infra" },
      ],
      defectChips: [
        { text: "API 500 on Edge Payload", cat: "api_backend", pri: "critical" },
        { text: "Mobile Responsive Overflow", cat: "ui_ux", pri: "medium" },
        { text: "Role Guard Missing on Route", cat: "security_auth", pri: "critical" },
        { text: "Slow Query > 800ms", cat: "perf_infra", pri: "high" },
      ],
      defectPlaceholder: "Module / route, reproduction steps & expected behavior...",
      quickMaterials: [
        { name: "Cloud SSL / Domain Cert", defaultQty: 1, unit: "License", icon: "🔐", quickOptions: [1, 2] },
        { name: "Dedicated Staging Runner", defaultQty: 2, unit: "Nodes", icon: "🖥️", quickOptions: [1, 2] },
        { name: "SaaS Seat / API Quota Pack", defaultQty: 10, unit: "Seats", icon: "🔑", quickOptions: [5, 10] },
      ],
      expenseCategories: [
        { id: "cloud_compute", label: "Cloud Hosting & Storage" },
        { id: "saas_licenses", label: "Third-Party APIs & Tools" },
        { id: "security_audit", label: "Security & Load Testing" },
        { id: "client_onsite", label: "UAT Workshop & Travel" },
      ],
      noteTagChips: [
        { label: "+ Sprint Standup", badge: "STANDUP", prefix: "<strong>[SPRINT LOG]</strong> " },
        { label: "+ Prod Release", badge: "RELEASE", prefix: "<strong>[RELEASE NOTES]</strong> " },
        { label: "+ Blocker / Dependency", badge: "BLOCKER", prefix: "<strong>[BLOCKER]</strong> " },
      ],
      noteSubjectPlaceholder: "e.g. Sprint 4 Release Candidate & UAT Sign-Off",
      noteBodyPlaceholder: "Summarize stories delivered, deployment checksums, and open client UAT items...",
      attendanceLocationPlaceholder: "e.g. Remote / Delivery Center Squad A",
      quickActionCopy: {
        dprDesc: "Log sprint standups, release deployments & squad velocity",
        defectDesc: "Log QA bugs, API regressions, auth issues & UAT defects",
        indentDesc: "Request cloud compute, SaaS licenses or hardware kits",
        expenseDesc: "Submit cloud hosting, API tool or UAT workshop voucher",
        noteDesc: "Publish release notes, architecture RFCs & standup logs",
        drawingsDesc: "View system architecture diagrams, ERDs & UI specs",
      },
    },
    riskFocus: {
      primaryTradeRisk: "Uncontrolled mid-sprint scope additions and delayed client UAT feedback.",
      complianceRisk: "OWASP security vulnerabilities, GDPR/SOC2 access gaps, or missing audit logging.",
      procurementRisk: "Third-party vendor API sandbox delays and cloud quota approvals.",
    },
  },
};

export function getDomainMasterData(rawDomainKey: string | null | undefined): DomainMasterBlueprint {
  const canonical = resolveCanonicalDomainKey(rawDomainKey);
  return DOMAIN_MASTER_DATA[canonical] || DOMAIN_MASTER_DATA["construction"]!;
}

export function getAllDomainMasterSummaries() {
  return Object.values(DOMAIN_MASTER_DATA).map((d) => ({
    domainKey: d.domainKey,
    projectTypes: d.projectTypes,
    phases: d.phases,
    taskTemplateCount: d.taskTemplates.length,
    totalTemplateTasks: d.taskTemplates.reduce((acc, t) => acc + t.items.length, 0),
    cpmTaskCount: d.cpmSchedule.tasks.length,
    cpmTrades: d.cpmSchedule.trades,
    cpmComplianceBadge: d.cpmSchedule.complianceBadge,
    bimModelTitle: d.bimSpace.modelTitle,
    bimZoneCount: d.bimSpace.zones.length,
    bimMetricLabels: d.bimSpace.metricDefinitions.map((m) => `${m.label} (${m.unit})`),
    itpCount: d.itpTemplates.length,
    boqItemCount: d.boqTakeoff.items.length,
  }));
}

export async function seedDomainTaskTemplatesForTenant(
  txOrDb: any,
  tenantId: number,
  domainKeyOverride?: string | null,
): Promise<number> {
  const existing = await txOrDb
    .select({ id: taskTemplatesTable.id })
    .from(taskTemplatesTable)
    .where(eq(taskTemplatesTable.tenantId, tenantId))
    .limit(1);
  if (existing.length > 0) return 0;

  let domainKey = domainKeyOverride || null;
  if (!domainKey) {
    const [tenantRow] = await txOrDb
      .select({ domainKey: tenantsTable.domainKey })
      .from(tenantsTable)
      .where(eq(tenantsTable.id, tenantId))
      .limit(1);
    domainKey = tenantRow?.domainKey || "construction";
  }

  const master = getDomainMasterData(domainKey);
  let createdCount = 0;

  for (const tpl of master.taskTemplates) {
    const [inserted] = await insertReturning(txOrDb, taskTemplatesTable, {
      tenantId,
      name: tpl.name,
      description: tpl.description,
      projectType: tpl.projectType,
      isDefault: tpl.isDefault,
    });
    if (!inserted) continue;
    createdCount += 1;

    if (tpl.items.length > 0) {
      await txOrDb.insert(taskTemplateItemsTable).values(
        tpl.items.map((item, idx) => ({
          tenantId,
          templateId: inserted.id,
          title: item.title,
          description: item.description ?? null,
          phase: item.phase,
          priority: item.priority,
          estimatedDays: item.estimatedDays,
          sortOrder: idx + 1,
        })),
      );
    }
  }

  return createdCount;
}

export async function ensureTenantTaskTemplatesSeeded(tenantId: number, domainKeyOverride?: string | null): Promise<number> {
  return seedDomainTaskTemplatesForTenant(db, tenantId, domainKeyOverride);
}
