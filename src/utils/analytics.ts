import type {
  AnalyticsChannelStatDTO,
  AnalyticsOpexCategoryDTO,
  AnalyticsPeriodPreset,
  AnalyticsTopProductDTO,
  AnalyticsTrendPointDTO,
  FormalInvoiceDTO,
  FormalInvoicePaymentStatus,
  OwnerAnalyticsReportDTO,
  TenantInfo,
  TransactionDTO,
} from '../types/kasirlaba.ts';
import { formatDateOnlyId, formatMonthLabelId } from './bookkeeping.ts';
import { formatDateTimeId, formatRupiah } from './kasirlaba.ts';

export interface PeriodRange {
  preset: AnalyticsPeriodPreset;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  label: string;
  granularity: 'day' | 'month';
}

function formatYmd(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parseYmdToUtcMs(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Resolves a period preset or custom range into inclusive YYYY-MM-DD bounds,
 * display label, and chart granularity ('day' for <= 45 days, 'month' otherwise).
 */
export function resolveAnalyticsPeriodRange(params: {
  preset?: string;
  startDate?: string;
  endDate?: string;
  now?: Date;
}): PeriodRange {
  const now = params.now ? new Date(params.now.getTime()) : new Date();
  const todayStr = formatYmd(now);
  const rawPreset = params.preset || 'month';
  const preset: AnalyticsPeriodPreset =
    rawPreset === 'today' ||
    rawPreset === '7d' ||
    rawPreset === 'month' ||
    rawPreset === 'quarter' ||
    rawPreset === 'custom'
      ? rawPreset
      : 'month';

  let startDate = todayStr;
  let endDate = todayStr;
  let label = 'Hari Ini';

  if (preset === 'today') {
    startDate = todayStr;
    endDate = todayStr;
    label = `Hari Ini (${formatDateOnlyId(todayStr)})`;
  } else if (preset === '7d') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    startDate = formatYmd(start);
    endDate = todayStr;
    label = `7 Hari Terakhir (${formatDateOnlyId(startDate)} – ${formatDateOnlyId(endDate)})`;
  } else if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    startDate = formatYmd(start);
    endDate = todayStr;
    label = `Bulan Ini (${formatMonthLabelId(todayStr.slice(0, 7))})`;
  } else if (preset === 'quarter') {
    const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
    const start = new Date(now.getFullYear(), qStartMonth, 1);
    startDate = formatYmd(start);
    endDate = todayStr;
    const qNum = Math.floor(now.getMonth() / 3) + 1;
    label = `Kuartal ${qNum} ${now.getFullYear()} (${formatDateOnlyId(startDate)} – ${formatDateOnlyId(endDate)})`;
  } else {
    const validStart = params.startDate && /^\d{4}-\d{2}-\d{2}$/.test(params.startDate);
    const validEnd = params.endDate && /^\d{4}-\d{2}-\d{2}$/.test(params.endDate);
    startDate = validStart ? params.startDate! : todayStr;
    endDate = validEnd ? params.endDate! : todayStr;
    if (startDate > endDate) {
      const tmp = startDate;
      startDate = endDate;
      endDate = tmp;
    }
    label = `${formatDateOnlyId(startDate)} – ${formatDateOnlyId(endDate)}`;
  }

  const diffDays = Math.round((parseYmdToUtcMs(endDate) - parseYmdToUtcMs(startDate)) / 86400000) + 1;
  const granularity: 'day' | 'month' = diffDays > 45 ? 'month' : 'day';

  return { preset, startDate, endDate, label, granularity };
}

export interface AnalyticsRawTxItem {
  productId: number | null;
  productNameSnapshot: string;
  qty: number;
  priceAtSale: number;
  hppAtSale: number;
}

export interface AnalyticsRawTransaction {
  id: number;
  channelId: number | null;
  channelName: string;
  grossTotal: number;
  discount: number;
  channelFee: number;
  netTotal: number;
  transactedAt: Date | string;
  items: AnalyticsRawTxItem[];
}

export interface AnalyticsRawExpense {
  category: string;
  amount: number;
}

function getBucketFromTimestamp(ts: Date | string, granularity: 'day' | 'month'): string {
  const d = ts instanceof Date ? ts : new Date(ts);
  const ymd = formatYmd(d);
  return granularity === 'month' ? ymd.slice(0, 7) : ymd;
}

function enumeratePeriodBuckets(startDate: string, endDate: string, granularity: 'day' | 'month'): string[] {
  const buckets: string[] = [];
  if (granularity === 'day') {
    let curMs = parseYmdToUtcMs(startDate);
    const endMs = parseYmdToUtcMs(endDate);
    let safety = 0;
    while (curMs <= endMs && safety < 60) {
      const d = new Date(curMs);
      const yyyy = d.getUTCFullYear();
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(d.getUTCDate()).padStart(2, '0');
      buckets.push(`${yyyy}-${mm}-${dd}`);
      curMs += 86400000;
      safety += 1;
    }
  } else {
    const [sy, sm] = startDate.split('-').map(Number);
    const [ey, em] = endDate.split('-').map(Number);
    let y = sy;
    let m = sm;
    let safety = 0;
    while ((y < ey || (y === ey && m <= em)) && safety < 36) {
      buckets.push(`${y}-${String(m).padStart(2, '0')}`);
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      safety += 1;
    }
  }
  return buckets;
}

/**
 * Pure BIGINT-safe 4-layer P&L, trend series, Top Products, Channel Effectiveness,
 * and OpEx category breakdown calculator for Owner Analytics & PDF Report.
 */
export function computeAnalyticsReport(params: {
  period: PeriodRange;
  transactions: AnalyticsRawTransaction[];
  expenses: AnalyticsRawExpense[];
}): OwnerAnalyticsReportDTO {
  let grossRevenue = 0;
  let totalDiscount = 0;
  let totalChannelFee = 0;
  let netRevenue = 0;
  let totalHpp = 0;

  // Trend buckets initialized across the period
  const trendMap = new Map<string, AnalyticsTrendPointDTO>();
  for (const bucket of enumeratePeriodBuckets(
    params.period.startDate,
    params.period.endDate,
    params.period.granularity
  )) {
    trendMap.set(bucket, {
      bucket,
      label:
        params.period.granularity === 'month'
          ? formatMonthLabelId(bucket).slice(0, 3) + ' ' + bucket.slice(2, 4)
          : formatDateOnlyId(bucket).slice(0, 6),
      grossRevenue: 0,
      netRevenue: 0,
      grossProfit: 0,
      transactionCount: 0,
    });
  }

  // Top Products map
  const productMap = new Map<
    string,
    {
      key: string;
      productId: number | null;
      productName: string;
      qtySold: number;
      grossRevenue: number;
      totalHpp: number;
    }
  >();

  // Channel Effectiveness map
  const channelMap = new Map<
    string,
    {
      channelId: number | null;
      channelName: string;
      transactionCount: number;
      grossRevenue: number;
      totalDiscount: number;
      totalChannelFee: number;
      netRevenue: number;
      totalHpp: number;
    }
  >();

  for (const tx of params.transactions) {
    let txItemGross = 0;
    let txItemHpp = 0;

    for (const item of tx.items) {
      const qty = Math.max(0, Math.trunc(item.qty));
      const lineGross = Math.trunc(item.priceAtSale) * qty;
      const lineHpp = Math.trunc(item.hppAtSale) * qty;
      txItemGross += lineGross;
      txItemHpp += lineHpp;

      const pKey = item.productId !== null ? `id:${item.productId}` : `name:${item.productNameSnapshot.toLowerCase()}`;
      const existingProd = productMap.get(pKey);
      if (existingProd) {
        existingProd.qtySold += qty;
        existingProd.grossRevenue += lineGross;
        existingProd.totalHpp += lineHpp;
      } else {
        productMap.set(pKey, {
          key: pKey,
          productId: item.productId,
          productName: item.productNameSnapshot,
          qtySold: qty,
          grossRevenue: lineGross,
          totalHpp: lineHpp,
        });
      }
    }

    const txGross = tx.items.length > 0 ? txItemGross : Math.trunc(tx.grossTotal);
    const txDiscount = Math.trunc(tx.discount);
    const txFee = Math.trunc(tx.channelFee);
    const txNet = Math.trunc(tx.netTotal);
    const txGrossProfit = txNet - txItemHpp;

    grossRevenue += txGross;
    totalDiscount += txDiscount;
    totalChannelFee += txFee;
    netRevenue += txNet;
    totalHpp += txItemHpp;

    // Trend bucket
    const bucket = getBucketFromTimestamp(tx.transactedAt, params.period.granularity);
    const bucketEntry = trendMap.get(bucket) ?? {
      bucket,
      label:
        params.period.granularity === 'month'
          ? formatMonthLabelId(bucket).slice(0, 3) + ' ' + bucket.slice(2, 4)
          : formatDateOnlyId(bucket).slice(0, 6),
      grossRevenue: 0,
      netRevenue: 0,
      grossProfit: 0,
      transactionCount: 0,
    };
    bucketEntry.grossRevenue += txGross;
    bucketEntry.netRevenue += txNet;
    bucketEntry.grossProfit += txGrossProfit;
    bucketEntry.transactionCount += 1;
    trendMap.set(bucket, bucketEntry);

    // Channel aggregation
    const chKey = tx.channelId !== null ? `ch:${tx.channelId}` : `chname:${tx.channelName}`;
    const chEntry = channelMap.get(chKey) ?? {
      channelId: tx.channelId,
      channelName: tx.channelName || 'Walk-in / Toko',
      transactionCount: 0,
      grossRevenue: 0,
      totalDiscount: 0,
      totalChannelFee: 0,
      netRevenue: 0,
      totalHpp: 0,
    };
    chEntry.transactionCount += 1;
    chEntry.grossRevenue += txGross;
    chEntry.totalDiscount += txDiscount;
    chEntry.totalChannelFee += txFee;
    chEntry.netRevenue += txNet;
    chEntry.totalHpp += txItemHpp;
    channelMap.set(chKey, chEntry);
  }

  // OpEx aggregation
  let totalOpex = 0;
  const opexCatMap = new Map<string, AnalyticsOpexCategoryDTO>();
  for (const exp of params.expenses) {
    const amt = Math.max(0, Math.trunc(exp.amount));
    totalOpex += amt;
    const existing = opexCatMap.get(exp.category);
    if (existing) {
      existing.totalAmount += amt;
      existing.count += 1;
    } else {
      opexCatMap.set(exp.category, {
        category: exp.category,
        totalAmount: amt,
        count: 1,
      });
    }
  }

  const totalDeductions = totalDiscount + totalChannelFee;
  const grossProfit = netRevenue - totalHpp;
  const grossMarginPct = netRevenue > 0 ? Math.round((grossProfit / netRevenue) * 1000) / 10 : 0;
  const netProfit = grossProfit - totalOpex;
  const netMarginPct = netRevenue > 0 ? Math.round((netProfit / netRevenue) * 1000) / 10 : 0;

  const topProducts: AnalyticsTopProductDTO[] = Array.from(productMap.values()).map((p) => {
    const profit = p.grossRevenue - p.totalHpp;
    const marginPct = p.grossRevenue > 0 ? Math.round((profit / p.grossRevenue) * 1000) / 10 : 0;
    return {
      ...p,
      grossProfit: profit,
      marginPct,
    };
  });

  const channels: AnalyticsChannelStatDTO[] = Array.from(channelMap.values())
    .map((ch) => ({
      ...ch,
      aov: ch.transactionCount > 0 ? Math.round(ch.grossRevenue / ch.transactionCount) : 0,
      grossProfit: ch.netRevenue - ch.totalHpp,
    }))
    .sort((a, b) => b.grossRevenue - a.grossRevenue);

  const trend = Array.from(trendMap.values()).sort((a, b) => a.bucket.localeCompare(b.bucket));
  const opexByCategory = Array.from(opexCatMap.values()).sort(
    (a, b) => b.totalAmount - a.totalAmount
  );

  return {
    period: params.period,
    pnl: {
      transactionCount: params.transactions.length,
      grossRevenue,
      totalDiscount,
      totalChannelFee,
      totalDeductions,
      netRevenue,
      totalHpp,
      grossProfit,
      grossMarginPct,
      totalOpex,
      netProfit,
      netMarginPct,
    },
    trend,
    topProducts: sortTopProducts(topProducts, 'qty'),
    channels,
    opexByCategory,
    transactions: [],
    auditLogs: [],
  };
}

export function sortTopProducts(
  products: AnalyticsTopProductDTO[],
  sortBy: 'qty' | 'profit'
): AnalyticsTopProductDTO[] {
  return [...products].sort((a, b) => {
    if (sortBy === 'profit') {
      return b.grossProfit - a.grossProfit || b.qtySold - a.qtySold;
    }
    return b.qtySold - a.qtySold || b.grossProfit - a.grossProfit;
  });
}

// ========================
// SEQUENTIAL INVOICE NUMBER & PAYMENT BREAKDOWN
// ========================

export function formatSequentialInvoiceNumber(yearMonth: string, nextSeq: number): string {
  const cleanYm = yearMonth.replace(/[^0-9]/g, '').slice(0, 6);
  const safeSeq = Math.max(1, Math.trunc(nextSeq));
  return `INV-${cleanYm}-${String(safeSeq).padStart(4, '0')}`;
}

export function extractInvoiceSequence(invoiceNumber: string, yearMonth: string): number {
  const cleanYm = yearMonth.replace(/[^0-9]/g, '').slice(0, 6);
  const regex = new RegExp(`^INV-${cleanYm}-(\\d+)$`);
  const match = regex.exec(invoiceNumber.trim());
  return match ? Number(match[1]) : 0;
}

export function computeInvoicePaymentBreakdown(params: {
  customerPayable: number;
  dpAmount: number;
}): {
  dpAmount: number;
  remainingAmount: number;
  paymentStatusLabel: FormalInvoicePaymentStatus;
} {
  const total = Math.max(0, Math.trunc(params.customerPayable));
  const dp = Math.min(total, Math.max(0, Math.trunc(params.dpAmount)));
  const remainingAmount = Math.max(0, total - dp);

  let paymentStatusLabel: FormalInvoicePaymentStatus;
  if (total === 0 || remainingAmount === 0) {
    paymentStatusLabel = 'Lunas';
  } else if (dp > 0) {
    paymentStatusLabel = 'DP';
  } else {
    paymentStatusLabel = 'Belum Lunas';
  }

  return {
    dpAmount: dp,
    remainingAmount,
    paymentStatusLabel,
  };
}

// ========================
// WHATSAPP SHARE HELPERS
// ========================

export function normalizeIndonesianWhatsAppPhone(rawPhone?: string | null): string {
  if (!rawPhone) return '';
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

export function buildWhatsAppShareUrl(text: string, phone?: string | null): string {
  const normalized = normalizeIndonesianWhatsAppPhone(phone);
  const encoded = encodeURIComponent(text);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildReceiptWhatsAppText(tx: TransactionDTO, tenant?: TenantInfo | null): string {
  const buyerName = tx.customerName?.trim();
  const lines = [
    `*${tenant?.name || 'KasirLaba'}*`,
    ...(tenant?.address ? [tenant.address] : []),
    `Nota: ${tx.invoiceNo}`,
    `Tanggal: ${formatDateTimeId(tx.transactedAt)}`,
    `Kanal: ${tx.channelName}`,
    ...(buyerName ? [`Pembeli: ${buyerName}`] : []),
    '------------------------',
    ...tx.items.map(
      (it) => `${it.productNameSnapshot} (${it.qty}x) — ${formatRupiah(it.lineTotal)}`
    ),
    '------------------------',
    `Subtotal: ${formatRupiah(tx.grossTotal)}`,
    ...(tx.discount > 0 ? [`Diskon: -${formatRupiah(tx.discount)}`] : []),
    `*Total Bayar: ${formatRupiah(tx.customerPayable)}*`,
    `Dibayar: ${formatRupiah(tx.amountPaid)}`,
    `Kembalian: ${formatRupiah(tx.changeAmount)}`,
    'Terima kasih atas kunjungan Anda!',
  ];
  return lines.join('\n');
}

export function buildInvoiceWhatsAppText(invoice: FormalInvoiceDTO, tenant?: TenantInfo | null): string {
  const lines = [
    `*INVOICE ${invoice.invoiceNumber}*`,
    `*${tenant?.name || 'KasirLaba'}*`,
    ...(tenant?.address ? [tenant.address] : []),
    '------------------------',
    `Kepada: ${invoice.customerName}`,
    `Status: *${invoice.paymentStatusLabel}*`,
    ...(invoice.dueDate ? [`Jatuh Tempo: ${formatDateOnlyId(invoice.dueDate)}`] : []),
    '------------------------',
    ...invoice.items.map(
      (it) => `${it.productNameSnapshot} (${it.qty}x) — ${formatRupiah(it.lineTotal)}`
    ),
    '------------------------',
    `Total Tagihan: *${formatRupiah(invoice.customerPayable)}*`,
    ...(invoice.dpAmount > 0 ? [`DP / Terbayar: ${formatRupiah(invoice.dpAmount)}`] : []),
    ...(invoice.remainingAmount > 0
      ? [`*Sisa Tagihan: ${formatRupiah(invoice.remainingAmount)}*`]
      : ['*Status: LUNAS*']),
    ...(tenant?.bankInfo ? ['', `Info Pembayaran:`, tenant.bankInfo] : []),
    ...(invoice.paymentNote ? ['', `Catatan: ${invoice.paymentNote}`] : []),
  ];
  return lines.join('\n');
}
