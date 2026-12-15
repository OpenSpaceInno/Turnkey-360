/**
 * Offline-First IndexedDB Queue Engine for Turnkey360 PWA
 * Safely persists offline mutations (DPRs, Task Updates, Material Indents, Measurements, Snags)
 * and automatically drains with idempotency keys upon network reconnection.
 */

export interface QueuedRequest {
  id?: number;
  userId?: string;
  idempotencyKey: string;
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: any;
  timestamp: number;
  label: string;
  retryCount: number;
  status: "pending" | "processing" | "failed";
  lastError?: string;
}

const DB_NAME = "kanak_offline_db";
const DB_VERSION = 1;
const STORE_NAME = "kanak_offline_queue";

let dbInstance: IDBDatabase | null = null;

export function openOfflineDb(): Promise<IDBDatabase> {
  if (dbInstance) return Promise.resolve(dbInstance);

  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("IndexedDB is not available in this environment"));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, {
          keyPath: "id",
          autoIncrement: true,
        });
        store.createIndex("status", "status", { unique: false });
        store.createIndex("timestamp", "timestamp", { unique: false });
        store.createIndex("idempotencyKey", "idempotencyKey", { unique: true });
      }
    };

    request.onsuccess = () => {
      dbInstance = request.result;
      resolve(request.result);
    };

    request.onerror = () => {
      reject(request.error);
    };
  });
}

/**
 * Enqueue a mutation for offline synchronization
 */
export async function enqueueRequest(
  req: Omit<QueuedRequest, "id" | "timestamp" | "retryCount" | "status">
): Promise<number> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);

    const activeUid =
      typeof window !== "undefined" ? localStorage.getItem("kanak_current_user_id") || "default" : "default";

    const record: QueuedRequest = {
      ...req,
      userId: req.userId || activeUid,
      timestamp: Date.now(),
      retryCount: 0,
      status: "pending",
    };

    const addReq = store.add(record);

    addReq.onsuccess = () => {
      notifyQueueChanged();
      resolve(addReq.result as number);
    };

    addReq.onerror = () => {
      reject(addReq.error);
    };
  });
}

function getActiveUserId(): string {
  if (typeof window === "undefined") return "default";
  try {
    return localStorage.getItem("kanak_current_user_id") || "default";
  } catch {
    return "default";
  }
}

function isItemForActiveUser(item: QueuedRequest, activeUid: string): boolean {
  if (!item.userId || item.userId === "default") return true;
  return item.userId === activeUid;
}

/**
 * Get queued requests scoped to the active user (including legacy unscoped items)
 */
export async function getQueuedRequests(): Promise<QueuedRequest[]> {
  const db = await openOfflineDb();
  const activeUid = getActiveUserId();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const getAllReq = store.getAll();

    getAllReq.onsuccess = () => {
      const all = (getAllReq.result as QueuedRequest[]) || [];
      resolve(all.filter((item) => isItemForActiveUser(item, activeUid)));
    };

    getAllReq.onerror = () => {
      reject(getAllReq.error);
    };
  });
}

/**
 * Get count of pending offline requests for the active user
 */
export async function getQueuedCount(): Promise<number> {
  try {
    const items = await getQueuedRequests();
    return items.length;
  } catch {
    return 0;
  }
}

export async function updateQueuedRequest(
  id: number,
  patch: Partial<QueuedRequest>
): Promise<void> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(id);

    getReq.onsuccess = () => {
      const existing = getReq.result as QueuedRequest | undefined;
      if (!existing) {
        resolve();
        return;
      }
      const putReq = store.put({ ...existing, ...patch });
      putReq.onsuccess = () => {
        notifyQueueChanged();
        resolve();
      };
      putReq.onerror = () => reject(putReq.error);
    };

    getReq.onerror = () => reject(getReq.error);
  });
}

/**
 * Remove a single item from the queue once synced
 */
export async function removeQueuedRequest(id: number): Promise<void> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const delReq = store.delete(id);

    delReq.onsuccess = () => {
      notifyQueueChanged();
      resolve();
    };

    delReq.onerror = () => {
      reject(delReq.error);
    };
  });
}

/**
 * Clear all records for the active user (or entire store when scoped clear is requested)
 */
export async function clearQueue(): Promise<void> {
  const items = await getQueuedRequests();
  for (const item of items) {
    if (item.id != null) {
      await removeQueuedRequest(item.id);
    }
  }
  notifyQueueChanged();
}

let activeDrainPromise: Promise<{
  success: number;
  failed: number;
  discarded: number;
  discardedLabels: string[];
}> | null = null;

/**
 * Drain and execute the offline queue in FIFO order
 */
export async function drainOfflineQueue(): Promise<{
  success: number;
  failed: number;
  discarded: number;
  discardedLabels: string[];
}> {
  if (activeDrainPromise) return activeDrainPromise;

  activeDrainPromise = (async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return { success: 0, failed: 0, discarded: 0, discardedLabels: [] };
    }

    const activeUid = getActiveUserId();
    const hasAuthToken =
      typeof window !== "undefined" && Boolean(localStorage.getItem("kanak_auth_token"));
    if (activeUid === "default" && !hasAuthToken) {
      return { success: 0, failed: 0, discarded: 0, discardedLabels: [] };
    }

    const items = await getQueuedRequests();
    if (items.length === 0) {
      return { success: 0, failed: 0, discarded: 0, discardedLabels: [] };
    }

    let successCount = 0;
    let failCount = 0;
    let discardedCount = 0;
    const discardedLabels: string[] = [];

    for (const item of items) {
      if (!item.id) continue;

      try {
        const sanitizedHeaders: Record<string, string> = {};
        if (item.headers) {
          for (const [k, v] of Object.entries(item.headers)) {
            const lower = k.toLowerCase();
            if (lower === "authorization" || lower === "x-user-id" || lower === "content-length") {
              continue;
            }
            sanitizedHeaders[k] = v;
          }
        }

        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "X-Idempotency-Key": item.idempotencyKey,
          ...sanitizedHeaders,
        };

        const res = await fetch(item.url, {
          method: item.method,
          headers,
          credentials: "include",
          body: item.body ? JSON.stringify(item.body) : undefined,
        });

        if (res.ok || res.status === 409) {
          await removeQueuedRequest(item.id);
          successCount++;
          continue;
        }

        const errData = await res.clone().json().catch(() => null);
        const errDetail =
          errData?.error || errData?.message || `Server returned HTTP ${res.status}`;

        if (res.status === 401) {
          await updateQueuedRequest(item.id, {
            status: "failed",
            retryCount: (item.retryCount || 0) + 1,
            lastError: "Session expired — please sign in and retry.",
          });
          failCount++;
          break;
        }

        if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
          // Permanent client validation/permission mismatch — clear from queue so it does not stay stuck forever
          await removeQueuedRequest(item.id);
          discardedCount++;
          discardedLabels.push(`${item.label}: ${errDetail}`);
          continue;
        }

        // Transient 5xx / 408 / 429 server error — surface reason & let user retry or discard
        await updateQueuedRequest(item.id, {
          status: "failed",
          retryCount: (item.retryCount || 0) + 1,
          lastError: errDetail,
        });
        failCount++;
      } catch (err: any) {
        console.warn(`[OfflineQueue] Failed to replay request ${item.id} (${item.label}):`, err);
        await updateQueuedRequest(item.id, {
          status: "failed",
          retryCount: (item.retryCount || 0) + 1,
          lastError: err?.message || "Network unreachable",
        }).catch(() => {});
        failCount++;
        break;
      }
    }

    notifyQueueChanged();
    return {
      success: successCount,
      failed: failCount,
      discarded: discardedCount,
      discardedLabels,
    };
  })().finally(() => {
    activeDrainPromise = null;
  });

  return activeDrainPromise;
}

/**
 * Offline-aware Fetch wrapper:
 * Tries normal network fetch first. If offline or network error occurs, queues into IndexedDB.
 */
export async function offlineFetch(
  url: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: any;
    label?: string;
  } = {}
): Promise<{ ok: boolean; status: number; data?: any; queued?: boolean }> {
  const method = (options.method || "GET").toUpperCase();
  const label = options.label || `${method} ${url}`;

  // Read-only GET requests cannot be safely queued as mutations
  if (method === "GET") {
    const res = await fetch(url, {
      method,
      headers: options.headers,
      credentials: "include",
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  }

  // If online, attempt actual fetch
  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(options.headers || {}),
        },
        credentials: "include",
        body: options.body ? JSON.stringify(options.body) : undefined,
      });

      if (res.status === 502 || res.status === 503 || res.status === 504) {
        throw new Error(`Temporary gateway error (${res.status})`);
      }

      const data = await res.json().catch(() => null);
      return { ok: res.ok, status: res.status, data };
    } catch {
      // Fall through to offline queueing on network failure
    }
  }

  // Queue locally in IndexedDB
  const idempotencyKey = `idemp_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  await enqueueRequest({
    idempotencyKey,
    url,
    method,
    headers: options.headers,
    body: options.body,
    label,
  });

  return {
    ok: true,
    status: 202,
    queued: true,
    data: {
      message: "Queued offline. Will sync automatically when connection restores.",
      idempotencyKey,
      queued: true,
    },
  };
}

// Queue change event dispatch for reactive UI
export const QUEUE_CHANGE_EVENT = "kanak_offline_queue_changed";

function notifyQueueChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(QUEUE_CHANGE_EVENT));
  }
}
