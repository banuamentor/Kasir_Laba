import type {
  CashierProductDTO,
  CashierTransactionDTO,
  EntryMode,
  OwnerProductDTO,
  OwnerTransactionDTO,
  UserRole,
} from '../types/kasirlaba.ts';
import { formatRupiah } from './kasirlaba.ts';

export interface PosCartCalcItem {
  priceAtSale: number;
  hppAtSale: number;
  qty: number;
}

export interface PosCheckoutTotals {
  grossTotal: number;
  discount: number;
  customerPayable: number;
  channelFee: number;
  netTotal: number;
  totalHpp: number;
  grossProfit: number;
  marginPct: number;
  amountPaid: number;
  changeAmount: number;
}

/**
 * Pure BIGINT-safe integer Rupiah POS checkout calculator.
 * - grossTotal = sum(priceAtSale * qty)
 * - discount is clamped between 0 and grossTotal
 * - customerPayable = grossTotal - discount
 * - channelFee = round(customerPayable * commissionPct / 100) + fixedFee
 * - netTotal = max(0, customerPayable - channelFee)
 * - grossProfit = netTotal - totalHpp
 */
export function calculatePosTotals(params: {
  items: PosCartCalcItem[];
  discount: number;
  commissionPct: number;
  fixedFee: number;
  amountPaid?: number;
}): PosCheckoutTotals {
  const grossTotal = params.items.reduce(
    (sum, item) => sum + Math.trunc(item.priceAtSale) * Math.max(0, Math.trunc(item.qty)),
    0
  );
  const totalHpp = params.items.reduce(
    (sum, item) => sum + Math.trunc(item.hppAtSale) * Math.max(0, Math.trunc(item.qty)),
    0
  );

  const safeDiscount = Math.min(Math.max(0, Math.trunc(params.discount || 0)), grossTotal);
  const customerPayable = grossTotal - safeDiscount;

  const pct = Math.max(0, Math.min(100, Number(params.commissionPct || 0)));
  const safeFixedFee = Math.max(0, Math.trunc(params.fixedFee || 0));
  const percentageFee = Math.round((customerPayable * pct) / 100);
  const channelFee = Math.min(customerPayable, percentageFee + safeFixedFee);
  const netTotal = Math.max(0, customerPayable - channelFee);

  const grossProfit = netTotal - totalHpp;
  const marginPct = netTotal > 0 ? Math.round((grossProfit / netTotal) * 1000) / 10 : 0;

  const rawPaid =
    params.amountPaid === undefined || params.amountPaid === null
      ? customerPayable
      : Math.max(0, Math.trunc(params.amountPaid));
  const changeAmount = Math.max(0, rawPaid - customerPayable);

  return {
    grossTotal,
    discount: safeDiscount,
    customerPayable,
    channelFee,
    netTotal,
    totalHpp,
    grossProfit,
    marginPct,
    amountPaid: rawPaid,
    changeAmount,
  };
}

export function calculateProductMargin(sellingPrice: number, currentHpp: number): {
  grossProfit: number;
  marginPct: number;
} {
  const price = Math.max(0, Math.trunc(sellingPrice));
  const hpp = Math.max(0, Math.trunc(currentHpp));
  const grossProfit = price - hpp;
  const marginPct = price > 0 ? Math.round((grossProfit / price) * 1000) / 10 : 0;
  return { grossProfit, marginPct };
}

/**
 * Validates that HPP (cost of goods sold) does not exceed the selling price.
 * Equal values (break-even / 0 margin) are permitted; strictly higher HPP is blocked.
 */
export function validateHppAgainstSellingPrice(
  sellingPrice: number,
  hpp: number
): { valid: boolean; error: string | null } {
  const safePrice = Math.max(0, Math.trunc(sellingPrice));
  const safeHpp = Math.max(0, Math.trunc(hpp));
  if (safeHpp > safePrice) {
    return {
      valid: false,
      error: `Peringatan: Nilai HPP (${formatRupiah(safeHpp)}) lebih tinggi daripada harga jual (${formatRupiah(safePrice)}). Naikkan harga jual atau sesuaikan HPP agar produk dapat disimpan.`,
    };
  }
  return { valid: true, error: null };
}

export interface RawProductRecord {
  id: number;
  name: string;
  category: string;
  sellingPrice: number;
  currentHpp: number;
  isActive: boolean;
  updatedAt: Date | string;
}

/**
 * CRITICAL SECURITY FILTER:
 * For role === 'cashier', NEVER return currentHpp, grossProfit, or marginPct.
 */
export function sanitizeProductForRole(
  product: RawProductRecord,
  role: UserRole
): CashierProductDTO | OwnerProductDTO {
  const updatedAtIso =
    product.updatedAt instanceof Date ? product.updatedAt.toISOString() : String(product.updatedAt);

  const base: CashierProductDTO = {
    id: product.id,
    name: product.name,
    category: product.category,
    sellingPrice: Number(product.sellingPrice),
    isActive: Boolean(product.isActive),
    updatedAt: updatedAtIso,
  };

  if (role === 'cashier') {
    return base;
  }

  const hpp = Number(product.currentHpp);
  const { grossProfit, marginPct } = calculateProductMargin(base.sellingPrice, hpp);
  return {
    ...base,
    currentHpp: hpp,
    grossProfit,
    marginPct,
  };
}

export interface RawTransactionItemRecord {
  id: number;
  productId: number | null;
  productNameSnapshot: string;
  qty: number;
  priceAtSale: number;
  hppAtSale: number;
}

export interface RawTransactionRecord {
  id: number;
  invoiceNo: string;
  entryMode: string;
  channelId: number | null;
  channelName: string;
  cashierName: string | null;
  grossTotal: number;
  discount: number;
  channelFee: number;
  netTotal: number;
  amountPaid: number;
  changeAmount: number;
  paymentStatus: string;
  customerName?: string | null;
  notes?: string | null;
  transactedAt: Date | string;
  lastEditedAt?: Date | string | null;
  lastEditReason?: string | null;
  items: RawTransactionItemRecord[];
}

/**
 * CRITICAL SECURITY FILTER:
 * For role === 'cashier', strips hppAtSale, lineHpp, lineProfit, totalHpp, grossProfit, and marginPct completely.
 */
export function sanitizeTransactionForRole(
  tx: RawTransactionRecord,
  role: UserRole
): CashierTransactionDTO | OwnerTransactionDTO {
  const transactedAtIso =
    tx.transactedAt instanceof Date ? tx.transactedAt.toISOString() : String(tx.transactedAt);
  const grossTotal = Number(tx.grossTotal);
  const discount = Number(tx.discount);
  const customerPayable = Math.max(0, grossTotal - discount);
  const channelFee = Number(tx.channelFee);
  const netTotal = Number(tx.netTotal);
  const amountPaid = Number(tx.amountPaid);
  const changeAmount = Number(tx.changeAmount);

  const lastEditedAtIso =
    tx.lastEditedAt instanceof Date
      ? tx.lastEditedAt.toISOString()
      : tx.lastEditedAt
        ? String(tx.lastEditedAt)
        : null;

  if (role === 'cashier') {
    return {
      id: tx.id,
      invoiceNo: tx.invoiceNo,
      entryMode: (
        tx.entryMode === 'manual_log'
          ? 'manual_log'
          : tx.entryMode === 'leisure'
            ? 'leisure'
            : 'pos'
      ) as EntryMode,
      channelId: tx.channelId,
      channelName: tx.channelName,
      cashierName: tx.cashierName,
      grossTotal,
      discount,
      customerPayable,
      channelFee,
      netTotal,
      amountPaid,
      changeAmount,
      paymentStatus: tx.paymentStatus,
      customerName: tx.customerName ?? null,
      notes: tx.notes ?? null,
      transactedAt: transactedAtIso,
      lastEditedAt: lastEditedAtIso,
      lastEditReason: tx.lastEditReason ?? null,
      items: tx.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productNameSnapshot: item.productNameSnapshot,
        qty: item.qty,
        priceAtSale: Number(item.priceAtSale),
        lineTotal: Number(item.priceAtSale) * item.qty,
      })),
    };
  }

  let totalHpp = 0;
  const ownerItems = tx.items.map((item) => {
    const priceAtSale = Number(item.priceAtSale);
    const hppAtSale = Number(item.hppAtSale);
    const lineTotal = priceAtSale * item.qty;
    const lineHpp = hppAtSale * item.qty;
    totalHpp += lineHpp;
    return {
      id: item.id,
      productId: item.productId,
      productNameSnapshot: item.productNameSnapshot,
      qty: item.qty,
      priceAtSale,
      lineTotal,
      hppAtSale,
      lineHpp,
      lineProfit: lineTotal - lineHpp,
    };
  });

  const grossProfit = netTotal - totalHpp;
  const marginPct = netTotal > 0 ? Math.round((grossProfit / netTotal) * 1000) / 10 : 0;

  return {
    id: tx.id,
    invoiceNo: tx.invoiceNo,
    entryMode: (
      tx.entryMode === 'manual_log'
        ? 'manual_log'
        : tx.entryMode === 'leisure'
          ? 'leisure'
          : 'pos'
    ) as EntryMode,
    channelId: tx.channelId,
    channelName: tx.channelName,
    cashierName: tx.cashierName,
    grossTotal,
    discount,
    customerPayable,
    channelFee,
    netTotal,
    amountPaid,
    changeAmount,
    paymentStatus: tx.paymentStatus,
    customerName: tx.customerName ?? null,
    notes: tx.notes ?? null,
    transactedAt: transactedAtIso,
    lastEditedAt: lastEditedAtIso,
    lastEditReason: tx.lastEditReason ?? null,
    totalHpp,
    grossProfit,
    marginPct,
    items: ownerItems,
  };
}

export function generateInvoiceNo(tenantId: number, now: Date = new Date(), randomSuffix?: number): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const suffix = String(
    randomSuffix !== undefined ? randomSuffix : Math.floor(1000 + Math.random() * 9000)
  ).padStart(4, '0');
  return `KL-${tenantId}-${yyyy}${mm}${dd}-${suffix}`;
}

export function getDefaultMarketingChannelsSeed() {
  return [
    { name: 'Walk-in / Toko', commissionPct: '0.00', fixedFee: 0, isDefault: true },
    { name: 'WhatsApp', commissionPct: '0.00', fixedFee: 0, isDefault: false },
    { name: 'Instagram / TikTok', commissionPct: '0.00', fixedFee: 0, isDefault: false },
    { name: 'GoFood / GrabFood', commissionPct: '20.00', fixedFee: 0, isDefault: false },
  ];
}
