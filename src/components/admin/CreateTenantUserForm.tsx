import React, { useState } from 'react';
import { Building2, Check, Copy, RefreshCw, UserPlus } from 'lucide-react';
import type { TenantInfo, TenantPlan } from '../../types/kasirlaba';
import {
  PLAN_MONTHLY_FEE_RP,
  formatRupiah,
  generateTempPassword,
  parseRupiahInput,
  validatePasswordStrength,
} from '../../utils/kasirlaba';

interface CreateTenantUserFormProps {
  tenants: TenantInfo[];
  initialTenantId?: number | null;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onCreated: () => Promise<void>;
}

type FormMode = 'tenant' | 'user';

export function CreateTenantUserForm({
  tenants,
  initialTenantId,
  authFetch,
  onCreated,
}: CreateTenantUserFormProps) {
  const [mode, setMode] = useState<FormMode>(initialTenantId ? 'user' : 'tenant');

  // Tenant + Owner fields
  const [tenantName, setTenantName] = useState('');
  const [businessType, setBusinessType] = useState('Kuliner & Kopi');
  const [plan, setPlan] = useState<TenantPlan>('starter');
  const [revenueTargetInput, setRevenueTargetInput] = useState('25000000');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState(() => generateTempPassword(12));

  // Add User to Existing Tenant fields
  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    initialTenantId ? String(initialTenantId) : tenants[0] ? String(tenants[0].id) : ''
  );
  const [userRole, setUserRole] = useState<'owner' | 'cashier'>('cashier');
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userPassword, setUserPassword] = useState(() => generateTempPassword(12));

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [createdResult, setCreatedResult] = useState<{
    title: string;
    email: string;
    password: string;
    tenantName: string;
    roleLabel: string;
  } | null>(null);

  const handleCopyCredentials = async (email: string, password: string) => {
    try {
      await navigator.clipboard.writeText(`Email: ${email}\nPassword Awal: ${password}`);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // Ignore if clipboard blocked
    }
  };

  const handleSubmitTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreatedResult(null);

    const strength = validatePasswordStrength(ownerPassword);
    if (!strength.valid) {
      setError(`Password awal owner belum memenuhi syarat: ${strength.errors.join(', ')}.`);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authFetch('/api/admin/tenants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantName: tenantName.trim(),
          businessType: businessType.trim(),
          plan,
          monthlyRevenueTargetRp: parseRupiahInput(revenueTargetInput),
          phone: phone.trim() || undefined,
          address: address.trim() || undefined,
          ownerName: ownerName.trim(),
          ownerEmail: ownerEmail.trim(),
          ownerPassword,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal membuat tenant baru.');
        return;
      }

      setCreatedResult({
        title: 'Tenant & Akun Owner Berhasil Dibuat',
        email: data.owner.email,
        password: ownerPassword,
        tenantName: data.tenant.name,
        roleLabel: 'Owner UMKM (Wajib Ganti Password)',
      });
      setTenantName('');
      setPhone('');
      setAddress('');
      setOwnerName('');
      setOwnerEmail('');
      setOwnerPassword(generateTempPassword(12));
      await onCreated();
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreatedResult(null);

    if (!selectedTenantId) {
      setError('Silakan pilih tenant terlebih dahulu.');
      return;
    }

    const strength = validatePasswordStrength(userPassword);
    if (!strength.valid) {
      setError(`Password awal pengguna belum memenuhi syarat: ${strength.errors.join(', ')}.`);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authFetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId: Number(selectedTenantId),
          role: userRole,
          name: userName.trim(),
          email: userEmail.trim(),
          password: userPassword,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal menambahkan pengguna.');
        return;
      }

      setCreatedResult({
        title: 'Akun Pengguna Baru Berhasil Ditambahkan',
        email: data.user.email,
        password: userPassword,
        tenantName: data.user.tenantName,
        roleLabel: `${userRole === 'owner' ? 'Owner UMKM' : 'Kasir'} (Wajib Ganti Password)`,
      });
      setUserName('');
      setUserEmail('');
      setUserPassword(generateTempPassword(12));
      await onCreated();
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Mode Switcher */}
      <div className="inline-flex w-full rounded-xl bg-slate-100 p-1 sm:w-auto">
        <button
          type="button"
          onClick={() => {
            setMode('tenant');
            setError(null);
          }}
          className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors whitespace-nowrap sm:flex-initial ${
            mode === 'tenant'
              ? 'bg-white text-slate-950 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Building2 className="h-4 w-4" aria-hidden="true" />
          Tenant + Owner Baru
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('user');
            setError(null);
            if (!selectedTenantId && tenants[0]) {
              setSelectedTenantId(String(tenants[0].id));
            }
          }}
          className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors whitespace-nowrap sm:flex-initial ${
            mode === 'user'
              ? 'bg-white text-slate-950 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Pengguna ke Tenant Ada
        </button>
      </div>

      {createdResult && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-emerald-950">{createdResult.title}</p>
              <p className="mt-0.5 text-xs text-emerald-900">
                {createdResult.tenantName} · {createdResult.roleLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopyCredentials(createdResult.email, createdResult.password)}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 whitespace-nowrap"
            >
              {copiedKey ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Kredensial Tersalin
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Salin Kredensial
                </>
              )}
            </button>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-emerald-200/80 bg-white/80 p-3.5 text-xs sm:grid-cols-2">
            <div>
              <span className="text-slate-500">Email Login:</span>
              <p className="mt-0.5 font-mono font-semibold text-slate-900">{createdResult.email}</p>
            </div>
            <div>
              <span className="text-slate-500">Password Awal:</span>
              <p className="mt-0.5 font-mono font-semibold text-slate-900">{createdResult.password}</p>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {error}
        </div>
      )}

      {mode === 'tenant' ? (
        <form
          onSubmit={handleSubmitTenant}
          className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8"
        >
          <h2 className="text-lg font-bold text-slate-950">Daftarkan Tenant UMKM & Owner Baru</h2>
          <p className="mt-1 text-sm text-slate-600">
            Akun Owner baru otomatis diaktifkan dengan status Wajib Ganti Password saat login pertama.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="new-tenant-name" className="block text-sm font-medium text-slate-800">
                Nama Usaha / Tenant
              </label>
              <input
                id="new-tenant-name"
                type="text"
                required
                value={tenantName}
                onChange={(e) => setTenantName(e.target.value)}
                placeholder="Contoh: Bakmi Jawa Mas Roni"
                className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>

            <div>
              <label htmlFor="new-tenant-type" className="block text-sm font-medium text-slate-800">
                Jenis Usaha
              </label>
              <input
                id="new-tenant-type"
                type="text"
                required
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value)}
                placeholder="Contoh: Kuliner, Kopi, Retail"
                className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>

            <div>
              <label htmlFor="new-tenant-plan" className="block text-sm font-medium text-slate-800">
                Paket Langganan
              </label>
              <select
                id="new-tenant-plan"
                value={plan}
                onChange={(e) => setPlan(e.target.value as TenantPlan)}
                className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              >
                <option value="starter">
                  UMKM Starter — {formatRupiah(PLAN_MONTHLY_FEE_RP.starter)}/bln
                </option>
                <option value="pro">
                  UMKM Pro — {formatRupiah(PLAN_MONTHLY_FEE_RP.pro)}/bln
                </option>
              </select>
            </div>

            <div>
              <label htmlFor="new-tenant-target" className="block text-sm font-medium text-slate-800">
                Target Omzet Bulanan (Rp)
              </label>
              <input
                id="new-tenant-target"
                type="text"
                inputMode="numeric"
                value={revenueTargetInput}
                onChange={(e) => setRevenueTargetInput(e.target.value)}
                className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
              <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                Tersimpan BIGINT: {formatRupiah(parseRupiahInput(revenueTargetInput))}
              </p>
            </div>

            <div>
              <label htmlFor="new-tenant-phone" className="block text-sm font-medium text-slate-800">
                Nomor WhatsApp Usaha <span className="font-normal text-slate-400">(opsional)</span>
              </label>
              <input
                id="new-tenant-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812-xxxx-xxxx"
                className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>

            <div>
              <label htmlFor="new-tenant-address" className="block text-sm font-medium text-slate-800">
                Alamat Gerai <span className="font-normal text-slate-400">(opsional)</span>
              </label>
              <input
                id="new-tenant-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Kota / alamat singkat"
                className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>
          </div>

          <div className="my-6 border-t border-slate-100 pt-6">
            <h3 className="text-sm font-bold text-slate-900">Akun Owner Pertama</h3>
            <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="new-owner-name" className="block text-sm font-medium text-slate-800">
                  Nama Lengkap Owner
                </label>
                <input
                  id="new-owner-name"
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Contoh: Roni Wijaya"
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label htmlFor="new-owner-email" className="block text-sm font-medium text-slate-800">
                  Email Login Owner
                </label>
                <input
                  id="new-owner-email"
                  type="email"
                  required
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="owner@bakmimasroni.id"
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="new-owner-password" className="text-sm font-medium text-slate-800">
                    Password Awal (Sementara)
                  </label>
                  <button
                    type="button"
                    onClick={() => setOwnerPassword(generateTempPassword(12))}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Generate Password
                  </button>
                </div>
                <input
                  id="new-owner-password"
                  type="text"
                  required
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-emerald-700 px-6 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60 sm:w-auto"
            >
              {isSubmitting ? 'Menyimpan Tenant...' : 'Buat Tenant & Akun Owner'}
            </button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={handleSubmitUser}
          className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8"
        >
          <h2 className="text-lg font-bold text-slate-950">Tambah Pengguna ke Tenant Terdaftar</h2>
          <p className="mt-1 text-sm text-slate-600">
            Tambahkan Owner tambahan atau Kasir baru. Pengaturan wajib ganti password aktif otomatis.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="add-user-tenant" className="block text-sm font-medium text-slate-800">
                Pilih Tenant UMKM
              </label>
              <select
                id="add-user-tenant"
                required
                value={selectedTenantId}
                onChange={(e) => setSelectedTenantId(e.target.value)}
                className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              >
                <option value="">-- Pilih Tenant --</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.plan === 'pro' ? 'Pro' : 'Starter'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="add-user-role" className="block text-sm font-medium text-slate-800">
                Peran Pengguna
              </label>
              <select
                id="add-user-role"
                value={userRole}
                onChange={(e) => setUserRole(e.target.value as 'owner' | 'cashier')}
                className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              >
                <option value="cashier">Kasir</option>
                <option value="owner">Owner UMKM</option>
              </select>
            </div>

            <div>
              <label htmlFor="add-user-name" className="block text-sm font-medium text-slate-800">
                Nama Lengkap
              </label>
              <input
                id="add-user-name"
                type="text"
                required
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="Contoh: Dika Pratama"
                className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>

            <div>
              <label htmlFor="add-user-email" className="block text-sm font-medium text-slate-800">
                Alamat Email
              </label>
              <input
                id="add-user-email"
                type="email"
                required
                value={userEmail}
                onChange={(e) => setUserEmail(e.target.value)}
                placeholder="kasir2@kopikita.id"
                className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between">
                <label htmlFor="add-user-password" className="text-sm font-medium text-slate-800">
                  Password Awal (Sementara)
                </label>
                <button
                  type="button"
                  onClick={() => setUserPassword(generateTempPassword(12))}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Generate Password
                </button>
              </div>
              <input
                id="add-user-password"
                type="text"
                required
                value={userPassword}
                onChange={(e) => setUserPassword(e.target.value)}
                className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>
          </div>

          <div className="mt-6 flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-emerald-700 px-6 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60 sm:w-auto"
            >
              {isSubmitting ? 'Menambahkan Pengguna...' : 'Simpan Pengguna Baru'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
