import { useState } from 'react';
import { KeyRound, ShieldAlert, X } from 'lucide-react';

interface MustChangePasswordBannerProps {
  userName: string;
  onNavigateChangePassword: () => void;
}

export function MustChangePasswordBanner({
  userName,
  onNavigateChangePassword,
}: MustChangePasswordBannerProps) {
  const [modalDismissed, setModalDismissed] = useState(false);

  return (
    <>
      <div
        role="alert"
        className="mb-6 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3.5 text-amber-950"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-amber-950">
                Wajib Ubah Password Sementara
              </p>
              <p className="mt-0.5 text-sm text-amber-900/90">
                Akun Anda menggunakan password awal atau baru saja direset oleh Super Admin. Demi keamanan data kasir dan keuangan, segera ganti dengan password pribadi Anda.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onNavigateChangePassword}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg bg-amber-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-800 whitespace-nowrap"
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            Ubah Password
          </button>
        </div>
      </div>

      {!modalDismissed && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="force-password-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </div>
              <button
                type="button"
                onClick={() => setModalDismissed(true)}
                aria-label="Tutup pemberitahuan ganti password"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <h2 id="force-password-title" className="mt-4 text-xl font-bold tracking-tight text-slate-900">
              Halo {userName}, saatnya ganti password Anda
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Ini adalah login pertama Anda menggunakan password sementara atau setelah proses reset password oleh Admin. Buat password baru yang hanya Anda ketahui.
            </p>

            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setModalDismissed(true)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                Nanti Saja
              </button>
              <button
                type="button"
                onClick={onNavigateChangePassword}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
              >
                Ganti Password Sekarang
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
