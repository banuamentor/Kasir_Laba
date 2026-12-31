import { and, desc, eq, gte, inArray, like, lte, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  invoices,
  marketingChannels,
  operationalExpenses,
  tenants,
  transactionAuditLogs,
  transactionItems,
  transactions,
  users,
} from './schema.ts';
import type {
  AnalyticsTransactionDetailDTO,
  CashierShiftSummaryDTO,
  CashierTransactionDTO,
  FormalInvoiceDTO,
  OwnerAnalyticsReportDTO,
  TenantInfo,
  TenantPlan,
  TransactionAuditLogDTO,
} from '../types/kasirlaba.ts';
import {
  computeAnalyticsReport,
  computeInvoicePaymentBreakdown,
  extractInvoiceSequence,
  formatSequentialInvoiceNumber,
  resolveAnalyticsPeriodRange,
} from '../utils/analytics.ts';
import { sanitizeTransactionForRole } from '../utils/pos.ts';

// ========================
// OWNER PERIOD ANALYTICS (4-LAYER P&L, TREND, TOP PRODUCTS, CHANNELS, LEDGER & AUDIT LOGS)
// ========================

export async function getOwnerAnalyticsReport(params: {
  tenantId: number;
  preset?: string;
  startDate?: string;
  endDate?: string;
}): Promise<OwnerAnalyticsReportDTO> {
  try {
    const period = resolveAnalyticsPeriodRange({
      preset: params.preset,
      startDate: params.startDate,
      endDate: params.endDate,
    });

    // Convert YYYY-MM-DD bounds to inclusive timestamp window (cover timezone offsets cleanly)
    const startTs = new Date(`${period.startDate}T00:00:00.000Z`);
    startTs.setUTCHours(startTs.getUTCHours() - 12);
    const endTs = new Date(`${period.endDate}T23:59:59.999Z`);
    endTs.setUTCHours(endTs.getUTCHours() + 12);

    const [txRows, expenseRows, auditRows] = await Promise.all([
      db
        .select({
          tx: transactions,
          channelName: marketingChannels.name,
          cashierName: users.name,
        })
        .from(transactions)
        .leftJoin(marketingChannels, eq(transactions.channelId, marketingChannels.id))
        .leftJoin(users, eq(transactions.userId, users.id))
        .where(
          and(
            eq(transactions.tenantId, params.tenantId),
            gte(transactions.transactedAt, startTs),
            lte(transactions.transactedAt, endTs)
          )
        )
        .orderBy(desc(transactions.transactedAt), desc(transactions.id)),
      db
        .select({
          category: operationalExpenses.category,
          amount: operationalExpenses.amount,
        })
        .from(operationalExpenses)
        .where(
          and(
            eq(operationalExpenses.tenantId, params.tenantId),
            gte(operationalExpenses.expenseDate, period.startDate),
            lte(operationalExpenses.expenseDate, period.endDate)
          )
        ),
      db
        .select({
          log: transactionAuditLogs,
          actorName: users.name,
        })
        .from(transactionAuditLogs)
        .leftJoin(users, eq(transactionAuditLogs.actedBy, users.id))
        .where(
          and(
            eq(transactionAuditLogs.tenantId, params.tenantId),
            gte(transactionAuditLogs.createdAt, startTs),
            lte(transactionAuditLogs.createdAt, endTs)
          )
        )
        .orderBy(desc(transactionAuditLogs.createdAt), desc(transactionAuditLogs.id)),
    ]);

    const toLocalYmd = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    // Filter transactions & audit logs precisely to YYYY-MM-DD bounds in server local calendar
    const filteredTxRows = txRows.filter((row) => {
      const ymd = toLocalYmd(row.tx.transactedAt);
      return ymd >= period.startDate && ymd <= period.endDate;
    });

    const filteredAuditLogs: TransactionAuditLogDTO[] = auditRows
      .filter((row) => {
        const ymd = toLocalYmd(row.log.createdAt);
        return ymd >= period.startDate && ymd <= period.endDate;
      })
      .map((row) => ({
        id: row.log.id,
        transactionId: row.log.transactionId,
        invoiceNoSnapshot: row.log.invoiceNoSnapshot,
        action: row.log.action === 'DELETE' ? 'DELETE' : 'EDIT',
        reason: row.log.reason,
        previousSummary: row.log.previousSummary,
        updatedSummary: row.log.updatedSummary,
        actedByName: row.actorName ?? 'Pengguna',
        createdAt: row.log.createdAt.toISOString(),
      }));

    const txIds = filteredTxRows.map((r) => r.tx.id);
    const allItems =
      txIds.length > 0
        ? await db
            .select()
            .from(transactionItems)
            .where(
              and(
                eq(transactionItems.tenantId, params.tenantId),
                inArray(transactionItems.transactionId, txIds)
              )
            )
            .orderBy(transactionItems.id)
        : [];

    const itemsByTx = new Map<number, typeof allItems>();
    for (const item of allItems) {
      const list = itemsByTx.get(item.transactionId) ?? [];
      list.push(item);
      itemsByTx.set(item.transactionId, list);
    }

    const baseReport = computeAnalyticsReport({
      period,
      transactions: filteredTxRows.map((row) => ({
        id: row.tx.id,
        channelId: row.tx.channelId,
        channelName: row.channelName ?? 'Walk-in / Toko',
        grossTotal: Number(row.tx.grossTotal),
        discount: Number(row.tx.discount),
        channelFee: Number(row.tx.channelFee),
        netTotal: Number(row.tx.netTotal),
        transactedAt: row.tx.transactedAt,
        items: (itemsByTx.get(row.tx.id) ?? []).map((it) => ({
          productId: it.productId,
          productNameSnapshot: it.productNameSnapshot,
          qty: it.qty,
          priceAtSale: Number(it.priceAtSale),
          hppAtSale: Number(it.hppAtSale),
        })),
      })),
      expenses: expenseRows.map((e) => ({
        category: e.category,
        amount: Number(e.amount),
      })),
    });

    const transactionDetails: AnalyticsTransactionDetailDTO[] = filteredTxRows.map((row) => {
      const items = itemsByTx.get(row.tx.id) ?? [];
      const totalHpp = items.reduce((sum, it) => sum + Number(it.hppAtSale) * it.qty, 0);
      const netTotal = Number(row.tx.netTotal);
      const itemsSummary = items
        .map((it) => `${it.productNameSnapshot} ×${it.qty}`)
        .join(', ');
      return {
        id: row.tx.id,
        invoiceNo: row.tx.invoiceNo,
        transactedAt: row.tx.transactedAt.toISOString(),
        channelName: row.channelName ?? 'Walk-in / Toko',
        cashierName: row.cashierName ?? null,
        customerName: row.tx.customerName ?? null,
        notes: row.tx.notes ?? null,
        itemsSummary: itemsSummary || '-',
        grossTotal: Number(row.tx.grossTotal),
        discount: Number(row.tx.discount),
        channelFee: Number(row.tx.channelFee),
        netTotal,
        totalHpp,
        grossProfit: netTotal - totalHpp,
        lastEditedAt: row.tx.lastEditedAt ? row.tx.lastEditedAt.toISOString() : null,
        lastEditReason: row.tx.lastEditReason ?? null,
      };
    });

    return {
      ...baseReport,
      transactions: transactionDetails,
      auditLogs: filteredAuditLogs,
    };
  } catch (error) {
    console.error('Database query failed (getOwnerAnalyticsReport):', error);
    throw new Error('Gagal memuat analitik periode.', { cause: error });
  }
}

// ========================
// CASHIER SHIFT SUMMARY (ZERO HPP/PROFIT, OWN TRANSACTIONS TODAY ONLY)
// ========================

export async function getCashierShiftSummary(params: {
  tenantId: number;
  userId: number;
  cashierName: string;
}): Promise<CashierShiftSummaryDTO> {
  try {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const startTs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endTs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const txRows = await db
      .select({
        tx: transactions,
        channelName: marketingChannels.name,
      })
      .from(transactions)
      .leftJoin(marketingChannels, eq(transactions.channelId, marketingChannels.id))
      .where(
        and(
          eq(transactions.tenantId, params.tenantId),
          eq(transactions.userId, params.userId),
          gte(transactions.transactedAt, startTs),
          lte(transactions.transactedAt, endTs)
        )
      )
      .orderBy(desc(transactions.transactedAt), desc(transactions.id));

    const txIds = txRows.map((r) => r.tx.id);
    const allItems =
      txIds.length > 0
        ? await db
            .select()
            .from(transactionItems)
            .where(
              and(
                eq(transactionItems.tenantId, params.tenantId),
                inArray(transactionItems.transactionId, txIds)
              )
            )
            .orderBy(transactionItems.id)
        : [];

    const itemsByTx = new Map<number, typeof allItems>();
    for (const it of allItems) {
      const list = itemsByTx.get(it.transactionId) ?? [];
      list.push(it);
      itemsByTx.set(it.transactionId, list);
    }

    const sanitizedTxs: CashierTransactionDTO[] = txRows.map(
      (row) =>
        sanitizeTransactionForRole(
          {
            id: row.tx.id,
            invoiceNo: row.tx.invoiceNo,
            entryMode: row.tx.entryMode,
            channelId: row.tx.channelId,
            channelName: row.channelName ?? 'Walk-in / Toko',
            cashierName: params.cashierName,
            grossTotal: Number(row.tx.grossTotal),
            discount: Number(row.tx.discount),
            channelFee: Number(row.tx.channelFee),
            netTotal: Number(row.tx.netTotal),
            amountPaid: Number(row.tx.amountPaid),
            changeAmount: Number(row.tx.changeAmount),
            paymentStatus: row.tx.paymentStatus,
            customerName: row.tx.customerName,
            notes: row.tx.notes,
            transactedAt: row.tx.transactedAt,
            items: (itemsByTx.get(row.tx.id) ?? []).map((it) => ({
              id: it.id,
              productId: it.productId,
              productNameSnapshot: it.productNameSnapshot,
              qty: it.qty,
              priceAtSale: Number(it.priceAtSale),
              hppAtSale: Number(it.hppAtSale),
            })),
          },
          'cashier'
        ) as CashierTransactionDTO
    );

    const totalGrossSales = sanitizedTxs.reduce((s, t) => s + t.grossTotal, 0);
    const totalDiscount = sanitizedTxs.reduce((s, t) => s + t.discount, 0);
    const totalCustomerPayable = sanitizedTxs.reduce((s, t) => s + t.customerPayable, 0);

    return {
      date: todayStr,
      cashierName: params.cashierName,
      transactionCount: sanitizedTxs.length,
      totalGrossSales,
      totalDiscount,
      totalCustomerPayable,
      transactions: sanitizedTxs,
    };
  } catch (error) {
    console.error('Database query failed (getCashierShiftSummary):', error);
    throw new Error('Gagal memuat rekap shift kasir.', { cause: error });
  }
}

// ========================
// BUSINESS PROFILE SETTINGS (OWNER ONLY)
// ========================

export async function updateTenantBusinessProfile(params: {
  tenantId: number;
  name: string;
  businessType?: string;
  address?: string | null;
  phone?: string | null;
  whatsappNumber?: string | null;
  bankInfo?: string | null;
  logoBase64?: string | null;
}): Promise<TenantInfo | null> {
  try {
    const updatePayload: Partial<typeof tenants.$inferInsert> = {
      name: params.name.trim(),
      address: params.address?.trim() ? params.address.trim() : null,
      phone: params.phone?.trim() ? params.phone.trim() : null,
      whatsappNumber: params.whatsappNumber?.trim() ? params.whatsappNumber.trim() : null,
      bankInfo: params.bankInfo?.trim() ? params.bankInfo.trim() : null,
    };

    if (params.businessType?.trim()) {
      updatePayload.businessType = params.businessType.trim();
    }

    if (params.logoBase64 !== undefined) {
      updatePayload.logoBase64 = params.logoBase64 ? params.logoBase64 : null;
    }

    const updated = await db
      .update(tenants)
      .set(updatePayload)
      .where(eq(tenants.id, params.tenantId))
      .returning();

    const t = updated[0];
    if (!t) return null;

    return {
      id: t.id,
      name: t.name,
      slug: t.slug,
      businessType: t.businessType,
      plan: t.plan as TenantPlan,
      monthlyFeeRp: Number(t.monthlyFeeRp),
      monthlyRevenueTargetRp: Number(t.monthlyRevenueTargetRp),
      phone: t.phone,
      whatsappNumber: t.whatsappNumber,
      address: t.address,
      bankInfo: t.bankInfo,
      logoBase64: t.logoBase64,
      isActive: t.isActive,
      createdAt: t.createdAt.toISOString(),
    };
  } catch (error) {
    console.error('Database update failed (updateTenantBusinessProfile):', error);
    throw new Error('Gagal menyimpan profil usaha.', { cause: error });
  }
}

// ========================
// FORMAL INVOICES (OWNER ONLY, ATOMIC SEQUENTIAL INV-YYYYMM-0001 PER TENANT)
// ========================

async function hydrateInvoices(
  tenantId: number,
  invoiceRows: Array<typeof invoices.$inferSelect>
): Promise<FormalInvoiceDTO[]> {
  if (invoiceRows.length === 0) return [];

  const txIds = Array.from(
    new Set(invoiceRows.map((i) => i.transactionId).filter((id): id is number => id !== null))
  );

  const txRows =
    txIds.length > 0
      ? await db
          .select({
            tx: transactions,
            channelName: marketingChannels.name,
          })
          .from(transactions)
          .leftJoin(marketingChannels, eq(transactions.channelId, marketingChannels.id))
          .where(and(eq(transactions.tenantId, tenantId), inArray(transactions.id, txIds)))
      : [];

  const itemRows =
    txIds.length > 0
      ? await db
          .select()
          .from(transactionItems)
          .where(
            and(
              eq(transactionItems.tenantId, tenantId),
              inArray(transactionItems.transactionId, txIds)
            )
          )
          .orderBy(transactionItems.id)
      : [];

  const txMap = new Map(txRows.map((r) => [r.tx.id, r]));
  const itemsByTx = new Map<number, typeof itemRows>();
  for (const it of itemRows) {
    const list = itemsByTx.get(it.transactionId) ?? [];
    list.push(it);
    itemsByTx.set(it.transactionId, list);
  }

  return invoiceRows.map((inv) => {
    const txBundle = inv.transactionId ? txMap.get(inv.transactionId) : undefined;
    const grossTotal = txBundle ? Number(txBundle.tx.grossTotal) : 0;
    const discount = txBundle ? Number(txBundle.tx.discount) : 0;
    const customerPayable = Math.max(0, grossTotal - discount);
    const breakdown = computeInvoicePaymentBreakdown({
      customerPayable,
      dpAmount: Number(inv.dpAmount),
    });

    const items = (inv.transactionId ? itemsByTx.get(inv.transactionId) ?? [] : []).map((it) => ({
      productNameSnapshot: it.productNameSnapshot,
      qty: it.qty,
      priceAtSale: Number(it.priceAtSale),
      lineTotal: Number(it.priceAtSale) * it.qty,
    }));

    return {
      id: inv.id,
      transactionId: inv.transactionId,
      transactionInvoiceNo: txBundle?.tx.invoiceNo ?? null,
      invoiceNumber: inv.invoiceNumber,
      customerName: inv.customerName,
      customerPhone: inv.customerPhone,
      dueDate: inv.dueDate,
      dpAmount: breakdown.dpAmount,
      paymentNote: inv.paymentNote,
      createdAt: inv.createdAt.toISOString(),
      channelName: txBundle?.channelName ?? 'Walk-in / Toko',
      grossTotal,
      discount,
      customerPayable,
      remainingAmount: breakdown.remainingAmount,
      paymentStatusLabel: breakdown.paymentStatusLabel,
      items,
    };
  });
}

export async function listInvoicesForTenant(tenantId: number): Promise<FormalInvoiceDTO[]> {
  try {
    const rows = await db
      .select()
      .from(invoices)
      .where(eq(invoices.tenantId, tenantId))
      .orderBy(desc(invoices.createdAt), desc(invoices.id));
    return hydrateInvoices(tenantId, rows);
  } catch (error) {
    console.error('Database query failed (listInvoicesForTenant):', error);
    throw new Error('Gagal memuat daftar invoice formal.', { cause: error });
  }
}

export async function createFormalInvoiceForTenant(params: {
  tenantId: number;
  transactionId: number;
  customerName: string;
  customerPhone?: string | null;
  dueDate?: string | null;
  dpAmount: number;
  paymentNote?: string | null;
}): Promise<FormalInvoiceDTO> {
  try {
    const createdRow = await db.transaction(async (tx) => {
      // Verify transaction belongs strictly to this tenant
      const txCheck = await tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.id, params.transactionId),
            eq(transactions.tenantId, params.tenantId)
          )
        )
        .limit(1);

      const targetTx = txCheck[0];
      if (!targetTx) {
        throw new Error('TRANSACTION_NOT_FOUND');
      }

      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const yearMonth = `${yyyy}${mm}`;
      const yearMonthInt = Number(yearMonth);

      // Acquire transaction-scoped advisory lock per (tenantId, yearMonth)
      // to guarantee sequential, collision-free INV-YYYYMM-0001 numbering under concurrency!
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${params.tenantId}, ${yearMonthInt})`);

      const existingMonthInvoices = await tx
        .select({ invoiceNumber: invoices.invoiceNumber })
        .from(invoices)
        .where(
          and(
            eq(invoices.tenantId, params.tenantId),
            like(invoices.invoiceNumber, `INV-${yearMonth}-%`)
          )
        );

      let maxSeq = 0;
      for (const row of existingMonthInvoices) {
        const seq = extractInvoiceSequence(row.invoiceNumber, yearMonth);
        if (seq > maxSeq) maxSeq = seq;
      }

      const nextInvoiceNumber = formatSequentialInvoiceNumber(yearMonth, maxSeq + 1);
      const customerPayable = Math.max(0, Number(targetTx.grossTotal) - Number(targetTx.discount));
      const safeDp = Math.min(customerPayable, Math.max(0, Math.trunc(params.dpAmount)));

      const [inserted] = await tx
        .insert(invoices)
        .values({
          tenantId: params.tenantId,
          transactionId: targetTx.id,
          invoiceNumber: nextInvoiceNumber,
          customerName: params.customerName.trim(),
          customerPhone: params.customerPhone?.trim() ? params.customerPhone.trim() : null,
          dueDate: params.dueDate?.trim() ? params.dueDate.trim() : null,
          dpAmount: safeDp,
          paymentNote: params.paymentNote?.trim() ? params.paymentNote.trim() : null,
        })
        .returning();

      return inserted;
    });

    const hydrated = await hydrateInvoices(params.tenantId, [createdRow]);
    return hydrated[0];
  } catch (error) {
    if (error instanceof Error && error.message === 'TRANSACTION_NOT_FOUND') {
      throw error;
    }
    console.error('Database transaction failed (createFormalInvoiceForTenant):', error);
    throw new Error('Gagal menerbitkan invoice formal.', { cause: error });
  }
}

export async function updateFormalInvoiceForTenant(params: {
  tenantId: number;
  invoiceId: number;
  customerName: string;
  customerPhone?: string | null;
  dueDate?: string | null;
  dpAmount: number;
  paymentNote?: string | null;
}): Promise<FormalInvoiceDTO | null> {
  try {
    const updated = await db
      .update(invoices)
      .set({
        customerName: params.customerName.trim(),
        customerPhone: params.customerPhone?.trim() ? params.customerPhone.trim() : null,
        dueDate: params.dueDate?.trim() ? params.dueDate.trim() : null,
        dpAmount: Math.max(0, Math.trunc(params.dpAmount)),
        paymentNote: params.paymentNote?.trim() ? params.paymentNote.trim() : null,
      })
      .where(and(eq(invoices.id, params.invoiceId), eq(invoices.tenantId, params.tenantId)))
      .returning();

    if (!updated[0]) return null;
    const hydrated = await hydrateInvoices(params.tenantId, [updated[0]]);
    return hydrated[0];
  } catch (error) {
    console.error('Database update failed (updateFormalInvoiceForTenant):', error);
    throw new Error('Gagal memperbarui invoice formal.', { cause: error });
  }
}

export async function deleteFormalInvoiceForTenant(
  tenantId: number,
  invoiceId: number
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(invoices)
      .where(and(eq(invoices.id, invoiceId), eq(invoices.tenantId, tenantId)))
      .returning({ id: invoices.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database delete failed (deleteFormalInvoiceForTenant):', error);
    throw new Error('Gagal menghapus invoice formal.', { cause: error });
  }
}
