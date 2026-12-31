import React, { useState } from 'react';
import { Check, Copy, KeyRound, RefreshCw, ShieldAlert, X } from 'lucide-react';
import type { AdminUserRow, ResetPasswordReason } from '../../types/kasirlaba';
import { generateTempPassword, getRoleLabel, validatePasswordStrength } from '../../utils/kasirlaba';

interface ResetPasswordModalProps {
  targetUser: AdminUserRow;
  onClose: () => void;
  onSubmitReset: (payload: {
    userId: number;
    newPassword: string;
    reason: ResetPasswordReason;
    note: string;
  }) => Promise<{ revokedSessionsCount: number }>;
}

export function ResetPasswordModal({
  targetUser,
  onClose,
  onSubmitReset,
}: ResetPasswordModalProps) {
  const [newPassword, setNewPassword] = useState(() => generateTempPassword(12));
  const [reason, setReason] = useState<ResetPasswordReason>('Permintaan Pengguna');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [completed, setCompleted] = useState<{ revokedCount: number; password: string } | null>(null);

  const strength = validatePasswordStrength(newPassword);

  const handleGenerate = () => {
    setNewPassword(generateTempPassword(12));
    setCopied(false);
    setError(null);
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard permission unavailable
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!strength.valid) {
      setError(`Password sementara belum memenuhi syarat: ${strength.errors.join(', ')}.`);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await onSubmitReset({
        userId: targetUser.id,
        newPassword,
        reason,
        note,
      });
      setCompleted({
        revokedCount: result.revokedSessionsCount,
        password: newPassword,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mereset password pengguna.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-password-modal-title"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-lg sm:rounded-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="reset-password-modal-title" className="text-lg font-bold text-slate-950">
                Reset Password Pengguna
              </h2>
              <p className="text-xs text-slate-500">
                {targetUser.name} · {targetUser.email} · {getRoleLabel(targetUser.role)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal reset password"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {completed ? (
          <div className="mt-6">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-950">
              <p className="font-semibold">Password berhasil direset & tercatat di Audit Log</p>
              <p className="mt-1 text-emerald-900">
                Sebanyak <strong className="font-mono tabular-nums">{completed.revokedCount}</strong> sesi aktif telah dicabut paksa. Status wajib ganti password kini aktif.
              </p>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-medium text-slate-500">Password Sementara Baru</p>
              <div className="mt-1.5 flex items-center justify-between gap-3">
                <code className="font-mono text-base font-semibold text-slate-950">
                  {completed.password}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy(completed.password)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Salin Password
                    </>
                  )}
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Bagikan password sementara ini melalui saluran aman kepada pengguna.
              </p>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Selesai
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-5" noValidate>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs leading-relaxed text-amber-950">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <p>
                  Aksi ini akan <strong>langsung mencabut seluruh sesi aktif</strong> pengguna di semua HP, tablet, dan PC ({targetUser.activeSessionCount} sesi aktif saat ini), mengaktifkan <strong>Wajib Ganti Password</strong>, dan mencatatnya ke Audit Log.
                </p>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
              >
                {error}
              </div>
            )}

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="reset-temp-password" className="text-sm font-medium text-slate-800">
                  Password Sementara Baru
                </label>
                <button
                  type="button"
                  onClick={handleGenerate}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Generate Password
                </button>
              </div>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="reset-temp-password"
                  type="text"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="block min-h-[46px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
                <button
                  type="button"
                  onClick={() => handleCopy(newPassword)}
                  aria-label="Salin password sementara"
                  className="inline-flex min-h-[46px] min-w-[46px] items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                >
                  {copied ? <Check className="h-4 w-4 text-emerald-700" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
              {!strength.valid && (
                <p className="mt-1.5 text-xs text-red-700">
                  Syarat: {strength.errors.join(', ')}
                </p>
              )}
            </div>

            <fieldset>
              <legend className="text-sm font-medium text-slate-800">Alasan Reset Password</legend>
              <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {(['Permintaan Pengguna', 'Kebijakan Admin'] as ResetPasswordReason[]).map((opt) => (
                  <label
                    key={opt}
                    className={`flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors ${
                      reason === opt
                        ? 'border-emerald-700 bg-emerald-50/70 text-emerald-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="reset-reason"
                      value={opt}
                      checked={reason === opt}
                      onChange={() => setReason(opt)}
                      className="h-4 w-4 accent-emerald-700"
                    />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor="reset-note" className="block text-sm font-medium text-slate-800">
                Catatan Tambahan <span className="font-normal text-slate-400">(opsional)</span>
              </label>
              <input
                id="reset-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Contoh: HP kasir hilang atau lupa password"
                className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>

            <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-amber-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-amber-800 disabled:opacity-60 whitespace-nowrap"
              >
                {isSubmitting ? 'Mereset & Mencabut Sesi...' : 'Konfirmasi Reset Password'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
