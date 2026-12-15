import { asc, eq, inArray, type SQL } from "drizzle-orm";
import type { MySqlTable } from "drizzle-orm/mysql-core";
import { db } from "@workspace/db";

type DbExecutor = typeof db | any;

/**
 * Execute a MySQL INSERT and return the inserted row(s) with full column values in deterministic ID order.
 */
export async function insertReturning<T extends Record<string, any> = any>(
  executor: DbExecutor,
  table: MySqlTable & { id: any },
  values: Record<string, any> | Record<string, any>[],
): Promise<T[]> {
  const rowsList = Array.isArray(values) ? values : [values];
  if (rowsList.length === 0) return [];

  const allExplicitIds = rowsList.every((r) => r.id != null && Number.isInteger(Number(r.id)) && Number(r.id) > 0);
  if (allExplicitIds) {
    await executor.insert(table).values(values as any);
    const ids = rowsList.map((r) => Number(r.id));
    if (ids.length === 1) {
      return (await executor.select().from(table).where(eq(table.id, ids[0]!)).limit(1)) as T[];
    }
    return (await executor.select().from(table).where(inArray(table.id, ids)).orderBy(asc(table.id))) as T[];
  }

  const inserted = await executor.insert(table).values(values as any).$returningId();
  const ids = inserted.map((r: any) => Number(r.id)).filter((n: number) => Number.isInteger(n) && n > 0);
  if (ids.length === 0) return [];

  if (ids.length === 1) {
    return (await executor.select().from(table).where(eq(table.id, ids[0])).limit(1)) as T[];
  }
  return (await executor.select().from(table).where(inArray(table.id, ids)).orderBy(asc(table.id))) as T[];
}

/**
 * Execute a MySQL UPDATE with a WHERE condition and return the updated row(s).
 */
export async function updateReturning<T extends Record<string, any> = any>(
  executor: DbExecutor,
  table: MySqlTable & { id: any },
  whereCond: SQL | undefined,
  setValues: Record<string, any>,
): Promise<T[]> {
  const run = async (tx: DbExecutor): Promise<T[]> => {
    const targetRows = whereCond
      ? await tx.select({ id: table.id }).from(table).where(whereCond)
      : await tx.select({ id: table.id }).from(table);

    if (targetRows.length === 0) return [];

    if (whereCond) {
      await tx.update(table).set(setValues).where(whereCond);
    } else {
      await tx.update(table).set(setValues);
    }

    const ids = targetRows.map((r: any) => Number(r.id)).filter((n: number) => Number.isInteger(n) && n > 0);
    if (ids.length === 0) return [];

    if (ids.length === 1) {
      return (await tx.select().from(table).where(eq(table.id, ids[0])).limit(1)) as T[];
    }
    return (await tx.select().from(table).where(inArray(table.id, ids)).orderBy(asc(table.id))) as T[];
  };

  return executor === db ? db.transaction(run) : run(executor);
}

/**
 * Execute a MySQL DELETE with a WHERE condition and return the deleted row(s).
 */
export async function deleteReturning<T extends Record<string, any> = any>(
  executor: DbExecutor,
  table: MySqlTable & { id: any },
  whereCond: SQL | undefined,
): Promise<T[]> {
  const run = async (tx: DbExecutor): Promise<T[]> => {
    const existing = whereCond
      ? ((await tx.select().from(table).where(whereCond).orderBy(asc(table.id))) as T[])
      : ((await tx.select().from(table).orderBy(asc(table.id))) as T[]);
    if (existing.length === 0) return [];
    if (whereCond) {
      await tx.delete(table).where(whereCond);
    } else {
      await tx.delete(table);
    }
    return existing;
  };

  return executor === db ? db.transaction(run) : run(executor);
}
