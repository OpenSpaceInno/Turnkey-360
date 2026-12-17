import { sql } from "drizzle-orm";
import {
  mysqlTable,
  int,
  varchar,
  text,
  longtext,
  decimal,
  boolean,
  date,
  datetime,
  json,
  double,
} from "drizzle-orm/mysql-core";

const ts = () => ({
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`).$onUpdateFn(() => new Date()),
});

// 1. Users
export const usersTable = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 255 }).notNull(),
  avatarUrl: longtext("avatar_url"),
  roles: json("roles").$type<string[]>().notNull(),
  activeRole: varchar("active_role", { length: 50 }).notNull().default("admin"),
  tenantId: int("tenant_id").notNull().default(1),
  isSuperAdmin: boolean("is_super_admin").notNull().default(false),
  passwordHash: varchar("password_hash", { length: 255 }),
  passwordSalt: varchar("password_salt", { length: 64 }),
  phone: varchar("phone", { length: 64 }),
  designation: varchar("designation", { length: 128 }),
  department: varchar("department", { length: 128 }),
  status: varchar("status", { length: 32 }).notNull().default("active"),
  ...ts(),
});

// 2. Projects
export const projectsTable = mysqlTable("projects", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  type: varchar("type", { length: 128 }),
  location: varchar("location", { length: 255 }),
  siteLat: double("site_lat"),
  siteLng: double("site_lng"),
  geofenceRadiusMeters: int("geofence_radius_meters").default(250),
  clientName: varchar("client_name", { length: 255 }),
  startDate: date("start_date", { mode: "string" }),
  endDate: date("end_date", { mode: "string" }),
  budget: decimal("budget", { precision: 14, scale: 2 }),
  contractValue: decimal("contract_value", { precision: 14, scale: 2 }),
  approvedBudget: decimal("approved_budget", { precision: 14, scale: 2 }),
  overheadPercent: decimal("overhead_percent", { precision: 5, scale: 2 }).notNull().default("10.00"),
  projectManagerId: int("project_manager_id"),
  siteEngineerId: int("site_engineer_id"),
  siteSupervisorId: int("site_supervisor_id"),
  qaEngineerId: int("qa_engineer_id"),
  storekeeperId: int("storekeeper_id"),
  subcontractorId: int("subcontractor_id"),
  accountantId: int("accountant_id"),
  procurementOfficerId: int("procurement_officer_id"),
  salesManagerId: int("sales_manager_id"),
  clientPmcId: int("client_pmc_id"),
  leadershipAssignments: longtext("leadership_assignments"),
  branchId: int("branch_id"),
  pettyCashFloat: decimal("petty_cash_float", { precision: 14, scale: 2 }).default("50000.00"),
  description: text("description"),
  status: varchar("status", { length: 32 }).notNull().default("planning"),
  progress: int("progress").notNull().default(0),
  teamSize: int("team_size"),
  tenantId: int("tenant_id").notNull().default(1),
  createdById: int("created_by_id"),
  ...ts(),
});

// 3. Leads
export const leadsTable = mysqlTable("leads", {
  id: int("id").autoincrement().primaryKey(),
  leadNumber: varchar("lead_number", { length: 64 }).notNull(),
  customerName: varchar("customer_name", { length: 255 }).notNull(),
  company: varchar("company", { length: 255 }),
  contactEmail: varchar("contact_email", { length: 255 }),
  contactPhone: varchar("contact_phone", { length: 64 }),
  projectType: varchar("project_type", { length: 128 }),
  location: varchar("location", { length: 255 }),
  budgetEstimate: decimal("budget_estimate", { precision: 14, scale: 2 }),
  leadSource: varchar("lead_source", { length: 128 }),
  status: varchar("status", { length: 32 }).notNull().default("new"),
  stage: varchar("stage", { length: 32 }).notNull().default("lead_creation"),
  priority: varchar("priority", { length: 16 }).notNull().default("medium"),
  ownerId: int("owner_id"),
  expectedClosureDate: date("expected_closure_date", { mode: "string" }),
  wonProjectId: int("won_project_id"),
  tenantId: int("tenant_id").notNull().default(1),
  notes: text("notes"),
  ...ts(),
});

// 4. Lead Activities
export const leadActivitiesTable = mysqlTable("lead_activities", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  leadId: int("lead_id").notNull(),
  activityType: varchar("activity_type", { length: 64 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 5. Site Visits
export const siteVisitsTable = mysqlTable("site_visits", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  leadId: int("lead_id").notNull(),
  visitDate: date("visit_date", { mode: "string" }).notNull(),
  visitTime: varchar("visit_time", { length: 16 }),
  engineerId: int("engineer_id"),
  siteAddress: text("site_address"),
  latitude: double("latitude"),
  longitude: double("longitude"),
  measurements: text("measurements"),
  observations: text("observations"),
  status: varchar("status", { length: 32 }).notNull().default("pending"),
  ...ts(),
});

// 6. Drawings
export const drawingsTable = mysqlTable("drawings", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  leadId: int("lead_id").notNull(),
  fileName: varchar("file_name", { length: 255 }).notNull(),
  fileType: varchar("file_type", { length: 255 }),
  fileSize: int("file_size"),
  fileUrl: longtext("file_url"),
  version: int("version").notNull().default(1),
  status: varchar("status", { length: 32 }).notNull().default("draft"),
  reviewerComments: text("reviewer_comments"),
  uploadedById: int("uploaded_by_id"),
  reviewedById: int("reviewed_by_id"),
  uploadedAt: datetime("uploaded_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

// 7. BOQs
export const boqsTable = mysqlTable("boqs", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  leadId: int("lead_id").notNull(),
  version: int("version").notNull().default(1),
  status: varchar("status", { length: 32 }).notNull().default("draft"),
  subtotal: decimal("subtotal", { precision: 14, scale: 2 }).notNull().default("0"),
  taxTotal: decimal("tax_total", { precision: 14, scale: 2 }).notNull().default("0"),
  marginTotal: decimal("margin_total", { precision: 14, scale: 2 }).notNull().default("0"),
  grandTotal: decimal("grand_total", { precision: 14, scale: 2 }).notNull().default("0"),
  createdById: int("created_by_id"),
  approvedById: int("approved_by_id"),
  ...ts(),
});

// 8. BOQ Items
export const boqItemsTable = mysqlTable("boq_items", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  boqId: int("boq_id").notNull(),
  itemName: varchar("item_name", { length: 255 }).notNull(),
  category: varchar("category", { length: 128 }),
  quantity: decimal("quantity", { precision: 14, scale: 2 }).notNull(),
  unit: varchar("unit", { length: 32 }),
  unitPrice: decimal("unit_price", { precision: 14, scale: 2 }).notNull(),
  taxPercent: decimal("tax_percent", { precision: 6, scale: 2 }).notNull().default("0"),
  marginPercent: decimal("margin_percent", { precision: 6, scale: 2 }).notNull().default("0"),
  totalPrice: decimal("total_price", { precision: 14, scale: 2 }).notNull().default("0"),
  sortOrder: int("sort_order").notNull().default(0),
});

// 9. Negotiations
export const negotiationsTable = mysqlTable("negotiations", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  leadId: int("lead_id").notNull(),
  roundNumber: int("round_number").notNull().default(1),
  revisedAmount: decimal("revised_amount", { precision: 14, scale: 2 }),
  discountPercent: decimal("discount_percent", { precision: 6, scale: 2 }),
  status: varchar("status", { length: 32 }).notNull().default("pending"),
  requiresApproval: boolean("requires_approval").notNull().default(false),
  notes: text("notes"),
  createdById: int("created_by_id"),
  approvedById: int("approved_by_id"),
  ...ts(),
});

// 10. Tasks
export const tasksTable = mysqlTable("tasks", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  assignedToId: int("assigned_to_id"),
  startDate: date("start_date", { mode: "string" }),
  endDate: date("end_date", { mode: "string" }),
  priority: varchar("priority", { length: 16 }).notNull().default("medium"),
  status: varchar("status", { length: 32 }).notNull().default("todo"),
  progress: int("progress").notNull().default(0),
  parentTaskId: int("parent_task_id"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 11. Budget Items
export const budgetItemsTable = mysqlTable("budget_items", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  costCode: varchar("cost_code", { length: 64 }).notNull(),
  description: varchar("description", { length: 255 }).notNull(),
  budgeted: decimal("budgeted", { precision: 14, scale: 2 }).notNull().default("0"),
  actual: decimal("actual", { precision: 14, scale: 2 }).notNull().default("0"),
  committed: decimal("committed", { precision: 14, scale: 2 }).notNull().default("0"),
});

// 12. RA Bills (Client AR)
export const raBillsTable = mysqlTable("ra_bills", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  billNumber: varchar("bill_number", { length: 64 }).notNull(),
  description: text("description"),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  milestone: varchar("milestone", { length: 255 }),
  status: varchar("status", { length: 32 }).notNull().default("draft"),
  workCompletionPercent: decimal("work_completion_percent", { precision: 5, scale: 2 }),
  verifiedById: int("verified_by_id"),
  verifiedAt: datetime("verified_at"),
  grossAmount: decimal("gross_amount", { precision: 14, scale: 2 }),
  retentionPercent: decimal("retention_percent", { precision: 5, scale: 2 }).default("5.00"),
  retentionAmount: decimal("retention_amount", { precision: 14, scale: 2 }).default("0"),
  advanceDeduction: decimal("advance_deduction", { precision: 14, scale: 2 }).default("0"),
  netBillableAmount: decimal("net_billable_amount", { precision: 14, scale: 2 }),
  supportingDocsUrl: longtext("supporting_docs_url"),
  pmApprovedById: int("pm_approved_by_id"),
  pmApprovedAt: datetime("pm_approved_at"),
  submittedById: int("submitted_by_id"),
  submittedAt: datetime("submitted_at"),
  clientCertifiedAt: datetime("client_certified_at"),
  paidAt: datetime("paid_at"),
  revisionRemarks: text("revision_remarks"),
  invoiceId: int("invoice_id"),
  createdById: int("created_by_id"),
  externalErpRef: varchar("external_erp_ref", { length: 128 }),
  syncedAt: datetime("synced_at"),
  ...ts(),
});

// 13. Client Invoices
export const invoicesTable = mysqlTable("invoices", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  invoiceNumber: varchar("invoice_number", { length: 64 }).notNull(),
  clientName: varchar("client_name", { length: 255 }).notNull(),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  invoiceDate: date("invoice_date", { mode: "string" }).notNull(),
  dueDate: date("due_date", { mode: "string" }).notNull(),
  paymentDate: date("payment_date", { mode: "string" }),
  reconciled: boolean("reconciled").notNull().default(false),
  status: varchar("status", { length: 32 }).notNull().default("draft"),
  raBillId: int("ra_bill_id"),
  gstin: varchar("gstin", { length: 32 }),
  taxRate: decimal("tax_rate", { precision: 5, scale: 2 }).default("18.00"),
  taxAmount: decimal("tax_amount", { precision: 14, scale: 2 }).default("0"),
  totalWithTax: decimal("total_with_tax", { precision: 14, scale: 2 }),
  sentDate: date("sent_date", { mode: "string" }),
  paymentRemindersCount: int("payment_reminders_count").notNull().default(0),
  lastReminderDate: datetime("last_reminder_date"),
  reminderNotes: text("reminder_notes"),
  paymentReference: varchar("payment_reference", { length: 128 }),
  tdsAmount: decimal("tds_amount", { precision: 14, scale: 2 }).default("0"),
  netReceivedAmount: decimal("net_received_amount", { precision: 14, scale: 2 }),
  reconciledAt: datetime("reconciled_at"),
  reconciledById: int("reconciled_by_id"),
  closedAt: datetime("closed_at"),
  externalErpRef: varchar("external_erp_ref", { length: 128 }),
  syncedAt: datetime("synced_at"),
  ...ts(),
});

// 14. Vendors
export const vendorsTable = mysqlTable("vendors", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  name: varchar("name", { length: 255 }).notNull(),
  contactPerson: varchar("contact_person", { length: 255 }),
  email: varchar("email", { length: 255 }),
  phone: varchar("phone", { length: 64 }),
  address: text("address"),
  category: varchar("category", { length: 128 }),
  rating: decimal("rating", { precision: 3, scale: 1 }).notNull().default("0"),
  status: varchar("status", { length: 16 }).notNull().default("active"),
  ...ts(),
});

// 15. Material Requests
export const materialRequestsTable = mysqlTable("material_requests", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  quantity: decimal("quantity", { precision: 14, scale: 2 }).notNull(),
  unit: varchar("unit", { length: 32 }).notNull(),
  status: varchar("status", { length: 32 }).notNull().default("pending"),
  priority: varchar("priority", { length: 16 }).notNull().default("medium"),
  requiredByDate: date("required_by_date", { mode: "string" }),
  rejectionReason: text("rejection_reason"),
  approvedById: int("approved_by_id"),
  approvedAt: datetime("approved_at"),
  siteStockAtRequest: decimal("site_stock_at_request", { precision: 14, scale: 2 }),
  warehouseStockAtRequest: decimal("warehouse_stock_at_request", { precision: 14, scale: 2 }),
  toProcureQuantity: decimal("to_procure_quantity", { precision: 14, scale: 2 }),
  budgetItemId: int("budget_item_id"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 16. RFQs
export const rfqsTable = mysqlTable("rfqs", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  materialRequestId: int("material_request_id"),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  status: varchar("status", { length: 32 }).notNull().default("draft"),
  deadlineDate: date("deadline_date", { mode: "string" }),
  termsAndConditions: text("terms_and_conditions"),
  invitedVendorIds: text("invited_vendor_ids"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 17. Quotations
export const quotationsTable = mysqlTable("quotations", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  rfqId: int("rfq_id").notNull(),
  vendorId: int("vendor_id").notNull(),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  unitPrice: decimal("unit_price", { precision: 14, scale: 2 }),
  taxAmount: decimal("tax_amount", { precision: 14, scale: 2 }),
  freightCharges: decimal("freight_charges", { precision: 14, scale: 2 }),
  deliveryDays: int("delivery_days").notNull(),
  paymentTerms: varchar("payment_terms", { length: 128 }),
  notes: text("notes"),
  isSelected: boolean("is_selected").notNull().default(false),
  ...ts(),
});

// 18. Purchase Orders
export const purchaseOrdersTable = mysqlTable("purchase_orders", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  vendorId: int("vendor_id").notNull(),
  poNumber: varchar("po_number", { length: 64 }).notNull(),
  description: text("description"),
  totalAmount: decimal("total_amount", { precision: 14, scale: 2 }).notNull(),
  deliveryDate: date("delivery_date", { mode: "string" }),
  deliveryDestination: varchar("delivery_destination", { length: 32 }).notNull().default("site"),
  status: varchar("status", { length: 32 }).notNull().default("draft"),
  inspectionStatus: varchar("inspection_status", { length: 16 }).notNull().default("pending"),
  rfqId: int("rfq_id"),
  quotationId: int("quotation_id"),
  materialRequestId: int("material_request_id"),
  budgetItemId: int("budget_item_id"),
  trackingNumber: varchar("tracking_number", { length: 128 }),
  transporterName: varchar("transporter_name", { length: 255 }),
  acknowledgmentDate: date("acknowledgment_date", { mode: "string" }),
  followUpCount: int("follow_up_count").notNull().default(0),
  lastFollowUpDate: datetime("last_follow_up_date"),
  followUpNotes: text("follow_up_notes"),
  inspectedById: int("inspected_by_id"),
  inspectedAt: datetime("inspected_at"),
  inspectionNotes: text("inspection_notes"),
  grnNumber: varchar("grn_number", { length: 64 }),
  createdById: int("created_by_id"),
  externalErpRef: varchar("external_erp_ref", { length: 128 }),
  syncedAt: datetime("synced_at"),
  ...ts(),
});

// 19. Vendor Invoices (3-Way Matching AP)
export const vendorInvoicesTable = mysqlTable("vendor_invoices", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  vendorId: int("vendor_id").notNull(),
  purchaseOrderId: int("purchase_order_id"),
  invoiceNumber: varchar("invoice_number", { length: 64 }).notNull(),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  discrepancyNotes: text("discrepancy_notes"),
  status: varchar("status", { length: 32 }).notNull().default("received"),
  paymentDate: date("payment_date", { mode: "string" }),
  invoiceDate: date("invoice_date", { mode: "string" }),
  dueDate: date("due_date", { mode: "string" }),
  taxAmount: decimal("tax_amount", { precision: 14, scale: 2 }),
  poAmount: decimal("po_amount", { precision: 14, scale: 2 }),
  grnNumber: varchar("grn_number", { length: 64 }),
  isMatched: boolean("is_matched").notNull().default(false),
  matchedAt: datetime("matched_at"),
  discrepancyType: varchar("discrepancy_type", { length: 64 }),
  discrepancyRaisedAt: datetime("discrepancy_raised_at"),
  discrepancyRaisedById: int("discrepancy_raised_by_id"),
  resolutionNotes: text("resolution_notes"),
  resolvedAt: datetime("resolved_at"),
  approvedById: int("approved_by_id"),
  approvedAt: datetime("approved_at"),
  scheduledPaymentDate: date("scheduled_payment_date", { mode: "string" }),
  paymentReference: varchar("payment_reference", { length: 128 }),
  paymentMode: varchar("payment_mode", { length: 32 }).default("neft"),
  paidAmount: decimal("paid_amount", { precision: 14, scale: 2 }),
  paidById: int("paid_by_id"),
  externalErpRef: varchar("external_erp_ref", { length: 128 }),
  syncedAt: datetime("synced_at"),
  ...ts(),
});

// 20. Materials (Multi-Location Inventory)
export const materialsTable = mysqlTable("materials", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id"),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  unit: varchar("unit", { length: 32 }).notNull(),
  locationType: varchar("location_type", { length: 32 }).notNull().default("site"),
  locationName: varchar("location_name", { length: 128 }),
  quantityOnHand: decimal("quantity_on_hand", { precision: 14, scale: 2 }).notNull().default("0"),
  quantityCommitted: decimal("quantity_committed", { precision: 14, scale: 2 }).notNull().default("0"),
  quantityConsumed: decimal("quantity_consumed", { precision: 14, scale: 2 }).notNull().default("0"),
  minimumStock: decimal("minimum_stock", { precision: 14, scale: 2 }).notNull().default("0"),
  reorderLevel: decimal("reorder_level", { precision: 14, scale: 2 }).notNull().default("0"),
  unitCost: decimal("unit_cost", { precision: 14, scale: 2 }).default("0"),
});

// 21. Stock Transfers
export const stockTransfersTable = mysqlTable("stock_transfers", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  transferNumber: varchar("transfer_number", { length: 64 }).notNull(),
  materialName: varchar("material_name", { length: 255 }).notNull(),
  fromProjectId: int("from_project_id"),
  toProjectId: int("to_project_id").notNull(),
  quantity: decimal("quantity", { precision: 14, scale: 2 }).notNull(),
  unit: varchar("unit", { length: 32 }).notNull(),
  status: varchar("status", { length: 32 }).notNull().default("pending"),
  dispatchDate: datetime("dispatch_date"),
  receivedDate: datetime("received_date"),
  notes: text("notes"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 22. Expenses (Site Petty Cash & Field Expenses)
export const expensesTable = mysqlTable("expenses", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  description: varchar("description", { length: 255 }).notNull(),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  category: varchar("category", { length: 32 }).notNull(),
  expenseDate: date("expense_date", { mode: "string" }).notNull(),
  receiptUrl: longtext("receipt_url"),
  status: varchar("status", { length: 32 }).notNull().default("draft"),
  paymentMode: varchar("payment_mode", { length: 32 }).notNull().default("petty_cash"),
  vendorOrShopName: varchar("vendor_or_shop_name", { length: 255 }),
  billReferenceNumber: varchar("bill_reference_number", { length: 64 }),
  materialName: varchar("material_name", { length: 255 }),
  materialQuantity: decimal("material_quantity", { precision: 14, scale: 2 }),
  materialUnit: varchar("material_unit", { length: 32 }),
  creditedToInventory: boolean("credited_to_inventory").notNull().default(false),
  budgetItemId: int("budget_item_id"),
  submittedById: int("submitted_by_id"),
  approvedById: int("approved_by_id"),
  approvedAt: datetime("approved_at"),
  rejectedById: int("rejected_by_id"),
  rejectedAt: datetime("rejected_at"),
  rejectionReason: text("rejection_reason"),
  settledById: int("settled_by_id"),
  settledAt: datetime("settled_at"),
  settlementReference: varchar("settlement_reference", { length: 128 }),
  externalErpRef: varchar("external_erp_ref", { length: 128 }),
  syncedAt: datetime("synced_at"),
  ...ts(),
});

// 23. Financial Instruments
export const financialInstrumentsTable = mysqlTable("financial_instruments", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id"),
  instrumentType: varchar("instrument_type", { length: 32 }).notNull(),
  bgSubType: varchar("bg_sub_type", { length: 32 }),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  issueDate: date("issue_date", { mode: "string" }),
  expiryDate: date("expiry_date", { mode: "string" }),
  releaseDate: date("release_date", { mode: "string" }),
  bankName: varchar("bank_name", { length: 255 }),
  referenceNumber: varchar("reference_number", { length: 128 }),
  retentionPercent: decimal("retention_percent", { precision: 6, scale: 2 }),
  status: varchar("status", { length: 32 }).notNull().default("active"),
  notes: text("notes"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 24. Stakeholders
export const stakeholdersTable = mysqlTable("stakeholders", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }),
  phone: varchar("phone", { length: 64 }),
  organization: varchar("organization", { length: 255 }),
  role: varchar("role", { length: 128 }),
  accessLevel: varchar("access_level", { length: 16 }).notNull().default("read"),
});

// 25. Communications
export const communicationsTable = mysqlTable("communications", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id"),
  stakeholderId: int("stakeholder_id"),
  communicationType: varchar("communication_type", { length: 32 }).notNull(),
  subject: varchar("subject", { length: 255 }).notNull(),
  content: longtext("content"),
  communicationDate: datetime("communication_date").notNull(),
  participants: text("participants"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 26. Meetings
export const meetingsTable = mysqlTable("meetings", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  meetingDate: datetime("meeting_date").notNull(),
  duration: int("duration").notNull().default(60),
  location: varchar("location", { length: 255 }),
  agenda: text("agenda"),
  minutes: text("minutes"),
  participants: text("participants"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 27. Documents
export const documentsTable = mysqlTable("documents", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  fileName: varchar("file_name", { length: 255 }).notNull(),
  fileType: varchar("file_type", { length: 255 }),
  fileSize: int("file_size"),
  fileUrl: longtext("file_url"),
  category: varchar("category", { length: 32 }).notNull().default("general"),
  version: int("version").notNull().default(1),
  status: varchar("status", { length: 16 }).notNull().default("active"),
  uploadedById: int("uploaded_by_id"),
  uploadedAt: datetime("uploaded_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

// 28. Notifications
export const notificationsTable = mysqlTable("notifications", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  userId: int("user_id"),
  notificationType: varchar("notification_type", { length: 64 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  message: text("message"),
  link: varchar("link", { length: 500 }),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

// 29. Audit Logs
export const auditLogsTable = mysqlTable("audit_logs", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  userId: int("user_id"),
  activity: varchar("activity", { length: 255 }).notNull(),
  resourceType: varchar("resource_type", { length: 64 }).notNull(),
  resourceId: int("resource_id"),
  ipAddress: varchar("ip_address", { length: 64 }),
  status: varchar("status", { length: 32 }).notNull().default("success"),
  metadata: text("metadata"),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

// 30. Task Templates
export const taskTemplatesTable = mysqlTable("task_templates", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  projectType: varchar("project_type", { length: 128 }),
  isDefault: boolean("is_default").notNull().default(false),
  createdById: int("created_by_id"),
  ...ts(),
});

// 31. Task Template Items
export const taskTemplateItemsTable = mysqlTable("task_template_items", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  templateId: int("template_id").notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  phase: varchar("phase", { length: 128 }),
  priority: varchar("priority", { length: 16 }).notNull().default("medium"),
  estimatedDays: int("estimated_days"),
  sortOrder: int("sort_order").notNull().default(0),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

// 32. Punch List Items
export const punchListItemsTable = mysqlTable("punch_list_items", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  category: varchar("category", { length: 64 }).notNull().default("general"),
  priority: varchar("priority", { length: 16 }).notNull().default("medium"),
  status: varchar("status", { length: 32 }).notNull().default("open"),
  assignedToId: int("assigned_to_id"),
  dueDate: date("due_date", { mode: "string" }),
  resolvedAt: datetime("resolved_at"),
  resolvedById: int("resolved_by_id"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 33. Roles
export const rolesTable = mysqlTable("roles", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  key: varchar("key", { length: 64 }).notNull(),
  name: varchar("name", { length: 128 }).notNull(),
  description: text("description"),
  isSystem: boolean("is_system").notNull().default(false),
  permissions: json("permissions").$type<string[]>().notNull(),
  ...ts(),
});

// 34. Company Settings
export const companySettingsTable = mysqlTable("company_settings", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  companyName: varchar("company_name", { length: 255 }).notNull().default("Turnkey Workspace"),
  legalEntityType: varchar("legal_entity_type", { length: 128 }).default("Private Limited"),
  gstin: varchar("gstin", { length: 32 }).default(""),
  pan: varchar("pan", { length: 32 }).default(""),
  cin: varchar("cin", { length: 64 }).default(""),
  email: varchar("email", { length: 255 }).default(""),
  phone: varchar("phone", { length: 64 }).default(""),
  website: varchar("website", { length: 255 }).default(""),
  address: text("address"),
  city: varchar("city", { length: 128 }).default("Mumbai"),
  state: varchar("state", { length: 128 }).default("Maharashtra"),
  pincode: varchar("pincode", { length: 32 }).default("400076"),
  country: varchar("country", { length: 128 }).default("India"),
  bankName: varchar("bank_name", { length: 128 }).default("HDFC Bank"),
  bankAccountName: varchar("bank_account_name", { length: 255 }).default(""),
  bankAccountNumber: varchar("bank_account_number", { length: 64 }).default(""),
  bankIfsc: varchar("bank_ifsc", { length: 32 }).default(""),
  bankBranch: varchar("bank_branch", { length: 128 }).default(""),
  currency: varchar("currency", { length: 16 }).default("INR"),
  currencySymbol: varchar("currency_symbol", { length: 8 }).default("₹"),
  logoUrl: longtext("logo_url"),
  termsAndConditions: longtext("terms_and_conditions"),
  ...ts(),
});

// 35. Measurement Books
export const measurementBooksTable = mysqlTable("measurement_books", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  raBillId: int("ra_bill_id"),
  subcontractorId: int("subcontractor_id"),
  mbNumber: varchar("mb_number", { length: 64 }).notNull(),
  date: date("date", { mode: "string" }).notNull(),
  status: varchar("status", { length: 32 }).default("draft").notNull(),
  submittedAt: datetime("submitted_at"),
  verifiedById: int("verified_by_id"),
  verifiedAt: datetime("verified_at"),
  createdById: int("created_by_id"),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

// 36. Measurement Book Items
export const measurementBookItemsTable = mysqlTable("measurement_book_items", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  mbId: int("mb_id").notNull(),
  boqItemId: int("boq_item_id"),
  taskId: int("task_id"),
  description: text("description").notNull(),
  locationTag: varchar("location_tag", { length: 255 }),
  nos: decimal("nos", { precision: 10, scale: 2 }).default("1"),
  length: decimal("length", { precision: 14, scale: 3 }),
  breadth: decimal("breadth", { precision: 14, scale: 3 }),
  depth: decimal("depth", { precision: 14, scale: 3 }),
  calculatedQty: decimal("calculated_qty", { precision: 14, scale: 3 }),
  unit: varchar("unit", { length: 32 }).notNull(),
  isDeduction: boolean("is_deduction").default(false),
  verifiedQty: decimal("verified_qty", { precision: 14, scale: 3 }),
  previousQty: decimal("previous_qty", { precision: 14, scale: 3 }).default("0"),
  sortOrder: int("sort_order").default(0),
});

// 37. Material Request Items
export const materialRequestItemsTable = mysqlTable("material_request_items", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  mrId: int("mr_id").notNull(),
  materialName: varchar("material_name", { length: 255 }).notNull(),
  quantity: decimal("quantity", { precision: 14, scale: 2 }).notNull(),
  unit: varchar("unit", { length: 32 }).notNull(),
  specification: text("specification"),
  requiredByDate: date("required_by_date", { mode: "string" }),
});

// 38. Variation Orders
export const variationOrdersTable = mysqlTable("variation_orders", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  voNumber: varchar("vo_number", { length: 64 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  reason: varchar("reason", { length: 64 }).default("client_request").notNull(),
  status: varchar("status", { length: 32 }).default("draft").notNull(),
  submittedAt: datetime("submitted_at"),
  submittedById: int("submitted_by_id"),
  pmApprovedAt: datetime("pm_approved_at"),
  pmApprovedById: int("pm_approved_by_id"),
  clientApprovedAt: datetime("client_approved_at"),
  clientApprovedByName: varchar("client_approved_by_name", { length: 255 }),
  clientRemarks: text("client_remarks"),
  rejectionReason: text("rejection_reason"),
  totalAmount: decimal("total_amount", { precision: 14, scale: 2 }).default("0").notNull(),
  daysExtension: int("days_extension").default(0).notNull(),
  scopeAdjustment: text("scope_adjustment"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 39. Variation Order Items
export const variationOrderItemsTable = mysqlTable("variation_order_items", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  voId: int("vo_id").notNull(),
  description: text("description").notNull(),
  itemType: varchar("item_type", { length: 32 }).default("addition").notNull(),
  quantity: decimal("quantity", { precision: 14, scale: 3 }).notNull(),
  unit: varchar("unit", { length: 32 }).notNull(),
  unitRate: decimal("unit_rate", { precision: 14, scale: 2 }).notNull(),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  boqRef: varchar("boq_ref", { length: 64 }),
  remarks: text("remarks"),
});

// 40. Drawing Punch Pins
export const drawingPunchPinsTable = mysqlTable("drawing_punch_pins", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  documentId: int("document_id").notNull(),
  punchListItemId: int("punch_list_item_id").notNull(),
  projectId: int("project_id").notNull(),
  xPercent: decimal("x_percent", { precision: 6, scale: 2 }).notNull(),
  yPercent: decimal("y_percent", { precision: 6, scale: 2 }).notNull(),
  trade: varchar("trade", { length: 32 }).notNull().default("General"),
  pinNumber: int("pin_number"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 41. Quality Checklists
export const qualityChecklistsTable = mysqlTable("quality_checklists", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  trade: varchar("trade", { length: 32 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  stage: varchar("stage", { length: 32 }).notNull().default("execution"),
  isHoldPoint: boolean("is_hold_point").notNull().default(false),
  status: varchar("status", { length: 24 }).notNull().default("pending"),
  inspectedById: int("inspected_by_id"),
  inspectedAt: datetime("inspected_at"),
  remarks: text("remarks"),
  photoUrls: longtext("photo_urls"),
  checkItems: longtext("check_items"),
  ...ts(),
});

// 42. Non-Conformance Reports
export const nonConformanceReportsTable = mysqlTable("non_conformance_reports", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  ncrNumber: varchar("ncr_number", { length: 32 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  trade: varchar("trade", { length: 32 }).notNull(),
  severity: varchar("severity", { length: 16 }).notNull().default("minor"),
  costImpact: decimal("cost_impact", { precision: 12, scale: 2 }).notNull().default("0"),
  attributedTo: varchar("attributed_to", { length: 128 }),
  rootCauseAnalysis: text("root_cause_analysis"),
  correctiveAction: text("corrective_action"),
  status: varchar("status", { length: 24 }).notNull().default("open"),
  raisedById: int("raised_by_id"),
  closedById: int("closed_by_id"),
  closedAt: datetime("closed_at"),
  ...ts(),
});

// 43. Safety Briefings
export const safetyBriefingsTable = mysqlTable("safety_briefings", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  briefingDate: date("briefing_date", { mode: "string" }).notNull(),
  topic: varchar("topic", { length: 128 }).notNull(),
  conductedById: int("conducted_by_id"),
  attendeeCount: int("attendee_count").notNull().default(0),
  keyNotes: text("key_notes"),
  photoUrl: longtext("photo_url"),
  status: varchar("status", { length: 16 }).notNull().default("conducted"),
  ...ts(),
});

// 44. Workers
export const workersTable = mysqlTable("workers", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  workerCode: varchar("worker_code", { length: 32 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  trade: varchar("trade", { length: 64 }).notNull(),
  vendorId: int("vendor_id"),
  agencyName: varchar("agency_name", { length: 128 }),
  phone: varchar("phone", { length: 32 }),
  idProofType: varchar("id_proof_type", { length: 32 }).default("Aadhaar"),
  idProofNumber: varchar("id_proof_number", { length: 64 }),
  esicNumber: varchar("esic_number", { length: 64 }),
  pfNumber: varchar("pf_number", { length: 64 }),
  dailyWageRate: decimal("daily_wage_rate", { precision: 10, scale: 2 }).notNull().default("750.00"),
  photoUrl: longtext("photo_url"),
  status: varchar("status", { length: 24 }).notNull().default("active"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 45. Worker Attendance
export const workerAttendanceTable = mysqlTable("worker_attendance", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  workerId: int("worker_id").notNull(),
  projectId: int("project_id").notNull(),
  attendanceDate: date("attendance_date", { mode: "string" }).notNull(),
  status: varchar("status", { length: 24 }).notNull().default("present"),
  overtimeHours: decimal("overtime_hours", { precision: 5, scale: 2 }).notNull().default("0"),
  shift: varchar("shift", { length: 16 }).notNull().default("day"),
  supervisorId: int("supervisor_id"),
  remarks: text("remarks"),
  ...ts(),
});

// 46. Equipment
export const equipmentTable = mysqlTable("equipment", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  assetCode: varchar("asset_code", { length: 32 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  category: varchar("category", { length: 64 }).notNull(),
  ownershipType: varchar("ownership_type", { length: 32 }).notNull().default("hired"),
  vendorId: int("vendor_id"),
  rateType: varchar("rate_type", { length: 32 }).notNull().default("daily"),
  rate: decimal("rate", { precision: 12, scale: 2 }).notNull().default("0"),
  projectId: int("project_id"),
  operatorName: varchar("operator_name", { length: 128 }),
  status: varchar("status", { length: 32 }).notNull().default("operational"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 47. Equipment Usage Logs
export const equipmentUsageLogsTable = mysqlTable("equipment_usage_logs", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  equipmentId: int("equipment_id").notNull(),
  projectId: int("project_id").notNull(),
  logDate: date("log_date", { mode: "string" }).notNull(),
  hoursOperated: decimal("hours_operated", { precision: 6, scale: 2 }).notNull().default("0"),
  fuelConsumedLiters: decimal("fuel_consumed_liters", { precision: 8, scale: 2 }).default("0"),
  fuelCost: decimal("fuel_cost", { precision: 10, scale: 2 }).default("0"),
  breakdownHours: decimal("breakdown_hours", { precision: 6, scale: 2 }).default("0"),
  operatorName: varchar("operator_name", { length: 128 }),
  remarks: text("remarks"),
  loggedById: int("logged_by_id"),
  ...ts(),
});

// 48. Bank Reconciliations
export const bankReconciliationsTable = mysqlTable("bank_reconciliations", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  statementDate: date("statement_date", { mode: "string" }).notNull(),
  bankName: varchar("bank_name", { length: 128 }).notNull().default("HDFC Bank"),
  accountNumber: varchar("account_number", { length: 64 }).notNull(),
  transactionReference: varchar("transaction_reference", { length: 128 }).notNull(),
  description: text("description"),
  debitAmount: decimal("debit_amount", { precision: 14, scale: 2 }).default("0"),
  creditAmount: decimal("credit_amount", { precision: 14, scale: 2 }).default("0"),
  matchedType: varchar("matched_type", { length: 32 }),
  matchedEntityId: int("matched_entity_id"),
  status: varchar("status", { length: 24 }).notNull().default("unmatched"),
  matchConfidence: decimal("match_confidence", { precision: 5, scale: 2 }),
  reconciledById: int("reconciled_by_id"),
  reconciledAt: datetime("reconciled_at"),
  ...ts(),
});

// 49. Client Material Approvals
export const clientMaterialApprovalsTable = mysqlTable("client_material_approvals", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  category: varchar("category", { length: 64 }).notNull(),
  itemDescription: varchar("item_description", { length: 255 }).notNull(),
  brandSpecification: varchar("brand_specification", { length: 255 }).notNull(),
  samplePhotoUrl: longtext("sample_photo_url"),
  locationTag: varchar("location_tag", { length: 128 }),
  clientStatus: varchar("client_status", { length: 32 }).notNull().default("pending"),
  clientRemarks: text("client_remarks"),
  clientActionAt: datetime("client_action_at"),
  submittedById: int("submitted_by_id"),
  ...ts(),
});

// 50. Client Handover Items
export const clientHandoverItemsTable = mysqlTable("client_handover_items", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  category: varchar("category", { length: 64 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  documentUrl: longtext("document_url").notNull(),
  vendorName: varchar("vendor_name", { length: 128 }),
  warrantyPeriodYears: decimal("warranty_period_years", { precision: 4, scale: 1 }),
  verified: boolean("verified").notNull().default(false),
  ...ts(),
});

// 51. Subcontractor Work Orders
export const subcontractorWorkOrdersTable = mysqlTable("subcontractor_work_orders", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  woNumber: varchar("wo_number", { length: 64 }).notNull(),
  projectId: int("project_id").notNull(),
  subcontractorId: int("subcontractor_id"),
  vendorId: int("vendor_id"),
  trade: varchar("trade", { length: 64 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  scopeOfWork: text("scope_of_work"),
  contractAmount: decimal("contract_amount", { precision: 14, scale: 2 }).notNull().default("0"),
  retentionPercent: decimal("retention_percent", { precision: 5, scale: 2 }).notNull().default("5.00"),
  tdsRatePercent: decimal("tds_rate_percent", { precision: 5, scale: 2 }).notNull().default("2.00"),
  mobilizationAdvance: decimal("mobilization_advance", { precision: 14, scale: 2 }).default("0"),
  startDate: date("start_date", { mode: "string" }),
  endDate: date("end_date", { mode: "string" }),
  status: varchar("status", { length: 32 }).notNull().default("draft"),
  issuedAt: datetime("issued_at"),
  acceptedAt: datetime("accepted_at"),
  completedAt: datetime("completed_at"),
  terminatedAt: datetime("terminated_at"),
  approvedById: int("approved_by_id"),
  termsAndConditions: text("terms_and_conditions"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 52. Subcontractor Work Order Items
export const subcontractorWorkOrderItemsTable = mysqlTable("subcontractor_work_order_items", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  woId: int("wo_id").notNull(),
  boqItemId: int("boq_item_id"),
  itemCode: varchar("item_code", { length: 64 }),
  description: text("description").notNull(),
  quantity: decimal("quantity", { precision: 14, scale: 3 }).notNull(),
  unit: varchar("unit", { length: 32 }).notNull(),
  unitRate: decimal("unit_rate", { precision: 14, scale: 2 }).notNull(),
  totalAmount: decimal("total_amount", { precision: 14, scale: 2 }).notNull(),
  remarks: text("remarks"),
});

// 53. Retention Records
export const retentionRecordsTable = mysqlTable("retention_records", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  entityType: varchar("entity_type", { length: 32 }).notNull().default("client"),
  entityId: int("entity_id"),
  raBillId: int("ra_bill_id"),
  billNumber: varchar("bill_number", { length: 64 }).notNull(),
  grossBillAmount: decimal("gross_bill_amount", { precision: 14, scale: 2 }).notNull().default("0"),
  retentionPercent: decimal("retention_percent", { precision: 5, scale: 2 }).notNull().default("5.00"),
  retentionAmount: decimal("retention_amount", { precision: 14, scale: 2 }).notNull().default("0"),
  withheldDate: date("withheld_date", { mode: "string" }).notNull(),
  dlpMonths: int("dlp_months").default(12),
  maturityDate: date("maturity_date", { mode: "string" }),
  releaseStage: varchar("release_stage", { length: 32 }).default("stage_1_handover"),
  releasedAmount: decimal("released_amount", { precision: 14, scale: 2 }).default("0"),
  status: varchar("status", { length: 24 }).notNull().default("withheld"),
  releasedAt: datetime("released_at"),
  releasedById: int("released_by_id"),
  releaseReference: varchar("release_reference", { length: 128 }),
  notes: text("notes"),
  ...ts(),
});

// 54. Client RFIs
export const clientRfisTable = mysqlTable("client_rfis", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  rfiNumber: varchar("rfi_number", { length: 64 }).notNull(),
  subject: varchar("subject", { length: 255 }).notNull(),
  category: varchar("category", { length: 64 }).notNull().default("general"),
  question: text("question").notNull(),
  proposedSolution: text("proposed_solution"),
  drawingReference: varchar("drawing_reference", { length: 128 }),
  clientContactName: varchar("client_contact_name", { length: 128 }),
  clientContactEmail: varchar("client_contact_email", { length: 128 }),
  priority: varchar("priority", { length: 16 }).notNull().default("medium"),
  dueDate: date("due_date", { mode: "string" }),
  status: varchar("status", { length: 24 }).notNull().default("submitted"),
  submittedById: int("submitted_by_id"),
  response: text("response"),
  respondedById: int("responded_by_id"),
  respondedAt: datetime("responded_at"),
  closedAt: datetime("closed_at"),
  attachments: longtext("attachments"),
  ...ts(),
});

// 55. Client DLP Defects
export const clientDlpDefectsTable = mysqlTable("client_dlp_defects", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  defectNumber: varchar("defect_number", { length: 64 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  location: varchar("location", { length: 128 }).notNull(),
  trade: varchar("trade", { length: 64 }).notNull().default("Civil"),
  description: text("description").notNull(),
  photoUrl: longtext("photo_url"),
  severity: varchar("severity", { length: 16 }).notNull().default("minor"),
  reportedByClientName: varchar("reported_by_client_name", { length: 128 }),
  reportedDate: date("reported_date", { mode: "string" }).notNull(),
  rectifiedDate: date("rectified_date", { mode: "string" }),
  rectificationNotes: text("rectification_notes"),
  rectifiedPhotoUrl: longtext("rectified_photo_url"),
  status: varchar("status", { length: 24 }).notNull().default("reported"),
  assignedToId: int("assigned_to_id"),
  rectifiedById: int("rectified_by_id"),
  verifiedByClientAt: datetime("verified_by_client_at"),
  ...ts(),
});

// 56. Branches
export const branchesTable = mysqlTable("branches", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  code: varchar("code", { length: 32 }).notNull(),
  name: varchar("name", { length: 128 }).notNull(),
  city: varchar("city", { length: 64 }).notNull(),
  state: varchar("state", { length: 64 }).notNull(),
  gstin: varchar("gstin", { length: 32 }).notNull(),
  address: text("address"),
  phone: varchar("phone", { length: 32 }),
  email: varchar("email", { length: 128 }),
  isHeadquarters: boolean("is_headquarters").notNull().default(false),
  status: varchar("status", { length: 24 }).notNull().default("active"),
  ...ts(),
});

// 57. CPM Schedule Tasks
export const cpmScheduleTasksTable = mysqlTable("cpm_schedule_tasks", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  wbsCode: varchar("wbs_code", { length: 32 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  trade: varchar("trade", { length: 64 }).notNull(),
  durationDays: int("duration_days").notNull().default(1),
  plannedStart: date("planned_start", { mode: "string" }).notNull(),
  plannedFinish: date("planned_finish", { mode: "string" }).notNull(),
  actualStart: date("actual_start", { mode: "string" }),
  actualFinish: date("actual_finish", { mode: "string" }),
  progressPercent: decimal("progress_percent", { precision: 5, scale: 2 }).notNull().default("0.00"),
  predecessorIds: text("predecessor_ids").notNull().default("[]"),
  earlyStart: int("early_start").notNull().default(0),
  earlyFinish: int("early_finish").notNull().default(0),
  lateStart: int("late_start").notNull().default(0),
  lateFinish: int("late_finish").notNull().default(0),
  totalFloat: int("total_float").notNull().default(0),
  isCritical: boolean("is_critical").notNull().default(false),
  status: varchar("status", { length: 24 }).notNull().default("not_started"),
  ...ts(),
});

// 58. Project Risk Assessments
export const projectRiskAssessmentsTable = mysqlTable("project_risk_assessments", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  riskScore: int("risk_score").notNull().default(20),
  riskCategory: varchar("risk_category", { length: 32 }).notNull().default("low"),
  cpi: decimal("cpi", { precision: 5, scale: 2 }).notNull().default("1.00"),
  spi: decimal("spi", { precision: 5, scale: 2 }).notNull().default("1.00"),
  scheduleHealth: varchar("schedule_health", { length: 32 }).notNull().default("on_track"),
  budgetHealth: varchar("budget_health", { length: 32 }).notNull().default("within_budget"),
  topRiskFactors: text("top_risk_factors").notNull().default("[]"),
  recommendedMitigations: text("recommended_mitigations").notNull().default("[]"),
  assessedAt: datetime("assessed_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  ...ts(),
});

// 59. BOQ Takeoffs
export const boqTakeoffsTable = mysqlTable("boq_takeoffs", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id"),
  title: varchar("title", { length: 255 }).notNull(),
  promptText: text("prompt_text").notNull(),
  spaceType: varchar("space_type", { length: 64 }).notNull().default("commercial_office"),
  carpetAreaSqft: decimal("carpet_area_sqft", { precision: 10, scale: 2 }).notNull(),
  estimatedCost: decimal("estimated_cost", { precision: 14, scale: 2 }).notNull(),
  takeoffItemsJson: longtext("takeoff_items_json").notNull(),
  status: varchar("status", { length: 24 }).notNull().default("generated"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 60. SaaS Domain Configurations
export const domainConfigsTable = mysqlTable("domain_configs", {
  id: int("id").autoincrement().primaryKey(),
  domainKey: varchar("domain_key", { length: 64 }).notNull().unique(),
  label: varchar("label", { length: 128 }).notNull(),
  description: text("description"),
  defaultModules: json("default_modules").$type<string[]>().notNull(),
  terminology: json("terminology").$type<Record<string, string>>().notNull(),
  presets: json("presets").$type<{
    machinery?: string[];
    delays?: string[];
    trades?: string[];
    activities?: string[];
  }>().notNull(),
  defaultRoles: json("default_roles").$type<string[]>().notNull(),
  isSystem: boolean("is_system").notNull().default(true),
  ...ts(),
});

// 61. SaaS Tenants / Organizations
export const tenantsTable = mysqlTable("tenants", {
  id: int("id").autoincrement().primaryKey(),
  slug: varchar("slug", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 255 }).notNull(),
  domainKey: varchar("domain_key", { length: 64 }).notNull().default("construction"),
  productTitle: varchar("product_title", { length: 128 }).notNull().default("Turnkey 360°"),
  tagline: varchar("tagline", { length: 255 }).default("Operations & ERP Suite"),
  planTier: varchar("plan_tier", { length: 32 }).notNull().default("enterprise"),
  status: varchar("status", { length: 24 }).notNull().default("active"),
  enabledModules: json("enabled_modules").$type<string[]>().notNull(),
  terminologyOverrides: json("terminology_overrides").$type<Record<string, string>>().notNull(),
  presetsJson: json("presets_json").$type<{
    machinery?: string[];
    delays?: string[];
    trades?: string[];
    activities?: string[];
  }>().notNull(),
  contactEmail: varchar("contact_email", { length: 255 }),
  currency: varchar("currency", { length: 16 }).notNull().default("INR"),
  currencySymbol: varchar("currency_symbol", { length: 8 }).notNull().default("₹"),
  locale: varchar("locale", { length: 24 }).notNull().default("en-IN"),
  timezone: varchar("timezone", { length: 64 }).notNull().default("Asia/Kolkata"),
  taxConfigJson: json("tax_config_json").$type<{
    taxSystem?: string;
    taxLabel?: string;
    taxIdLabel?: string;
    defaultTaxRate?: number;
    retentionRate?: number;
    secondaryTaxLabel?: string;
    retentionFormLabel?: string;
    fiscalYearStartMonth?: number;
    countryCode?: string;
  }>(),
  brandingJson: json("branding_json").$type<{
    logoUrl?: string;
    primaryColor?: string;
    accentColor?: string;
    footerNote?: string;
  }>(),
  defaultPettyCashFloat: decimal("default_petty_cash_float", { precision: 14, scale: 2 }).default("50000.00"),
  maxUsers: int("max_users").notNull().default(100),
  maxProjects: int("max_projects").notNull().default(50),
  ...ts(),
});

// 62. Generic ERP Integration Profiles
export const erpIntegrationsTable = mysqlTable("erp_integrations", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  profileKey: varchar("profile_key", { length: 64 }).notNull(),
  name: varchar("name", { length: 128 }).notNull(),
  providerType: varchar("provider_type", { length: 64 }).notNull().default("generic"),
  format: varchar("format", { length: 24 }).notNull().default("json"), // json | csv | xml | tally_xml
  webhookUrl: varchar("webhook_url", { length: 512 }),
  authHeaderName: varchar("auth_header_name", { length: 64 }).default("Authorization"),
  ledgerMappingJson: json("ledger_mapping_json").$type<{
    salesRevenueLedger?: string;
    purchaseExpenseLedger?: string;
    cgstOutputLedger?: string;
    sgstOutputLedger?: string;
    cgstInputLedger?: string;
    sgstInputLedger?: string;
    debtorGroup?: string;
    creditorGroup?: string;
    revenueAccount?: string;
    receivableAccount?: string;
    payableAccount?: string;
    taxOutputAccount?: string;
    taxInputAccount?: string;
    retentionAccount?: string;
    wipAccount?: string;
    cogsExpenseAccount?: string;
    defaultCostCenter?: string;
  }>().notNull(),
  fieldMappingJson: json("field_mapping_json").$type<Record<string, string>>().notNull(),
  isDefault: boolean("is_default").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  ...ts(),
});


// 63. SaaS Platform Admins
export const platformAdminsTable = mysqlTable("platform_admins", {
  id: int("id").autoincrement().primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 255 }).notNull(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  passwordSalt: varchar("password_salt", { length: 64 }).notNull(),
  status: varchar("status", { length: 24 }).notNull().default("active"),
  lastLoginAt: datetime("last_login_at"),
  ...ts(),
});

// 64. ERP Webhook Subscriptions
export const erpWebhooksTable = mysqlTable("erp_webhooks", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  integrationId: int("integration_id"),
  name: varchar("name", { length: 128 }).notNull(),
  targetUrl: varchar("target_url", { length: 512 }).notNull(),
  secretHash: varchar("secret_hash", { length: 512 }).notNull(),
  secretPreview: varchar("secret_preview", { length: 24 }).notNull(),
  events: json("events").$type<string[]>().notNull(),
  isActive: boolean("is_active").notNull().default(true),
  lastDeliveryAt: datetime("last_delivery_at"),
  lastStatusCode: int("last_status_code"),
  lastError: text("last_error"),
  failureCount: int("failure_count").notNull().default(0),
  ...ts(),
});

// 65. Scoped Tenant ERP API Keys
export const tenantApiKeysTable = mysqlTable("tenant_api_keys", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  name: varchar("name", { length: 128 }).notNull(),
  keyPrefix: varchar("key_prefix", { length: 24 }).notNull(),
  keyHash: varchar("key_hash", { length: 128 }).notNull().unique(),
  scopes: json("scopes").$type<string[]>().notNull(),
  isActive: boolean("is_active").notNull().default(true),
  lastUsedAt: datetime("last_used_at"),
  expiresAt: datetime("expires_at"),
  createdById: int("created_by_id"),
  ...ts(),
});

// 66. Platform Audit Logs
export const platformAuditLogsTable = mysqlTable("platform_audit_logs", {
  id: int("id").autoincrement().primaryKey(),
  actorEmail: varchar("actor_email", { length: 255 }).notNull(),
  actorType: varchar("actor_type", { length: 32 }).notNull().default("platform_admin"),
  action: varchar("action", { length: 128 }).notNull(),
  targetTenantId: int("target_tenant_id"),
  detailsJson: json("details_json").$type<Record<string, unknown>>(),
  ...ts(),
});

// 67. Workshop Production Orders (Phase 4B Modular / Furniture Manufacturing)
export const workshopProductionOrdersTable = mysqlTable("workshop_production_orders", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  projectId: int("project_id").notNull(),
  orderNumber: varchar("order_number", { length: 64 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  unitType: varchar("unit_type", { length: 64 }).notNull().default("modular_cabinet"),
  quantity: int("quantity").notNull().default(1),
  materialSpec: varchar("material_spec", { length: 255 }),
  finishSpec: varchar("finish_spec", { length: 255 }),
  bomItemsJson: json("bom_items_json").$type<Array<{ item: string; qty: number; unit: string; cutSize?: string }>>(),
  status: varchar("status", { length: 32 }).notNull().default("queued"),
  assignedToId: int("assigned_to_id"),
  dueDate: date("due_date", { mode: "string" }),
  dispatchedAt: datetime("dispatched_at"),
  notes: text("notes"),
  ...ts(),
});
