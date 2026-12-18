import mysql from "mysql2/promise";
import type { Pool } from "mysql2/promise";

export interface MysqlConnectionConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

export function parseMysqlConnectionConfig(mysqlUrl?: string): MysqlConnectionConfig {
  if (mysqlUrl && mysqlUrl.startsWith("mysql://")) {
    const parsed = new URL(mysqlUrl);
    return {
      host: parsed.hostname || "127.0.0.1",
      port: parsed.port ? parseInt(parsed.port, 10) : 3306,
      user: decodeURIComponent(parsed.username || "root"),
      password: decodeURIComponent(parsed.password || ""),
      database: parsed.pathname && parsed.pathname !== "/" ? parsed.pathname.replace(/^\//, "") : "turnkey_360_db",
    };
  }
  return {
    host: process.env.MYSQL_HOST || "127.0.0.1",
    port: parseInt(process.env.MYSQL_PORT || "3306", 10),
    user: process.env.MYSQL_USER || "root",
    password: process.env.MYSQL_PASSWORD || "",
    database: process.env.MYSQL_DATABASE || "turnkey_360_db",
  };
}

function getMysqlSslOptions(): Record<string, unknown> | undefined {
  if (process.env.MYSQL_SSL !== "true") return undefined;
  return {
    rejectUnauthorized: process.env.MYSQL_SSL_REJECT_UNAUTHORIZED !== "false",
  };
}

export async function waitForMysql(cfg: MysqlConnectionConfig, retries = 15, delayMs = 2000): Promise<void> {
  const ssl = getMysqlSslOptions();
  const escapedDb = cfg.database.replace(/`/g, "``");

  for (let i = 1; i <= retries; i++) {
    let conn: mysql.Connection | null = null;
    try {
      try {
        conn = await mysql.createConnection({
          host: cfg.host,
          port: cfg.port,
          user: cfg.user,
          password: cfg.password,
          ...(ssl ? { ssl } : {}),
          connectTimeout: 5000,
        });
      } catch (connectErr: any) {
        // Some managed MySQL proxies require the target database name during initial handshake
        if (connectErr?.code === "ER_ACCESS_DENIED_ERROR" || connectErr?.code === "ER_DBACCESS_DENIED_ERROR") {
          conn = await mysql.createConnection({
            host: cfg.host,
            port: cfg.port,
            user: cfg.user,
            password: cfg.password,
            database: cfg.database,
            ...(ssl ? { ssl } : {}),
            connectTimeout: 5000,
          });
          await conn.query("SELECT 1");
          return;
        }
        throw connectErr;
      }

      await conn
        .query(`CREATE DATABASE IF NOT EXISTS \`${escapedDb}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
        .catch(async (dbErr: any) => {
          // Managed or least-privilege MySQL instances often disallow CREATE DATABASE when DB is pre-created
          if (dbErr?.code === "ER_DBACCESS_DENIED_ERROR" || dbErr?.code === "ER_ACCESS_DENIED_ERROR") {
            await conn!.changeUser({ database: cfg.database });
            await conn!.query("SELECT 1");
          } else {
            throw dbErr;
          }
        });
      return;
    } catch (err: any) {
      const msg = err?.message || String(err);
      if (i === retries) {
        console.error(
          `[DB] Failed to connect to MySQL at ${cfg.host}:${cfg.port}/${cfg.database} (user: ${cfg.user}) after ${retries} attempts: ${msg}`,
        );
        throw err;
      }
      console.log(`Waiting for MySQL (${i}/${retries}) at ${cfg.host}:${cfg.port}/${cfg.database}: ${msg}`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    } finally {
      if (conn) {
        await conn.end().catch(() => {});
      }
    }
  }
}

export function createNativeMysqlPool(mysqlUrl?: string): { pool: Pool; config: MysqlConnectionConfig } {
  const cfg = parseMysqlConnectionConfig(mysqlUrl);
  const parsedPoolSize = Number(process.env.MYSQL_POOL_SIZE || 10);
  const connectionLimit = Number.isFinite(parsedPoolSize) && parsedPoolSize >= 2 ? parsedPoolSize : 10;
  const ssl = getMysqlSslOptions();

  const pool = mysql.createPool({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    ...(ssl ? { ssl } : {}),
    waitForConnections: true,
    connectionLimit,
    timezone: "Z",
    typeCast(field: any, next: any) {
      if (field.type === "TINY" && field.length === 1) {
        const val = field.string();
        return val === null ? null : val === "1";
      }
      if (field.type === "DATE") {
        return field.string("utf8");
      }
      if (field.type === "JSON") {
        const val = field.string("utf8");
        if (val === null) return null;
        try {
          return JSON.parse(val);
        } catch {
          return val;
        }
      }
      return next();
    },
  });

  pool.on("connection", (connection: any) => {
    connection.query("SET time_zone = '+00:00'");
  });

  return { pool, config: cfg };
}
