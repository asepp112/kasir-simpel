import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  Banknote,
  QrCode,
  UtensilsCrossed,
  Coffee,
  Egg,
  Package,
  X,
  ChevronUp,
  ClipboardList,
  Clock,
  CheckCircle2,
  Printer,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import type {
  CartItem,
  CheckoutPayload,
  OpenOrder,
  PaymentMethod,
  PlatformPayoutConfig,
  Product,
  ProductCategory,
  QueuedCheckoutEntry,
  Store,
  Transaction,
} from '../types';
import type { CheckoutOutcome } from '../App';
import {
  calculateCashChange,
  calculateTransactionTotals,
  DEFAULT_PLATFORM_DANA_ACCOUNT,
  formatIndonesianDateTime,
  formatRupiah,
  generateIdempotencyKey,
  isSafeMediaUrl,
  PRODUCT_CATEGORIES,
  QUICK_CASH_DENOMINATIONS,
} from '../utils/posLogic';
import { formatFriendlyErrorMessage } from '../utils/errorMessages';
import {
  KitchenTicketModal,
  type KitchenTicketData,
} from './KitchenTicketModal';

interface PosTerminalProps {
  store: Store;
  cashierName: string;
  products: Product[];
  openOrders: OpenOrder[];
  platformPayout?: PlatformPayoutConfig;
  isOnline?: boolean;
  queuedEntries?: QueuedCheckoutEntry[];
  syncingQueue?: boolean;
  syncBannerMessage?: string;
  syncBannerTone?: 'success' | 'warning';
  onDismissSyncBanner?: () => void;
  onRetryQueue?: () => void;
  onCheckout: (
    payload: CheckoutPayload,
    preview: QueuedCheckoutEntry['preview'],
  ) => Promise<CheckoutOutcome>;
  onSaveOpenOrder: (payload: {
    id?: string;
    customerLabel: string;
    orderNote: string;
    items: Array<{ productId: string; qty: number }>;
  }) => Promise<OpenOrder>;
  onDeleteOpenOrder: (orderId: string) => Promise<void>;
  onReceiptCreated: (tx: Transaction) => void;
}

function renderNoPhotoEmblem(category: ProductCategory) {
  if (category === 'Minuman') {
    return {
      bg: 'bg-sky-50/80 border-b border-sky-100',
      icon: <Coffee className="w-7 h-7 text-sky-700" />,
      hint: 'Minuman Warung',
    };
  }
  if (category === 'Topping') {
    return {
      bg: 'bg-amber-50/80 border-b border-amber-100',
      icon: <Egg className="w-7 h-7 text-amber-700" />,
      hint: 'Tambahan / Topping',
    };
  }
  if (category === 'Rokok/Lainnya') {
    return {
      bg: 'bg-slate-100 border-b border-slate-200',
      icon: <Package className="w-7 h-7 text-slate-700" />,
      hint: 'Rokok & Eceran',
    };
  }
  return {
    bg: 'bg-emerald-50/70 border-b border-emerald-100',
    icon: <UtensilsCrossed className="w-7 h-7 text-emerald-700" />,
    hint: 'Menu Makanan',
  };
}

export const PosTerminal: React.FC<PosTerminalProps> = ({
  store,
  cashierName,
  products,
  openOrders,
  platformPayout,
  isOnline = true,
  queuedEntries = [],
  syncingQueue = false,
  syncBannerMessage = '',
  syncBannerTone = 'success',
  onDismissSyncBanner,
  onRetryQueue,
  onCheckout,
  onSaveOpenOrder,
  onDeleteOpenOrder,
  onReceiptCreated,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<
    'Semua' | ProductCategory
  >('Semua');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerLabel, setCustomerLabel] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [activeOpenOrderId, setActiveOpenOrderId] = useState<string | null>(
    null,
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Tunai');
  const [cashInput, setCashInput] = useState<string>('');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [error, setError] = useState('');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [kitchenTicket, setKitchenTicket] = useState<KitchenTicketData | null>(
    null,
  );
  const [openOrdersExpanded, setOpenOrdersExpanded] = useState(false);

  // Synchronous anti-double-submit guard + stable per-checkout idempotencyKey
  const checkoutLockRef = useRef(false);
  const checkoutIdempotencyKeyRef = useRef<string | null>(null);

  const resetIdempotencyKey = () => {
    checkoutIdempotencyKeyRef.current = null;
  };

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchesCat =
        selectedCategory === 'Semua' || p.category === selectedCategory;
      const matchesQuery = !q || p.name.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [products, searchQuery, selectedCategory]);

  const parsedDiscount = useMemo(() => {
    const digits = discountInput.replace(/\D/g, '');
    return digits ? parseInt(digits, 10) : 0;
  }, [discountInput]);

  const totals = useMemo(
    () => calculateTransactionTotals(cart, parsedDiscount),
    [cart, parsedDiscount],
  );

  const parsedCash = useMemo(() => {
    const digits = cashInput.replace(/\D/g, '');
    return digits ? parseInt(digits, 10) : 0;
  }, [cashInput]);

  const cashStatus = useMemo(
    () => calculateCashChange(totals.buyerTotal, parsedCash),
    [totals.buyerTotal, parsedCash],
  );

  const qtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) {
      map.set(item.productId, item.qty);
    }
    return map;
  }, [cart]);

  const cartSummarySnippet = useMemo(() => {
    if (cart.length === 0) return 'Ketuk menu untuk mulai';
    const first = `${cart[0].qty}x ${cart[0].name}`;
    return cart.length > 1 ? `${first} +${cart.length - 1} menu` : first;
  }, [cart]);

  const addToCart = (product: Product) => {
    if (product.outOfStock) return;
    resetIdempotencyKey();
    setError('');
    setStatusMessage('');
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === product.id);
      if (existing) {
        return prev.map((c) =>
          c.productId === product.id ? { ...c, qty: c.qty + 1 } : c,
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          price: product.price,
          costPrice: product.costPrice ?? 0,
          qty: 1,
          category: product.category,
        },
      ];
    });
  };

  const updateCartQty = (productId: string, delta: number) => {
    resetIdempotencyKey();
    setError('');
    setCart((prev) =>
      prev
        .map((item) =>
          item.productId === productId
            ? { ...item, qty: item.qty + delta }
            : item,
        )
        .filter((item) => item.qty > 0),
    );
  };

  const clearCart = () => {
    resetIdempotencyKey();
    setCart([]);
    setCustomerLabel('');
    setOrderNote('');
    setDiscountInput('');
    setActiveOpenOrderId(null);
    setCashInput('');
    setError('');
    setStatusMessage('');
  };

  const handleLoadOpenOrder = (order: OpenOrder) => {
    resetIdempotencyKey();
    setCart(
      order.items.map((item) => ({
        productId: item.productId,
        name: item.name,
        price: item.price,
        costPrice: item.costPrice ?? 0,
        qty: item.qty,
        category: item.category,
      })),
    );
    setCustomerLabel(order.customerLabel);
    setOrderNote(order.orderNote);
    setActiveOpenOrderId(order.id);
    setDiscountInput('');
    setCashInput('');
    setError('');
    setStatusMessage('');
    setOpenOrdersExpanded(false);
  };

  const handleSaveAsOpenOrder = async () => {
    if (cart.length === 0) return;
    setError('');
    setStatusMessage('');
    setSavingOrder(true);
    try {
      const saved = await onSaveOpenOrder({
        id: activeOpenOrderId ?? undefined,
        customerLabel: customerLabel.trim() || 'Meja / Pelanggan',
        orderNote: orderNote.trim(),
        items: cart.map((c) => ({ productId: c.productId, qty: c.qty })),
      });
      setCart([]);
      setCustomerLabel('');
      setOrderNote('');
      setDiscountInput('');
      setActiveOpenOrderId(null);
      setCashInput('');
      setMobileCartOpen(false);
      setStatusMessage(
        `Pesanan "${saved.customerLabel}" disimpan ke daftar Pesanan Aktif.`,
      );
    } catch (err) {
      setError(formatFriendlyErrorMessage(err, 'save'));
    } finally {
      setSavingOrder(false);
    }
  };

  const handleOpenCartKitchenTicket = () => {
    if (cart.length === 0) return;
    setKitchenTicket({
      storeName: store.name,
      cashierName,
      customerLabel: customerLabel.trim() || 'Pesanan Baru',
      orderNote: orderNote.trim(),
      createdAt: new Date().toISOString(),
      items: cart.map((c) => ({ name: c.name, qty: c.qty })),
    });
  };

  const handleCheckout = async () => {
    if (checkoutLockRef.current || submitting || cart.length === 0) return;
    setError('');
    setStatusMessage('');

    let cashReceived = totals.buyerTotal;
    if (paymentMethod === 'Tunai') {
      if (parsedCash <= 0) {
        setError('Masukkan nominal uang tunai yang diterima dari pembeli.');
        return;
      }
      if (!cashStatus.isSufficient) {
        setError(
          `Uang tunai masih kurang ${formatRupiah(cashStatus.shortfall)}.`,
        );
        return;
      }
      cashReceived = parsedCash;
    }

    // Lock synchronously immediately so double-tap never sends duplicate requests
    checkoutLockRef.current = true;
    setSubmitting(true);

    if (!checkoutIdempotencyKeyRef.current) {
      checkoutIdempotencyKeyRef.current = generateIdempotencyKey(store.id);
    }
    const idempotencyKey = checkoutIdempotencyKeyRef.current;

    const payload: CheckoutPayload = {
      items: cart.map((c) => ({ productId: c.productId, qty: c.qty })),
      paymentMethod,
      cashReceived,
      customerLabel: customerLabel.trim() || undefined,
      orderNote: orderNote.trim() || undefined,
      discountAmount: totals.discountAmount,
      openOrderId: activeOpenOrderId ?? undefined,
      idempotencyKey,
    };

    const preview: QueuedCheckoutEntry['preview'] = {
      storeName: store.name,
      cashierName,
      itemsSummary: cart.map((c) => `${c.qty}x ${c.name}`).join(', '),
      buyerTotal: totals.buyerTotal,
      storeNetRevenue: totals.storeNetRevenue,
      platformFee: totals.platformFee,
      paymentMethod,
      customerLabel: customerLabel.trim() || undefined,
    };

    try {
      const outcome = await onCheckout(payload, preview);
      clearCart();
      setMobileCartOpen(false);
      if (outcome.status === 'synced') {
        onReceiptCreated(outcome.transaction);
      } else {
        setStatusMessage(
          `Sinyal terputus/lambat: transaksi ${formatRupiah(
            outcome.entry.preview.buyerTotal,
          )} masuk antrean lokal (Menunggu Sync) dan akan dikirim otomatis tanpa duplikasi.`,
        );
      }
    } catch (err) {
      setError(formatFriendlyErrorMessage(err, 'checkout'));
    } finally {
      checkoutLockRef.current = false;
      setSubmitting(false);
    }
  };

  const renderCartBody = () => (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <ShoppingBag className="w-5 h-5 text-emerald-700 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 truncate">
              Keranjang Pesanan
            </h2>
            {activeOpenOrderId && (
              <p className="text-[11px] font-semibold text-amber-700 truncate">
                Mengedit Pesanan Aktif
              </p>
            )}
          </div>
        </div>
        {cart.length > 0 && (
          <button
            type="button"
            onClick={clearCart}
            className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Kosongkan</span>
          </button>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
        {cart.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">
              Keranjang masih kosong
            </p>
            <p className="text-xs text-slate-500 max-w-[230px] mx-auto">
              Ketuk kartu menu di sebelah kiri untuk mencatat pesanan atau muat
              dari Pesanan Aktif.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {cart.map((item) => (
              <div
                key={item.productId}
                className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {item.name}
                  </p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {formatRupiah(item.price)} x {item.qty} ={' '}
                    <span className="font-semibold text-slate-800">
                      {formatRupiah(item.price * item.qty)}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateCartQty(item.productId, -1)}
                    aria-label={`Kurangi ${item.name}`}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-7 text-center font-mono tabular-nums text-sm font-bold text-slate-900">
                    {item.qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateCartQty(item.productId, 1)}
                    aria-label={`Tambah ${item.name}`}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {cart.length > 0 && (
          <div className="space-y-4 pt-1">
            {/* Table / Customer & Kitchen Note & Discount */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="cart-customer-label"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    Meja / Nama Pembeli
                  </label>
                  <input
                    id="cart-customer-label"
                    type="text"
                    value={customerLabel}
                    onChange={(e) => setCustomerLabel(e.target.value)}
                    placeholder="Contoh: Meja 3 / Mas Andi"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="cart-discount-input"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    Diskon Warung (Rp)
                  </label>
                  <input
                    id="cart-discount-input"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    value={discountInput}
                    onChange={(e) => {
                      resetIdempotencyKey();
                      setDiscountInput(e.target.value);
                    }}
                    placeholder="0"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white font-mono tabular-nums text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="cart-order-note"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Catatan Pesanan Dapur (Opsional)
                </label>
                <input
                  id="cart-order-note"
                  type="text"
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder="Contoh: Indomie pedas, es teh sedikit es"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            {/* Totals Breakdown */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-sm">
              {totals.discountAmount > 0 && (
                <>
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>Total Harga Menu</span>
                    <span className="font-mono tabular-nums">
                      {formatRupiah(totals.grossSubtotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-emerald-700">
                    <span>Diskon Warung</span>
                    <span className="font-mono tabular-nums font-semibold">
                      -{formatRupiah(totals.discountAmount)}
                    </span>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between text-slate-700">
                <span>Subtotal Belanja</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatRupiah(totals.subtotal)}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3 text-slate-700">
                <div>
                  <p className="font-medium">Biaya Layanan Aplikasi</p>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    {totals.isFeeEligible
                      ? platformPayout?.autoDeductEnabled !== false
                        ? `Otomatis ke DANA ${platformPayout?.accountNumber || DEFAULT_PLATFORM_DANA_ACCOUNT} (ditanggung pembeli)`
                        : 'Transaksi >= Rp 20.000 (ditanggung pembeli)'
                      : 'Gratis untuk belanja < Rp 20.000'}
                  </p>
                </div>
                <span
                  className={`font-mono tabular-nums font-semibold shrink-0 ${
                    totals.platformFee > 0
                      ? 'text-slate-900'
                      : 'text-emerald-700'
                  }`}
                >
                  {totals.platformFee > 0
                    ? formatRupiah(totals.platformFee)
                    : 'Rp 0'}
                </span>
              </div>

              <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between">
                <span className="text-base font-bold text-slate-900">
                  Total Bayar Pembeli
                </span>
                <span
                  data-testid="cart-buyer-total"
                  className="font-mono tabular-nums text-xl font-extrabold text-emerald-700"
                >
                  {formatRupiah(totals.buyerTotal)}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                <span>Omzet Bersih Warung</span>
                <span className="font-mono tabular-nums font-semibold text-slate-700">
                  {formatRupiah(totals.storeNetRevenue)}
                </span>
              </div>
            </div>

            {/* Payment Method */}
            <div className="space-y-2.5">
              <p className="text-xs font-bold text-slate-700">
                Metode Pembayaran
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetIdempotencyKey();
                    setPaymentMethod('Tunai');
                    setError('');
                  }}
                  className={`min-h-[48px] px-3 py-2 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    paymentMethod === 'Tunai'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Banknote className="w-4 h-4 shrink-0" />
                  <span>Tunai</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetIdempotencyKey();
                    setPaymentMethod('QRIS');
                    setError('');
                  }}
                  className={`min-h-[48px] px-3 py-2 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    paymentMethod === 'QRIS'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <QrCode className="w-4 h-4 shrink-0" />
                  <span>QRIS Statis</span>
                </button>
              </div>
            </div>

            {paymentMethod === 'Tunai' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCashInput(String(totals.buyerTotal))}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Uang Pas ({formatRupiah(totals.buyerTotal)})
                  </button>
                  {QUICK_CASH_DENOMINATIONS.map((nominal) => (
                    <button
                      key={nominal}
                      type="button"
                      onClick={() => setCashInput(String(nominal))}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-bold font-mono tabular-nums transition-colors cursor-pointer"
                    >
                      {formatRupiah(nominal)}
                    </button>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="cash-received-input"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Uang Tunai Diterima (Rp)
                  </label>
                  <input
                    id="cash-received-input"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    value={cashInput}
                    onChange={(e) => {
                      setCashInput(e.target.value);
                      setError('');
                    }}
                    placeholder="Contoh: 50000"
                    className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white font-mono tabular-nums text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                {parsedCash > 0 && (
                  <div
                    className={`p-3 rounded-xl border text-sm flex items-center justify-between ${
                      cashStatus.isSufficient
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    <span className="font-semibold">
                      {cashStatus.isSufficient ? 'Kembalian' : 'Uang Kurang'}
                    </span>
                    <span className="font-mono tabular-nums text-base font-extrabold">
                      {formatRupiah(
                        cashStatus.isSufficient
                          ? cashStatus.change
                          : cashStatus.shortfall,
                      )}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-center space-y-3">
                <p className="text-xs font-semibold text-slate-700">
                  Tunjukkan QRIS Warung ke Pembeli
                </p>
                {store.qrisImageUrl && isSafeMediaUrl(store.qrisImageUrl) ? (
                  <img
                    src={store.qrisImageUrl}
                    alt={`QRIS ${store.name}`}
                    referrerPolicy="no-referrer"
                    className="w-44 h-44 object-contain mx-auto rounded-xl bg-white border border-slate-200 p-2"
                  />
                ) : (
                  <div className="w-44 h-44 mx-auto rounded-xl bg-white border border-slate-300 flex flex-col items-center justify-center p-4 space-y-2">
                    <QrCode className="w-16 h-16 text-slate-800" />
                    <p className="text-[11px] font-semibold text-slate-700 leading-snug">
                      QRIS {store.name}
                    </p>
                    <p className="text-[10px] text-slate-500 leading-snug">
                      Unggah gambar QRIS asli di menu Profil Warung
                    </p>
                  </div>
                )}
                <p className="text-xs text-slate-600">
                  Nominal Scan:{' '}
                  <span className="font-mono tabular-nums font-bold text-slate-900">
                    {formatRupiah(totals.buyerTotal)}
                  </span>
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {cart.length > 0 && (
        <div className="p-4 border-t border-slate-200 bg-white space-y-2.5 shrink-0">
          {error && (
            <p
              role="alert"
              className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
            >
              {error}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleOpenCartKitchenTicket}
              className="min-h-[44px] px-3 py-2 border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <ClipboardList className="w-4 h-4 shrink-0" />
              <span>Print Pesanan</span>
            </button>
            <button
              type="button"
              disabled={savingOrder}
              onClick={handleSaveAsOpenOrder}
              className="min-h-[44px] px-3 py-2 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>
                {savingOrder
                  ? 'Menyimpan...'
                  : activeOpenOrderId
                    ? 'Update Pesanan'
                    : 'Simpan (Bayar Nanti)'}
              </span>
            </button>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-600 px-1">
            <span className="truncate font-medium">
              {totals.totalItems} item · {cartSummarySnippet}
            </span>
            <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
              {totals.platformFee > 0 ? '+Fee Rp 500' : 'Fee Rp 0'}
            </span>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={handleCheckout}
            data-testid="checkout-submit-button"
            className="w-full min-h-[52px] px-5 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-base font-bold rounded-xl transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {submitting
              ? 'Memproses Pembayaran...'
              : `Bayar & Buat Struk · ${formatRupiah(totals.buyerTotal)}`}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 lg:pb-8">
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_390px] xl:grid-cols-[1fr_420px] gap-6 items-start">
        {/* Product Catalog Section */}
        <section className="space-y-4 min-w-0">
          {/* Network / Offline Queue Sync Banner */}
          {(!isOnline || queuedEntries.length > 0 || syncBannerMessage) && (
            <div
              role="status"
              data-testid="offline-sync-banner"
              className={`p-3.5 rounded-xl border text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                queuedEntries.length > 0 ||
                !isOnline ||
                syncBannerTone === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                {!isOnline ? (
                  <WifiOff className="w-4 h-4 shrink-0 text-amber-700" />
                ) : queuedEntries.length > 0 ? (
                  <Clock className="w-4 h-4 shrink-0 text-amber-700" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
                )}
                <span>
                  {queuedEntries.length > 0
                    ? `Menunggu Sync (${queuedEntries.length} transaksi tersimpan aman di perangkat)`
                    : !isOnline
                      ? 'Koneksi offline: transaksi baru akan otomatis masuk antrean lokal.'
                      : syncBannerMessage}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {queuedEntries.length > 0 && onRetryQueue && (
                  <button
                    type="button"
                    disabled={syncingQueue}
                    onClick={onRetryQueue}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {syncingQueue ? 'Menyinkronkan...' : 'Sinkronkan'}
                    </span>
                  </button>
                )}
                {queuedEntries.length === 0 &&
                  isOnline &&
                  syncBannerMessage &&
                  onDismissSyncBanner && (
                    <button
                      type="button"
                      onClick={onDismissSyncBanner}
                      className="text-xs font-bold underline cursor-pointer"
                    >
                      Tutup
                    </button>
                  )}
              </div>
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 font-medium flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{statusMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusMessage('')}
                className="text-xs font-bold text-emerald-800 underline cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          {actionError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 font-medium flex items-center justify-between gap-2"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError('')}
                className="text-xs font-bold text-red-800 underline cursor-pointer shrink-0"
              >
                Tutup
              </button>
            </div>
          )}

          {/* Open Orders / Bayar Nanti Bar */}
          {openOrders.length > 0 && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenOrdersExpanded((prev) => !prev)}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-amber-100/50 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                  <span className="text-sm font-bold text-slate-900">
                    Pesanan Aktif / Bayar Nanti ({openOrders.length})
                  </span>
                </div>
                <span className="text-xs font-semibold text-amber-800">
                  {openOrdersExpanded ? 'Sembunyikan' : 'Lihat Daftar'}
                </span>
              </button>

              {openOrdersExpanded && (
                <div className="border-t border-amber-200 bg-white divide-y divide-slate-100">
                  {openOrders.map((order) => {
                    const orderSubtotal = order.items.reduce(
                      (sum, i) => sum + i.price * i.qty,
                      0,
                    );
                    const totalQty = order.items.reduce(
                      (sum, i) => sum + i.qty,
                      0,
                    );
                    return (
                      <div
                        key={order.id}
                        className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 text-sm">
                            <span className="font-bold text-slate-900 truncate">
                              {order.customerLabel}
                            </span>
                            <span aria-hidden="true" className="text-slate-400">
                              ·
                            </span>
                            <span className="font-mono tabular-nums text-xs font-bold text-emerald-700">
                              {formatRupiah(orderSubtotal)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 truncate">
                            {totalQty} item (
                            {order.items
                              .map((i) => `${i.qty}x ${i.name}`)
                              .join(', ')}
                            )
                          </p>
                          {order.orderNote && (
                            <p className="text-[11px] text-amber-800 font-medium truncate">
                              Catatan: {order.orderNote}
                            </p>
                          )}
                          <p className="text-[10px] text-slate-400">
                            {formatIndonesianDateTime(order.updatedAt)} ·{' '}
                            {order.createdByName}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleLoadOpenOrder(order)}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                          >
                            Muat ke Kasir
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setKitchenTicket({
                                storeName: store.name,
                                cashierName: order.createdByName,
                                customerLabel: order.customerLabel,
                                orderNote: order.orderNote,
                                createdAt: order.updatedAt,
                                items: order.items.map((i) => ({
                                  name: i.name,
                                  qty: i.qty,
                                })),
                              })
                            }
                            aria-label={`Print pesanan ${order.customerLabel}`}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Print</span>
                          </button>
                          <button
                            type="button"
                            disabled={deletingOrderId === order.id}
                            onClick={async () => {
                              setActionError('');
                              setDeletingOrderId(order.id);
                              try {
                                await onDeleteOpenOrder(order.id);
                              } catch (err) {
                                setActionError(
                                  formatFriendlyErrorMessage(err, 'delete'),
                                );
                              } finally {
                                setDeletingOrderId(null);
                              }
                            }}
                            aria-label={`Hapus pesanan ${order.customerLabel}`}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-red-200 hover:bg-red-50 text-red-700 cursor-pointer disabled:opacity-60"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
            <div className="relative">
              <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Cari menu warung"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari menu warung..."
                className="w-full min-h-[48px] pl-11 pr-4 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 text-base focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div
              className="flex items-center gap-2 overflow-x-auto pb-1"
              role="tablist"
              aria-label="Filter kategori menu"
            >
              {(['Semua', ...PRODUCT_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
              <UtensilsCrossed className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-base font-bold text-slate-800">
                Menu tidak ditemukan
              </p>
              <p className="text-sm text-slate-500">
                Coba ubah kata kunci pencarian atau pilih kategori Lainnya.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-3 gap-4">
              {filteredProducts.map((product) => {
                const qtyInCart = qtyMap.get(product.id) || 0;
                const hasImage =
                  Boolean(product.imageUrl) &&
                  isSafeMediaUrl(product.imageUrl) &&
                  !brokenImages[product.id];
                const emblem = renderNoPhotoEmblem(product.category);

                return (
                  <div
                    key={product.id}
                    className={`group bg-white border rounded-2xl overflow-hidden flex flex-col transition-all ${
                      product.outOfStock
                        ? 'border-slate-200 opacity-65'
                        : qtyInCart > 0
                          ? 'border-emerald-600 ring-1 ring-emerald-600'
                          : 'border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={product.outOfStock}
                      onClick={() => addToCart(product)}
                      aria-label={
                        product.outOfStock
                          ? `${product.name} stok habis`
                          : `Tambah ${product.name} ${formatRupiah(product.price)}`
                      }
                      className={`text-left flex-1 flex flex-col focus:outline-none ${
                        product.outOfStock
                          ? 'cursor-not-allowed'
                          : 'cursor-pointer active:scale-[0.99]'
                      }`}
                    >
                      <div className="relative aspect-[4/3] w-full bg-slate-100 overflow-hidden">
                        {hasImage ? (
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages((prev) => ({
                                ...prev,
                                [product.id]: true,
                              }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div
                            className={`w-full h-full flex flex-col items-center justify-center ${emblem.bg} px-3 text-center gap-1.5`}
                          >
                            <div className="w-12 h-12 rounded-2xl bg-white/90 border border-slate-200/80 flex items-center justify-center shadow-xs">
                              {emblem.icon}
                            </div>
                            <span className="text-[11px] font-semibold text-slate-600 line-clamp-1">
                              {emblem.hint}
                            </span>
                          </div>
                        )}

                        {product.outOfStock && (
                          <div className="absolute inset-0 bg-slate-900/65 flex items-center justify-center p-2">
                            <span className="px-3 py-1 bg-white text-red-700 font-bold text-xs rounded-lg">
                              Stok Habis
                            </span>
                          </div>
                        )}

                        {qtyInCart > 0 && !product.outOfStock && (
                          <div className="absolute top-2.5 right-2.5 min-w-[30px] h-[30px] px-2 rounded-lg bg-emerald-600 text-white font-mono tabular-nums text-sm font-bold flex items-center justify-center shadow">
                            {qtyInCart}
                          </div>
                        )}
                      </div>

                      <div className="p-3.5 sm:px-4 sm:pt-3.5 sm:pb-2 space-y-1">
                        <p className="text-[11px] font-medium text-slate-500 truncate">
                          {product.category}
                        </p>
                        <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug line-clamp-2">
                          {product.name}
                        </h3>
                      </div>
                    </button>

                    <div
                      className={`px-3.5 pb-3.5 sm:px-4 sm:pb-4 pt-1 flex gap-2 ${
                        qtyInCart > 0 && !product.outOfStock
                          ? 'flex-col sm:flex-row sm:items-center sm:justify-between'
                          : 'items-center justify-between'
                      }`}
                    >
                      <span className="font-mono tabular-nums text-sm sm:text-base font-extrabold text-emerald-700 whitespace-nowrap">
                        {formatRupiah(product.price)}
                      </span>
                      {!product.outOfStock &&
                        (qtyInCart > 0 ? (
                          <div className="flex items-center justify-between sm:justify-end gap-1 shrink-0 bg-slate-50 sm:bg-transparent border border-slate-200 sm:border-0 rounded-xl p-1 sm:p-0">
                            <button
                              type="button"
                              onClick={() => updateCartQty(product.id, -1)}
                              aria-label={`Kurangi ${product.name}`}
                              className="min-w-[38px] min-h-[38px] rounded-lg sm:rounded-xl border border-slate-200 bg-white sm:bg-slate-50 hover:bg-slate-100 text-slate-800 flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="min-w-[24px] text-center font-mono tabular-nums text-xs font-bold text-slate-900">
                              {qtyInCart}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(product.id, 1)}
                              aria-label={`Tambah ${product.name}`}
                              className="min-w-[38px] min-h-[38px] rounded-lg sm:rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToCart(product)}
                            aria-label={`Tambah cepat ${product.name}`}
                            className="min-w-[40px] min-h-[40px] rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Desktop Pinned Cart */}
        <aside className="hidden lg:flex lg:flex-col sticky top-20 bg-white border border-slate-200 rounded-2xl overflow-hidden max-h-[calc(100vh-8.75rem)]">
          {renderCartBody()}
        </aside>
      </div>

      {/* Mobile Fixed Thumb-Zone Cart Bar (<= 15% viewport height) */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-2.5">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="w-full min-h-[54px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center gap-2.5 text-left min-w-0">
            <ShoppingBag className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-emerald-100 truncate">
                {totals.totalItems > 0
                  ? `${totals.totalItems} item (${cartSummarySnippet}) · ${
                      totals.platformFee > 0 ? 'Fee Rp 500' : 'Fee Rp 0'
                    }`
                  : 'Keranjang kosong · Tap menu untuk mulai'}
              </p>
              <p className="font-mono tabular-nums text-base font-extrabold leading-tight">
                {formatRupiah(totals.buyerTotal)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0">
            <span>
              {totals.totalItems > 0 ? `Keranjang (${totals.totalItems})` : 'Keranjang'}
            </span>
            <ChevronUp className="w-4 h-4" />
          </div>
        </button>
      </div>

      {/* Mobile Slide-Up Cart Sheet */}
      {mobileCartOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="Keranjang belanja"
        >
          <div className="bg-white w-full rounded-t-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="pt-3 pb-1 px-5 flex items-center justify-between shrink-0">
              <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto" />
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                aria-label="Tutup keranjang"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {renderCartBody()}
            </div>
          </div>
        </div>
      )}

      {/* Kitchen Ticket Print Preview Modal */}
      {kitchenTicket && (
        <KitchenTicketModal
          ticket={kitchenTicket}
          onClose={() => setKitchenTicket(null)}
        />
      )}
    </div>
  );
};
