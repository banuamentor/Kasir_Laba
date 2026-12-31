import React, { useMemo, useState } from 'react';
import { AlertTriangle, History, Pencil, Plus, Search, TrendingUp, X } from 'lucide-react';
import type { OwnerProductDTO, ProductHppHistoryDTO } from '../../types/kasirlaba';
import { formatDateTimeId, formatRupiah, parseRupiahInput } from '../../utils/kasirlaba';
import { validateHppAgainstSellingPrice } from '../../utils/pos';
import { PaginationBar, usePagination } from '../PaginationBar';

interface ProductsHppManagerProps {
  products: OwnerProductDTO[];
  isLoading: boolean;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
}

export function ProductsHppManager({
  products,
  isLoading,
  authFetch,
  onRefresh,
}: ProductsHppManagerProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Create / Edit Product modal state
  const [editorMode, setEditorMode] = useState<'create' | 'edit' | null>(null);
  const [editingProduct, setEditingProduct] = useState<OwnerProductDTO | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('Kopi');
  const [formSellingPrice, setFormSellingPrice] = useState('');
  const [formInitialHpp, setFormInitialHpp] = useState('');
  const [formActive, setFormActive] = useState(true);

  // Dedicated Update HPP modal state
  const [hppTarget, setHppTarget] = useState<OwnerProductDTO | null>(null);
  const [newHppInput, setNewHppInput] = useState('');
  const [hppReason, setHppReason] = useState('');

  // HPP History modal state
  const [historyTarget, setHistoryTarget] = useState<OwnerProductDTO | null>(null);
  const [historyItems, setHistoryItems] = useState<ProductHppHistoryDTO[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter === 'active' && !p.isActive) return false;
      if (statusFilter === 'inactive' && p.isActive) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    });
  }, [products, search, statusFilter]);

  const productsPagination = usePagination(filteredProducts, 10);
  const historyPagination = usePagination(historyItems, 5);

  const summary = useMemo(() => {
    const active = products.filter((p) => p.isActive);
    const avgMargin =
      active.length > 0
        ? Math.round((active.reduce((acc, p) => acc + p.marginPct, 0) / active.length) * 10) / 10
        : 0;
    return {
      total: products.length,
      activeCount: active.length,
      avgMargin,
    };
  }, [products]);

  const openCreateModal = () => {
    setModalError(null);
    setEditingProduct(null);
    setFormName('');
    setFormCategory('Kopi');
    setFormSellingPrice('');
    setFormInitialHpp('');
    setFormActive(true);
    setEditorMode('create');
  };

  const openEditModal = (product: OwnerProductDTO) => {
    setModalError(null);
    setEditingProduct(product);
    setFormName(product.name);
    setFormCategory(product.category);
    setFormSellingPrice(String(product.sellingPrice));
    setFormActive(product.isActive);
    setEditorMode('edit');
  };

  const openUpdateHppModal = (product: OwnerProductDTO) => {
    setModalError(null);
    setHppTarget(product);
    setNewHppInput(String(product.currentHpp));
    setHppReason('');
  };

  const openHistoryModal = async (product: OwnerProductDTO) => {
    setHistoryTarget(product);
    setHistoryItems([]);
    setHistoryLoading(true);
    try {
      const res = await authFetch(`/api/tenant/products/${product.id}/hpp-history`);
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setHistoryItems(data.history ?? []);
      }
    } finally {
      setHistoryLoading(false);
    }
  };

  const parsedFormSellingPrice = parseRupiahInput(formSellingPrice);
  const effectiveFormHpp =
    editorMode === 'create'
      ? parseRupiahInput(formInitialHpp)
      : (editingProduct?.currentHpp ?? 0);
  const productPricingCheck = validateHppAgainstSellingPrice(
    parsedFormSellingPrice,
    effectiveFormHpp
  );
  const showProductPricingWarning =
    editorMode !== null &&
    formSellingPrice.trim() !== '' &&
    (editorMode === 'edit' || formInitialHpp.trim() !== '') &&
    !productPricingCheck.valid;

  const parsedNewHpp = parseRupiahInput(newHppInput);
  const hppUpdateCheck = hppTarget
    ? validateHppAgainstSellingPrice(hppTarget.sellingPrice, parsedNewHpp)
    : { valid: true, error: null };
  const showHppUpdateWarning =
    hppTarget !== null && newHppInput.trim() !== '' && !hppUpdateCheck.valid;

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const sellingPrice = parseRupiahInput(formSellingPrice);
    const currentHpp =
      editorMode === 'create'
        ? parseRupiahInput(formInitialHpp)
        : (editingProduct?.currentHpp ?? 0);

    const check = validateHppAgainstSellingPrice(sellingPrice, currentHpp);
    if (!check.valid) {
      setModalError(check.error);
      return;
    }

    setIsSubmitting(true);
    try {
      if (editorMode === 'create') {
        const res = await authFetch('/api/tenant/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: formName.trim(),
            category: formCategory.trim(),
            sellingPrice,
            currentHpp,
            isActive: formActive,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setModalError(data.error || 'Gagal menambahkan produk.');
          return;
        }
        setFeedback(`Produk "${formName.trim()}" berhasil ditambahkan.`);
      } else if (editorMode === 'edit' && editingProduct) {
        const res = await authFetch(`/api/tenant/products/${editingProduct.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: formName.trim(),
            category: formCategory.trim(),
            sellingPrice,
            isActive: formActive,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setModalError(data.error || 'Gagal memperbarui produk.');
          return;
        }
        setFeedback(`Detail produk "${formName.trim()}" diperbarui.`);
      }
      setEditorMode(null);
      await onRefresh();
    } catch {
      setModalError('Gagal terhubung ke server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateHpp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hppTarget) return;
    setModalError(null);

    const newHpp = parseRupiahInput(newHppInput);
    const check = validateHppAgainstSellingPrice(hppTarget.sellingPrice, newHpp);
    if (!check.valid) {
      setModalError(check.error);
      return;
    }

    if (hppReason.trim().length < 3) {
      setModalError('Alasan perubahan HPP wajib diisi minimal 3 karakter.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authFetch(`/api/tenant/products/${hppTarget.id}/hpp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newHpp,
          reason: hppReason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setModalError(data.error || 'Gagal memperbarui HPP.');
        return;
      }
      setFeedback(
        `HPP "${hppTarget.name}" diperbarui ke ${formatRupiah(newHpp)} dan dicatat di Riwayat HPP. Transaksi lama tidak berubah.`
      );
      setHppTarget(null);
      await onRefresh();
    } catch {
      setModalError('Gagal menghubungi server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-950">
            Manajemen Produk & HPP Dinamis
          </h2>
          <p className="text-xs text-slate-500">
            {summary.activeCount} produk aktif dari {summary.total} katalog · Rata-rata margin{' '}
            <span className="font-mono font-semibold text-emerald-800 tabular-nums">
              {summary.avgMargin}%
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Tambah Produk
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-950">
          {feedback}
        </div>
      )}

      {/* Search & Status Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama produk atau kategori..."
            aria-label="Cari produk"
            className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          />
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          {(
            [
              ['all', 'Semua'],
              ['active', 'Aktif'],
              ['inactive', 'Nonaktif'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                statusFilter === val
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Product List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-20 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
          Belum ada produk pada filter ini.
        </div>
      ) : (
        <>
          {/* Tablet & Desktop Table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3.5">Produk & Kategori</th>
                  <th className="px-5 py-3.5 text-right">Harga Jual</th>
                  <th className="px-5 py-3.5 text-right">HPP Saat Ini</th>
                  <th className="px-5 py-3.5 text-right">Laba & Margin</th>
                  <th className="px-5 py-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {productsPagination.pageItems.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-slate-950">{p.name}</p>
                      <p className="text-xs text-slate-500">
                        {p.category} ·{' '}
                        <span className={p.isActive ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                          {p.isActive ? 'Aktif di POS' : 'Nonaktif'}
                        </span>
                      </p>
                    </td>
                    <td className="px-5 py-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {formatRupiah(p.sellingPrice)}
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-slate-700 tabular-nums">
                      {formatRupiah(p.currentHpp)}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <p className="font-mono font-semibold text-emerald-800 tabular-nums">
                        {formatRupiah(p.grossProfit)}
                      </p>
                      <p className="font-mono text-xs text-slate-500 tabular-nums">
                        {p.marginPct}% margin
                      </p>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openUpdateHppModal(p)}
                          aria-label={`Update HPP ${p.name}`}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50/70 px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                        >
                          <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                          Update HPP
                        </button>
                        <button
                          type="button"
                          onClick={() => void openHistoryModal(p)}
                          aria-label={`Riwayat HPP ${p.name}`}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          <History className="h-3.5 w-3.5" aria-hidden="true" />
                          Riwayat HPP
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          aria-label={`Edit ${p.name}`}
                          className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {productsPagination.pageItems.map((p) => (
              <article key={p.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-slate-950">{p.name}</h3>
                    <p className="text-xs text-slate-500">
                      {p.category} · {p.isActive ? 'Aktif' : 'Nonaktif'}
                    </p>
                  </div>
                  <p className="font-mono text-sm font-bold text-slate-950 tabular-nums">
                    {formatRupiah(p.sellingPrice)}
                  </p>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs">
                  <div>
                    <span className="text-slate-500">HPP Saat Ini</span>
                    <p className="font-mono font-semibold text-slate-800 tabular-nums">
                      {formatRupiah(p.currentHpp)}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-500">Laba Kotor / Unit</span>
                    <p className="font-mono font-semibold text-emerald-800 tabular-nums">
                      {formatRupiah(p.grossProfit)} ({p.marginPct}%)
                    </p>
                  </div>
                </div>

                <div className="mt-3.5 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => openUpdateHppModal(p)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-emerald-300 bg-emerald-50/70 px-2 text-xs font-semibold text-emerald-900"
                  >
                    Update HPP
                  </button>
                  <button
                    type="button"
                    onClick={() => void openHistoryModal(p)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-2 text-xs font-medium text-slate-700"
                  >
                    Riwayat HPP
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(p)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-2 text-xs font-medium text-slate-700"
                  >
                    Edit Info
                  </button>
                </div>
              </article>
            ))}
          </div>

          <PaginationBar
            currentPage={productsPagination.currentPage}
            totalPages={productsPagination.totalPages}
            totalItems={productsPagination.totalItems}
            startItem={productsPagination.startItem}
            endItem={productsPagination.endItem}
            pageSize={productsPagination.pageSize}
            onPageChange={productsPagination.setPage}
            onPageSizeChange={productsPagination.setPageSize}
            pageSizeOptions={[5, 10, 20, 50]}
            itemLabel="produk"
            standalone
          />
        </>
      )}

      {/* Modal: Create / Edit Product */}
      {editorMode && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-editor-title"
        >
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-md sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h3 id="product-editor-title" className="font-display text-lg font-bold text-slate-950">
                {editorMode === 'create' ? 'Tambah Produk Baru' : 'Edit Info Produk'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorMode(null)}
                aria-label="Tutup modal produk"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {modalError && (
              <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                {modalError}
              </div>
            )}

            <form onSubmit={handleSaveProduct} className="mt-5 space-y-4">
              <div>
                <label htmlFor="prod-name" className="block text-sm font-medium text-slate-800">
                  Nama Produk
                </label>
                <input
                  id="prod-name"
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Contoh: Es Kopi Susu Oat"
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label htmlFor="prod-cat" className="block text-sm font-medium text-slate-800">
                  Kategori
                </label>
                <input
                  id="prod-cat"
                  type="text"
                  required
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                  placeholder="Kopi, Non-Kopi, Makanan, Bakery"
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label htmlFor="prod-price" className="block text-sm font-medium text-slate-800">
                  Harga Jual (Rp)
                </label>
                <input
                  id="prod-price"
                  type="text"
                  inputMode="numeric"
                  required
                  value={formSellingPrice}
                  onChange={(e) => {
                    setFormSellingPrice(e.target.value);
                    if (modalError) setModalError(null);
                  }}
                  placeholder="25000"
                  aria-invalid={showProductPricingWarning || undefined}
                  className={`mt-1.5 block min-h-[46px] w-full rounded-xl border px-3.5 font-mono text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 ${
                    showProductPricingWarning
                      ? 'border-red-400 bg-red-50/40 focus:border-red-600 focus:ring-red-600/20'
                      : 'border-slate-300 focus:border-emerald-700 focus:ring-emerald-700/20'
                  }`}
                />
                {editorMode === 'edit' && editingProduct && (
                  <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                    HPP saat ini: {formatRupiah(editingProduct.currentHpp)} · Estimasi laba:{' '}
                    <span
                      className={
                        parsedFormSellingPrice - editingProduct.currentHpp < 0
                          ? 'font-semibold text-red-700'
                          : 'font-semibold text-emerald-800'
                      }
                    >
                      {formatRupiah(parsedFormSellingPrice - editingProduct.currentHpp)} / unit
                    </span>
                  </p>
                )}
              </div>

              {editorMode === 'create' && (
                <div>
                  <label htmlFor="prod-hpp" className="block text-sm font-medium text-slate-800">
                    HPP Awal (Rp)
                  </label>
                  <input
                    id="prod-hpp"
                    type="text"
                    inputMode="numeric"
                    required
                    value={formInitialHpp}
                    onChange={(e) => {
                      setFormInitialHpp(e.target.value);
                      if (modalError) setModalError(null);
                    }}
                    placeholder="9500"
                    aria-invalid={showProductPricingWarning || undefined}
                    className={`mt-1.5 block min-h-[46px] w-full rounded-xl border px-3.5 font-mono text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 ${
                      showProductPricingWarning
                        ? 'border-red-400 bg-red-50/40 focus:border-red-600 focus:ring-red-600/20'
                        : 'border-slate-300 focus:border-emerald-700 focus:ring-emerald-700/20'
                    }`}
                  />
                  {formSellingPrice.trim() !== '' &&
                    formInitialHpp.trim() !== '' &&
                    !showProductPricingWarning && (
                      <p className="mt-1 font-mono text-xs text-emerald-800 tabular-nums">
                        Estimasi laba kotor: {formatRupiah(parsedFormSellingPrice - effectiveFormHpp)} / unit
                      </p>
                    )}
                </div>
              )}

              {showProductPricingWarning && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-3 text-xs leading-relaxed text-red-900"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                  <span>{productPricingCheck.error}</span>
                </div>
              )}

              <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="h-4 w-4 accent-emerald-700"
                />
                <span>Tampilkan produk ini di layar Kasir POS</span>
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditorMode(null)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || showProductPricingWarning}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Produk'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Dedicated Update HPP */}
      {hppTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="update-hpp-title"
        >
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-md sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="update-hpp-title" className="font-display text-lg font-bold text-slate-950">
                  Update HPP Dinamis
                </h3>
                <p className="text-xs text-slate-500">
                  {hppTarget.name} · Harga jual{' '}
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    {formatRupiah(hppTarget.sellingPrice)}
                  </span>{' '}
                  · HPP saat ini{' '}
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    {formatRupiah(hppTarget.currentHpp)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHppTarget(null)}
                aria-label="Tutup modal update HPP"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
              Perubahan HPP berlaku untuk transaksi ke depan dan dicatat ke <strong>Riwayat HPP</strong>. Nilai modal (snapshot) pada transaksi lama tetap terjaga utuh.
            </div>

            {modalError && (
              <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                {modalError}
              </div>
            )}

            <form onSubmit={handleUpdateHpp} className="mt-4 space-y-4">
              <div>
                <label htmlFor="hpp-new-value" className="block text-sm font-medium text-slate-800">
                  HPP Baru (Rp)
                </label>
                <input
                  id="hpp-new-value"
                  type="text"
                  inputMode="numeric"
                  required
                  value={newHppInput}
                  onChange={(e) => {
                    setNewHppInput(e.target.value);
                    if (modalError) setModalError(null);
                  }}
                  aria-invalid={showHppUpdateWarning || undefined}
                  className={`mt-1.5 block min-h-[46px] w-full rounded-xl border px-3.5 font-mono text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 ${
                    showHppUpdateWarning
                      ? 'border-red-400 bg-red-50/40 focus:border-red-600 focus:ring-red-600/20'
                      : 'border-slate-300 focus:border-emerald-700 focus:ring-emerald-700/20'
                  }`}
                />
                <p
                  className={`mt-1 font-mono text-xs tabular-nums ${
                    showHppUpdateWarning ? 'font-semibold text-red-700' : 'text-slate-500'
                  }`}
                >
                  Estimasi laba baru:{' '}
                  {formatRupiah(hppTarget.sellingPrice - parsedNewHpp)} / unit
                </p>
              </div>

              {showHppUpdateWarning && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-3 text-xs leading-relaxed text-red-900"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                  <span>{hppUpdateCheck.error}</span>
                </div>
              )}

              <div>
                <label htmlFor="hpp-reason" className="block text-sm font-medium text-slate-800">
                  Alasan Perubahan HPP
                </label>
                <input
                  id="hpp-reason"
                  type="text"
                  required
                  value={hppReason}
                  onChange={(e) => setHppReason(e.target.value)}
                  placeholder="Contoh: Harga susu segar naik dari pemasok"
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setHppTarget(null)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || showHppUpdateWarning}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting ? 'Menyimpan HPP...' : 'Simpan HPP Baru'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Riwayat HPP */}
      {historyTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hpp-history-title"
        >
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-lg sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="hpp-history-title" className="font-display text-lg font-bold text-slate-950">
                  Riwayat Perubahan HPP
                </h3>
                <p className="text-xs text-slate-500">
                  {historyTarget.name} · HPP aktif:{' '}
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    {formatRupiah(historyTarget.currentHpp)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                aria-label="Tutup modal riwayat HPP"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5">
              {historyLoading ? (
                <div className="space-y-3">
                  {[1, 2].map((n) => (
                    <div key={n} className="h-16 animate-pulse rounded-xl bg-slate-100" />
                  ))}
                </div>
              ) : historyItems.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
                  Belum ada catatan perubahan HPP untuk produk ini sejak pertama dibuat.
                </div>
              ) : (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="divide-y divide-slate-100">
                    {historyPagination.pageItems.map((h) => {
                      const diff = h.newHpp - h.oldHpp;
                      return (
                        <div key={h.id} className="p-4 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-slate-900 tabular-nums">
                              {formatRupiah(h.oldHpp)} → {formatRupiah(h.newHpp)}
                            </span>
                            <span
                              className={`font-mono font-semibold tabular-nums ${
                                diff > 0 ? 'text-amber-800' : 'text-emerald-700'
                              }`}
                            >
                              {diff > 0 ? `+${formatRupiah(diff)}` : formatRupiah(diff)}
                            </span>
                          </div>
                          <p className="mt-1.5 text-sm text-slate-700">{h.reason}</p>
                          <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                            {formatDateTimeId(h.effectiveFrom)} · oleh {h.changedByName || 'Owner'}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                  <PaginationBar
                    currentPage={historyPagination.currentPage}
                    totalPages={historyPagination.totalPages}
                    totalItems={historyPagination.totalItems}
                    startItem={historyPagination.startItem}
                    endItem={historyPagination.endItem}
                    pageSize={historyPagination.pageSize}
                    onPageChange={historyPagination.setPage}
                    onPageSizeChange={historyPagination.setPageSize}
                    pageSizeOptions={[5, 10, 20]}
                    itemLabel="riwayat"
                    compact
                  />
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
