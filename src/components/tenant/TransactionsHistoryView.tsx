import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  FileText,
  History,
  Minus,
  Pencil,
  Plus,
  Printer,
  ReceiptText,
  Trash2,
  X,
} from 'lucide-react';
import type {
  MarketingChannelDTO,
  OwnerTransactionDTO,
  ProductDTO,
  TenantInfo,
  TransactionAuditLogDTO,
  TransactionDTO,
  UserRole,
} from '../../types/kasirlaba';
import { formatDateTimeId, formatRupiah, parseRupiahInput } from '../../utils/kasirlaba';
import { calculatePosTotals } from '../../utils/pos';
import { PaginationBar, usePagination } from '../PaginationBar';
import { DigitalReceiptModal } from './DigitalReceiptModal';

interface TransactionsHistoryViewProps {
  role: UserRole;
  tenant: TenantInfo | null;
  transactions: TransactionDTO[];
  auditLogs: TransactionAuditLogDTO[];
  products: ProductDTO[];
  channels: MarketingChannelDTO[];
  isLoading: boolean;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onTransactionUpdated: (tx: TransactionDTO, auditLog: TransactionAuditLogDTO) => void;
  onTransactionDeleted: (deletedId: number, auditLog: TransactionAuditLogDTO) => void;
  onCreateFormalInvoice?: (tx: TransactionDTO) => void;
}

interface EditableItem {
  productId: number;
  productName: string;
  priceAtSale: number;
  qty: number;
}

function isOwnerTransaction(tx: TransactionDTO): tx is OwnerTransactionDTO {
  return 'totalHpp' in tx;
}

export function TransactionsHistoryView({
  role,
  tenant,
  transactions,
  auditLogs,
  products,
  channels,
  isLoading,
  authFetch,
  onTransactionUpdated,
  onTransactionDeleted,
  onCreateFormalInvoice,
}: TransactionsHistoryViewProps) {
  const [selectedTx, setSelectedTx] = useState<TransactionDTO | null>(null);
  const [receiptTx, setReceiptTx] = useState<TransactionDTO | null>(null);

  // Edit modal state
  const [editingTx, setEditingTx] = useState<TransactionDTO | null>(null);
  const [editItems, setEditItems] = useState<EditableItem[]>([]);
  const [editChannelId, setEditChannelId] = useState<number | null>(null);
  const [editDiscountInput, setEditDiscountInput] = useState('0');
  const [editAmountPaidInput, setEditAmountPaidInput] = useState('');
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editReason, setEditReason] = useState('');
  const [addProductId, setAddProductId] = useState<number | ''>('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete modal state
  const [deletingTx, setDeletingTx] = useState<TransactionDTO | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const isOwner = role === 'owner';

  const totalNet = transactions.reduce((sum, tx) => sum + tx.netTotal, 0);
  const totalGrossProfit = isOwner
    ? transactions.reduce((sum, tx) => sum + (isOwnerTransaction(tx) ? tx.grossProfit : 0), 0)
    : 0;

  const activeProducts = useMemo(() => products.filter((p) => p.isActive), [products]);
  const txPagination = usePagination(transactions, 10);
  const auditPagination = usePagination(auditLogs, 5);

  const openEditModal = (tx: TransactionDTO) => {
    const editable: EditableItem[] = tx.items
      .filter((it) => it.productId !== null)
      .map((it) => ({
        productId: it.productId!,
        productName: it.productNameSnapshot,
        priceAtSale: it.priceAtSale,
        qty: it.qty,
      }));
    setEditingTx(tx);
    setEditItems(editable);
    setEditChannelId(tx.channelId ?? channels.find((c) => c.isDefault)?.id ?? channels[0]?.id ?? null);
    setEditDiscountInput(String(tx.discount || 0));
    setEditAmountPaidInput(String(tx.amountPaid || tx.customerPayable));
    setEditCustomerName(tx.customerName || '');
    setEditNotes(tx.notes || '');
    setEditReason('');
    setAddProductId('');
    setEditError(null);
  };

  const openDeleteModal = (tx: TransactionDTO) => {
    setDeletingTx(tx);
    setDeleteReason('');
    setDeleteError(null);
  };

  const selectedEditChannel = useMemo(() => {
    if (editChannelId !== null) {
      const found = channels.find((c) => c.id === editChannelId);
      if (found) return found;
    }
    return channels[0] ?? null;
  }, [channels, editChannelId]);

  const editTotals = useMemo(() => {
    const discountVal = parseRupiahInput(editDiscountInput);
    const amountPaidVal =
      editAmountPaidInput.trim() === '' ? undefined : parseRupiahInput(editAmountPaidInput);
    return calculatePosTotals({
      items: editItems.map((it) => ({
        priceAtSale: it.priceAtSale,
        hppAtSale: 0,
        qty: it.qty,
      })),
      discount: discountVal,
      commissionPct: selectedEditChannel?.commissionPct ?? 0,
      fixedFee: selectedEditChannel?.fixedFee ?? 0,
      amountPaid: amountPaidVal,
    });
  }, [editItems, editDiscountInput, editAmountPaidInput, selectedEditChannel]);

  const handleEditQty = (productId: number, delta: number) => {
    setEditItems((prev) =>
      prev
        .map((it) => (it.productId === productId ? { ...it, qty: it.qty + delta } : it))
        .filter((it) => it.qty > 0)
    );
  };

  const handleAddProductToEdit = () => {
    if (!addProductId) return;
    const prod = activeProducts.find((p) => p.id === Number(addProductId));
    if (!prod) return;
    setEditItems((prev) => {
      const idx = prev.findIndex((it) => it.productId === prod.id);
      if (idx === -1) {
        return [
          ...prev,
          { productId: prod.id, productName: prod.name, priceAtSale: prod.sellingPrice, qty: 1 },
        ];
      }
      const next = [...prev];
      next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
      return next;
    });
    setAddProductId('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;
    setEditError(null);

    if (editItems.length === 0) {
      setEditError('Transaksi minimal harus memiliki 1 produk.');
      return;
    }
    if (!selectedEditChannel) {
      setEditError('Kanal pemasaran wajib dipilih.');
      return;
    }
    if (editReason.trim().length < 3) {
      setEditError('Tuliskan alasan pengeditan transaksi (minimal 3 karakter).');
      return;
    }

    const parsedPaid =
      editAmountPaidInput.trim() === ''
        ? editTotals.customerPayable
        : parseRupiahInput(editAmountPaidInput);

    if (parsedPaid < editTotals.customerPayable) {
      setEditError('Nominal uang diterima tidak boleh kurang dari tagihan pelanggan.');
      return;
    }

    setIsSavingEdit(true);
    try {
      const res = await authFetch(`/api/tenant/transactions/${editingTx.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: selectedEditChannel.id,
          discount: editTotals.discount,
          amountPaid: parsedPaid,
          customerName: editCustomerName.trim() || null,
          notes: editNotes.trim() || null,
          reason: editReason.trim(),
          items: editItems.map((it) => ({ productId: it.productId, qty: it.qty })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(data.error || 'Gagal menyimpan perubahan transaksi.');
        return;
      }
      onTransactionUpdated(data.transaction as TransactionDTO, data.auditLog as TransactionAuditLogDTO);
      setEditingTx(null);
    } catch {
      setEditError('Gagal terhubung ke server saat memperbarui transaksi.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletingTx) return;
    setDeleteError(null);

    if (deleteReason.trim().length < 3) {
      setDeleteError('Tuliskan alasan penghapusan transaksi (minimal 3 karakter).');
      return;
    }

    setIsDeleting(true);
    try {
      const res = await authFetch(`/api/tenant/transactions/${deletingTx.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: deleteReason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(data.error || 'Gagal menghapus transaksi.');
        return;
      }
      onTransactionDeleted(deletingTx.id, data.auditLog as TransactionAuditLogDTO);
      setDeletingTx(null);
    } catch {
      setDeleteError('Gagal terhubung ke server saat menghapus transaksi.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-950">Riwayat Transaksi POS</h2>
          <p className="text-xs text-slate-500">
            {transactions.length} transaksi tercatat. Perubahan atau penghapusan wajib disertai alasan dan langsung memperbarui laporan.
          </p>
        </div>
        <div className="flex flex-wrap gap-4 text-xs">
          <div>
            <span className="text-slate-500">Total Terima Bersih</span>
            <p className="font-mono text-sm font-bold text-slate-950 tabular-nums">
              {formatRupiah(totalNet)}
            </p>
          </div>
          {isOwner && (
            <div>
              <span className="text-slate-500">Total Laba Kotor (Snapshot HPP)</span>
              <p className="font-mono text-sm font-bold text-emerald-800 tabular-nums">
                {formatRupiah(totalGrossProfit)}
              </p>
            </div>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-16 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : transactions.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
          Belum ada transaksi yang tercatat. Mulai transaksi pertama di layar Kasir POS.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3.5">No. Nota & Waktu</th>
                <th className="px-4 py-3.5">Kanal & Kasir</th>
                <th className="px-4 py-3.5 text-right">Tagihan</th>
                <th className="px-4 py-3.5 text-right">Terima Bersih</th>
                {isOwner && <th className="px-4 py-3.5 text-right">HPP & Laba</th>}
                <th className="px-4 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {txPagination.pageItems.map((tx) => {
                const canModifyItems = tx.items.some((it) => it.productId !== null);
                return (
                  <tr key={tx.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-4">
                      <p className="font-mono text-xs font-semibold text-slate-950">
                        {tx.invoiceNo}
                        {tx.lastEditedAt && (
                          <span className="ml-2 font-sans text-[11px] font-semibold text-amber-700">
                            · Diedit
                          </span>
                        )}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {formatDateTimeId(tx.transactedAt)}
                      </p>
                      {tx.lastEditReason && (
                        <p className="mt-1 max-w-[230px] truncate text-[11px] text-amber-800" title={tx.lastEditReason}>
                          Alasan edit: {tx.lastEditReason}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <p className="font-medium text-slate-900">{tx.channelName}</p>
                      <p className="text-xs text-slate-500">
                        {tx.cashierName || 'Staf'} · {tx.items.length} jenis item
                      </p>
                      {tx.customerName?.trim() && (
                        <p className="mt-0.5 text-xs font-medium text-slate-800">
                          Pembeli: {tx.customerName.trim()}
                        </p>
                      )}
                      {tx.notes?.trim() && (
                        <p
                          className="mt-0.5 max-w-[240px] truncate text-[11px] text-slate-500"
                          title={tx.notes.trim()}
                        >
                          Catatan: {tx.notes.trim()}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-4 text-right font-mono text-sm text-slate-900 tabular-nums">
                      {formatRupiah(tx.customerPayable)}
                    </td>
                    <td className="px-4 py-4 text-right font-mono text-sm font-semibold text-slate-950 tabular-nums">
                      {formatRupiah(tx.netTotal)}
                    </td>
                    {isOwner && (
                      <td className="px-4 py-4 text-right">
                        {isOwnerTransaction(tx) && (
                          <>
                            <p className="font-mono text-xs text-slate-600 tabular-nums">
                              HPP: {formatRupiah(tx.totalHpp)}
                            </p>
                            <p className="font-mono text-xs font-semibold text-emerald-800 tabular-nums">
                              Laba: {formatRupiah(tx.grossProfit)} ({tx.marginPct}%)
                            </p>
                          </>
                        )}
                      </td>
                    )}
                    <td className="px-4 py-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setReceiptTx(tx)}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                        >
                          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                          Struk
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedTx(tx)}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
                          Detail
                        </button>
                        {canModifyItems && (
                          <button
                            type="button"
                            onClick={() => openEditModal(tx)}
                            aria-label={`Edit transaksi ${tx.invoiceNo}`}
                            className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openDeleteModal(tx)}
                          aria-label={`Hapus transaksi ${tx.invoiceNo}`}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2.5 text-xs font-semibold text-red-800 hover:bg-red-100 whitespace-nowrap"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
          <PaginationBar
            currentPage={txPagination.currentPage}
            totalPages={txPagination.totalPages}
            totalItems={txPagination.totalItems}
            startItem={txPagination.startItem}
            endItem={txPagination.endItem}
            pageSize={txPagination.pageSize}
            onPageChange={txPagination.setPage}
            onPageSizeChange={txPagination.setPageSize}
            pageSizeOptions={[5, 10, 20, 50]}
            itemLabel="transaksi"
          />
        </div>
      )}

      {/* Audit Trail of Transaction Edits & Deletions */}
      {auditLogs.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="p-5 pb-0">
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <div>
                <h3 className="text-base font-bold text-slate-950">
                  Catatan Perubahan & Penghapusan Transaksi ({auditLogs.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Setiap koreksi atau penghapusan transaksi terekam beserta alasannya di Cloud SQL.
                </p>
              </div>
            </div>

            <div className="mt-4 divide-y divide-slate-100">
              {auditPagination.pageItems.map((log) => (
                <div key={log.id} className="py-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-semibold ${
                          log.action === 'DELETE' ? 'text-red-700' : 'text-amber-800'
                        }`}
                      >
                        {log.action === 'DELETE' ? 'DIHAPUS' : 'DIEDIT'}
                      </span>
                      <span className="font-mono font-semibold text-slate-900">
                        {log.invoiceNoSnapshot}
                      </span>
                      <span className="text-slate-500">oleh {log.actedByName || 'Pengguna'}</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {formatDateTimeId(log.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 font-medium text-slate-800">
                    Alasan: <span className="font-normal text-slate-700">{log.reason}</span>
                  </p>
                  {log.previousSummary && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Sebelum: {log.previousSummary}
                    </p>
                  )}
                  {log.updatedSummary && (
                    <p className="mt-0.5 text-[11px] font-medium text-emerald-800">
                      Sesudah: {log.updatedSummary}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
          <PaginationBar
            currentPage={auditPagination.currentPage}
            totalPages={auditPagination.totalPages}
            totalItems={auditPagination.totalItems}
            startItem={auditPagination.startItem}
            endItem={auditPagination.endItem}
            pageSize={auditPagination.pageSize}
            onPageChange={auditPagination.setPage}
            onPageSizeChange={auditPagination.setPageSize}
            pageSizeOptions={[5, 10, 20]}
            itemLabel="catatan"
          />
        </section>
      )}

      {/* Transaction Detail Modal */}
      {selectedTx && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tx-detail-title"
        >
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-lg sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="tx-detail-title" className="font-display text-lg font-bold text-slate-950">
                  Rincian Nota {selectedTx.invoiceNo}
                </h3>
                <p className="text-xs text-slate-500">
                  {formatDateTimeId(selectedTx.transactedAt)} · {selectedTx.channelName}
                </p>
                {selectedTx.customerName?.trim() && (
                  <p className="mt-1 text-xs font-semibold text-slate-800">
                    Pembeli: {selectedTx.customerName.trim()}
                  </p>
                )}
                {selectedTx.lastEditReason && (
                  <p className="mt-1 text-xs font-medium text-amber-800">
                    Terakhir diedit: {selectedTx.lastEditReason}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                aria-label="Tutup detail nota"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {selectedTx.notes?.trim() && (
              <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                <p className="font-semibold text-slate-700">
                  Deskripsi / Catatan Internal{' '}
                  <span className="font-normal text-slate-400">(tidak muncul di struk)</span>
                </p>
                <p className="mt-0.5 whitespace-pre-wrap text-slate-600">
                  {selectedTx.notes.trim()}
                </p>
              </div>
            )}

            <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {selectedTx.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 p-3.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{item.productNameSnapshot}</p>
                    <p className="font-mono text-slate-500 tabular-nums">
                      {item.qty} × {formatRupiah(item.priceAtSale)}
                    </p>
                    {isOwner && 'hppAtSale' in item && (
                      <p className="mt-0.5 font-mono text-[11px] text-emerald-800 tabular-nums">
                        Snapshot HPP saat transaksi: {formatRupiah(item.hppAtSale)} / unit
                      </p>
                    )}
                  </div>
                  <p className="font-mono font-semibold text-slate-950 tabular-nums">
                    {formatRupiah(item.lineTotal)}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatRupiah(selectedTx.grossTotal)}</span>
              </div>
              {selectedTx.discount > 0 && (
                <div className="flex justify-between text-amber-800">
                  <span>Diskon</span>
                  <span className="font-mono tabular-nums">-{formatRupiah(selectedTx.discount)}</span>
                </div>
              )}
              <div className="flex justify-between font-semibold text-slate-900">
                <span>Tagihan Pelanggan</span>
                <span className="font-mono tabular-nums">{formatRupiah(selectedTx.customerPayable)}</span>
              </div>
              {selectedTx.channelFee > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Potongan Kanal</span>
                  <span className="font-mono tabular-nums">-{formatRupiah(selectedTx.channelFee)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-slate-950">
                <span>Terima Bersih</span>
                <span className="font-mono tabular-nums">{formatRupiah(selectedTx.netTotal)}</span>
              </div>
              {isOwner && isOwnerTransaction(selectedTx) && (
                <>
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-slate-600">
                    <span>Total HPP (Snapshot)</span>
                    <span className="font-mono tabular-nums">{formatRupiah(selectedTx.totalHpp)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-emerald-800">
                    <span>Laba Kotor</span>
                    <span className="font-mono tabular-nums">
                      {formatRupiah(selectedTx.grossProfit)} ({selectedTx.marginPct}%)
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = selectedTx;
                  setSelectedTx(null);
                  setReceiptTx(target);
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                Buka Struk / WA
              </button>
              {selectedTx.items.some((it) => it.productId !== null) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedTx;
                    setSelectedTx(null);
                    openEditModal(target);
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 text-xs font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  Edit Transaksi
                </button>
              )}
              {isOwner && onCreateFormalInvoice && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedTx;
                    setSelectedTx(null);
                    onCreateFormalInvoice(target);
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-50 px-4 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  Invoice Formal
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Transaction Modal (Requires Reason) */}
      {editingTx && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-tx-title"
        >
          <form
            onSubmit={handleSaveEdit}
            className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-xl sm:max-w-lg sm:rounded-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 id="edit-tx-title" className="font-display text-base font-bold text-slate-950">
                  Edit Transaksi {editingTx.invoiceNo}
                </h3>
                <p className="text-xs text-slate-500">
                  Perubahan otomatis memperbarui pembukuan & analitik laba rugi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                aria-label="Tutup edit transaksi"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {/* Items Editor */}
              <div>
                <p className="text-xs font-semibold text-slate-700">Daftar Item Transaksi</p>
                <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {editItems.map((item) => (
                    <div key={item.productId} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {item.productName}
                        </p>
                        <p className="font-mono text-xs text-slate-500 tabular-nums">
                          {formatRupiah(item.priceAtSale)} × {item.qty} ={' '}
                          <span className="font-semibold text-slate-800">
                            {formatRupiah(item.priceAtSale * item.qty)}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditQty(item.productId, -1)}
                          aria-label={`Kurangi ${item.productName}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-7 text-center font-mono text-sm font-bold text-slate-950 tabular-nums">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleEditQty(item.productId, 1)}
                          aria-label={`Tambah ${item.productName}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {editItems.length === 0 && (
                    <p className="p-4 text-center text-xs text-red-700">
                      Minimal harus ada 1 item produk pada transaksi.
                    </p>
                  )}
                </div>

                {/* Add another product */}
                {activeProducts.length > 0 && (
                  <div className="mt-2 flex gap-2">
                    <select
                      value={addProductId}
                      onChange={(e) => setAddProductId(e.target.value ? Number(e.target.value) : '')}
                      aria-label="Tambah produk ke transaksi"
                      className="min-h-[42px] flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
                    >
                      <option value="">+ Tambah produk lain...</option>
                      {activeProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatRupiah(p.sellingPrice)})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAddProductToEdit}
                      disabled={!addProductId}
                      className="min-h-[42px] shrink-0 rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                    >
                      Tambah
                    </button>
                  </div>
                )}
              </div>

              {/* Channel & Discount & Amount Paid */}
              <div>
                <label htmlFor="edit-tx-channel" className="block text-xs font-semibold text-slate-700">
                  Kanal Pemasaran
                </label>
                <select
                  id="edit-tx-channel"
                  value={editChannelId ?? ''}
                  onChange={(e) => setEditChannelId(Number(e.target.value))}
                  className="mt-1 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  {channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.name} ({ch.commissionPct}%)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-tx-discount" className="block text-xs font-semibold text-slate-700">
                    Diskon (Rp)
                  </label>
                  <input
                    id="edit-tx-discount"
                    type="text"
                    inputMode="numeric"
                    value={editDiscountInput}
                    onChange={(e) => setEditDiscountInput(e.target.value)}
                    className="mt-1 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="edit-tx-paid" className="block text-xs font-semibold text-slate-700">
                    Uang Diterima (Rp)
                  </label>
                  <input
                    id="edit-tx-paid"
                    type="text"
                    inputMode="numeric"
                    value={editAmountPaidInput}
                    onChange={(e) => setEditAmountPaidInput(e.target.value)}
                    placeholder={String(editTotals.customerPayable)}
                    className="mt-1 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums"
                  />
                </div>
              </div>

              {/* Optional Buyer Name & Internal Notes */}
              <div className="space-y-3">
                <div>
                  <label htmlFor="edit-tx-customer" className="block text-xs font-semibold text-slate-700">
                    Nama Pembeli <span className="font-normal text-slate-400">(opsional · tampil di struk)</span>
                  </label>
                  <input
                    id="edit-tx-customer"
                    type="text"
                    maxLength={120}
                    value={editCustomerName}
                    onChange={(e) => setEditCustomerName(e.target.value)}
                    placeholder="Contoh: Ibu Sari / Meja 4"
                    className="mt-1 block min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400"
                  />
                </div>
                <div>
                  <label htmlFor="edit-tx-notes" className="block text-xs font-semibold text-slate-700">
                    Deskripsi / Catatan{' '}
                    <span className="font-normal text-slate-400">(opsional · tidak muncul di struk)</span>
                  </label>
                  <textarea
                    id="edit-tx-notes"
                    rows={2}
                    maxLength={500}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Catatan internal usaha"
                    className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
                  />
                </div>
              </div>

              {/* Recalculated Summary */}
              <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Tagihan Pelanggan Baru</span>
                  <span className="font-mono font-bold text-slate-950 tabular-nums">
                    {formatRupiah(editTotals.customerPayable)}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-800">
                  <span>Terima Bersih Baru</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatRupiah(editTotals.netTotal)}
                  </span>
                </div>
              </div>

              {/* Mandatory Reason */}
              <div>
                <label htmlFor="edit-tx-reason" className="block text-xs font-semibold text-slate-800">
                  Alasan Pengeditan Transaksi <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="edit-tx-reason"
                  rows={2}
                  required
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Contoh: Salah input jumlah gelas / pelanggan menambah pesanan"
                  className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              {editError && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                  {editError}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Kembali
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {isSavingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Transaction Modal (Requires Reason) */}
      {deletingTx && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-tx-title"
        >
          <form
            onSubmit={handleConfirmDelete}
            className="w-full rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-md sm:rounded-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 id="delete-tx-title" className="font-display text-base font-bold text-slate-950">
                  Hapus Transaksi {deletingTx.invoiceNo}?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Nominal <strong>{formatRupiah(deletingTx.customerPayable)}</strong> ({deletingTx.channelName}) akan dihapus dari riwayat & laporan. Alasan penghapusan wajib dicatat.
                </p>
              </div>
            </div>

            <div className="mt-4">
              <label htmlFor="delete-tx-reason" className="block text-xs font-semibold text-slate-800">
                Alasan Penghapusan Transaksi <span className="text-red-600">*</span>
              </label>
              <textarea
                id="delete-tx-reason"
                rows={3}
                required
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Contoh: Transaksi tercatat ganda / pesanan dibatalkan pelanggan"
                className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/20"
              />
            </div>

            {deleteError && (
              <div role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                {deleteError}
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingTx(null)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isDeleting}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-red-700 px-5 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {isDeleting ? 'Menghapus...' : 'Hapus Transaksi'}
              </button>
            </div>
          </form>
        </div>
      )}

      <DigitalReceiptModal
        transaction={receiptTx}
        tenant={tenant}
        isOwner={isOwner}
        subtitle="Salinan struk transaksi"
        onClose={() => setReceiptTx(null)}
        onCreateFormalInvoice={
          isOwner && onCreateFormalInvoice
            ? (tx) => {
                setReceiptTx(null);
                onCreateFormalInvoice(tx);
              }
            : undefined
        }
      />
    </div>
  );
}
