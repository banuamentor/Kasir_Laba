import React, { useState } from 'react';
import { ArrowLeft, Check, Eye, EyeOff, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getDashboardPathForRole, getRoleLabel, validatePasswordStrength } from '../utils/kasirlaba';

interface ChangePasswordPageProps {
  onNavigate: (path: string) => void;
}

export function ChangePasswordPage({ onNavigate }: ChangePasswordPageProps) {
  const { user, authFetch, updateUser } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!user) return null;

  const strength = validatePasswordStrength(newPassword);
  const dashboardPath = getDashboardPathForRole(user.role);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('Semua kolom password wajib diisi.');
      return;
    }

    if (!strength.valid) {
      setError(`Password baru belum memenuhi syarat: ${strength.errors.join(', ')}.`);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password baru tidak cocok.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal memperbarui password.');
        return;
      }

      if (data.user) {
        updateUser(data.user);
      } else {
        updateUser({ ...user, mustChangePassword: false });
      }
      setSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      setError('Terjadi kesalahan jaringan saat mengubah password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            onClick={() => onNavigate(dashboardPath)}
            className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Kembali ke Dashboard
          </button>
          <span className="text-xs text-slate-500 truncate">
            {user.email} · {getRoleLabel(user.role)}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-10 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-950">Ubah Password Akun</h1>
              <p className="text-sm text-slate-600">
                Perbarui password untuk {user.name}
              </p>
            </div>
          </div>

          {user.mustChangePassword && !success && (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              Anda sedang menggunakan password awal/sementara. Setelah password baru tersimpan, status wajib ganti password akan otomatis dihapus dan sesi perangkat lain akan diamankan.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
            >
              {error}
            </div>
          )}

          {success ? (
            <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50/70 p-5">
              <div className="flex items-center gap-2 font-semibold text-emerald-900">
                <Check className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                <span>Password berhasil diperbarui</span>
              </div>
              <p className="mt-2 text-sm text-emerald-900/90">
                Password baru Anda sudah aktif. Sesi perangkat ini tetap terhubung tanpa perlu masuk ulang.
              </p>
              <button
                type="button"
                onClick={() => onNavigate(dashboardPath)}
                className="mt-5 inline-flex min-h-[46px] items-center justify-center rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
              >
                Lanjut ke Dashboard
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
              <div>
                <label htmlFor="current-password" className="block text-sm font-medium text-slate-800">
                  Password Saat Ini
                </label>
                <input
                  id="current-password"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Masukkan password saat ini / sementara"
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label htmlFor="new-password" className="block text-sm font-medium text-slate-800">
                  Password Baru
                </label>
                <input
                  id="new-password"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 8 karakter kombinasi huruf & angka"
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />

                <ul className="mt-2.5 grid grid-cols-2 gap-1.5 text-xs">
                  <li className={strength.hasMinLength ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                    {strength.hasMinLength ? '✓ ' : '· '}Min. 8 karakter
                  </li>
                  <li className={strength.hasUppercase ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                    {strength.hasUppercase ? '✓ ' : '· '}Huruf besar (A-Z)
                  </li>
                  <li className={strength.hasLowercase ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                    {strength.hasLowercase ? '✓ ' : '· '}Huruf kecil (a-z)
                  </li>
                  <li className={strength.hasNumber ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                    {strength.hasNumber ? '✓ ' : '· '}Angka (0-9)
                  </li>
                </ul>
              </div>

              <div>
                <label htmlFor="confirm-password" className="block text-sm font-medium text-slate-800">
                  Konfirmasi Password Baru
                </label>
                <input
                  id="confirm-password"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ketik ulang password baru"
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setShowPasswords((prev) => !prev)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  {showPasswords ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{showPasswords ? 'Sembunyikan password' : 'Tampilkan password'}</span>
                </button>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
              >
                {isSubmitting ? 'Menyimpan...' : 'Simpan Password Baru'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
