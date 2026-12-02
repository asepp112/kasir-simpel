import type {
  AdminStoreStatusFilter,
  CartItem,
  FeeSettlement,
  PaginatedResult,
  ProductCategory,
  StoreExpense,
  StoreReportSummary,
  SuperAdminStoreRow,
  Transaction,
} from '../types';

export const PLATFORM_FEE_THRESHOLD = 20000;
export const PLATFORM_FEE_AMOUNT = 500;
export const DEFAULT_PLATFORM_DANA_ACCOUNT = '081226364620';

export function normalizeDanaAccount(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  let local = digits;
  if (local.startsWith('62')) {
    local = `0${local.slice(2)}`;
  } else if (local.startsWith('8')) {
    local = `0${local}`;
  }
  if (!/^08\d{8,13}$/.test(local)) {
    return '';
  }
  return local;
}

export function buildAutoDanaSettlement(params: {
  id: string;
  storeId: string;
  storeName: string;
  transactionId: string;
  receiptNumber: string;
  feeAmount: number;
  danaAccount?: string;
  submittedByName: string;
  createdAt?: string;
}): FeeSettlement | null {
  const amount = roundRupiah(params.feeAmount);
  if (amount <= 0) return null;
  const targetAccount =
    normalizeDanaAccount(params.danaAccount || '') ||
    DEFAULT_PLATFORM_DANA_ACCOUNT;
  const createdAt = params.createdAt || new Date().toISOString();
  return {
    id: params.id,
    storeId: params.storeId,
    storeName: params.storeName,
    amount,
    txCountCovered: 1,
    note: `Potongan otomatis langganan (${params.receiptNumber}) ke DANA ${targetAccount}`,
    channel: 'DANA',
    targetAccount,
    autoDeducted: true,
    transactionId: params.transactionId,
    receiptNumber: params.receiptNumber,
    status: 'Terverifikasi',
    submittedByName: params.submittedByName,
    createdAt,
    verifiedAt: createdAt,
  };
}

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Makanan',
  'Minuman',
  'Topping',
  'Rokok/Lainnya',
];

export const QUICK_CASH_DENOMINATIONS = [20000, 50000, 100000] as const;

export function roundRupiah(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value));
}

export function formatRupiah(amount: number): string {
  const safe = Math.round(Number.isFinite(amount) ? amount : 0);
  const abs = Math.abs(safe);
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return safe < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

export function calculatePlatformFee(subtotal: number): number {
  const safeSubtotal = roundRupiah(subtotal);
  return safeSubtotal >= PLATFORM_FEE_THRESHOLD ? PLATFORM_FEE_AMOUNT : 0;
}

export interface CalculatedTotals {
  grossSubtotal: number;
  discountAmount: number;
  subtotal: number;
  platformFee: number;
  buyerTotal: number;
  storeNetRevenue: number;
  estimatedProfit: number;
  isFeeEligible: boolean;
  totalItems: number;
}

export function calculateTransactionTotals(
  items: Pick<CartItem, 'price' | 'qty' | 'costPrice'>[],
  rawDiscount: number = 0,
): CalculatedTotals {
  let grossSubtotal = 0;
  let totalCost = 0;
  let totalItems = 0;

  for (const item of items) {
    const qty = Math.max(0, Math.round(item.qty));
    const price = roundRupiah(item.price);
    const cost = roundRupiah(item.costPrice ?? 0);
    if (qty > 0) {
      grossSubtotal += price * qty;
      totalCost += cost * qty;
      totalItems += qty;
    }
  }

  const discountAmount = Math.min(grossSubtotal, roundRupiah(rawDiscount));
  const subtotal = Math.max(0, grossSubtotal - discountAmount);
  const platformFee = calculatePlatformFee(subtotal);
  const buyerTotal = subtotal + platformFee;
  const estimatedProfit = Math.max(0, subtotal - totalCost);

  return {
    grossSubtotal,
    discountAmount,
    subtotal,
    platformFee,
    buyerTotal,
    storeNetRevenue: subtotal,
    estimatedProfit,
    isFeeEligible: subtotal >= PLATFORM_FEE_THRESHOLD,
    totalItems,
  };
}

export function calculateCashChange(
  buyerTotal: number,
  cashReceived: number,
): { change: number; isSufficient: boolean; shortfall: number } {
  const safeTotal = roundRupiah(buyerTotal);
  const safeCash = roundRupiah(cashReceived);
  if (safeCash >= safeTotal) {
    return {
      change: safeCash - safeTotal,
      isSufficient: true,
      shortfall: 0,
    };
  }
  return {
    change: 0,
    isSufficient: false,
    shortfall: safeTotal - safeCash,
  };
}

export function formatIndonesianDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  const pad = (n: number) => n.toString().padStart(2, '0');
  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  const year = date.getFullYear();
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

export function getLocalIsoDate(dateInput: Date | string = new Date()): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function normalizeWhatsAppPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

export function buildWhatsAppReceiptMessage(params: {
  storeName: string;
  storeAddress?: string;
  transaction: Transaction;
}): string {
  const { storeName, storeAddress, transaction } = params;
  const lines: string[] = [];
  lines.push(`*${storeName}*`);
  if (storeAddress) {
    lines.push(storeAddress);
  }
  lines.push(`No: ${transaction.receiptNumber}`);
  lines.push(`Waktu: ${formatIndonesianDateTime(transaction.createdAt)}`);
  lines.push(`Kasir: ${transaction.cashierName}`);
  if (transaction.customerLabel) {
    lines.push(`Pelanggan/Meja: ${transaction.customerLabel}`);
  }
  if (transaction.orderNote) {
    lines.push(`Catatan: ${transaction.orderNote}`);
  }
  lines.push('------------------------------');
  for (const item of transaction.items) {
    lines.push(
      `${item.name} (${item.qty} x ${formatRupiah(item.price)}) = ${formatRupiah(item.lineTotal)}`,
    );
  }
  lines.push('------------------------------');
  if (transaction.discountAmount && transaction.discountAmount > 0) {
    lines.push(
      `Total Item: ${formatRupiah(transaction.grossSubtotal ?? transaction.subtotal + transaction.discountAmount)}`,
    );
    lines.push(`Diskon: -${formatRupiah(transaction.discountAmount)}`);
  }
  lines.push(`Subtotal: ${formatRupiah(transaction.subtotal)}`);
  if (
    transaction.subtotal >= PLATFORM_FEE_THRESHOLD &&
    transaction.platformFee > 0
  ) {
    lines.push(`Biaya Layanan: ${formatRupiah(transaction.platformFee)}`);
  }
  lines.push(`*Total Bayar: ${formatRupiah(transaction.buyerTotal)}*`);
  lines.push(`Pembayaran: ${transaction.paymentMethod}`);
  if (transaction.paymentMethod === 'Tunai') {
    lines.push(`Tunai: ${formatRupiah(transaction.cashReceived)}`);
    lines.push(`Kembali: ${formatRupiah(transaction.cashChange)}`);
  }
  lines.push('');
  lines.push('Terima kasih atas kunjungan Anda!');
  lines.push('Struk Digital · Kasir Simpel');
  return lines.join('\n');
}

export function buildWhatsAppReceiptUrl(params: {
  storeName: string;
  storeAddress?: string;
  customerPhone?: string;
  transaction: Transaction;
}): string {
  const message = buildWhatsAppReceiptMessage({
    storeName: params.storeName,
    storeAddress: params.storeAddress,
    transaction: params.transaction,
  });
  const encoded = encodeURIComponent(message);
  const phone = params.customerPhone
    ? normalizeWhatsAppPhone(params.customerPhone)
    : '';
  if (phone) {
    return `https://wa.me/${phone}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

export function isSafeMediaUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/src/assets/')) return true;
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/.test(
      trimmed,
    )
  ) {
    return trimmed.length <= 1_500_000;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function filterTransactionsByPeriod(
  transactions: Transaction[],
  period: 'today' | '7d' | 'month' | 'all',
  nowDate: Date = new Date(),
): Transaction[] {
  if (period === 'all') return transactions;
  const todayStr = getLocalIsoDate(nowDate);
  if (period === 'today') {
    return transactions.filter((t) => getLocalIsoDate(t.createdAt) === todayStr);
  }
  if (period === '7d') {
    const cutoff = nowDate.getTime() - 7 * 24 * 60 * 60 * 1000;
    return transactions.filter((t) => new Date(t.createdAt).getTime() >= cutoff);
  }
  const monthPrefix = todayStr.slice(0, 7);
  return transactions.filter((t) =>
    getLocalIsoDate(t.createdAt).startsWith(monthPrefix),
  );
}

export function aggregateStoreReport(
  transactions: Transaction[],
  settlements: FeeSettlement[],
  todayLocalIsoDate: string = getLocalIsoDate(new Date()),
  expenses: StoreExpense[] = [],
): StoreReportSummary {
  let todayRevenue = 0;
  let todayTxCount = 0;
  let todayCashRevenue = 0;
  let todayQrisRevenue = 0;
  let todayExpenses = 0;
  let totalRevenue = 0;
  let totalCashRevenue = 0;
  let totalQrisRevenue = 0;
  let totalExpenses = 0;
  let totalEstimatedProfit = 0;
  let feeEligibleTxCount = 0;
  let totalFeeAccrued = 0;

  const menuMap = new Map<
    string,
    { productId: string; name: string; qtySold: number; revenue: number }
  >();

  for (const tx of transactions) {
    totalRevenue += tx.storeNetRevenue;
    if (tx.paymentMethod === 'Tunai') {
      totalCashRevenue += tx.storeNetRevenue;
    } else {
      totalQrisRevenue += tx.storeNetRevenue;
    }

    const txCost = tx.items.reduce(
      (sum, item) => sum + roundRupiah(item.costPrice ?? 0) * item.qty,
      0,
    );
    totalEstimatedProfit +=
      tx.estimatedProfit !== undefined
        ? tx.estimatedProfit
        : Math.max(0, tx.storeNetRevenue - txCost);

    if (tx.isFeeEligible) {
      feeEligibleTxCount += 1;
      totalFeeAccrued += tx.platformFee;
    }

    if (getLocalIsoDate(tx.createdAt) === todayLocalIsoDate) {
      todayRevenue += tx.storeNetRevenue;
      todayTxCount += 1;
      if (tx.paymentMethod === 'Tunai') {
        todayCashRevenue += tx.storeNetRevenue;
      } else {
        todayQrisRevenue += tx.storeNetRevenue;
      }
    }

    for (const item of tx.items) {
      const existing = menuMap.get(item.productId);
      if (existing) {
        existing.qtySold += item.qty;
        existing.revenue += item.lineTotal;
      } else {
        menuMap.set(item.productId, {
          productId: item.productId,
          name: item.name,
          qtySold: item.qty,
          revenue: item.lineTotal,
        });
      }
    }
  }

  for (const expense of expenses) {
    const amount = roundRupiah(expense.amount);
    totalExpenses += amount;
    if (getLocalIsoDate(expense.createdAt) === todayLocalIsoDate) {
      todayExpenses += amount;
    }
  }

  let totalFeeSettled = 0;
  let pendingSettlementAmount = 0;

  for (const settlement of settlements) {
    if (settlement.status === 'Terverifikasi') {
      totalFeeSettled += settlement.amount;
    } else {
      pendingSettlementAmount += settlement.amount;
    }
  }

  const unpaidFeeBalance = Math.max(0, totalFeeAccrued - totalFeeSettled);

  const topMenuItems = Array.from(menuMap.values())
    .sort((a, b) => b.qtySold - a.qtySold || b.revenue - a.revenue)
    .slice(0, 5);

  return {
    todayRevenue,
    todayTxCount,
    todayCashRevenue,
    todayQrisRevenue,
    todayExpenses,
    totalRevenue,
    totalTxCount: transactions.length,
    totalCashRevenue,
    totalQrisRevenue,
    totalExpenses,
    totalEstimatedProfit,
    feeEligibleTxCount,
    totalFeeAccrued,
    totalFeeSettled,
    pendingSettlementAmount,
    unpaidFeeBalance,
    topMenuItems,
  };
}

export function buildTransactionsCsv(transactions: Transaction[]): string {
  const escape = (val: string | number | undefined) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'No Struk',
    'Waktu',
    'Kasir',
    'Pelanggan/Meja',
    'Item',
    'Diskon',
    'Omzet Warung',
    'Biaya Layanan',
    'Total Pembeli',
    'Metode',
  ];

  const rows = transactions.map((t) => [
    escape(t.receiptNumber),
    escape(formatIndonesianDateTime(t.createdAt)),
    escape(t.cashierName),
    escape(t.customerLabel || '-'),
    escape(t.items.map((i) => `${i.qty}x ${i.name}`).join('; ')),
    escape(t.discountAmount || 0),
    escape(t.storeNetRevenue),
    escape(t.platformFee),
    escape(t.buyerTotal),
    escape(t.paymentMethod),
  ]);

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

function randomHexTag(length: number): string {
  const globalCrypto =
    typeof globalThis !== 'undefined'
      ? (globalThis as { crypto?: Crypto }).crypto
      : undefined;
  if (globalCrypto && typeof globalCrypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(Math.ceil(length / 2));
    globalCrypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, length)
      .toUpperCase();
  }
  return Math.random()
    .toString(16)
    .slice(2, 2 + length)
    .padEnd(length, '0')
    .toUpperCase();
}

export function getTenantShortCode(tenantId: string): string {
  const cleaned = (tenantId || '')
    .replace(/^store-/, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  if (!cleaned) return 'W000';
  return cleaned.slice(0, 4).padEnd(4, 'X');
}

export function generateUniqueReceiptNumber(
  tenantId: string,
  seq: number,
  nowDate: Date = new Date(),
  uniqueSuffix?: string,
): string {
  const tenantCode = getTenantShortCode(tenantId);
  const pad = (n: number, size: number) =>
    Math.max(0, Math.floor(n)).toString().padStart(size, '0');
  const yy = pad(nowDate.getFullYear() % 100, 2);
  const mm = pad(nowDate.getMonth() + 1, 2);
  const dd = pad(nowDate.getDate(), 2);
  const seqStr = pad(seq, 4);
  const tag = (uniqueSuffix || randomHexTag(4))
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4)
    .padEnd(4, '0');
  return `KS-${tenantCode}-${yy}${mm}${dd}-${seqStr}-${tag}`;
}

export function generateIdempotencyKey(tenantId: string): string {
  const tenantCode = getTenantShortCode(tenantId);
  const globalCrypto =
    typeof globalThis !== 'undefined'
      ? (globalThis as { crypto?: Crypto }).crypto
      : undefined;
  const uid =
    globalCrypto && typeof globalCrypto.randomUUID === 'function'
      ? globalCrypto.randomUUID()
      : `${Date.now().toString(36)}-${randomHexTag(12)}`;
  return `idk-${tenantCode}-${uid}`;
}

export function paginateItems<T>(
  items: T[],
  rawPage: number = 1,
  rawPageSize: number = 20,
): PaginatedResult<T> {
  const pageSize = Math.max(1, Math.min(200, Math.floor(rawPageSize || 20)));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(totalPages, Math.floor(rawPage || 1)));
  const start = (page - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    total,
    page,
    pageSize,
    totalPages,
  };
}

export function filterAndPaginateTransactions(
  transactions: Transaction[],
  options: {
    period?: 'today' | '7d' | 'month' | 'all';
    search?: string;
    page?: number;
    pageSize?: number;
    nowDate?: Date;
  } = {},
): PaginatedResult<Transaction> {
  const period = options.period ?? 'all';
  const periodFiltered = filterTransactionsByPeriod(
    transactions,
    period,
    options.nowDate ?? new Date(),
  );
  const q = (options.search || '').trim().toLowerCase();
  const searched = !q
    ? periodFiltered
    : periodFiltered.filter(
        (tx) =>
          tx.receiptNumber.toLowerCase().includes(q) ||
          tx.cashierName.toLowerCase().includes(q) ||
          (tx.customerLabel || '').toLowerCase().includes(q) ||
          tx.items.some((item) => item.name.toLowerCase().includes(q)),
      );
  return paginateItems(searched, options.page ?? 1, options.pageSize ?? 20);
}

export function filterAndPaginateAdminStores(
  stores: SuperAdminStoreRow[],
  options: {
    search?: string;
    statusFilter?: AdminStoreStatusFilter;
    page?: number;
    pageSize?: number;
  } = {},
): PaginatedResult<SuperAdminStoreRow> {
  const q = (options.search || '').trim().toLowerCase();
  const statusFilter = options.statusFilter ?? 'all';

  const filtered = stores.filter((row) => {
    const matchesSearch =
      !q ||
      row.store.name.toLowerCase().includes(q) ||
      row.ownerName.toLowerCase().includes(q) ||
      row.ownerEmail.toLowerCase().includes(q) ||
      row.store.address.toLowerCase().includes(q) ||
      row.store.id.toLowerCase().includes(q);

    if (!matchesSearch) return false;
    if (statusFilter === 'active_tx') return row.txCount > 0;
    if (statusFilter === 'has_outstanding') return row.unpaidFeeBalance > 0;
    if (statusFilter === 'auto_settled') {
      return row.totalFeeSettled > 0 && row.unpaidFeeBalance === 0;
    }
    return true;
  });

  return paginateItems(filtered, options.page ?? 1, options.pageSize ?? 10);
}

