import type { QueuedCheckoutEntry } from '../types';

const DB_NAME = 'kasir_simpel_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'queued_checkouts';

const memoryFallback = new Map<string, QueuedCheckoutEntry>();

function openQueueDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, {
            keyPath: 'idempotencyKey',
          });
          store.createIndex('storeId', 'storeId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function computeNextRetryDelayMs(retryCount: number): number {
  const safeCount = Math.max(0, Math.min(6, Math.floor(retryCount)));
  return Math.min(30_000, 2_000 * 2 ** safeCount);
}

export function isTransientSyncError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (err && typeof err === 'object') {
    const maybeErr = err as {
      name?: string;
      status?: number;
      isNetworkError?: boolean;
      message?: string;
    };
    if (maybeErr.isNetworkError) return true;
    if (maybeErr.name === 'AbortError' || maybeErr.name === 'TypeError') {
      return true;
    }
    if (typeof maybeErr.status === 'number' && maybeErr.status >= 500) {
      return true;
    }
    const msg = (maybeErr.message || '').toLowerCase();
    if (
      msg.includes('failed to fetch') ||
      msg.includes('network') ||
      msg.includes('timeout') ||
      msg.includes('timed out') ||
      msg.includes('load failed')
    ) {
      return true;
    }
  }
  return false;
}

export const offlineQueue = {
  async enqueue(entry: QueuedCheckoutEntry): Promise<void> {
    memoryFallback.set(entry.idempotencyKey, entry);
    const db = await openQueueDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(entry);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  },

  async listByStore(storeId: string): Promise<QueuedCheckoutEntry[]> {
    const db = await openQueueDb();
    if (!db) {
      return Array.from(memoryFallback.values())
        .filter((item) => item.storeId === storeId)
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );
    }

    return new Promise<QueuedCheckoutEntry[]>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const index = store.index('storeId');
        const req = index.getAll(storeId);
        req.onsuccess = () => {
          const rows = Array.isArray(req.result)
            ? (req.result as QueuedCheckoutEntry[])
            : [];
          db.close();
          resolve(
            rows.sort(
              (a, b) =>
                new Date(b.createdAt).getTime() -
                new Date(a.createdAt).getTime(),
            ),
          );
        };
        req.onerror = () => {
          db.close();
          resolve(
            Array.from(memoryFallback.values()).filter(
              (item) => item.storeId === storeId,
            ),
          );
        };
      } catch {
        db.close();
        resolve(
          Array.from(memoryFallback.values()).filter(
            (item) => item.storeId === storeId,
          ),
        );
      }
    });
  },

  async markRetryFailure(
    idempotencyKey: string,
    errorMsg: string,
  ): Promise<QueuedCheckoutEntry | null> {
    const db = await openQueueDb();
    const existing =
      memoryFallback.get(idempotencyKey) ??
      (db
        ? await new Promise<QueuedCheckoutEntry | null>((resolve) => {
            try {
              const tx = db.transaction(STORE_NAME, 'readonly');
              const req = tx.objectStore(STORE_NAME).get(idempotencyKey);
              req.onsuccess = () =>
                resolve((req.result as QueuedCheckoutEntry) || null);
              req.onerror = () => resolve(null);
            } catch {
              resolve(null);
            }
          })
        : null);
    if (db) db.close();
    if (!existing) return null;

    const nextRetryCount = existing.retryCount + 1;
    const updated: QueuedCheckoutEntry = {
      ...existing,
      retryCount: nextRetryCount,
      nextRetryAt: Date.now() + computeNextRetryDelayMs(nextRetryCount),
      status: nextRetryCount >= 3 ? 'failed' : 'pending',
      lastError: errorMsg,
    };
    await this.enqueue(updated);
    return updated;
  },

  async remove(idempotencyKey: string): Promise<void> {
    memoryFallback.delete(idempotencyKey);
    const db = await openQueueDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(idempotencyKey);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  },
};
