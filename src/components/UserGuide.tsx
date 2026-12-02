import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ShoppingBag,
  UtensilsCrossed,
  Calculator,
  Printer,
  ArrowRight,
  CheckCircle2,
  X,
} from 'lucide-react';
import {
  calculatePlatformFee,
  formatRupiah,
  PLATFORM_FEE_THRESHOLD,
} from '../utils/posLogic';

export type GuideTopic = 'all' | 'pos' | 'menu' | 'omzet' | 'printer';

interface UserGuideProps {
  isModal?: boolean;
  onClose?: () => void;
  onNavigateTab?: (tab: 'pos' | 'menu' | 'reports' | 'settings') => void;
  userRole?: 'owner' | 'cashier' | 'super_admin' | null;
}

const GUIDE_IMAGES = {
  pos: '/src/assets/images/panduan_ui_kasir_pesanan.png',
  receipt: '/src/assets/images/panduan_ui_struk_whatsapp.png',
  menu: '/src/assets/images/panduan_ui_kelola_menu.png',
  omzet: '/src/assets/images/panduan_ui_omzet_laporan.png',
  printer: '/src/assets/images/panduan_ui_profil_qris.png',
} as const;

const TOPIC_TABS: Array<{ id: GuideTopic; label: string }> = [
  { id: 'all', label: 'Semua Panduan' },
  { id: 'pos', label: 'Kasir & Print Pesanan' },
  { id: 'menu', label: 'Kelola Barang & Stok' },
  { id: 'omzet', label: 'Omzet, Laba & Fee' },
  { id: 'printer', label: 'QRIS, WA & Printer' },
];

export const UserGuide: React.FC<UserGuideProps> = ({
  isModal = false,
  onClose,
  onNavigateTab,
  userRole = null,
}) => {
  const [topic, setTopic] = useState<GuideTopic>('all');
  const [simSubtotalInput, setSimSubtotalInput] = useState('25000');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const simSubtotal = useMemo(() => {
    const digits = simSubtotalInput.replace(/\D/g, '');
    return digits ? parseInt(digits, 10) : 0;
  }, [simSubtotalInput]);

  const simFee = calculatePlatformFee(simSubtotal);
  const simBuyerTotal = simSubtotal + simFee;

  const showSection = (sectionTopic: Exclude<GuideTopic, 'all'>) =>
    topic === 'all' || topic === sectionTopic;

  const isOwnerOrGuest = userRole !== 'cashier';

  const renderGuidePhoto = (
    key: keyof typeof GUIDE_IMAGES,
    alt: string,
    caption: string,
    fallbackIcon: React.ReactNode,
    className = '',
  ) => (
    <figure className={`space-y-1.5 ${className}`}>
      <div className="aspect-video w-full rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
        {!brokenImages[key] ? (
          <img
            src={GUIDE_IMAGES[key]}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() =>
              setBrokenImages((prev) => ({ ...prev, [key]: true }))
            }
            className="w-full h-full object-cover object-top"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500 p-4 text-center">
            {fallbackIcon}
            <span className="text-xs font-semibold mt-1">{caption}</span>
          </div>
        )}
      </div>
      <figcaption className="text-[11px] text-slate-500 leading-snug">
        {caption}
      </figcaption>
    </figure>
  );

  const content = (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold">
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>Panduan Pengguna Kasir Simpel</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 [text-wrap:balance]">
            Cara Menggunakan Aplikasi Kasir Warung
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Ikuti langkah bergambar di bawah untuk mencatat pesanan, mencetak
            tiket dapur 58mm, mengedit harga barang, dan menghitung omzet bersih
            warung setiap hari.
          </p>
        </div>

        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className="min-h-[44px] min-w-[44px] self-start sm:self-center flex items-center justify-center rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Topic Filter Tabs */}
      <div
        className="bg-white border border-slate-200 rounded-2xl p-2 flex items-center gap-1.5 overflow-x-auto"
        role="tablist"
        aria-label="Filter topik panduan"
      >
        {TOPIC_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={topic === tab.id}
            onClick={() => setTopic(tab.id)}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              topic === tab.id
                ? 'bg-emerald-600 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 00. Alur Mulai Cepat dengan Ilustrasi */}
      {topic === 'all' && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            Alur Mulai Cepat dalam 4 Langkah
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            <div className="space-y-2.5">
              {renderGuidePhoto(
                'menu',
                'Tampilan layar Kelola Menu dengan tombol Tambah Barang, sakelar Stok Habis, dan Edit',
                'Tombol + Tambah Barang, Edit harga modal & sakelar Stok Habis',
                <UtensilsCrossed className="w-6 h-6 text-slate-400" />,
              )}
              <div className="space-y-1">
                <p className="font-mono text-xs font-bold text-emerald-700">
                  01. Persiapan Menu
                </p>
                <p className="font-bold text-slate-900">Cek Daftar Barang</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Warung baru otomatis mendapat menu awal Warmindo. Ubah harga
                  jual &amp; modal sesuai warung Anda.
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {renderGuidePhoto(
                'pos',
                'Tampilan layar Kasir dengan kartu menu, keranjang, tombol Print Pesanan, Simpan Bayar Nanti, dan Bayar & Buat Struk',
                'Tombol Print Pesanan, Simpan (Bayar Nanti) & Bayar & Buat Struk',
                <ShoppingBag className="w-6 h-6 text-slate-400" />,
              )}
              <div className="space-y-1">
                <p className="font-mono text-xs font-bold text-emerald-700">
                  02. Catat Pesanan
                </p>
                <p className="font-bold text-slate-900">Ketuk Menu &amp; Meja</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Ketuk kartu menu, isi nama/meja serta catatan dapur, lalu
                  cetak tiket dapur atau simpan untuk bayar nanti.
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {renderGuidePhoto(
                'receipt',
                'Tampilan modal Transaksi Berhasil dengan pratinjau struk 58mm dan tombol Kirim Struk WA, Cetak Struk, serta Print Pesanan',
                'Tombol Kirim Struk WA, Cetak Struk 58mm & Tiket Dapur',
                <Printer className="w-6 h-6 text-slate-400" />,
              )}
              <div className="space-y-1">
                <p className="font-mono text-xs font-bold text-emerald-700">
                  03. Bayar &amp; Struk
                </p>
                <p className="font-bold text-slate-900">Tunai atau QRIS</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Gunakan tombol uang pas/nominal cepat untuk hitung kembalian,
                  lalu cetak struk 58mm atau kirim ke WhatsApp.
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {renderGuidePhoto(
                'omzet',
                'Tampilan layar Omzet & Laporan dengan filter periode, tombol Ekspor CSV, Cetak Laporan Omzet, dan ringkasan Tunai/QRIS',
                'Tombol Ekspor CSV, Cetak Laporan Omzet & Kalkulasi Kas Bersih',
                <Calculator className="w-6 h-6 text-slate-400" />,
              )}
              <div className="space-y-1">
                <p className="font-mono text-xs font-bold text-emerald-700">
                  04. Tutup Warung
                </p>
                <p className="font-bold text-slate-900">Hitung Omzet &amp; Laba</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Buka tab Omzet &amp; Laporan untuk melihat omzet Tunai/QRIS,
                  kas keluar, estimasi laba, dan tagihan fee.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 01. Kasir & Print Pesanan */}
      {showSection('pos') && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShoppingBag className="w-5 h-5 text-emerald-700 shrink-0" />
              <h2 className="text-lg font-extrabold text-slate-900">
                01. Layar Kasir, Print Pesanan &amp; Bayar Nanti
              </h2>
            </div>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('pos')}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap cursor-pointer"
              >
                <span>Buka Layar Kasir</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5">
              {renderGuidePhoto(
                'pos',
                'Tampilan layar Kasir Simpel menampilkan kartu menu, tombol Uang Pas, QRIS Statis, Print Pesanan, Simpan (Bayar Nanti), dan Bayar & Buat Struk',
                'Layar Kasir: tombol nominal cepat, Print Pesanan, Simpan (Bayar Nanti) & Bayar & Buat Struk',
                <ShoppingBag className="w-8 h-8 text-slate-400" />,
              )}
            </div>

            <div className="lg:col-span-7 divide-y divide-slate-100 text-sm">
              <div className="pb-3 space-y-1">
                <p className="font-bold text-slate-900">
                  Menambah Pesanan &amp; Mengisi Meja / Catatan
                </p>
                <p className="text-slate-600 leading-relaxed">
                  Ketuk kartu produk di sebelah kiri (atau gunakan pencarian dan
                  filter kategori) untuk memasukkan item ke keranjang. Isi kolom{' '}
                  <span className="font-semibold text-slate-800">
                    Meja / Nama Pembeli
                  </span>{' '}
                  dan{' '}
                  <span className="font-semibold text-slate-800">
                    Catatan Pesanan Dapur
                  </span>{' '}
                  (contoh: &quot;Indomie pedas, es teh sedikit es&quot;) sebelum
                  mencetak atau membayar.
                </p>
              </div>

              <div className="py-3 space-y-1">
                <p className="font-bold text-slate-900">
                  Print Pesanan (Tiket Dapur 58mm)
                </p>
                <p className="text-slate-600 leading-relaxed">
                  Tekan tombol{' '}
                  <span className="font-semibold text-slate-800">
                    Print Pesanan
                  </span>{' '}
                  di bagian bawah keranjang untuk membuka pratinjau Tiket Dapur
                  berukuran 58mm. Tiket ini menampilkan daftar menu dengan kotak
                  centang <span className="font-mono font-bold">[ ]</span>,
                  jumlah porsi, nomor meja, dan catatan tanpa menampilkan
                  harga—ideal untuk bagian masak.
                </p>
              </div>

              <div className="py-3 space-y-1">
                <p className="font-bold text-slate-900">
                  Simpan Pesanan (Bayar Nanti / Open Bill)
                </p>
                <p className="text-slate-600 leading-relaxed">
                  Untuk pembeli makan di tempat yang bayar belakangan, tekan{' '}
                  <span className="font-semibold text-slate-800">
                    Simpan (Bayar Nanti)
                  </span>
                  . Pesanan muncul di bar{' '}
                  <span className="font-semibold text-slate-800">
                    Pesanan Aktif
                  </span>{' '}
                  di atas katalog menu. Saat pembeli ingin tambah menu atau
                  membayar, klik{' '}
                  <span className="font-semibold text-slate-800">
                    Muat ke Kasir
                  </span>
                  .
                </p>
              </div>

              <div className="pt-3 space-y-1">
                <p className="font-bold text-slate-900">
                  Diskon Warung &amp; Kalkulator Kembalian
                </p>
                <p className="text-slate-600 leading-relaxed">
                  Masukkan nominal potongan pada kolom{' '}
                  <span className="font-semibold text-slate-800">
                    Diskon Warung (Rp)
                  </span>{' '}
                  jika memberi promo/diskon. Pilih metode{' '}
                  <span className="font-semibold text-slate-800">Tunai</span>{' '}
                  (ketuk Uang Pas, Rp 20.000, Rp 50.000, atau Rp 100.000) atau{' '}
                  <span className="font-semibold text-slate-800">
                    QRIS Statis
                  </span>
                  , lalu tekan{' '}
                  <span className="font-semibold text-slate-800">
                    Bayar &amp; Buat Struk
                  </span>
                  .
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 02. Kelola Barang & Stok */}
      {showSection('menu') && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <UtensilsCrossed className="w-5 h-5 text-emerald-700 shrink-0" />
              <h2 className="text-lg font-extrabold text-slate-900">
                02. Mengedit Barang Jualan, Harga Modal &amp; Stok Habis
              </h2>
            </div>
            {onNavigateTab && isOwnerOrGuest && (
              <button
                type="button"
                onClick={() => onNavigateTab('menu')}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap cursor-pointer"
              >
                <span>Buka Kelola Menu</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5">
              {renderGuidePhoto(
                'menu',
                'Tampilan halaman Kelola Barang & Menu Jualan menampilkan tombol Tambah Barang / Menu, sakelar Stok Habis, Edit, dan Hapus',
                'Halaman Kelola Menu: tombol + Tambah Barang / Menu, sakelar Stok Habis & tombol Edit',
                <UtensilsCrossed className="w-8 h-8 text-slate-400" />,
              )}
            </div>

            <div className="lg:col-span-7 divide-y divide-slate-100 text-sm">
              <div className="pb-3 space-y-1">
                <p className="font-bold text-slate-900">
                  Tambah atau Edit Barang yang Dijual
                </p>
                <p className="text-slate-600 leading-relaxed">
                  Hanya akun{' '}
                  <span className="font-semibold text-slate-800">
                    Pemilik Warung
                  </span>{' '}
                  yang dapat menambah, mengedit, atau menghapus produk. Buka
                  menu{' '}
                  <span className="font-semibold text-slate-800">
                    Kelola Menu
                  </span>
                  , cari nama produk, lalu klik tombol{' '}
                  <span className="font-semibold text-slate-800">Edit</span>{' '}
                  untuk mengubah nama, harga jual, kategori, atau foto barang.
                </p>
              </div>

              <div className="py-3 space-y-1">
                <p className="font-bold text-slate-900">
                  Mengisi Harga Modal / HPP (Opsional)
                </p>
                <p className="text-slate-600 leading-relaxed">
                  Isi kolom{' '}
                  <span className="font-semibold text-slate-800">
                    Harga Modal / HPP (Rp)
                  </span>{' '}
                  di form barang agar sistem otomatis menghitung estimasi laba
                  per item dan total laba bersih di halaman laporan.
                </p>
              </div>

              <div className="pt-3 space-y-1">
                <p className="font-bold text-slate-900">
                  Sakelar Cepat &quot;Stok Habis&quot;
                </p>
                <p className="text-slate-600 leading-relaxed">
                  Jika bahan menu sedang habis (misalnya telur atau es batu
                  habis), geser tombol{' '}
                  <span className="font-semibold text-slate-800">
                    Stok Habis
                  </span>{' '}
                  pada baris menu tersebut. Item tidak akan terhapus dan kasir
                  tidak bisa menekannya sampai Anda mengaktifkannya kembali.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 03. Omzet, Laba & Biaya Layanan */}
      {showSection('omzet') && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Calculator className="w-5 h-5 text-emerald-700 shrink-0" />
              <h2 className="text-lg font-extrabold text-slate-900">
                03. Hitung Omzet Toko, Kas Keluar &amp; Aturan Fee Rp 500
              </h2>
            </div>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('reports')}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap cursor-pointer"
              >
                <span>Buka Omzet &amp; Laporan</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5">
              {renderGuidePhoto(
                'omzet',
                'Tampilan halaman Hitung Omzet, Laporan & Tagihan Fee dengan filter Hari Ini, tombol Ekspor CSV, Cetak Laporan Omzet, serta kartu Kas Bersih',
                'Halaman Omzet & Laporan: filter periode, Ekspor CSV, Cetak Laporan Omzet & Kas Bersih',
                <Calculator className="w-8 h-8 text-slate-400" />,
              )}
            </div>

            <div className="lg:col-span-7 divide-y divide-slate-100 text-sm">
              <div className="pb-3 space-y-1">
                <p className="font-bold text-slate-900">
                  Cara Membaca Kalkulasi Omzet &amp; Laba Toko
                </p>
                <p className="text-slate-600 leading-relaxed">
                  Pilih periode{' '}
                  <span className="font-semibold text-slate-800">Hari Ini</span>
                  ,{' '}
                  <span className="font-semibold text-slate-800">
                    7 Hari Terakhir
                  </span>
                  ,{' '}
                  <span className="font-semibold text-slate-800">
                    Bulan Ini
                  </span>
                  , atau{' '}
                  <span className="font-semibold text-slate-800">
                    Semua Waktu
                  </span>
                  . Sistem memisahkan pemasukan{' '}
                  <span className="font-semibold text-slate-800">Tunai</span>{' '}
                  dan{' '}
                  <span className="font-semibold text-slate-800">
                    QRIS Statis
                  </span>
                  , lalu menguranginya dengan catatan{' '}
                  <span className="font-semibold text-slate-800">
                    Pengeluaran Kas Warung
                  </span>{' '}
                  untuk menampilkan{' '}
                  <span className="font-semibold text-slate-800">
                    Kas Bersih
                  </span>{' '}
                  dan{' '}
                  <span className="font-semibold text-slate-800">
                    Estimasi Laba Bersih
                  </span>
                  .
                </p>
              </div>

              <div className="pt-3 space-y-1">
                <p className="font-bold text-slate-900">
                  Aturan Biaya Layanan Aplikasi (Rp 500/trx)
                </p>
                <p className="text-slate-600 leading-relaxed">
                  Subtotal belanja di bawah{' '}
                  <span className="font-mono font-semibold text-slate-800">
                    {formatRupiah(PLATFORM_FEE_THRESHOLD)}
                  </span>{' '}
                  gratis biaya layanan (Rp 0). Subtotal{' '}
                  <span className="font-mono font-semibold text-slate-800">
                    &ge; {formatRupiah(PLATFORM_FEE_THRESHOLD)}
                  </span>{' '}
                  dikenakan biaya layanan{' '}
                  <span className="font-mono font-semibold text-slate-800">
                    Rp 500
                  </span>{' '}
                  yang ditambahkan ke total bayar pembeli—omzet warung tetap utuh
                  100% dan otomatis kepotong ke akun{' '}
                  <span className="font-mono font-semibold text-emerald-700">
                    DANA 081226364620
                  </span>
                  .
                </p>
              </div>
            </div>
          </div>

          {/* Interactive Simulator */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <p className="text-xs font-bold text-slate-800">
              Simulasi Cepat Hitung Biaya Layanan &amp; Omzet Warung
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label
                  htmlFor="guide-sim-subtotal"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Contoh Subtotal Belanja (Rp)
                </label>
                <input
                  id="guide-sim-subtotal"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={simSubtotalInput}
                  onChange={(e) => setSimSubtotalInput(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 bg-white font-mono tabular-nums text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                <p className="text-[11px] text-slate-500">Biaya Layanan</p>
                <p
                  data-testid="guide-sim-fee"
                  className={`font-mono tabular-nums text-sm font-extrabold ${
                    simFee > 0 ? 'text-slate-900' : 'text-emerald-700'
                  }`}
                >
                  {simFee > 0 ? formatRupiah(simFee) : 'Rp 0 (Gratis)'}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                <p className="text-[11px] text-slate-500">Total Bayar Pembeli</p>
                <p
                  data-testid="guide-sim-buyer"
                  className="font-mono tabular-nums text-sm font-extrabold text-slate-900"
                >
                  {formatRupiah(simBuyerTotal)}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                <p className="text-[11px] text-emerald-800">
                  Omzet Bersih Warung
                </p>
                <p
                  data-testid="guide-sim-store"
                  className="font-mono tabular-nums text-sm font-extrabold text-emerald-800"
                >
                  {formatRupiah(simSubtotal)}
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 04. QRIS, WhatsApp, Akun Kasir & Printer */}
      {showSection('printer') && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Printer className="w-5 h-5 text-emerald-700 shrink-0" />
              <h2 className="text-lg font-extrabold text-slate-900">
                04. Pengaturan QRIS, Akun Kasir &amp; Cetak Thermal 58mm
              </h2>
            </div>
            {onNavigateTab && isOwnerOrGuest && (
              <button
                type="button"
                onClick={() => onNavigateTab('settings')}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap cursor-pointer"
              >
                <span>Buka Profil &amp; Kasir</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-4">
              {renderGuidePhoto(
                'printer',
                'Tampilan halaman Profil Warung & Akun Kasir menampilkan unggah Gambar QRIS Statis Warung, tombol Simpan Profil Warung, dan Tambah Akun Kasir',
                'Halaman Profil & Kasir: unggah QRIS Statis, tombol Simpan Profil Warung & Tambah Akun Kasir',
                <Printer className="w-8 h-8 text-slate-400" />,
              )}
              {renderGuidePhoto(
                'receipt',
                'Tampilan struk digital thermal 58mm dengan tombol Kirim Struk WA, Cetak Struk, dan Print Pesanan (Tiket Dapur)',
                'Struk Pembayaran: tombol Kirim Struk WA, Cetak Struk 58mm & Print Pesanan (Tiket Dapur)',
                <Printer className="w-8 h-8 text-slate-400" />,
              )}
            </div>

            <div className="lg:col-span-7 divide-y divide-slate-100 text-sm">
              <div className="pb-3 space-y-1">
                <p className="font-bold text-slate-900">
                  Mengunggah Gambar QRIS Statis Warung
                </p>
                <p className="text-slate-600 leading-relaxed">
                  Buka menu{' '}
                  <span className="font-semibold text-slate-800">
                    Profil &amp; Kasir
                  </span>{' '}
                  untuk mengubah nama warung, alamat struk, nomor WhatsApp, dan
                  mengunggah foto QRIS statis Anda. Gambar QRIS akan tampil
                  otomatis di layar kasir saat pembeli memilih pembayaran QRIS.
                </p>
              </div>

              <div className="py-3 space-y-1">
                <p className="font-bold text-slate-900">
                  Menambah Akun Kasir Shift
                </p>
                <p className="text-slate-600 leading-relaxed">
                  Pemilik warung dapat membuat akun khusus karyawan kasir di
                  menu{' '}
                  <span className="font-semibold text-slate-800">
                    Profil &amp; Kasir
                  </span>
                  . Akun kasir hanya bisa melayani transaksi, cetak pesanan, dan
                  mencatat pengeluaran kas tanpa bisa menghapus riwayat laporan
                  penjualan atau mengubah harga menu.
                </p>
              </div>

              <div className="pt-3 space-y-1">
                <p className="font-bold text-slate-900">
                  Tips Cetak Printer Thermal 58mm &amp; Kirim WhatsApp
                </p>
                <ul className="mt-1 space-y-1.5 text-slate-600">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      Saat menekan <strong>Cetak Struk</strong> atau{' '}
                      <strong>Cetak Tiket Pesanan</strong>, pilih printer
                      thermal 58mm pada dialog cetak browser dan atur margin ke{' '}
                      <em>None / Minimum</em> serta matikan header &amp; footer
                      browser.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      Untuk menghemat kertas, masukkan nomor HP pembeli lalu
                      klik <strong>Kirim Struk WA</strong> untuk mengirim nota
                      digital rapi lewat WhatsApp.
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );

  if (isModal) {
    return (
      <div
        className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label="Panduan Pengguna Kasir Simpel"
      >
        <div className="bg-slate-50 border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-5 sm:p-7 my-auto shadow-xl">
          {content}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">{content}</div>
  );
};
