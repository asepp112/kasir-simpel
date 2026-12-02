import React, { useEffect, useState } from 'react';
import {
  Store,
  ShieldCheck,
  UserPlus,
  LogIn,
  ArrowRight,
  BookOpen,
} from 'lucide-react';
import { api, type AuthResponse, type SuperAdminStatus } from '../utils/apiClient';
import { UserGuide } from './UserGuide';

interface AuthGateProps {
  onAuthenticated: (auth: AuthResponse) => void;
}

type AuthTab = 'login' | 'register' | 'super_admin';

export const AuthGate: React.FC<AuthGateProps> = ({ onAuthenticated }) => {
  const [activeTab, setActiveTab] = useState<AuthTab>('login');
  const [guideOpen, setGuideOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register form state
  const [regOwnerName, setRegOwnerName] = useState('');
  const [regStoreName, setRegStoreName] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regWhatsapp, setRegWhatsapp] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // Super Admin state
  const [saStatus, setSaStatus] = useState<SuperAdminStatus | null>(null);
  const [saEmail, setSaEmail] = useState('');
  const [saPassword, setSaPassword] = useState('');

  useEffect(() => {
    api
      .getSuperAdminStatus()
      .then(setSaStatus)
      .catch(() => setSaStatus(null));
  }, []);

  const handleDemoLogin = async (role: 'owner' | 'cashier') => {
    setError('');
    setLoading(true);
    try {
      const auth = await api.createDemoSession(role);
      onAuthenticated(auth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke mode demo.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const auth = await api.loginUser({
        email: loginEmail,
        password: loginPassword,
      });
      onAuthenticated(auth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const auth = await api.registerOwner({
        name: regOwnerName,
        storeName: regStoreName,
        address: regAddress,
        whatsapp: regWhatsapp,
        email: regEmail,
        password: regPassword,
      });
      onAuthenticated(auth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftarkan warung.');
    } finally {
      setLoading(false);
    }
  };

  const handleSuperAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (saStatus && !saStatus.envPasscodeConfigured && !saStatus.claimed) {
        const auth = await api.bootstrapSuperAdmin({
          email: saEmail,
          password: saPassword,
        });
        onAuthenticated(auth);
      } else {
        const auth = await api.loginSuperAdmin({
          email: saEmail,
          password: saPassword,
        });
        onAuthenticated(auth);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk Super Admin.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-8">
          <span className="text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Kasir Simpel
          </span>
          <div className="hidden sm:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => {
                setActiveTab('login');
                setError('');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'login'
                  ? 'text-emerald-700 font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              Masuk Akun
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('register');
                setError('');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'register'
                  ? 'text-emerald-700 font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              Daftar Warung
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('super_admin');
                setError('');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'super_admin'
                  ? 'text-emerald-700 font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              Super Admin
            </button>
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="whitespace-nowrap shrink-0 hover:text-slate-900 transition-colors cursor-pointer"
            >
              Panduan
            </button>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => handleDemoLogin('owner')}
            className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            Coba Demo Warung
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Value Proposition & Quick Demo Launch */}
        <section className="lg:col-span-6 space-y-6">
          <div className="space-y-3">
            <p className="text-sm font-semibold text-emerald-700">
              Kasir Online Multi-Tenant UMKM Indonesia
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
              Kasir cepat untuk Warmindo, warung makan, dan toko kelontong.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Catat pesanan dengan tombol besar yang nyaman di layar HP, hitung
              kembalian otomatis, cetak struk thermal 58mm, atau kirim nota
              langsung ke WhatsApp pembeli.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <h2 className="text-base font-bold text-slate-900">
              Aturan Biaya Layanan Transparan
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-sm">
              <div className="pb-4 sm:pb-0 sm:pr-5 space-y-1">
                <p className="font-semibold text-slate-900">
                  Belanja &lt; Rp 20.000
                </p>
                <p className="font-mono tabular-nums text-lg font-bold text-emerald-700">
                  Rp 0 (Gratis)
                </p>
                <p className="text-xs text-slate-600">
                  Tanpa biaya tambahan untuk jajanan ringan &amp; kopi.
                </p>
              </div>
              <div className="pt-4 sm:pt-0 sm:pl-5 space-y-1">
                <p className="font-semibold text-slate-900">
                  Belanja &ge; Rp 20.000
                </p>
                <p className="font-mono tabular-nums text-lg font-bold text-slate-900">
                  + Rp 500
                </p>
                <p className="text-xs text-slate-600">
                  Ditanggung pembeli. Omzet warung tetap utuh 100%.
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-3">
              <p className="text-xs font-medium text-slate-600">
                Uji coba langsung tanpa daftar menggunakan data Warmindo Mas Budi:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoLogin('owner')}
                  className="min-h-[48px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Store className="w-4 h-4 shrink-0" />
                  <span>Demo Pemilik Warung</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoLogin('cashier')}
                  className="min-h-[48px] px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <LogIn className="w-4 h-4 shrink-0" />
                  <span>Demo Kasir Shift</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="w-full min-h-[44px] px-4 py-2 bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200 text-xs sm:text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <BookOpen className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Baca Panduan Cara Menggunakan Aplikasi</span>
              </button>
            </div>
          </div>
        </section>

        {/* Right Auth Panel */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setActiveTab('login');
                setError('');
              }}
              className={`min-h-[44px] px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'login'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('register');
                setError('');
              }}
              className={`min-h-[44px] px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'register'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daftar Warung
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('super_admin');
                setError('');
              }}
              className={`min-h-[44px] px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'super_admin'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Super Admin
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 font-medium"
            >
              {error}
            </div>
          )}

          {activeTab === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Masuk ke Warung Anda
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Gunakan akun Pemilik Warung atau akun Kasir yang terdaftar.
                </p>
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="login-email"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="contoh@warung.id"
                  className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 bg-white text-slate-900 text-base focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Kata Sandi
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 bg-white text-slate-900 text-base focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] px-4 py-3 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Memproses...' : 'Masuk Sekarang'}
              </button>
            </form>
          )}

          {activeTab === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-emerald-700" />
                  <span>Daftarkan Warung Baru</span>
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Menu awal Warmindo (Indomie Goreng, Es Teh, Gorengan, dll.)
                  otomatis disiapkan agar siap langsung dipakai.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-owner"
                    className="block text-sm font-semibold text-slate-700"
                  >
                    Nama Pemilik
                  </label>
                  <input
                    id="reg-owner"
                    type="text"
                    required
                    value={regOwnerName}
                    onChange={(e) => setRegOwnerName(e.target.value)}
                    placeholder="Contoh: Pak Joko"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-store"
                    className="block text-sm font-semibold text-slate-700"
                  >
                    Nama Warung / Toko
                  </label>
                  <input
                    id="reg-store"
                    type="text"
                    required
                    value={regStoreName}
                    onChange={(e) => setRegStoreName(e.target.value)}
                    placeholder="Contoh: Warmindo Berkah"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-wa"
                    className="block text-sm font-semibold text-slate-700"
                  >
                    Nomor WhatsApp Warung
                  </label>
                  <input
                    id="reg-wa"
                    type="tel"
                    value={regWhatsapp}
                    onChange={(e) => setRegWhatsapp(e.target.value)}
                    placeholder="081234567890"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-address"
                    className="block text-sm font-semibold text-slate-700"
                  >
                    Alamat Singkat
                  </label>
                  <input
                    id="reg-address"
                    type="text"
                    value={regAddress}
                    onChange={(e) => setRegAddress(e.target.value)}
                    placeholder="Jl. Merdeka No. 10"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-email"
                    className="block text-sm font-semibold text-slate-700"
                  >
                    Email Pemilik
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="pemilik@warung.id"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-password"
                    className="block text-sm font-semibold text-slate-700"
                  >
                    Kata Sandi
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] px-4 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Mendaftarkan...' : 'Daftar & Buka Kasir'}
              </button>
            </form>
          )}

          {activeTab === 'super_admin' && (
            <form onSubmit={handleSuperAdminSubmit} className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-700" />
                  <span>
                    {saStatus &&
                    !saStatus.envPasscodeConfigured &&
                    !saStatus.claimed
                      ? 'Aktivasi Super Admin Platform'
                      : 'Masuk Dasbor Super Admin'}
                  </span>
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  {saStatus &&
                  !saStatus.envPasscodeConfigured &&
                  !saStatus.claimed
                    ? 'Buat akun pengelola platform pertama kali untuk memantau seluruh warung dan akumulasi fee Rp 500/trx.'
                    : 'Pantau seluruh warung terdaftar dan total pendapatan biaya layanan aplikasi.'}
                </p>
              </div>

              {(!saStatus || !saStatus.envPasscodeConfigured) && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="sa-email"
                    className="block text-sm font-semibold text-slate-700"
                  >
                    Email Super Admin
                  </label>
                  <input
                    id="sa-email"
                    type="email"
                    required
                    value={saEmail}
                    onChange={(e) => setSaEmail(e.target.value)}
                    placeholder="admin@kasirwarga.id"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="sa-password"
                  className="block text-sm font-semibold text-slate-700"
                >
                  {saStatus?.envPasscodeConfigured
                    ? 'Passcode Super Admin'
                    : 'Kata Sandi Super Admin'}
                </label>
                <input
                  id="sa-password"
                  type="password"
                  required
                  minLength={6}
                  value={saPassword}
                  onChange={(e) => setSaPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] px-4 py-3 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-60"
              >
                {loading
                  ? 'Memproses...'
                  : saStatus &&
                      !saStatus.envPasscodeConfigured &&
                      !saStatus.claimed
                    ? 'Aktifkan & Masuk Dasbor'
                    : 'Masuk Dasbor Super Admin'}
              </button>
            </form>
          )}
        </section>
      </main>

      {guideOpen && (
        <UserGuide isModal onClose={() => setGuideOpen(false)} />
      )}
    </div>
  );
};
