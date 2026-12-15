import fs from "node:fs";
import path from "node:path";
import { drizzle } from "drizzle-orm/mysql2";
import * as schema from "./schema/mysql";
import {
  createNativeMysqlPool,
  parseMysqlConnectionConfig,
  waitForMysql,
} from "./mysql-adapter";
import { ensureMysqlSchema } from "./mysql-schema-ddl";

function loadRootEnvIfPresent() {
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "../.env"),
    path.resolve(process.cwd(), "../../.env"),
  ];
  for (const envFile of candidates) {
    if (!fs.existsSync(envFile)) continue;
    try {
      const lines = fs.readFileSync(envFile, "utf-8").split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eqIdx = trimmed.indexOf("=");
        if (eqIdx === -1) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (process.env[key] === undefined) {
          process.env[key] = val;
        }
      }
      break;
    } catch {
      // ignore env read errors
    }
  }
}

loadRootEnvIfPresent();

const DATABASE_URL = process.env.DATABASE_URL || "";
const MYSQL_URL = process.env.MYSQL_URL || "";
const resolvedMysqlUrl =
  MYSQL_URL || (DATABASE_URL.startsWith("mysql://") ? DATABASE_URL : undefined);

const cfg = parseMysqlConnectionConfig(resolvedMysqlUrl);
await waitForMysql(cfg);

const { pool } = createNativeMysqlPool(resolvedMysqlUrl);
await ensureMysqlSchema(pool, cfg.database);

export const db = drizzle(pool, { schema, mode: "default" });
export { pool };
export * from "./schema/mysql";
export { ensureMysqlSchema, MYSQL_TABLES_SQL } from "./mysql-schema-ddl";

console.log(`Connected to MySQL database '${cfg.database}' at ${cfg.host}:${cfg.port} (native drizzle-orm/mysql2)`);
