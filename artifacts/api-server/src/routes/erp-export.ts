import { Router, type NextFunction, type Request, type Response } from "express";
import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import {
  db,
  invoicesTable,
  raBillsTable,
  vendorInvoicesTable,
  purchaseOrdersTable,
  expensesTable,
  projectsTable,
  vendorsTable,
  companySettingsTable,
  erpIntegrationsTable,
  erpWebhooksTable,
  tenantApiKeysTable,
} from "@workspace/db";
import { requireModule, requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { getUserScope } from "./projects";
import { assertSameTenant, parsePositiveIntId, requireParamId } from "../lib/request-helpers";
import { sendRouteError } from "../lib/error-handler";
import { insertReturning, updateReturning, deleteReturning } from "../lib/db-helpers";
import { getTenantWorkspacePayload } from "../lib/session";
import {
  encryptWebhookSecret,
  hashApiKey,
  signWebhookPayload,
  validateExternalWebhookUrl,
} from "../lib/erp-webhooks";

const router = Router();

export interface VoucherJournalLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  taxRate: number;
  taxAmount: number;
  costCenter: string;
}

export interface AccountingVoucher {
  voucherId: string;
  entityId: number;
  voucherType: "sales_invoice" | "progress_bill" | "purchase_order" | "vendor_bill" | "site_expense" | "payment_entry";
  voucherNumber: string;
  date: string;
  partyName: string;
  partyTaxId?: string | null;
  projectId: number | null;
  projectName: string;
  currency: string;
  netAmount: number;
  taxRate: number;
  taxAmount: number;
  grossTotal: number;
  status: string;
  externalErpRef: string | null;
  syncedAt: string | null;
  narration: string;
  ledgerEntries: VoucherJournalLine[];
  journalLines: VoucherJournalLine[];
}

function escXml(str: unknown): string {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escCsv(val: unknown): string {
  const raw = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function formatTallyDate(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const d = typeof dateStr === "string" ? new Date(dateStr) : dateStr;
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

function formatIsoDate(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return new Date().toISOString().slice(0, 10);
  if (typeof dateStr === "string" && /^\d{4}-\d{2}-\d{2}/.test(dateStr)) return dateStr.slice(0, 10);
  const d = typeof dateStr === "string" ? new Date(dateStr) : dateStr;
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

/**
 * Authenticates external ERP server pulls using X-ERP-API-Key OR standard user JWT/session.
 */
async function authenticateErpPullOrUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  const apiKey = typeof req.headers["x-erp-api-key"] === "string" ? req.headers["x-erp-api-key"].trim() : "";
  if (apiKey) {
    const keyHash = hashApiKey(apiKey);
    const [keyRow] = await db
      .select()
      .from(tenantApiKeysTable)
      .where(and(eq(tenantApiKeysTable.keyHash, keyHash), eq(tenantApiKeysTable.isActive, true)))
      .limit(1);

    if (!keyRow) {
      res.status(401).json({ error: "Invalid or revoked ERP API Key" });
      return;
    }
    if (keyRow.expiresAt && new Date(keyRow.expiresAt).getTime() < Date.now()) {
      res.status(401).json({ error: "ERP API Key has expired" });
      return;
    }
    await db
      .update(tenantApiKeysTable)
      .set({ lastUsedAt: new Date() })
      .where(eq(tenantApiKeysTable.id, keyRow.id));

    req.apiKeyAuth = {
      tenantId: Number(keyRow.tenantId) || 1,
      keyId: keyRow.id,
      scopes: Array.isArray(keyRow.scopes) ? keyRow.scopes : ["erp:read"],
    };
    req.tenantId = req.apiKeyAuth.tenantId;
    return next();
  }

  return requireRole(["admin", "accountant", "project_manager"])(req, res, next);
}

function resolveCoa(ledgerMap: Record<string, string | undefined>) {
  return {
    revenueName: ledgerMap.salesRevenueLedger || "Project & Service Revenue",
    revenueCode: ledgerMap.revenueAccount || "4000-REVENUE",
    receivableName: ledgerMap.debtorGroup || "Accounts Receivable",
    receivableCode: ledgerMap.receivableAccount || "1200-AR",
    payableName: ledgerMap.creditorGroup || "Accounts Payable",
    payableCode: ledgerMap.payableAccount || "2000-AP",
    cogsName: ledgerMap.purchaseExpenseLedger || "Direct Materials & Execution Cost",
    cogsCode: ledgerMap.cogsExpenseAccount || "5000-COGS",
    taxOutName: ledgerMap.cgstOutputLedger || "Output Tax Payable",
    taxOutCode: ledgerMap.taxOutputAccount || "2200-TAX-OUT",
    taxInName: ledgerMap.cgstInputLedger || "Input Tax Credit",
    taxInCode: ledgerMap.taxInputAccount || "1300-TAX-IN",
    retentionName: "Retention Receivable",
    retentionCode: ledgerMap.retentionAccount || "1250-RETENTION",
    cashCode: "1000-BANK-CASH",
    cashName: "Operating Bank / Imprest Float",
    defaultCostCenter: ledgerMap.defaultCostCenter || "SITE-OPS",
  };
}

export async function generateErpExport(opts: {
  req: Request;
  res: Response;
  entity: string;
  format: string;
  profileKey?: string;
  projectId?: number | null;
  since?: string;
  syncStatus?: string;
  limit?: number;
  cursor?: number;
}) {
  const { req, res, entity, format, profileKey, projectId, since, syncStatus, limit = 200, cursor = 0 } = opts;

  let tenantId = 1;
  let isOrgWide = true;
  let visibleProjectIds: Set<number> | null = null;

  if (req.apiKeyAuth) {
    tenantId = req.apiKeyAuth.tenantId;
    isOrgWide = true;
  } else {
    const scope = await getUserScope(req, ["admin"]);
    tenantId = scope.tenantId;
    isOrgWide = scope.isOrgWide;
    visibleProjectIds = scope.visibleProjectIds;
    if (projectId && !(await ensureProjectAccessSafe(req, res, projectId))) {
      if (res.headersSent) return null as any;
      throw Object.assign(new Error("Project access denied"), { status: 403 });
    }
  }

  const workspace = await getTenantWorkspacePayload(tenantId);
  const defaultTaxRate = Number(workspace.taxConfig?.defaultTaxRate ?? 18);
  const currency = workspace.currency || "INR";

  const [company] = await db
    .select()
    .from(companySettingsTable)
    .where(eq(companySettingsTable.tenantId, tenantId))
    .limit(1);

  const profiles = await db
    .select()
    .from(erpIntegrationsTable)
    .where(eq(erpIntegrationsTable.tenantId, tenantId));

  const activeProfile =
    (profileKey ? profiles.find((p) => p.profileKey === profileKey) : undefined) ||
    profiles.find((p) => p.format === format && p.isActive) ||
    profiles.find((p) => p.isDefault) ||
    profiles[0];

  const ledgerMap = (activeProfile?.ledgerMappingJson || {}) as Record<string, string | undefined>;
  const fieldMap = (activeProfile?.fieldMappingJson || {}) as Record<string, string>;
  const coa = resolveCoa(ledgerMap);

  const [projects, vendors] = await Promise.all([
    db.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId)),
    db.select().from(vendorsTable).where(eq(vendorsTable.tenantId, tenantId)),
  ]);
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const vendorMap = new Map(vendors.map((v) => [v.id, v]));

  const hasAccess = (pid: number | null | undefined) => {
    if (projectId && Number(pid) !== projectId) return false;
    return isOrgWide || (pid != null && Boolean(visibleProjectIds?.has(Number(pid))));
  };

  let vouchers: AccountingVoucher[] = [];
  const normEntity = (entity || "invoices").toLowerCase();
  const costCenterFor = (pid: number | null) =>
    pid ? `PROJ-${pid}` : coa.defaultCostCenter;

  if (normEntity === "invoices" || normEntity === "sales" || normEntity === "all") {
    const raw = await db
      .select()
      .from(invoicesTable)
      .where(eq(invoicesTable.tenantId, tenantId))
      .orderBy(desc(invoicesTable.id));
    for (const inv of raw) {
      if (!hasAccess(inv.projectId)) continue;
      const proj = inv.projectId ? projectMap.get(inv.projectId) : undefined;
      const partyName = inv.clientName || proj?.clientName || "Client Receivable";
      const net = Number(inv.amount || 0);
      const tRate = Number(inv.taxRate ?? defaultTaxRate);
      const tax = Number(inv.taxAmount ?? (net * tRate) / 100);
      const gross = Number(inv.totalWithTax || net + tax);
      const cc = costCenterFor(inv.projectId);
      const entries: VoucherJournalLine[] = [
        { accountCode: coa.receivableCode, accountName: `${partyName} (${coa.receivableName})`, debit: gross, credit: 0, taxRate: 0, taxAmount: 0, costCenter: cc },
        { accountCode: coa.revenueCode, accountName: coa.revenueName, debit: 0, credit: net, taxRate: tRate, taxAmount: tax, costCenter: cc },
        ...(tax > 0 ? [{ accountCode: coa.taxOutCode, accountName: coa.taxOutName, debit: 0, credit: tax, taxRate: tRate, taxAmount: tax, costCenter: cc }] : []),
      ];
      vouchers.push({
        voucherId: `INV-${inv.id}`,
        entityId: inv.id,
        voucherType: "sales_invoice",
        voucherNumber: inv.invoiceNumber,
        date: formatIsoDate(inv.invoiceDate || inv.createdAt),
        partyName,
        partyTaxId: inv.gstin,
        projectId: inv.projectId,
        projectName: proj?.name || `Project #${inv.projectId}`,
        currency,
        netAmount: net,
        taxRate: tRate,
        taxAmount: tax,
        grossTotal: gross,
        status: inv.status,
        externalErpRef: inv.externalErpRef ?? null,
        syncedAt: inv.syncedAt ? new Date(inv.syncedAt).toISOString() : null,
        narration: `Invoice ${inv.invoiceNumber} - ${proj?.name || "Project"}`,
        ledgerEntries: entries,
        journalLines: entries,
      });
    }
  }

  if (normEntity === "bills" || normEntity === "ra_bills" || normEntity === "all") {
    const raw = await db
      .select()
      .from(raBillsTable)
      .where(eq(raBillsTable.tenantId, tenantId))
      .orderBy(desc(raBillsTable.id));
    for (const bill of raw) {
      if (!hasAccess(bill.projectId)) continue;
      const proj = projectMap.get(bill.projectId);
      const partyName = proj?.clientName || "Client Progress Billing";
      const net = Number(bill.netBillableAmount || bill.amount || 0);
      const retention = Number(bill.retentionAmount || 0);
      const gross = Number(bill.grossAmount || net + retention);
      const cc = costCenterFor(bill.projectId);
      const entries: VoucherJournalLine[] = [
        { accountCode: coa.receivableCode, accountName: `${partyName} (${coa.receivableName})`, debit: net, credit: 0, taxRate: 0, taxAmount: 0, costCenter: cc },
        ...(retention > 0 ? [{ accountCode: coa.retentionCode, accountName: coa.retentionName, debit: retention, credit: 0, taxRate: 0, taxAmount: 0, costCenter: cc }] : []),
        { accountCode: coa.revenueCode, accountName: coa.revenueName, debit: 0, credit: gross, taxRate: 0, taxAmount: 0, costCenter: cc },
      ];
      vouchers.push({
        voucherId: `RA-${bill.id}`,
        entityId: bill.id,
        voucherType: "progress_bill",
        voucherNumber: bill.billNumber,
        date: formatIsoDate(bill.createdAt),
        partyName,
        projectId: bill.projectId,
        projectName: proj?.name || `Project #${bill.projectId}`,
        currency,
        netAmount: net,
        taxRate: 0,
        taxAmount: 0,
        grossTotal: gross,
        status: bill.status,
        externalErpRef: bill.externalErpRef ?? null,
        syncedAt: bill.syncedAt ? new Date(bill.syncedAt).toISOString() : null,
        narration: `RA Bill ${bill.billNumber}: ${bill.milestone || ""}`,
        ledgerEntries: entries,
        journalLines: entries,
      });
    }
  }

  if (normEntity === "vendor_bills" || normEntity === "purchase" || normEntity === "all") {
    const raw = await db
      .select()
      .from(vendorInvoicesTable)
      .where(eq(vendorInvoicesTable.tenantId, tenantId))
      .orderBy(desc(vendorInvoicesTable.id));
    for (const vi of raw) {
      if (!hasAccess(vi.projectId)) continue;
      const proj = projectMap.get(vi.projectId);
      const vendor = vendorMap.get(vi.vendorId);
      const partyName = vendor?.name || `Vendor #${vi.vendorId}`;
      const net = Number(vi.amount || 0);
      const tax = Number(vi.taxAmount || 0);
      const gross = net + tax;
      const tRate = net > 0 && tax > 0 ? Number(((tax / net) * 100).toFixed(2)) : 0;
      const cc = costCenterFor(vi.projectId);
      const entries: VoucherJournalLine[] = [
        { accountCode: coa.cogsCode, accountName: coa.cogsName, debit: net, credit: 0, taxRate: tRate, taxAmount: tax, costCenter: cc },
        ...(tax > 0 ? [{ accountCode: coa.taxInCode, accountName: coa.taxInName, debit: tax, credit: 0, taxRate: tRate, taxAmount: tax, costCenter: cc }] : []),
        { accountCode: coa.payableCode, accountName: `${partyName} (${coa.payableName})`, debit: 0, credit: gross, taxRate: 0, taxAmount: 0, costCenter: cc },
      ];
      vouchers.push({
        voucherId: `VINV-${vi.id}`,
        entityId: vi.id,
        voucherType: "vendor_bill",
        voucherNumber: vi.invoiceNumber,
        date: formatIsoDate(vi.invoiceDate || vi.createdAt),
        partyName,
        projectId: vi.projectId,
        projectName: proj?.name || `Project #${vi.projectId}`,
        currency,
        netAmount: net,
        taxRate: tRate,
        taxAmount: tax,
        grossTotal: gross,
        status: vi.status,
        externalErpRef: vi.externalErpRef ?? null,
        syncedAt: vi.syncedAt ? new Date(vi.syncedAt).toISOString() : null,
        narration: `Vendor Bill ${vi.invoiceNumber} - ${partyName}`,
        ledgerEntries: entries,
        journalLines: entries,
      });
    }
  }

  if (normEntity === "pos" || normEntity === "purchase_orders" || normEntity === "all") {
    const raw = await db
      .select()
      .from(purchaseOrdersTable)
      .where(eq(purchaseOrdersTable.tenantId, tenantId))
      .orderBy(desc(purchaseOrdersTable.id));
    for (const po of raw) {
      if (!hasAccess(po.projectId)) continue;
      const proj = projectMap.get(po.projectId);
      const vendor = vendorMap.get(po.vendorId);
      const partyName = vendor?.name || `Vendor #${po.vendorId}`;
      const net = Number(po.totalAmount || 0);
      const cc = costCenterFor(po.projectId);
      const entries: VoucherJournalLine[] = [
        { accountCode: coa.cogsCode, accountName: coa.cogsName, debit: net, credit: 0, taxRate: 0, taxAmount: 0, costCenter: cc },
        { accountCode: coa.payableCode, accountName: `${partyName} (${coa.payableName})`, debit: 0, credit: net, taxRate: 0, taxAmount: 0, costCenter: cc },
      ];
      vouchers.push({
        voucherId: `PO-${po.id}`,
        entityId: po.id,
        voucherType: "purchase_order",
        voucherNumber: po.poNumber,
        date: formatIsoDate(po.createdAt),
        partyName,
        projectId: po.projectId,
        projectName: proj?.name || `Project #${po.projectId}`,
        currency,
        netAmount: net,
        taxRate: 0,
        taxAmount: 0,
        grossTotal: net,
        status: po.status,
        externalErpRef: po.externalErpRef ?? null,
        syncedAt: po.syncedAt ? new Date(po.syncedAt).toISOString() : null,
        narration: `PO ${po.poNumber} - ${po.description || ""}`,
        ledgerEntries: entries,
        journalLines: entries,
      });
    }
  }

  if (normEntity === "expenses" || normEntity === "all") {
    const raw = await db
      .select()
      .from(expensesTable)
      .where(eq(expensesTable.tenantId, tenantId))
      .orderBy(desc(expensesTable.id));
    for (const exp of raw) {
      if (!hasAccess(exp.projectId)) continue;
      const proj = exp.projectId ? projectMap.get(exp.projectId) : undefined;
      const partyName = exp.vendorOrShopName || "Field Expense / Petty Cash";
      const amt = Number(exp.amount || 0);
      const cc = costCenterFor(exp.projectId);
      const entries: VoucherJournalLine[] = [
        { accountCode: coa.cogsCode, accountName: `Expense (${exp.category})`, debit: amt, credit: 0, taxRate: 0, taxAmount: 0, costCenter: cc },
        { accountCode: coa.cashCode, accountName: `${partyName} (${coa.cashName})`, debit: 0, credit: amt, taxRate: 0, taxAmount: 0, costCenter: cc },
      ];
      vouchers.push({
        voucherId: `EXP-${exp.id}`,
        entityId: exp.id,
        voucherType: "site_expense",
        voucherNumber: exp.billReferenceNumber || `EXP-${exp.id}`,
        date: formatIsoDate(exp.expenseDate || exp.createdAt),
        partyName,
        projectId: exp.projectId,
        projectName: proj?.name || "General Overhead",
        currency,
        netAmount: amt,
        taxRate: 0,
        taxAmount: 0,
        grossTotal: amt,
        status: exp.status,
        externalErpRef: exp.externalErpRef ?? null,
        syncedAt: exp.syncedAt ? new Date(exp.syncedAt).toISOString() : null,
        narration: exp.description,
        ledgerEntries: entries,
        journalLines: entries,
      });
    }
  }

  if (normEntity === "payments" || normEntity === "all") {
    const [paidInvs, paidBills] = await Promise.all([
      db.select().from(invoicesTable).where(eq(invoicesTable.tenantId, tenantId)).orderBy(desc(invoicesTable.id)),
      db.select().from(vendorInvoicesTable).where(eq(vendorInvoicesTable.tenantId, tenantId)).orderBy(desc(vendorInvoicesTable.id)),
    ]);
    for (const inv of paidInvs) {
      if (!["paid", "reconciled", "closed"].includes(String(inv.status)) || !hasAccess(inv.projectId)) continue;
      const proj = inv.projectId ? projectMap.get(inv.projectId) : undefined;
      const netRec = Number(inv.netReceivedAmount || inv.totalWithTax || inv.amount || 0);
      const tds = Number(inv.tdsAmount || 0);
      const settled = netRec + tds;
      const cc = costCenterFor(inv.projectId);
      const party = inv.clientName || proj?.clientName || "Client";
      const entries: VoucherJournalLine[] = [
        { accountCode: coa.cashCode, accountName: coa.cashName, debit: netRec, credit: 0, taxRate: 0, taxAmount: 0, costCenter: cc },
        ...(tds > 0 ? [{ accountCode: coa.taxInCode, accountName: `${workspace.taxConfig?.secondaryTaxLabel || "TDS"} Receivable`, debit: tds, credit: 0, taxRate: 0, taxAmount: 0, costCenter: cc }] : []),
        { accountCode: coa.receivableCode, accountName: `${party} (${coa.receivableName})`, debit: 0, credit: settled, taxRate: 0, taxAmount: 0, costCenter: cc },
      ];
      vouchers.push({
        voucherId: `PAY-IN-${inv.id}`,
        entityId: inv.id,
        voucherType: "payment_entry",
        voucherNumber: inv.paymentReference || `RCPT-${inv.invoiceNumber}`,
        date: formatIsoDate(inv.paymentDate || inv.updatedAt),
        partyName: party,
        projectId: inv.projectId,
        projectName: proj?.name || `Project #${inv.projectId}`,
        currency,
        netAmount: netRec,
        taxRate: 0,
        taxAmount: tds,
        grossTotal: settled,
        status: "settled",
        externalErpRef: inv.externalErpRef ?? null,
        syncedAt: inv.syncedAt ? new Date(inv.syncedAt).toISOString() : null,
        narration: `Receipt against ${inv.invoiceNumber} (Ref: ${inv.paymentReference || "N/A"})`,
        ledgerEntries: entries,
        journalLines: entries,
      });
    }
    for (const vi of paidBills) {
      if (vi.status !== "paid" || !hasAccess(vi.projectId)) continue;
      const proj = projectMap.get(vi.projectId);
      const vendor = vendorMap.get(vi.vendorId);
      const party = vendor?.name || `Vendor #${vi.vendorId}`;
      const paidAmt = Number(vi.paidAmount || vi.amount || 0);
      const cc = costCenterFor(vi.projectId);
      const entries: VoucherJournalLine[] = [
        { accountCode: coa.payableCode, accountName: `${party} (${coa.payableName})`, debit: paidAmt, credit: 0, taxRate: 0, taxAmount: 0, costCenter: cc },
        { accountCode: coa.cashCode, accountName: coa.cashName, debit: 0, credit: paidAmt, taxRate: 0, taxAmount: 0, costCenter: cc },
      ];
      vouchers.push({
        voucherId: `PAY-OUT-${vi.id}`,
        entityId: vi.id,
        voucherType: "payment_entry",
        voucherNumber: vi.paymentReference || `PAY-${vi.invoiceNumber}`,
        date: formatIsoDate(vi.paymentDate || vi.updatedAt),
        partyName: party,
        projectId: vi.projectId,
        projectName: proj?.name || `Project #${vi.projectId}`,
        currency,
        netAmount: paidAmt,
        taxRate: 0,
        taxAmount: 0,
        grossTotal: paidAmt,
        status: "paid",
        externalErpRef: vi.externalErpRef ?? null,
        syncedAt: vi.syncedAt ? new Date(vi.syncedAt).toISOString() : null,
        narration: `Payout for Vendor Bill ${vi.invoiceNumber} (${vi.paymentMode || "transfer"})`,
        ledgerEntries: entries,
        journalLines: entries,
      });
    }
  }

  // Apply incremental filters (since / syncStatus / cursor / limit)
  if (since) {
    vouchers = vouchers.filter((v) => v.date >= since);
  }
  if (syncStatus === "unsynced") {
    vouchers = vouchers.filter((v) => !v.externalErpRef && !v.syncedAt);
  } else if (syncStatus === "synced") {
    vouchers = vouchers.filter((v) => Boolean(v.externalErpRef || v.syncedAt));
  }

  const totalCount = vouchers.length;
  const safeLimit = Math.min(500, Math.max(1, Number(limit) || 200));
  const safeCursor = Math.max(0, Number(cursor) || 0);
  const pagedVouchers = vouchers.slice(safeCursor, safeCursor + safeLimit);
  const nextCursor = safeCursor + pagedVouchers.length < totalCount ? safeCursor + pagedVouchers.length : null;

  const companyName = company?.companyName || workspace.tenantName || "Turnkey Workspace";
  const dateStamp = new Date().toISOString().slice(0, 10);
  const normFormat = (format || "json").toLowerCase();

  if (normFormat === "csv") {
    const kVoucher = fieldMap.voucherNumber || "voucher_number";
    const kParty = fieldMap.partyName || "party_name";
    const kNet = fieldMap.grossAmount || "net_amount";
    const kTax = fieldMap.taxAmount || "tax_amount";
    const kGross = fieldMap.totalAmount || "gross_total";
    const headers = [
      "voucher_id",
      "voucher_type",
      kVoucher,
      "date",
      kParty,
      "project_name",
      "currency",
      kNet,
      kTax,
      kGross,
      "status",
      "external_erp_ref",
      "narration",
    ];
    const rows = pagedVouchers.map((v) =>
      [
        v.voucherId,
        v.voucherType,
        v.voucherNumber,
        v.date,
        v.partyName,
        v.projectName,
        v.currency,
        v.netAmount.toFixed(2),
        v.taxAmount.toFixed(2),
        v.grossTotal.toFixed(2),
        v.status,
        v.externalErpRef || "",
        v.narration,
      ]
        .map(escCsv)
        .join(","),
    );
    return {
      contentType: "text/csv; charset=utf-8",
      filename: `erp_${normEntity}_${dateStamp}.csv`,
      body: [headers.join(","), ...rows].join("\n"),
    };
  }

  if (normFormat === "xml") {
    const voucherNodes = pagedVouchers
      .map(
        (v) => `  <AccountingVoucher id="${escXml(v.voucherId)}" type="${escXml(v.voucherType)}">
    <DocumentNumber>${escXml(v.voucherNumber)}</DocumentNumber>
    <IssueDate>${escXml(v.date)}</IssueDate>
    <Counterparty>${escXml(v.partyName)}</Counterparty>
    <Project>${escXml(v.projectName)}</Project>
    <Currency>${escXml(v.currency)}</Currency>
    <NetAmount>${v.netAmount.toFixed(2)}</NetAmount>
    <TaxAmount>${v.taxAmount.toFixed(2)}</TaxAmount>
    <TotalAmount>${v.grossTotal.toFixed(2)}</TotalAmount>
    <ExternalRef>${escXml(v.externalErpRef || "")}</ExternalRef>
    <JournalLines>
${v.journalLines
  .map(
    (l) => `      <Line accountCode="${escXml(l.accountCode)}" costCenter="${escXml(l.costCenter)}" debit="${l.debit.toFixed(2)}" credit="${l.credit.toFixed(2)}">${escXml(l.accountName)}</Line>`,
  )
  .join("\n")}
    </JournalLines>
  </AccountingVoucher>`,
      )
      .join("\n");
    return {
      contentType: "application/xml; charset=utf-8",
      filename: `erp_${normEntity}_${dateStamp}.xml`,
      body: `<?xml version="1.0" encoding="UTF-8"?>\n<ErpAccountingBatch company="${escXml(companyName)}" tenantId="${tenantId}" entity="${escXml(normEntity)}" currency="${escXml(currency)}" exportedAt="${new Date().toISOString()}">\n${voucherNodes}\n</ErpAccountingBatch>`,
    };
  }

  if (normFormat === "tally_xml") {
    const tallyVouchers = pagedVouchers
      .map((v) => {
        const isSales = v.voucherType === "sales_invoice" || v.voucherType === "progress_bill";
        const tallyType = isSales ? "Sales" : v.voucherType === "payment_entry" ? "Journal" : "Purchase";
        const ledgerNodes = v.ledgerEntries
          .map(
            (l) => `            <ALLLEDGERENTRIES.LIST>
              <LEDGERNAME>${escXml(l.accountName)}</LEDGERNAME>
              <ISDEEMEDPOSITIVE>${l.debit > 0 ? "Yes" : "No"}</ISDEEMEDPOSITIVE>
              <AMOUNT>${l.debit > 0 ? (-l.debit).toFixed(2) : l.credit.toFixed(2)}</AMOUNT>
            </ALLLEDGERENTRIES.LIST>`,
          )
          .join("\n");
        return `        <TALLYMESSAGE xmlns:UDF="TallyUDF">
          <VOUCHER VCHTYPE="${escXml(tallyType)}" ACTION="Create">
            <DATE>${formatTallyDate(v.date)}</DATE>
            <VOUCHERTYPENAME>${escXml(tallyType)}</VOUCHERTYPENAME>
            <VOUCHERNUMBER>${escXml(v.voucherNumber)}</VOUCHERNUMBER>
            <PARTYLEDGERNAME>${escXml(v.partyName)}</PARTYLEDGERNAME>
            <NARRATION>${escXml(v.narration)}</NARRATION>
${ledgerNodes}
          </VOUCHER>
        </TALLYMESSAGE>`;
      })
      .join("\n");
    return {
      contentType: "application/xml; charset=utf-8",
      filename: `tally_${normEntity}_${dateStamp}.xml`,
      body: `<ENVELOPE>\n  <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>\n  <BODY>\n    <IMPORTDATA>\n      <REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME><STATICVARIABLES><SVCURRENTCOMPANY>${escXml(companyName)}</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC>\n      <REQUESTDATA>\n${tallyVouchers}\n      </REQUESTDATA>\n    </IMPORTDATA>\n  </BODY>\n</ENVELOPE>`,
    };
  }

  const mappedVouchers = pagedVouchers.map((v) => {
    const out: Record<string, any> = { ...v };
    for (const [canonicalKey, customKey] of Object.entries(fieldMap)) {
      if (customKey && out[canonicalKey] !== undefined) {
        out[customKey] = out[canonicalKey];
      }
    }
    return out;
  });

  return {
    contentType: "application/json; charset=utf-8",
    filename: `erp_${normEntity}_${dateStamp}.json`,
    body: JSON.stringify(
      {
        schemaVersion: "2.0",
        company: companyName,
        tenantId,
        domainKey: workspace.domainKey,
        currency,
        profileKey: activeProfile?.profileKey || "generic_json",
        entity: normEntity,
        exportedAt: new Date().toISOString(),
        pagination: {
          total: totalCount,
          count: pagedVouchers.length,
          cursor: safeCursor,
          limit: safeLimit,
          nextCursor,
        },
        vouchers: mappedVouchers,
      },
      null,
      2,
    ),
  };
}

async function ensureProjectAccessSafe(req: Request, res: Response, pid: number) {
  const { ensureProjectAccess } = await import("./projects");
  return ensureProjectAccess(req, res, pid);
}

// Generic ERP Profiles
router.get(
  "/erp/profiles",
  requireModule("erp"),
  requireRole(["admin", "accountant", "project_manager"]),
  async (req: Request, res: Response): Promise<void> => {
    const me = await resolveRequestUser(req);
    const profiles = await db
      .select()
      .from(erpIntegrationsTable)
      .where(eq(erpIntegrationsTable.tenantId, me.tenantId))
      .orderBy(erpIntegrationsTable.id);
    res.json(profiles);
  },
);

router.post(
  "/erp/profiles",
  requireModule("erp"),
  requireRole(["admin", "accountant"]),
  async (req: Request, res: Response): Promise<void> => {
    const me = await resolveRequestUser(req);
    const b = req.body || {};
    if (!b.name) {
      res.status(400).json({ error: "Profile name is required" });
      return;
    }
    if (b.webhookUrl) {
      const check = await validateExternalWebhookUrl(String(b.webhookUrl));
      if (!check.valid) {
        res.status(400).json({ error: `Invalid webhookUrl: ${check.reason}` });
        return;
      }
    }
    const profileKey = String(b.profileKey || b.name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_");
    const [created] = await insertReturning(db, erpIntegrationsTable, {
      tenantId: me.tenantId,
      profileKey,
      name: String(b.name).trim(),
      providerType: String(b.providerType || "generic"),
      format: String(b.format || "json"),
      webhookUrl: b.webhookUrl ? String(b.webhookUrl) : null,
      authHeaderName: b.authHeaderName || "Authorization",
      ledgerMappingJson: b.ledgerMappingJson || {},
      fieldMappingJson: b.fieldMappingJson || {},
      isDefault: Boolean(b.isDefault),
      isActive: b.isActive !== false,
    });
    res.status(201).json(created);
  },
);

router.patch(
  "/erp/profiles/:id",
  requireModule("erp"),
  requireRole(["admin", "accountant"]),
  async (req: Request, res: Response): Promise<void> => {
    const me = await resolveRequestUser(req);
    const id = requireParamId(req, res);
    if (id === null) return;
    const [existing] = await db
      .select()
      .from(erpIntegrationsTable)
      .where(and(eq(erpIntegrationsTable.id, id), eq(erpIntegrationsTable.tenantId, me.tenantId)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: "ERP profile not found for this tenant" });
      return;
    }
    const b = req.body || {};
    const updates: Record<string, any> = {};
    if (b.name !== undefined) updates.name = String(b.name).trim();
    if (b.providerType !== undefined) updates.providerType = String(b.providerType);
    if (b.format !== undefined) updates.format = String(b.format);
    if (b.webhookUrl !== undefined) {
      if (b.webhookUrl) {
        const check = await validateExternalWebhookUrl(String(b.webhookUrl));
        if (!check.valid) {
          res.status(400).json({ error: `Invalid webhookUrl: ${check.reason}` });
          return;
        }
      }
      updates.webhookUrl = b.webhookUrl || null;
    }
    if (b.ledgerMappingJson && typeof b.ledgerMappingJson === "object") {
      updates.ledgerMappingJson = b.ledgerMappingJson;
    }
    if (b.fieldMappingJson && typeof b.fieldMappingJson === "object") {
      updates.fieldMappingJson = b.fieldMappingJson;
    }
    if (b.isActive !== undefined) updates.isActive = Boolean(b.isActive);
    if (b.isDefault !== undefined) updates.isDefault = Boolean(b.isDefault);

    const [updated] = await updateReturning(
      db,
      erpIntegrationsTable,
      and(eq(erpIntegrationsTable.id, id), eq(erpIntegrationsTable.tenantId, me.tenantId)),
      updates,
    );
    res.json(updated);
  },
);

// Export Vouchers (supports User JWT OR X-ERP-API-Key external pull)
router.get(
  "/erp/export",
  requireModule("erp"),
  authenticateErpPullOrUser,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const entity = String(req.query.entity || req.query.type || "invoices");
      const format = String(req.query.format || "json");
      const profileKey = req.query.profileKey ? String(req.query.profileKey) : undefined;
      const since = req.query.since ? String(req.query.since) : undefined;
      const syncStatus = req.query.syncStatus ? String(req.query.syncStatus) : "all";
      const limit = req.query.limit ? Number(req.query.limit) : 200;
      const cursor = req.query.cursor ? Number(req.query.cursor) : 0;

      let projectId: number | null = null;
      if (req.query.projectId !== undefined && req.query.projectId !== "") {
        projectId = parsePositiveIntId(req.query.projectId);
        if (!projectId) {
          res.status(400).json({ error: "Invalid projectId parameter" });
          return;
        }
      }

      const result = await generateErpExport({
        req,
        res,
        entity,
        format,
        profileKey,
        projectId,
        since,
        syncStatus,
        limit,
        cursor,
      });

      if (!result || res.headersSent) return;
      res.setHeader("Content-Type", result.contentType);
      res.setHeader("Content-Disposition", `attachment; filename=${result.filename}`);
      res.send(result.body);
    } catch (err: any) {
      if (!res.headersSent) {
        sendRouteError(res, err, "GET /erp/export", "ERP export failed. Please try again.");
      }
    }
  },
);

// Acknowledge & Stamp External ERP References onto Vouchers (Idempotency)
router.post(
  "/erp/vouchers/ack",
  requireModule("erp"),
  authenticateErpPullOrUser,
  async (req: Request, res: Response): Promise<void> => {
    const tenantId = req.apiKeyAuth?.tenantId || Number(req.user?.tenantId) || 1;
    const { voucherType, vouchers = [] } = req.body || {};
    if (!Array.isArray(vouchers) || vouchers.length === 0) {
      res.status(400).json({ error: "vouchers array [{ id, externalErpRef }] is required" });
      return;
    }

    const tableByType: Record<string, any> = {
      sales_invoice: invoicesTable,
      invoices: invoicesTable,
      progress_bill: raBillsTable,
      bills: raBillsTable,
      purchase_order: purchaseOrdersTable,
      pos: purchaseOrdersTable,
      vendor_bill: vendorInvoicesTable,
      vendor_bills: vendorInvoicesTable,
      site_expense: expensesTable,
      expenses: expensesTable,
    };

    const targetTable = tableByType[String(voucherType || "").toLowerCase()];
    if (!targetTable) {
      res.status(400).json({ error: "Unsupported voucherType" });
      return;
    }

    let updatedCount = 0;
    const now = new Date();
    for (const item of vouchers) {
      const idNum = Number(item.id);
      if (!Number.isInteger(idNum) || idNum <= 0 || !item.externalErpRef) continue;
      const rows = await updateReturning(
        db,
        targetTable,
        and(eq(targetTable.id, idNum), eq(targetTable.tenantId, tenantId)),
        {
          externalErpRef: String(item.externalErpRef).slice(0, 128),
          syncedAt: now,
        },
      );
      if (rows.length > 0) updatedCount++;
    }

    res.json({ success: true, updatedCount, syncedAt: now.toISOString() });
  },
);

// Push ERP Batch directly to SSRF-validated Webhook URL
router.post(
  "/erp/push",
  requireModule("erp"),
  requireRole(["admin", "accountant"]),
  async (req: Request, res: Response): Promise<void> => {
    const me = await resolveRequestUser(req);
    const { profileId, entity = "invoices", webhookUrl: bodyWebhookUrl } = req.body || {};
    let targetUrl = bodyWebhookUrl;
    let authHeaderName = "Authorization";

    let profile: any = null;
    if (profileId) {
      [profile] = await db
        .select()
        .from(erpIntegrationsTable)
        .where(and(eq(erpIntegrationsTable.id, Number(profileId)), eq(erpIntegrationsTable.tenantId, me.tenantId)))
        .limit(1);
      if (!profile) {
        res.status(404).json({ error: "ERP profile not found for this tenant" });
        return;
      }
      targetUrl = targetUrl || profile.webhookUrl;
      authHeaderName = profile.authHeaderName || authHeaderName;
    }

    if (!targetUrl) {
      res.status(400).json({ error: "webhookUrl is required to push vouchers to external ERP" });
      return;
    }

    const urlCheck = await validateExternalWebhookUrl(String(targetUrl));
    if (!urlCheck.valid) {
      res.status(400).json({ error: `Rejected webhook URL: ${urlCheck.reason}` });
      return;
    }

    const exported = await generateErpExport({
      req,
      res,
      entity: String(entity),
      format: profile?.format || "json",
      profileKey: profile?.profileKey,
    });

    try {
      const headers: Record<string, string> = { "Content-Type": exported.contentType };
      if (req.body?.authToken) {
        headers[authHeaderName] = String(req.body.authToken);
      }
      const resp = await fetch(urlCheck.url.toString(), {
        method: "POST",
        headers,
        body: exported.body,
        signal: AbortSignal.timeout(8000),
      });
      res.json({
        success: resp.ok,
        statusCode: resp.status,
        deliveredEntity: entity,
        bytesSent: Buffer.byteLength(exported.body, "utf8"),
      });
    } catch (err: any) {
      sendRouteError(
        res,
        Object.assign(new Error("External ERP webhook is unreachable. Please verify the endpoint URL and try again."), { status: 502 }),
        "POST /erp/push",
      );
    }
  },
);

// ─────────────────────────────────────────────────────────────────────────────
// ERP Webhook Subscriptions CRUD & HMAC-SHA256 Verification Test
// ─────────────────────────────────────────────────────────────────────────────
router.get(
  "/erp/webhooks",
  requireModule("erp"),
  requireRole(["admin", "accountant"]),
  async (req: Request, res: Response): Promise<void> => {
    const me = await resolveRequestUser(req);
    const rows = await db
      .select()
      .from(erpWebhooksTable)
      .where(eq(erpWebhooksTable.tenantId, me.tenantId))
      .orderBy(desc(erpWebhooksTable.id));
    res.json(
      rows.map((r) => ({
        id: r.id,
        tenantId: r.tenantId,
        integrationId: r.integrationId,
        name: r.name,
        targetUrl: r.targetUrl,
        secretPreview: r.secretPreview,
        events: r.events,
        isActive: r.isActive,
        lastDeliveryAt: r.lastDeliveryAt,
        lastStatusCode: r.lastStatusCode,
        lastError: r.lastError,
        failureCount: r.failureCount,
        createdAt: r.createdAt,
      })),
    );
  },
);

router.post(
  "/erp/webhooks",
  requireModule("erp"),
  requireRole(["admin", "accountant"]),
  async (req: Request, res: Response): Promise<void> => {
    const me = await resolveRequestUser(req);
    const b = req.body || {};
    if (!b.name || !b.targetUrl) {
      res.status(400).json({ error: "Webhook name and targetUrl are required" });
      return;
    }
    const urlCheck = await validateExternalWebhookUrl(String(b.targetUrl));
    if (!urlCheck.valid) {
      res.status(400).json({ error: `Rejected targetUrl: ${urlCheck.reason}` });
      return;
    }
    const rawSecret = b.secret ? String(b.secret) : `whsec_${crypto.randomBytes(24).toString("hex")}`;
    const events = Array.isArray(b.events) && b.events.length > 0
      ? b.events.map(String)
      : ["invoice.issued", "bill.approved", "po.issued", "payment.recorded", "vendor_bill.matched"];

    const [created] = await insertReturning(db, erpWebhooksTable, {
      tenantId: me.tenantId,
      integrationId: b.integrationId ? Number(b.integrationId) : null,
      name: String(b.name).trim(),
      targetUrl: urlCheck.url.toString(),
      secretHash: encryptWebhookSecret(rawSecret),
      secretPreview: `${rawSecret.slice(0, 8)}...${rawSecret.slice(-4)}`,
      events,
      isActive: b.isActive !== false,
    });

    res.status(201).json({
      id: created!.id,
      name: created!.name,
      targetUrl: created!.targetUrl,
      events: created!.events,
      secretPreview: created!.secretPreview,
      signingSecret: rawSecret,
      isActive: created!.isActive,
    });
  },
);

router.post(
  "/erp/webhooks/:id/test",
  requireModule("erp"),
  requireRole(["admin", "accountant"]),
  async (req: Request, res: Response): Promise<void> => {
    const me = await resolveRequestUser(req);
    const id = requireParamId(req, res);
    if (id === null) return;
    const [hook] = await db.select().from(erpWebhooksTable).where(eq(erpWebhooksTable.id, id)).limit(1);
    if (!assertSameTenant(res, hook, me.tenantId, "ERP Webhook")) return;
    const timestamp = new Date().toISOString();
    const payload = { event: "webhook.ping", tenantId: me.tenantId, timestamp, data: { webhookId: hook.id } };
    const sig = signWebhookPayload("ping-test", JSON.stringify(payload), timestamp);
    res.json({ success: true, sampleSignatureHeader: `sha256=${sig}`, payload });
  },
);

router.delete(
  "/erp/webhooks/:id",
  requireModule("erp"),
  requireRole(["admin", "accountant"]),
  async (req: Request, res: Response): Promise<void> => {
    const me = await resolveRequestUser(req);
    const id = requireParamId(req, res);
    if (id === null) return;
    const [hook] = await db.select().from(erpWebhooksTable).where(eq(erpWebhooksTable.id, id)).limit(1);
    if (!assertSameTenant(res, hook, me.tenantId, "ERP Webhook")) return;
    await deleteReturning(db, erpWebhooksTable, and(eq(erpWebhooksTable.id, id), eq(erpWebhooksTable.tenantId, me.tenantId)));
    res.sendStatus(204);
  },
);

// ─────────────────────────────────────────────────────────────────────────────
// Scoped Tenant ERP API Keys CRUD
// ─────────────────────────────────────────────────────────────────────────────
router.get(
  "/erp/api-keys",
  requireModule("erp"),
  requireRole(["admin", "accountant"]),
  async (req: Request, res: Response): Promise<void> => {
    const me = await resolveRequestUser(req);
    const rows = await db
      .select()
      .from(tenantApiKeysTable)
      .where(eq(tenantApiKeysTable.tenantId, me.tenantId))
      .orderBy(desc(tenantApiKeysTable.id));
    res.json(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        keyPrefix: r.keyPrefix,
        scopes: r.scopes,
        isActive: r.isActive,
        lastUsedAt: r.lastUsedAt,
        expiresAt: r.expiresAt,
        createdAt: r.createdAt,
      })),
    );
  },
);

router.post(
  "/erp/api-keys",
  requireModule("erp"),
  requireRole(["admin", "accountant"]),
  async (req: Request, res: Response): Promise<void> => {
    const me = await resolveRequestUser(req);
    const b = req.body || {};
    if (!b.name) {
      res.status(400).json({ error: "API Key name is required" });
      return;
    }
    const rawKey = `tk360_${me.tenantId}_${crypto.randomBytes(20).toString("hex")}`;
    const keyPrefix = rawKey.slice(0, 14) + "...";
    const keyHash = hashApiKey(rawKey);
    const scopes = Array.isArray(b.scopes) && b.scopes.length > 0 ? b.scopes.map(String) : ["erp:read", "erp:ack"];
    const expiresAt = b.expiresInDays ? new Date(Date.now() + Number(b.expiresInDays) * 86400000) : null;

    const [created] = await insertReturning(db, tenantApiKeysTable, {
      tenantId: me.tenantId,
      name: String(b.name).trim(),
      keyPrefix,
      keyHash,
      scopes,
      isActive: true,
      expiresAt,
      createdById: me.id,
    });

    res.status(201).json({
      id: created!.id,
      name: created!.name,
      keyPrefix: created!.keyPrefix,
      scopes: created!.scopes,
      apiKey: rawKey,
      expiresAt: created!.expiresAt,
      createdAt: created!.createdAt,
    });
  },
);

router.delete(
  "/erp/api-keys/:id",
  requireModule("erp"),
  requireRole(["admin", "accountant"]),
  async (req: Request, res: Response): Promise<void> => {
    const me = await resolveRequestUser(req);
    const id = requireParamId(req, res);
    if (id === null) return;
    const [existing] = await db.select().from(tenantApiKeysTable).where(eq(tenantApiKeysTable.id, id)).limit(1);
    if (!assertSameTenant(res, existing, me.tenantId, "ERP API Key")) return;
    await deleteReturning(db, tenantApiKeysTable, and(eq(tenantApiKeysTable.id, id), eq(tenantApiKeysTable.tenantId, me.tenantId)));
    res.sendStatus(204);
  },
);

export default router;
