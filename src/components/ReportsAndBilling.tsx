import React, { useEffect, useMemo, useState } from 'react';
import {
  Receipt,
  Trash2,
  Check,
  Wallet,
  TrendingUp,
  Award,
  CheckCircle2,
  Download,
  Printer,
  Plus,
  Calculator,
  Copy,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Clock,
} from 'lucide-react';
import type {
  FeeSettlement,
  PaginatedResult,
  PlatformPayoutConfig,
  QueuedCheckoutEntry,
  StoreExpense,
  StoreReportSummary,
  Transaction,
  UserRole,
} from '../types';
import {
  aggregateStoreReport,
  buildTransactionsCsv,
  DEFAULT_PLATFORM_DANA_ACCOUNT,
  filterAndPaginateTransactions,
  filterTransactionsByPeriod,
  formatIndonesianDateTime,
  formatRupiah,
  getLocalIsoDate,
} from '../utils/posLogic';
import { formatFriendlyErrorMessage } from '../utils/errorMessages';
import { triggerPrintTarget } from '../utils/printTarget';

type ReportPeriod = 'today' | '7d' | 'month' | 'all';

const PERIOD_LABELS: Record<ReportPeriod, string> = {
  today: 'Hari Ini',
  '7d': '7 Hari Terakhir',
  month: 'Bulan Ini',
  all: 'Semua Waktu',
};

const TX_PAGE_SIZE = 20;

interface ReportsAndBillingProps {
  storeName: string;
  role: UserRole;
  report: StoreReportSummary;
  transactions: Transaction[];
  expenses: StoreExpense[];
  settlements: FeeSettlement[];
  platformPayout?: PlatformPayoutConfig;
  queuedEntries?: QueuedCheckoutEntry[];
  syncingQueue?: boolean;
  onRetryQueue?: () => void;
  onDiscardQueuedEntry?: (idempotencyKey: string) => Promise<void>;
  onFetchTransactionsPage?: (params: {
    period?: ReportPeriod;
    search?: string;
    page?: number;
    pageSize?: number;
  }) => Promise<PaginatedResult<Transaction>>;
  onViewReceipt: (tx: Transaction) => void;
  onDeleteTransaction: (txId: string) => Promise<{
    removedSettlementAmount: number;
  } | void>;
  onCreateExpense: (payload: {
    title: string;
    amount: number;
    category: StoreExpense['category'];
  }) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
  onSubmitSettlement: (note: string) => Promise<void>;
}

export const ReportsAndBilling: React.FC<ReportsAndBillingProps> = ({
  storeName,
  role,
  report,
  transactions,
  expenses,
  settlements,
  platformPayout,
  queuedEntries = [],
  syncingQueue = false,
  onRetryQueue,
  onDiscardQueuedEntry,
  onFetchTransactionsPage,
  onViewReceipt,
  onDeleteTransaction,
  onCreateExpense,
  onDeleteExpense,
  onSubmitSettlement,
}) => {
  const isOwner = role === 'owner';
  const [period, setPeriod] = useState<ReportPeriod>('today');
  const [txSearch, setTxSearch] = useState('');
  const [txPage, setTxPage] = useState(1);
  const [serverTxPage, setServerTxPage] =
    useState<PaginatedResult<Transaction> | null>(null);
  const [deleteMessage, setDeleteMessage] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deletingTxId, setDeletingTxId] = useState<string | null>(null);
  const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(
    null,
  );
  const [settlementNote, setSettlementNote] = useState('');
  const [settling, setSettling] = useState(false);
  const [settleMessage, setSettleMessage] = useState('');
  const [settleError, setSettleError] = useState('');
  const [copiedDana, setCopiedDana] = useState(false);
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(
    null,
  );

  const danaAccount =
    platformPayout?.accountNumber || DEFAULT_PLATFORM_DANA_ACCOUNT;
  const autoDeductActive = platformPayout?.autoDeductEnabled !== false;

  const handleCopyDana = async () => {
    try {
      await navigator.clipboard.writeText(danaAccount);
      setCopiedDana(true);
      window.setTimeout(() => setCopiedDana(false), 2000);
    } catch {
      // Clipboard might be unavailable in restricted contexts
    }
  };

  // Expense form state
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] =
    useState<StoreExpense['category']>('Belanja Bahan');
  const [savingExp, setSavingExp] = useState(false);
  const [expError, setExpError] = useState('');
  const [expMessage, setExpMessage] = useState('');

  const filteredTransactions = useMemo(
    () => filterTransactionsByPeriod(transactions, period),
    [transactions, period],
  );

  const clientPagedTransactions = useMemo(
    () =>
      filterAndPaginateTransactions(transactions, {
        period,
        search: txSearch,
        page: txPage,
        pageSize: TX_PAGE_SIZE,
      }),
    [transactions, period, txSearch, txPage],
  );

  useEffect(() => {
    if (!onFetchTransactionsPage) {
      setServerTxPage(null);
      return;
    }
    let cancelled = false;
    onFetchTransactionsPage({
      period,
      search: txSearch,
      page: txPage,
      pageSize: TX_PAGE_SIZE,
    })
      .then((res) => {
        if (!cancelled) setServerTxPage(res);
      })
      .catch(() => {
        if (!cancelled) setServerTxPage(null);
      });
    return () => {
      cancelled = true;
    };
  }, [onFetchTransactionsPage, period, txSearch, txPage, transactions.length]);

  const pagedTransactions = serverTxPage ?? clientPagedTransactions;

  useEffect(() => {
    if (
      pagedTransactions.totalPages > 0 &&
      txPage > pagedTransactions.totalPages
    ) {
      setTxPage(pagedTransactions.totalPages);
    }
  }, [pagedTransactions.totalPages, txPage]);

  const filteredExpenses = useMemo(() => {
    if (period === 'all') return expenses;
    const now = new Date();
    const todayStr = getLocalIsoDate(now);
    if (period === 'today') {
      return expenses.filter((e) => getLocalIsoDate(e.createdAt) === todayStr);
    }
    if (period === '7d') {
      const cutoff = now.getTime() - 7 * 24 * 60 * 60 * 1000;
      return expenses.filter((e) => new Date(e.createdAt).getTime() >= cutoff);
    }
    const monthPrefix = todayStr.slice(0, 7);
    return expenses.filter((e) =>
      getLocalIsoDate(e.createdAt).startsWith(monthPrefix),
    );
  }, [expenses, period]);

  const periodReport = useMemo(
    () =>
      aggregateStoreReport(
        filteredTransactions,
        settlements,
        undefined,
        filteredExpenses,
      ),
    [filteredTransactions, settlements, filteredExpenses],
  );

  const netCashFlow = periodReport.totalRevenue - periodReport.totalExpenses;
  const netEstimatedProfit =
    periodReport.totalEstimatedProfit - periodReport.totalExpenses;
  const avgTxValue =
    periodReport.totalTxCount > 0
      ? Math.round(periodReport.totalRevenue / periodReport.totalTxCount)
      : 0;

  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettleError('');
    setSettleMessage('');
    setSettling(true);
    try {
      await onSubmitSettlement(settlementNote);
      setSettlementNote('');
      setSettleMessage('Setoran biaya layanan berhasil dikonfirmasi.');
    } catch (err) {
      setSettleError(formatFriendlyErrorMessage(err, 'save'));
    } finally {
      setSettling(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpError('');
    setExpMessage('');
    const numericAmount = parseInt(expAmount.replace(/\D/g, ''), 10);
    if (!expTitle.trim()) {
      setExpError('Keterangan pengeluaran wajib diisi.');
      return;
    }
    if (!numericAmount || numericAmount <= 0) {
      setExpError('Nominal pengeluaran harus lebih dari Rp 0.');
      return;
    }

    setSavingExp(true);
    try {
      await onCreateExpense({
        title: expTitle.trim(),
        amount: numericAmount,
        category: expCategory,
      });
      setExpTitle('');
      setExpAmount('');
      setExpMessage('Pengeluaran warung berhasil dicatat.');
    } catch (err) {
      setExpError(formatFriendlyErrorMessage(err, 'save'));
    } finally {
      setSavingExp(false);
    }
  };

  const handleExportCsv = () => {
    const csv = buildTransactionsCsv(filteredTransactions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laporan-omzet-${period}-${getLocalIsoDate()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            {isOwner
              ? 'Hitung Omzet, Laporan & Tagihan Fee'
              : 'Riwayat Shift & Kas Kasir'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {isOwner
              ? 'Pantau omzet Tunai & QRIS, estimasi laba bersih, pengeluaran kas warung, dan tagihan biaya layanan.'
              : 'Daftar transaksi shift ini dan catatan pengeluaran kas. Akun kasir tidak dapat menghapus riwayat.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredTransactions.length === 0}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>Ekspor CSV</span>
          </button>
          <button
            type="button"
            onClick={() => triggerPrintTarget('omzet')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Laporan Omzet</span>
          </button>
        </div>
      </div>

      {/* Period Filter Tabs */}
      <div
        className="bg-white border border-slate-200 rounded-2xl p-2 inline-flex flex-wrap gap-1.5"
        role="tablist"
        aria-label="Filter periode hitung omzet"
      >
        {(Object.keys(PERIOD_LABELS) as ReportPeriod[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={period === key}
            onClick={() => {
              setPeriod(key);
              setTxPage(1);
            }}
            className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              period === key
                ? 'bg-emerald-600 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {PERIOD_LABELS[key]}
          </button>
        ))}
      </div>

      {/* Hitung Omzet Toko Comprehensive Calculator Panel */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-emerald-700" />
            <h2 className="text-lg font-extrabold text-slate-900">
              Kalkulasi Omzet &amp; Laba Toko ({PERIOD_LABELS[period]})
            </h2>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {periodReport.totalTxCount} transaksi
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <p className="text-xs font-semibold text-slate-600">
              Total Omzet Penjualan
            </p>
            <p
              data-testid="period-total-revenue"
              className="font-mono tabular-nums text-2xl font-extrabold text-slate-900"
            >
              {formatRupiah(periodReport.totalRevenue)}
            </p>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
              Rata-rata {formatRupiah(avgTxValue)}/trx
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <p className="text-xs font-semibold text-slate-600">
              Rincian Pembayaran
            </p>
            <div className="space-y-1 pt-0.5 text-xs font-mono tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-600">Tunai</span>
                <span className="font-bold text-slate-900">
                  {formatRupiah(periodReport.totalCashRevenue)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">QRIS Statis</span>
                <span className="font-bold text-slate-900">
                  {formatRupiah(periodReport.totalQrisRevenue)}
                </span>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <p className="text-xs font-semibold text-slate-600">
              Pengeluaran Kas Warung
            </p>
            <p
              data-testid="period-total-expenses"
              className="font-mono tabular-nums text-2xl font-extrabold text-red-700"
            >
              {formatRupiah(periodReport.totalExpenses)}
            </p>
            <p className="text-[11px] text-slate-500">
              {filteredExpenses.length} catatan kas keluar
            </p>
          </div>

          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1.5">
            <p className="text-xs font-semibold text-emerald-900">
              Kas Bersih (Omzet - Keluar)
            </p>
            <p
              data-testid="period-net-cash"
              className={`font-mono tabular-nums text-2xl font-extrabold ${
                netCashFlow >= 0 ? 'text-emerald-800' : 'text-red-700'
              }`}
            >
              {formatRupiah(netCashFlow)}
            </p>
            <p className="text-[11px] text-emerald-800 font-mono tabular-nums">
              Est. Laba Bersih: {formatRupiah(netEstimatedProfit)}
            </p>
          </div>
        </div>
      </section>

      {/* Top KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-semibold">Omzet Hari Ini</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-extrabold text-slate-900">
            {formatRupiah(report.todayRevenue)}
          </p>
          <p className="text-xs text-slate-500">
            Total seluruh waktu:{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-700">
              {formatRupiah(report.totalRevenue)}
            </span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-semibold">
              Estimasi Laba Kotor ({PERIOD_LABELS[period]})
            </span>
            <Receipt className="w-4 h-4 text-slate-600" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-extrabold text-slate-900">
            {formatRupiah(periodReport.totalEstimatedProfit)}
          </p>
          <p className="text-xs text-slate-500">
            Dihitung dari harga jual dikurangi harga modal (HPP) menu
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-semibold">
              Menu Terlaris ({PERIOD_LABELS[period]})
            </span>
            <Award className="w-4 h-4 text-amber-600" />
          </div>
          {periodReport.topMenuItems.length > 0 ? (
            <>
              <p className="text-lg font-extrabold text-slate-900 truncate">
                {periodReport.topMenuItems[0].name}
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                Terjual {periodReport.topMenuItems[0].qtySold} porsi ·{' '}
                {formatRupiah(periodReport.topMenuItems[0].revenue)}
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-500">Belum ada penjualan</p>
          )}
        </div>
      </div>

      {/* Catat Pengeluaran Warung (Kas Keluar) */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Pengeluaran Warung / Kas Keluar ({PERIOD_LABELS[period]})
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Catat belanja harian (gas, es batu, bahan baku, dll) agar hitung
            omzet dan kas bersih warung akurat.
          </p>
        </div>

        {expError && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium"
          >
            {expError}
          </div>
        )}

        {expMessage && (
          <div
            role="status"
            className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{expMessage}</span>
          </div>
        )}

        <form
          onSubmit={handleAddExpense}
          className="grid grid-cols-1 sm:grid-cols-[1fr_160px_170px_auto] gap-3"
        >
          <input
            type="text"
            aria-label="Keterangan pengeluaran"
            value={expTitle}
            onChange={(e) => setExpTitle(e.target.value)}
            placeholder="Contoh: Beli Gas LPG 3kg"
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
          <input
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            aria-label="Nominal pengeluaran"
            value={expAmount}
            onChange={(e) => setExpAmount(e.target.value)}
            placeholder="Nominal (Rp)"
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 font-mono tabular-nums text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
          <select
            aria-label="Kategori pengeluaran"
            value={expCategory}
            onChange={(e) =>
              setExpCategory(e.target.value as StoreExpense['category'])
            }
            className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            <option value="Belanja Bahan">Belanja Bahan</option>
            <option value="Operasional">Operasional</option>
            <option value="Lainnya">Lainnya</option>
          </select>
          <button
            type="submit"
            disabled={savingExp}
            className="min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{savingExp ? 'Menyimpan...' : 'Catat Keluar'}</span>
          </button>
        </form>

        {filteredExpenses.length > 0 && (
          <div className="divide-y divide-slate-100 border-t border-slate-200 pt-2">
            {filteredExpenses.map((exp) => (
              <div
                key={exp.id}
                className="py-2.5 flex items-center justify-between gap-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">
                    {exp.title}
                  </p>
                  <p className="text-xs text-slate-500">
                    {exp.category} · {formatIndonesianDateTime(exp.createdAt)} ·{' '}
                    {exp.createdByName}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono tabular-nums font-bold text-red-700">
                    -{formatRupiah(exp.amount)}
                  </span>
                  {isOwner && (
                    <button
                      type="button"
                      disabled={deletingExpenseId === exp.id}
                      onClick={async () => {
                        setExpError('');
                        setDeletingExpenseId(exp.id);
                        try {
                          await onDeleteExpense(exp.id);
                        } catch (err) {
                          setExpError(
                            formatFriendlyErrorMessage(err, 'delete'),
                          );
                        } finally {
                          setDeletingExpenseId(null);
                        }
                      }}
                      aria-label={`Hapus pengeluaran ${exp.title}`}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-red-200 hover:bg-red-50 text-red-700 cursor-pointer disabled:opacity-60"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Special Card: Pembayaran Langganan & Biaya Layanan Otomatis ke DANA - Owner View */}
      {isOwner && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Wallet className="w-5 h-5 text-emerald-700 shrink-0" />
                <h2 className="text-lg font-extrabold text-slate-900">
                  Pembayaran Langganan Aplikasi (DANA {danaAccount})
                </h2>
                <span
                  data-testid="auto-deduct-status"
                  className={`px-2.5 py-0.5 rounded-md text-xs font-bold ${
                    autoDeductActive
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {autoDeductActive
                    ? 'Auto-Potong Aktif'
                    : 'Setoran Manual'}
                </span>
              </div>
              <p className="text-sm text-slate-600">
                {autoDeductActive
                  ? `Setiap transaksi dengan subtotal >= Rp 20.000 otomatis terpotong biaya layanan Rp 500 ke akun DANA ${danaAccount} (dibayar pembeli, tidak memotong omzet warung).`
                  : `Biaya layanan Rp 500/trx >= Rp 20.000 diakumulasi untuk disetorkan ke akun DANA ${danaAccount}.`}
              </p>
            </div>

            <div className="md:text-right shrink-0">
              <p className="text-xs font-semibold text-slate-600">
                {report.unpaidFeeBalance > 0
                  ? 'Sisa Tagihan Belum Terpotong'
                  : 'Status Tagihan Langganan'}
              </p>
              <p
                data-testid="unpaid-fee-balance"
                className={`font-mono tabular-nums text-2xl font-extrabold mt-0.5 ${
                  report.unpaidFeeBalance > 0
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }`}
              >
                {report.unpaidFeeBalance > 0
                  ? formatRupiah(report.unpaidFeeBalance)
                  : 'Rp 0 (Lunas Otomatis)'}
              </p>
            </div>
          </div>

          {/* DANA Destination Account Box */}
          <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-emerald-900">
                Akun DANA Penerima Pembayaran Aplikasi
              </p>
              <p className="text-sm font-extrabold font-mono tabular-nums text-emerald-800">
                DANA {danaAccount}{' '}
                <span className="font-sans font-medium text-xs text-emerald-700">
                  · {platformPayout?.accountLabel || 'DANA Kasir Simpel'}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyDana}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-emerald-100 border border-emerald-300 text-xs font-bold text-emerald-800 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
            >
              {copiedDana ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Nomor DANA Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin No. DANA {danaAccount}</span>
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200 text-sm">
            <div>
              <p className="text-xs text-slate-500">
                Transaksi &ge; Rp 20.000
              </p>
              <p className="font-mono tabular-nums text-base font-bold text-slate-900 mt-0.5">
                {report.feeEligibleTxCount} transaksi
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">
                Total Biaya Layanan (Rp 500/trx)
              </p>
              <p className="font-mono tabular-nums text-base font-bold text-slate-900 mt-0.5">
                {formatRupiah(report.totalFeeAccrued)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">
                Terpotong ke DANA {danaAccount}
              </p>
              <p
                data-testid="settled-dana-total"
                className="font-mono tabular-nums text-base font-bold text-emerald-700 mt-0.5"
              >
                {formatRupiah(report.totalFeeSettled)}
              </p>
            </div>
          </div>

          {settleError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 font-medium"
            >
              {settleError}
            </div>
          )}

          {settleMessage && (
            <div
              role="status"
              className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 font-medium flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{settleMessage}</span>
            </div>
          )}

          {report.unpaidFeeBalance > 0 && (
            <form
              onSubmit={handleSettle}
              className="flex flex-col sm:flex-row gap-3 pt-2"
            >
              <input
                type="text"
                aria-label="Catatan setoran DANA"
                value={settlementNote}
                onChange={(e) => setSettlementNote(e.target.value)}
                placeholder={`Catatan setoran ke DANA ${danaAccount}`}
                className="flex-1 min-h-[46px] px-4 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="submit"
                disabled={settling}
                className="min-h-[46px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {settling
                  ? 'Memproses ke DANA...'
                  : `Potong & Setor ke DANA (${formatRupiah(report.unpaidFeeBalance)})`}
              </button>
            </form>
          )}

          {settlements.length > 0 && (
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <p className="text-xs font-bold text-slate-700">
                Riwayat Potongan &amp; Setoran ke DANA {danaAccount}
              </p>
              <div className="divide-y divide-slate-100 text-xs">
                {settlements.map((s) => (
                  <div
                    key={s.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-slate-900">{s.note}</p>
                        {s.autoDeducted && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
                            Otomatis · DANA {s.targetAccount || danaAccount}
                          </span>
                        )}
                      </div>
                      <p className="text-slate-500">
                        {formatIndonesianDateTime(s.createdAt)} ·{' '}
                        {s.txCountCovered} trx · {s.status}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums font-bold text-emerald-700 shrink-0">
                      {formatRupiah(s.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Top Menu Ranking */}
      {periodReport.topMenuItems.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            5 Menu Terlaris ({PERIOD_LABELS[period]})
          </h2>
          <div className="divide-y divide-slate-100">
            {periodReport.topMenuItems.map((item, idx) => (
              <div
                key={item.productId}
                className="py-2.5 flex items-center justify-between gap-3 text-sm"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono tabular-nums text-xs font-bold text-slate-500 w-5">
                    0{idx + 1}.
                  </span>
                  <span className="font-semibold text-slate-900 truncate">
                    {item.name}
                  </span>
                </div>
                <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums text-xs sm:text-sm">
                  <span className="text-slate-600">{item.qtySold} porsi</span>
                  <span className="font-bold text-slate-900">
                    {formatRupiah(item.revenue)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Transaction History */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Riwayat Transaksi ({PERIOD_LABELS[period]})
            </h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              Menampilkan {pagedTransactions.items.length} dari{' '}
              {pagedTransactions.total} transaksi tersinkronisasi
              {queuedEntries.length > 0
                ? ` + ${queuedEntries.length} menunggu sync`
                : ''}
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Cari nomor struk, kasir, atau pelanggan"
              value={txSearch}
              onChange={(e) => {
                setTxSearch(e.target.value);
                setTxPage(1);
              }}
              placeholder="Cari no. struk / meja / menu..."
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        </div>

        {deleteError && (
          <div
            role="alert"
            className="mx-5 mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800 flex items-center justify-between gap-2"
          >
            <span>{deleteError}</span>
            <button
              type="button"
              onClick={() => setDeleteError('')}
              className="font-bold underline cursor-pointer shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {deleteMessage && (
          <div
            role="status"
            data-testid="tx-delete-feedback"
            className="mx-5 mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{deleteMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setDeleteMessage('')}
              className="font-bold underline cursor-pointer shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Offline / Retry Queue Entries */}
        {queuedEntries.length > 0 && (
          <div className="divide-y divide-amber-200 border-b border-amber-200 bg-amber-50/50">
            {queuedEntries.map((entry) => (
              <div
                key={entry.idempotencyKey}
                data-testid="queued-tx-row"
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono font-bold text-slate-900">
                      ANTREAN-{entry.idempotencyKey.slice(-6).toUpperCase()}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-900 inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>
                        {entry.status === 'failed'
                          ? 'Gagal Sync'
                          : 'Menunggu Sync'}
                      </span>
                    </span>
                    <span className="text-slate-600 text-xs">
                      {formatIndonesianDateTime(entry.createdAt)} ·{' '}
                      {entry.preview.paymentMethod}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 truncate">
                    Kasir: {entry.preview.cashierName} ·{' '}
                    {entry.preview.itemsSummary}
                  </p>
                  {entry.lastError && (
                    <p className="text-[11px] text-amber-800">
                      {entry.lastError}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right font-mono tabular-nums mr-2">
                    <p className="text-sm font-extrabold text-slate-900">
                      {formatRupiah(entry.preview.buyerTotal)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Fee {formatRupiah(entry.preview.platformFee)}
                    </p>
                  </div>
                  {onRetryQueue && (
                    <button
                      type="button"
                      disabled={syncingQueue}
                      onClick={onRetryQueue}
                      className="min-h-[40px] px-3 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-spin' : ''}`}
                      />
                      <span>Sync</span>
                    </button>
                  )}
                  {onDiscardQueuedEntry && (
                    <button
                      type="button"
                      onClick={async () => {
                        setDeleteError('');
                        try {
                          await onDiscardQueuedEntry(entry.idempotencyKey);
                        } catch (err) {
                          setDeleteError(
                            formatFriendlyErrorMessage(err, 'delete'),
                          );
                        }
                      }}
                      aria-label="Hapus antrean lokal"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-red-200 hover:bg-red-50 text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {pagedTransactions.items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {txSearch
              ? 'Tidak ada transaksi yang cocok dengan pencarian Anda.'
              : 'Belum ada transaksi tercatat pada periode ini.'}
          </div>
        ) : (
          <>
            <div className="divide-y divide-slate-200">
              {pagedTransactions.items.map((tx) => {
                const isConfirming = confirmDeleteTxId === tx.id;
                return (
                  <div
                    key={tx.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-mono font-bold text-slate-900">
                          {tx.receiptNumber}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
                          Tersinkronisasi
                        </span>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="text-slate-600">
                          {formatIndonesianDateTime(tx.createdAt)}
                        </span>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="text-slate-600">
                          {tx.paymentMethod}
                        </span>
                        {tx.customerLabel && (
                          <>
                            <span aria-hidden="true" className="text-slate-400">
                              ·
                            </span>
                            <span className="font-semibold text-emerald-700">
                              {tx.customerLabel}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 truncate">
                        Kasir: {tx.cashierName} ·{' '}
                        {tx.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="text-left sm:text-right font-mono tabular-nums">
                        <p className="text-sm font-extrabold text-slate-900">
                          {formatRupiah(tx.buyerTotal)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Warung {formatRupiah(tx.storeNetRevenue)} · Fee{' '}
                          {formatRupiah(tx.platformFee)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onViewReceipt(tx)}
                        className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-800 whitespace-nowrap cursor-pointer"
                      >
                        Lihat Struk
                      </button>

                      {isOwner &&
                        (isConfirming ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingTxId === tx.id}
                              onClick={async () => {
                                setDeleteError('');
                                setDeletingTxId(tx.id);
                                try {
                                  const result = await onDeleteTransaction(
                                    tx.id,
                                  );
                                  setConfirmDeleteTxId(null);
                                  const removedFee =
                                    result &&
                                    typeof result.removedSettlementAmount ===
                                      'number'
                                      ? result.removedSettlementAmount
                                      : tx.platformFee;
                                  setDeleteMessage(
                                    removedFee > 0
                                      ? `Transaksi ${tx.receiptNumber} (${formatRupiah(
                                          tx.storeNetRevenue,
                                        )}) dihapus. Omzet warung & potongan DANA ${danaAccount} (-${formatRupiah(
                                          removedFee,
                                        )}) otomatis terkoreksi.`
                                      : `Transaksi ${tx.receiptNumber} (${formatRupiah(
                                          tx.storeNetRevenue,
                                        )}) dihapus dan omzet warung otomatis terkoreksi.`,
                                  );
                                } catch (err) {
                                  setDeleteError(
                                    formatFriendlyErrorMessage(err, 'delete'),
                                  );
                                } finally {
                                  setDeletingTxId(null);
                                }
                              }}
                              aria-label={`Konfirmasi hapus transaksi ${tx.receiptNumber}`}
                              className="min-h-[44px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>
                                {deletingTxId === tx.id
                                  ? 'Menghapus...'
                                  : 'Hapus'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTxId(null)}
                              className="min-h-[44px] px-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTxId(tx.id)}
                            aria-label={`Hapus transaksi ${tx.receiptNumber}`}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-red-200 hover:bg-red-50 text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {pagedTransactions.totalPages > 1 && (
              <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 text-xs">
                <span className="font-mono tabular-nums text-slate-600">
                  Halaman {pagedTransactions.page} dari{' '}
                  {pagedTransactions.totalPages} ({pagedTransactions.total}{' '}
                  transaksi)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pagedTransactions.page <= 1}
                    onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Sebelumnya</span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      pagedTransactions.page >= pagedTransactions.totalPages
                    }
                    onClick={() =>
                      setTxPage((p) =>
                        Math.min(pagedTransactions.totalPages, p + 1),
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

      {/* Hidden A4 Printable Omzet Summary */}
      <div id="omzet-report-print" className="hidden print:block space-y-6 p-6">
        <div className="border-b-2 border-slate-900 pb-4">
          <h1 className="text-xl font-bold uppercase">{storeName}</h1>
          <p className="text-sm">
            Laporan Omzet &amp; Laba Toko · Periode: {PERIOD_LABELS[period]}
          </p>
          <p className="text-xs text-slate-600">
            Dicetak pada {formatIndonesianDateTime(new Date().toISOString())} ·
            Kasir Simpel POS
          </p>
        </div>

        <table className="w-full text-sm border-collapse">
          <tbody>
            <tr className="border-b border-slate-300">
              <td className="py-2 font-semibold">Total Transaksi</td>
              <td className="py-2 text-right font-mono">
                {periodReport.totalTxCount} transaksi
              </td>
            </tr>
            <tr className="border-b border-slate-300">
              <td className="py-2 font-semibold">Omzet Penjualan Tunai</td>
              <td className="py-2 text-right font-mono">
                {formatRupiah(periodReport.totalCashRevenue)}
              </td>
            </tr>
            <tr className="border-b border-slate-300">
              <td className="py-2 font-semibold">Omzet Penjualan QRIS</td>
              <td className="py-2 text-right font-mono">
                {formatRupiah(periodReport.totalQrisRevenue)}
              </td>
            </tr>
            <tr className="border-b border-slate-900 font-bold">
              <td className="py-2">Total Omzet Kotor</td>
              <td className="py-2 text-right font-mono">
                {formatRupiah(periodReport.totalRevenue)}
              </td>
            </tr>
            <tr className="border-b border-slate-300">
              <td className="py-2 font-semibold">
                Total Pengeluaran Kas Warung
              </td>
              <td className="py-2 text-right font-mono">
                -{formatRupiah(periodReport.totalExpenses)}
              </td>
            </tr>
            <tr className="border-b border-slate-900 font-bold">
              <td className="py-2">Kas Bersih (Omzet - Pengeluaran)</td>
              <td className="py-2 text-right font-mono">
                {formatRupiah(netCashFlow)}
              </td>
            </tr>
            <tr className="border-b border-slate-300">
              <td className="py-2 font-semibold">Estimasi Laba Bersih</td>
              <td className="py-2 text-right font-mono font-bold">
                {formatRupiah(netEstimatedProfit)}
              </td>
            </tr>
          </tbody>
        </table>

        {periodReport.topMenuItems.length > 0 && (
          <div>
            <h2 className="text-sm font-bold uppercase mb-2">Menu Terlaris</h2>
            <table className="w-full text-xs border-collapse">
              <tbody>
                {periodReport.topMenuItems.map((item, idx) => (
                  <tr key={item.productId} className="border-b border-slate-200">
                    <td className="py-1.5">
                      {idx + 1}. {item.name}
                    </td>
                    <td className="py-1.5 text-right font-mono">
                      {item.qtySold} porsi
                    </td>
                    <td className="py-1.5 text-right font-mono font-bold">
                      {formatRupiah(item.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
