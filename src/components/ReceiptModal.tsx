import React, { useState } from 'react';
import {
  Printer,
  MessageCircle,
  X,
  CheckCircle2,
  ClipboardList,
} from 'lucide-react';
import type { Store, Transaction } from '../types';
import {
  buildWhatsAppReceiptUrl,
  formatIndonesianDateTime,
  formatRupiah,
  PLATFORM_FEE_THRESHOLD,
} from '../utils/posLogic';
import { triggerPrintTarget } from '../utils/printTarget';
import { KitchenTicketModal } from './KitchenTicketModal';

interface ReceiptModalProps {
  transaction: Transaction;
  store: Store;
  isReprint?: boolean;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  transaction,
  store,
  isReprint = false,
  onClose,
}) => {
  const [customerPhone, setCustomerPhone] = useState('');
  const [kitchenTicketOpen, setKitchenTicketOpen] = useState(false);

  const showServiceFee =
    transaction.subtotal >= PLATFORM_FEE_THRESHOLD &&
    transaction.platformFee > 0;
  const displayTotal = showServiceFee
    ? transaction.buyerTotal
    : transaction.subtotal;

  const waUrl = buildWhatsAppReceiptUrl({
    storeName: store.name,
    storeAddress: store.address,
    customerPhone,
    transaction,
  });

  if (kitchenTicketOpen) {
    return (
      <KitchenTicketModal
        ticket={{
          storeName: store.name,
          cashierName: transaction.cashierName,
          customerLabel: transaction.customerLabel,
          orderNote: transaction.orderNote,
          receiptNumber: transaction.receiptNumber,
          createdAt: transaction.createdAt,
          items: transaction.items.map((item) => ({
            name: item.name,
            qty: item.qty,
          })),
        }}
        onClose={() => setKitchenTicketOpen(false)}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md overflow-hidden shadow-xl my-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <h2
              id="receipt-modal-title"
              className="text-base font-bold text-slate-900"
            >
              {isReprint ? 'Detail & Cetak Ulang Struk' : 'Transaksi Berhasil'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup struk"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Thermal 58mm Preview Surface (~32 char width) */}
          <div
            id="thermal-receipt-print"
            data-testid="thermal-receipt-preview"
            className="mx-auto w-[264px] max-w-full bg-slate-50 border border-slate-200 rounded-xl p-3.5 font-mono text-[11px] leading-[1.4] text-slate-900 space-y-2.5 overflow-hidden"
          >
            <div className="text-center space-y-0.5 pb-2 border-b border-dashed border-slate-300">
              <p className="text-[13px] font-bold uppercase tracking-wide break-words">
                {store.name}
              </p>
              {store.address && (
                <p className="text-[10px] text-slate-600 leading-snug break-words">
                  {store.address}
                </p>
              )}
              {store.whatsapp && (
                <p className="text-[10px] text-slate-600">
                  WA: {store.whatsapp}
                </p>
              )}
            </div>

            <div className="space-y-0.5 text-[10.5px] text-slate-700 pb-2 border-b border-dashed border-slate-300">
              <div className="flex justify-between items-start gap-2">
                <span className="shrink-0">No. Struk</span>
                <span className="font-semibold text-slate-900 text-right break-all">
                  {transaction.receiptNumber}
                </span>
              </div>
              <div className="flex justify-between items-start gap-2">
                <span className="shrink-0">Waktu</span>
                <span className="text-right tabular-nums">
                  {formatIndonesianDateTime(transaction.createdAt)}
                </span>
              </div>
              <div className="flex justify-between items-start gap-2">
                <span className="shrink-0">Kasir</span>
                <span className="text-right break-words min-w-0">
                  {transaction.cashierName}
                </span>
              </div>
              {transaction.customerLabel && (
                <div className="flex justify-between items-start gap-2">
                  <span className="shrink-0">Meja/Pembeli</span>
                  <span className="font-semibold text-slate-900 text-right break-words min-w-0">
                    {transaction.customerLabel}
                  </span>
                </div>
              )}
              {transaction.orderNote && (
                <div className="pt-1 text-[10px] text-slate-600 break-words">
                  Catatan: {transaction.orderNote}
                </div>
              )}
            </div>

            <div className="space-y-1.5 pb-2 border-b border-dashed border-slate-300">
              {transaction.items.map((item, idx) => (
                <div key={`${item.productId}-${idx}`} className="space-y-0.5">
                  <p className="font-semibold text-slate-900 break-words">
                    {item.name}
                  </p>
                  <div className="flex justify-between items-baseline gap-2 text-[10.5px] text-slate-700 tabular-nums">
                    <span className="shrink-0">
                      {item.qty} x {formatRupiah(item.price)}
                    </span>
                    <span className="font-medium text-slate-900 text-right whitespace-nowrap">
                      {formatRupiah(item.lineTotal)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1 tabular-nums text-[11px]">
              {transaction.discountAmount && transaction.discountAmount > 0 ? (
                <>
                  <div className="flex justify-between items-baseline gap-2 text-slate-700">
                    <span className="shrink-0">Total Item</span>
                    <span className="text-right whitespace-nowrap">
                      {formatRupiah(
                        transaction.grossSubtotal ??
                          transaction.subtotal + transaction.discountAmount,
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline gap-2 text-emerald-700">
                    <span className="shrink-0">Diskon</span>
                    <span className="text-right whitespace-nowrap">
                      -{formatRupiah(transaction.discountAmount)}
                    </span>
                  </div>
                </>
              ) : null}

              <div className="flex justify-between items-baseline gap-2 text-slate-700">
                <span className="shrink-0">Subtotal</span>
                <span className="text-right whitespace-nowrap">
                  {formatRupiah(transaction.subtotal)}
                </span>
              </div>

              {showServiceFee && (
                <div
                  data-testid="receipt-service-fee-row"
                  className="flex justify-between items-baseline gap-2 text-slate-700"
                >
                  <span className="shrink-0">Biaya Layanan</span>
                  <span className="text-right whitespace-nowrap">
                    {formatRupiah(transaction.platformFee)}
                  </span>
                </div>
              )}

              <div className="flex justify-between items-baseline gap-2 text-[13px] font-bold text-slate-900 pt-1.5 border-t border-dashed border-slate-300">
                <span className="shrink-0">TOTAL BAYAR</span>
                <span className="text-right whitespace-nowrap">
                  {formatRupiah(displayTotal)}
                </span>
              </div>

              <div className="flex justify-between items-baseline gap-2 text-slate-700 pt-1">
                <span className="shrink-0">Pembayaran</span>
                <span className="text-right whitespace-nowrap">
                  {transaction.paymentMethod}
                </span>
              </div>
              {transaction.paymentMethod === 'Tunai' && (
                <>
                  <div className="flex justify-between items-baseline gap-2 text-slate-700">
                    <span className="shrink-0">Tunai</span>
                    <span className="text-right whitespace-nowrap">
                      {formatRupiah(transaction.cashReceived)}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline gap-2 font-semibold text-slate-900">
                    <span className="shrink-0">Kembali</span>
                    <span className="text-right whitespace-nowrap">
                      {formatRupiah(transaction.cashChange)}
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="text-center pt-2 border-t border-dashed border-slate-300 text-[10px] text-slate-600 space-y-0.5">
              <p>Terima kasih atas kunjungan Anda!</p>
              <p>Struk Digital · Kasir Simpel</p>
            </div>
          </div>

          {/* WhatsApp Target Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="wa-customer-phone"
              className="block text-xs font-semibold text-slate-700"
            >
              Nomor WhatsApp Pembeli (Opsional)
            </label>
            <input
              id="wa-customer-phone"
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="081234567890 (kosongkan untuk pilih kontak di WA)"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Kirim Struk WA</span>
            </a>
            <button
              type="button"
              onClick={() => triggerPrintTarget('receipt')}
              className="min-h-[48px] px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Cetak Struk</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setKitchenTicketOpen(true)}
            className="w-full min-h-[44px] px-4 py-2.5 border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ClipboardList className="w-4 h-4 shrink-0" />
            <span>Print Pesanan (Tiket Dapur)</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-900 text-sm font-semibold rounded-xl transition-colors cursor-pointer"
          >
            {isReprint ? 'Tutup Struk' : 'Selesai & Transaksi Baru'}
          </button>
        </div>
      </div>
    </div>
  );
};
