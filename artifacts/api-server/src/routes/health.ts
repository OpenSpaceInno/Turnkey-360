import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { logger } from "../lib/logger";
import { mapErrorToHttpResponse } from "../lib/error-handler";

const router: IRouter = Router();

const handler = async (_req: any, res: any) => {
  try {
    await db.execute(sql`SELECT 1`);
    res.json({
      status: "ok",
      database: "healthy",
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    logger.error({ err }, "Database healthcheck failed");
    const mapped = mapErrorToHttpResponse(err, "Database connection is temporarily unavailable.");
    res.status(503).json({
      status: "error",
      database: "unhealthy",
      error: mapped.message,
      timestamp: new Date().toISOString(),
    });
  }
};

router.get("/healthz", handler);
router.get("/health", handler);

export default router;
