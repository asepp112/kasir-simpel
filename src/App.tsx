import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LogOut } from 'lucide-react';
import type {
  AdminStoreStatusFilter,
  CheckoutPayload,
  ProductCategory,
  QueuedCheckoutEntry,
  SuperAdminOverview,
  Transaction,
} from './types';
import { api, type AuthResponse, type StoreSnapshot } from './utils/apiClient';
import { formatFriendlyErrorMessage } from './utils/errorMessages';
import { isTransientSyncError, offlineQueue } from './utils/offlineQueue';
import { AuthGate } from './components/AuthGate';
import { PosTerminal } from './components/PosTerminal';
import { MenuManager } from './components/MenuManager';
import { ReportsAndBilling } from './components/ReportsAndBilling';
import { StoreSettings } from './components/StoreSettings';
import { SuperAdminDashboard } from './components/SuperAdminDashboard';
import { ReceiptModal } from './components/ReceiptModal';
import { UserGuide } from './components/UserGuide';

type StoreTab = 'pos' | 'menu' | 'reports' | 'settings' | 'guide';

export type CheckoutOutcome =
  | { status: 'synced'; transaction: Transaction; deduplicated?: boolean }
  | { status: 'queued'; entry: QueuedCheckoutEntry };

export default function App() {
  const [auth, setAuth] = useState<AuthResponse | null>(null);
  const [snapshot, setSnapshot] = useState<StoreSnapshot | null>(null);
  const [adminOverview, setAdminOverview] = useState<SuperAdminOverview | null>(
    null,
  );
  const [activeTab, setActiveTab] = useState<StoreTab>('pos');
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [activeReceipt, setActiveReceipt] = useState<{
    transaction: Transaction;
    isReprint: boolean;
  } | null>(null);
  const [queuedEntries, setQueuedEntries] = useState<QueuedCheckoutEntry[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [syncBannerMessage, setSyncBannerMessage] = useState('');
  const [syncBannerTone, setSyncBannerTone] = useState<'success' | 'warning'>(
    'success',
  );
  const autostartAttemptedRef = useRef(false);
  const syncingQueueRef = useRef(false);
  const hasLoadedSnapshotRef = useRef(false);

  const fetchStoreData = useCallback(
    async (token: string, storeId: string) => {
      const data = await api.getStoreSnapshot(token, storeId);
      hasLoadedSnapshotRef.current = true;
      setSnapshot(data);
    },
    [],
  );

  const fetchAdminData = useCallback(async (token: string) => {
    const data = await api.getSuperAdminOverview(token);
    hasLoadedSnapshotRef.current = true;
    setAdminOverview(data);
  }, []);

  const authToken = auth?.token ?? null;
  const activeStoreId = snapshot?.store.id ?? null;

  const handleFetchTransactionsPage = useCallback(
    (params: {
      period?: 'today' | '7d' | 'month' | 'all';
      search?: string;
      page?: number;
      pageSize?: number;
    }) => {
      if (!authToken || !activeStoreId) {
        return Promise.resolve({
          items: [],
          total: 0,
          page: 1,
          pageSize: params.pageSize ?? 20,
          totalPages: 1,
        });
      }
      return api.getPaginatedTransactions(authToken, activeStoreId, params);
    },
    [authToken, activeStoreId],
  );

  const handleFetchStoresPage = useCallback(
    (params: {
      search?: string;
      statusFilter?: AdminStoreStatusFilter;
      page?: number;
      pageSize?: number;
    }) => {
      if (!authToken) {
        return Promise.resolve({
          items: [],
          total: 0,
          page: 1,
          pageSize: params.pageSize ?? 10,
          totalPages: 1,
        });
      }
      return api.getPaginatedAdminStores(authToken, params);
    },
    [authToken],
  );

  const refreshQueueList = useCallback(async (storeId: string | null) => {
    if (!storeId) {
      setQueuedEntries([]);
      return [];
    }
    const items = await offlineQueue.listByStore(storeId);
    setQueuedEntries(items);
    return items;
  }, []);

  const flushOfflineQueue = useCallback(
    async (force: boolean = false) => {
      if (!auth || !auth.user.storeId || auth.user.role === 'super_admin') {
        return;
      }
      if (syncingQueueRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false && !force) {
        return;
      }

      const storeId = auth.user.storeId;
      const entries = await offlineQueue.listByStore(storeId);
      if (entries.length === 0) {
        setQueuedEntries([]);
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (force) {
          setSyncBannerTone('warning');
          setSyncBannerMessage(
            'Perangkat sedang offline. Transaksi tetap aman di antrean lokal dan akan dikirim otomatis saat koneksi pulih.',
          );
        }
        return;
      }

      syncingQueueRef.current = true;
      setSyncingQueue(true);
      let syncedCount = 0;

      try {
        // Sync oldest first to keep chronological order
        const ordered = [...entries].reverse();
        const nowMs = Date.now();
        for (const entry of ordered) {
          if (!force && entry.nextRetryAt > nowMs) {
            continue;
          }
          try {
            await api.createTransaction(auth.token, storeId, entry.payload, {
              timeoutMs: 12_000,
            });
            await offlineQueue.remove(entry.idempotencyKey);
            syncedCount += 1;
          } catch (err) {
            const msg = formatFriendlyErrorMessage(err, 'sync');
            await offlineQueue.markRetryFailure(entry.idempotencyKey, msg);
            if (isTransientSyncError(err)) {
              break;
            }
          }
        }

        const remaining = await refreshQueueList(storeId);
        if (syncedCount > 0) {
          await fetchStoreData(auth.token, storeId).catch(() => undefined);
          setSyncBannerTone('success');
          setSyncBannerMessage(
            remaining.length === 0
              ? `${syncedCount} transaksi antrean berhasil tersinkronisasi.`
              : `${syncedCount} transaksi tersinkronisasi, ${remaining.length} menunggu koneksi.`,
          );
        } else if (force && remaining.length > 0) {
          setSyncBannerTone('warning');
          setSyncBannerMessage(
            'Koneksi masih tersendat sehingga sinkronisasi tertunda. Transaksi aman di antrean lokal dan akan dicoba kirim ulang otomatis tanpa duplikasi.',
          );
        }
      } finally {
        syncingQueueRef.current = false;
        setSyncingQueue(false);
      }
    },
    [auth, fetchStoreData, refreshQueueList],
  );

  // Monitor online/offline state
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      flushOfflineQueue(true);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushOfflineQueue]);

  // Support ?autostart=1 once on initial mount to launch into Demo Owner POS screen
  useEffect(() => {
    if (autostartAttemptedRef.current) return;
    autostartAttemptedRef.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      api
        .createDemoSession('owner')
        .then((demoAuth) => setAuth(demoAuth))
        .catch(() => {
          // Fallback silently to AuthGate
        });
    }
  }, []);

  // Load offline queue when store auth changes & schedule backoff retry timer
  useEffect(() => {
    if (!auth || !auth.user.storeId || auth.user.role === 'super_admin') {
      setQueuedEntries([]);
      return;
    }
    refreshQueueList(auth.user.storeId);
    const interval = window.setInterval(() => {
      flushOfflineQueue(false);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [auth, flushOfflineQueue, refreshQueueList]);

  // Load initial snapshot & attach SSE real-time sync stream
  useEffect(() => {
    if (!auth) {
      setSnapshot(null);
      setAdminOverview(null);
      return;
    }

    let cancelled = false;
    hasLoadedSnapshotRef.current = false;
    setLoadingData(true);
    setLoadError('');

    const refresh = async () => {
      try {
        if (auth.user.role === 'super_admin') {
          await fetchAdminData(auth.token);
        } else if (auth.user.storeId) {
          await fetchStoreData(auth.token, auth.user.storeId);
        }
        if (!cancelled) {
          setLoadError('');
        }
      } catch (err) {
        if (!cancelled && !hasLoadedSnapshotRef.current) {
          setLoadError(formatFriendlyErrorMessage(err, 'load'));
        }
      } finally {
        if (!cancelled) {
          setLoadingData(false);
        }
      }
    };

    refresh();

    const eventSource = new EventSource(
      `/api/stream?token=${encodeURIComponent(auth.token)}`,
    );
    eventSource.addEventListener('sync', () => {
      refresh();
    });
    eventSource.addEventListener('error', () => {
      // Browser EventSource handles transient reconnects automatically
    });

    return () => {
      cancelled = true;
      eventSource.close();
    };
  }, [auth, fetchAdminData, fetchStoreData]);

  const handleLogout = async () => {
    if (auth) {
      await api.logout(auth.token).catch(() => undefined);
    }
    hasLoadedSnapshotRef.current = false;
    setAuth(null);
    setSnapshot(null);
    setAdminOverview(null);
    setQueuedEntries([]);
    setSyncBannerMessage('');
    setActiveTab('pos');
    setActiveReceipt(null);
  };

  if (!auth) {
    return (
      <AuthGate
        onAuthenticated={(newAuth) => {
          setAuth(newAuth);
          setActiveTab('pos');
        }}
      />
    );
  }

  const isOwner = auth.user.role === 'owner';
  const isCashier = auth.user.role === 'cashier';
  const isSuperAdmin = auth.user.role === 'super_admin';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="md:sticky md:top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single text element wordmark */}
          <span className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Kasir Simpel
          </span>

          {/* Zone 2: 2-4 single-line text nav links (Desktop) */}
          {!isSuperAdmin && (
            <nav
              aria-label="Navigasi Kasir Simpel"
              className="hidden md:flex items-center gap-6"
            >
              <button
                type="button"
                onClick={() => setActiveTab('pos')}
                className={`min-h-[44px] text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'pos'
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                Kasir
              </button>

              {isOwner && (
                <button
                  type="button"
                  onClick={() => setActiveTab('menu')}
                  className={`min-h-[44px] text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    activeTab === 'menu'
                      ? 'border-emerald-600 text-emerald-700'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Kelola Menu
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveTab('reports')}
                className={`min-h-[44px] text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'reports'
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {isOwner ? 'Omzet & Laporan' : 'Riwayat Shift'}
              </button>

              {isOwner && (
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className={`min-h-[44px] text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    activeTab === 'settings'
                      ? 'border-emerald-600 text-emerald-700'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Profil &amp; Kasir
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveTab('guide')}
                className={`min-h-[44px] text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'guide'
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                Panduan
              </button>
            </nav>
          )}

          {isSuperAdmin && (
            <nav
              aria-label="Navigasi Super Admin"
              className="hidden md:flex items-center gap-6"
            >
              <span className="text-sm font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                Dasbor Super Admin
              </span>
            </nav>
          )}

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[40px] px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Full-Width Navigation Row (zero horizontal clipping) */}
      {!isSuperAdmin && (
        <nav
          aria-label="Navigasi Mobile Kasir Simpel"
          className={`md:hidden bg-white border-b border-slate-200 px-2 grid ${
            isOwner ? 'grid-cols-5' : 'grid-cols-3'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('pos')}
            className={`min-h-[44px] text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'pos'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-600'
            }`}
          >
            Kasir
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => setActiveTab('menu')}
              className={`min-h-[44px] text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'menu'
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-slate-600'
              }`}
            >
              Menu
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`min-h-[44px] text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'reports'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-600'
            }`}
          >
            {isOwner ? 'Omzet' : 'Riwayat'}
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`min-h-[44px] text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'settings'
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-slate-600'
              }`}
            >
              Profil
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('guide')}
            className={`min-h-[44px] text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'guide'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-600'
            }`}
          >
            Panduan
          </button>
        </nav>
      )}

      {/* Active Store / User Context Sub-bar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-2.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-bold text-slate-900 truncate">
              {isSuperAdmin
                ? 'Platform Kasir Simpel Multi-Tenant'
                : snapshot?.store.name || auth.store?.name || 'Warung'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {auth.user.name} (
              {isSuperAdmin
                ? 'Super Admin'
                : isOwner
                  ? 'Pemilik Warung'
                  : 'Kasir'}
              )
            </span>
          </div>
          {!isSuperAdmin && snapshot && (
            <div className="flex items-center gap-2 font-mono tabular-nums">
              <span>Omzet Hari Ini:</span>
              <span className="font-bold text-emerald-700">
                Rp{' '}
                {snapshot.report.todayRevenue
                  .toString()
                  .replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1">
        {loadError && (
          <div className="max-w-4xl mx-auto px-4 pt-6">
            <div
              role="alert"
              className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 font-medium flex items-center justify-between gap-3"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => setLoadError('')}
                className="text-xs font-bold underline cursor-pointer shrink-0"
              >
                Tutup
              </button>
            </div>
          </div>
        )}

        {loadingData && !snapshot && !adminOverview ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="h-32 rounded-2xl bg-slate-200 animate-pulse" />
              <div className="h-32 rounded-2xl bg-slate-200 animate-pulse" />
              <div className="h-32 rounded-2xl bg-slate-200 animate-pulse" />
            </div>
          </div>
        ) : isSuperAdmin && adminOverview ? (
          <SuperAdminDashboard
            overview={adminOverview}
            onFetchStoresPage={handleFetchStoresPage}
            onVerifySettlement={async (id) => {
              await api.verifySettlement(auth.token, id);
              await fetchAdminData(auth.token);
            }}
            onUpdatePayoutConfig={async (payload) => {
              await api.updatePlatformPayoutConfig(auth.token, payload);
              await fetchAdminData(auth.token);
            }}
          />
        ) : snapshot ? (
          <>
            {activeTab === 'pos' && (
              <PosTerminal
                store={snapshot.store}
                cashierName={auth.user.name}
                products={snapshot.products}
                openOrders={snapshot.openOrders}
                platformPayout={snapshot.platformPayout}
                isOnline={isOnline}
                queuedEntries={queuedEntries}
                syncingQueue={syncingQueue}
                syncBannerMessage={syncBannerMessage}
                syncBannerTone={syncBannerTone}
                onDismissSyncBanner={() => setSyncBannerMessage('')}
                onRetryQueue={() => flushOfflineQueue(true)}
                onCheckout={async (
                  payload: CheckoutPayload,
                  preview: QueuedCheckoutEntry['preview'],
                ): Promise<CheckoutOutcome> => {
                  try {
                    const res = await api.createTransaction(
                      auth.token,
                      snapshot.store.id,
                      payload,
                      { timeoutMs: 12_000 },
                    );
                    await fetchStoreData(auth.token, snapshot.store.id).catch(
                      () => undefined,
                    );
                    return {
                      status: 'synced',
                      transaction: res.transaction,
                      deduplicated: res.deduplicated,
                    };
                  } catch (err) {
                    if (isTransientSyncError(err) && payload.idempotencyKey) {
                      const entry: QueuedCheckoutEntry = {
                        idempotencyKey: payload.idempotencyKey,
                        storeId: snapshot.store.id,
                        payload,
                        preview,
                        createdAt: new Date().toISOString(),
                        retryCount: 0,
                        nextRetryAt: Date.now() + 2000,
                        status: 'pending',
                        lastError: formatFriendlyErrorMessage(err, 'sync'),
                      };
                      await offlineQueue.enqueue(entry);
                      await refreshQueueList(snapshot.store.id);
                      return { status: 'queued', entry };
                    }
                    throw err;
                  }
                }}
                onSaveOpenOrder={async (payload) => {
                  const res = await api.saveOpenOrder(
                    auth.token,
                    snapshot.store.id,
                    payload,
                  );
                  await fetchStoreData(auth.token, snapshot.store.id);
                  return res.order;
                }}
                onDeleteOpenOrder={async (orderId) => {
                  await api.deleteOpenOrder(
                    auth.token,
                    snapshot.store.id,
                    orderId,
                  );
                  await fetchStoreData(auth.token, snapshot.store.id);
                }}
                onReceiptCreated={(tx) =>
                  setActiveReceipt({ transaction: tx, isReprint: false })
                }
              />
            )}

            {activeTab === 'menu' && isOwner && (
              <MenuManager
                products={snapshot.products}
                onCreateProduct={async (payload: {
                  name: string;
                  price: number;
                  costPrice?: number;
                  category: ProductCategory;
                  imageUrl?: string;
                }) => {
                  await api.createProduct(
                    auth.token,
                    snapshot.store.id,
                    payload,
                  );
                  await fetchStoreData(auth.token, snapshot.store.id);
                }}
                onUpdateProduct={async (productId, updates) => {
                  await api.updateProduct(
                    auth.token,
                    snapshot.store.id,
                    productId,
                    updates,
                  );
                  await fetchStoreData(auth.token, snapshot.store.id);
                }}
                onDeleteProduct={async (productId) => {
                  await api.deleteProduct(
                    auth.token,
                    snapshot.store.id,
                    productId,
                  );
                  await fetchStoreData(auth.token, snapshot.store.id);
                }}
              />
            )}

            {activeTab === 'reports' && (isOwner || isCashier) && (
              <ReportsAndBilling
                storeName={snapshot.store.name}
                role={auth.user.role}
                report={snapshot.report}
                transactions={snapshot.transactions}
                expenses={snapshot.expenses}
                settlements={snapshot.settlements}
                platformPayout={snapshot.platformPayout}
                queuedEntries={queuedEntries}
                syncingQueue={syncingQueue}
                onRetryQueue={() => flushOfflineQueue(true)}
                onDiscardQueuedEntry={async (idempotencyKey) => {
                  await offlineQueue.remove(idempotencyKey);
                  await refreshQueueList(snapshot.store.id);
                }}
                onFetchTransactionsPage={handleFetchTransactionsPage}
                onViewReceipt={(tx) =>
                  setActiveReceipt({ transaction: tx, isReprint: true })
                }
                onDeleteTransaction={async (txId) => {
                  const res = await api.deleteTransaction(
                    auth.token,
                    snapshot.store.id,
                    txId,
                  );
                  await fetchStoreData(auth.token, snapshot.store.id);
                  return {
                    removedSettlementAmount: res.removedSettlementAmount ?? 0,
                  };
                }}
                onCreateExpense={async (payload) => {
                  await api.createExpense(
                    auth.token,
                    snapshot.store.id,
                    payload,
                  );
                  await fetchStoreData(auth.token, snapshot.store.id);
                }}
                onDeleteExpense={async (expenseId) => {
                  await api.deleteExpense(
                    auth.token,
                    snapshot.store.id,
                    expenseId,
                  );
                  await fetchStoreData(auth.token, snapshot.store.id);
                }}
                onSubmitSettlement={async (note) => {
                  await api.submitFeeSettlement(
                    auth.token,
                    snapshot.store.id,
                    note,
                  );
                  await fetchStoreData(auth.token, snapshot.store.id);
                }}
              />
            )}

            {activeTab === 'settings' && isOwner && (
              <StoreSettings
                store={snapshot.store}
                cashiers={snapshot.cashiers}
                onUpdateProfile={async (updates) => {
                  await api.updateStoreProfile(
                    auth.token,
                    snapshot.store.id,
                    updates,
                  );
                  await fetchStoreData(auth.token, snapshot.store.id);
                }}
                onCreateCashier={async (payload) => {
                  await api.createCashier(
                    auth.token,
                    snapshot.store.id,
                    payload,
                  );
                  await fetchStoreData(auth.token, snapshot.store.id);
                }}
                onDeleteCashier={async (cashierId) => {
                  await api.deleteCashier(
                    auth.token,
                    snapshot.store.id,
                    cashierId,
                  );
                  await fetchStoreData(auth.token, snapshot.store.id);
                }}
              />
            )}

            {activeTab === 'guide' && (
              <UserGuide
                userRole={auth.user.role}
                onNavigateTab={(tab) => setActiveTab(tab)}
              />
            )}
          </>
        ) : null}
      </main>

      {activeReceipt && snapshot && (
        <ReceiptModal
          transaction={activeReceipt.transaction}
          store={snapshot.store}
          isReprint={activeReceipt.isReprint}
          onClose={() => setActiveReceipt(null)}
        />
      )}
    </div>
  );
}
