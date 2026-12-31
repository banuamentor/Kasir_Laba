import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { db } from './index.ts';
import {
  marketingChannels,
  operationalExpenses,
  productHppHistory,
  products,
  transactionItems,
  transactions,
  users,
} from './schema.ts';
import type {
  ExpensesListResponse,
  HistoricalHppResolutionDTO,
  OperationalExpenseDTO,
  OwnerTransactionDTO,
} from '../types/kasirlaba.ts';
import {
  buildCopiedRecurringExpenses,
  getPreviousMonthRange,
  resolveHistoricalHpp,
  summarizeExpenses,
} from '../utils/bookkeeping.ts';
import {
  calculatePosTotals,
  generateInvoiceNo,
  sanitizeTransactionForRole,
} from '../utils/pos.ts';

// ========================
// HISTORICAL HPP LOOKUP (OWNER ONLY)
// ========================

export async function resolveHistoricalHppForTenant(
  tenantId: number,
  targetDate: Date
): Promise<HistoricalHppResolutionDTO[]> {
  try {
    const [tenantProducts, allHistory] = await Promise.all([
      db
        .select()
        .from(products)
        .where(eq(products.tenantId, tenantId))
        .orderBy(products.id),
      db
        .select({
          productId: productHppHistory.productId,
          oldHpp: productHppHistory.oldHpp,
          newHpp: productHppHistory.newHpp,
          effectiveFrom: productHppHistory.effectiveFrom,
        })
        .from(productHppHistory)
        .where(eq(productHppHistory.tenantId, tenantId)),
    ]);

    const historyByProduct = new Map<
      number,
      Array<{ oldHpp: number; newHpp: number; effectiveFrom: Date }>
    >();
    for (const h of allHistory) {
      const list = historyByProduct.get(h.productId) ?? [];
      list.push({
        oldHpp: Number(h.oldHpp),
        newHpp: Number(h.newHpp),
        effectiveFrom: h.effectiveFrom,
      });
      historyByProduct.set(h.productId, list);
    }

    return tenantProducts.map((p) => {
      const currentHpp = Number(p.currentHpp);
      const resolved = resolveHistoricalHpp({
        currentHpp,
        history: historyByProduct.get(p.id) ?? [],
        targetDate,
      });
      return {
        productId: p.id,
        resolvedHpp: resolved.resolvedHpp,
        currentHpp,
        source: resolved.source,
        matchedEffectiveFrom: resolved.matchedEffectiveFrom,
      };
    });
  } catch (error) {
    console.error('Database query failed (resolveHistoricalHppForTenant):', error);
    throw new Error('Gagal mencari riwayat HPP historis.', { cause: error });
  }
}

// ========================
// MANUAL LOG / BACKDATED SALES (OWNER ONLY, entry_mode = 'manual_log')
// ========================

export interface ManualLogSkuItemInput {
  productId: number;
  qty: number;
  priceAtSale?: number;
  hppAtSale: number;
}

export async function createManualLogTransaction(params: {
  tenantId: number;
  userId: number;
  channelId: number;
  transactedAt: Date;
  discount: number;
  mode: 'sku' | 'recap';
  items?: ManualLogSkuItemInput[];
  recap?: {
    label: string;
    omzet: number;
    estimatedHpp: number;
  };
}): Promise<OwnerTransactionDTO> {
  try {
    return await db.transaction(async (tx) => {
      const channelRows = await tx
        .select()
        .from(marketingChannels)
        .where(
          and(
            eq(marketingChannels.id, params.channelId),
            eq(marketingChannels.tenantId, params.tenantId)
          )
        )
        .limit(1);

      const channel = channelRows[0];
      if (!channel) {
        throw new Error('CHANNEL_NOT_FOUND');
      }

      const lineSnapshots: Array<{
        productId: number | null;
        productNameSnapshot: string;
        qty: number;
        priceAtSale: number;
        hppAtSale: number;
      }> = [];

      if (params.mode === 'sku') {
        const reqItems = params.items ?? [];
        if (reqItems.length === 0) {
          throw new Error('ITEMS_REQUIRED');
        }
        const productIds = Array.from(new Set(reqItems.map((i) => i.productId)));
        const productRows = await tx
          .select()
          .from(products)
          .where(and(eq(products.tenantId, params.tenantId), inArray(products.id, productIds)));

        const productMap = new Map(productRows.map((p) => [p.id, p]));
        for (const reqItem of reqItems) {
          const prod = productMap.get(reqItem.productId);
          if (!prod) {
            throw new Error('PRODUCT_NOT_FOUND');
          }
          lineSnapshots.push({
            productId: prod.id,
            productNameSnapshot: prod.name,
            qty: reqItem.qty,
            priceAtSale:
              reqItem.priceAtSale !== undefined
                ? Math.max(0, Math.trunc(reqItem.priceAtSale))
                : Number(prod.sellingPrice),
            hppAtSale: Math.max(0, Math.trunc(reqItem.hppAtSale)),
          });
        }
      } else {
        if (!params.recap) {
          throw new Error('RECAP_REQUIRED');
        }
        lineSnapshots.push({
          productId: null,
          productNameSnapshot: params.recap.label.trim(),
          qty: 1,
          priceAtSale: Math.max(0, Math.trunc(params.recap.omzet)),
          hppAtSale: Math.max(0, Math.trunc(params.recap.estimatedHpp)),
        });
      }

      const totals = calculatePosTotals({
        items: lineSnapshots,
        discount: params.discount,
        commissionPct: Number(channel.commissionPct),
        fixedFee: Number(channel.fixedFee),
      });

      const invoiceNo = generateInvoiceNo(params.tenantId, params.transactedAt);

      const [createdTx] = await tx
        .insert(transactions)
        .values({
          tenantId: params.tenantId,
          userId: params.userId,
          invoiceNo,
          entryMode: 'manual_log',
          channelId: channel.id,
          grossTotal: totals.grossTotal,
          discount: totals.discount,
          channelFee: totals.channelFee,
          netTotal: totals.netTotal,
          amountPaid: totals.customerPayable,
          changeAmount: 0,
          paymentStatus: 'paid',
          transactedAt: params.transactedAt,
        })
        .returning();

      const insertedItems = await tx
        .insert(transactionItems)
        .values(
          lineSnapshots.map((item) => ({
            tenantId: params.tenantId,
            transactionId: createdTx.id,
            productId: item.productId,
            productNameSnapshot: item.productNameSnapshot,
            qty: item.qty,
            priceAtSale: item.priceAtSale,
            hppAtSale: item.hppAtSale,
          }))
        )
        .returning();

      const userRows = await tx
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, params.userId))
        .limit(1);

      return sanitizeTransactionForRole(
        {
          id: createdTx.id,
          invoiceNo: createdTx.invoiceNo,
          entryMode: createdTx.entryMode,
          channelId: createdTx.channelId,
          channelName: channel.name,
          cashierName: userRows[0]?.name ?? null,
          grossTotal: Number(createdTx.grossTotal),
          discount: Number(createdTx.discount),
          channelFee: Number(createdTx.channelFee),
          netTotal: Number(createdTx.netTotal),
          amountPaid: Number(createdTx.amountPaid),
          changeAmount: Number(createdTx.changeAmount),
          paymentStatus: createdTx.paymentStatus,
          transactedAt: createdTx.transactedAt,
          items: insertedItems.map((it) => ({
            id: it.id,
            productId: it.productId,
            productNameSnapshot: it.productNameSnapshot,
            qty: it.qty,
            priceAtSale: Number(it.priceAtSale),
            hppAtSale: Number(it.hppAtSale),
          })),
        },
        'owner'
      ) as OwnerTransactionDTO;
    });
  } catch (error) {
    if (
      error instanceof Error &&
      ['CHANNEL_NOT_FOUND', 'PRODUCT_NOT_FOUND', 'ITEMS_REQUIRED', 'RECAP_REQUIRED'].includes(
        error.message
      )
    ) {
      throw error;
    }
    console.error('Database transaction failed (createManualLogTransaction):', error);
    throw new Error('Gagal menyimpan catatan penjualan manual.', { cause: error });
  }
}

// ========================
// OPERATIONAL EXPENSES (OPEX) — OWNER ONLY
// ========================

function mapExpenseRow(row: {
  expense: typeof operationalExpenses.$inferSelect;
  createdByName: string | null;
}): OperationalExpenseDTO {
  return {
    id: row.expense.id,
    category: row.expense.category,
    amount: Number(row.expense.amount),
    expenseDate: row.expense.expenseDate,
    isRecurring: row.expense.isRecurring,
    notes: row.expense.notes,
    createdBy: row.expense.createdBy,
    createdByName: row.createdByName,
    createdAt: row.expense.createdAt.toISOString(),
  };
}

export async function listExpensesForTenant(params: {
  tenantId: number;
  month?: string; // 'YYYY-MM' or 'all'
  category?: string;
}): Promise<ExpensesListResponse> {
  try {
    const conditions = [eq(operationalExpenses.tenantId, params.tenantId)];

    if (params.month && params.month !== 'all' && /^\d{4}-\d{2}$/.test(params.month)) {
      const range = getPreviousMonthRange(params.month);
      conditions.push(gte(operationalExpenses.expenseDate, range.targetStartDate));
      conditions.push(lte(operationalExpenses.expenseDate, range.targetEndDate));
    }

    if (params.category && params.category !== 'all') {
      conditions.push(eq(operationalExpenses.category, params.category));
    }

    const rows = await db
      .select({
        expense: operationalExpenses,
        createdByName: users.name,
      })
      .from(operationalExpenses)
      .leftJoin(users, eq(operationalExpenses.createdBy, users.id))
      .where(and(...conditions))
      .orderBy(desc(operationalExpenses.expenseDate), desc(operationalExpenses.id));

    const expenses = rows.map(mapExpenseRow);
    const summary = summarizeExpenses(expenses);

    return { expenses, summary };
  } catch (error) {
    console.error('Database query failed (listExpensesForTenant):', error);
    throw new Error('Gagal memuat daftar biaya operasional.', { cause: error });
  }
}

export async function createExpenseForTenant(params: {
  tenantId: number;
  userId: number;
  category: string;
  amount: number;
  expenseDate: string;
  isRecurring: boolean;
  notes?: string | null;
}): Promise<OperationalExpenseDTO> {
  try {
    const [created] = await db
      .insert(operationalExpenses)
      .values({
        tenantId: params.tenantId,
        category: params.category.trim(),
        amount: Math.max(0, Math.trunc(params.amount)),
        expenseDate: params.expenseDate,
        isRecurring: params.isRecurring,
        notes: params.notes?.trim() ? params.notes.trim() : null,
        createdBy: params.userId,
      })
      .returning();

    const userRows = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, params.userId))
      .limit(1);

    return mapExpenseRow({
      expense: created,
      createdByName: userRows[0]?.name ?? null,
    });
  } catch (error) {
    console.error('Database insert failed (createExpenseForTenant):', error);
    throw new Error('Gagal mencatat biaya operasional.', { cause: error });
  }
}

export async function updateExpenseForTenant(params: {
  tenantId: number;
  expenseId: number;
  category: string;
  amount: number;
  expenseDate: string;
  isRecurring: boolean;
  notes?: string | null;
}): Promise<OperationalExpenseDTO | null> {
  try {
    const updated = await db
      .update(operationalExpenses)
      .set({
        category: params.category.trim(),
        amount: Math.max(0, Math.trunc(params.amount)),
        expenseDate: params.expenseDate,
        isRecurring: params.isRecurring,
        notes: params.notes?.trim() ? params.notes.trim() : null,
      })
      .where(
        and(
          eq(operationalExpenses.id, params.expenseId),
          eq(operationalExpenses.tenantId, params.tenantId)
        )
      )
      .returning();

    if (!updated[0]) return null;

    let createdByName: string | null = null;
    if (updated[0].createdBy) {
      const userRows = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, updated[0].createdBy))
        .limit(1);
      createdByName = userRows[0]?.name ?? null;
    }

    return mapExpenseRow({ expense: updated[0], createdByName });
  } catch (error) {
    console.error('Database update failed (updateExpenseForTenant):', error);
    throw new Error('Gagal memperbarui biaya operasional.', { cause: error });
  }
}

export async function deleteExpenseForTenant(
  tenantId: number,
  expenseId: number
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(operationalExpenses)
      .where(
        and(
          eq(operationalExpenses.id, expenseId),
          eq(operationalExpenses.tenantId, tenantId)
        )
      )
      .returning({ id: operationalExpenses.id });

    return deleted.length > 0;
  } catch (error) {
    console.error('Database delete failed (deleteExpenseForTenant):', error);
    throw new Error('Gagal menghapus biaya operasional.', { cause: error });
  }
}

export async function copyRecurringExpensesFromPreviousMonth(params: {
  tenantId: number;
  userId: number;
  targetMonth: string; // 'YYYY-MM'
}): Promise<{
  copiedCount: number;
  skippedCount: number;
  previousMonth: string;
  copiedExpenses: OperationalExpenseDTO[];
}> {
  try {
    const range = getPreviousMonthRange(params.targetMonth);

    return await db.transaction(async (tx) => {
      const prevRecurring = await tx
        .select()
        .from(operationalExpenses)
        .where(
          and(
            eq(operationalExpenses.tenantId, params.tenantId),
            eq(operationalExpenses.isRecurring, true),
            gte(operationalExpenses.expenseDate, range.startDate),
            lte(operationalExpenses.expenseDate, range.endDate)
          )
        );

      if (prevRecurring.length === 0) {
        return {
          copiedCount: 0,
          skippedCount: 0,
          previousMonth: range.previousMonth,
          copiedExpenses: [],
        };
      }

      const existingTarget = await tx
        .select()
        .from(operationalExpenses)
        .where(
          and(
            eq(operationalExpenses.tenantId, params.tenantId),
            gte(operationalExpenses.expenseDate, range.targetStartDate),
            lte(operationalExpenses.expenseDate, range.targetEndDate)
          )
        );

      const { toInsert, skippedCount } = buildCopiedRecurringExpenses({
        previousMonthRecurring: prevRecurring.map((r) => ({
          category: r.category,
          amount: Number(r.amount),
          expenseDate: r.expenseDate,
          notes: r.notes,
        })),
        existingTargetExpenses: existingTarget.map((r) => ({
          category: r.category,
          amount: Number(r.amount),
          expenseDate: r.expenseDate,
          notes: r.notes,
        })),
        targetMonth: params.targetMonth,
      });

      if (toInsert.length === 0) {
        return {
          copiedCount: 0,
          skippedCount,
          previousMonth: range.previousMonth,
          copiedExpenses: [],
        };
      }

      const inserted = await tx
        .insert(operationalExpenses)
        .values(
          toInsert.map((item) => ({
            tenantId: params.tenantId,
            category: item.category,
            amount: item.amount,
            expenseDate: item.expenseDate,
            isRecurring: true,
            notes: item.notes,
            createdBy: params.userId,
          }))
        )
        .returning();

      const userRows = await tx
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, params.userId))
        .limit(1);
      const createdByName = userRows[0]?.name ?? null;

      return {
        copiedCount: inserted.length,
        skippedCount,
        previousMonth: range.previousMonth,
        copiedExpenses: inserted.map((expense) => mapExpenseRow({ expense, createdByName })),
      };
    });
  } catch (error) {
    console.error('Database transaction failed (copyRecurringExpensesFromPreviousMonth):', error);
    throw new Error('Gagal menyalin biaya rutin bulan lalu.', { cause: error });
  }
}
