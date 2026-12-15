import type { QueryClient } from "@tanstack/react-query";

const CACHE_DB_NAME = "kanak_read_cache_db";
const CACHE_DB_VERSION = 1;
const CACHE_STORE_NAME = "query_snapshots";

const OFFLINE_CACHE_PREFIXES = [
  "/api/projects",
  "/api/tasks",
  "/api/documents",
  "/api/materials",
];

interface CachedSnapshot {
  cacheKey: string;
  userScope: string;
  queryKey: unknown[];
  data: unknown;
  updatedAt: number;
}

let cacheDbPromise: Promise<IDBDatabase> | null = null;

function openReadCacheDb(): Promise<IDBDatabase> {
  if (cacheDbPromise) return cacheDbPromise;
  cacheDbPromise = new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(CACHE_DB_NAME, CACHE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CACHE_STORE_NAME)) {
        const store = db.createObjectStore(CACHE_STORE_NAME, { keyPath: "cacheKey" });
        store.createIndex("userScope", "userScope", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return cacheDbPromise;
}

function getActiveUserScope(): string {
  try {
    const tenantId = localStorage.getItem("kanak_current_tenant_id") || "1";
    const userId = localStorage.getItem("kanak_current_user_id") || "default";
    const role = localStorage.getItem("kanak_pwa_active_role") || "viewer";
    return `t${tenantId}:u${userId}:${role}`;
  } catch {
    return "default";
  }
}

function shouldPersistQueryKey(queryKey: readonly unknown[]): boolean {
  const first = queryKey[0];
  if (typeof first !== "string") return false;
  return OFFLINE_CACHE_PREFIXES.some((prefix) => first === prefix || first.startsWith(`${prefix}/`) || first.startsWith(`${prefix}?`));
}

async function saveSnapshot(queryKey: readonly unknown[], data: unknown): Promise<void> {
  if (typeof window === "undefined" || !window.indexedDB) return;
  if (!shouldPersistQueryKey(queryKey) || data === undefined) return;
  try {
    const db = await openReadCacheDb();
    const userScope = getActiveUserScope();
    const serializedKey = JSON.stringify(queryKey);
    const record: CachedSnapshot = {
      cacheKey: `${userScope}:${serializedKey}`,
      userScope,
      queryKey: [...queryKey],
      data,
      updatedAt: Date.now(),
    };
    const tx = db.transaction(CACHE_STORE_NAME, "readwrite");
    tx.objectStore(CACHE_STORE_NAME).put(record);
  } catch {
    // Ignore storage quota or private browsing IndexedDB failures
  }
}

export async function hydrateOfflineQueryCache(queryClient: QueryClient): Promise<void> {
  if (typeof window === "undefined" || !window.indexedDB) return;
  try {
    const db = await openReadCacheDb();
    const userScope = getActiveUserScope();
    const records: CachedSnapshot[] = await new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE_NAME, "readonly");
      const index = tx.objectStore(CACHE_STORE_NAME).index("userScope");
      const req = index.getAll(IDBKeyRange.only(userScope));
      req.onsuccess = () => resolve((req.result as CachedSnapshot[]) || []);
      req.onerror = () => reject(req.error);
    });

    for (const entry of records) {
      if (!entry?.queryKey || entry.data === undefined) continue;
      // Only populate if not already freshly populated in memory
      const existing = queryClient.getQueryData(entry.queryKey);
      if (existing === undefined) {
        queryClient.setQueryData(entry.queryKey, entry.data);
      }
    }
  } catch {
    // Best-effort offline cache hydration
  }
}

export function attachOfflineQueryPersistence(queryClient: QueryClient): () => void {
  void hydrateOfflineQueryCache(queryClient);

  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (event?.type !== "updated") return;
    const query = event.query;
    if (query.state.status === "success" && query.state.data !== undefined) {
      void saveSnapshot(query.queryKey, query.state.data);
    }
  });

  return unsubscribe;
}
