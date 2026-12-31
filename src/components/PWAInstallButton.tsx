import { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'card';
  className?: string;
}

export function PWAInstallButton({
  variant = 'header',
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await promptInstall();
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      {variant === 'card' ? (
        <section className={`rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 ${className}`}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white">
                <Smartphone className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-950">
                  Pasang KasirLaba di Layar Utama
                </h3>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Buka kasir satu ketukan dari Home Screen HP atau tablet seperti aplikasi native tanpa mengetik ulang alamat web.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClick}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Pasang Aplikasi</span>
            </button>
          </div>
        </section>
      ) : variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`flex min-h-[44px] w-full items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 whitespace-nowrap ${className}`}
        >
          <Download className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>Pasang Aplikasi (PWA)</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          aria-label="Pasang Aplikasi KasirLaba ke Layar Utama"
          className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 sm:px-3.5 sm:text-sm whitespace-nowrap shrink-0 ${className}`}
        >
          <Download className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>Pasang</span>
          <span className="hidden sm:inline">Aplikasi</span>
        </button>
      )}

      {showGuideModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-4 backdrop-blur-xs sm:items-center"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700 text-white">
                  <Smartphone className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 id="pwa-guide-title" className="font-display text-base font-bold text-slate-950">
                    Pasang KasirLaba ke Layar Utama
                  </h2>
                  <p className="text-xs text-slate-500">Mode layar penuh untuk kasir HP & tablet</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Tutup panduan pasang aplikasi"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-3 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-mono text-xs font-bold text-emerald-800">
                    1
                  </span>
                  <span>
                    Ketuk ikon <strong className="inline-flex items-center gap-1 font-semibold text-slate-900"><Share className="h-3.5 w-3.5" aria-hidden="true" /> Bagikan (Share)</strong> di bilah bawah Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-mono text-xs font-bold text-emerald-800">
                    2
                  </span>
                  <span>
                    Geser ke bawah dan pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-mono text-xs font-bold text-emerald-800">
                    3
                  </span>
                  <span>
                    Ketuk <strong>Tambah</strong>. Ikon <strong>KasirLaba</strong> langsung tersedia di Home Screen Anda.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-3 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-mono text-xs font-bold text-emerald-800">
                    1
                  </span>
                  <span>
                    Buka menu browser (ikon titik tiga di pojok kanan atas Chrome/Edge).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-mono text-xs font-bold text-emerald-800">
                    2
                  </span>
                  <span>
                    Pilih <strong>Pasang Aplikasi</strong> atau <strong>Tambahkan ke Layar Utama</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-mono text-xs font-bold text-emerald-800">
                    3
                  </span>
                  <span>
                    Konfirmasi pemasangan untuk menjalankan KasirLaba dalam mode aplikasi mandiri (standalone).
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 top-3 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950 shadow-lg"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
      <span>
        Koneksi internet terputus. Menyimpan transaksi baru memerlukan jaringan aktif ke Cloud SQL.
      </span>
    </div>
  );
}
