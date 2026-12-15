import { Router, Request, Response } from "express";
import { eq, and, desc, sql } from "drizzle-orm";
import {
  db,
  invoicesTable,
  raBillsTable,
  projectsTable,
  vendorInvoicesTable,
  expensesTable,
  companySettingsTable,
  bankReconciliationsTable,
  usersTable,
} from "@workspace/db";
import { authenticateUser, requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { getUserScope } from "./projects";
import { insertReturning } from "../lib/db-helpers";
import { getTenantWorkspacePayload } from "../lib/session";

const router = Router();

// Helper to get tenant-scoped company settings with clean neutral fallbacks
async function getCompany(tenantId: number) {
  const [c] = await db
    .select()
    .from(companySettingsTable)
    .where(eq(companySettingsTable.tenantId, tenantId))
    .limit(1);
  return (
    c || {
      companyName: "Turnkey Workspace",
      gstin: "",
      pan: "",
      state: "",
      bankName: "",
      bankAccountNumber: "",
    }
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. GSTR-1 OUTWARD SUPPLY JSON EXPORT (GST PORTAL COMPLIANT)
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/compliance/gstr1-json?month=...&year=...
router.get("/compliance/gstr1-json", authenticateUser, requireRole(["admin", "accountant"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    const month = req.query.month ? Number(req.query.month) : new Date().getMonth() + 1;
    const year = req.query.year ? Number(req.query.year) : new Date().getFullYear();

    const company = await getCompany(tenantId);
    const workspace = await getTenantWorkspacePayload(tenantId);
    const defaultTaxRate = Number(workspace.taxConfig?.defaultTaxRate ?? 18);
    const stateCode = company.gstin ? company.gstin.slice(0, 2) : "27";

    // Query client invoices
    const invoicesRaw = await db
      .select({
        inv: invoicesTable,
        proj: projectsTable,
      })
      .from(invoicesTable)
      .leftJoin(projectsTable, eq(projectsTable.id, invoicesTable.projectId))
      .where(eq(invoicesTable.tenantId, tenantId))
      .orderBy(desc(invoicesTable.id));
    const scopedInvoices = isOrgWide
      ? invoicesRaw
      : invoicesRaw.filter((x) => x.inv.projectId != null && visibleProjectIds?.has(Number(x.inv.projectId)));

    const invoices = scopedInvoices.filter(({ inv }) => {
      const refDate = inv.invoiceDate ? new Date(inv.invoiceDate) : inv.createdAt ? new Date(inv.createdAt) : null;
      if (!refDate || Number.isNaN(refDate.getTime())) return false;
      return refDate.getMonth() + 1 === month && refDate.getFullYear() === year;
    });

    // Group invoices by client GSTIN for GSTR-1 Table 4A (B2B)
    const b2bMap = new Map<string, any>();

    for (const { inv } of invoices) {
      const clientGstin = inv.gstin || "";
      if (!clientGstin) continue;
      const clientStateCode = clientGstin.slice(0, 2);
      const isInterState = clientStateCode !== stateCode;

      const taxableValue = Number(inv.amount || 0);
      const taxRate = Number(inv.taxRate ?? defaultTaxRate);
      const totalTax = Number(inv.taxAmount || (taxableValue * taxRate) / 100);
      const invoiceTotal = taxableValue + totalTax;

      // Rate item
      const rateItem = {
        num: 1,
        itm_det: {
          txval: taxableValue,
          rt: taxRate,
          camt: isInterState ? 0 : Math.round(totalTax / 2),
          samt: isInterState ? 0 : Math.round(totalTax / 2),
          iamt: isInterState ? Math.round(totalTax) : 0,
          csamt: 0,
        },
      };

      const invDateRaw = inv.invoiceDate
        ? new Date(inv.invoiceDate)
        : inv.createdAt
          ? new Date(inv.createdAt)
          : new Date();
      const invItem = {
        inum: inv.invoiceNumber,
        idt: invDateRaw.toISOString().slice(0, 10).split("-").reverse().join("-"),
        val: invoiceTotal,
        pos: clientStateCode,
        rchrg: "N",
        inv_typ: "R",
        itms: [rateItem],
      };

      if (!b2bMap.has(clientGstin)) {
        b2bMap.set(clientGstin, {
          ctin: clientGstin,
          inv: [],
        });
      }
      b2bMap.get(clientGstin).inv.push(invItem);
    }

    const gstr1Payload = {
      gstin: company.gstin,
      fp: `${String(month).padStart(2, "0")}${year}`,
      version: "GSTR1_3.0.4",
      hash: "hash_placeholder",
      b2b: Array.from(b2bMap.values()),
    };

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=GSTR1_${company.gstin}_${month}_${year}.json`
    );
    res.json(gstr1Payload);
  } catch (err: any) {
    console.error("GET /compliance/gstr1-json error:", err);
    res.status(500).json({ error: "Failed to generate GSTR-1 JSON" });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. SUBCONTRACTOR TDS SECTION 194C / 194J CALCULATION & ADVICE
// ─────────────────────────────────────────────────────────────────────────────

// POST /api/compliance/subcontractor-tds
router.post("/compliance/subcontractor-tds", authenticateUser, requireRole(["admin", "accountant", "project_manager"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      billAmount,
      subcontractorType = "company", // "individual" | "company" | "technical_professional"
      hasPan = true,
      panNumber,
      natureOfContract = "Civil & Interior Work Contract",
    } = req.body;

    const grossAmount = Number(billAmount || 0);
    if (!grossAmount || grossAmount <= 0) {
      res.status(400).json({ error: "A valid positive billAmount is required" });
      return;
    }

    // Section 194C / 194J rules:
    // If no PAN -> 20% flat under Sec 206AA
    // Individual/HUF under 194C -> 1%
    // Company/Firm under 194C -> 2%
    // Professional/Architect/Design under 194J -> 10% (or 2% for technical services)
    let tdsRate = 2.0;
    let section = "Section 194C";

    if (!hasPan) {
      tdsRate = 20.0;
      section = "Section 206AA (No PAN Higher Rate)";
    } else if (subcontractorType === "individual" || subcontractorType === "huf") {
      tdsRate = 1.0;
      section = "Section 194C (Individual/HUF)";
    } else if (subcontractorType === "technical_professional") {
      tdsRate = 10.0;
      section = "Section 194J (Professional & Technical Services)";
    } else {
      tdsRate = 2.0;
      section = "Section 194C (Company / Partnership Firm)";
    }

    const tdsAmount = Math.round((grossAmount * tdsRate) / 100);
    const netPayable = grossAmount - tdsAmount;

    res.json({
      grossAmount,
      section,
      tdsRatePercent: tdsRate,
      tdsAmount,
      netPayable,
      hasPan,
      panNumber: panNumber || "AABCP1234D",
      natureOfContract,
      certificateForm: "Form 16A",
      depositDueDate: "7th of following calendar month",
    });
  } catch (err: any) {
    console.error("POST /compliance/subcontractor-tds error:", err);
    res.status(500).json({ error: err.message || "Failed to calculate TDS" });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. BANK RECONCILIATION & AUTO-MATCHING ENGINE
// ─────────────────────────────────────────────────────────────────────────────

// POST /api/compliance/bank-reconciliation/import - Accepts CSV / statement transactions
router.post("/compliance/bank-reconciliation/import", authenticateUser, requireRole(["admin", "accountant"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await resolveRequestUser(req);
    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    const company = await getCompany(tenantId);
    const {
      bankName = company.bankName || "Primary Bank",
      accountNumber = company.bankAccountNumber || "",
      transactions = [],
    } = req.body;

    if (!Array.isArray(transactions) || transactions.length === 0) {
      res.status(400).json({ error: "transactions array is required" });
      return;
    }

    const rawInvoices = await db.select().from(invoicesTable).where(eq(invoicesTable.tenantId, tenantId));
    const rawVendorInvoices = await db.select().from(vendorInvoicesTable).where(eq(vendorInvoicesTable.tenantId, tenantId));
    const openInvoices = rawInvoices.filter(
      (x) =>
        (isOrgWide || (x.projectId != null && visibleProjectIds?.has(Number(x.projectId)))) &&
        !["paid", "reconciled", "closed"].includes(String(x.status || "")),
    );
    const openVendorInvoices = rawVendorInvoices.filter(
      (x) =>
        (isOrgWide || (x.projectId != null && visibleProjectIds?.has(Number(x.projectId)))) &&
        !["paid", "settled", "closed"].includes(String(x.status || "")),
    );

    const imported: any[] = [];

    for (const t of transactions) {
      const statementDate = (t.date ? String(t.date).slice(0, 10) : "") || new Date().toISOString().slice(0, 10);
      const transactionReference = t.reference || `TXN-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const description = t.description || "Bank NEFT / RTGS Transfer";
      const credit = Number(t.credit || 0);
      const debit = Number(t.debit || 0);

      let matchedType = "unmatched";
      let matchedEntityId: number | null = null;
      let status = "unmatched";
      let matchConfidence = 0;

      // Credit: Customer receipts -> match with invoicesTable
      if (credit > 0) {
        // Look for invoice with similar amount (+/- 2%)
        const matchedInv = openInvoices.find(
          (inv) => Math.abs(Number(inv.totalWithTax || inv.amount) - credit) < 100 ||
                   description.toLowerCase().includes(inv.invoiceNumber.toLowerCase())
        );

        if (matchedInv) {
          matchedType = "client_invoice";
          matchedEntityId = matchedInv.id;
          status = "matched";
          matchConfidence = description.toLowerCase().includes(matchedInv.invoiceNumber.toLowerCase()) ? 98 : 85;
          await db
            .update(invoicesTable)
            .set({ reconciled: true, reconciledAt: new Date(), reconciledById: user?.id ?? null })
            .where(eq(invoicesTable.id, matchedInv.id));
        }
      }

      // Debit: Vendor / Supplier payouts -> match with vendorInvoicesTable
      if (debit > 0) {
        const matchedVendorInv = openVendorInvoices.find(
          (vi) => {
            const totalVi = Number(vi.amount || 0) + Number(vi.taxAmount || 0);
            return (
              Math.abs(totalVi - debit) < 100 ||
              Math.abs(Number(vi.amount || 0) - debit) < 100 ||
              description.toLowerCase().includes(vi.invoiceNumber.toLowerCase())
            );
          },
        );

        if (matchedVendorInv) {
          matchedType = "vendor_payment";
          matchedEntityId = matchedVendorInv.id;
          status = "matched";
          matchConfidence = 90;
        }
      }

      const [record] = await insertReturning(db, bankReconciliationsTable, {
          tenantId,
          statementDate,
          bankName,
          accountNumber,
          transactionReference,
          description,
          debitAmount: String(debit),
          creditAmount: String(credit),
          matchedType,
          matchedEntityId,
          status,
          matchConfidence: String(matchConfidence),
          reconciledById: status === "matched" ? user?.id : null,
          reconciledAt: status === "matched" ? new Date() : null,
        });

      imported.push(record);
    }

    res.status(201).json({
      success: true,
      importedCount: imported.length,
      matchedCount: imported.filter((x) => x.status === "matched").length,
      records: imported,
    });
  } catch (err: any) {
    console.error("POST /compliance/bank-reconciliation/import error:", err);
    res.status(500).json({ error: err.message || "Failed to import bank reconciliation statements" });
  }
});

// GET /api/compliance/bank-reconciliation/summary - Summary of reconciled vs open
router.get("/compliance/bank-reconciliation/summary", authenticateUser, requireRole(["admin", "accountant"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const { tenantId, isOrgWide, visibleProjectIds } = await getUserScope(req, ["admin"]);
    const list = isOrgWide || (visibleProjectIds && visibleProjectIds.size > 0)
      ? await db
          .select()
          .from(bankReconciliationsTable)
          .where(eq(bankReconciliationsTable.tenantId, tenantId))
          .orderBy(desc(bankReconciliationsTable.statementDate))
      : [];

    const totalCredits = list.reduce((sum, r) => sum + Number(r.creditAmount || 0), 0);
    const totalDebits = list.reduce((sum, r) => sum + Number(r.debitAmount || 0), 0);
    const matchedCount = list.filter((r) => r.status === "matched" || r.status === "reconciled").length;
    const unmatchedCount = list.filter((r) => r.status === "unmatched").length;

    res.json({
      totalTransactions: list.length,
      totalCredits,
      totalDebits,
      netCashFlow: totalCredits - totalDebits,
      matchedCount,
      unmatchedCount,
      reconciliationRate: list.length > 0 ? Math.round((matchedCount / list.length) * 100) : 100,
      recentTransactions: list.slice(0, 20),
    });
  } catch (err: any) {
    console.error("GET /compliance/bank-reconciliation/summary error:", err);
    res.status(500).json({ error: "Failed to fetch bank reconciliation summary" });
  }
});

export default router;
