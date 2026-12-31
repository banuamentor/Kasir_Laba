import React, { useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import type { MarketingChannelDTO } from '../../types/kasirlaba';
import { formatRupiah, parseRupiahInput } from '../../utils/kasirlaba';

interface ChannelsManagerProps {
  channels: MarketingChannelDTO[];
  isLoading: boolean;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
}

export function ChannelsManager({
  channels,
  isLoading,
  authFetch,
  onRefresh,
}: ChannelsManagerProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MarketingChannelDTO | null>(null);
  const [name, setName] = useState('');
  const [commissionInput, setCommissionInput] = useState('0');
  const [fixedFeeInput, setFixedFeeInput] = useState('0');
  const [isDefault, setIsDefault] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const openCreate = () => {
    setError(null);
    setEditing(null);
    setName('');
    setCommissionInput('0');
    setFixedFeeInput('0');
    setIsDefault(false);
    setModalOpen(true);
  };

  const openEdit = (ch: MarketingChannelDTO) => {
    setError(null);
    setEditing(ch);
    setName(ch.name);
    setCommissionInput(String(ch.commissionPct));
    setFixedFeeInput(String(ch.fixedFee));
    setIsDefault(ch.isDefault);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedPct = Number(commissionInput.replace(',', '.'));
    if (Number.isNaN(parsedPct) || parsedPct < 0 || parsedPct > 100) {
      setError('Persentase komisi harus antara 0 sampai 100.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        commissionPct: Math.round(parsedPct * 100) / 100,
        fixedFee: parseRupiahInput(fixedFeeInput),
        isDefault,
      };

      const url = editing ? `/api/tenant/channels/${editing.id}` : '/api/tenant/channels';
      const method = editing ? 'PATCH' : 'POST';

      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal menyimpan kanal pemasaran.');
        return;
      }

      setFeedback(
        editing
          ? `Kanal "${payload.name}" berhasil diperbarui.`
          : `Kanal "${payload.name}" berhasil ditambahkan.`
      );
      setModalOpen(false);
      await onRefresh();
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (ch: MarketingChannelDTO) => {
    setFeedback(null);
    const res = await authFetch(`/api/tenant/channels/${ch.id}`, {
      method: 'DELETE',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setFeedback(data.error || 'Gagal menghapus kanal.');
      return;
    }
    setFeedback(`Kanal "${ch.name}" dihapus.`);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-950">Kanal Pemasaran & Komisi</h2>
          <p className="text-xs text-slate-500">
            Atur potongan komisi persentase dan biaya tetap per kanal agar nilai terima bersih akurat.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Tambah Kanal
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-950">
          {feedback}
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-16 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {channels.map((ch) => (
            <article
              key={ch.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-slate-950">{ch.name}</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {ch.isDefault ? 'Kanal Default POS' : 'Kanal Opsional'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-base font-bold text-slate-950 tabular-nums">
                    {ch.commissionPct}%
                  </p>
                  <p className="font-mono text-xs text-slate-500 tabular-nums">
                    Tetap: {formatRupiah(ch.fixedFee)}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => openEdit(ch)}
                  aria-label={`Ubah kanal ${ch.name}`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Ubah
                </button>
                {!ch.isDefault && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(ch)}
                    aria-label={`Hapus kanal ${ch.name}`}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Hapus
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="channel-modal-title"
        >
          <div className="w-full rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-md sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h3 id="channel-modal-title" className="font-display text-lg font-bold text-slate-950">
                {editing ? 'Ubah Kanal Pemasaran' : 'Tambah Kanal Pemasaran'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup modal kanal"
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

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <div>
                <label htmlFor="ch-name" className="block text-sm font-medium text-slate-800">
                  Nama Kanal
                </label>
                <input
                  id="ch-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: ShopeeFood"
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ch-pct" className="block text-sm font-medium text-slate-800">
                    Komisi (%)
                  </label>
                  <input
                    id="ch-pct"
                    type="text"
                    inputMode="decimal"
                    required
                    value={commissionInput}
                    onChange={(e) => setCommissionInput(e.target.value)}
                    placeholder="20"
                    className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
                <div>
                  <label htmlFor="ch-fixed" className="block text-sm font-medium text-slate-800">
                    Biaya Tetap (Rp)
                  </label>
                  <input
                    id="ch-fixed"
                    type="text"
                    inputMode="numeric"
                    value={fixedFeeInput}
                    onChange={(e) => setFixedFeeInput(e.target.value)}
                    placeholder="0"
                    className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
              </div>

              <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                  className="h-4 w-4 accent-emerald-700"
                />
                <span>Jadikan kanal default saat membuka POS</span>
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Kanal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
