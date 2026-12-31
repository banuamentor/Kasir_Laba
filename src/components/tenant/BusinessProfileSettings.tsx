import React, { useEffect, useState } from 'react';
import { ImagePlus, Save, Store, Trash2 } from 'lucide-react';
import type { TenantInfo } from '../../types/kasirlaba';
import { compressLogoFileToBase64 } from '../../utils/image-compress';

interface BusinessProfileSettingsProps {
  tenant: TenantInfo;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onUpdated: (updatedTenant: TenantInfo) => void;
}

export function BusinessProfileSettings({
  tenant,
  authFetch,
  onUpdated,
}: BusinessProfileSettingsProps) {
  const [name, setName] = useState(tenant.name);
  const [businessType, setBusinessType] = useState(tenant.businessType);
  const [address, setAddress] = useState(tenant.address || '');
  const [whatsappNumber, setWhatsappNumber] = useState(
    tenant.whatsappNumber || tenant.phone || ''
  );
  const [bankInfo, setBankInfo] = useState(tenant.bankInfo || '');
  const [logoBase64, setLogoBase64] = useState<string | null>(tenant.logoBase64 || null);
  const [logoKb, setLogoKb] = useState<number | null>(() =>
    tenant.logoBase64 ? Math.max(1, Math.round((tenant.logoBase64.length * 0.75) / 1024)) : null
  );

  const [isCompressing, setIsCompressing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    setName(tenant.name);
    setBusinessType(tenant.businessType);
    setAddress(tenant.address || '');
    setWhatsappNumber(tenant.whatsappNumber || tenant.phone || '');
    setBankInfo(tenant.bankInfo || '');
    setLogoBase64(tenant.logoBase64 || null);
    setLogoKb(
      tenant.logoBase64 ? Math.max(1, Math.round((tenant.logoBase64.length * 0.75) / 1024)) : null
    );
  }, [tenant]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setSuccess(null);
    setIsCompressing(true);
    try {
      const compressed = await compressLogoFileToBase64(file);
      setLogoBase64(compressed.dataUrl);
      setLogoKb(Math.max(1, Math.round(compressed.byteSize / 1024)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses logo usaha.');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setIsSaving(true);

    try {
      const res = await authFetch('/api/tenant/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          businessType: businessType.trim() || undefined,
          address: address.trim() || null,
          phone: whatsappNumber.trim() || null,
          whatsappNumber: whatsappNumber.trim() || null,
          bankInfo: bankInfo.trim() || null,
          logoBase64,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal menyimpan profil usaha.');
        return;
      }

      onUpdated(data.tenant as TenantInfo);
      setSuccess('Profil usaha tersimpan dan otomatis digunakan pada Kop PDF Laporan & Invoice.');
    } catch {
      setError('Gagal terhubung ke server saat menyimpan profil usaha.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Store className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          <div>
            <h3 className="text-base font-bold text-slate-950">
              Profil Usaha (Kop Laporan PDF & Invoice)
            </h3>
            <p className="text-xs text-slate-500">
              Logo dikompres otomatis di browser (&lt; 100 KB) dan disimpan aman di database Cloud SQL.
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {/* Logo Upload Row */}
        <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
            {logoBase64 ? (
              <img
                src={logoBase64}
                alt={`Logo ${name}`}
                className="h-full w-full object-contain p-1"
              />
            ) : (
              <Store className="h-7 w-7 text-slate-300" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">Logo Usaha</p>
            <p className="text-xs text-slate-500">
              Format PNG, JPG, atau WebP. Otomatis dikecilkan di bawah 100 KB.
              {logoKb !== null && (
                <span className="ml-1 font-mono font-semibold text-emerald-800 tabular-nums">
                  · Aktif ({logoKb} KB)
                </span>
              )}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                <ImagePlus className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>{isCompressing ? 'Mengompres...' : logoBase64 ? 'Ganti Logo' : 'Unggah Logo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="sr-only"
                />
              </label>
              {logoBase64 && (
                <button
                  type="button"
                  onClick={() => {
                    setLogoBase64(null);
                    setLogoKb(null);
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Hapus Logo
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="bp-name" className="block text-xs font-semibold text-slate-700">
              Nama Usaha
            </label>
            <input
              id="bp-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>

          <div>
            <label htmlFor="bp-type" className="block text-xs font-semibold text-slate-700">
              Jenis Usaha
            </label>
            <input
              id="bp-type"
              type="text"
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
              placeholder="Misal: Kedai Kopi & Bakery"
              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>

          <div>
            <label htmlFor="bp-wa" className="block text-xs font-semibold text-slate-700">
              Nomor WhatsApp Usaha
            </label>
            <input
              id="bp-wa"
              type="tel"
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
              placeholder="0812-8840-1122"
              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>

          <div>
            <label htmlFor="bp-address" className="block text-xs font-semibold text-slate-700">
              Alamat Gerai
            </label>
            <input
              id="bp-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Jl. Kemang Raya No. 18, Jakarta Selatan"
              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>
        </div>

        <div>
          <label htmlFor="bp-bank" className="block text-xs font-semibold text-slate-700">
            Info Rekening Bank / Catatan QRIS (tampil di Invoice Pelanggan)
          </label>
          <textarea
            id="bp-bank"
            rows={2}
            value={bankInfo}
            onChange={(e) => setBankInfo(e.target.value)}
            placeholder="Contoh: BCA 5420-8812-90 a.n. Kopi Kita Nusantara · QRIS resmi tersedia di kasir"
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-900"
          >
            {error}
          </div>
        )}
        {success && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900"
          >
            {success}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSaving || isCompressing}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {isSaving ? 'Menyimpan...' : 'Simpan Profil Usaha'}
          </button>
        </div>
      </form>
    </section>
  );
}
