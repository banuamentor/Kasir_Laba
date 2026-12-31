import React, { useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  UserCheck,
  UserMinus,
  X,
} from 'lucide-react';
import type { TenantTeamMember } from '../../types/kasirlaba';
import {
  formatDateTimeId,
  generateTempPassword,
  validatePasswordStrength,
} from '../../utils/kasirlaba';
import { PaginationBar, usePagination } from '../PaginationBar';

interface CashiersManagerProps {
  cashiers: TenantTeamMember[];
  isLoading: boolean;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
}

export function CashiersManager({
  cashiers,
  isLoading,
  authFetch,
  onRefresh,
}: CashiersManagerProps) {
  // Add Cashier modal
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [initialPassword, setInitialPassword] = useState(() => generateTempPassword(12));

  // Reset Password modal
  const [resetTarget, setResetTarget] = useState<TenantTeamMember | null>(null);
  const [resetPassword, setResetPassword] = useState(() => generateTempPassword(12));
  const [resetDone, setResetDone] = useState<{ password: string; revoked: number } | null>(null);

  const [createdBanner, setCreatedBanner] = useState<{ email: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const cashiersPagination = usePagination(cashiers, 5);

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore if clipboard blocked
    }
  };

  const handleCreateCashier = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const strength = validatePasswordStrength(initialPassword);
    if (!strength.valid) {
      setError(`Password awal belum memenuhi syarat: ${strength.errors.join(', ')}.`);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authFetch('/api/tenant/cashiers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password: initialPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal menambahkan kasir.');
        return;
      }

      setCreatedBanner({ email: data.cashier.email, password: initialPassword });
      setName('');
      setEmail('');
      setInitialPassword(generateTempPassword(12));
      setAddOpen(false);
      await onRefresh();
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (cashier: TenantTeamMember) => {
    setTogglingId(cashier.id);
    setFeedback(null);
    try {
      const nextStatus = !cashier.isActive;
      const res = await authFetch(`/api/tenant/cashiers/${cashier.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback(data.error || 'Gagal memperbarui status kasir.');
        return;
      }
      setFeedback(
        nextStatus
          ? `Akun kasir ${cashier.name} kembali diaktifkan.`
          : `Akun kasir ${cashier.name} dinonaktifkan (${data.revokedSessionsCount ?? 0} sesi dicabut).`
      );
      await onRefresh();
    } finally {
      setTogglingId(null);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setError(null);

    const strength = validatePasswordStrength(resetPassword);
    if (!strength.valid) {
      setError(`Password sementara belum memenuhi syarat: ${strength.errors.join(', ')}.`);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authFetch(`/api/tenant/cashiers/${resetTarget.id}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword: resetPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal mereset password kasir.');
        return;
      }
      setResetDone({
        password: resetPassword,
        revoked: data.revokedSessionsCount ?? 0,
      });
      await onRefresh();
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-950">Manajemen Akun Kasir</h2>
          <p className="text-xs text-slate-500">
            Kelola kasir khusus usaha Anda. Kasir tidak dapat melihat HPP maupun margin laba produk.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setInitialPassword(generateTempPassword(12));
            setAddOpen(true);
          }}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Tambah Kasir
        </button>
      </div>

      {createdBanner && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/75 p-4 text-sm text-emerald-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold">Akun kasir baru siap digunakan</p>
              <p className="mt-1 font-mono text-xs text-emerald-900">
                {createdBanner.email} · Password Awal: {createdBanner.password}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void copyText(`Email: ${createdBanner.email}\nPassword Awal: ${createdBanner.password}`)
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-semibold text-emerald-900"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Tersalin' : 'Salin Kredensial'}
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-950">
          {feedback}
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div key={n} className="h-20 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : cashiers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
          Belum ada akun kasir terdaftar untuk usaha Anda.
        </div>
      ) : (
        <div className="space-y-3">
          {cashiersPagination.pageItems.map((c) => (
            <article
              key={c.id}
              className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-bold text-slate-950">{c.name}</h3>
                  <span
                    className={`text-xs font-semibold ${
                      c.isActive ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {c.isActive ? 'Aktif' : 'Nonaktif'}
                  </span>
                  {c.mustChangePassword && (
                    <span className="text-xs font-medium text-amber-700">
                      · Wajib Ganti Password
                    </span>
                  )}
                </div>
                <p className="mt-0.5 font-mono text-xs text-slate-500 truncate">{c.email}</p>
                <p className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
                  {c.activeSessionCount ?? 0} perangkat aktif · Login terakhir:{' '}
                  {formatDateTimeId(c.lastLoginAt)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setResetDone(null);
                    setResetPassword(generateTempPassword(12));
                    setResetTarget(c);
                  }}
                  aria-label={`Reset Password Kasir ${c.name}`}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50/70 px-3.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset Password
                </button>
                <button
                  type="button"
                  disabled={togglingId === c.id}
                  onClick={() => void handleToggleStatus(c)}
                  aria-label={`${c.isActive ? 'Nonaktifkan' : 'Aktifkan'} Kasir ${c.name}`}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                >
                  {c.isActive ? (
                    <>
                      <UserMinus className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      Nonaktifkan
                    </>
                  ) : (
                    <>
                      <UserCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      Aktifkan
                    </>
                  )}
                </button>
              </div>
            </article>
          ))}
          <PaginationBar
            currentPage={cashiersPagination.currentPage}
            totalPages={cashiersPagination.totalPages}
            totalItems={cashiersPagination.totalItems}
            startItem={cashiersPagination.startItem}
            endItem={cashiersPagination.endItem}
            pageSize={cashiersPagination.pageSize}
            onPageChange={cashiersPagination.setPage}
            onPageSizeChange={cashiersPagination.setPageSize}
            pageSizeOptions={[5, 10, 20]}
            itemLabel="kasir"
            standalone
          />
        </div>
      )}

      {/* Modal: Add Cashier */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-cashier-title"
        >
          <div className="w-full rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-md sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h3 id="add-cashier-title" className="font-display text-lg font-bold text-slate-950">
                Tambah Akun Kasir Baru
              </h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                aria-label="Tutup modal tambah kasir"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {error && (
              <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                {error}
              </div>
            )}

            <form onSubmit={handleCreateCashier} className="mt-5 space-y-4">
              <div>
                <label htmlFor="cashier-name" className="block text-sm font-medium text-slate-800">
                  Nama Lengkap Kasir
                </label>
                <input
                  id="cashier-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Reza Mahendra"
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label htmlFor="cashier-email" className="block text-sm font-medium text-slate-800">
                  Email Login Kasir
                </label>
                <input
                  id="cashier-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="kasir2@kopikita.id"
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="cashier-pass" className="text-sm font-medium text-slate-800">
                    Password Awal (Sementara)
                  </label>
                  <button
                    type="button"
                    onClick={() => setInitialPassword(generateTempPassword(12))}
                    className="inline-flex min-h-[34px] items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Generate
                  </button>
                </div>
                <input
                  id="cashier-pass"
                  type="text"
                  required
                  value={initialPassword}
                  onChange={(e) => setInitialPassword(e.target.value)}
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {isSubmitting ? 'Menambahkan...' : 'Simpan Kasir'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Reset Cashier Password */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="owner-reset-cashier-title"
        >
          <div className="w-full rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-md sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="owner-reset-cashier-title" className="font-display text-lg font-bold text-slate-950">
                  Reset Password Kasir
                </h3>
                <p className="text-xs text-slate-500">
                  {resetTarget.name} · {resetTarget.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                aria-label="Tutup modal reset password kasir"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {resetDone ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 p-4 text-xs text-emerald-950">
                  Password kasir berhasil direset. Sebanyak{' '}
                  <strong className="font-mono tabular-nums">{resetDone.revoked}</strong> sesi perangkat aktif telah dicabut paksa.
                </div>
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <code className="font-mono text-sm font-bold text-slate-950">
                    {resetDone.password}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyText(resetDone.password)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Tersalin' : 'Salin'}
                  </button>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setResetTarget(null)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white"
                  >
                    Selesai
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleResetPassword} className="mt-5 space-y-4">
                <p className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs leading-relaxed text-amber-950">
                  Reset password langsung menghentikan semua sesi aktif kasir di perangkat lama dan mewajibkan penggantian password baru saat login berikutnya.
                </p>

                {error && (
                  <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                    {error}
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="owner-reset-pwd" className="text-sm font-medium text-slate-800">
                      Password Sementara Baru
                    </label>
                    <button
                      type="button"
                      onClick={() => setResetPassword(generateTempPassword(12))}
                      className="inline-flex min-h-[34px] items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Generate
                    </button>
                  </div>
                  <input
                    id="owner-reset-pwd"
                    type="text"
                    required
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setResetTarget(null)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-amber-700 px-5 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
                  >
                    {isSubmitting ? 'Mereset...' : 'Reset & Cabut Sesi'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
