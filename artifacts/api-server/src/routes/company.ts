import { Router, type IRouter, type Request, type Response } from "express";
import { db, companySettingsTable, auditLogsTable, tenantsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { insertReturning, updateReturning } from "../lib/db-helpers";

const router: IRouter = Router();

router.get("/settings/company", requireRole(["admin", "accountant", "project_manager"]), async (req: Request, res: Response): Promise<void> => {
  const me = await resolveRequestUser(req);
  const tenantId = Number(me.tenantId) || 1;
  const [settings] = await db
    .select()
    .from(companySettingsTable)
    .where(eq(companySettingsTable.tenantId, tenantId))
    .limit(1);

  const [tenant] = await db.select().from(tenantsTable).where(eq(tenantsTable.id, tenantId)).limit(1);
  if (!settings) {
    const [created] = await insertReturning(db, companySettingsTable, [
      {
        tenantId,
        companyName: tenant?.name || "Turnkey Workspace",
        legalEntityType: "Private Limited",
        gstin: "",
        pan: "",
        cin: "",
        email: tenant?.contactEmail || "",
        phone: "",
        website: "",
        address: "",
        city: "",
        state: "",
        pincode: "",
        country: (tenant?.taxConfigJson as any)?.countryCode || "",
        bankName: "",
        bankAccountName: tenant?.name || "",
        bankAccountNumber: "",
        bankIfsc: "",
        bankBranch: "",
        currency: tenant?.currency || "INR",
        currencySymbol: tenant?.currencySymbol || "₹",
      },
    ]);
    res.json({
      ...created,
      locale: tenant?.locale || "en-US",
      timezone: tenant?.timezone || "UTC",
      taxConfig: tenant?.taxConfigJson || null,
    });
    return;
  }

  res.json({
    ...settings,
    locale: tenant?.locale || "en-US",
    timezone: tenant?.timezone || "UTC",
    taxConfig: tenant?.taxConfigJson || null,
  });
});

const updateCompanyHandler = async (req: Request, res: Response): Promise<void> => {
  const me = await resolveRequestUser(req);
  const tenantId = Number(me.tenantId) || 1;
  const [existing] = await db
    .select()
    .from(companySettingsTable)
    .where(eq(companySettingsTable.tenantId, tenantId))
    .limit(1);
  const [existingTenant] = await db
    .select()
    .from(tenantsTable)
    .where(eq(tenantsTable.id, tenantId))
    .limit(1);
  const allowedFields = [
    "companyName", "legalEntityType", "gstin", "pan", "cin", "email", "phone",
    "website", "address", "city", "state", "pincode", "country", "bankName",
    "bankAccountName", "bankAccountNumber", "bankIfsc", "bankBranch",
    "currency", "currencySymbol", "logoUrl", "termsAndConditions",
  ];

  const updates: Record<string, any> = {};
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field];
    }
  }

  const tenantUpdates: Record<string, any> = {};
  if (req.body.currency !== undefined) tenantUpdates.currency = String(req.body.currency).trim().toUpperCase();
  if (req.body.currencySymbol !== undefined) tenantUpdates.currencySymbol = String(req.body.currencySymbol).trim();
  if (req.body.locale !== undefined) tenantUpdates.locale = String(req.body.locale).trim();
  if (req.body.timezone !== undefined) tenantUpdates.timezone = String(req.body.timezone).trim();
  if (req.body.taxConfig && typeof req.body.taxConfig === "object") {
    tenantUpdates.taxConfigJson = {
      ...((existingTenant?.taxConfigJson as Record<string, any>) || {}),
      ...req.body.taxConfig,
    };
  }

  if (Object.keys(updates).length === 0 && Object.keys(tenantUpdates).length === 0) {
    res.json({
      ...(existing || {}),
      locale: existingTenant?.locale || "en-US",
      timezone: existingTenant?.timezone || "UTC",
      taxConfig: existingTenant?.taxConfigJson || null,
    });
    return;
  }

  let updated = existing;
  if (Object.keys(updates).length > 0) {
    if (!existing) {
      [updated] = await insertReturning(db, companySettingsTable, [{ tenantId, ...updates }]);
    } else {
      [updated] = await updateReturning(db, companySettingsTable, eq(companySettingsTable.id, existing.id), updates);
    }
  }

  // Keep tenant currency, symbol, locale, timezone & tax configuration synchronized
  let updatedTenant = existingTenant;
  if (Object.keys(tenantUpdates).length > 0) {
    [updatedTenant] = await updateReturning(db, tenantsTable, eq(tenantsTable.id, tenantId), tenantUpdates);
  }

  await db.insert(auditLogsTable).values([
    {
      tenantId,
      userId: me.id,
      activity: "Updated corporate settings & statutory/currency profile",
      resourceType: "company",
      resourceId: updated?.id || tenantId,
      status: "success",
    },
  ]);

  res.json({
    ...(updated || {}),
    locale: updatedTenant?.locale || "en-US",
    timezone: updatedTenant?.timezone || "UTC",
    taxConfig: updatedTenant?.taxConfigJson || null,
  });
};

router.put("/settings/company", requireRole(["admin"]), updateCompanyHandler);
router.patch("/settings/company", requireRole(["admin"]), updateCompanyHandler);

export default router;
