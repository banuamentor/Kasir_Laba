import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Pencil, Plus, Repeat, Trash2, Wallet, X } from 'lucide-react';
import type { ExpensesListResponse, OperationalExpenseDTO } from '../../types/kasirlaba';
import {
  OPEX_CATEGORIES,
  formatDateOnlyId,
  formatMonthLabelId,
  toLocalDateInputValue,
  toLocalMonthInputValue,
} from '../../utils/bookkeeping';
import { formatRupiah, parseRupiahInput } from '../../utils/kasirlaba';
import { PaginationBar, usePagination } from '../PaginationBar';

interface OpexBookManagerProps {
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  refreshSignal: number;
}

export function OpexBookManager({ authFetch, refreshSignal }: OpexBookManagerProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    toLocalMonthInputValue(new Date())
  );
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const [data, setData] = useState<ExpensesListResponse>({
    expenses: [],
    summary: { totalAmount: 0, recurringAmount: 0, recurringCount: 0, count: 0 },
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isCopying, setIsCopying] = useState(false);

  // Inline delete confirmation state (never window.confirm)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // Add / Edit single-screen modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<OperationalExpenseDTO | null>(null);
  const [formCategory, setFormCategory] = useState<string>(OPEX_CATEGORIES[0]);
  const [formAmount, setFormAmount] = useState('');
  const [formDate, setFormDate] = useState(() => toLocalDateInputValue(new Date()));
  const [formRecurring, setFormRecurring] = useState(false);
  const [formNotes, setFormNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const loadExpenses = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      qs.set('month', showAllMonths ? 'all' : selectedMonth);
      if (selectedCategory !== 'all') {
        qs.set('category', selectedCategory);
      }
      const res = await authFetch(`/api/tenant/expenses?${qs.toString()}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Gagal memuat buku biaya operasional.');
        return;
      }
      setData(json as ExpensesListResponse);
    } catch {
      setError('Gagal terhubung ke server.');
    } finally {
      setIsLoading(false);
    }
  }, [authFetch, selectedMonth, showAllMonths, selectedCategory]);

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses, refreshSignal]);

  const expensesPagination = usePagination(data.expenses, 10);

  const openCreateModal = () => {
    setEditingExpense(null);
    setFormCategory(OPEX_CATEGORIES[0]);
    setFormAmount('');
    setFormDate(toLocalDateInputValue(new Date()));
    setFormRecurring(false);
    setFormNotes('');
    setModalError(null);
    setEditorOpen(true);
  };

  const openEditModal = (exp: OperationalExpenseDTO) => {
    setEditingExpense(exp);
    setFormCategory(exp.category);
    setFormAmount(String(exp.amount));
    setFormDate(exp.expenseDate);
    setFormRecurring(exp.isRecurring);
    setFormNotes(exp.notes ?? '');
    setModalError(null);
    setEditorOpen(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const amount = parseRupiahInput(formAmount);
    if (amount <= 0) {
      setModalError('Nominal pengeluaran harus lebih dari Rp 0.');
      return;
    }

    setIsSubmitting(true);
    try {
      const url = editingExpense
        ? `/api/tenant/expenses/${editingExpense.id}`
        : '/api/tenant/expenses';
      const method = editingExpense ? 'PATCH' : 'POST';

      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: formCategory,
          amount,
          expenseDate: formDate,
          isRecurring: formRecurring,
          notes: formNotes.trim() || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setModalError(json.error || 'Gagal menyimpan biaya operasional.');
        return;
      }

      setEditorOpen(false);
      setFeedback(
        editingExpense
          ? 'Catatan biaya operasional berhasil diperbarui.'
          : 'Biaya operasional baru berhasil dicatat.'
      );
      await loadExpenses();
    } catch {
      setModalError('Gagal terhubung ke server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyRecurring = async () => {
    setError(null);
    setFeedback(null);
    setIsCopying(true);
    try {
      const res = await authFetch('/api/tenant/expenses/copy-recurring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetMonth: selectedMonth }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Gagal menyalin biaya rutin bulan lalu.');
        return;
      }

      const targetLabel = formatMonthLabelId(selectedMonth);
      const prevLabel = formatMonthLabelId(json.previousMonth || '');
      if (json.copiedCount > 0) {
        setFeedback(
          `${json.copiedCount} biaya rutin dari ${prevLabel} berhasil disalin ke ${targetLabel}${
            json.skippedCount > 0 ? ` (${json.skippedCount} sudah ada sebelumnya).` : '.'
          }`
        );
      } else if (json.skippedCount > 0) {
        setFeedback(`Semua biaya rutin dari ${prevLabel} sudah disalin ke ${targetLabel}.`);
      } else {
        setFeedback(`Belum ada biaya bertanda "Biaya Rutin Bulanan" pada ${prevLabel}.`);
      }

      if (showAllMonths) setShowAllMonths(false);
      await loadExpenses();
    } catch {
      setError('Gagal terhubung ke server.');
    } finally {
      setIsCopying(false);
    }
  };

  const handleDelete = async (expenseId: number) => {
    setDeletingId(expenseId);
    setError(null);
    try {
      const res = await authFetch(`/api/tenant/expenses/${expenseId}`, {
        method: 'DELETE',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Gagal menghapus catatan pengeluaran.');
        return;
      }
      setConfirmDeleteId(null);
      setFeedback('Catatan pengeluaran berhasil dihapus.');
      await loadExpenses();
    } catch {
      setError('Gagal terhubung ke server.');
    } finally {
      setDeletingId(null);
    }
  };

  const periodLabel = showAllMonths ? 'Semua Periode' : formatMonthLabelId(selectedMonth);

  return (
    <div className="space-y-6">
      {/* Header + Primary Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950">
            Buku Biaya Operasional (OpEx)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Catat sewa, gaji, listrik, kemasan, dan biaya promosi secara terpisah dari HPP produk.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyRecurring}
            disabled={isCopying}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 sm:text-sm whitespace-nowrap"
          >
            <Copy className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            {isCopying ? 'Menyalin...' : 'Salin Biaya Rutin Bulan Lalu'}
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 sm:text-sm whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Catat Biaya
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {feedback}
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

      {/* Summary Metrics */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Wallet className="h-4 w-4 text-slate-700" aria-hidden="true" />
            <span>Total Biaya · {periodLabel}</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 tabular-nums">
            {formatRupiah(data.summary.totalAmount)}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            {data.summary.count} catatan pengeluaran
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Repeat className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Biaya Rutin Bulanan</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-800 tabular-nums">
            {formatRupiah(data.summary.recurringAmount)}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            {data.summary.recurringCount} pos rutin (sewa, gaji, listrik)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Wallet className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <span>Biaya Non-Rutin / Insidental</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatRupiah(Math.max(0, data.summary.totalAmount - data.summary.recurringAmount))}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            {data.summary.count - data.summary.recurringCount} pos insidental
          </p>
        </div>
      </section>

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="opex-filter-month"
              className="block text-xs font-medium text-slate-600"
            >
              Periode Bulan
            </label>
            <input
              id="opex-filter-month"
              type="month"
              value={selectedMonth}
              disabled={showAllMonths}
              onChange={(e) => {
                if (e.target.value) setSelectedMonth(e.target.value);
              }}
              className="mt-1 min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowAllMonths((v) => !v)}
            className={`min-h-[42px] rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              showAllMonths
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {showAllMonths ? 'Menampilkan Semua Bulan' : 'Lihat Semua Bulan'}
          </button>
        </div>

        <div className="w-full sm:w-64">
          <label
            htmlFor="opex-filter-category"
            className="block text-xs font-medium text-slate-600"
          >
            Filter Kategori
          </label>
          <select
            id="opex-filter-category"
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
          >
            <option value="all">Semua Kategori</option>
            {OPEX_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Expense List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-16 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : data.expenses.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm font-semibold text-slate-800">
            Belum ada catatan biaya operasional pada {periodLabel}.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Klik <strong>Salin Biaya Rutin Bulan Lalu</strong> untuk menarik sewa/gaji rutin atau
            tekan <strong>Catat Biaya</strong> untuk menambah pengeluaran baru.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3.5">Tanggal</th>
                  <th className="px-5 py-3.5">Kategori & Catatan</th>
                  <th className="px-5 py-3.5 text-right">Nominal</th>
                  <th className="px-5 py-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expensesPagination.pageItems.map((exp) => (
                <tr key={exp.id} className="hover:bg-slate-50/60">
                  <td className="px-5 py-4 align-top">
                    <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatDateOnlyId(exp.expenseDate)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {exp.createdByName || 'Owner'}
                    </p>
                  </td>
                  <td className="px-5 py-4 align-top">
                    <p className="font-semibold text-slate-950">
                      {exp.category}
                      {exp.isRecurring && (
                        <span className="ml-2 text-xs font-medium text-emerald-700">
                          · Rutin Bulanan
                        </span>
                      )}
                    </p>
                    {exp.notes && (
                      <p className="mt-0.5 text-xs text-slate-600">{exp.notes}</p>
                    )}
                  </td>
                  <td className="px-5 py-4 text-right align-top font-mono text-sm font-bold text-slate-950 tabular-nums whitespace-nowrap">
                    {formatRupiah(exp.amount)}
                  </td>
                  <td className="px-5 py-4 text-right align-top">
                    {confirmDeleteId === exp.id ? (
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDelete(exp.id)}
                          disabled={deletingId === exp.id}
                          className="inline-flex min-h-[36px] items-center rounded-lg bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                        >
                          {deletingId === exp.id ? 'Menghapus...' : 'Ya, Hapus'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(exp)}
                          aria-label={`Edit pengeluaran ${exp.category} ${formatRupiah(exp.amount)}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(exp.id)}
                          aria-label={`Hapus pengeluaran ${exp.category} ${formatRupiah(exp.amount)}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              </tbody>
            </table>
          </div>
          <PaginationBar
            currentPage={expensesPagination.currentPage}
            totalPages={expensesPagination.totalPages}
            totalItems={expensesPagination.totalItems}
            startItem={expensesPagination.startItem}
            endItem={expensesPagination.endItem}
            pageSize={expensesPagination.pageSize}
            onPageChange={expensesPagination.setPage}
            onPageSizeChange={expensesPagination.setPageSize}
            pageSizeOptions={[5, 10, 20, 50]}
            itemLabel="pengeluaran"
          />
        </div>
      )}

      {/* Single-Screen Add / Edit OpEx Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="opex-editor-title"
        >
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-md sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="opex-editor-title"
                  className="font-display text-lg font-bold text-slate-950"
                >
                  {editingExpense ? 'Edit Biaya Operasional' : 'Catat Biaya Operasional'}
                </h3>
                <p className="text-xs text-slate-500">
                  Formulir cepat satu layar dengan presisi nominal Rupiah BIGINT.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Tutup form biaya operasional"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
              >
                {modalError}
              </div>
            )}

            <form onSubmit={handleSaveExpense} className="mt-4 space-y-4">
              <div>
                <label htmlFor="opex-form-amount" className="block text-sm font-medium text-slate-800">
                  Nominal Rupiah (Rp)
                </label>
                <input
                  id="opex-form-amount"
                  type="text"
                  inputMode="numeric"
                  required
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                  placeholder="Contoh: 150000"
                  className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-base font-bold text-slate-950 tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
                {parseRupiahInput(formAmount) > 0 && (
                  <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                    {formatRupiah(parseRupiahInput(formAmount))}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="opex-form-category" className="block text-sm font-medium text-slate-800">
                  Kategori Pengeluaran
                </label>
                <select
                  id="opex-form-category"
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                >
                  {OPEX_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="opex-form-date" className="block text-sm font-medium text-slate-800">
                  Tanggal Pengeluaran
                </label>
                <input
                  id="opex-form-date"
                  type="date"
                  required
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="opex-form-notes" className="block text-sm font-medium text-slate-800">
                  Catatan (opsional)
                </label>
                <input
                  id="opex-form-notes"
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Keterangan singkat transaksi biaya"
                  className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <label className="flex min-h-[46px] cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <input
                  type="checkbox"
                  checked={formRecurring}
                  onChange={(e) => setFormRecurring(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                />
                <span className="text-xs font-medium text-slate-800">
                  Biaya Rutin Bulanan (bisa disalin bulan berikutnya)
                </span>
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {isSubmitting
                    ? 'Menyimpan...'
                    : editingExpense
                      ? 'Simpan Perubahan'
                      : 'Simpan Biaya'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
