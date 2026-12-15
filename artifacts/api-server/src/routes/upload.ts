import { Router } from "express";
import fs from "fs";
import path from "path";
import { requireRole, resolveRequestUser } from "../lib/auth-middleware";
import { resolveUploadsDir } from "../lib/uploads-dir";

const router = Router();

const UPLOADS_DIR = resolveUploadsDir();

const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".heic",
  ".heif",
  ".pdf",
  ".csv",
  ".xlsx",
  ".xls",
  ".dwg",
  ".dxf",
  ".txt",
  ".json",
]);

// POST /api/upload
router.post("/upload", requireRole(["admin", "project_manager", "engineer", "qa_engineer", "supervisor", "storekeeper", "accountant", "procurement_officer", "sales_manager", "subcontractor", "viewer"]), async (req, res): Promise<void> => {
  try {
    const me = await resolveRequestUser(req);
    const tenantId = Number(me.tenantId) || 1;
    const rawFilename = req.body.filename || req.body.fileName || "uploaded_file.bin";
    const base64Data = req.body.base64Data || req.body.data;
    if (!base64Data) {
      res.status(400).json({ error: "base64Data is required" });
      return;
    }

    const baseName = path.basename(String(rawFilename));
    const sanitized = baseName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const ext = path.extname(sanitized).toLowerCase();
    if (!ext || !ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
      res.status(400).json({
        error: `Unsupported file extension "${ext || "none"}". Allowed: ${Array.from(ALLOWED_UPLOAD_EXTENSIONS).join(", ")}`,
      });
      return;
    }

    const tenantDir = path.join(UPLOADS_DIR, "tenants", String(tenantId));
    await fs.promises.mkdir(tenantDir, { recursive: true });

    const uniqueName = `${Date.now()}_${sanitized}`;
    const filePath = path.join(tenantDir, uniqueName);

    const base64Clean = String(base64Data).replace(/^data:[^;]+;base64,/, "");
    const buffer = Buffer.from(base64Clean, "base64");

    await fs.promises.writeFile(filePath, buffer);

    const fileUrl = `/api/uploads/tenants/${tenantId}/${uniqueName}`;
    res.status(201).json({
      url: fileUrl,
      fileUrl: fileUrl,
      fileName: sanitized,
      filename: sanitized,
      fileSize: buffer.length,
      tenantId,
      contentType: req.body.contentType || "application/octet-stream",
    });
  } catch (err: any) {
    console.error("POST /upload error:", err);
    res.status(500).json({ error: "Failed to upload file" });
  }
});

export default router;
