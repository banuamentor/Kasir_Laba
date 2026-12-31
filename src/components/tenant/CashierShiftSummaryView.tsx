import { useCallback, useEffect, useState } from 'react';
import { ReceiptText, RefreshCw, ShoppingBag } from 'lucide-react';
import type {
  CashierShiftSummaryDTO,
  TenantInfo,
  TransactionDTO,
} from '../../types/kasirlaba';
import { formatDateOnlyId } from '../../utils/bookkeeping';
import { formatDateTimeId, formatRupiah } from '../../utils/kasirlaba';
import { PaginationBar, usePagination } from '../PaginationBar';
import { DigitalReceiptModal } from './DigitalReceiptModal';

interface CashierShiftSummaryViewProps {
  tenant: TenantInfo | null;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  refreshSignal?: number;
}

export function CashierShiftSummaryView({
  tenant,
  authFetch,
  refreshSignal = 0,
}: CashierShiftSummaryViewProps) {
  const [summary, setSummary] = useState<CashierShiftSummaryDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<TransactionDTO | null>(null);
  const shiftTxPagination = usePagination(summary?.transactions ?? [], 5);

  const loadShiftSummary = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/tenant/cashier/shift-summary');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal memuat rekap shift Anda.');
        return;
      }
      setSummary(data.summary as CashierShiftSummaryDTO);
    } catch {
      setError('Gagal terhubung ke server saat memuat rekap shift.');
    } finally {
      setIsLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    void loadShiftSummary();
  }, [loadShiftSummary, refreshSignal]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-950">Rekap Shift Saya</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {summary
              ? `${summary.cashierName} · ${formatDateOnlyId(summary.date)} · Daftar transaksi yang Anda input hari ini`
              : 'Ringkasan transaksi dan omzet penjualan shift hari ini.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadShiftSummary()}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Muat Ulang
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : summary ? (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                <ShoppingBag className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>Total Omzet Shift Hari Ini</span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-emerald-800 tabular-nums">
                {formatRupiah(summary.totalCustomerPayable)}
              </p>
              {summary.totalDiscount > 0 && (
                <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                  Omzet sebelum diskon: {formatRupiah(summary.totalGrossSales)} · Diskon:{' '}
                  {formatRupiah(summary.totalDiscount)}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                <ReceiptText className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>Jumlah Transaksi Saya Hari Ini</span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-950 tabular-nums">
                {summary.transactionCount} transaksi
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Khusus transaksi yang diinput oleh akun kasir Anda hari ini
              </p>
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h3 className="text-sm font-bold text-slate-950">
                Daftar Transaksi Shift Hari Ini ({summary.transactions.length})
              </h3>
            </div>

            {summary.transactions.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Belum ada transaksi yang Anda input pada shift hari ini.
              </div>
            ) : (
              <>
                <div className="divide-y divide-slate-100">
                  {shiftTxPagination.pageItems.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold text-slate-950">
                          {tx.invoiceNo}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {formatDateTimeId(tx.transactedAt)} · {tx.channelName} ·{' '}
                          {tx.items.reduce((s, it) => s + it.qty, 0)} item
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-4 sm:justify-end">
                        <div className="text-left sm:text-right">
                          <p className="font-mono text-sm font-bold text-slate-950 tabular-nums">
                            {formatRupiah(tx.customerPayable)}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                            Bayar: {formatRupiah(tx.amountPaid)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedReceipt(tx)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                        >
                          <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
                          Lihat Struk
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <PaginationBar
                  currentPage={shiftTxPagination.currentPage}
                  totalPages={shiftTxPagination.totalPages}
                  totalItems={shiftTxPagination.totalItems}
                  startItem={shiftTxPagination.startItem}
                  endItem={shiftTxPagination.endItem}
                  pageSize={shiftTxPagination.pageSize}
                  onPageChange={shiftTxPagination.setPage}
                  onPageSizeChange={shiftTxPagination.setPageSize}
                  pageSizeOptions={[5, 10, 20]}
                  itemLabel="transaksi"
                />
              </>
            )}
          </section>
        </>
      ) : null}

      <DigitalReceiptModal
        transaction={selectedReceipt}
        tenant={tenant}
        isOwner={false}
        subtitle="Struk transaksi shift hari ini"
        onClose={() => setSelectedReceipt(null)}
      />
    </div>
  );
}
