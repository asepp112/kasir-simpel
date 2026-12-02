import { isTransientSyncError } from './offlineQueue';

export type ErrorActionContext =
  | 'checkout'
  | 'save'
  | 'delete'
  | 'sync'
  | 'load'
  | 'auth'
  | 'generic';

const TECHNICAL_ERROR_PATTERNS = [
  /failed to fetch/i,
  /networkerror/i,
  /load failed/i,
  /aborterror/i,
  /signal is aborted/i,
  /the user aborted a request/i,
  /unexpected token/i,
  /json\.parse/i,
  /is not valid json/i,
  /syntaxerror/i,
  /typeerror/i,
  /referenceerror/i,
  /cannot read propert/i,
  /is not a function/i,
  /econnrefused/i,
  /econnreset/i,
  /etimedout/i,
  /bad gateway/i,
  /gateway timeout/i,
  /service unavailable/i,
  /internal server error/i,
  /permintaan gagal\s*\(\s*5\d{2}\s*\)/i,
  /\n\s*at\s+\S+/,
];

export function isLikelyTechnicalErrorMessage(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed) return true;
  return TECHNICAL_ERROR_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function getContextFallbackMessage(
  context: ErrorActionContext,
  isNetwork: boolean,
): string {
  if (isNetwork) {
    switch (context) {
      case 'checkout':
        return 'Koneksi internet sedang tersendat. Data keranjang tetap aman dan transaksi dapat diproses lewat antrean lokal tanpa membuat transaksi ganda.';
      case 'sync':
        return 'Koneksi masih tersendat. Transaksi tetap aman di antrean lokal dan akan dicoba kirim ulang otomatis tanpa duplikasi.';
      case 'delete':
        return 'Koneksi ke server sedang tersendat sehingga data belum dapat dihapus. Silakan coba lagi sebentar.';
      case 'save':
        return 'Koneksi sedang tersendat sehingga perubahan belum tersimpan. Data Anda tetap aman, silakan coba lagi.';
      case 'load':
        return 'Koneksi ke server sedang tersendat saat memuat data. Silakan tunggu sejenak atau muat ulang.';
      case 'auth':
        return 'Koneksi ke server sedang tersendat. Periksa sinyal internet Anda lalu coba masuk kembali.';
      default:
        return 'Koneksi ke server sedang tersendat. Silakan periksa sinyal internet Anda lalu coba lagi.';
    }
  }

  switch (context) {
    case 'checkout':
      return 'Pembayaran belum dapat diproses saat ini. Data keranjang tetap aman, silakan coba lagi.';
    case 'sync':
      return 'Sinkronisasi transaksi tertunda. Data tetap aman di antrean lokal dan akan dicoba lagi.';
    case 'delete':
      return 'Data belum dapat dihapus saat ini. Silakan coba lagi beberapa saat.';
    case 'save':
      return 'Perubahan belum dapat disimpan saat ini. Silakan periksa isian Anda dan coba lagi.';
    case 'load':
      return 'Data warung belum berhasil dimuat. Silakan coba muat ulang.';
    case 'auth':
      return 'Proses masuk belum berhasil. Periksa kembali data akun Anda dan coba lagi.';
    default:
      return 'Terjadi kendala sementara pada aplikasi. Silakan coba lagi.';
  }
}

export function formatFriendlyErrorMessage(
  err: unknown,
  context: ErrorActionContext = 'generic',
): string {
  const isNetwork = isTransientSyncError(err);

  if (typeof err === 'string') {
    if (isLikelyTechnicalErrorMessage(err)) {
      return getContextFallbackMessage(context, isNetwork);
    }
    return err.split('\n')[0].trim();
  }

  if (err && typeof err === 'object' && 'message' in err) {
    const rawMsg =
      typeof (err as { message?: unknown }).message === 'string'
        ? (err as { message: string }).message
        : '';
    if (rawMsg && !isLikelyTechnicalErrorMessage(rawMsg)) {
      const singleLine = rawMsg.split('\n')[0].trim();
      if (singleLine.length > 0 && singleLine.length <= 220) {
        return singleLine;
      }
    }
  }

  return getContextFallbackMessage(context, isNetwork);
}
