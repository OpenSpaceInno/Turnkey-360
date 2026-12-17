import { sql } from "drizzle-orm";
import { db, pool } from "@workspace/db";
import app from "./app";
import { logger } from "./lib/logger";
import { seedIfEmpty } from "./seed";

async function ensureWorkflowSchemaColumns() {
  const targets = [
    { table: "material_requests", column: "budget_item_id" },
    { table: "purchase_orders", column: "budget_item_id" },
    { table: "expenses", column: "budget_item_id" },
  ];
  for (const { table, column } of targets) {
    try {
      const checkRes: any = await db.execute(sql`
        SELECT COUNT(*) AS cnt
        FROM information_schema.columns
        WHERE table_schema = DATABASE()
          AND table_name = ${table}
          AND column_name = ${column}
      `);
      const rows = Array.isArray(checkRes) && Array.isArray(checkRes[0]) ? checkRes[0] : (checkRes?.rows || []);
      const count = Number(rows[0]?.cnt ?? 0);
      if (count === 0) {
        await db.execute(sql.raw(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` INT NULL`));
      }
    } catch (err) {
      logger.warn({ err, table, column }, "Skipped optional column sync");
    }
  }
}

const rawPort = process.env["PORT"] || "3000";

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function main() {
  const shouldSeedOnBoot =
    process.env.NODE_ENV !== "production" || process.env.SEED_ON_BOOT === "true";

  try {
    await ensureWorkflowSchemaColumns();
    if (shouldSeedOnBoot) {
      await seedIfEmpty();
    } else {
      logger.info("Skipping automatic seed in production (set SEED_ON_BOOT=true for one-time bootstrap)");
    }
  } catch (err) {
    logger.error({ err }, "Startup database prep failed");
  }
  const server = app.listen(port, "0.0.0.0", (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }
    logger.info({ port, env: process.env.NODE_ENV || "development" }, "Server listening");
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Graceful shutdown initiated");
    server.close(async (closeErr) => {
      if (closeErr) {
        logger.error({ err: closeErr }, "Error closing HTTP server");
      }
      try {
        await pool.end();
      } catch (poolErr) {
        logger.error({ err: poolErr }, "Error closing MySQL pool");
      }
      process.exit(closeErr ? 1 : 0);
    });
    setTimeout(() => {
      logger.error("Forced exit after graceful shutdown timeout");
      process.exit(1);
    }, 10_000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "Unhandled promise rejection");
});

process.on("uncaughtException", (err) => {
  logger.fatal({ err }, "Uncaught exception; exiting");
  process.exit(1);
});

main();
