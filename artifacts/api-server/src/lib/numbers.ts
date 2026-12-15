import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import type { MySqlTable } from "drizzle-orm/mysql-core";

const ymd = (): string => {
  const t = new Date();
  return `${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, "0")}${String(t.getDate()).padStart(2, "0")}`;
};

const lastSeqByKey = new Map<string, number>();

export const generateNumber = async (
  prefix: string,
  table: MySqlTable,
): Promise<string> => {
  const [row] = await db
    .select({ maxId: sql<number>`CAST(COALESCE(MAX(id), 0) AS SIGNED)` })
    .from(table);
  const key = `${prefix}:${ymd()}`;
  const dbNext = (Number(row?.maxId) || 0) + 1;
  const prevMem = lastSeqByKey.get(key) ?? 0;
  const nextVal = Math.max(dbNext, prevMem + 1);
  lastSeqByKey.set(key, nextVal);
  const seq = String(nextVal).padStart(4, "0");
  return `${prefix}-${ymd()}-${seq}`;
};
