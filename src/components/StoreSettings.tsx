import React, { useEffect, useState } from 'react';
import { QrCode, UserPlus, Trash2, CheckCircle2, Store as StoreIcon } from 'lucide-react';
import type { Store, UserPublic } from '../types';
import { isSafeMediaUrl } from '../utils/posLogic';

interface StoreSettingsProps {
  store: Store;
  cashiers: UserPublic[];
  onUpdateProfile: (updates: {
    name?: string;
    address?: string;
    whatsapp?: string;
    qrisImageUrl?: string;
  }) => Promise<void>;
  onCreateCashier: (payload: {
    name: string;
    email: string;
    password: string;
  }) => Promise<void>;
  onDeleteCashier: (cashierId: string) => Promise<void>;
}

export const StoreSettings: React.FC<StoreSettingsProps> = ({
  store,
  cashiers,
  onUpdateProfile,
  onCreateCashier,
  onDeleteCashier,
}) => {
  const [name, setName] = useState(store.name);
  const [address, setAddress] = useState(store.address);
  const [whatsapp, setWhatsapp] = useState(store.whatsapp);
  const [qrisImageUrl, setQrisImageUrl] = useState(store.qrisImageUrl);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');

  const [cashierName, setCashierName] = useState('');
  const [cashierEmail, setCashierEmail] = useState('');
  const [cashierPassword, setCashierPassword] = useState('');
  const [addingCashier, setAddingCashier] = useState(false);
  const [cashierErr, setCashierErr] = useState('');
  const [cashierMsg, setCashierMsg] = useState('');

  useEffect(() => {
    setName(store.name);
    setAddress(store.address);
    setWhatsapp(store.whatsapp);
    setQrisImageUrl(store.qrisImageUrl);
  }, [store.id, store.name, store.address, store.whatsapp, store.qrisImageUrl]);

  const handleQrisFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setProfileErr('Ukuran file QRIS maksimal 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setQrisImageUrl(reader.result);
        setProfileErr('');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileErr('');
    setProfileMsg('');
    setSavingProfile(true);
    try {
      await onUpdateProfile({
        name,
        address,
        whatsapp,
        qrisImageUrl,
      });
      setProfileMsg('Profil warung dan QRIS berhasil disimpan.');
    } catch (err) {
      setProfileErr(
        err instanceof Error ? err.message : 'Gagal menyimpan profil.',
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddCashier = async (e: React.FormEvent) => {
    e.preventDefault();
    setCashierErr('');
    setCashierMsg('');
    setAddingCashier(true);
    try {
      await onCreateCashier({
        name: cashierName,
        email: cashierEmail,
        password: cashierPassword,
      });
      setCashierName('');
      setCashierEmail('');
      setCashierPassword('');
      setCashierMsg('Akun kasir berhasil ditambahkan.');
    } catch (err) {
      setCashierErr(
        err instanceof Error ? err.message : 'Gagal menambah kasir.',
      );
    } finally {
      setAddingCashier(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">
          Profil Warung &amp; Akun Kasir
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Lengkapi identitas struk, unggah QRIS Statis warung, dan kelola akses
          kasir harian.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Store Profile & QRIS */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <StoreIcon className="w-5 h-5 text-emerald-700" />
            <h2 className="text-lg font-bold text-slate-900">
              Identitas Warung &amp; QRIS Statis
            </h2>
          </div>

          {profileErr && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 font-medium"
            >
              {profileErr}
            </div>
          )}

          {profileMsg && (
            <div
              role="status"
              className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 font-medium flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{profileMsg}</span>
            </div>
          )}

          <form onSubmit={handleProfileSave} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="store-name-input"
                className="block text-sm font-semibold text-slate-700"
              >
                Nama Warung
              </label>
              <input
                id="store-name-input"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="store-wa-input"
                className="block text-sm font-semibold text-slate-700"
              >
                Nomor WhatsApp Warung
              </label>
              <input
                id="store-wa-input"
                type="tel"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="081234567890"
                className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="store-address-input"
                className="block text-sm font-semibold text-slate-700"
              >
                Alamat Warung
              </label>
              <input
                id="store-address-input"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200">
              <label
                htmlFor="qris-upload"
                className="block text-sm font-semibold text-slate-700"
              >
                Gambar QRIS Statis Warung
              </label>
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                {qrisImageUrl && isSafeMediaUrl(qrisImageUrl) ? (
                  <img
                    src={qrisImageUrl}
                    alt="Pratinjau QRIS Warung"
                    referrerPolicy="no-referrer"
                    className="w-28 h-28 object-contain rounded-xl border border-slate-200 bg-slate-50 p-1.5 shrink-0"
                  />
                ) : (
                  <div className="w-28 h-28 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-slate-400 shrink-0">
                    <QrCode className="w-8 h-8 mb-1" />
                    <span className="text-[11px]">Belum ada QRIS</span>
                  </div>
                )}

                <div className="space-y-2 flex-1 w-full">
                  <input
                    id="qris-upload"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleQrisFile}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-800 hover:file:bg-slate-200"
                  />
                  {qrisImageUrl && (
                    <button
                      type="button"
                      onClick={() => setQrisImageUrl('')}
                      className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                    >
                      Hapus gambar QRIS
                    </button>
                  )}
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="w-full min-h-[48px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-60"
            >
              {savingProfile ? 'Menyimpan...' : 'Simpan Profil Warung'}
            </button>
          </form>
        </section>

        {/* Cashier Accounts */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <UserPlus className="w-5 h-5 text-emerald-700" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">Akun Kasir</h2>
              <p className="text-xs text-slate-500">
                Kasir hanya bisa mencatat transaksi tanpa menghapus laporan.
              </p>
            </div>
          </div>

          {cashierErr && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium"
            >
              {cashierErr}
            </div>
          )}

          {cashierMsg && (
            <div
              role="status"
              className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium"
            >
              {cashierMsg}
            </div>
          )}

          <form onSubmit={handleAddCashier} className="space-y-3">
            <input
              type="text"
              required
              aria-label="Nama kasir baru"
              value={cashierName}
              onChange={(e) => setCashierName(e.target.value)}
              placeholder="Nama Kasir (misal: Budi Shift Sore)"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <input
              type="email"
              required
              aria-label="Email kasir baru"
              value={cashierEmail}
              onChange={(e) => setCashierEmail(e.target.value)}
              placeholder="Email Kasir (misal: kasir@warung.id)"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <input
              type="password"
              required
              minLength={6}
              aria-label="Kata sandi kasir baru"
              value={cashierPassword}
              onChange={(e) => setCashierPassword(e.target.value)}
              placeholder="Kata Sandi (min. 6 karakter)"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <button
              type="submit"
              disabled={addingCashier}
              className="w-full min-h-[46px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-60"
            >
              {addingCashier ? 'Menambahkan...' : 'Tambah Akun Kasir'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-200 space-y-2">
            <p className="text-xs font-bold text-slate-700">
              Daftar Kasir Aktif ({cashiers.length})
            </p>
            {cashiers.length === 0 ? (
              <p className="text-xs text-slate-500">
                Belum ada akun kasir tambahan.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {cashiers.map((c) => (
                  <div
                    key={c.id}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {c.name}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {c.email}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        setCashierErr('');
                        try {
                          await onDeleteCashier(c.id);
                        } catch (err) {
                          setCashierErr(
                            err instanceof Error
                              ? err.message
                              : 'Gagal menghapus akun kasir.',
                          );
                        }
                      }}
                      aria-label={`Hapus kasir ${c.name}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-red-200 hover:bg-red-50 text-red-700 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
