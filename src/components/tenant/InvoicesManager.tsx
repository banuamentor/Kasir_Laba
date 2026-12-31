import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Pencil,
  Plus,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FormalInvoiceDTO,
  TenantInfo,
  TransactionDTO,
} from '../../types/kasirlaba';
import {
  buildInvoiceWhatsAppText,
  buildWhatsAppShareUrl,
  computeInvoicePaymentBreakdown,
} from '../../utils/analytics';
import { formatDateOnlyId, toLocalDateInputValue } from '../../utils/bookkeeping';
import { formatDateTimeId, formatRupiah, parseRupiahInput } from '../../utils/kasirlaba';
import { generateFormalInvoicePdf } from '../../utils/pdf-generator';
import { PaginationBar, usePagination } from '../PaginationBar';

interface InvoicesManagerProps {
  tenant: TenantInfo | null;
  transactions: TransactionDTO[];
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  preselectedTransactionId?: number | null;
  onConsumePreselectedTx?: () => void;
}

export function InvoicesManager({
  tenant,
  transactions,
  authFetch,
  preselectedTransactionId = null,
  onConsumePreselectedTx,
}: InvoicesManagerProps) {
  const [invoices, setInvoices] = useState<FormalInvoiceDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);

  // Modal state (Create or Edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<FormalInvoiceDTO | null>(null);
  const [selectedTxId, setSelectedTxId] = useState<number | ''>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dpInput, setDpInput] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const loadInvoices = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/tenant/invoices');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal memuat daftar invoice formal.');
        return;
      }
      setInvoices((data.invoices as FormalInvoiceDTO[]) || []);
    } catch {
      setError('Gagal terhubung ke server saat memuat daftar invoice.');
    } finally {
      setIsLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices]);

  const openCreateModal = useCallback(
    (txId?: number) => {
      const targetTx =
        (txId ? transactions.find((t) => t.id === txId) : undefined) ?? transactions[0];
      const defaultDue = new Date();
      defaultDue.setDate(defaultDue.getDate() + 7);

      setEditingInvoice(null);
      setSelectedTxId(targetTx ? targetTx.id : '');
      setCustomerName(targetTx?.customerName?.trim() || '');
      setCustomerPhone('');
      setDueDate(toLocalDateInputValue(defaultDue));
      setDpInput(targetTx ? String(targetTx.customerPayable) : '0');
      setPaymentNote('');
      setModalError(null);
      setModalOpen(true);
    },
    [transactions]
  );

  // Auto-open modal when Owner triggers "Buat Invoice Formal" from POS receipt or History
  useEffect(() => {
    if (preselectedTransactionId) {
      openCreateModal(preselectedTransactionId);
      onConsumePreselectedTx?.();
    }
  }, [preselectedTransactionId, openCreateModal, onConsumePreselectedTx]);

  const openEditModal = (inv: FormalInvoiceDTO) => {
    setEditingInvoice(inv);
    setSelectedTxId(inv.transactionId ?? '');
    setCustomerName(inv.customerName);
    setCustomerPhone(inv.customerPhone || '');
    setDueDate(inv.dueDate || '');
    setDpInput(String(inv.dpAmount));
    setPaymentNote(inv.paymentNote || '');
    setModalError(null);
    setModalOpen(true);
  };

  const activeReferencePayable = useMemo(() => {
    if (editingInvoice) return editingInvoice.customerPayable;
    const found = transactions.find((t) => t.id === selectedTxId);
    return found ? found.customerPayable : 0;
  }, [editingInvoice, transactions, selectedTxId]);

  const previewBreakdown = useMemo(
    () =>
      computeInvoicePaymentBreakdown({
        customerPayable: activeReferencePayable,
        dpAmount: parseRupiahInput(dpInput),
      }),
    [activeReferencePayable, dpInput]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (!editingInvoice && !selectedTxId) {
      setModalError('Pilih transaksi sumber terlebih dahulu.');
      return;
    }

    setIsSaving(true);
    try {
      const url = editingInvoice
        ? `/api/tenant/invoices/${editingInvoice.id}`
        : '/api/tenant/invoices';
      const method = editingInvoice ? 'PATCH' : 'POST';

      const payload = editingInvoice
        ? {
            customerName: customerName.trim(),
            customerPhone: customerPhone.trim() || null,
            dueDate: dueDate || null,
            dpAmount: parseRupiahInput(dpInput),
            paymentNote: paymentNote.trim() || null,
          }
        : {
            transactionId: Number(selectedTxId),
            customerName: customerName.trim(),
            customerPhone: customerPhone.trim() || null,
            dueDate: dueDate || null,
            dpAmount: parseRupiahInput(dpInput),
            paymentNote: paymentNote.trim() || null,
          };

      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setModalError(data.error || 'Gagal menyimpan invoice formal.');
        return;
      }

      const saved = data.invoice as FormalInvoiceDTO;
      setInvoices((prev) => {
        const exists = prev.some((i) => i.id === saved.id);
        return exists
          ? prev.map((i) => (i.id === saved.id ? saved : i))
          : [saved, ...prev];
      });
      setFeedback(
        editingInvoice
          ? `Invoice ${saved.invoiceNumber} berhasil diperbarui.`
          : `Invoice formal ${saved.invoiceNumber} berhasil diterbitkan.`
      );
      setModalOpen(false);
    } catch {
      setModalError('Gagal terhubung ke server saat menyimpan invoice.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (invoiceId: number) => {
    setError(null);
    try {
      const res = await authFetch(`/api/tenant/invoices/${invoiceId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Gagal menghapus invoice.');
        return;
      }
      setInvoices((prev) => prev.filter((i) => i.id !== invoiceId));
      setPendingDeleteId(null);
      setFeedback('Invoice formal dihapus.');
    } catch {
      setError('Gagal terhubung ke server saat menghapus invoice.');
    }
  };

  const handleCopyWaText = async (inv: FormalInvoiceDTO) => {
    try {
      const text = buildInvoiceWhatsAppText(inv, tenant);
      await navigator.clipboard.writeText(text);
      setCopiedId(inv.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore if clipboard unavailable
    }
  };

  const handleDownloadPdf = (inv: FormalInvoiceDTO) => {
    const { filename, byteSize } = generateFormalInvoicePdf(inv, tenant);
    const kb = Math.max(1, Math.round(byteSize / 1024));
    setFeedback(`Invoice ${filename} (${kb} KB) berhasil diunduh.`);
  };

  const totalOutstanding = useMemo(
    () => invoices.reduce((s, inv) => s + inv.remainingAmount, 0),
    [invoices]
  );

  const invoicesPagination = usePagination(invoices, 5);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-950">
            Invoice Pelanggan Formal (PDF A4)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Penomoran otomatis berurutan per bulan (INV-YYYYMM-0001) untuk pesanan katering, B2B, atau DP.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          disabled={transactions.length === 0}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 sm:text-sm whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Buat Invoice Formal
        </button>
      </div>

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Invoice Terbit</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-950 tabular-nums">
            {invoices.length} dokumen
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Status Lunas</p>
          <p className="mt-1 font-mono text-xl font-bold text-emerald-800 tabular-nums">
            {invoices.filter((i) => i.paymentStatusLabel === 'Lunas').length} invoice
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Sisa Piutang / Tagihan</p>
          <p className="mt-1 font-mono text-xl font-bold text-amber-800 tabular-nums">
            {formatRupiah(totalOutstanding)}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-800 underline"
          >
            Tutup
          </button>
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

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div key={n} className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : invoices.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <FileText className="mx-auto h-9 w-9 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-slate-800">
            Belum ada invoice formal yang diterbitkan
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Konversi transaksi POS atau catatan penjualan menjadi Invoice A4 lengkap dengan info DP & rekening bank.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {invoicesPagination.pageItems.map((inv) => {
            const waText = buildInvoiceWhatsAppText(inv, tenant);
            const waUrl = buildWhatsAppShareUrl(waText, inv.customerPhone);
            const statusColor =
              inv.paymentStatusLabel === 'Lunas'
                ? 'text-emerald-800'
                : inv.paymentStatusLabel === 'DP'
                  ? 'text-amber-800'
                  : 'text-red-700';

            return (
              <article
                key={inv.id}
                className="rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-mono text-sm font-bold text-slate-950">
                        {inv.invoiceNumber}
                      </span>
                      <span className={`text-xs font-bold ${statusColor}`}>
                        · {inv.paymentStatusLabel}
                      </span>
                      {inv.dueDate && (
                        <span className="font-mono text-xs text-slate-500 tabular-nums">
                          · Jatuh tempo {formatDateOnlyId(inv.dueDate)}
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-sm font-semibold text-slate-900">
                      {inv.customerName}
                      {inv.customerPhone ? (
                        <span className="ml-2 font-mono text-xs font-normal text-slate-500">
                          ({inv.customerPhone})
                        </span>
                      ) : null}
                    </p>

                    <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                      Tagihan: <strong className="text-slate-800">{formatRupiah(inv.customerPayable)}</strong>
                      {' · '}DP/Dibayar: {formatRupiah(inv.dpAmount)}
                      {' · '}Sisa:{' '}
                      <strong className={inv.remainingAmount > 0 ? 'text-amber-800' : 'text-emerald-800'}>
                        {formatRupiah(inv.remainingAmount)}
                      </strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(inv)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-950 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Unduh PDF
                    </button>

                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Bagikan WA
                    </a>

                    <button
                      type="button"
                      onClick={() => void handleCopyWaText(inv)}
                      aria-label={`Salin teks WhatsApp ${inv.invoiceNumber}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    >
                      {copiedId === inv.id ? (
                        <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(inv)}
                      aria-label={`Edit invoice ${inv.invoiceNumber}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>

                    {pendingDeleteId === inv.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleDelete(inv.id)}
                          className="min-h-[40px] rounded-xl bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800"
                        >
                          Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(null)}
                          className="min-h-[40px] rounded-xl border border-slate-200 px-2.5 text-xs font-semibold text-slate-600"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(inv.id)}
                        aria-label={`Hapus invoice ${inv.invoiceNumber}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
          <PaginationBar
            currentPage={invoicesPagination.currentPage}
            totalPages={invoicesPagination.totalPages}
            totalItems={invoicesPagination.totalItems}
            startItem={invoicesPagination.startItem}
            endItem={invoicesPagination.endItem}
            pageSize={invoicesPagination.pageSize}
            onPageChange={invoicesPagination.setPage}
            onPageSizeChange={invoicesPagination.setPageSize}
            pageSizeOptions={[5, 10, 20]}
            itemLabel="invoice"
            standalone
          />
        </div>
      )}

      {/* Create / Edit Formal Invoice Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="formal-invoice-modal-title"
        >
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-lg sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-emerald-700">
                  {editingInvoice
                    ? `Perbarui ${editingInvoice.invoiceNumber}`
                    : 'Nomor otomatis INV-YYYYMM-0001'}
                </p>
                <h3
                  id="formal-invoice-modal-title"
                  className="mt-0.5 font-display text-lg font-bold text-slate-950"
                >
                  {editingInvoice ? 'Edit Invoice Formal' : 'Buat Invoice Formal PDF'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup form invoice"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {!editingInvoice && (
                <div>
                  <label
                    htmlFor="inv-tx-select"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Pilih Transaksi Sumber
                  </label>
                  <select
                    id="inv-tx-select"
                    required
                    value={selectedTxId}
                    onChange={(e) => {
                      const nextId = Number(e.target.value);
                      setSelectedTxId(nextId);
                      const found = transactions.find((t) => t.id === nextId);
                      if (found) setDpInput(String(found.customerPayable));
                    }}
                    className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-3 pr-8 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  >
                    {transactions.map((tx) => (
                      <option key={tx.id} value={tx.id}>
                        {tx.invoiceNo} · {formatRupiah(tx.customerPayable)} ({tx.channelName} ·{' '}
                        {formatDateTimeId(tx.transactedAt)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="inv-cust-name"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Nama Pelanggan / Instansi
                  </label>
                  <input
                    id="inv-cust-name"
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Misal: PT Maju Bersama"
                    className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inv-cust-phone"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    No. WhatsApp Pelanggan
                  </label>
                  <input
                    id="inv-cust-phone"
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="0812-3456-7890"
                    className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
              </div>

              {/* Payment Status Quick Shortcuts */}
              <div>
                <span className="block text-xs font-semibold text-slate-700">
                  Status Pembayaran & DP
                </span>
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setDpInput(String(activeReferencePayable))}
                    className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                      previewBreakdown.paymentStatusLabel === 'Lunas'
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Lunas
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDpInput(String(Math.round(activeReferencePayable * 0.5)))
                    }
                    className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                      previewBreakdown.paymentStatusLabel === 'DP'
                        ? 'border-amber-600 bg-amber-50 text-amber-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    DP (50%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDpInput('0')}
                    className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                      previewBreakdown.paymentStatusLabel === 'Belum Lunas'
                        ? 'border-red-600 bg-red-50 text-red-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Belum Lunas
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="inv-dp"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Nominal DP / Sudah Dibayar (Rp)
                  </label>
                  <input
                    id="inv-dp"
                    type="text"
                    inputMode="numeric"
                    value={dpInput}
                    onChange={(e) => setDpInput(e.target.value)}
                    placeholder="0"
                    className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inv-due"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Tanggal Jatuh Tempo
                  </label>
                  <input
                    id="inv-due"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
              </div>

              {/* Live Payment Breakdown */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Total Tagihan</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatRupiah(activeReferencePayable)}
                  </span>
                </div>
                <div className="mt-1 flex justify-between text-slate-600">
                  <span>DP / Sudah Dibayar</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(previewBreakdown.dpAmount)}
                  </span>
                </div>
                <div className="mt-1.5 flex justify-between border-t border-slate-200 pt-1.5 font-bold text-emerald-900">
                  <span>Sisa Tagihan ({previewBreakdown.paymentStatusLabel})</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(previewBreakdown.remainingAmount)}
                  </span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="inv-note"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Catatan Pembayaran (opsional)
                </label>
                <textarea
                  id="inv-note"
                  rows={2}
                  value={paymentNote}
                  onChange={(e) => setPaymentNote(e.target.value)}
                  placeholder="Contoh: Mohon kirim bukti transfer ke WhatsApp gerai kami."
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              {modalError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
                >
                  {modalError}
                </div>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {isSaving
                    ? 'Menyimpan...'
                    : editingInvoice
                      ? 'Simpan Perubahan'
                      : 'Terbitkan Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
