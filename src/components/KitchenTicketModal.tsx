import React from 'react';
import { Printer, X, ClipboardList } from 'lucide-react';
import { formatIndonesianDateTime } from '../utils/posLogic';
import { triggerPrintTarget } from '../utils/printTarget';

export interface KitchenTicketData {
  storeName: string;
  cashierName: string;
  customerLabel?: string;
  orderNote?: string;
  receiptNumber?: string;
  createdAt: string;
  items: Array<{
    name: string;
    qty: number;
  }>;
}

interface KitchenTicketModalProps {
  ticket: KitchenTicketData;
  onClose: () => void;
}

export const KitchenTicketModal: React.FC<KitchenTicketModalProps> = ({
  ticket,
  onClose,
}) => {
  const totalPortions = ticket.items.reduce((sum, item) => sum + item.qty, 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kitchen-ticket-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md overflow-hidden shadow-xl my-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <ClipboardList className="w-5 h-5 text-emerald-700 shrink-0" />
            <h2
              id="kitchen-ticket-title"
              className="text-base font-bold text-slate-900"
            >
              Print Pesanan / Tiket Dapur
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup tiket pesanan"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* 58mm Thermal Kitchen Slip Preview */}
          <div
            id="thermal-kitchen-print"
            className="mx-auto max-w-[290px] bg-slate-50 border border-slate-200 rounded-xl p-4 font-mono text-xs text-slate-900 space-y-3"
          >
            <div className="text-center pb-2 border-b-2 border-dashed border-slate-400 space-y-0.5">
              <p className="text-xs font-extrabold uppercase tracking-wider">
                TIKET PESANAN DAPUR
              </p>
              <p className="text-sm font-bold uppercase">{ticket.storeName}</p>
            </div>

            <div className="space-y-1 text-[11px] pb-2 border-b border-dashed border-slate-300">
              {ticket.receiptNumber && (
                <div className="flex justify-between">
                  <span>No. Struk</span>
                  <span className="font-bold">{ticket.receiptNumber}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Waktu</span>
                <span>{formatIndonesianDateTime(ticket.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span>Kasir</span>
                <span>{ticket.cashierName}</span>
              </div>
              <div className="flex justify-between pt-1">
                <span>Meja / Pembeli</span>
                <span className="font-extrabold text-xs uppercase text-slate-950">
                  {ticket.customerLabel?.trim() || 'Pesanan Umum'}
                </span>
              </div>
            </div>

            <div className="space-y-2 pb-2 border-b-2 border-dashed border-slate-400">
              {ticket.items.map((item, idx) => (
                <div
                  key={`${item.name}-${idx}`}
                  className="flex items-start justify-between gap-2 text-sm font-extrabold text-slate-950"
                >
                  <span className="leading-snug">
                    [ ] {item.qty}x {item.name}
                  </span>
                </div>
              ))}
            </div>

            {ticket.orderNote?.trim() && (
              <div className="p-2 rounded-lg border border-slate-300 bg-white text-[11px] leading-snug">
                <p className="font-bold uppercase text-slate-700">Catatan:</p>
                <p className="font-bold text-slate-950 mt-0.5">
                  {ticket.orderNote.trim()}
                </p>
              </div>
            )}

            <div className="flex justify-between text-xs font-bold pt-1">
              <span>Total Item</span>
              <span>{totalPortions} porsi</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => triggerPrintTarget('kitchen')}
              className="flex-1 min-h-[48px] px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Cetak Tiket Pesanan (58mm)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold rounded-xl cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
