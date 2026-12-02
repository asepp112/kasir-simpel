import React, { useEffect, useMemo, useState } from 'react';
import {
  Store,
  Wallet,
  Receipt,
  CheckCircle2,
  Search,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type {
  AdminStoreStatusFilter,
  PaginatedResult,
  SuperAdminOverview,
  SuperAdminStoreRow,
} from '../types';
import {
  filterAndPaginateAdminStores,
  formatIndonesianDateTime,
  formatRupiah,
  paginateItems,
} from '../utils/posLogic';
import { formatFriendlyErrorMessage } from '../utils/errorMessages';

const STORES_PAGE_SIZE = 10;
const SETTLEMENTS_PAGE_SIZE = 10;

const STORE_STATUS_FILTERS: Array<{
  key: AdminStoreStatusFilter;
  label: string;
}> = [
  { key: 'all', label: 'Semua Warung' },
  { key: 'active_tx', label: 'Ada Transaksi' },
  { key: 'has_outstanding', label: 'Ada Tagihan' },
  { key: 'auto_settled', label: 'Lunas ke DANA' },
];

interface SuperAdminDashboardProps {
  overview: SuperAdminOverview;
  onFetchStoresPage?: (params: {
    search?: string;
    statusFilter?: AdminStoreStatusFilter;
    page?: number;
    pageSize?: number;
  }) => Promise<PaginatedResult<SuperAdminStoreRow>>;
  onVerifySettlement: (settlementId: string) => Promise<void>;
  onUpdatePayoutConfig: (payload: {
    accountNumber?: string;
    accountLabel?: string;
    autoDeductEnabled?: boolean;
  }) => Promise<void>;
}

export const SuperAdminDashboard: React.FC<SuperAdminDashboardProps> = ({
  overview,
  onFetchStoresPage,
  onVerifySettlement,
  onUpdatePayoutConfig,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] =
    useState<AdminStoreStatusFilter>('all');
  const [storesPage, setStoresPage] = useState(1);
  const [serverStoresPage, setServerStoresPage] =
    useState<PaginatedResult<SuperAdminStoreRow> | null>(null);
  const [settlementsPage, setSettlementsPage] = useState(1);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState('');
  const [danaNumber, setDanaNumber] = useState(
    overview.platformPayout.accountNumber,
  );
  const [danaLabel, setDanaLabel] = useState(
    overview.platformPayout.accountLabel,
  );
  const [autoDeduct, setAutoDeduct] = useState(
    overview.platformPayout.autoDeductEnabled,
  );
  const [savingConfig, setSavingConfig] = useState(false);
  const [configMessage, setConfigMessage] = useState('');
  const [configError, setConfigError] = useState('');

  useEffect(() => {
    setDanaNumber(overview.platformPayout.accountNumber);
    setDanaLabel(overview.platformPayout.accountLabel);
    setAutoDeduct(overview.platformPayout.autoDeductEnabled);
  }, [overview.platformPayout]);

  const clientStoresPage = useMemo(
    () =>
      filterAndPaginateAdminStores(overview.stores, {
        search,
        statusFilter,
        page: storesPage,
        pageSize: STORES_PAGE_SIZE,
      }),
    [overview.stores, search, statusFilter, storesPage],
  );

  useEffect(() => {
    if (!onFetchStoresPage) {
      setServerStoresPage(null);
      return;
    }
    let cancelled = false;
    onFetchStoresPage({
      search,
      statusFilter,
      page: storesPage,
      pageSize: STORES_PAGE_SIZE,
    })
      .then((res) => {
        if (!cancelled) setServerStoresPage(res);
      })
      .catch(() => {
        if (!cancelled) setServerStoresPage(null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    onFetchStoresPage,
    search,
    statusFilter,
    storesPage,
    overview.stores.length,
    overview.totalTransactions,
  ]);

  const pagedStores = serverStoresPage ?? clientStoresPage;

  useEffect(() => {
    if (pagedStores.totalPages > 0 && storesPage > pagedStores.totalPages) {
      setStoresPage(pagedStores.totalPages);
    }
  }, [pagedStores.totalPages, storesPage]);
  const pagedSettlements = useMemo(
    () =>
      paginateItems(
        overview.settlements,
        settlementsPage,
        SETTLEMENTS_PAGE_SIZE,
      ),
    [overview.settlements, settlementsPage],
  );

  const handleVerify = async (id: string) => {
    setVerifyError('');
    setVerifyingId(id);
    try {
      await onVerifySettlement(id);
    } catch (err) {
      setVerifyError(formatFriendlyErrorMessage(err, 'save'));
    } finally {
      setVerifyingId(null);
    }
  };

  const handleSavePayoutConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfigError('');
    setConfigMessage('');
    setSavingConfig(true);
    try {
      await onUpdatePayoutConfig({
        accountNumber: danaNumber,
        accountLabel: danaLabel,
        autoDeductEnabled: autoDeduct,
      });
      setConfigMessage(
        `Pengaturan auto-potong ke DANA ${danaNumber} berhasil disimpan.`,
      );
    } catch (err) {
      setConfigError(formatFriendlyErrorMessage(err, 'save'));
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">
          Dasbor Super Admin Kasir Simpel
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Pemantauan seluruh warung terdaftar dan akumulasi pendapatan platform
          fee (Rp 500/transaksi &ge; Rp 20.000).
        </p>
      </div>

      {/* Platform KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-1.5">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-semibold">Total Warung Terdaftar</span>
            <Store className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-extrabold text-slate-900">
            {overview.totalStores} Warung
          </p>
          <p className="text-xs text-slate-500">
            Multi-tenant aktif di cloud
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-1.5">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-semibold">
              Total Pendapatan Platform Fee
            </span>
            <Wallet className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-extrabold text-emerald-700">
            {formatRupiah(overview.totalPlatformFeeAccrued)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {overview.totalFeeEligibleTransactions} trx &ge; Rp 20.000
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-1.5">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-semibold">
              Masuk ke DANA {overview.platformPayout.accountNumber}
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-extrabold text-slate-900">
            {formatRupiah(overview.totalPlatformFeeSettled)}
          </p>
          <p className="text-xs text-slate-500">
            {overview.platformPayout.autoDeductEnabled
              ? 'Otomatis terpotong'
              : 'Terverifikasi masuk'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-1.5">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-semibold">
              Tagihan Belum Terpotong
            </span>
            <Receipt className="w-4 h-4 text-amber-600" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-extrabold text-amber-700">
            {formatRupiah(overview.totalPlatformFeeOutstanding)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            Dari total {overview.totalTransactions} transaksi
          </p>
        </div>
      </div>

      {/* Rekening DANA Penerima Otomatis */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Pengaturan Auto-Potong Pembayaran Langganan ke DANA
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Setiap biaya layanan Rp 500/trx (&ge; Rp 20.000) otomatis
              terpotong ke nomor DANA di bawah.
            </p>
          </div>
          <span
            className={`px-3 py-1 rounded-lg text-xs font-bold self-start sm:self-auto ${
              autoDeduct
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-slate-100 text-slate-700 border border-slate-200'
            }`}
          >
            {autoDeduct ? 'Auto-Potong Aktif' : 'Mode Manual'}
          </span>
        </div>

        {configError && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium"
          >
            {configError}
          </div>
        )}
        {configMessage && (
          <div
            role="status"
            className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium"
          >
            {configMessage}
          </div>
        )}

        <form
          onSubmit={handleSavePayoutConfig}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto] gap-3 items-end"
        >
          <div>
            <label
              htmlFor="admin-dana-number"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Nomor Akun DANA Tujuan
            </label>
            <input
              id="admin-dana-number"
              type="tel"
              required
              value={danaNumber}
              onChange={(e) => setDanaNumber(e.target.value)}
              placeholder="081226364620"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <div>
            <label
              htmlFor="admin-dana-label"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Label Akun DANA
            </label>
            <input
              id="admin-dana-label"
              type="text"
              value={danaLabel}
              onChange={(e) => setDanaLabel(e.target.value)}
              placeholder="DANA Kasir Simpel"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <label className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={autoDeduct}
              onChange={(e) => setAutoDeduct(e.target.checked)}
              className="w-4 h-4 accent-emerald-600 rounded"
            />
            <span>Auto-Potong Otomatis</span>
          </label>
          <button
            type="submit"
            disabled={savingConfig}
            className="min-h-[44px] px-5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan DANA'}
          </button>
        </form>
      </section>

      {/* Multi-Tenant Stores Table */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Daftar Warung Terdaftar (Multi-Tenant)
              </h2>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                Menampilkan {pagedStores.items.length} dari {pagedStores.total}{' '}
                warung · Rekap otomatis ke DANA{' '}
                {overview.platformPayout.accountNumber}
              </p>
            </div>
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Cari warung, pemilik, atau tenant ID"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setStoresPage(1);
                }}
                placeholder="Cari warung, pemilik, alamat..."
                className="w-full min-h-[42px] pl-10 pr-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-2"
            role="tablist"
            aria-label="Filter status warung"
          >
            {STORE_STATUS_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={statusFilter === f.key}
                onClick={() => {
                  setStatusFilter(f.key);
                  setStoresPage(1);
                }}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === f.key
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
                <th className="py-3 px-4">Warung &amp; Tenant ID</th>
                <th className="py-3 px-4">Pemilik &amp; WA</th>
                <th className="py-3 px-4 text-right">Menu</th>
                <th className="py-3 px-4 text-right">Trx (&ge;20rb)</th>
                <th className="py-3 px-4 text-right">Omzet Warung</th>
                <th className="py-3 px-4 text-right">Total Fee</th>
                <th className="py-3 px-4 text-right">Terpotong DANA</th>
                <th className="py-3 px-4 text-right">Tagihan Fee</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pagedStores.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-10 px-4 text-center text-sm text-slate-500"
                  >
                    Tidak ada warung yang sesuai dengan filter atau pencarian.
                  </td>
                </tr>
              ) : (
                pagedStores.items.map((row) => (
                  <tr key={row.store.id} className="hover:bg-slate-50">
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-slate-900">
                        {row.store.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {row.store.address || '-'} ·{' '}
                        <span className="font-mono text-[11px] text-slate-400">
                          {row.store.tenantId || row.store.id}
                        </span>
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-medium text-slate-900">
                        {row.ownerName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {row.store.whatsapp || row.ownerEmail}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.productCount}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.txCount} ({row.feeEligibleTxCount})
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatRupiah(row.totalGrossSales)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-800">
                      {formatRupiah(row.totalFeeAccrued)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {formatRupiah(row.totalFeeSettled)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold">
                      <span
                        className={
                          row.unpaidFeeBalance > 0
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }
                      >
                        {formatRupiah(row.unpaidFeeBalance)}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {pagedStores.totalPages > 1 && (
          <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 text-xs">
            <span className="font-mono tabular-nums text-slate-600">
              Halaman {pagedStores.page} dari {pagedStores.totalPages} (
              {pagedStores.total} warung)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagedStores.page <= 1}
                onClick={() => setStoresPage((p) => Math.max(1, p - 1))}
                className="min-h-[38px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Sebelumnya</span>
              </button>
              <button
                type="button"
                disabled={pagedStores.page >= pagedStores.totalPages}
                onClick={() =>
                  setStoresPage((p) => Math.min(pagedStores.totalPages, p + 1))
                }
                className="min-h-[38px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <span>Berikutnya</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Settlement Log */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Riwayat Auto-Potong &amp; Setoran ke DANA{' '}
              {overview.platformPayout.accountNumber}
            </h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {pagedSettlements.total} catatan potongan &amp; setoran
            </p>
          </div>
        </div>

        {verifyError && (
          <div
            role="alert"
            className="mx-5 mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium flex items-center justify-between gap-2"
          >
            <span>{verifyError}</span>
            <button
              type="button"
              onClick={() => setVerifyError('')}
              className="font-bold underline cursor-pointer shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {pagedSettlements.total === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada setoran biaya layanan yang dikirimkan warung.
          </div>
        ) : (
          <>
            <div className="divide-y divide-slate-200">
              {pagedSettlements.items.map((s) => (
                <div
                  key={s.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {s.storeName} ·{' '}
                      <span className="font-mono tabular-nums text-emerald-700">
                        {formatRupiah(s.amount)}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatIndonesianDateTime(s.createdAt)} · {s.note} ·{' '}
                      {s.txCountCovered} trx · Status: {s.status}
                    </p>
                  </div>
                  {s.status === 'Menunggu Verifikasi' && (
                    <button
                      type="button"
                      disabled={verifyingId === s.id}
                      onClick={() => handleVerify(s.id)}
                      className="min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl cursor-pointer disabled:opacity-60"
                    >
                      {verifyingId === s.id
                        ? 'Memverifikasi...'
                        : 'Verifikasi Setoran'}
                    </button>
                  )}
                </div>
              ))}
            </div>

            {pagedSettlements.totalPages > 1 && (
              <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 text-xs">
                <span className="font-mono tabular-nums text-slate-600">
                  Halaman {pagedSettlements.page} dari{' '}
                  {pagedSettlements.totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pagedSettlements.page <= 1}
                    onClick={() =>
                      setSettlementsPage((p) => Math.max(1, p - 1))
                    }
                    className="min-h-[38px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Sebelumnya</span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      pagedSettlements.page >= pagedSettlements.totalPages
                    }
                    onClick={() =>
                      setSettlementsPage((p) =>
                        Math.min(pagedSettlements.totalPages, p + 1),
                      )
                    }
                    className="min-h-[38px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <span>Berikutnya</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
};
