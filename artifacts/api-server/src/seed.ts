import { eq, and, isNull, sql, like } from "drizzle-orm";
import {
  db,
  usersTable,
  leadsTable,
  leadActivitiesTable,
  siteVisitsTable,
  drawingsTable,
  boqsTable,
  boqItemsTable,
  negotiationsTable,
  projectsTable,
  tasksTable,
  budgetItemsTable,
  raBillsTable,
  expensesTable,
  invoicesTable,
  vendorInvoicesTable,
  financialInstrumentsTable,
  vendorsTable,
  materialRequestsTable,
  rfqsTable,
  quotationsTable,
  purchaseOrdersTable,
  materialsTable,
  stockTransfersTable,
  stakeholdersTable,
  communicationsTable,
  meetingsTable,
  documentsTable,
  notificationsTable,
  auditLogsTable,
  rolesTable,
  companySettingsTable,
  punchListItemsTable,
  workersTable,
  workerAttendanceTable,
  equipmentTable,
  equipmentUsageLogsTable,
  clientMaterialApprovalsTable,
  clientHandoverItemsTable,
  bankReconciliationsTable,
  subcontractorWorkOrdersTable,
  subcontractorWorkOrderItemsTable,
  retentionRecordsTable,
  clientRfisTable,
  clientDlpDefectsTable,
  branchesTable,
  cpmScheduleTasksTable,
  projectRiskAssessmentsTable,
  boqTakeoffsTable,
  domainConfigsTable,
  tenantsTable,
  erpIntegrationsTable,
  platformAdminsTable,
} from "@workspace/db";
import { logger } from "./lib/logger";
import { hashPassword } from "./lib/password";
import { insertReturning } from "./lib/db-helpers";
import { ALL_MODULE_KEYS, DEFAULT_DOMAIN_DEFINITIONS, upgradeLegacyPermissions } from "./lib/saas-domains";

// ─────────────────────────────────────────────────────────────────────────────
// 1. WAREHOUSE SEED
// ─────────────────────────────────────────────────────────────────────────────
async function ensureWarehouseSeed(): Promise<void> {
  try {
    const [warehouseMat] = await db
      .select()
      .from(materialsTable)
      .where(eq(materialsTable.locationType, "warehouse"))
      .limit(1);

    if (!warehouseMat) {
      logger.info("Seeding Central In-House Warehouse materials...");
      await db.insert(materialsTable).values([
        {
          projectId: null,
          name: "Cement — OPC 53 grade",
          unit: "bag",
          locationType: "warehouse",
          locationName: "Central In-House Warehouse",
          quantityOnHand: "650",
          quantityCommitted: "150",
          quantityConsumed: "0",
          minimumStock: "200",
          reorderLevel: "300",
          unitCost: "380",
        },
        {
          projectId: null,
          name: "TMT steel bars 12mm",
          unit: "kg",
          locationType: "warehouse",
          locationName: "Central In-House Warehouse",
          quantityOnHand: "5200",
          quantityCommitted: "800",
          quantityConsumed: "0",
          minimumStock: "2000",
          reorderLevel: "2500",
          unitCost: "68",
        },
        {
          projectId: null,
          name: "Copper wire 4mm",
          unit: "m",
          locationType: "warehouse",
          locationName: "Central In-House Warehouse",
          quantityOnHand: "1200",
          quantityCommitted: "200",
          quantityConsumed: "0",
          minimumStock: "300",
          reorderLevel: "500",
          unitCost: "115",
        },
        {
          projectId: null,
          name: "Vitrified Tiles 600x600",
          unit: "sqft",
          locationType: "warehouse",
          locationName: "Central In-House Warehouse",
          quantityOnHand: "2400",
          quantityCommitted: "0",
          quantityConsumed: "0",
          minimumStock: "500",
          reorderLevel: "800",
          unitCost: "55",
        },
      ]);
    }

    const [existingTransfer] = await db.select().from(stockTransfersTable).limit(1);
    if (!existingTransfer) {
      const [firstProject] = await db.select().from(projectsTable).limit(1);
      const [firstUser] = await db.select().from(usersTable).limit(1);
      if (firstProject && firstUser) {
        logger.info("Seeding initial stock transfers...");
        await db.insert(stockTransfersTable).values([
          {
            transferNumber: "TR-20260515-0001",
            materialName: "Cement — OPC 53 grade",
            fromProjectId: null,
            toProjectId: firstProject.id,
            quantity: "150",
            unit: "bag",
            status: "completed",
            dispatchDate: new Date(),
            receivedDate: new Date(),
            notes: "Internal stock transfer from central warehouse for Tower 2 foundation.",
            createdById: firstUser.id,
          },
          {
            transferNumber: "TR-20260518-0002",
            materialName: "Copper wire 4mm",
            fromProjectId: null,
            toProjectId: firstProject.id,
            quantity: "200",
            unit: "m",
            status: "dispatched",
            dispatchDate: new Date(),
            notes: "Transfer dispatched for Level 3 electrical riser cabling.",
            createdById: firstUser.id,
          },
        ]);
      }
    }
  } catch (err) {
    logger.error({ err }, "ensureWarehouseSeed failed");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. FINANCE SEED
// ─────────────────────────────────────────────────────────────────────────────
async function ensureFinanceSeed(): Promise<void> {
  try {
    const [existingRa] = await db.select().from(raBillsTable).limit(1);
    const [project] = await db.select().from(projectsTable).limit(1);
    const users = await db.select().from(usersTable);
    const pos = await db.select().from(purchaseOrdersTable);

    if (!project) return;
    const p1 = project.id;
    const adminUser = users[0]?.id || 1;

    if (!existingRa) {
      logger.info("Seeding initial Running Account (RA) Bills...");
      await db.insert(raBillsTable).values([
        {
          projectId: p1,
          billNumber: "RA-SEN-2026-001",
          milestone: "Civil Shell & Core Blockwork Completed",
          description: "Certified progress bill for core civil structure and perimeter masonry.",
          workCompletionPercent: "100.00",
          grossAmount: "7500000",
          retentionPercent: "5.00",
          retentionAmount: "375000",
          advanceDeduction: "0",
          netBillableAmount: "7125000",
          amount: "7125000",
          supportingDocsUrl: "JMS_Civil_Blockwork_Core.pdf, Concrete_Strength_Cert.pdf",
          status: "paid",
          pmApprovedById: adminUser,
          pmApprovedAt: new Date(),
          createdById: adminUser,
        },
        {
          projectId: p1,
          billNumber: "RA-SEN-2026-002",
          milestone: "MEP Primary Risers & Secondary Ducting 50%",
          description: "Running bill for electrical shafts and HVAC VRV refrigerant lines.",
          workCompletionPercent: "50.00",
          grossAmount: "6000000",
          retentionPercent: "5.00",
          retentionAmount: "300000",
          advanceDeduction: "0",
          netBillableAmount: "5700000",
          amount: "5700000",
          supportingDocsUrl: "JMS_MEP_Shafts_F1_4.pdf, Pressure_Test_Sheet.pdf",
          status: "invoiced",
          pmApprovedById: adminUser,
          pmApprovedAt: new Date(),
          createdById: adminUser,
        },
        {
          projectId: p1,
          billNumber: "RA-SEN-2026-003",
          milestone: "False Ceiling Framing & Level 3 Electrical Termination",
          description: "Submitted for client PMC verification and joint measurement review.",
          workCompletionPercent: "25.00",
          grossAmount: "4500000",
          retentionPercent: "5.00",
          retentionAmount: "225000",
          advanceDeduction: "0",
          netBillableAmount: "4275000",
          amount: "4275000",
          supportingDocsUrl: "JMS_Ceiling_L3_Draft.pdf",
          status: "submitted",
          createdById: adminUser,
        },
      ]);
    }

    const [existingSiteExp] = await db
      .select()
      .from(expensesTable)
      .where(eq(expensesTable.paymentMode, "petty_cash"))
      .limit(1);

    if (!existingSiteExp) {
      logger.info("Seeding initial Site Petty Cash & Field Expenses...");
      await db.insert(expensesTable).values([
        {
          projectId: p1,
          description: "Site safety helmets (25 nos) & high-visibility vests",
          amount: "6400",
          category: "tools",
          paymentMode: "petty_cash",
          vendorOrShopName: "Apex Safety Equipment Pune",
          billReferenceNumber: "APX-8821",
          expenseDate: new Date().toISOString().split("T")[0],
          status: "approved",
          submittedById: adminUser,
          approvedById: adminUser,
          approvedAt: new Date(),
        },
        {
          projectId: p1,
          description: "Emergency scaffolding couplers and heavy clamps",
          amount: "4800",
          category: "materials",
          paymentMode: "petty_cash",
          vendorOrShopName: "Shree Ganesh Hardware",
          billReferenceNumber: "SGH-4412",
          expenseDate: new Date().toISOString().split("T")[0],
          status: "approved",
          submittedById: adminUser,
          approvedById: adminUser,
          approvedAt: new Date(),
        },
        {
          projectId: p1,
          description: "Site drinking water tanker replenishment (4,000 L)",
          amount: "3500",
          category: "utilities",
          paymentMode: "petty_cash",
          vendorOrShopName: "Hinjewadi Water Services",
          billReferenceNumber: "HWS-9011",
          expenseDate: new Date().toISOString().split("T")[0],
          status: "settled",
          submittedById: adminUser,
          approvedById: adminUser,
          approvedAt: new Date(),
          settledAt: new Date(),
          settlementReference: "FLOAT-SETTLE-001",
        },
        {
          projectId: p1,
          description: "Diesel fuel for site generator 125kVA (80 L)",
          amount: "7600",
          category: "fuel",
          paymentMode: "petty_cash",
          vendorOrShopName: "HP Auto Fuel Hinjewadi",
          billReferenceNumber: "HP-7712",
          expenseDate: new Date().toISOString().split("T")[0],
          status: "submitted",
          submittedById: adminUser,
        },
      ]);
    }

    if (pos.length > 0) {
      const [vinv] = await db.select().from(vendorInvoicesTable).limit(1);
      if (vinv && !vinv.poAmount) {
        logger.info("Enriching vendor invoices with PO & matching data...");
        for (const po of pos) {
          await db
            .update(vendorInvoicesTable)
            .set({
              poAmount: po.totalAmount,
              grnNumber: po.grnNumber,
              isMatched: po.inspectionStatus === "passed",
              matchedAt: po.inspectionStatus === "passed" ? new Date() : null,
              status: po.inspectionStatus === "passed" ? "matched" : "discrepancy",
            })
            .where(eq(vendorInvoicesTable.purchaseOrderId, po.id));
        }
      }
    }
  } catch (err) {
    logger.error({ err }, "ensureFinanceSeed failed");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. TRACK 1: CLIENT BILLING SEED
// ─────────────────────────────────────────────────────────────────────────────
export async function ensureTrack1ClientBillingSeed(): Promise<void> {
  try {
    const [project] = await db.select().from(projectsTable).limit(1);
    const [user] = await db.select().from(usersTable).limit(1);
    if (!project || !user) return;

    const p1Id = project.id;
    const existingBills = await db.select().from(raBillsTable);
    for (const b of existingBills) {
      if (!b.grossAmount || !b.netBillableAmount) {
        const amt = Number(b.amount || 2000000);
        const ret = Math.round(amt * 0.05);
        await db
          .update(raBillsTable)
          .set({
            grossAmount: String(amt),
            retentionPercent: "5.00",
            retentionAmount: String(ret),
            advanceDeduction: "0",
            netBillableAmount: String(amt - ret),
            workCompletionPercent: b.workCompletionPercent || "50.00",
            supportingDocsUrl: b.supportingDocsUrl || "Joint_Measurement_Sheet.pdf, QC_Test_Cert.pdf",
          })
          .where(eq(raBillsTable.id, b.id));
      }
    }

    const existingInvoices = await db.select().from(invoicesTable);
    for (const inv of existingInvoices) {
      if (!inv.totalWithTax) {
        const base = Number(inv.amount || 1000000);
        const tax = Math.round(base * 0.18);
        await db
          .update(invoicesTable)
          .set({
            taxRate: "18.00",
            taxAmount: String(tax),
            totalWithTax: String(base + tax),
            gstin: inv.gstin || "27AABCK1234F1Z5",
          })
          .where(eq(invoicesTable.id, inv.id));
      }
    }
  } catch (err) {
    logger.error({ err }, "ensureTrack1ClientBillingSeed failed");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. TRACK 2: VENDOR INVOICING SEED
// ─────────────────────────────────────────────────────────────────────────────
export async function ensureTrack2VendorInvoicingSeed(): Promise<void> {
  try {
    const [project] = await db.select().from(projectsTable).limit(1);
    const [user] = await db.select().from(usersTable).limit(1);
    const vendors = await db.select().from(vendorsTable);

    if (!project || !user || vendors.length < 2) return;
    const p1Id = project.id;
    const v1 = vendors[0]!;
    const v2 = vendors[1]!;

    const [matchedInv] = await db
      .select()
      .from(vendorInvoicesTable)
      .where(like(vendorInvoicesTable.invoiceNumber, "VINV-MATCH-%"))
      .limit(1);

    if (!matchedInv) {
      const [po1] = await insertReturning(db, purchaseOrdersTable, {
          projectId: p1Id,
          vendorId: v1.id,
          poNumber: `PO-FIN-MATCH-${Date.now().toString().slice(-4)}`,
          description: "High-grade structural steel reinforcement batch",
          totalAmount: "1240000",
          status: "delivered",
          inspectionStatus: "passed",
          grnNumber: `GRN-${Date.now().toString().slice(-4)}`,
          createdById: user.id,
        });

      if (po1) {
        await db.insert(vendorInvoicesTable).values({
          projectId: p1Id,
          vendorId: v1.id,
          purchaseOrderId: po1.id,
          invoiceNumber: `VINV-MATCH-${Date.now().toString().slice(-4)}`,
          amount: "1240000",
          poAmount: "1240000",
          grnNumber: po1.grnNumber,
          isMatched: true,
          matchedAt: new Date(),
          status: "matched",
          invoiceDate: new Date().toISOString().split("T")[0],
          dueDate: new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0],
        });
      }
    }
  } catch (err) {
    logger.error({ err }, "ensureTrack2VendorInvoicingSeed failed");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. TRACK 3: PETTY CASH SEED
// ─────────────────────────────────────────────────────────────────────────────
export async function ensureTrack3PettyCashSeed(): Promise<void> {
  try {
    const [project] = await db.select().from(projectsTable).limit(1);
    if (!project) return;

    if (!project.pettyCashFloat || Number(project.pettyCashFloat) === 0) {
      await db
        .update(projectsTable)
        .set({ pettyCashFloat: "50000.00" })
        .where(eq(projectsTable.id, project.id));
    }
  } catch (err) {
    logger.error({ err }, "ensureTrack3PettyCashSeed failed");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. PROCUREMENT FLOW SEED
// ─────────────────────────────────────────────────────────────────────────────
export async function ensureProcurementFlowSeed(): Promise<void> {
  try {
    const [project] = await db.select().from(projectsTable).limit(1);
    const [user] = await db.select().from(usersTable).limit(1);
    const allVendors = await db.select().from(vendorsTable);

    if (!project || !user || allVendors.length < 2) return;
    const p1Id = project.id;

    const [pendingMr] = await db
      .select()
      .from(materialRequestsTable)
      .where(like(materialRequestsTable.title, "Modular acoustic ceiling tiles%"))
      .limit(1);

    if (!pendingMr) {
      logger.info("Seeding pending Material Requests for testing approval...");
      await db.insert(materialRequestsTable).values([
        {
          projectId: p1Id,
          title: "Modular acoustic ceiling tiles 600x600 — 800 sqft",
          description: "Armstrong mineral fiber tiles for 3rd floor conference rooms.",
          quantity: "800",
          unit: "sqft",
          status: "pending",
          priority: "high",
          requiredByDate: "2026-05-25",
          siteStockAtRequest: "0",
          warehouseStockAtRequest: "0",
          toProcureQuantity: "800",
          createdById: user.id,
        },
      ]);
    }
  } catch (err) {
    logger.error({ err }, "ensureProcurementFlowSeed failed");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. PRE-CONSTRUCTION & SALES (LEADS) SEED
// ─────────────────────────────────────────────────────────────────────────────
export async function ensurePreConstructionSeed(): Promise<void> {
  try {
    const users = await db.select().from(usersTable);
    if (!users.length) return;
    const admin = users.find((u) => u.roles?.includes("admin")) || users[0]!;
    const pm = users.find((u) => u.roles?.includes("project_manager")) || users[0]!;
    const eng = users.find((u) => u.roles?.includes("engineer")) || users[0]!;

    const [project] = await db.select().from(projectsTable).limit(1);
    if (!project) return;
    const p1Id = project.id;

    logger.info("Verifying & Seeding Pre-Construction & Sales (Leads) pipeline...");

    // 0. Stage: Lead Intake (lead_creation) — Lead: Harshvardhan Singhania
    const [existingIntakeLead] = await db
      .select()
      .from(leadsTable)
      .where(eq(leadsTable.leadNumber, "LD-2026-INTAKE"))
      .limit(1);

    if (!existingIntakeLead) {
      const [newIntake] = await insertReturning(db, leadsTable, {
          leadNumber: "LD-2026-INTAKE",
          customerName: "Harshvardhan Singhania",
          company: "Singhania Logistics Parks",
          contactEmail: "h.singhania@singhanialogistics.com",
          contactPhone: "+91 99300 22114",
          projectType: "Automated Distribution Center",
          location: "Bhiwandi Outer Ring, Thane",
          budgetEstimate: "78000000",
          leadSource: "Direct Enterprise Inquiry",
          status: "new",
          stage: "lead_creation",
          priority: "urgent",
          ownerId: pm.id,
          expectedClosureDate: "2026-10-15",
          notes: "320,000 sqft warehouse with heavy floor slab loading requirement (8 MT/sqm) and integrated fire sprinkler matrix.",
        });

      if (newIntake) {
        await db.insert(leadActivitiesTable).values({
          leadId: newIntake.id,
          activityType: "call",
          title: "Inbound RFP intake call with Singhania team",
          description: "Discussed engineering feasibility of 14m clear height and rapid dock-leveler installation schedule.",
          createdById: pm.id,
        });
      }
    }

    // 1. Stage: Won & Converted Project — Lead: Sentinel Realty / Sentinel Tech Park
    const [existingWonLead] = await db
      .select()
      .from(leadsTable)
      .where(eq(leadsTable.leadNumber, "LD-2026-WON"))
      .limit(1);

    if (!existingWonLead) {
      const [wonLead] = await insertReturning(db, leadsTable, {
          leadNumber: "LD-2026-WON",
          customerName: "Girish Kulkarni",
          company: "Sentinel Realty Pvt Ltd",
          contactEmail: "g.kulkarni@sentinelrealty.in",
          contactPhone: "+91 98201 55667",
          projectType: "Commercial Fit-out",
          location: "Hinjewadi Phase 1, Pune, Maharashtra",
          budgetEstimate: "62000000",
          leadSource: "Enterprise Direct",
          status: "won",
          stage: "won",
          priority: "urgent",
          ownerId: pm.id,
          expectedClosureDate: "2026-01-10",
          wonProjectId: p1Id,
          notes: "Successfully converted enterprise RFP. Awarded full commercial fit-out contract for Sentinel Tech Park Phase 2.",
        });

      if (wonLead) {
        await db.insert(leadActivitiesTable).values([
          {
            leadId: wonLead.id,
            activityType: "meeting",
            title: "Contract award & LOI handover meeting",
            description: "Sentinel leadership handed over formal Letter of Intent (LOI) and initial mobilization token.",
            createdById: admin.id,
          },
          {
            leadId: wonLead.id,
            activityType: "note",
            title: "Project conversion executed",
            description: `Lead converted to live construction project Sentinel Tech Park — Phase 2 (ID: ${p1Id}).`,
            createdById: pm.id,
          },
        ]);

        await db.insert(siteVisitsTable).values({
          leadId: wonLead.id,
          visitDate: "2025-12-18",
          visitTime: "10:30",
          engineerId: eng.id,
          siteAddress: "Plot 42, Hinjewadi Phase 1, Pune 411057",
          latitude: 18.5913,
          longitude: 73.7389,
          measurements: "180,000 sqft across 4 floor plates. Clear ceiling height 3.85m.",
          observations: "Bare shell structure ready. MEP riser shafts identified and accessible.",
          status: "completed",
        });

        await db.insert(drawingsTable).values([
          {
            leadId: wonLead.id,
            fileName: "Sentinel_Architectural_FloorPlan_v2.dwg",
            fileType: "application/dwg",
            fileSize: 4850000,
            version: 2,
            status: "approved",
            reviewerComments: "Approved by client architect Studio Morph.",
            uploadedById: eng.id,
            reviewedById: pm.id,
          },
          {
            leadId: wonLead.id,
            fileName: "Sentinel_MEP_Schematic_Approved.pdf",
            fileType: "application/pdf",
            fileSize: 3200000,
            version: 1,
            status: "approved",
            reviewerComments: "Approved by fire safety & MEP consultants.",
            uploadedById: eng.id,
            reviewedById: pm.id,
          },
        ]);
      }
    }
  } catch (err) {
    logger.error({ err }, "ensurePreConstructionSeed failed");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. ROLES & COMPANY SETTINGS SEED
// ─────────────────────────────────────────────────────────────────────────────
async function ensureRolesAndCompanySeed(): Promise<void> {
  try {
    const existingRoles = await db.select().from(rolesTable);
    if (existingRoles.length === 0) {
      logger.info("Seeding system roles configuration...");
      await db.insert(rolesTable).values([
        {
          key: "admin",
          name: "Executive Director / Super Admin",
          description: "Complete unrestricted governance over projects, finance, procurement, and field operations.",
          permissions: ["all"],
          isSystem: true,
        },
        {
          key: "project_manager",
          name: "Senior Project Manager",
          description: "Manages project portfolio, site progress, work order approvals, and schedule compliance.",
          permissions: ["projects:write", "tasks:write", "approvals:write", "dpr:approve", "finance:read"],
          isSystem: true,
        },
        {
          key: "engineer",
          name: "Site Engineer",
          description: "Field lead on site. Submits 1-tap DPR, muster attendance, defect punch items, and drawings access.",
          permissions: ["dpr:write", "punch:write", "drawings:read", "attendance:write", "materials:read"],
          isSystem: true,
        },
        {
          key: "supervisor",
          name: "Site Supervisor / Foreman",
          description: "Muster headcount leader. Records gang trade counts, daily trade output, and field snags.",
          permissions: ["gang:write", "punch:write", "materials:request", "drawings:read"],
          isSystem: true,
        },
        {
          key: "storekeeper",
          name: "Head Site Storekeeper",
          description: "Controls physical warehouse, site inventory issues, GRN goods receipts, and material logs.",
          permissions: ["inventory:write", "grn:write", "transfer:write", "materials:write"],
          isSystem: true,
        },
        {
          key: "subcontractor",
          name: "Trade Subcontractor Partner",
          description: "Executes assigned work packages, logs joint measurements, and tracks trade claims.",
          permissions: ["subcontractor:write", "claims:write", "drawings:read"],
          isSystem: true,
        },
        {
          key: "accountant",
          name: "Financial Controller / Accountant",
          description: "Handles client RA billing, vendor 3-way matching invoices, and petty cash float.",
          permissions: ["finance:write", "billing:write", "invoices:write", "expenses:approve"],
          isSystem: true,
        },
        {
          key: "procurement_officer",
          name: "Procurement & Contracts Lead",
          description: "Manages vendor RFQs, price comparison matrices, purchase orders, and stock reorders.",
          permissions: ["procurement:write", "rfq:write", "po:write", "vendors:write"],
          isSystem: true,
        },
        {
          key: "sales_manager",
          name: "VP Business Development & Sales",
          description: "Oversees pre-construction pipeline, inbound client RFPs, site visit feasibility, and BOQ.",
          permissions: ["leads:write", "precon:write", "boq:write", "drawings:write"],
          isSystem: true,
        },
        {
          key: "qa_engineer",
          name: "QA / QC Engineer",
          description: "Manages Quality ITP checklists, stage hold-point releases, NCR inspections, and PO material QC.",
          permissions: ["quality:write", "ncr:write", "holdpoint:approve", "po:inspect", "drawings:read"],
          isSystem: true,
        },
        {
          key: "viewer",
          name: "Auditor / Client Viewer",
          description: "Read-only access across company KPIs, dashboards, and project status meters.",
          permissions: ["read:all"],
          isSystem: true,
        },
      ]);
    } else if (!existingRoles.some((r) => r.key === "qa_engineer")) {
      await db.insert(rolesTable).values({
        key: "qa_engineer",
        name: "QA / QC Engineer",
        description: "Manages Quality ITP checklists, stage hold-point releases, NCR inspections, and PO material QC.",
        permissions: ["quality:write", "ncr:write", "holdpoint:approve", "po:inspect", "drawings:read"],
        isSystem: true,
      });
    }

    const [existingCompany] = await db.select().from(companySettingsTable).limit(1);
    if (!existingCompany) {
      logger.info("Seeding company profile and billing settings...");
      await db.insert(companySettingsTable).values({
        companyName: "Turnkey 360° Solutions Pvt Ltd",
        legalEntityType: "Private Limited",
        gstin: "27AABCK1234F1Z5",
        pan: "AABCK1234F",
        cin: "U45200MH2020PTC345678",
        email: "contact@kanakturnkey.com",
        phone: "+91 98765 43210",
        website: "https://kanakturnkey.com",
        address: "Tower 4, Level 8, Tech Park, Powai",
        city: "Mumbai",
        state: "Maharashtra",
        pincode: "400076",
        country: "India",
        bankName: "HDFC Bank",
        bankAccountName: "Turnkey 360° Solutions Pvt Ltd",
        bankAccountNumber: "50200012345678",
        bankIfsc: "HDFC0000123",
        bankBranch: "Powai Branch, Mumbai",
        currency: "INR",
        currencySymbol: "₹",
        termsAndConditions: "Payment due within 30 days of certified invoice. 18% p.a. interest applicable on overdue bills.",
      });
    }

    const allUsers = await db.select().from(usersTable);
    const { hash, salt } = hashPassword("Kanak@123");
    for (const u of allUsers) {
      const updates: any = {};
      if (!u.passwordHash) {
        updates.passwordHash = hash;
        updates.passwordSalt = salt;
      }
      if (!u.status) updates.status = "active";
      if (Object.keys(updates).length > 0) {
        await db.update(usersTable).set(updates).where(eq(usersTable.id, u.id));
      }
    }
  } catch (err) {
    logger.error({ err }, "ensureRolesAndCompanySeed failed");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 8B. SPRINT 4: ENTERPRISE MOAT SEED (Workers, Equipment, Client Portal)
// ─────────────────────────────────────────────────────────────────────────────
export async function ensureSprint4Seed(): Promise<void> {
  try {
    const [project] = await db.select().from(projectsTable).limit(1);
    const users = await db.select().from(usersTable);
    if (!project || !users.length) return;

    const projectId = project.id;
    const admin = users.find((u) => u.roles?.includes("admin")) || users[0]!;
    const pm = users.find((u) => u.roles?.includes("project_manager")) || users[0]!;
    const supervisor = users.find((u) => u.roles?.includes("supervisor")) || users[0]!;

    // 1. Seed Workers
    const existingWorkers = await db.select().from(workersTable).limit(1);
    if (existingWorkers.length === 0) {
      logger.info("Seeding initial skilled & unskilled workers register...");
      const seededWorkers = await insertReturning(db, workersTable, [
          {
            workerCode: "WRK-001",
            name: "Ramesh Kumar",
            trade: "Mason",
            agencyName: "Apex Civil Force",
            phone: "+91 98701 11001",
            idProofType: "Aadhaar",
            idProofNumber: "4521 8890 1234",
            esicNumber: "31001234560000001",
            pfNumber: "MH/PUN/0012345/001",
            dailyWageRate: "850.00",
            status: "active",
            createdById: admin.id,
          },
          {
            workerCode: "WRK-002",
            name: "Deepak Sharma",
            trade: "Carpenter",
            agencyName: "FineLine Interiors Crew",
            phone: "+91 98702 22002",
            idProofType: "Aadhaar",
            idProofNumber: "3210 9980 4321",
            esicNumber: "31001234560000002",
            pfNumber: "MH/PUN/0012345/002",
            dailyWageRate: "900.00",
            status: "active",
            createdById: admin.id,
          },
          {
            workerCode: "WRK-003",
            name: "Mohammad Aslam",
            trade: "Electrician",
            agencyName: "Voltech Power Systems",
            phone: "+91 98703 33003",
            idProofType: "Aadhaar",
            idProofNumber: "6789 1234 5678",
            esicNumber: "31001234560000003",
            pfNumber: "MH/PUN/0012345/003",
            dailyWageRate: "950.00",
            status: "active",
            createdById: admin.id,
          },
          {
            workerCode: "WRK-004",
            name: "Ganesh Patil",
            trade: "Plumber",
            agencyName: "Direct Site Labour",
            phone: "+91 98704 44004",
            idProofType: "Aadhaar",
            idProofNumber: "7890 2345 6789",
            esicNumber: "31001234560000004",
            pfNumber: "MH/PUN/0012345/004",
            dailyWageRate: "850.00",
            status: "active",
            createdById: admin.id,
          },
          {
            workerCode: "WRK-005",
            name: "Manoj Yadav",
            trade: "Welder",
            agencyName: "Steelcraft Fabrication",
            phone: "+91 98705 55005",
            idProofType: "Aadhaar",
            idProofNumber: "8901 3456 7890",
            dailyWageRate: "900.00",
            status: "active",
            createdById: admin.id,
          },
          {
            workerCode: "WRK-006",
            name: "Santosh Sutar",
            trade: "Painter",
            agencyName: "ColorPro Finishes",
            phone: "+91 98706 66006",
            idProofType: "Aadhaar",
            idProofNumber: "9012 4567 8901",
            dailyWageRate: "800.00",
            status: "active",
            createdById: admin.id,
          },
          {
            workerCode: "WRK-007",
            name: "Sunil Gawli",
            trade: "Barbender",
            agencyName: "Apex Civil Force",
            phone: "+91 98707 77007",
            idProofType: "Aadhaar",
            idProofNumber: "1234 5678 9012",
            dailyWageRate: "850.00",
            status: "active",
            createdById: admin.id,
          },
          {
            workerCode: "WRK-008",
            name: "Bablu Soren",
            trade: "Helper",
            agencyName: "Direct Site Labour",
            phone: "+91 98708 88008",
            idProofType: "Aadhaar",
            idProofNumber: "2345 6789 0123",
            dailyWageRate: "650.00",
            status: "active",
            createdById: admin.id,
          },
        ]);

      // Seed recent attendance records
      const today = new Date().toISOString().slice(0, 10);
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      const attRows: any[] = [];

      for (const w of seededWorkers) {
        attRows.push({
          workerId: w.id,
          projectId,
          attendanceDate: today,
          status: w.id % 4 === 0 ? "half_day" : "present",
          overtimeHours: w.id % 2 === 0 ? "2.00" : "0.00",
          shift: "day",
          supervisorId: supervisor.id,
          remarks: "Standard morning shift verified on site",
        });
        attRows.push({
          workerId: w.id,
          projectId,
          attendanceDate: yesterday,
          status: "present",
          overtimeHours: "0.00",
          shift: "day",
          supervisorId: supervisor.id,
          remarks: "Full shift worked",
        });
      }
      await db.insert(workerAttendanceTable).values(attRows);
    }

    // 2. Seed Equipment & Machinery
    const existingEq = await db.select().from(equipmentTable).limit(1);
    if (existingEq.length === 0) {
      logger.info("Seeding plant & machinery equipment register...");
      const seededEquipment = await insertReturning(db, equipmentTable, [
          {
            assetCode: "CON-001",
            name: "Universal Concrete Mixer 10/7 with Hydraulic Hopper",
            category: "concrete",
            ownershipType: "hired",
            rateType: "daily",
            rate: "1800.00",
            projectId,
            operatorName: "Mohan Lal",
            status: "operational",
            createdById: admin.id,
          },
          {
            assetCode: "LIF-001",
            name: "Tower Builder Hoist 1-Ton Capacity (Dual Cage)",
            category: "lifting",
            ownershipType: "hired",
            rateType: "daily",
            rate: "2500.00",
            projectId,
            operatorName: "Sunil Shinde",
            status: "operational",
            createdById: admin.id,
          },
          {
            assetCode: "POW-001",
            name: "Kirloskar Green Silent Diesel Generator 62.5 kVA",
            category: "power",
            ownershipType: "owned",
            rateType: "daily",
            rate: "3200.00",
            projectId,
            operatorName: "Site Electrician Gang",
            status: "operational",
            createdById: admin.id,
          },
          {
            assetCode: "SCF-001",
            name: "Heavy Duty Cuplock Scaffolding & Walkway Planks Set (5,000 sqft)",
            category: "scaffolding",
            ownershipType: "hired",
            rateType: "daily",
            rate: "1200.00",
            projectId,
            operatorName: "Scaffolding Team",
            status: "operational",
            createdById: admin.id,
          },
          {
            assetCode: "TLS-001",
            name: "Chicago Pneumatic Industrial Rotary Screw Air Compressor",
            category: "tools",
            ownershipType: "owned",
            rateType: "daily",
            rate: "800.00",
            projectId,
            operatorName: "Finishing Crew",
            status: "operational",
            createdById: admin.id,
          },
        ]);

      // Seed usage logs
      const today = new Date().toISOString().slice(0, 10);
      for (const eqItem of seededEquipment) {
        await db.insert(equipmentUsageLogsTable).values({
          equipmentId: eqItem.id,
          projectId,
          logDate: today,
          hoursOperated: "7.50",
          fuelConsumedLiters: eqItem.category === "power" ? "35.00" : "12.00",
          fuelCost: eqItem.category === "power" ? "3220.00" : "1104.00",
          breakdownHours: "0.00",
          operatorName: eqItem.operatorName,
          remarks: "Continuous operation during RCC slab pour and vibrator running",
          loggedById: pm.id,
        });
      }
    }

    // 3. Seed Client Material Finish Approvals
    const existingMatApprovals = await db.select().from(clientMaterialApprovalsTable).limit(1);
    if (existingMatApprovals.length === 0) {
      logger.info("Seeding client finish approvals & samples...");
      await db.insert(clientMaterialApprovalsTable).values([
        {
          projectId,
          category: "flooring",
          itemDescription: "Executive Cabin Floor: 1200x600mm Glazed Vitrified Tiles",
          brandSpecification: "Kajaria Eternity — Statuario Roma Satin Matte Finish",
          samplePhotoUrl: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=800&q=80",
          locationTag: "Level 3 - MD Cabin & Boardroom",
          clientStatus: "approved",
          clientRemarks: "Approved sample batch #KJR-2026-A1. Ensure 3mm tile spacer joint with epoxy grout.",
          clientActionAt: new Date(),
          submittedById: pm.id,
        },
        {
          projectId,
          category: "sanitary",
          itemDescription: "Executive Washrooms: Wall-Hung Water Closet with Pneumatic Dual Flush",
          brandSpecification: "Kohler Veil Rimless Wall-Hung with Geberit Sigma Concealed Cistern",
          samplePhotoUrl: "https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=800&q=80",
          locationTag: "Level 3 - Director Restrooms",
          clientStatus: "sample_requested",
          clientRemarks: "Physical mock-up display requested at site mock-up zone before bulk order.",
          submittedById: pm.id,
        },
        {
          projectId,
          category: "paint",
          itemDescription: "Perimeter Office Walls: Low-VOC Acrylic Luxury Emulsion",
          brandSpecification: "Asian Paints Royale Touche — Morning Frost (Code: L142)",
          samplePhotoUrl: "https://images.unsplash.com/photo-1562654501-a0ccc0fc3fb1?auto=format&fit=crop&w=800&q=80",
          locationTag: "Open Plan Workstation Areas",
          clientStatus: "approved",
          clientRemarks: "Swatch approved under 4000K LED lighting.",
          clientActionAt: new Date(),
          submittedById: pm.id,
        },
        {
          projectId,
          category: "joinery",
          itemDescription: "Conference Room Partitions: 12mm Acoustic Toughened Laminated Glass",
          brandSpecification: "Saint-Gobain Planilaque Evolution with Dorma Floor Spring Hardware",
          samplePhotoUrl: "https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=800&q=80",
          locationTag: "Conference Rooms A & B",
          clientStatus: "pending",
          submittedById: pm.id,
        },
      ]);
    }

    // 4. Seed Digital Handover Dossier
    const existingHandover = await db.select().from(clientHandoverItemsTable).limit(1);
    if (existingHandover.length === 0) {
      logger.info("Seeding digital handover dossier...");
      await db.insert(clientHandoverItemsTable).values([
        {
          projectId,
          category: "as_built_drawing",
          title: "As-Built Electrical Power Distribution & Cable Tray Layout (DWG/PDF)",
          documentUrl: "/uploads/handover_electrical_asbuilt_rev1.pdf",
          vendorName: "Voltech Power Systems",
          warrantyPeriodYears: "2.0",
          verified: true,
        },
        {
          projectId,
          category: "test_report",
          title: "HVAC VRV Hydrostatic Pressure & Air Balancing Commissioning Report",
          documentUrl: "/uploads/handover_hvac_balancing_cert.pdf",
          vendorName: "BlueStar MEP Contracting",
          warrantyPeriodYears: "1.0",
          verified: true,
        },
        {
          projectId,
          category: "warranty_cert",
          title: "UL-Listed 2-Hour Fire Rated Steel Doorset Warranty Certificate",
          documentUrl: "/uploads/handover_fire_doors_warranty.pdf",
          vendorName: "Shakti Hormann Doors",
          warrantyPeriodYears: "5.0",
          verified: true,
        },
        {
          projectId,
          category: "om_manual",
          title: "Daikin VRV-IV X Operation & Preventative Maintenance Manual",
          documentUrl: "/uploads/handover_daikin_vrv_manual.pdf",
          vendorName: "Daikin India",
          warrantyPeriodYears: "3.0",
          verified: true,
        },
      ]);
    }
  } catch (err) {
    logger.error({ err }, "ensureSprint4Seed failed");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 8B. SPRINT 5: COMMERCIAL BILLING & ADVANCED CLIENT PORTAL SEED
// ─────────────────────────────────────────────────────────────────────────────
export async function ensureSprint5Seed(): Promise<void> {
  try {
    const [project] = await db.select().from(projectsTable).limit(1);
    const users = await db.select().from(usersTable);
    const vendors = await db.select().from(vendorsTable);
    if (!project || !users.length) return;

    const projectId = project.id;
    const admin = users.find((u) => u.roles?.includes("admin")) || users[0]!;
    const pm = users.find((u) => u.roles?.includes("project_manager")) || users[0]!;
    const vApex = vendors.find((v) => v.name.includes("Apex")) || vendors[0] || null;
    const vFineLine = vendors.find((v) => v.name.includes("FineLine")) || vendors[1] || vendors[0] || null;

    // 1. Subcontractor Work Orders
    const existingWOs = await db.select().from(subcontractorWorkOrdersTable).limit(1);
    if (existingWOs.length === 0) {
      logger.info("Seeding formal subcontractor work orders & contract scope...");
      const [wo1] = await insertReturning(db, subcontractorWorkOrdersTable, {
          woNumber: "WO-2026-001",
          projectId,
          vendorId: vApex ? vApex.id : null,
          trade: "HVAC",
          title: "HVAC VRV Piping & Indoor Cassette Commissioning",
          scopeOfWork: "Complete refrigerant copper piping (R410A), hydrostatic testing, condensate drainage, and indoor unit hanging on 3rd & 4th floors.",
          contractAmount: "1250000.00",
          retentionPercent: "5.00",
          tdsRatePercent: "2.00",
          mobilizationAdvance: "125000.00",
          startDate: "2026-02-01",
          endDate: "2026-05-30",
          status: "active",
          acceptedAt: new Date("2026-02-03T10:00:00Z"),
          termsAndConditions: "1. 5% Retention withheld until DLP completion.\n2. 2% TDS deducted under Section 194C.\n3. Pressure hold test certificate mandatory prior to false ceiling closure.",
          createdById: pm.id,
        });

      if (wo1) {
        await db.insert(subcontractorWorkOrderItemsTable).values([
          {
            woId: wo1.id,
            itemCode: "HVAC-VRV-01",
            description: "Refrigerant High-Pressure Grade Copper Piping with Aeroflex Insulation",
            quantity: "450.000",
            unit: "Rft",
            unitRate: "1200.00",
            totalAmount: "540000.00",
            remarks: "Mandatory nitrogen purging during brazing",
          },
          {
            woId: wo1.id,
            itemCode: "HVAC-IDU-02",
            description: "Daikin 4-Way Blow Cassette Indoor Unit Erection & Levelling",
            quantity: "16.000",
            unit: "Nos",
            unitRate: "28000.00",
            totalAmount: "448000.00",
            remarks: "Includes anti-vibration spring isolators",
          },
          {
            woId: wo1.id,
            itemCode: "HVAC-TST-03",
            description: "Nitrogen Pressure Hold Testing (550 PSI) & Vacuum Dehydration",
            quantity: "1.000",
            unit: "Lot",
            unitRate: "262000.00",
            totalAmount: "262000.00",
            remarks: "48-hour pressure hold test with digital datalogger",
          },
        ]);
      }

      const [wo2] = await insertReturning(db, subcontractorWorkOrdersTable, {
          woNumber: "WO-2026-002",
          projectId,
          vendorId: vFineLine ? vFineLine.id : null,
          trade: "Carpentry",
          title: "Acoustic Partition Wall & Gypsum Ceiling Works",
          scopeOfWork: "Drywall metal stud framing (Gypsteel Ultra), 12mm Saint-Gobain acoustic gypsum board, and Armstrong mineral fiber false ceiling.",
          contractAmount: "850000.00",
          retentionPercent: "5.00",
          tdsRatePercent: "2.00",
          mobilizationAdvance: "85000.00",
          startDate: "2026-02-15",
          endDate: "2026-05-15",
          status: "active",
          acceptedAt: new Date("2026-02-18T14:30:00Z"),
          termsAndConditions: "1. 5% Retention withheld until final handover.\n2. All cutouts for diffusers and lights to be accurately reinforced.",
          createdById: pm.id,
        });

      if (wo2) {
        await db.insert(subcontractorWorkOrderItemsTable).values([
          {
            woId: wo2.id,
            itemCode: "DRY-PART-01",
            description: "Double Skin Acoustic Drywall Partition (STC 44)",
            quantity: "650.000",
            unit: "sqft",
            unitRate: "850.00",
            totalAmount: "552500.00",
            remarks: "Glass wool 48kg/m3 insulation core",
          },
          {
            woId: wo2.id,
            itemCode: "ARM-CEIL-02",
            description: "Armstrong Optima MicroLook 600x600 False Ceiling",
            quantity: "350.000",
            unit: "sqft",
            unitRate: "850.00",
            totalAmount: "297500.00",
            remarks: "With silhouette grid profile",
          },
        ]);
      }
    }

    // 2. Retention Records
    const existingRet = await db.select().from(retentionRecordsTable).limit(1);
    if (existingRet.length === 0) {
      logger.info("Seeding retention money register (client & subcontractor)...");
      const today = new Date().toISOString().slice(0, 10);
      const maturity = new Date();
      maturity.setMonth(maturity.getMonth() + 12);

      await db.insert(retentionRecordsTable).values([
        {
          projectId,
          entityType: "client",
          billNumber: "RA-2026-001",
          grossBillAmount: "2450000.00",
          retentionPercent: "5.00",
          retentionAmount: "122500.00",
          withheldDate: "2026-03-31",
          dlpMonths: 12,
          maturityDate: maturity.toISOString().slice(0, 10),
          releaseStage: "stage_1_handover",
          status: "withheld",
          notes: "5% Retention withheld by client Sentinel Realty on RA-01 milestone billing",
        },
        {
          projectId,
          entityType: "subcontractor",
          billNumber: "SC-BILL-002",
          grossBillAmount: "650000.00",
          retentionPercent: "5.00",
          retentionAmount: "32500.00",
          withheldDate: "2026-04-10",
          dlpMonths: 12,
          maturityDate: maturity.toISOString().slice(0, 10),
          releaseStage: "stage_1_handover",
          status: "withheld",
          notes: "5% Subcontractor retention withheld on Apex HVAC piping installation",
        },
      ]);
    }

    // 3. Client RFIs (Queries & Clarifications)
    const existingRfis = await db.select().from(clientRfisTable).limit(1);
    if (existingRfis.length === 0) {
      logger.info("Seeding client requests for information (RFI) channel...");
      await db.insert(clientRfisTable).values([
        {
          projectId,
          rfiNumber: "RFI-CLI-2026-001",
          subject: "Level 2 Executive Lounge Acoustic Glass Spec Confirmation",
          category: "finish_selection",
          question: "Kindly verify if the proposed Saint-Gobain 12mm double glazing partition meets the 42 dB STC acoustic attenuation standard required for video conferencing.",
          proposedSolution: "Recommend laminated Saint-Gobain Planilaque Cool-Lite double glazing with acoustic PVB interlayer.",
          drawingReference: "DWG-L2-INT-004 Rev-2",
          clientContactName: "Girish Kulkarni (Client Director)",
          clientContactEmail: "g.kulkarni@sentinelrealty.in",
          priority: "high",
          dueDate: "2026-04-15",
          status: "responded",
          response: "Confirmed: The specified acoustic partition achieves 44 dB STC, exceeding the 42 dB contractual threshold. Test certificate uploaded in Handover Dossier.",
          respondedById: pm.id,
          respondedAt: new Date("2026-04-14T11:00:00Z"),
        },
        {
          projectId,
          rfiNumber: "RFI-CLI-2026-002",
          subject: "Reception Backlit Onyx Marble Lighting Lux Level Query",
          category: "mep",
          question: "Architectural drawings indicate 3000K warm white LED sheet behind translucent onyx. Please confirm dimmable DALI driver compatibility.",
          proposedSolution: "Utilize Philips Hue DALI-2 addressable drivers wired to main lighting controller.",
          drawingReference: "DWG-L1-ELEC-009",
          clientContactName: "Aditi Sen (Lead Architect)",
          clientContactEmail: "aditi@studiomorph.in",
          priority: "medium",
          dueDate: "2026-05-01",
          status: "in_review",
        },
      ]);
    }

    // 4. Client DLP Warranty Defects
    const existingDefects = await db.select().from(clientDlpDefectsTable).limit(1);
    if (existingDefects.length === 0) {
      logger.info("Seeding client DLP warranty defect records...");
      await db.insert(clientDlpDefectsTable).values([
        {
          projectId,
          defectNumber: "DEF-2026-001",
          title: "Executive Boardroom Door Hydraulic Closer Tension",
          location: "Level 1 Boardroom Entry",
          trade: "Carpentry",
          description: "Dorma floor spring closing speed requires re-calibration to avoid latch slamming.",
          severity: "cosmetic",
          reportedByClientName: "Sentinel Facilities Admin",
          reportedDate: "2026-04-20",
          status: "rectified",
          rectificationNotes: "Re-adjusted hydraulic valve screw 2 and tested latching cycle: 100% smooth.",
          rectifiedDate: "2026-04-21",
        },
        {
          projectId,
          defectNumber: "DEF-2026-002",
          title: "Cafeteria Sink Sensor Faucet Flow Rate Calibration",
          location: "Level 2 Cafeteria Wash Area",
          trade: "Plumbing",
          description: "Sensor faucet on basin #3 triggers intermittently.",
          severity: "minor",
          reportedByClientName: "Sentinel Facilities Admin",
          reportedDate: "2026-04-25",
          status: "reported",
        },
      ]);
    }
  } catch (err) {
    logger.error({ err }, "ensureSprint5Seed failed");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 8C. SPRINT 6: ENTERPRISE & TURNKEY EXCELLENCE SEED
// ─────────────────────────────────────────────────────────────────────────────
export async function ensureSprint6Seed(): Promise<void> {
  try {
    const [project] = await db.select().from(projectsTable).limit(1);
    if (!project) return;
    const projectId = project.id;

    // 1. Branches
    const existingBranches = await db.select().from(branchesTable).limit(1);
    if (existingBranches.length === 0) {
      logger.info("Seeding multi-branch corporate regional offices...");
      await db.insert(branchesTable).values([
        {
          code: "MUM-HQ",
          name: "Mumbai Headquarters & Western Hub",
          city: "Mumbai",
          state: "Maharashtra",
          gstin: "27AABCK1234F1Z5",
          address: "Tower 4, Level 8, Tech Park, Powai, Mumbai 400076",
          phone: "+91 22 6123 4567",
          email: "mumbai.hq@turnkey360.in",
          isHeadquarters: true,
          status: "active",
        },
        {
          code: "BLR-01",
          name: "Bengaluru Tech Hub & Southern Regional Office",
          city: "Bengaluru",
          state: "Karnataka",
          gstin: "29AABCK1234F1Z1",
          address: "Prestige Meridian, 100 Feet Road, Indiranagar, Bengaluru 560038",
          phone: "+91 80 4123 7890",
          email: "bangalore@turnkey360.in",
          isHeadquarters: false,
          status: "active",
        },
        {
          code: "DEL-01",
          name: "Delhi-NCR Commercial Interiors Division",
          city: "Gurugram",
          state: "Haryana",
          gstin: "06AABCK1234F1Z8",
          address: "DLF Cyber City, Building 10, Tower B, Gurugram 122002",
          phone: "+91 124 456 7890",
          email: "delhi.ncr@turnkey360.in",
          isHeadquarters: false,
          status: "active",
        },
        {
          code: "HYD-01",
          name: "Hyderabad IT Corridor Regional Operations",
          city: "Hyderabad",
          state: "Telangana",
          gstin: "36AABCK1234F1Z3",
          address: "HITEC City Phase 2, Mindspace Madhapur, Hyderabad 500081",
          phone: "+91 40 6789 0123",
          email: "hyderabad@turnkey360.in",
          isHeadquarters: false,
          status: "active",
        },
      ]);
    }

    // 2. Associate project to HQ branch if not set
    const [hq] = await db.select().from(branchesTable).where(eq(branchesTable.code, "MUM-HQ")).limit(1);
    if (hq && !(project as any).branchId) {
      await db.update(projectsTable).set({ branchId: hq.id } as any).where(eq(projectsTable.id, projectId));
    }

    // 3. CPM Schedule Tasks
    const existingCpm = await db.select().from(cpmScheduleTasksTable).where(eq(cpmScheduleTasksTable.projectId, projectId)).limit(1);
    if (existingCpm.length === 0) {
      logger.info("Seeding CPM schedule network & critical path tasks...");
      const today = new Date();
      const addDays = (d: Date, n: number) => {
        const copy = new Date(d);
        copy.setDate(copy.getDate() + n);
        return copy.toISOString().slice(0, 10);
      };

      await db.insert(cpmScheduleTasksTable).values([
        {
          projectId,
          wbsCode: "1.1",
          name: "Site Handover, Protection & Strip-out Demolition",
          trade: "Civil",
          durationDays: 5,
          plannedStart: addDays(today, -30),
          plannedFinish: addDays(today, -25),
          actualStart: addDays(today, -30),
          actualFinish: addDays(today, -25),
          progressPercent: "100.00",
          predecessorIds: "[]",
          isCritical: true,
          status: "completed",
        },
        {
          projectId,
          wbsCode: "1.2",
          name: "Floor Screeding, Levelling & Anti-fracture Membrane",
          trade: "Civil",
          durationDays: 7,
          plannedStart: addDays(today, -25),
          plannedFinish: addDays(today, -18),
          actualStart: addDays(today, -25),
          actualFinish: addDays(today, -17),
          progressPercent: "100.00",
          predecessorIds: "[1]",
          isCritical: true,
          status: "completed",
        },
        {
          projectId,
          wbsCode: "2.1",
          name: "Gypsum False Ceiling Primary Framing & Suspensions",
          trade: "Ceilings",
          durationDays: 6,
          plannedStart: addDays(today, -18),
          plannedFinish: addDays(today, -12),
          actualStart: addDays(today, -17),
          actualFinish: addDays(today, -11),
          progressPercent: "100.00",
          predecessorIds: "[2]",
          isCritical: false,
          status: "completed",
        },
        {
          projectId,
          wbsCode: "2.2",
          name: "Electrical Primary Conduit & Heavy Duty Cable Trays",
          trade: "Electrical",
          durationDays: 8,
          plannedStart: addDays(today, -18),
          plannedFinish: addDays(today, -10),
          actualStart: addDays(today, -17),
          actualFinish: addDays(today, -9),
          progressPercent: "100.00",
          predecessorIds: "[2]",
          isCritical: true,
          status: "completed",
        },
        {
          projectId,
          wbsCode: "3.1",
          name: "HVAC High-side Ducting, Dampers & VRV Piping",
          trade: "HVAC",
          durationDays: 9,
          plannedStart: addDays(today, -10),
          plannedFinish: addDays(today, -1),
          actualStart: addDays(today, -9),
          progressPercent: "85.00",
          predecessorIds: "[4]",
          isCritical: true,
          status: "in_progress",
        },
        {
          projectId,
          wbsCode: "3.2",
          name: "Fire Fighting Sprinkler Drops & Smoke Detectors",
          trade: "Fire Fighting",
          durationDays: 4,
          plannedStart: addDays(today, -1),
          plannedFinish: addDays(today, 3),
          progressPercent: "10.00",
          predecessorIds: "[5]",
          isCritical: false,
          status: "in_progress",
        },
        {
          projectId,
          wbsCode: "4.1",
          name: "Drywall Partitions & Acoustic Rockwool Insulation",
          trade: "Civil",
          durationDays: 8,
          plannedStart: addDays(today, -1),
          plannedFinish: addDays(today, 7),
          progressPercent: "20.00",
          predecessorIds: "[5]",
          isCritical: true,
          status: "in_progress",
        },
        {
          projectId,
          wbsCode: "4.2",
          name: "Saint-Gobain Glass Glazing & Aluminium Partitions",
          trade: "Finishing",
          durationDays: 6,
          plannedStart: addDays(today, 7),
          plannedFinish: addDays(today, 13),
          progressPercent: "0.00",
          predecessorIds: "[7]",
          isCritical: true,
          status: "not_started",
        },
        {
          projectId,
          wbsCode: "5.1",
          name: "Modular Workstations & Executive Cabin Joinery",
          trade: "Carpentry",
          durationDays: 7,
          plannedStart: addDays(today, 13),
          plannedFinish: addDays(today, 20),
          progressPercent: "0.00",
          predecessorIds: "[8]",
          isCritical: true,
          status: "not_started",
        },
        {
          projectId,
          wbsCode: "5.2",
          name: "Premium Paint Finishes (Royale Luxury Emulsion)",
          trade: "Painting",
          durationDays: 5,
          plannedStart: addDays(today, 13),
          plannedFinish: addDays(today, 18),
          progressPercent: "0.00",
          predecessorIds: "[8]",
          isCritical: false,
          status: "not_started",
        },
        {
          projectId,
          wbsCode: "6.1",
          name: "Electrical Light Fixtures, Switchgear & Commissioning",
          trade: "Electrical",
          durationDays: 4,
          plannedStart: addDays(today, 20),
          plannedFinish: addDays(today, 24),
          progressPercent: "0.00",
          predecessorIds: "[9, 10]",
          isCritical: true,
          status: "not_started",
        },
        {
          projectId,
          wbsCode: "6.2",
          name: "Air Balancing, Deep Cleaning & Digital Client Handover",
          trade: "Finishing",
          durationDays: 3,
          plannedStart: addDays(today, 24),
          plannedFinish: addDays(today, 27),
          progressPercent: "0.00",
          predecessorIds: "[11]",
          isCritical: true,
          status: "not_started",
        },
      ]);
    }

    // 4. Sample Smart BOQ Takeoff
    const existingTakeoff = await db.select().from(boqTakeoffsTable).limit(1);
    if (existingTakeoff.length === 0) {
      logger.info("Seeding AI smart BOQ takeoff model...");
      const items = [
        { itemCode: "CIV-01", trade: "Civil & Flooring", description: "Italian Bottochino Marble flooring with diamond polishing", unit: "sqft", quantity: 5250, unitRate: 380, totalAmount: 1995000 },
        { itemCode: "CEIL-01", trade: "False Ceiling", description: "Armstrong Mineral Fiber Acoustic False Ceiling 600x600mm", unit: "sqft", quantity: 4600, unitRate: 135, totalAmount: 621000 },
        { itemCode: "GLZ-01", trade: "Glazing & Partitions", description: "Saint-Gobain 12mm Toughened Clear Glass Partitions", unit: "sqft", quantity: 1400, unitRate: 290, totalAmount: 406000 },
        { itemCode: "HVAC-01", trade: "HVAC & Ventilation", description: "Daikin VRV Cassette Air Conditioning units with GI sheet ducting", unit: "TR", quantity: 31, unitRate: 52000, totalAmount: 1612000 },
        { itemCode: "ELEC-01", trade: "Electrical & Data", description: "Havells FRLS Copper Wiring, Schneider modular switches", unit: "points", quantity: 111, unitRate: 1750, totalAmount: 194250 },
        { itemCode: "FURN-01", trade: "Modular Joinery", description: "Linear modular workstations with acoustic fabric pinboards", unit: "seats", quantity: 66, unitRate: 19500, totalAmount: 1287000 },
        { itemCode: "PNT-01", trade: "Finishing & Paint", description: "Asian Paints Royale Luxury Emulsion over wall putty", unit: "sqft", quantity: 13000, unitRate: 48, totalAmount: 624000 },
      ];

      await db.insert(boqTakeoffsTable).values({
        projectId,
        title: "Executive Office 5,000 Sqft Turnkey Specification",
        promptText: "Grade-A corporate office with Italian marble, Armstrong acoustic ceiling, Saint-Gobain 12mm glass partitions, Daikin VRV, and 60 workstations.",
        spaceType: "commercial_office",
        carpetAreaSqft: "5000.00",
        estimatedCost: "6739250.00",
        takeoffItemsJson: JSON.stringify(items),
        status: "generated",
        createdById: 1,
      });
    }
  } catch (err) {
    logger.error({ err }, "ensureSprint6Seed failed");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 9. MAIN SEED IF EMPTY (1 Golden Project & Full Multi-Role Workflow)
// ─────────────────────────────────────────────────────────────────────────────
export async function seedIfEmpty(): Promise<void> {
  try {
    const existingUsers = await db.select().from(usersTable);
    const projects = await db.select().from(projectsTable);

    // Ensure QA/QC Engineer role user exists and Ananya Rao has qa_engineer assigned
    let qaUser = existingUsers.find((u) => u.activeRole === "qa_engineer" || u.roles?.includes("qa_engineer"));
    if (!existingUsers.some((u) => u.email === "meera.nair@kanak.in") && existingUsers.length > 0) {
      const { hash: qaHash, salt: qaSalt } = hashPassword("Kanak@123");
      await db
        .insert(usersTable)
        .ignore()
        .values({
          email: "meera.nair@kanak.in",
          name: "Meera Nair",
          avatarUrl: null,
          passwordHash: qaHash,
          passwordSalt: qaSalt,
          phone: "+91 98211 11224",
          designation: "Lead QA / QC Engineer",
          department: "Quality Assurance & Control",
          roles: ["qa_engineer", "viewer"],
          activeRole: "qa_engineer",
          status: "active",
        });
      const [insertedQa] = await db
        .select()
        .from(usersTable)
        .where(eq(usersTable.email, "meera.nair@kanak.in"))
        .limit(1);
      if (insertedQa) qaUser = insertedQa;
    }
    const adminRec = existingUsers.find((u) => u.email === "ananya.rao@kanak.in");
    if (adminRec && Array.isArray(adminRec.roles) && !adminRec.roles.includes("qa_engineer")) {
      await db
        .update(usersTable)
        .set({ roles: [...adminRec.roles, "qa_engineer"] })
        .where(eq(usersTable.id, adminRec.id));
    }

    // Ensure golden project & any existing projects have dual baselines and core role assignments populated
    const pmUser = existingUsers.find((u) => u.roles?.includes("project_manager")) || existingUsers[1] || existingUsers[0];
    const engUser = existingUsers.find((u) => u.roles?.includes("engineer")) || existingUsers[2] || existingUsers[0];
    const supUser = existingUsers.find((u) => u.roles?.includes("supervisor")) || existingUsers[7] || existingUsers[0];

    for (const p of projects) {
      const updates: Record<string, unknown> = {};
      if (!p.contractValue) updates.contractValue = p.budget || "62226650.00";
      if (!p.approvedBudget) updates.approvedBudget = p.budget || "62226650.00";
      if (!p.projectManagerId && pmUser) updates.projectManagerId = pmUser.id;
      if (!p.siteEngineerId && engUser) updates.siteEngineerId = engUser.id;
      if (!p.siteSupervisorId && supUser) updates.siteSupervisorId = supUser.id;
      if (!p.qaEngineerId && (qaUser || engUser)) updates.qaEngineerId = (qaUser || engUser)!.id;
      if (Object.keys(updates).length > 0) {
        await db.update(projectsTable).set(updates).where(eq(projectsTable.id, p.id));
      }
    }

    // Restore Project 232 for Lead 232 (Rajesh Kumar) if it was previously removed
    const [lead232] = await db.select().from(leadsTable).where(eq(leadsTable.id, 232)).limit(1);
    if (lead232) {
      const [proj232] = await db.select().from(projectsTable).where(eq(projectsTable.id, 232)).limit(1);
      if (!proj232) {
        logger.info("Restoring converted Project 232 for Lead 232 (Rajesh Kumar) with final negotiated value...");
        const [restored] = await insertReturning(db, projectsTable, {
            id: 232,
            name: "Rajesh Kumar — Commercial Building Construction",
            type: "Commercial Building",
            location: "Hinjewadi Phase 2, Pune, Maharashtra",
            clientName: "RK Constructions Pvt. Ltd.",
            startDate: "2026-11-20",
            endDate: "2027-09-15",
            budget: "6881200.00",
            contractValue: "8000000.00",
            approvedBudget: "6881200.00",
            description: "Converted from lead LD-20261120-0009.",
            status: "execution",
            progress: 15,
            teamSize: 24,
            projectManagerId: pmUser?.id ?? 2,
            siteEngineerId: engUser?.id ?? 3,
            siteSupervisorId: supUser?.id ?? 8,
            qaEngineerId: engUser?.id ?? 3,
            createdById: existingUsers[0]?.id ?? 1,
          });

        if (restored) {
          await db.update(leadsTable).set({ wonProjectId: restored.id, status: "won" }).where(eq(leadsTable.id, 232));
          await db.insert(stakeholdersTable).values({
            projectId: restored.id,
            name: "Rajesh Kumar",
            email: lead232.contactEmail || "rajesh.kumar@rkconstructions.com",
            phone: lead232.contactPhone || "+91 98220 12345",
            organization: "RK Constructions Pvt. Ltd.",
            role: "Client",
            accessLevel: "read",
          });
        }
      }
    }

    if (existingUsers.length >= 10 && projects.length > 0) {
      logger.info("Users and projects active, verifying supplementary tables...");
      await ensureWarehouseSeed();
      await ensureProcurementFlowSeed();
      await ensureFinanceSeed();
      await ensureTrack1ClientBillingSeed();
      await ensureTrack2VendorInvoicingSeed();
      await ensureTrack3PettyCashSeed();
      await ensurePreConstructionSeed();
      await ensureRolesAndCompanySeed();
      await ensureSprint4Seed();
      await ensureSprint5Seed();
      await ensureSprint6Seed();
      await ensureSaasPlatformSeed();
      return;
    }
  } catch (error: any) {
    logger.warn({ err: error?.message || error }, "Database check failed, continuing with full seed...");
  }

  logger.info("Executing clean single-project seed for all 10 roles...");

  // Password for all seeded users
  const { hash, salt } = hashPassword("Kanak@123");

  // 1. Seed All 11 Users
  await db
    .insert(usersTable)
    .ignore()
    .values([
      {
        email: "ananya.rao@kanak.in",
        name: "Ananya Rao",
        avatarUrl: null,
        passwordHash: hash,
        passwordSalt: salt,
        phone: "+91 98201 11223",
        designation: "Managing Director & CEO",
        department: "Executive Management",
        roles: [
          "admin",
          "project_manager",
          "sales_manager",
          "engineer",
          "qa_engineer",
          "supervisor",
          "storekeeper",
          "subcontractor",
          "accountant",
          "procurement_officer",
          "viewer",
        ],
        activeRole: "admin",
        status: "active",
      },
      {
        email: "rohan.mehta@kanak.in",
        name: "Rohan Mehta",
        avatarUrl: null,
        passwordHash: hash,
        passwordSalt: salt,
        phone: "+91 98202 22334",
        designation: "Senior Project Manager",
        department: "Operations & Projects",
        roles: ["project_manager", "viewer"],
        activeRole: "project_manager",
        status: "active",
      },
      {
        email: "priya.iyer@kanak.in",
        name: "Priya Iyer",
        avatarUrl: null,
        passwordHash: hash,
        passwordSalt: salt,
        phone: "+91 98203 33445",
        designation: "Lead Site Engineer",
        department: "Site Engineering",
        roles: ["engineer", "viewer"],
        activeRole: "engineer",
        status: "active",
      },
      {
        email: "vikram.shah@kanak.in",
        name: "Vikram Shah",
        avatarUrl: null,
        passwordHash: hash,
        passwordSalt: salt,
        phone: "+91 98204 44556",
        designation: "Chief Financial Controller",
        department: "Finance & Accounts",
        roles: ["accountant", "viewer"],
        activeRole: "accountant",
        status: "active",
      },
      {
        email: "neha.kapoor@kanak.in",
        name: "Neha Kapoor",
        avatarUrl: null,
        passwordHash: hash,
        passwordSalt: salt,
        phone: "+91 98205 55667",
        designation: "Head of Procurement & Contracts",
        department: "Supply Chain",
        roles: ["procurement_officer", "viewer"],
        activeRole: "procurement_officer",
        status: "active",
      },
      {
        email: "arjun.singh@kanak.in",
        name: "Arjun Singh",
        avatarUrl: null,
        passwordHash: hash,
        passwordSalt: salt,
        phone: "+91 98207 77889",
        designation: "Senior Client Auditor",
        department: "General Operations",
        roles: ["viewer"],
        activeRole: "viewer",
        status: "active",
      },
      {
        email: "kavita.sharma@kanak.in",
        name: "Kavita Sharma",
        avatarUrl: null,
        passwordHash: hash,
        passwordSalt: salt,
        phone: "+91 98206 66778",
        designation: "VP - Business Development & Sales",
        department: "Pre-Construction & Sales",
        roles: ["sales_manager", "viewer"],
        activeRole: "sales_manager",
        status: "active",
      },
      {
        email: "rajesh.verma@kanak.in",
        name: "Rajesh Verma",
        avatarUrl: null,
        passwordHash: hash,
        passwordSalt: salt,
        phone: "+91 98208 88990",
        designation: "Senior Site Supervisor / Foreman",
        department: "Field Operations & Supervision",
        roles: ["supervisor", "viewer"],
        activeRole: "supervisor",
        status: "active",
      },
      {
        email: "dinesh.patel@kanak.in",
        name: "Dinesh Patel",
        avatarUrl: null,
        passwordHash: hash,
        passwordSalt: salt,
        phone: "+91 98209 99001",
        designation: "Head Site Storekeeper",
        department: "Supply Chain & Procurement",
        roles: ["storekeeper", "procurement_officer", "viewer"],
        activeRole: "storekeeper",
        status: "active",
      },
      {
        email: "apex.mep@turnkeypartners.com",
        name: "Apex Engineering (Suresh Nair)",
        avatarUrl: null,
        passwordHash: hash,
        passwordSalt: salt,
        phone: "+91 98210 10102",
        designation: "Subcontractor Supervisor - MEP & Finishes",
        department: "Trade Contractors & Subcontractors",
        roles: ["subcontractor", "viewer"],
        activeRole: "subcontractor",
        status: "active",
      },
      {
        email: "meera.nair@kanak.in",
        name: "Meera Nair",
        avatarUrl: null,
        passwordHash: hash,
        passwordSalt: salt,
        phone: "+91 98211 11224",
        designation: "Lead QA / QC Engineer",
        department: "Quality Assurance & Control",
        roles: ["qa_engineer", "viewer"],
        activeRole: "qa_engineer",
        status: "active",
      },
    ]);

  const allUsers = await db.select().from(usersTable);
  const admin = allUsers.find((u: any) => u.email === "ananya.rao@kanak.in") || allUsers[0];
  const pm = allUsers.find((u: any) => u.email === "rohan.mehta@kanak.in") || allUsers[0];
  const eng = allUsers.find((u: any) => u.email === "priya.iyer@kanak.in") || allUsers[0];
  const acct = allUsers.find((u: any) => u.email === "vikram.shah@kanak.in") || allUsers[0];
  const proc = allUsers.find((u: any) => u.email === "neha.kapoor@kanak.in") || allUsers[0];
  const viewer = allUsers.find((u: any) => u.email === "arjun.singh@kanak.in") || allUsers[0];
  const sales = allUsers.find((u: any) => u.email === "kavita.sharma@kanak.in") || allUsers[0];
  const supervisor = allUsers.find((u: any) => u.email === "rajesh.verma@kanak.in") || allUsers[0];
  const storekeeper = allUsers.find((u: any) => u.email === "dinesh.patel@kanak.in") || allUsers[0];
  const subcontractor = allUsers.find((u: any) => u.email === "apex.mep@turnkeypartners.com") || allUsers[0];
  const qaEng = allUsers.find((u: any) => u.email === "meera.nair@kanak.in") || eng;

  // 2. Seed EXACTLY ONE Project: Sentinel Tech Park — Phase 2
  const [project] = await insertReturning(db, projectsTable, [
      {
        name: "Sentinel Tech Park — Phase 2",
        type: "Commercial Fit-out",
        location: "Hinjewadi Phase 1, Pune, Maharashtra",
        clientName: "Sentinel Realty Pvt Ltd",
        startDate: "2026-01-15",
        endDate: "2026-12-20",
        budget: "62000000",
        contractValue: "62000000.00",
        approvedBudget: "54200000.00",
        projectManagerId: pm?.id ?? 2,
        siteEngineerId: eng?.id ?? 3,
        siteSupervisorId: supervisor?.id ?? 8,
        qaEngineerId: qaEng?.id ?? eng?.id ?? 3,
        storekeeperId: storekeeper?.id,
        subcontractorId: subcontractor?.id,
        accountantId: acct?.id,
        procurementOfficerId: proc?.id,
        salesManagerId: sales?.id,
        clientPmcId: viewer?.id,
        pettyCashFloat: "50000.00",
        description:
          "180,000 sqft premium corporate office fit-out across 4 floors including executive suites, cafeteria, MEP services, and conference center.",
        status: "execution",
        progress: 48,
        teamSize: 38,
        createdById: admin!.id,
      },
    ]);

  const projectId = project!.id;

  // 2B. Seed Converted Project 232 for Lead Rajesh Kumar (LD-20261120-0009)
  const existingLead232 = await db.select().from(leadsTable).where(eq(leadsTable.id, 232)).limit(1);
  if (existingLead232.length === 0) {
    try {
      await db.insert(leadsTable).values([
        {
          id: 232,
          leadNumber: "LD-20261120-0009",
          customerName: "Rajesh Kumar",
          company: "RK Constructions Pvt. Ltd.",
          contactEmail: "rajesh.kumar@rkconstructions.com",
          contactPhone: "+91 98220 12345",
          projectType: "Commercial Building",
          location: "Hinjewadi Phase 2, Pune, Maharashtra",
          budgetEstimate: "8500000.00",
          leadSource: "Direct Referral",
          status: "won",
          stage: "won",
          priority: "urgent",
          ownerId: pm?.id ?? 2,
          expectedClosureDate: "2026-11-20",
          wonProjectId: 232,
          notes: "Converted to Project 232 with final negotiated amount of ₹80,00,000 and approved BOQ budget of ₹68,81,200.",
        },
      ]);

      await db.insert(boqsTable).values({
        leadId: 232,
        version: 1,
        status: "approved",
        subtotal: "5831525.42",
        taxTotal: "1049674.58",
        marginTotal: "1166305.08",
        grandTotal: "6881200.00",
        createdById: admin!.id,
        approvedById: admin!.id,
      });

      await db.insert(negotiationsTable).values({
        leadId: 232,
        roundNumber: 1,
        revisedAmount: "8000000.00",
        discountPercent: "5.88",
        status: "approved",
        requiresApproval: false,
        notes: "Agreed lump sum contract value ₹80 Lakhs (tax inclusive). Approved by client director.",
        createdById: pm?.id ?? 2,
        approvedById: admin!.id,
      });

      await db.insert(projectsTable).values({
        id: 232,
        name: "Rajesh Kumar — Commercial Building Construction",
        type: "Commercial Building",
        location: "Hinjewadi Phase 2, Pune, Maharashtra",
        clientName: "RK Constructions Pvt. Ltd.",
        startDate: "2026-11-20",
        endDate: "2027-09-15",
        budget: "6881200.00",
        contractValue: "8000000.00",
        approvedBudget: "6881200.00",
        description: "Commercial Building Construction converted from lead LD-20261120-0009.",
        status: "execution",
        progress: 15,
        teamSize: 24,
        projectManagerId: pm?.id ?? 2,
        siteEngineerId: eng?.id ?? 3,
        siteSupervisorId: supervisor?.id ?? 8,
        qaEngineerId: eng?.id ?? 3,
        pettyCashFloat: "50000.00",
        createdById: admin!.id,
      });
    } catch (e: any) {
      logger.warn({ err: e?.message }, "Project 232 seed note");
    }
  }

  // 3. Pre-Construction Leads: 1 Won (converted to Sentinel Tech Park) + 1 Active Pipeline
  await db.insert(leadsTable).ignore().values([
      {
        leadNumber: "LD-2026-WON",
        customerName: "Girish Kulkarni",
        company: "Sentinel Realty Pvt Ltd",
        contactEmail: "g.kulkarni@sentinelrealty.in",
        contactPhone: "+91 98201 55667",
        projectType: "Commercial Fit-out",
        location: "Hinjewadi Phase 1, Pune, Maharashtra",
        budgetEstimate: "62000000",
        leadSource: "Enterprise Direct",
        status: "won",
        stage: "won",
        priority: "urgent",
        ownerId: pm!.id,
        expectedClosureDate: "2026-01-10",
        wonProjectId: projectId,
        notes: "Awarded full design & build contract for Sentinel Tech Park Phase 2 after 3 rounds of competitive pitch.",
      },
      {
        leadNumber: "LD-2026-INTAKE",
        customerName: "Harshvardhan Singhania",
        company: "Singhania Logistics Parks",
        contactEmail: "h.singhania@singhanialogistics.com",
        contactPhone: "+91 99300 22114",
        projectType: "Automated Distribution Center",
        location: "Bhiwandi Outer Ring, Thane",
        budgetEstimate: "78000000",
        leadSource: "Direct Enterprise Inquiry",
        status: "new",
        stage: "lead_creation",
        priority: "urgent",
        ownerId: sales!.id,
        expectedClosureDate: "2026-10-15",
        notes: "320,000 sqft warehouse with heavy floor slab loading requirement (8 MT/sqm) and integrated fire sprinkler matrix.",
      },
    ]);
  const [wonLead, activeLead] = await Promise.all([
    db.select().from(leadsTable).where(eq(leadsTable.leadNumber, "LD-2026-WON")).limit(1).then((r) => r[0]),
    db.select().from(leadsTable).where(eq(leadsTable.leadNumber, "LD-2026-INTAKE")).limit(1).then((r) => r[0]),
  ]);

  // Lead Activities & Site Visit for Won Lead
  await db.insert(leadActivitiesTable).values([
    {
      leadId: wonLead!.id,
      activityType: "meeting",
      title: "Commercial kick-off with Sentinel Realty PMO",
      description: "Signed formal agreement and handed over structural drawings.",
      createdById: admin!.id,
    },
    {
      leadId: activeLead!.id,
      activityType: "call",
      title: "Inbound RFP feasibility call with Harshvardhan Singhania",
      description: "Clarified floor slab loading and docking bay spacing requirements.",
      createdById: sales!.id,
    },
  ]);

  await db.insert(siteVisitsTable).values([
    {
      leadId: wonLead!.id,
      visitDate: "2025-12-18",
      visitTime: "10:30",
      engineerId: eng!.id,
      siteAddress: "Plot 42, Hinjewadi Phase 1, Pune 411057",
      latitude: 18.5913,
      longitude: 73.7389,
      measurements: "180,000 sqft across 4 floor plates. Clear ceiling height 3.85m.",
      observations: "Bare shell structure ready. MEP riser shafts identified and accessible.",
      status: "completed",
    },
  ]);

  await db.insert(drawingsTable).values([
    {
      leadId: wonLead!.id,
      fileName: "Sentinel_Architectural_FloorPlan_Approved.dwg",
      fileType: "application/dwg",
      fileSize: 4850000,
      version: 2,
      status: "approved",
      reviewerComments: "Approved by client architect Studio Morph.",
      uploadedById: eng!.id,
      reviewedById: pm!.id,
    },
    {
      leadId: wonLead!.id,
      fileName: "Sentinel_MEP_Schematic_Approved.pdf",
      fileType: "application/pdf",
      fileSize: 3200000,
      version: 1,
      status: "approved",
      reviewerComments: "Approved by fire safety & MEP consultants.",
      uploadedById: eng!.id,
      reviewedById: pm!.id,
    },
  ]);

  // 4. Tasks (All tied to the 1 Project, distributed across statuses & roles)
  await db.insert(tasksTable).values([
    {
      projectId: projectId,
      title: "Fire sprinkler pressure testing & certification",
      description: "Perform 12-hour hydrostatic pressure hold test on Level 3 loop.",
      assignedToId: subcontractor!.id,
      startDate: "2026-04-20",
      endDate: "2026-05-05",
      priority: "urgent",
      status: "todo",
      progress: 0,
      createdById: pm!.id,
    },
    {
      projectId: projectId,
      title: "Final acoustic fabric paneling in Boardroom",
      description: "Install 24mm acoustic fabric wall panels in Level 4 executive boardroom.",
      assignedToId: eng!.id,
      startDate: "2026-04-22",
      endDate: "2026-05-08",
      priority: "medium",
      status: "todo",
      progress: 0,
      createdById: pm!.id,
    },
    {
      projectId: projectId,
      title: "HVAC secondary ducting & VAV box commissioning",
      description: "Complete secondary acoustic insulated duct run and calibrate motorized VAV units.",
      assignedToId: subcontractor!.id,
      startDate: "2026-04-10",
      endDate: "2026-05-02",
      priority: "high",
      status: "in_progress",
      progress: 60,
      createdById: pm!.id,
    },
    {
      projectId: projectId,
      title: "Electrical cabling & DB termination - Level 3",
      description: "Pull 4mm & 6mm copper wires through conduits and terminate at Sub-DB 3A.",
      assignedToId: supervisor!.id,
      startDate: "2026-04-12",
      endDate: "2026-04-29",
      priority: "high",
      status: "in_progress",
      progress: 45,
      createdById: pm!.id,
    },
    {
      projectId: projectId,
      title: "Glass partition framing - Executive cabins",
      description: "Erect slimline black powder-coated aluminium frames for 12 executive cabins.",
      assignedToId: supervisor!.id,
      startDate: "2026-04-15",
      endDate: "2026-05-04",
      priority: "medium",
      status: "in_progress",
      progress: 70,
      createdById: pm!.id,
    },
    {
      projectId: projectId,
      title: "Floor tile grouting & joint sealing - Cafeteria",
      description: "Epoxy grouting of 600x600 vitrified floor tiles across cafeteria dining area.",
      assignedToId: eng!.id,
      startDate: "2026-04-05",
      endDate: "2026-04-25",
      priority: "medium",
      status: "in_review",
      progress: 90,
      createdById: pm!.id,
    },
    {
      projectId: projectId,
      title: "Core civil layout & lightweight blockwork",
      description: "Complete 150mm AAC block partitions for all service shafts and rest rooms.",
      assignedToId: eng!.id,
      startDate: "2026-01-20",
      endDate: "2026-03-15",
      priority: "high",
      status: "completed",
      progress: 100,
      createdById: pm!.id,
    },
    {
      projectId: projectId,
      title: "Primary chilled water riser installation",
      description: "Weld and pressure-test 150mm MS Class-C chilled water pipes from terrace to Level 1.",
      assignedToId: subcontractor!.id,
      startDate: "2026-02-01",
      endDate: "2026-03-28",
      priority: "high",
      status: "completed",
      progress: 100,
      createdById: pm!.id,
    },
  ]);

  // 5. Punch List Items (Snags)
  await db.insert(punchListItemsTable).values([
    {
      projectId: projectId,
      title: "Level 3 meeting room drywall corner joint hairline crack",
      description: "Tape and re-skim corner joint with paper tape before primer coat.",
      category: "drywall",
      priority: "minor",
      status: "open",
      assignedToId: supervisor!.id,
      dueDate: "2026-05-02",
      createdById: eng!.id,
    },
    {
      projectId: projectId,
      title: "Executive washroom sensor faucet low water pressure",
      description: "Check inline cartridge filter and balance pressure valve.",
      category: "plumbing",
      priority: "major",
      status: "in_progress",
      assignedToId: subcontractor!.id,
      dueDate: "2026-04-30",
      createdById: eng!.id,
    },
    {
      projectId: projectId,
      title: "Server room FM200 fire nozzle clearance adjusted",
      description: "Shifted nozzle 200mm away from cable tray per NFPA standards.",
      category: "fire_safety",
      priority: "critical",
      status: "resolved",
      assignedToId: subcontractor!.id,
      dueDate: "2026-04-20",
      resolvedAt: new Date(),
      resolvedById: eng!.id,
      createdById: eng!.id,
    },
  ]);

  // 6. Field Operations: Daily Progress Report (DPR), Supervisor Muster & Attendance
  const dprMeta = {
    projectId,
    date: new Date().toISOString().split("T")[0],
    weather: "sunny",
    temperature: "32°C",
    workExecuted: "Level 3 false ceiling perimeter channel framing (450 Rft). Level 2 floor tile laying cafeteria area (380 sqft).",
    workCompleted: "Level 3 false ceiling perimeter channel framing (450 Rft). Level 2 floor tile laying cafeteria area (380 sqft).",
    skilledLabour: 27,
    unSkilledLabour: 14,
    totalLabour: 41,
    laborHeadcount: {
      masons: 6,
      carpenters: 8,
      barBenders: 5,
      painters: 4,
      electricians: 4,
      helpers: 14,
      total: 41,
    },
    hindrances: "None. Material delivery on schedule.",
    delaysNotes: "None. Material delivery on schedule.",
    status: "submitted",
    submittedById: eng!.id,
    submittedByName: eng!.name,
  };

  const supervisorMeta = {
    projectId,
    date: new Date().toISOString().split("T")[0],
    gangHeadcount: {
      masons: 6,
      carpenters: 8,
      barBenders: 5,
      painters: 4,
      electricians: 4,
      helpers: 14,
    },
    workDone: [
      { trade: "Vitrified Tiling", quantity: 180, unit: "sqft", location: "Cafeteria Floor" },
      { trade: "Drywall Partitions", quantity: 85, unit: "Rft", location: "Level 3 Corridor" },
    ],
    supervisorId: supervisor!.id,
  };

  await db.insert(communicationsTable).values([
    {
      projectId,
      communicationType: "dpr",
      subject: `DPR - Sentinel Tech Park - ${new Date().toISOString().split("T")[0]} [STATUS: submitted]`,
      content: `[DPR_META]${JSON.stringify(dprMeta)}[/DPR_META]\n\nDaily Progress Report submitted by Lead Site Engineer Priya Iyer. Weather: Sunny 32°C, 41 workmen mobilized on site. Ready for PM approval.`,
      communicationDate: new Date(),
      participants: "Priya Iyer, Rohan Mehta",
      createdById: eng!.id,
    },
    {
      projectId,
      communicationType: "note",
      subject: `Gang Muster Log - ${new Date().toISOString().split("T")[0]}`,
      content: `[SUPERVISOR_LOG]${JSON.stringify(supervisorMeta)}[/SUPERVISOR_LOG]\n\nTrade labor muster headcount verified by Site Supervisor Rajesh Verma. 41 workmen on duty.`,
      communicationDate: new Date(),
      participants: "Rajesh Verma",
      createdById: supervisor!.id,
    },
    {
      projectId,
      communicationType: "site_attendance",
      subject: `Site Attendance Check-In - ${new Date().toISOString().split("T")[0]}`,
      content: `[ATTENDANCE_META]${JSON.stringify({ userId: eng!.id, status: "checked_in", checkInTime: new Date().toISOString(), location: "18.5913, 73.7389" })}[/ATTENDANCE_META]`,
      communicationDate: new Date(),
      participants: eng!.name,
      createdById: eng!.id,
    },
    {
      projectId,
      communicationType: "site_attendance",
      subject: `Site Attendance Check-In - ${new Date().toISOString().split("T")[0]}`,
      content: `[ATTENDANCE_META]${JSON.stringify({ userId: supervisor!.id, status: "checked_in", checkInTime: new Date().toISOString(), location: "18.5913, 73.7389" })}[/ATTENDANCE_META]`,
      communicationDate: new Date(),
      participants: supervisor!.name,
      createdById: supervisor!.id,
    },
  ]);

  // 7. Budget Items (Cost breakdown for ₹6.20 Cr Sentinel Tech Park)
  await db.insert(budgetItemsTable).values([
    {
      projectId,
      costCode: "CIVIL-100",
      description: "Civil, Drywall Partitions & Masonry",
      budgeted: "16500000",
      actual: "14200000",
      committed: "1200000",
    },
    {
      projectId,
      costCode: "ELEC-200",
      description: "Electrical Power, Lighting & DBs",
      budgeted: "14500000",
      actual: "6800000",
      committed: "2400000",
    },
    {
      projectId,
      costCode: "HVAC-300",
      description: "HVAC VRV Systems & Ducting",
      budgeted: "18500000",
      actual: "9200000",
      committed: "3500000",
    },
    {
      projectId,
      costCode: "FIN-400",
      description: "Interior Finishes, Flooring & Ceiling",
      budgeted: "8500000",
      actual: "4200000",
      committed: "1800000",
    },
    {
      projectId,
      costCode: "FIRE-500",
      description: "Fire Fighting & Safety Sprinklers",
      budgeted: "4000000",
      actual: "1800000",
      committed: "800000",
    },
  ]);

  // 8. Running Account (RA) Bills - Client Billing Track 1
  const [ra1, ra2, ra3] = await insertReturning(db, raBillsTable, [
      {
        projectId,
        billNumber: "RA-SEN-2026-001",
        milestone: "Civil Shell & Core Blockwork Completed",
        description: "Certified progress bill for core civil structure and perimeter masonry.",
        workCompletionPercent: "100.00",
        grossAmount: "7500000",
        retentionPercent: "5.00",
        retentionAmount: "375000",
        advanceDeduction: "0",
        netBillableAmount: "7125000",
        amount: "7125000",
        supportingDocsUrl: "JMS_Civil_Blockwork_Core.pdf, Concrete_Strength_Cert.pdf",
        status: "paid",
        pmApprovedById: admin!.id,
        pmApprovedAt: new Date(),
        createdById: admin!.id,
      },
      {
        projectId,
        billNumber: "RA-SEN-2026-002",
        milestone: "MEP Primary Risers & Secondary Ducting 50%",
        description: "Running bill for electrical shafts and HVAC VRV refrigerant lines.",
        workCompletionPercent: "50.00",
        grossAmount: "6000000",
        retentionPercent: "5.00",
        retentionAmount: "300000",
        advanceDeduction: "0",
        netBillableAmount: "5700000",
        amount: "5700000",
        supportingDocsUrl: "JMS_MEP_Shafts_F1_4.pdf, Pressure_Test_Sheet.pdf",
        status: "invoiced",
        pmApprovedById: admin!.id,
        pmApprovedAt: new Date(),
        createdById: admin!.id,
      },
      {
        projectId,
        billNumber: "RA-SEN-2026-003",
        milestone: "False Ceiling Framing & Level 3 Electrical Termination",
        description: "Submitted for client PMC verification and joint measurement review.",
        workCompletionPercent: "25.00",
        grossAmount: "4500000",
        retentionPercent: "5.00",
        retentionAmount: "225000",
        advanceDeduction: "0",
        netBillableAmount: "4275000",
        amount: "4275000",
        supportingDocsUrl: "JMS_Ceiling_L3_Draft.pdf",
        status: "submitted",
        createdById: admin!.id,
      },
    ]);

  // 9. Client Tax Invoices (linked to RA Bills with 18% GST)
  await db.insert(invoicesTable).values([
    {
      projectId,
      raBillId: ra1!.id,
      invoiceNumber: "INV-2026-001",
      clientName: "Sentinel Realty Pvt Ltd",
      amount: "7125000",
      taxRate: "18.00",
      taxAmount: "1282500",
      totalWithTax: "8407500",
      gstin: "27AABCK1234F1Z5",
      invoiceDate: "2026-02-28",
      dueDate: "2026-03-30",
      paymentDate: "2026-03-25",
      reconciled: true,
      status: "paid",
    },
    {
      projectId,
      raBillId: ra2!.id,
      invoiceNumber: "INV-2026-002",
      clientName: "Sentinel Realty Pvt Ltd",
      amount: "5700000",
      taxRate: "18.00",
      taxAmount: "1026000",
      totalWithTax: "6726000",
      gstin: "27AABCK1234F1Z5",
      invoiceDate: "2026-04-10",
      dueDate: "2026-05-10",
      reconciled: false,
      status: "sent",
    },
  ]);

  // 10. Vendors List (Top construction & MEP partners)
  const [vUltratech, vTata, vHavells, vDaikin, vKajaria, vAsian] = await insertReturning(db, vendorsTable, [
      {
        name: "UltraTech Cement Ltd",
        contactPerson: "Rajiv Saxena",
        email: "rajiv.saxena@ultratech.com",
        phone: "+91 98200 11221",
        address: "Ahura Centre, Andheri East, Mumbai",
        category: "Materials",
        rating: "4.8",
        status: "active",
      },
      {
        name: "Tata Tiscon Steels",
        contactPerson: "Alok Sengupta",
        email: "alok.s@tatasteel.com",
        phone: "+91 98200 22332",
        address: "Bombay House, Fort, Mumbai",
        category: "Materials",
        rating: "4.9",
        status: "active",
      },
      {
        name: "Havells India Enterprise",
        contactPerson: "Manish Chawla",
        email: "manish.chawla@havells.com",
        phone: "+91 98200 33443",
        address: "QRG Towers, Noida, UP",
        category: "MEP",
        rating: "4.7",
        status: "active",
      },
      {
        name: "Daikin Airconditioning India",
        contactPerson: "Kenji Sato / Rohit Roy",
        email: "rohit.roy@daikinindia.com",
        phone: "+91 98200 44554",
        address: "DLF Cyber City, Gurugram",
        category: "HVAC",
        rating: "4.9",
        status: "active",
      },
      {
        name: "Kajaria Ceramics Ltd",
        contactPerson: "Ashok Singhal",
        email: "ashok.s@kajariaceramics.com",
        phone: "+91 98200 55665",
        address: "J1/B1 Extension, Mohan Co-op, New Delhi",
        category: "Finishes",
        rating: "4.6",
        status: "active",
      },
      {
        name: "Asian Paints Pro Contracting",
        contactPerson: "Sunil Kothari",
        email: "sunil.kothari@asianpaints.com",
        phone: "+91 98200 66776",
        address: "Santacruz East, Mumbai",
        category: "Finishes",
        rating: "4.5",
        status: "active",
      },
    ]);

  // 11. Materials Inventory (Central Warehouse + Sentinel Tech Park Site)
  await db.insert(materialsTable).values([
    // Central In-House Warehouse
    {
      projectId: null,
      name: "Cement — OPC 53 grade",
      unit: "bag",
      locationType: "warehouse",
      locationName: "Central In-House Warehouse",
      quantityOnHand: "650",
      quantityCommitted: "150",
      quantityConsumed: "0",
      minimumStock: "200",
      reorderLevel: "300",
      unitCost: "380",
    },
    {
      projectId: null,
      name: "TMT steel bars 12mm",
      unit: "kg",
      locationType: "warehouse",
      locationName: "Central In-House Warehouse",
      quantityOnHand: "5200",
      quantityCommitted: "800",
      quantityConsumed: "0",
      minimumStock: "2000",
      reorderLevel: "2500",
      unitCost: "68",
    },
    {
      projectId: null,
      name: "Copper wire 4mm",
      unit: "m",
      locationType: "warehouse",
      locationName: "Central In-House Warehouse",
      quantityOnHand: "1200",
      quantityCommitted: "200",
      quantityConsumed: "0",
      minimumStock: "300",
      reorderLevel: "500",
      unitCost: "115",
    },
    {
      projectId: null,
      name: "Vitrified Tiles 600x600",
      unit: "sqft",
      locationType: "warehouse",
      locationName: "Central In-House Warehouse",
      quantityOnHand: "2400",
      quantityCommitted: "0",
      quantityConsumed: "0",
      minimumStock: "500",
      reorderLevel: "800",
      unitCost: "55",
    },
    // Sentinel Tech Park Site Store
    {
      projectId,
      name: "Cement — OPC 53 grade",
      unit: "bag",
      locationType: "site",
      locationName: "Sentinel Tech Park Site Store",
      quantityOnHand: "180",
      quantityCommitted: "50",
      quantityConsumed: "1450",
      minimumStock: "100",
      reorderLevel: "150",
      unitCost: "380",
    },
    {
      projectId,
      name: "TMT steel bars 12mm",
      unit: "kg",
      locationType: "site",
      locationName: "Sentinel Tech Park Site Store",
      quantityOnHand: "1650",
      quantityCommitted: "400",
      quantityConsumed: "7800",
      minimumStock: "1000",
      reorderLevel: "1500",
      unitCost: "68",
    },
    {
      projectId,
      name: "Copper wire 4mm",
      unit: "m",
      locationType: "site",
      locationName: "Sentinel Tech Park Site Store",
      quantityOnHand: "450",
      quantityCommitted: "200",
      quantityConsumed: "3200",
      minimumStock: "200",
      reorderLevel: "300",
      unitCost: "115",
    },
    {
      projectId,
      name: "Vitrified Tiles 600x600",
      unit: "sqft",
      locationType: "site",
      locationName: "Sentinel Tech Park Site Store",
      quantityOnHand: "850",
      quantityCommitted: "300",
      quantityConsumed: "4200",
      minimumStock: "300",
      reorderLevel: "500",
      unitCost: "55",
    },
    {
      projectId,
      name: "Emulsion Paint White",
      unit: "L",
      locationType: "site",
      locationName: "Sentinel Tech Park Site Store",
      quantityOnHand: "320",
      quantityCommitted: "100",
      quantityConsumed: "600",
      minimumStock: "100",
      reorderLevel: "150",
      unitCost: "240",
    },
  ]);

  // 12. Stock Transfers (Warehouse to Site)
  await db.insert(stockTransfersTable).ignore().values([
    {
      transferNumber: "TR-20260515-0001",
      materialName: "Cement — OPC 53 grade",
      fromProjectId: null,
      toProjectId: projectId,
      quantity: "150",
      unit: "bag",
      status: "completed",
      dispatchDate: new Date(),
      receivedDate: new Date(),
      notes: "Internal stock transfer from central warehouse for Tower 2 foundation.",
      createdById: proc!.id,
    },
    {
      transferNumber: "TR-20260518-0002",
      materialName: "Copper wire 4mm",
      fromProjectId: null,
      toProjectId: projectId,
      quantity: "200",
      unit: "m",
      status: "dispatched",
      dispatchDate: new Date(),
      notes: "Transfer dispatched for Level 3 electrical riser cabling.",
      createdById: proc!.id,
    },
  ]);

  // 13. Material Requests
  const [mr1] = await insertReturning(db, materialRequestsTable, [
      {
        projectId,
        title: "150 bags OPC-53 Cement for Level 4 screed",
        description: "Urgent site requirement for floor leveling before vitrified tiling.",
        quantity: "150",
        unit: "bag",
        status: "approved",
        priority: "high",
        requiredByDate: "2026-05-15",
        createdById: eng!.id,
        approvedById: pm!.id,
        approvedAt: new Date(),
      },
      {
        projectId,
        title: "Modular acoustic ceiling tiles 600x600 — 800 sqft",
        description: "Armstrong mineral fiber tiles for 3rd floor conference rooms.",
        quantity: "800",
        unit: "sqft",
        status: "pending",
        priority: "medium",
        requiredByDate: "2026-05-25",
        createdById: supervisor!.id,
      },
    ]);

  // 14. RFQ & Quotations
  const [rfq1] = await insertReturning(db, rfqsTable, {
      projectId,
      materialRequestId: mr1!.id,
      title: "VRV 10HP Outdoor Condensing Units & High-Wall Inverters",
      description: "Air-cooled VRV IV system for Level 3 & Level 4 meeting zones.",
      status: "awarded",
      deadlineDate: "2026-05-01",
      createdById: proc!.id,
    });

  await db.insert(quotationsTable).values([
    {
      rfqId: rfq1!.id,
      vendorId: vDaikin!.id,
      amount: "1240000",
      unitPrice: "310000",
      deliveryDays: 10,
      notes: "Selected lowest compliant bid with 5-year compressor warranty.",
      isSelected: true,
    },
    {
      rfqId: rfq1!.id,
      vendorId: vHavells!.id,
      amount: "1310000",
      unitPrice: "327500",
      deliveryDays: 14,
      notes: "Alternative VRF commercial unit quotation.",
      isSelected: false,
    },
  ]);

  // 15. Purchase Orders (Track 2 linkage with GRN and 3-Way Match)
  const [po1, po2, po3] = await insertReturning(db, purchaseOrdersTable, [
      {
        projectId,
        vendorId: vDaikin!.id,
        poNumber: "PO-SEN-2026-001",
        description: "VRV 10HP Outdoor Condensing Units & Inverters (4 Sets)",
        totalAmount: "1240000",
        deliveryDate: "2026-04-10",
        status: "delivered",
        inspectionStatus: "passed",
        grnNumber: "GRN-2026-001",
        trackingNumber: "TRK-DKN-8812",
        transporterName: "V-Trans Logistics",
        createdById: proc!.id,
      },
      {
        projectId,
        vendorId: vHavells!.id,
        poNumber: "PO-SEN-2026-002",
        description: "FRLS Multicore Copper Power Cables & Distribution Boards",
        totalAmount: "680000",
        deliveryDate: "2026-05-02",
        status: "acknowledged",
        inspectionStatus: "pending",
        trackingNumber: "TRK-HVL-3312",
        transporterName: "SafeXpress Pune",
        createdById: proc!.id,
      },
      {
        projectId,
        vendorId: vKajaria!.id,
        poNumber: "PO-SEN-2026-003",
        description: "Vitrified Matte Finish Floor Tiles 600x600 (8,500 sqft)",
        totalAmount: "467500",
        deliveryDate: "2026-04-15",
        status: "delivered",
        inspectionStatus: "passed",
        grnNumber: "GRN-2026-002",
        trackingNumber: "TRK-KJR-9901",
        transporterName: "Gati Surface Express",
        createdById: proc!.id,
      },
    ]);

  // 16. Vendor Invoices (AP 3-Way Match: PO + GRN + Invoice)
  await db.insert(vendorInvoicesTable).values([
    {
      projectId,
      vendorId: vDaikin!.id,
      purchaseOrderId: po1!.id,
      invoiceNumber: "DKN-INV-2026-881",
      amount: "1240000",
      poAmount: "1240000",
      grnNumber: "GRN-2026-001",
      isMatched: true,
      matchedAt: new Date(),
      status: "paid",
      invoiceDate: "2026-04-12",
      dueDate: "2026-05-12",
      paymentDate: "2026-04-14",
    },
    {
      projectId,
      vendorId: vKajaria!.id,
      purchaseOrderId: po3!.id,
      invoiceNumber: "KJR-INV-2026-442",
      amount: "467500",
      poAmount: "467500",
      grnNumber: "GRN-2026-002",
      isMatched: true,
      matchedAt: new Date(),
      status: "matched",
      invoiceDate: "2026-04-16",
      dueDate: "2026-05-16",
    },
    {
      projectId,
      vendorId: vHavells!.id,
      purchaseOrderId: po2!.id,
      invoiceNumber: "HVL-INV-2026-109",
      amount: "695000",
      poAmount: "680000",
      isMatched: false,
      status: "discrepancy",
      discrepancyNotes: "Invoice exceeds PO amount by ₹15,000 extra freight charges not in PO terms.",
      invoiceDate: "2026-04-20",
      dueDate: "2026-05-20",
    },
  ]);

  // 17. Financial Instruments (Bank Guarantees)
  await db.insert(financialInstrumentsTable).values([
    {
      projectId,
      instrumentType: "bank_guarantee",
      bgSubType: "performance",
      amount: "3100000",
      issueDate: "2026-01-10",
      expiryDate: "2027-01-10",
      bankName: "HDFC Bank",
      referenceNumber: "BG-SEN-2026-PG-001",
      status: "active",
      notes: "5% Performance Bank Guarantee submitted to Sentinel Realty Pvt Ltd.",
      createdById: acct!.id,
    },
    {
      projectId,
      instrumentType: "bank_guarantee",
      bgSubType: "advance_payment",
      amount: "6200000",
      issueDate: "2026-01-15",
      expiryDate: "2026-07-15",
      bankName: "HDFC Bank",
      referenceNumber: "BG-SEN-2026-AP-002",
      status: "active",
      notes: "10% Mobilization Advance Guarantee valid through structural milestone.",
      createdById: acct!.id,
    },
  ]);

  // 18. Stakeholders, Meetings, Documents
  await db.insert(stakeholdersTable).values([
    {
      projectId,
      name: "Girish Kulkarni",
      email: "g.kulkarni@sentinelrealty.in",
      organization: "Sentinel Realty Pvt Ltd",
      role: "Client Project Director",
      accessLevel: "write",
    },
    {
      projectId,
      name: "Aditi Sen",
      email: "aditi@studiomorph.in",
      organization: "Studio Morph Architects",
      role: "Principal Architect",
      accessLevel: "read",
    },
    {
      projectId,
      name: "Dr. V. N. Murthy",
      email: "murthy.consulting@vnmurthy.org",
      organization: "Murthy Structural Consultants",
      role: "Structural Consultant",
      accessLevel: "read",
    },
    {
      projectId,
      name: "Suresh Nair",
      email: "apex.mep@turnkeypartners.com",
      organization: "Apex Engineering Solutions",
      role: "MEP Subcontractor Lead",
      accessLevel: "write",
    },
  ]);

  await db.insert(meetingsTable).values([
    {
      projectId,
      title: "Weekly Site Coordination Meeting - Sentinel Phase 2",
      meetingDate: new Date("2026-04-28T05:30:00Z"),
      duration: 60,
      location: "Sentinel Site Office, Hinjewadi",
      agenda: "1. Level 3 false ceiling progress\n2. HVAC VRV piping hydrostatic hold test\n3. Client billing RA-03 verification",
      participants: "Rohan Mehta, Priya Iyer, Girish Kulkarni, Suresh Nair",
      createdById: pm!.id,
    },
  ]);

  await db.insert(documentsTable).values([
    {
      projectId,
      fileName: "Sentinel_Contract_Agreement_Signed.pdf",
      fileType: "application/pdf",
      fileSize: 3450000,
      category: "contract",
      version: 1,
      status: "active",
      uploadedById: admin!.id,
    },
    {
      projectId,
      fileName: "Sentinel_Phase2_Fire_NOC.pdf",
      fileType: "application/pdf",
      fileSize: 2180000,
      category: "compliance",
      version: 1,
      status: "active",
      uploadedById: eng!.id,
    },
    {
      projectId,
      fileName: "Structural_Stability_Certificate_2026.pdf",
      fileType: "application/pdf",
      fileSize: 1840000,
      category: "report",
      version: 1,
      status: "active",
      uploadedById: eng!.id,
    },
  ]);

  // 19. Roles & Company Settings
  await ensureRolesAndCompanySeed();

  // 20. Sprint 4: Enterprise Moat Seed (Workers, Equipment, Client Portal)
  await ensureSprint4Seed();

  // 21. Sprint 5: Commercial Billing & Advanced Client Portal
  await ensureSprint5Seed();

  // 22. Sprint 6: Enterprise & Turnkey Excellence
  await ensureSprint6Seed();

  // 23. SaaS Multi-Tenant, Domain Configs, Super Admin & Generic ERP Profiles
  await ensureSaasPlatformSeed();

  logger.info("Single golden project seed completed successfully!");
}

export async function ensureSaasPlatformSeed(): Promise<void> {
  try {
    // 1. Seed & Sync Domain Configs (all 8 domains)
    for (const dom of DEFAULT_DOMAIN_DEFINITIONS) {
      const [existing] = await db
        .select()
        .from(domainConfigsTable)
        .where(eq(domainConfigsTable.domainKey, dom.domainKey))
        .limit(1);
      if (!existing) {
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
      } else if (existing.isSystem) {
        await db
          .update(domainConfigsTable)
          .set({
            label: dom.label,
            description: dom.description,
            defaultModules: dom.defaultModules,
            terminology: dom.terminology,
            presets: dom.presets,
            defaultRoles: dom.defaultRoles,
          })
          .where(eq(domainConfigsTable.id, existing.id));
      }
    }

    // 2. Seed Default Tenant #1
    const [existingTenant] = await db
      .select()
      .from(tenantsTable)
      .where(eq(tenantsTable.id, 1))
      .limit(1);
    if (!existingTenant) {
      const constructionDom = DEFAULT_DOMAIN_DEFINITIONS[0]!;
      await db.insert(tenantsTable).values({
        id: 1,
        slug: "kanak-turnkey",
        name: "Kanak Turnkey Solutions Pvt. Ltd.",
        domainKey: "construction",
        productTitle: "Turnkey 360°",
        tagline: "Operations & ERP Suite",
        planTier: "enterprise",
        status: "active",
        enabledModules: [...constructionDom.defaultModules],
        terminologyOverrides: constructionDom.terminology,
        presetsJson: constructionDom.presets,
        contactEmail: "admin@turnkey360.saas",
        currency: "INR",
        currencySymbol: "₹",
        locale: "en-IN",
        timezone: "Asia/Kolkata",
        taxConfigJson: {
          taxSystem: "GST",
          taxLabel: "GST",
          taxIdLabel: "GSTIN",
          defaultTaxRate: 18,
          retentionRate: 5,
          secondaryTaxLabel: "TDS",
          retentionFormLabel: "CPWD FORM 26",
          fiscalYearStartMonth: 4,
          countryCode: "IN",
        },
        maxUsers: 250,
        maxProjects: 100,
      });
    } else if (!existingTenant.taxConfigJson) {
      await db
        .update(tenantsTable)
        .set({
          currency: existingTenant.currency || "INR",
          currencySymbol: existingTenant.currencySymbol || "₹",
          locale: existingTenant.locale || "en-IN",
          timezone: existingTenant.timezone || "Asia/Kolkata",
          taxConfigJson: {
            taxSystem: "GST",
            taxLabel: "GST",
            taxIdLabel: "GSTIN",
            defaultTaxRate: 18,
            retentionRate: 5,
            secondaryTaxLabel: "TDS",
            retentionFormLabel: "CPWD FORM 26",
            fiscalYearStartMonth: 4,
            countryCode: "IN",
          },
        })
        .where(eq(tenantsTable.id, 1));
    }

    // 3. Seed Separate Super Admin / Product Admin Account in platform_admins + users fallback
    const [existingPlatformAdmin] = await db
      .select()
      .from(platformAdminsTable)
      .where(eq(platformAdminsTable.email, "superadmin@turnkey360.saas"))
      .limit(1);
    if (!existingPlatformAdmin) {
      const { hash, salt } = hashPassword("SuperAdmin@123");
      await db.insert(platformAdminsTable).values({
        email: "superadmin@turnkey360.saas",
        name: "Platform Super Admin",
        passwordHash: hash,
        passwordSalt: salt,
        status: "active",
      });
    }

    const [existingSuperAdmin] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.email, "superadmin@turnkey360.saas"))
      .limit(1);
    if (!existingSuperAdmin) {
      const { hash, salt } = hashPassword("SuperAdmin@123");
      await db.insert(usersTable).values({
        email: "superadmin@turnkey360.saas",
        name: "Platform Super Admin",
        roles: ["super_admin", "admin"],
        activeRole: "super_admin",
        tenantId: 1,
        isSuperAdmin: true,
        passwordHash: hash,
        passwordSalt: salt,
        designation: "Product & SaaS Administrator",
        department: "Platform Governance",
        status: "active",
      });
    } else if (!existingSuperAdmin.isSuperAdmin) {
      await db
        .update(usersTable)
        .set({ isSuperAdmin: true })
        .where(eq(usersTable.id, existingSuperAdmin.id));
    }

    // 4. Migrate legacy seeded system role shorthand keys -> granular AVAILABLE_PERMISSIONS keys
    const roleCanonicalExtras: Record<string, string[]> = {
      project_manager: ["leads:view", "projects:view", "projects:manage", "tasks:manage", "dpr:create", "drawings:manage", "procurement:requests", "procurement:approve_mr", "procurement:po", "stock:view", "finance:ar_view", "finance:ar_manage", "finance:ap_view"],
      engineer: ["projects:view", "tasks:manage", "dpr:create", "field:muster", "field:snags", "drawings:manage", "stock:view"],
      supervisor: ["projects:view", "tasks:manage", "field:muster", "field:snags", "procurement:requests", "stock:view", "drawings:manage"],
      storekeeper: ["projects:view", "stock:view", "stock:transfer", "store:grn", "store:issue", "procurement:requests", "procurement:po", "drawings:manage"],
      subcontractor: ["projects:view", "tasks:manage", "subcontractor:claims", "drawings:manage"],
      accountant: ["projects:view", "finance:ar_view", "finance:ar_manage", "finance:ap_view", "finance:ap_manage", "finance:petty_cash", "finance:instruments", "drawings:manage"],
      procurement_officer: ["projects:view", "procurement:requests", "procurement:approve_mr", "procurement:rfq_quotes", "procurement:po", "stock:view", "drawings:manage"],
      sales_manager: ["leads:view", "leads:create", "leads:edit", "boq:manage", "leads:convert", "projects:view", "drawings:manage"],
      qa_engineer: ["projects:view", "tasks:manage", "field:snags", "dpr:create", "drawings:manage"],
    };
    const allRoles = await db.select().from(rolesTable);
    for (const r of allRoles) {
      const { upgraded, changed } = upgradeLegacyPermissions(r.permissions);
      if (changed) {
        const merged = Array.from(new Set([...upgraded, ...(roleCanonicalExtras[r.key] || [])]));
        await db.update(rolesTable).set({ permissions: merged }).where(eq(rolesTable.id, r.id));
      }
    }

    // 5. Seed Default Generic ERP Connector Profiles
    const existingErp = await db
      .select()
      .from(erpIntegrationsTable)
      .where(eq(erpIntegrationsTable.tenantId, 1));
    if (existingErp.length === 0) {
      await db.insert(erpIntegrationsTable).values([
        {
          tenantId: 1,
          profileKey: "generic_json",
          name: "Standard Generic ERP (JSON)",
          providerType: "generic",
          format: "json",
          ledgerMappingJson: {
            salesRevenueLedger: "Project & Service Revenue",
            purchaseExpenseLedger: "Direct Material & Subcontract Cost",
            cgstOutputLedger: "Output CGST",
            sgstOutputLedger: "Output SGST",
            cgstInputLedger: "Input CGST",
            sgstInputLedger: "Input SGST",
            debtorGroup: "Accounts Receivable",
            creditorGroup: "Accounts Payable",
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
        },
        {
          tenantId: 1,
          profileKey: "generic_csv",
          name: "Universal Accounting CSV",
          providerType: "generic",
          format: "csv",
          ledgerMappingJson: {
            salesRevenueLedger: "Project Revenue",
            purchaseExpenseLedger: "Material Purchases",
            cgstOutputLedger: "Output CGST",
            sgstOutputLedger: "Output SGST",
          },
          fieldMappingJson: {},
          isDefault: false,
          isActive: true,
        },
        {
          tenantId: 1,
          profileKey: "ubl_xml",
          name: "Universal Business Language (UBL XML)",
          providerType: "generic",
          format: "xml",
          ledgerMappingJson: {
            salesRevenueLedger: "Sales Revenue",
            purchaseExpenseLedger: "Cost of Goods & Services",
          },
          fieldMappingJson: {},
          isDefault: false,
          isActive: true,
        },
        {
          tenantId: 1,
          profileKey: "tally_xml",
          name: "Tally Prime XML Adapter",
          providerType: "tally",
          format: "tally_xml",
          ledgerMappingJson: {
            salesRevenueLedger: "Project Works Revenue",
            purchaseExpenseLedger: "Site Materials & Purchases",
            cgstOutputLedger: "Output CGST",
            sgstOutputLedger: "Output SGST",
            cgstInputLedger: "Input CGST",
            sgstInputLedger: "Input SGST",
          },
          fieldMappingJson: {},
          isDefault: false,
          isActive: true,
        },
        {
          tenantId: 1,
          profileKey: "zoho_webhook",
          name: "Zoho Books / Custom ERP Webhook",
          providerType: "webhook",
          format: "json",
          webhookUrl: "",
          authHeaderName: "Authorization",
          ledgerMappingJson: {
            salesRevenueLedger: "Operating Income",
            purchaseExpenseLedger: "Project Cost of Goods Sold",
          },
          fieldMappingJson: {
            voucherNumber: "invoice_number",
            partyName: "customer_name",
            totalAmount: "total",
          },
          isDefault: false,
          isActive: true,
        },
      ]);
    }
  } catch (err) {
    logger.error({ err }, "ensureSaasPlatformSeed failed");
  }
}
