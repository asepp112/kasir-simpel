import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateStoreReport,
  buildAutoDanaSettlement,
  buildTransactionsCsv,
  buildWhatsAppReceiptMessage,
  buildWhatsAppReceiptUrl,
  calculateCashChange,
  calculatePlatformFee,
  calculateTransactionTotals,
  DEFAULT_PLATFORM_DANA_ACCOUNT,
  filterTransactionsByPeriod,
  formatRupiah,
  isSafeMediaUrl,
  normalizeDanaAccount,
  normalizeWhatsAppPhone,
} from './posLogic';
import type { FeeSettlement, StoreExpense, Transaction } from '../types';
import { isViteWebSocketRejection } from './viteErrorGuard';
import {
  formatFriendlyErrorMessage,
  isLikelyTechnicalErrorMessage,
} from './errorMessages';

test('formatRupiah formats Indonesian currency without decimals', () => {
  assert.equal(formatRupiah(0), 'Rp 0');
  assert.equal(formatRupiah(500), 'Rp 500');
  assert.equal(formatRupiah(12000), 'Rp 12.000');
  assert.equal(formatRupiah(20500), 'Rp 20.500');
  assert.equal(formatRupiah(1250000), 'Rp 1.250.000');
});

test('calculatePlatformFee applies Rp 0 below Rp 20.000 and Rp 500 at or above Rp 20.000', () => {
  assert.equal(calculatePlatformFee(0), 0);
  assert.equal(calculatePlatformFee(12000), 0);
  assert.equal(calculatePlatformFee(19999), 0);
  assert.equal(calculatePlatformFee(20000), 500);
  assert.equal(calculatePlatformFee(20001), 500);
  assert.equal(calculatePlatformFee(85000), 500);
});

test('calculateTransactionTotals keeps storeNetRevenue equal to subtotal while charging buyerTotal and applying discount', () => {
  const belowThreshold = calculateTransactionTotals([
    { price: 12000, costPrice: 7000, qty: 1 },
    { price: 5000, costPrice: 2000, qty: 1 },
  ]);
  assert.equal(belowThreshold.subtotal, 17000);
  assert.equal(belowThreshold.platformFee, 0);
  assert.equal(belowThreshold.buyerTotal, 17000);
  assert.equal(belowThreshold.storeNetRevenue, 17000);
  assert.equal(belowThreshold.estimatedProfit, 8000);
  assert.equal(belowThreshold.isFeeEligible, false);
  assert.equal(belowThreshold.totalItems, 2);

  const atThreshold = calculateTransactionTotals([
    { price: 12000, qty: 1 },
    { price: 5000, qty: 1 },
    { price: 3000, qty: 1 },
  ]);
  assert.equal(atThreshold.subtotal, 20000);
  assert.equal(atThreshold.platformFee, 500);
  assert.equal(atThreshold.buyerTotal, 20500);
  assert.equal(atThreshold.storeNetRevenue, 20000);
  assert.equal(atThreshold.isFeeEligible, true);
  assert.equal(atThreshold.totalItems, 3);

  const discountedBelow = calculateTransactionTotals(
    [{ price: 22000, qty: 1 }],
    3000,
  );
  assert.equal(discountedBelow.grossSubtotal, 22000);
  assert.equal(discountedBelow.discountAmount, 3000);
  assert.equal(discountedBelow.subtotal, 19000);
  assert.equal(discountedBelow.platformFee, 0);
  assert.equal(discountedBelow.buyerTotal, 19000);
});

test('calculateCashChange computes change and shortfall accurately', () => {
  assert.deepEqual(calculateCashChange(20500, 50000), {
    change: 29500,
    isSufficient: true,
    shortfall: 0,
  });

  assert.deepEqual(calculateCashChange(20500, 20500), {
    change: 0,
    isSufficient: true,
    shortfall: 0,
  });

  assert.deepEqual(calculateCashChange(20500, 20000), {
    change: 0,
    isSufficient: false,
    shortfall: 500,
  });
});

test('normalizeWhatsAppPhone and buildWhatsAppReceiptUrl produce valid wa.me links', () => {
  assert.equal(normalizeWhatsAppPhone('0812-3456-7890'), '6281234567890');
  assert.equal(normalizeWhatsAppPhone('+62 811 2233 44'), '62811223344');

  const tx: Transaction = {
    id: 'tx-1',
    receiptNumber: 'KW-001',
    storeId: 'store-1',
    storeName: 'Warmindo Mas Budi',
    cashierId: 'user-1',
    cashierName: 'Budi',
    customerLabel: 'Meja 3',
    orderNote: 'Pedas sedang',
    items: [
      {
        productId: 'p1',
        name: 'Indomie Goreng',
        price: 12000,
        qty: 2,
        lineTotal: 24000,
      },
    ],
    subtotal: 24000,
    platformFee: 500,
    buyerTotal: 24500,
    storeNetRevenue: 24000,
    paymentMethod: 'Tunai',
    cashReceived: 50000,
    cashChange: 25500,
    isFeeEligible: true,
    createdAt: '2026-11-24T10:15:00.000Z',
  };

  const url = buildWhatsAppReceiptUrl({
    storeName: 'Warmindo Mas Budi',
    customerPhone: '08123456789',
    transaction: tx,
  });
  const decoded = decodeURIComponent(url);
  assert.ok(url.startsWith('https://wa.me/628123456789?text='));
  assert.ok(decoded.includes('Biaya Layanan: Rp 500'));
  assert.ok(decoded.includes('Total Bayar: Rp 24.500'));
  assert.ok(decoded.includes('Tunai: Rp 50.000'));
  assert.ok(decoded.includes('Kembali: Rp 25.500'));
  assert.ok(decoded.includes('Pelanggan/Meja: Meja 3'));
  assert.ok(decoded.includes('Struk Digital · Kasir Simpel'));
  assert.equal(decoded.includes('081226364620'), false);
  assert.equal(decoded.includes('DANA'), false);

  const smallTx: Transaction = {
    ...tx,
    id: 'tx-2',
    receiptNumber: 'KW-002',
    items: [
      {
        productId: 'p2',
        name: 'Indomie Rebus Telur',
        price: 15000,
        qty: 1,
        lineTotal: 15000,
      },
    ],
    subtotal: 15000,
    platformFee: 0,
    buyerTotal: 15000,
    storeNetRevenue: 15000,
    cashReceived: 20000,
    cashChange: 5000,
    isFeeEligible: false,
  };
  const smallMessage = buildWhatsAppReceiptMessage({
    storeName: 'Warmindo Mas Budi',
    transaction: smallTx,
  });
  assert.equal(smallMessage.includes('Biaya Layanan'), false);
  assert.ok(
    smallMessage.includes(
      'Subtotal: Rp 15.000\n*Total Bayar: Rp 15.000*\nPembayaran: Tunai\nTunai: Rp 20.000\nKembali: Rp 5.000',
    ),
  );
  assert.equal(smallMessage.includes('081226364620'), false);
  assert.equal(smallMessage.includes('DANA'), false);
});

test('isSafeMediaUrl blocks javascript: and allows safe asset paths and image data URLs', () => {
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('/src/assets/images/indomie.jpg'), true);
  assert.equal(isSafeMediaUrl('https://example.com/qris.png'), true);
  assert.equal(isSafeMediaUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeMediaUrl('data:text/html;base64,PHNjcmlwdD4='), false);
});

test('aggregateStoreReport computes today revenue, cash vs QRIS, expenses, top menu, and unpaid fee balance', () => {
  const transactions: Transaction[] = [
    {
      id: 't1',
      receiptNumber: 'KW-1',
      storeId: 's1',
      storeName: 'Warung Test',
      cashierId: 'u1',
      cashierName: 'Ani',
      items: [
        {
          productId: 'p1',
          name: 'Indomie Goreng',
          price: 12000,
          costPrice: 7000,
          qty: 2,
          lineTotal: 24000,
        },
      ],
      subtotal: 24000,
      platformFee: 500,
      buyerTotal: 24500,
      storeNetRevenue: 24000,
      paymentMethod: 'Tunai',
      cashReceived: 25000,
      cashChange: 500,
      isFeeEligible: true,
      createdAt: '2026-11-24T09:00:00.000Z',
    },
    {
      id: 't2',
      receiptNumber: 'KW-2',
      storeId: 's1',
      storeName: 'Warung Test',
      cashierId: 'u1',
      cashierName: 'Ani',
      items: [
        {
          productId: 'p2',
          name: 'Es Teh Manis',
          price: 5000,
          costPrice: 1500,
          qty: 1,
          lineTotal: 5000,
        },
      ],
      subtotal: 5000,
      platformFee: 0,
      buyerTotal: 5000,
      storeNetRevenue: 5000,
      paymentMethod: 'QRIS',
      cashReceived: 5000,
      cashChange: 0,
      isFeeEligible: false,
      createdAt: '2026-11-24T09:30:00.000Z',
    },
    {
      id: 't3',
      receiptNumber: 'KW-3',
      storeId: 's1',
      storeName: 'Warung Test',
      cashierId: 'u1',
      cashierName: 'Ani',
      items: [
        {
          productId: 'p1',
          name: 'Indomie Goreng',
          price: 12000,
          costPrice: 7000,
          qty: 2,
          lineTotal: 24000,
        },
      ],
      subtotal: 24000,
      platformFee: 500,
      buyerTotal: 24500,
      storeNetRevenue: 24000,
      paymentMethod: 'Tunai',
      cashReceived: 30000,
      cashChange: 5500,
      isFeeEligible: true,
      createdAt: '2026-11-23T12:00:00.000Z',
    },
  ];

  const settlements: FeeSettlement[] = [
    {
      id: 'set-1',
      storeId: 's1',
      storeName: 'Warung Test',
      amount: 500,
      txCountCovered: 1,
      note: 'Transfer BCA',
      status: 'Terverifikasi',
      submittedByName: 'Pemilik',
      createdAt: '2026-11-24T08:00:00.000Z',
      verifiedAt: '2026-11-24T08:05:00.000Z',
    },
  ];

  const expenses: StoreExpense[] = [
    {
      id: 'exp-1',
      storeId: 's1',
      title: 'Beli Gas LPG 3kg',
      amount: 22000,
      category: 'Operasional',
      createdByName: 'Pemilik',
      createdAt: '2026-11-24T08:30:00.000Z',
    },
  ];

  const report = aggregateStoreReport(
    transactions,
    settlements,
    '2026-11-24',
    expenses,
  );
  assert.equal(report.todayRevenue, 29000);
  assert.equal(report.todayCashRevenue, 24000);
  assert.equal(report.todayQrisRevenue, 5000);
  assert.equal(report.todayExpenses, 22000);
  assert.equal(report.todayTxCount, 2);
  assert.equal(report.totalRevenue, 53000);
  assert.equal(report.totalEstimatedProfit, 23500);
  assert.equal(report.totalTxCount, 3);
  assert.equal(report.feeEligibleTxCount, 2);
  assert.equal(report.totalFeeAccrued, 1000);
  assert.equal(report.totalFeeSettled, 500);
  assert.equal(report.unpaidFeeBalance, 500);
  assert.equal(report.topMenuItems[0].name, 'Indomie Goreng');
  assert.equal(report.topMenuItems[0].qtySold, 4);

  const todayOnly = filterTransactionsByPeriod(
    transactions,
    'today',
    new Date('2026-11-24T12:00:00.000Z'),
  );
  assert.equal(todayOnly.length, 2);

  const csv = buildTransactionsCsv(todayOnly);
  assert.ok(csv.includes('No Struk,Waktu,Kasir'));
  assert.ok(csv.includes('KW-1'));
});

test('normalizeDanaAccount and buildAutoDanaSettlement route fees automatically to DANA 081226364620', () => {
  assert.equal(DEFAULT_PLATFORM_DANA_ACCOUNT, '081226364620');
  assert.equal(normalizeDanaAccount('0812-2636-4620'), '081226364620');
  assert.equal(normalizeDanaAccount('+62 812 2636 4620'), '081226364620');
  assert.equal(normalizeDanaAccount('invalid'), '');

  const skipped = buildAutoDanaSettlement({
    id: 'set-skip',
    storeId: 's1',
    storeName: 'Warmindo Mas Budi',
    transactionId: 't-low',
    receiptNumber: 'KW-10',
    feeAmount: 0,
    submittedByName: 'Budi',
  });
  assert.equal(skipped, null);

  const autoSettle = buildAutoDanaSettlement({
    id: 'set-auto',
    storeId: 's1',
    storeName: 'Warmindo Mas Budi',
    transactionId: 't-high',
    receiptNumber: 'KW-11',
    feeAmount: 500,
    submittedByName: 'Budi',
    createdAt: '2026-11-24T12:00:00.000Z',
  });
  assert.ok(autoSettle);
  assert.equal(autoSettle.amount, 500);
  assert.equal(autoSettle.channel, 'DANA');
  assert.equal(autoSettle.targetAccount, '081226364620');
  assert.equal(autoSettle.autoDeducted, true);
  assert.equal(autoSettle.status, 'Terverifikasi');

  const highTx: Transaction = {
    id: 't-high',
    receiptNumber: 'KW-11',
    storeId: 's1',
    storeName: 'Warmindo Mas Budi',
    cashierId: 'u1',
    cashierName: 'Budi',
    items: [
      {
        productId: 'p1',
        name: 'Indomie Rebus Telur',
        price: 15000,
        qty: 2,
        lineTotal: 30000,
      },
    ],
    subtotal: 30000,
    platformFee: 500,
    buyerTotal: 30500,
    storeNetRevenue: 30000,
    paymentMethod: 'Tunai',
    cashReceived: 50000,
    cashChange: 19500,
    isFeeEligible: true,
    createdAt: '2026-11-24T12:00:00.000Z',
  };

  const report = aggregateStoreReport(
    [highTx],
    [autoSettle],
    '2026-11-24',
    [],
  );
  assert.equal(report.totalFeeAccrued, 500);
  assert.equal(report.totalFeeSettled, 500);
  assert.equal(report.unpaidFeeBalance, 0);
});

import {
  filterAndPaginateAdminStores,
  filterAndPaginateTransactions,
  generateIdempotencyKey,
  generateUniqueReceiptNumber,
} from './posLogic';
import type { SuperAdminStoreRow } from '../types';

test('generateUniqueReceiptNumber and generateIdempotencyKey produce unique tenant-tagged identifiers', () => {
  const r1 = generateUniqueReceiptNumber(
    'store-warmindo-budi',
    1,
    new Date('2026-12-01T10:00:00Z'),
    'A1B2',
  );
  const r2 = generateUniqueReceiptNumber(
    'store-warung-siti',
    1,
    new Date('2026-12-01T10:00:00Z'),
    'A1B2',
  );
  assert.notEqual(r1, r2);
  assert.ok(r1.startsWith('KS-WARM-261201-0001-A1B2'));

  const keys = new Set<string>();
  for (let i = 0; i < 200; i += 1) {
    keys.add(generateIdempotencyKey('store-warmindo-budi'));
  }
  assert.equal(keys.size, 200);
});

test('filterAndPaginateTransactions and filterAndPaginateAdminStores support search, status filters, and paging', () => {
  const txs: Transaction[] = Array.from({ length: 25 }, (_, i) => ({
    id: `tx-${i + 1}`,
    receiptNumber: `KS-WARM-261201-${String(i + 1).padStart(4, '0')}-ABCD`,
    storeId: 'store-1',
    storeName: 'Warmindo Mas Budi',
    cashierId: 'u1',
    cashierName: i % 2 === 0 ? 'Budi' : 'Rina',
    items: [
      {
        productId: 'p1',
        name: 'Indomie Goreng',
        price: 12000,
        qty: 2,
        lineTotal: 24000,
      },
    ],
    subtotal: 24000,
    platformFee: 500,
    buyerTotal: 24500,
    storeNetRevenue: 24000,
    paymentMethod: 'Tunai',
    cashReceived: 25000,
    cashChange: 500,
    isFeeEligible: true,
    createdAt: '2026-12-01T10:00:00.000Z',
  }));

  const page1 = filterAndPaginateTransactions(txs, {
    period: 'all',
    search: 'Rina',
    page: 1,
    pageSize: 5,
  });
  assert.equal(page1.total, 12);
  assert.equal(page1.totalPages, 3);
  assert.equal(page1.items.length, 5);

  const stores: SuperAdminStoreRow[] = [
    {
      store: {
        id: 's1',
        tenantId: 's1',
        name: 'Warmindo A',
        address: 'Sleman',
        whatsapp: '081',
        qrisImageUrl: '',
        ownerId: 'o1',
        createdAt: '2026-12-01T00:00:00Z',
      },
      ownerName: 'Andi',
      ownerEmail: 'andi@example.com',
      txCount: 10,
      feeEligibleTxCount: 5,
      totalGrossSales: 150000,
      totalFeeAccrued: 2500,
      totalFeeSettled: 2500,
      unpaidFeeBalance: 0,
      productCount: 7,
    },
    {
      store: {
        id: 's2',
        tenantId: 's2',
        name: 'Warung B',
        address: 'Depok',
        whatsapp: '082',
        qrisImageUrl: '',
        ownerId: 'o2',
        createdAt: '2026-12-01T00:00:00Z',
      },
      ownerName: 'Siti',
      ownerEmail: 'siti@example.com',
      txCount: 3,
      feeEligibleTxCount: 2,
      totalGrossSales: 50000,
      totalFeeAccrued: 1000,
      totalFeeSettled: 0,
      unpaidFeeBalance: 1000,
      productCount: 5,
    },
  ];

  const outstanding = filterAndPaginateAdminStores(stores, {
    statusFilter: 'has_outstanding',
  });
  assert.equal(outstanding.total, 1);
  assert.equal(outstanding.items[0].store.id, 's2');

  const settled = filterAndPaginateAdminStores(stores, {
    statusFilter: 'auto_settled',
    search: 'Warmindo',
  });
  assert.equal(settled.total, 1);
  assert.equal(settled.items[0].store.id, 's1');
});

test('isViteWebSocketRejection catches Vite HMR WebSocket failures without suppressing app errors', () => {
  assert.equal(
    isViteWebSocketRejection(new Error('WebSocket closed without opened.')),
    true,
  );
  assert.equal(
    isViteWebSocketRejection('[vite] failed to connect to websocket'),
    true,
  );
  assert.equal(
    isViteWebSocketRejection('[vite] server connection lost. Polling for restart...'),
    true,
  );
  assert.equal(
    isViteWebSocketRejection(
      new Error('WebSocket handshake failed'),
      'https://example.com/@vite/client',
    ),
    true,
  );
  assert.equal(
    isViteWebSocketRejection({
      type: 'error',
      target: {
        url: 'wss://preview.example.com/?token=abc123',
        constructor: { name: 'WebSocket' },
      },
    }),
    true,
  );
  assert.equal(
    isViteWebSocketRejection(new Error('Uang tunai masih kurang Rp 500')),
    false,
  );
  assert.equal(
    isViteWebSocketRejection(new TypeError('Cannot read properties of undefined')),
    false,
  );
});

test('formatFriendlyErrorMessage converts technical errors to clear Indonesian cashier messages while keeping validation messages', () => {
  assert.equal(isLikelyTechnicalErrorMessage('Failed to fetch'), true);
  assert.equal(
    isLikelyTechnicalErrorMessage('Unexpected token < in JSON at position 0'),
    true,
  );
  assert.equal(
    isLikelyTechnicalErrorMessage('Uang tunai masih kurang Rp 500.'),
    false,
  );

  const checkoutNetMsg = formatFriendlyErrorMessage(
    new TypeError('Failed to fetch'),
    'checkout',
  );
  assert.ok(checkoutNetMsg.includes('antrean lokal'));
  assert.ok(!checkoutNetMsg.includes('TypeError'));
  assert.ok(!checkoutNetMsg.includes('Failed to fetch'));

  const deleteTechMsg = formatFriendlyErrorMessage(
    new Error('SyntaxError: Unexpected token < in JSON\n  at parse (<anonymous>)'),
    'delete',
  );
  assert.ok(deleteTechMsg.includes('belum dapat dihapus'));
  assert.ok(!deleteTechMsg.includes('SyntaxError'));
  assert.ok(!deleteTechMsg.includes('at parse'));

  const syncProxyMsg = formatFriendlyErrorMessage(
    { status: 502, isNetworkError: true, message: 'Permintaan gagal (502)' },
    'sync',
  );
  assert.ok(syncProxyMsg.includes('antrean lokal'));
  assert.ok(!syncProxyMsg.includes('502'));

  assert.equal(
    formatFriendlyErrorMessage(
      new Error('Uang tunai masih kurang Rp 500.'),
      'checkout',
    ),
    'Uang tunai masih kurang Rp 500.',
  );
});


