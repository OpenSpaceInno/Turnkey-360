import { Router, type Request, type Response } from "express";
import { authenticateUser, requireModule, requireRole } from "../lib/auth-middleware";
import { parsePositiveIntId } from "../lib/request-helpers";
import { mapErrorToHttpResponse } from "../lib/error-handler";
import { generateErpExport } from "./erp-export";

const router = Router();

// Backward-compatible Tally Prime XML endpoint delegating to Generic ERP Export engine
router.get(
  "/exports/tally-xml",
  authenticateUser,
  requireModule("erp"),
  requireRole(["admin", "accountant", "project_manager"]),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const entity = (req.query.type as string) || "invoices";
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
        format: "tally_xml",
        projectId,
      });

      res.setHeader("Content-Type", result.contentType);
      res.setHeader("Content-Disposition", `attachment; filename=${result.filename}`);
      res.send(result.body);
    } catch (err: any) {
      const mapped = mapErrorToHttpResponse(err, "Failed to generate Tally XML export");
      res.status(mapped.statusCode).send(mapped.message);
    }
  }
);

export default router;
