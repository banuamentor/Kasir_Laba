import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import type { TenantInfo, TransactionDTO } from '../../types/kasirlaba';
import {
  buildReceiptWhatsAppText,
  buildWhatsAppShareUrl,
} from '../../utils/analytics';
import { formatDateTimeId, formatRupiah } from '../../utils/kasirlaba';
import { generateCompactReceiptPdf } from '../../utils/pdf-generator';

interface DigitalReceiptModalProps {
  transaction: TransactionDTO | null;
  tenant: TenantInfo | null;
  isOwner?: boolean;
  subtitle?: string;
  primaryCloseLabel?: string;
  onClose: () => void;
  onCreateFormalInvoice?: (tx: TransactionDTO) => void;
}

export function DigitalReceiptModal({
  transaction,
  tenant,
  isOwner = false,
  subtitle = 'Struk digital siap cetak, unduh PDF, atau kirim via WhatsApp',
  primaryCloseLabel = 'Tutup',
  onClose,
  onCreateFormalInvoice,
}: DigitalReceiptModalProps) {
  const [copiedWa, setCopiedWa] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  if (!transaction) return null;

  const waText = buildReceiptWhatsAppText(transaction, tenant);
  const waUrl = buildWhatsAppShareUrl(waText);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = () => {
    const result = generateCompactReceiptPdf(transaction, tenant);
    setShareNote(`PDF struk ${result.filename} berhasil diunduh.`);
    window.setTimeout(() => setShareNote(null), 3000);
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(waText);
      setCopiedWa(true);
      window.setTimeout(() => setCopiedWa(false), 2200);
    } catch {
      setShareNote('Salin manual tidak tersedia di browser ini.');
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Nota ${transaction.invoiceNo}`,
          text: waText,
        });
        return;
      } catch {
        // User canceled share sheet; ignore silently
      }
    }
    await handleCopyText();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="digital-receipt-title"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-md sm:rounded-2xl print:max-h-none print:max-w-none print:border-0 print:p-0 print:shadow-none">
        <div className="flex items-start justify-between gap-3 print:hidden">
          <div>
            <p className="text-xs font-semibold text-emerald-700">{subtitle}</p>
            <h2
              id="digital-receipt-title"
              className="mt-0.5 font-display text-lg font-bold text-slate-950"
            >
              Nota / Struk Digital
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup struk digital"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Printable Customer-Facing Receipt Body (Strictly ZERO HPP/Profit) */}
        <div className="receipt-print-area mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs print:mt-0 print:rounded-none print:border-0 print:bg-white">
          <div className="border-b border-dashed border-slate-300 pb-3 text-center">
            {tenant?.logoBase64 && (
              <img
                src={tenant.logoBase64}
                alt={`Logo ${tenant.name}`}
                className="mx-auto mb-2 h-11 w-11 rounded-lg object-contain"
              />
            )}
            <p className="font-display text-base font-bold text-slate-950">
              {tenant?.name || 'KasirLaba'}
            </p>
            {tenant?.address && <p className="mt-0.5 text-slate-500">{tenant.address}</p>}
            {(tenant?.whatsappNumber || tenant?.phone) && (
              <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                WA: {tenant.whatsappNumber || tenant.phone}
              </p>
            )}
            <p className="mt-2 font-mono font-semibold text-slate-900">{transaction.invoiceNo}</p>
            <p className="mt-0.5 text-slate-500">
              {formatDateTimeId(transaction.transactedAt)} · {transaction.channelName}
            </p>
            {transaction.cashierName && (
              <p className="text-slate-500">Kasir: {transaction.cashierName}</p>
            )}
            {transaction.customerName?.trim() && (
              <p className="mt-0.5 font-medium text-slate-800">
                Pembeli: {transaction.customerName.trim()}
              </p>
            )}
          </div>

          <div className="my-3 space-y-2 border-b border-dashed border-slate-300 pb-3">
            {transaction.items.map((item) => (
              <div key={item.id} className="flex justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">{item.productNameSnapshot}</p>
                  <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {item.qty} × {formatRupiah(item.priceAtSale)}
                  </p>
                </div>
                <span className="shrink-0 font-mono font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(item.lineTotal)}
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">{formatRupiah(transaction.grossTotal)}</span>
            </div>
            {transaction.discount > 0 && (
              <div className="flex justify-between text-amber-800">
                <span>Diskon</span>
                <span className="font-mono tabular-nums">
                  -{formatRupiah(transaction.discount)}
                </span>
              </div>
            )}
            <div className="flex justify-between pt-1 text-sm font-bold text-slate-950">
              <span>Total Bayar</span>
              <span className="font-mono tabular-nums">
                {formatRupiah(transaction.customerPayable)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Uang Diterima</span>
              <span className="font-mono tabular-nums">{formatRupiah(transaction.amountPaid)}</span>
            </div>
            <div className="flex justify-between font-semibold text-emerald-800">
              <span>Kembalian</span>
              <span className="font-mono tabular-nums">
                {formatRupiah(transaction.changeAmount)}
              </span>
            </div>
            {tenant?.bankInfo && (
              <p className="mt-2 border-t border-dashed border-slate-300 pt-2 text-[11px] text-slate-500">
                Pembayaran: {tenant.bankInfo}
              </p>
            )}
            <p className="pt-2 text-center text-[11px] text-slate-500">
              Terima kasih atas kunjungan Anda!
            </p>
          </div>
        </div>

        {shareNote && (
          <p
            role="status"
            className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 print:hidden"
          >
            {shareNote}
          </p>
        )}

        {/* Primary Action Buttons */}
        <div className="mt-4 grid grid-cols-2 gap-2 print:hidden">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Cetak Struk
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Unduh PDF Ringkas
          </button>

          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            Kirim ke WhatsApp
          </a>

          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            {copiedWa ? (
              <>
                <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Teks Tersalin
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                Salin Teks WA
              </>
            )}
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row print:hidden">
          {isOwner && onCreateFormalInvoice && (
            <button
              type="button"
              onClick={() => onCreateFormalInvoice(transaction)}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-50 px-4 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              Buat Invoice Formal
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            {primaryCloseLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
