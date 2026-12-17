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

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB per file

function matchesBinaryMagic(ext: string, buf: Buffer): boolean {
  if (ext === ".png") {
    return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === ".jpg" || ext === ".jpeg") {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === ".gif") {
    return buf.subarray(0, 4).toString("ascii") === "GIF8";
  }
  if (ext === ".webp") {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (ext === ".pdf") {
    return buf.subarray(0, 4).toString("ascii") === "%PDF";
  }
  return true;
}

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

    const base64Clean = String(base64Data).replace(/^data:[^;]+;base64,/, "");
    const buffer = Buffer.from(base64Clean, "base64");
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      res.status(400).json({
        error: buffer.length === 0 ? "Uploaded file is empty" : "File exceeds maximum 15 MB limit",
      });
      return;
    }
    if (!matchesBinaryMagic(ext, buffer)) {
      res.status(400).json({
        error: `File content does not match the "${ext}" file format.`,
      });
      return;
    }

    const tenantDir = path.join(UPLOADS_DIR, "tenants", String(tenantId));
    await fs.promises.mkdir(tenantDir, { recursive: true });

    const uniqueName = `${Date.now()}_${sanitized}`;
    const filePath = path.join(tenantDir, uniqueName);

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
