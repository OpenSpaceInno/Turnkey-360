import { Router, type Request, type Response } from "express";
import { db } from "@workspace/db";
import {
  projectsTable,
  raBillsTable,
  invoicesTable,
  communicationsTable,
  companySettingsTable,
  usersTable,
  measurementBooksTable,
  measurementBookItemsTable,
} from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { authenticateUser, requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { ensureProjectAccess } from "./projects";
import { getTenantWorkspacePayload } from "../lib/session";

function escHtml(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const router = Router();

function formatMoneyPdf(val: number | string | null | undefined, locale = "en-IN", currency = "INR"): string {
  const num = Number(val || 0);
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}

function numberToWordsMoney(amount: number, currency = "INR"): string {
  const a = [
    "", "One ", "Two ", "Three ", "Four ", "Five ", "Six ", "Seven ", "Eight ", "Nine ", "Ten ",
    "Eleven ", "Twelve ", "Thirteen ", "Fourteen ", "Fifteen ", "Sixteen ", "Seventeen ", "Eighteen ", "Nineteen ",
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const isInr = currency.toUpperCase() === "INR";

  function inWords(num: number): string {
    if (num === 0) return "";
    let str = "";
    if (isInr) {
      if (num >= 10000000) { str += inWords(Math.floor(num / 10000000)) + "Crore "; num %= 10000000; }
      if (num >= 100000) { str += inWords(Math.floor(num / 100000)) + "Lakh "; num %= 100000; }
    } else {
      if (num >= 1000000) { str += inWords(Math.floor(num / 1000000)) + "Million "; num %= 1000000; }
    }
    if (num >= 1000) { str += inWords(Math.floor(num / 1000)) + "Thousand "; num %= 1000; }
    if (num >= 100) { str += inWords(Math.floor(num / 100)) + "Hundred "; num %= 100; }
    if (num > 0) {
      if (num < 20) str += a[num];
      else str += b[Math.floor(num / 10)] + " " + a[num % 10];
    }
    return str;
  }

  const intPart = Math.floor(amount);
  const words = (intPart === 0 ? "Zero" : inWords(intPart)).trim();
  const unitName = isInr ? "Rupees" : currency.toUpperCase();
  return `${unitName} ${words} Only`;
}

async function getCompanyAndWorkspace(tenantId: number) {
  const [workspace, [c]] = await Promise.all([
    getTenantWorkspacePayload(tenantId),
    db.select().from(companySettingsTable).where(eq(companySettingsTable.tenantId, tenantId)).limit(1),
  ]);
  return {
    workspace,
    company: c || {
      companyName: workspace.tenantName || "Turnkey Workspace",
      gstin: "",
      pan: "",
      cin: "",
      email: "",
      phone: "",
      address: "",
      state: "",
      country: workspace.taxConfig?.countryCode || "",
      bankName: "",
      bankAccountName: workspace.tenantName || "",
      bankAccountNumber: "",
      bankIfsc: "",
      bankBranch: "",
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. DAILY PROGRESS REPORT (DPR) PDF
// ─────────────────────────────────────────────────────────────────────────────
router.get("/reports/dpr/:id/pdf", authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).send("Invalid DPR id");
      return;
    }
    const [dprRecord] = await db
      .select({
        c: communicationsTable,
        p: projectsTable,
        u: usersTable.name,
      })
      .from(communicationsTable)
      .leftJoin(projectsTable, eq(projectsTable.id, communicationsTable.projectId))
      .leftJoin(usersTable, eq(usersTable.id, communicationsTable.createdById))
      .where(eq(communicationsTable.id, id))
      .limit(1);

    if (!dprRecord) {
      res.status(404).send("DPR Record not found");
      return;
    }
    if (dprRecord.c.projectId && !(await ensureProjectAccess(req, res, dprRecord.c.projectId))) return;
    const me = await resolveRequestUser(req);
    const { company, workspace } = await getCompanyAndWorkspace(Number(dprRecord.c.tenantId || me.tenantId) || 1);
    const taxCfg = workspace.taxConfig;
    const contentText = dprRecord.c.content || "";
    const metaRaw = contentText.match(/\[DPR_META\]([\s\S]*?)\[\/DPR_META\]/);
    let meta: any = {};
    if (metaRaw && metaRaw[1]) {
      try {
        meta = JSON.parse(metaRaw[1].trim());
      } catch {
        // ignore
      }
    }

    const reportDate = new Date(dprRecord.c.communicationDate).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    const isPrint = req.query.print === "true";

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>DPR_${escHtml(dprRecord.p?.name || "Project")}_${escHtml(reportDate.replace(/\s+/g, "_"))}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm 15mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1e293b; margin: 0; padding: 20px; font-size: 12px; line-height: 1.4; background: #fff; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-start; }
    .company-title { font-size: 18px; font-weight: 800; color: #0f172a; text-transform: uppercase; letter-spacing: -0.5px; }
    .company-sub { font-size: 10px; color: #64748b; margin-top: 2px; }
    .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; }
    .badge-approved { background: #dcfce7; color: #15803d; border: 1px solid #bbf7d0; }
    .badge-submitted { background: #fef9c3; color: #a16207; border: 1px solid #fef08a; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
    .card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 12px; }
    .card-label { font-size: 9px; font-weight: 700; color: #64748b; text-transform: uppercase; margin-bottom: 2px; }
    .card-value { font-size: 13px; font-weight: 700; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 11px; }
    th { background: #f1f5f9; text-align: left; padding: 6px 10px; font-weight: 700; color: #334155; border: 1px solid #cbd5e1; text-transform: uppercase; font-size: 9px; }
    td { padding: 6px 10px; border: 1px solid #e2e8f0; vertical-align: top; }
    .section-title { font-size: 12px; font-weight: 800; color: #0f172a; text-transform: uppercase; letter-spacing: 0.5px; margin: 14px 0 6px 0; border-left: 3px solid #2563eb; padding-left: 6px; }
    .sign-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin-top: 36px; padding-top: 12px; }
    .sign-box { border-top: 1px solid #94a3b8; text-align: center; padding-top: 6px; font-size: 10px; color: #475569; }
    .no-print { margin-bottom: 15px; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print" style="text-align: right;">
    <button onclick="window.print()" style="background: #2563eb; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 700; cursor: pointer;">
      🖨️ Print / Save as PDF
    </button>
  </div>

  <div class="header">
    <div>
      <div class="company-title">${escHtml(company.companyName)}</div>
      <div class="company-sub">${[company.cin ? `Reg: ${company.cin}` : "", company.gstin ? `${taxCfg.taxIdLabel || "Tax ID"}: ${company.gstin}` : "", company.pan ? `PAN: ${company.pan}` : ""].filter(Boolean).map(escHtml).join(" • ")}</div>
      <div class="company-sub">${escHtml(company.address)}</div>
    </div>
    <div style="text-align: right;">
      <div style="font-size: 14px; font-weight: 800; color: #2563eb;">DAILY PROGRESS REPORT</div>
      <div style="font-size: 11px; font-weight: 700; color: #0f172a; margin-top: 2px;">Date: ${escHtml(reportDate)}</div>
      <div style="margin-top: 4px;">
        <span class="badge ${meta.status === "approved" ? "badge-approved" : "badge-submitted"}">
          ${escHtml((meta.status || "submitted").toUpperCase())}
        </span>
      </div>
    </div>
  </div>

  <div class="grid">
    <div class="card">
      <div class="card-label">Project</div>
      <div class="card-value" style="font-size: 11px;">${escHtml(dprRecord.p?.name || "Turnkey Site")}</div>
    </div>
    <div class="card">
      <div class="card-label">Weather Condition</div>
      <div class="card-value">${escHtml(meta.weather || "Clear / Sunny")}</div>
    </div>
    <div class="card">
      <div class="card-label">Total Site Manpower</div>
      <div class="card-value">${meta.totalLabour || Number(meta.skilledLabour || 0) + Number(meta.unSkilledLabour || 0)} Workers</div>
      <div style="font-size: 9px; color: #64748b;">${meta.skilledLabour || 0} Skilled • ${meta.unSkilledLabour || 0} Unskilled</div>
    </div>
    <div class="card">
      <div class="card-label">Site Supervisor</div>
      <div class="card-value">${escHtml(meta.supervisor || dprRecord.u || "Field Engineer")}</div>
    </div>
  </div>

  <div class="section-title">1. Site Activities & Work Executed</div>
  <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; margin-bottom: 14px; font-size: 11px; white-space: pre-wrap;">
${escHtml(meta.workExecuted || contentText.replace(/\[DPR_META\][\s\S]*?\[\/DPR_META\]/, "").trim() || "No activity notes logged.")}
  </div>

  ${Array.isArray(meta.quantities) && meta.quantities.length > 0
        ? `
  <div class="section-title">2. Physical Measured Progress</div>
  <table>
    <thead>
      <tr>
        <th style="width: 45%;">Work Description</th>
        <th style="width: 20%;">Location / Grid</th>
        <th style="width: 15%; text-align: right;">Executed Qty</th>
        <th style="width: 20%; text-align: center;">Unit</th>
      </tr>
    </thead>
    <tbody>
      ${meta.quantities
          .map(
            (q: any) => `
      <tr>
        <td>${escHtml(q.title || q.name || q.description || "Site Activity")}</td>
        <td>${escHtml(q.location || "Project Area")}</td>
        <td style="text-align: right; font-weight: 700;">${escHtml(q.quantity || q.measuredQty || "-")}</td>
        <td style="text-align: center;">${escHtml(q.unit || "Nos")}</td>
      </tr>`
          )
          .join("")}
    </tbody>
  </table>`
        : ""
      }

  <div class="section-title">3. Equipment, Tools &amp; Resources Deployed</div>
  <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 12px; margin-bottom: 14px; font-size: 11px;">
    ${escHtml(meta.machinery || "Standard operational tooling deployed.")}
  </div>

  <div class="section-title">4. Hindrances, Safety &amp; Delay Notes</div>
  <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 12px; margin-bottom: 14px; font-size: 11px;">
    ${escHtml(meta.hindrances || "No critical safety violations or hindrances reported.")}
  </div>

  <div class="sign-row">
    <div class="sign-box">
      <strong>Prepared By</strong><br>
      ${escHtml(meta.supervisor || dprRecord.u || "Field Lead")}<br>
      <span style="font-size: 8px; color: #94a3b8;">Project In-Charge</span>
    </div>
    <div class="sign-box">
      <strong>Verified By</strong><br>
      ${escHtml(meta.approvedBy || "Project Manager")}<br>
      <span style="font-size: 8px; color: #94a3b8;">${escHtml(meta.approvedAt ? new Date(meta.approvedAt).toLocaleDateString(workspace.locale || "en-US") : "Pending Review")}</span>
    </div>
    <div class="sign-box">
      <strong>Client Representative</strong><br>
      PMC / Consultant<br>
      <span style="font-size: 8px; color: #94a3b8;">Inspection Endorsement</span>
    </div>
  </div>

  ${isPrint ? "<script>window.onload = function() { window.print(); }</script>" : ""}
</body>
</html>`;

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  } catch (err: any) {
    console.error("GET /reports/dpr/:id/pdf error:", err);
    res.status(500).send("Failed to generate DPR PDF");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. RUNNING ACCOUNT (RA) BILL ABSTRACT SHEET PDF
// ─────────────────────────────────────────────────────────────────────────────
router.get("/reports/ra-bills/:id/pdf", authenticateUser, requireRole(["admin", "project_manager", "accountant", "viewer"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).send("Invalid RA Bill id");
      return;
    }
    const [bill] = await db
      .select({
        b: raBillsTable,
        p: projectsTable,
        verifier: usersTable.name,
      })
      .from(raBillsTable)
      .leftJoin(projectsTable, eq(projectsTable.id, raBillsTable.projectId))
      .leftJoin(usersTable, eq(usersTable.id, raBillsTable.verifiedById))
      .where(eq(raBillsTable.id, id))
      .limit(1);

    if (!bill) {
      res.status(404).send("RA Bill not found");
      return;
    }
    if (!(await ensureProjectAccess(req, res, bill.b.projectId))) return;

    const me = await resolveRequestUser(req);
    const { company, workspace } = await getCompanyAndWorkspace(Number(bill.b.tenantId || me.tenantId) || 1);
    const fmt = (v: unknown) => formatMoneyPdf(v as any, workspace.locale, workspace.currency);
    const taxCfg = workspace.taxConfig;

    // Fetch linked measurement books if any
    const mbs = await db
      .select()
      .from(measurementBooksTable)
      .where(eq(measurementBooksTable.raBillId, id));

    const billDate = bill.b.createdAt
      ? new Date(bill.b.createdAt).toLocaleDateString(workspace.locale || "en-IN", { day: "2-digit", month: "short", year: "numeric" })
      : new Date().toLocaleDateString(workspace.locale || "en-IN");

    const gross = Number(bill.b.grossAmount || bill.b.amount || 0);
    const retPercent = Number(bill.b.retentionPercent ?? taxCfg?.retentionRate ?? 5);
    const retAmount = Number(bill.b.retentionAmount || (gross * retPercent) / 100);
    const advanceDeduction = Number(bill.b.advanceDeduction || 0);
    const netBillable = Number(bill.b.netBillableAmount || gross - retAmount - advanceDeduction);

    const isPrint = req.query.print === "true";

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>RA_Bill_${escHtml(bill.b.billNumber)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm 15mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px; font-size: 11px; line-height: 1.4; background: #fff; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-start; }
    .company-title { font-size: 18px; font-weight: 800; color: #0f172a; text-transform: uppercase; }
    .company-sub { font-size: 10px; color: #64748b; margin-top: 2px; }
    .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 10px; font-weight: 700; text-transform: uppercase; }
    .badge-approved { background: #dcfce7; color: #15803d; border: 1px solid #bbf7d0; }
    .badge-submitted { background: #fef9c3; color: #a16207; border: 1px solid #fef08a; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 16px; }
    .card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; }
    .card-label { font-size: 9px; font-weight: 700; color: #64748b; text-transform: uppercase; margin-bottom: 2px; }
    .card-value { font-size: 12px; font-weight: 700; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 11px; }
    th { background: #f1f5f9; text-align: left; padding: 7px 10px; font-weight: 700; color: #334155; border: 1px solid #cbd5e1; text-transform: uppercase; font-size: 9px; }
    td { padding: 7px 10px; border: 1px solid #e2e8f0; }
    .text-right { text-align: right; }
    .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .total-row { background: #f8fafc; font-weight: 800; font-size: 12px; border-top: 2px solid #0f172a; }
    .sign-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin-top: 40px; padding-top: 12px; }
    .sign-box { border-top: 1px solid #94a3b8; text-align: center; padding-top: 6px; font-size: 10px; color: #475569; }
    .no-print { margin-bottom: 15px; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print" style="text-align: right;">
    <button onclick="window.print()" style="background: #2563eb; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 700; cursor: pointer;">
      🖨️ Print / Save as PDF
    </button>
  </div>

  <div class="header">
    <div>
      <div class="company-title">${escHtml(company.companyName)}</div>
      <div class="company-sub">${[company.cin ? `Reg: ${company.cin}` : "", company.gstin ? `${taxCfg.taxIdLabel || "Tax ID"}: ${company.gstin}` : "", company.pan ? `PAN: ${company.pan}` : ""].filter(Boolean).map(escHtml).join(" • ")}</div>
      <div class="company-sub">${escHtml(company.address)}</div>
    </div>
    <div style="text-align: right;">
      <div style="font-size: 14px; font-weight: 800; color: #2563eb;">${escHtml(taxCfg.retentionFormLabel || "RUNNING ACCOUNT BILL")} — PROGRESS ABSTRACT</div>
      <div style="font-size: 12px; font-weight: 700; color: #0f172a; margin-top: 2px;">Bill No: ${escHtml(bill.b.billNumber)}</div>
      <div style="font-size: 10px; color: #64748b;">Date: ${escHtml(billDate)}</div>
      <div style="margin-top: 4px;">
        <span class="badge ${bill.b.status === "approved" ? "badge-approved" : "badge-submitted"}">
          ${escHtml((bill.b.status || "submitted").toUpperCase())}
        </span>
      </div>
    </div>
  </div>

  <div class="grid">
    <div class="card">
      <div class="card-label">Client / Employer</div>
      <div class="card-value">${escHtml(bill.p?.clientName || "Client Representative")}</div>
      <div style="font-size: 10px; color: #64748b;">Site: ${escHtml(bill.p?.location || "Project Site")}</div>
    </div>
    <div class="card">
      <div class="card-label">Project Name</div>
      <div class="card-value">${escHtml(bill.p?.name || "Turnkey Project")}</div>
      <div style="font-size: 10px; color: #64748b;">Stage: ${escHtml(bill.p?.status || "Execution")}</div>
    </div>
    <div class="card">
      <div class="card-label">Certified Completion</div>
      <div class="card-value">${escHtml(bill.b.workCompletionPercent || 100)}% Milestone</div>
      <div style="font-size: 10px; color: #64748b;">Milestone: ${escHtml(bill.b.milestone || "Scope Execution")}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width: 8%;">Item #</th>
        <th style="width: 52%;">Billing Milestone / Scope Description</th>
        <th style="width: 15%; text-align: center;">Verified Qty</th>
        <th style="width: 25%; text-align: right;">Gross Amount (${escHtml(workspace.currency || "INR")})</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="text-align: center; font-weight: 700;">01</td>
        <td>
          <strong>${escHtml(bill.b.description || bill.b.milestone || "Execution Work Package Certification")}</strong>
          ${mbs.length > 0 ? `<div style="font-size: 9px; color: #64748b; margin-top: 2px;">Linked Measurement Books: ${mbs.map((m) => escHtml(m.mbNumber)).join(", ")}</div>` : ""}
        </td>
        <td style="text-align: center; font-weight: 700;">${escHtml(bill.b.workCompletionPercent || 100)}%</td>
        <td class="text-right font-mono" style="font-weight: 700;">${fmt(gross)}</td>
      </tr>
      <tr>
        <td colspan="3" style="text-align: right; font-weight: 700;">Gross Billable Value (A)</td>
        <td class="text-right font-mono" style="font-weight: 700;">${fmt(gross)}</td>
      </tr>
      <tr style="color: #b91c1c;">
        <td colspan="3" style="text-align: right;">Less: Security Deposit / Retention Deductions (${retPercent}%) (B)</td>
        <td class="text-right font-mono">- ${fmt(retAmount)}</td>
      </tr>
      ${advanceDeduction > 0
        ? `
      <tr style="color: #b91c1c;">
        <td colspan="3" style="text-align: right;">Less: Mobilization / Material Advance Recovery (C)</td>
        <td class="text-right font-mono">- ${fmt(advanceDeduction)}</td>
      </tr>`
        : ""
      }
      <tr class="total-row">
        <td colspan="3" style="text-align: right; color: #15803d;">NET AMOUNT CERTIFIED FOR PAYMENT (A - B - C)</td>
        <td class="text-right font-mono" style="color: #15803d; font-size: 13px;">${fmt(netBillable)}</td>
      </tr>
    </tbody>
  </table>

  <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; margin-bottom: 20px; font-size: 11px;">
    <strong>Amount in Words:</strong> ${numberToWordsMoney(netBillable, workspace.currency)}<br>
    <strong>Bank Transfer Details:</strong> ${escHtml(company.bankName || "—")} • A/C: ${escHtml(company.bankAccountNumber || "—")} • Routing/IFSC: ${escHtml(company.bankIfsc || "—")}
  </div>

  <div class="sign-row">
    <div class="sign-box">
      <strong>Prepared by Billing Engineer</strong><br>
      ${escHtml(workspace.productTitle || company.companyName)}<br>
      <span style="font-size: 8px; color: #94a3b8;">Checked against Measurement Book</span>
    </div>
    <div class="sign-box">
      <strong>Certified by Project Manager</strong><br>
      ${escHtml(bill.verifier || "Project Manager")}<br>
      <span style="font-size: 8px; color: #94a3b8;">Endorsed for Client Submission</span>
    </div>
    <div class="sign-box">
      <strong>Accepted by Client / PMC</strong><br>
      ${escHtml(bill.p?.clientName || "Client / PMC")}<br>
      <span style="font-size: 8px; color: #94a3b8;">Sanctioned for Disbursement</span>
    </div>
  </div>

  ${isPrint ? "<script>window.onload = function() { window.print(); }</script>" : ""}
</body>
</html>`;

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  } catch (err: any) {
    console.error("GET /reports/ra-bills/:id/pdf error:", err);
    res.status(500).send("Failed to generate RA Bill PDF");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. GST-COMPLIANT CLIENT TAX INVOICE PDF
// ─────────────────────────────────────────────────────────────────────────────
router.get("/reports/invoices/:id/pdf", authenticateUser, requireRole(["admin", "project_manager", "accountant", "viewer"]), async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).send("Invalid Invoice id");
      return;
    }
    const [inv] = await db
      .select({
        i: invoicesTable,
        p: projectsTable,
      })
      .from(invoicesTable)
      .leftJoin(projectsTable, eq(projectsTable.id, invoicesTable.projectId))
      .where(eq(invoicesTable.id, id))
      .limit(1);

    if (!inv) {
      res.status(404).send("Invoice not found");
      return;
    }
    if (!(await ensureProjectAccess(req, res, inv.i.projectId))) return;

    const me = await resolveRequestUser(req);
    const { company, workspace } = await getCompanyAndWorkspace(Number(inv.i.tenantId || me.tenantId) || 1);
    const fmt = (v: unknown) => formatMoneyPdf(v as any, workspace.locale, workspace.currency);
    const taxCfg = workspace.taxConfig;
    const invDateSource = inv.i.invoiceDate || inv.i.createdAt;
    const invDate = invDateSource
      ? new Date(invDateSource).toLocaleDateString(workspace.locale || "en-IN", { day: "2-digit", month: "short", year: "numeric" })
      : new Date().toLocaleDateString(workspace.locale || "en-IN");

    const taxable = Number(inv.i.amount || 0);
    const taxRate = Number(inv.i.taxRate ?? taxCfg?.defaultTaxRate ?? 18);
    const taxAmount = Number(inv.i.taxAmount || (taxable * taxRate) / 100);
    const totalWithTax = Number(inv.i.totalWithTax || taxable + taxAmount);
    const cgst = taxAmount / 2;
    const sgst = taxAmount / 2;

    const isPrint = req.query.print === "true";

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>TAX_INVOICE_${escHtml(inv.i.invoiceNumber)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm 15mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px; font-size: 11px; line-height: 1.4; background: #fff; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-start; }
    .company-title { font-size: 18px; font-weight: 800; color: #0f172a; text-transform: uppercase; }
    .company-sub { font-size: 10px; color: #64748b; margin-top: 2px; }
    .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 10px; font-weight: 700; text-transform: uppercase; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; margin-bottom: 16px; }
    .card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; }
    .card-label { font-size: 9px; font-weight: 700; color: #64748b; text-transform: uppercase; margin-bottom: 2px; }
    .card-value { font-size: 12px; font-weight: 700; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 11px; }
    th { background: #f1f5f9; text-align: left; padding: 7px 10px; font-weight: 700; color: #334155; border: 1px solid #cbd5e1; text-transform: uppercase; font-size: 9px; }
    td { padding: 7px 10px; border: 1px solid #e2e8f0; }
    .text-right { text-align: right; }
    .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .total-row { background: #f8fafc; font-weight: 800; font-size: 12px; border-top: 2px solid #0f172a; }
    .sign-row { display: grid; grid-template-columns: repeat(2, 1fr); gap: 40px; margin-top: 40px; padding-top: 12px; }
    .sign-box { border-top: 1px solid #94a3b8; text-align: center; padding-top: 6px; font-size: 10px; color: #475569; }
    .no-print { margin-bottom: 15px; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print" style="text-align: right;">
    <button onclick="window.print()" style="background: #2563eb; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 700; cursor: pointer;">
      🖨️ Print / Save as PDF
    </button>
  </div>

  <div class="header">
    <div>
      <div class="company-title">${escHtml(company.companyName)}</div>
      <div class="company-sub">${[company.cin ? `Reg: ${company.cin}` : "", company.gstin ? `${taxCfg.taxIdLabel || "Tax ID"}: ${company.gstin}` : "", company.pan ? `PAN: ${company.pan}` : ""].filter(Boolean).map(escHtml).join(" • ")}</div>
      <div class="company-sub">${escHtml(company.address)}</div>
      <div class="company-sub">Jurisdiction: ${escHtml(company.state || taxCfg.countryCode || "—")}</div>
    </div>
    <div style="text-align: right;">
      <div style="font-size: 16px; font-weight: 800; color: #0f172a;">TAX INVOICE</div>
      <div style="font-size: 12px; font-weight: 700; color: #2563eb; margin-top: 2px;">${escHtml(inv.i.invoiceNumber)}</div>
      <div style="font-size: 10px; color: #64748b;">Date: ${escHtml(invDate)}</div>
      <div style="font-size: 10px; color: #64748b;">Place of Supply: ${escHtml(inv.p?.location || company.state || taxCfg.countryCode || "—")}</div>
    </div>
  </div>

  <div class="grid">
    <div class="card">
      <div class="card-label">Billed To (Client / Debtor)</div>
      <div class="card-value">${escHtml(inv.p?.clientName || inv.i.clientName || "Client")}</div>
      <div style="font-size: 10px; color: #475569; margin-top: 2px;">
        ${escHtml(taxCfg.taxIdLabel || "Tax ID")}: ${escHtml(inv.i.gstin || "Unregistered / N/A")}<br>
        Site Location: ${escHtml(inv.p?.location || "—")}<br>
        Project: ${escHtml(inv.p?.name || `Project #${inv.i.projectId}`)}
      </div>
    </div>
    <div class="card">
      <div class="card-label">Dispatch / Banking Particulars</div>
      <div style="font-size: 10px; color: #475569;">
        <strong>Bank:</strong> ${escHtml(company.bankName || "—")}<br>
        <strong>Account:</strong> ${escHtml(company.bankAccountNumber || "—")}<br>
        <strong>Routing/IFSC:</strong> ${escHtml(company.bankIfsc || "—")}<br>
        <strong>Branch:</strong> ${escHtml(company.bankBranch || "—")}
      </div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width: 8%;">Sr #</th>
        <th style="width: 44%;">Description of Works / Services</th>
        <th style="width: 12%; text-align: center;">Tax Code</th>
        <th style="width: 18%; text-align: right;">Taxable Value</th>
        <th style="width: 18%; text-align: right;">Total Amount</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="text-align: center;">01</td>
        <td>
          <strong>${escHtml(workspace.terminology?.projectLabel || "Execution")} Services</strong><br>
          <span style="font-size: 9px; color: #64748b;">${escHtml(inv.p?.name || `Project #${inv.i.projectId}`)} • Progressive Milestone Invoice</span>
        </td>
        <td style="text-align: center; font-mono">9954</td>
        <td class="text-right font-mono">${fmt(taxable)}</td>
        <td class="text-right font-mono" style="font-weight: 700;">${fmt(taxable)}</td>
      </tr>
      <tr>
        <td colspan="3" style="text-align: right; font-weight: 700;">Total Taxable Amount</td>
        <td colspan="2" class="text-right font-mono" style="font-weight: 700;">${fmt(taxable)}</td>
      </tr>
      ${(taxCfg.taxSystem || "GST") === "GST" ? `
      <tr>
        <td colspan="3" style="text-align: right;">Central GST (CGST @ ${(taxRate / 2).toFixed(2).replace(/\.00$/, "")}%)</td>
        <td colspan="2" class="text-right font-mono">${fmt(cgst)}</td>
      </tr>
      <tr>
        <td colspan="3" style="text-align: right;">State GST (SGST @ ${(taxRate / 2).toFixed(2).replace(/\.00$/, "")}%)</td>
        <td colspan="2" class="text-right font-mono">${fmt(sgst)}</td>
      </tr>` : `
      <tr>
        <td colspan="3" style="text-align: right;">${escHtml(taxCfg.taxLabel || "Tax")} (${taxRate}%)</td>
        <td colspan="2" class="text-right font-mono">${fmt(taxAmount)}</td>
      </tr>`}
      <tr class="total-row">
        <td colspan="3" style="text-align: right; color: #0f172a; font-size: 12px;">TOTAL INVOICE VALUE (INCL. ${escHtml((taxCfg.taxLabel || "TAX").toUpperCase())})</td>
        <td colspan="2" class="text-right font-mono" style="color: #2563eb; font-size: 13px;">${fmt(totalWithTax)}</td>
      </tr>
    </tbody>
  </table>

  <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; margin-bottom: 24px; font-size: 11px;">
    <strong>Invoice Value in Words:</strong> ${numberToWordsMoney(totalWithTax, workspace.currency)}<br>
    <span style="font-size: 10px; color: #64748b;">Reverse charge applicable: <strong>No</strong></span>
  </div>

  <div class="sign-row">
    <div class="sign-box">
      <strong>Customer Acceptance</strong><br>
      Authorised Signatory / Stamp
    </div>
    <div class="sign-box">
      <strong>For ${escHtml(company.companyName)}</strong><br>
      Authorised Signatory
    </div>
  </div>

  ${isPrint ? "<script>window.onload = function() { window.print(); }</script>" : ""}
</body>
</html>`;

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  } catch (err: any) {
    console.error("GET /reports/invoices/:id/pdf error:", err);
    res.status(500).send("Failed to generate Invoice PDF");
  }
});

export default router;

