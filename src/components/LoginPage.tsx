import React, { useEffect, useState } from 'react';
import { KasirLabaLogo } from './KasirLabaLogo';
import {
  ArrowLeft,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getDashboardPathForRole } from '../utils/kasirlaba';

interface LoginPageProps {
  onNavigate: (path: string) => void;
}

const DEMO_ACCOUNTS = [
  {
    label: 'Super Admin',
    email: 'admin@kasirlaba.id',
    pass: 'Admin123!',
    desc: 'Panel Lintas Tenant',
  },
  {
    label: 'Owner Kopi Kita',
    email: 'owner@kopikita.id',
    pass: 'Owner123!',
    desc: 'POS, HPP, OpEx & PDF',
  },
  {
    label: 'Kasir Kopi Kita',
    email: 'kasir@kopikita.id',
    pass: 'Kasir123!',
    desc: 'POS & Shift (Tanpa HPP)',
  },
  {
    label: 'Owner Ibu Sari',
    email: 'sari@warungnusantara.id',
    pass: 'Owner123!',
    desc: 'Wajib Ganti Password',
  },
];

const BUILD_ALLOWS_DEMO = import.meta.env.VITE_SHOW_DEMO_ACCOUNTS !== 'false';

export function LoginPage({ onNavigate }: LoginPageProps) {
  const { loginWithEmail, loginWithGoogle, sessionNotice, clearSessionNotice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [showDemoPanel, setShowDemoPanel] = useState<boolean>(BUILD_ALLOWS_DEMO);
  const [cloudRunStateless, setCloudRunStateless] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    fetch('/api/public/config', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setShowDemoPanel(BUILD_ALLOWS_DEMO && Boolean(data.showDemoAccounts));
        if (typeof data.cloudRunStateless === 'boolean') {
          setCloudRunStateless(data.cloudRunStateless);
        }
      })
      .catch(() => {
        // Keep build-time fallback if config endpoint is unreachable
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    clearSessionNotice();

    if (!email.trim() || !password) {
      setError('Email dan password wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    try {
      const signedInUser = await loginWithEmail(email.trim(), password);
      onNavigate(getDashboardPathForRole(signedInUser.role));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke akun Anda.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    clearSessionNotice();
    setIsGoogleLoading(true);
    try {
      const signedInUser = await loginWithGoogle();
      onNavigate(getDashboardPathForRole(signedInUser.role));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal masuk menggunakan Google.');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
            aria-label="KasirLaba Beranda"
            className="inline-flex items-center whitespace-nowrap shrink-0"
          >
            <KasirLabaLogo size="md" />
          </a>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Beranda</span>
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <div
          className={`grid w-full overflow-hidden rounded-2xl border border-slate-200 bg-white ${
            showDemoPanel ? 'max-w-4xl grid-cols-1 lg:grid-cols-12' : 'max-w-md grid-cols-1'
          }`}
        >
          {/* Left Form Column */}
          <div className={`p-5 sm:p-8 ${showDemoPanel ? 'lg:col-span-7 lg:p-10' : 'lg:p-9'}`}>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              Masuk ke KasirLaba
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Gunakan email dan password yang didaftarkan. Sesi Anda otomatis tetap aktif hingga 180 hari di perangkat ini.
            </p>

            {(sessionNotice || error) && (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
              >
                {error || sessionNotice}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
              <div>
                <label htmlFor="login-email" className="block text-sm font-medium text-slate-800">
                  Alamat Email
                </label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@usahaanda.id"
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-sm font-medium text-slate-800">
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password Anda"
                    className="block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-12 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute inset-y-0 right-1 inline-flex w-11 items-center justify-center rounded-lg text-slate-500 hover:text-slate-800"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>{isSubmitting ? 'Memverifikasi...' : 'Masuk Sekarang'}</span>
              </button>
            </form>

            <div className="my-6 flex items-center gap-3 text-xs text-slate-400">
              <div className="h-px flex-1 bg-slate-200" />
              <span>atau opsi alternatif</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={isGoogleLoading}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              <span>
                {isGoogleLoading
                  ? 'Menghubungkan Google...'
                  : 'Masuk dengan Google (Email Terdaftar)'}
              </span>
            </button>

            {!showDemoPanel && (
              <p className="mt-6 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-500">
                Dilindungi sesi HttpOnly berotasi 180 hari. Klik <strong>Keluar</strong> pada perangkat bersama untuk mencabut akses seketika.
              </p>
            )}
          </div>

          {/* Right Pre-Release Status & Demo Accounts Column (toggleable via SHOW_DEMO_ACCOUNTS / VITE_SHOW_DEMO_ACCOUNTS) */}
          {showDemoPanel && (
            <aside className="flex flex-col justify-between border-t border-slate-200 bg-slate-50/80 p-5 sm:p-8 lg:col-span-5 lg:border-l lg:border-t-0">
              <div>
                <div className="flex items-center gap-2 text-emerald-800">
                  <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <h2 className="text-sm font-bold">Ringkasan Akun Demo & Uji Rilis</h2>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  Ketuk salah satu akun di bawah untuk mengisi email & password secara otomatis sebelum publikasi produksi:
                </p>

                <div className="mt-4 space-y-2.5">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      onClick={() => {
                        setEmail(acc.email);
                        setPassword(acc.pass);
                        setError(null);
                      }}
                      className="min-h-[56px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left transition-colors hover:border-emerald-600 hover:bg-emerald-50/40"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-slate-900">{acc.label}</span>
                        <span className="text-[11px] font-medium text-emerald-800">{acc.desc}</span>
                      </div>
                      <p className="mt-1 break-all font-mono text-xs text-slate-600">
                        {acc.email} · {acc.pass}
                      </p>
                    </button>
                  ))}
                </div>

                {/* Compact Cloud Run Pre-Release Readiness Summary */}
                <div className="mt-5 rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <Cloud className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>Kesiapan Cloud Run</span>
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-600">
                    <li className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                      <span>
                        {cloudRunStateless
                          ? 'Stateless: seluruh data di Cloud SQL PostgreSQL (tanpa tulis disk)'
                          : 'Terhubung ke Cloud SQL PostgreSQL'}
                      </span>
                    </li>
                    <li className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                      <span>Laporan PDF & Nota dibuat on-the-fly di browser</span>
                    </li>
                    <li className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                      <span>Isolasi tenant & blokir HPP/OpEx penuh untuk peran Kasir</span>
                    </li>
                  </ul>
                </div>
              </div>

              <div className="mt-5 border-t border-slate-200 pt-4 text-[11px] leading-relaxed text-slate-500">
                Setel <code className="font-mono text-slate-700">SHOW_DEMO_ACCOUNTS=false</code> di environment Cloud Run produksi untuk menyembunyikan panel akun demo ini.
              </div>
            </aside>
          )}
        </div>
      </main>
    </div>
  );
}
