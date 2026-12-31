import { and, desc, eq, gt, inArray, isNull } from 'drizzle-orm';
import { db } from './index.ts';
import {
  marketingChannels,
  productHppHistory,
  products,
  transactionAuditLogs,
  transactionItems,
  transactions,
  userSessions,
  users,
} from './schema.ts';
import type {
  CashierProductDTO,
  CashierTransactionDTO,
  EntryMode,
  MarketingChannelDTO,
  OwnerProductDTO,
  OwnerTransactionDTO,
  ProductHppHistoryDTO,
  TenantTeamMember,
  TransactionAuditLogDTO,
  UserRole,
} from '../types/kasirlaba.ts';
import {
  calculatePosTotals,
  generateInvoiceNo,
  sanitizeProductForRole,
  sanitizeTransactionForRole,
  validateHppAgainstSellingPrice,
} from '../utils/pos.ts';

export class ProductPricingValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProductPricingValidationError';
  }
}

// ========================
// PRODUCTS & DYNAMIC HPP
// ========================

export async function listProductsForTenant(
  tenantId: number,
  role: UserRole,
  activeOnly = false
): Promise<Array<CashierProductDTO | OwnerProductDTO>> {
  try {
    const condition = activeOnly
      ? and(eq(products.tenantId, tenantId), eq(products.isActive, true))
      : eq(products.tenantId, tenantId);

    const rows = await db
      .select()
      .from(products)
      .where(condition)
      .orderBy(desc(products.isActive), products.category, products.name);

    return rows.map((p) => sanitizeProductForRole(p, role));
  } catch (error) {
    console.error('Database query failed (listProductsForTenant):', error);
    throw new Error('Gagal memuat daftar produk.', { cause: error });
  }
}

export async function createProductForTenant(params: {
  tenantId: number;
  name: string;
  category: string;
  sellingPrice: number;
  currentHpp: number;
  isActive: boolean;
}): Promise<OwnerProductDTO> {
  const pricingCheck = validateHppAgainstSellingPrice(params.sellingPrice, params.currentHpp);
  if (!pricingCheck.valid) {
    throw new ProductPricingValidationError(pricingCheck.error!);
  }

  try {
    const [created] = await db
      .insert(products)
      .values({
        tenantId: params.tenantId,
        name: params.name,
        category: params.category,
        sellingPrice: Math.trunc(params.sellingPrice),
        currentHpp: Math.trunc(params.currentHpp),
        isActive: params.isActive,
        updatedAt: new Date(),
      })
      .returning();

    return sanitizeProductForRole(created, 'owner') as OwnerProductDTO;
  } catch (error) {
    if (error instanceof ProductPricingValidationError) throw error;
    console.error('Database insert failed (createProductForTenant):', error);
    throw new Error('Gagal menambahkan produk baru.', { cause: error });
  }
}

export async function updateProductDetailsForTenant(params: {
  tenantId: number;
  productId: number;
  name: string;
  category: string;
  sellingPrice: number;
  isActive: boolean;
}): Promise<OwnerProductDTO | null> {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(products)
        .where(and(eq(products.id, params.productId), eq(products.tenantId, params.tenantId)))
        .limit(1);

      const existing = existingRows[0];
      if (!existing) return null;

      const pricingCheck = validateHppAgainstSellingPrice(
        params.sellingPrice,
        Number(existing.currentHpp)
      );
      if (!pricingCheck.valid) {
        throw new ProductPricingValidationError(pricingCheck.error!);
      }

      const [updated] = await tx
        .update(products)
        .set({
          name: params.name,
          category: params.category,
          sellingPrice: Math.trunc(params.sellingPrice),
          isActive: params.isActive,
          updatedAt: new Date(),
        })
        .where(and(eq(products.id, params.productId), eq(products.tenantId, params.tenantId)))
        .returning();

      if (!updated) return null;
      return sanitizeProductForRole(updated, 'owner') as OwnerProductDTO;
    });
  } catch (error) {
    if (error instanceof ProductPricingValidationError) throw error;
    console.error('Database update failed (updateProductDetailsForTenant):', error);
    throw new Error('Gagal memperbarui data produk.', { cause: error });
  }
}

/**
 * Updates ONLY products.current_hpp + logs product_hpp_history inside a DB transaction.
 * NEVER mutates transaction_items.hpp_at_sale on historical transactions.
 */
export async function updateProductHppWithHistory(params: {
  tenantId: number;
  productId: number;
  newHpp: number;
  reason: string;
  changedByUserId: number;
}): Promise<{ product: OwnerProductDTO; historyId: number } | null> {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(products)
        .where(and(eq(products.id, params.productId), eq(products.tenantId, params.tenantId)))
        .limit(1);

      const existing = existingRows[0];
      if (!existing) return null;

      const safeNewHpp = Math.max(0, Math.trunc(params.newHpp));
      const pricingCheck = validateHppAgainstSellingPrice(
        Number(existing.sellingPrice),
        safeNewHpp
      );
      if (!pricingCheck.valid) {
        throw new ProductPricingValidationError(pricingCheck.error!);
      }

      const now = new Date();

      const [updated] = await tx
        .update(products)
        .set({
          currentHpp: safeNewHpp,
          updatedAt: now,
        })
        .where(and(eq(products.id, params.productId), eq(products.tenantId, params.tenantId)))
        .returning();

      const [historyRow] = await tx
        .insert(productHppHistory)
        .values({
          tenantId: params.tenantId,
          productId: params.productId,
          oldHpp: Number(existing.currentHpp),
          newHpp: safeNewHpp,
          effectiveFrom: now,
          reason: params.reason.trim(),
          changedBy: params.changedByUserId,
        })
        .returning({ id: productHppHistory.id });

      return {
        product: sanitizeProductForRole(updated, 'owner') as OwnerProductDTO,
        historyId: historyRow.id,
      };
    });
  } catch (error) {
    if (error instanceof ProductPricingValidationError) throw error;
    console.error('Database transaction failed (updateProductHppWithHistory):', error);
    throw new Error('Gagal memperbarui HPP produk.', { cause: error });
  }
}

export async function listProductHppHistory(
  tenantId: number,
  productId: number
): Promise<ProductHppHistoryDTO[]> {
  try {
    const rows = await db
      .select({
        history: productHppHistory,
        changerName: users.name,
      })
      .from(productHppHistory)
      .leftJoin(users, eq(productHppHistory.changedBy, users.id))
      .where(
        and(
          eq(productHppHistory.tenantId, tenantId),
          eq(productHppHistory.productId, productId)
        )
      )
      .orderBy(desc(productHppHistory.effectiveFrom), desc(productHppHistory.id));

    return rows.map((r) => ({
      id: r.history.id,
      productId: r.history.productId,
      oldHpp: Number(r.history.oldHpp),
      newHpp: Number(r.history.newHpp),
      effectiveFrom: r.history.effectiveFrom.toISOString(),
      reason: r.history.reason,
      changedByName: r.changerName ?? 'Owner',
    }));
  } catch (error) {
    console.error('Database query failed (listProductHppHistory):', error);
    throw new Error('Gagal memuat riwayat HPP produk.', { cause: error });
  }
}

// ========================
// MARKETING CHANNELS
// ========================

export async function listMarketingChannelsForTenant(
  tenantId: number
): Promise<MarketingChannelDTO[]> {
  try {
    const rows = await db
      .select()
      .from(marketingChannels)
      .where(eq(marketingChannels.tenantId, tenantId))
      .orderBy(desc(marketingChannels.isDefault), marketingChannels.id);

    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      commissionPct: Number(c.commissionPct),
      fixedFee: Number(c.fixedFee),
      isDefault: c.isDefault,
    }));
  } catch (error) {
    console.error('Database query failed (listMarketingChannelsForTenant):', error);
    throw new Error('Gagal memuat kanal pemasaran.', { cause: error });
  }
}

export async function createMarketingChannelForTenant(params: {
  tenantId: number;
  name: string;
  commissionPct: number;
  fixedFee: number;
  isDefault: boolean;
}): Promise<MarketingChannelDTO> {
  try {
    return await db.transaction(async (tx) => {
      if (params.isDefault) {
        await tx
          .update(marketingChannels)
          .set({ isDefault: false })
          .where(eq(marketingChannels.tenantId, params.tenantId));
      }

      const [created] = await tx
        .insert(marketingChannels)
        .values({
          tenantId: params.tenantId,
          name: params.name.trim(),
          commissionPct: params.commissionPct.toFixed(2),
          fixedFee: Math.max(0, Math.trunc(params.fixedFee)),
          isDefault: params.isDefault,
        })
        .returning();

      return {
        id: created.id,
        name: created.name,
        commissionPct: Number(created.commissionPct),
        fixedFee: Number(created.fixedFee),
        isDefault: created.isDefault,
      };
    });
  } catch (error) {
    console.error('Database insert failed (createMarketingChannelForTenant):', error);
    throw new Error('Gagal menambahkan kanal pemasaran.', { cause: error });
  }
}

export async function updateMarketingChannelForTenant(params: {
  tenantId: number;
  channelId: number;
  name: string;
  commissionPct: number;
  fixedFee: number;
  isDefault: boolean;
}): Promise<MarketingChannelDTO | null> {
  try {
    return await db.transaction(async (tx) => {
      if (params.isDefault) {
        await tx
          .update(marketingChannels)
          .set({ isDefault: false })
          .where(eq(marketingChannels.tenantId, params.tenantId));
      }

      const [updated] = await tx
        .update(marketingChannels)
        .set({
          name: params.name.trim(),
          commissionPct: params.commissionPct.toFixed(2),
          fixedFee: Math.max(0, Math.trunc(params.fixedFee)),
          isDefault: params.isDefault,
        })
        .where(
          and(
            eq(marketingChannels.id, params.channelId),
            eq(marketingChannels.tenantId, params.tenantId)
          )
        )
        .returning();

      if (!updated) return null;
      return {
        id: updated.id,
        name: updated.name,
        commissionPct: Number(updated.commissionPct),
        fixedFee: Number(updated.fixedFee),
        isDefault: updated.isDefault,
      };
    });
  } catch (error) {
    console.error('Database update failed (updateMarketingChannelForTenant):', error);
    throw new Error('Gagal memperbarui kanal pemasaran.', { cause: error });
  }
}

export async function deleteMarketingChannelForTenant(
  tenantId: number,
  channelId: number
): Promise<boolean> {
  try {
    const existing = await db
      .select()
      .from(marketingChannels)
      .where(
        and(eq(marketingChannels.id, channelId), eq(marketingChannels.tenantId, tenantId))
      )
      .limit(1);

    if (!existing[0]) return false;
    if (existing[0].isDefault) {
      throw new Error('CANNOT_DELETE_DEFAULT');
    }

    await db
      .delete(marketingChannels)
      .where(
        and(eq(marketingChannels.id, channelId), eq(marketingChannels.tenantId, tenantId))
      );
    return true;
  } catch (error) {
    if (error instanceof Error && error.message === 'CANNOT_DELETE_DEFAULT') {
      throw error;
    }
    console.error('Database delete failed (deleteMarketingChannelForTenant):', error);
    throw new Error('Gagal menghapus kanal pemasaran.', { cause: error });
  }
}

// ========================
// OWNER CASHIER MANAGEMENT (TENANT-SCOPED)
// ========================

export async function listCashiersForOwnerTenant(tenantId: number): Promise<TenantTeamMember[]> {
  try {
    const now = new Date();
    const [cashierRows, activeSessions] = await Promise.all([
      db
        .select()
        .from(users)
        .where(and(eq(users.tenantId, tenantId), eq(users.role, 'cashier')))
        .orderBy(desc(users.createdAt)),
      db
        .select({ userId: userSessions.userId })
        .from(userSessions)
        .where(and(isNull(userSessions.revokedAt), gt(userSessions.expiresAt, now))),
    ]);

    const sessionCounts = new Map<number, number>();
    for (const s of activeSessions) {
      sessionCounts.set(s.userId, (sessionCounts.get(s.userId) ?? 0) + 1);
    }

    return cashierRows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role as UserRole,
      isActive: u.isActive,
      mustChangePassword: u.mustChangePassword,
      activeSessionCount: sessionCounts.get(u.id) ?? 0,
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
    }));
  } catch (error) {
    console.error('Database query failed (listCashiersForOwnerTenant):', error);
    throw new Error('Gagal memuat daftar kasir.', { cause: error });
  }
}

export async function createCashierForOwnerTenant(params: {
  tenantId: number;
  ownerId: number;
  name: string;
  email: string;
  passwordHash: string;
}): Promise<TenantTeamMember> {
  try {
    const [created] = await db
      .insert(users)
      .values({
        name: params.name.trim(),
        email: params.email.trim().toLowerCase(),
        passwordHash: params.passwordHash,
        role: 'cashier',
        mustChangePassword: true,
        tenantId: params.tenantId,
        createdBy: params.ownerId,
        isActive: true,
      })
      .returning();

    return {
      id: created.id,
      name: created.name,
      email: created.email,
      role: 'cashier',
      isActive: created.isActive,
      mustChangePassword: created.mustChangePassword,
      activeSessionCount: 0,
      lastLoginAt: null,
    };
  } catch (error: unknown) {
    const pgCode =
      (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      throw new Error('CONFLICT_EMAIL');
    }
    console.error('Database insert failed (createCashierForOwnerTenant):', error);
    throw new Error('Gagal menambahkan akun kasir.', { cause: error });
  }
}

export async function toggleCashierStatusForOwnerTenant(params: {
  tenantId: number;
  cashierId: number;
  isActive: boolean;
}): Promise<{ revokedSessionsCount: number } | null> {
  try {
    return await db.transaction(async (tx) => {
      const targetRows = await tx
        .select()
        .from(users)
        .where(
          and(
            eq(users.id, params.cashierId),
            eq(users.tenantId, params.tenantId),
            eq(users.role, 'cashier')
          )
        )
        .limit(1);

      if (!targetRows[0]) return null;

      await tx
        .update(users)
        .set({ isActive: params.isActive })
        .where(eq(users.id, params.cashierId));

      let revokedSessionsCount = 0;
      if (!params.isActive) {
        const revoked = await tx
          .update(userSessions)
          .set({ revokedAt: new Date() })
          .where(and(eq(userSessions.userId, params.cashierId), isNull(userSessions.revokedAt)))
          .returning({ id: userSessions.id });
        revokedSessionsCount = revoked.length;
      }

      return { revokedSessionsCount };
    });
  } catch (error) {
    console.error('Database transaction failed (toggleCashierStatusForOwnerTenant):', error);
    throw new Error('Gagal mengubah status kasir.', { cause: error });
  }
}

export async function resetCashierPasswordForOwnerTenant(params: {
  tenantId: number;
  cashierId: number;
  newPasswordHash: string;
}): Promise<{ revokedSessionsCount: number; email: string } | null> {
  try {
    return await db.transaction(async (tx) => {
      const targetRows = await tx
        .select()
        .from(users)
        .where(
          and(
            eq(users.id, params.cashierId),
            eq(users.tenantId, params.tenantId),
            eq(users.role, 'cashier')
          )
        )
        .limit(1);

      const target = targetRows[0];
      if (!target) return null;

      await tx
        .update(users)
        .set({
          passwordHash: params.newPasswordHash,
          mustChangePassword: true,
        })
        .where(eq(users.id, target.id));

      const revoked = await tx
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(userSessions.userId, target.id), isNull(userSessions.revokedAt)))
        .returning({ id: userSessions.id });

      return {
        revokedSessionsCount: revoked.length,
        email: target.email,
      };
    });
  } catch (error) {
    console.error('Database transaction failed (resetCashierPasswordForOwnerTenant):', error);
    throw new Error('Gagal mereset password kasir.', { cause: error });
  }
}

// ========================
// POS TRANSACTIONS (IMMUTABLE HPP SNAPSHOT)
// ========================

export async function createPosTransaction(params: {
  tenantId: number;
  userId: number;
  role: UserRole;
  channelId: number;
  entryMode: EntryMode;
  discount: number;
  amountPaid?: number;
  customerName?: string | null;
  notes?: string | null;
  items: Array<{ productId: number; qty: number }>;
}): Promise<CashierTransactionDTO | OwnerTransactionDTO> {
  try {
    return await db.transaction(async (tx) => {
      // 1. Validate marketing channel belongs to this tenant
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

      // 2. Fetch active products belonging strictly to this tenant
      const productIds = Array.from(new Set(params.items.map((i) => i.productId)));
      const productRows = await tx
        .select()
        .from(products)
        .where(
          and(
            eq(products.tenantId, params.tenantId),
            eq(products.isActive, true),
            inArray(products.id, productIds)
          )
        );

      const productMap = new Map(productRows.map((p) => [p.id, p]));
      const lineSnapshots: Array<{
        productId: number;
        productNameSnapshot: string;
        qty: number;
        priceAtSale: number;
        hppAtSale: number;
      }> = [];

      for (const reqItem of params.items) {
        const prod = productMap.get(reqItem.productId);
        if (!prod) {
          throw new Error('PRODUCT_NOT_FOUND');
        }
        lineSnapshots.push({
          productId: prod.id,
          productNameSnapshot: prod.name,
          qty: reqItem.qty,
          priceAtSale: Number(prod.sellingPrice),
          hppAtSale: Number(prod.currentHpp), // Immutable snapshot copied at sale time!
        });
      }

      // 3. Calculate exact BIGINT totals on server
      const totals = calculatePosTotals({
        items: lineSnapshots,
        discount: params.discount,
        commissionPct: Number(channel.commissionPct),
        fixedFee: Number(channel.fixedFee),
        amountPaid: params.amountPaid,
      });

      if (params.amountPaid !== undefined && params.amountPaid < totals.customerPayable) {
        throw new Error('INSUFFICIENT_PAYMENT');
      }

      const now = new Date();
      const invoiceNo = generateInvoiceNo(params.tenantId, now);

      const [createdTx] = await tx
        .insert(transactions)
        .values({
          tenantId: params.tenantId,
          userId: params.userId,
          invoiceNo,
          entryMode: params.entryMode,
          channelId: channel.id,
          grossTotal: totals.grossTotal,
          discount: totals.discount,
          channelFee: totals.channelFee,
          netTotal: totals.netTotal,
          amountPaid: totals.amountPaid,
          changeAmount: totals.changeAmount,
          paymentStatus: 'paid',
          customerName: params.customerName?.trim() || null,
          notes: params.notes?.trim() || null,
          transactedAt: now,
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
          customerName: createdTx.customerName,
          notes: createdTx.notes,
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
        params.role
      );
    });
  } catch (error) {
    if (
      error instanceof Error &&
      ['CHANNEL_NOT_FOUND', 'PRODUCT_NOT_FOUND', 'INSUFFICIENT_PAYMENT'].includes(error.message)
    ) {
      throw error;
    }
    console.error('Database transaction failed (createPosTransaction):', error);
    throw new Error('Gagal menyimpan transaksi POS.', { cause: error });
  }
}

export async function listTransactionsForTenant(
  tenantId: number,
  role: UserRole,
  limit = 50
): Promise<Array<CashierTransactionDTO | OwnerTransactionDTO>> {
  try {
    const txRows = await db
      .select({
        tx: transactions,
        channelName: marketingChannels.name,
        cashierName: users.name,
      })
      .from(transactions)
      .leftJoin(marketingChannels, eq(transactions.channelId, marketingChannels.id))
      .leftJoin(users, eq(transactions.userId, users.id))
      .where(eq(transactions.tenantId, tenantId))
      .orderBy(desc(transactions.transactedAt), desc(transactions.id))
      .limit(limit);

    if (txRows.length === 0) return [];

    const txIds = txRows.map((r) => r.tx.id);
    const allItems = await db
      .select()
      .from(transactionItems)
      .where(
        and(
          eq(transactionItems.tenantId, tenantId),
          inArray(transactionItems.transactionId, txIds)
        )
      )
      .orderBy(transactionItems.id);

    const itemsByTx = new Map<number, typeof allItems>();
    for (const item of allItems) {
      const list = itemsByTx.get(item.transactionId) ?? [];
      list.push(item);
      itemsByTx.set(item.transactionId, list);
    }

    return txRows.map((row) =>
      sanitizeTransactionForRole(
        {
          id: row.tx.id,
          invoiceNo: row.tx.invoiceNo,
          entryMode: row.tx.entryMode,
          channelId: row.tx.channelId,
          channelName: row.channelName ?? 'Walk-in / Toko',
          cashierName: row.cashierName ?? null,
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
          lastEditedAt: row.tx.lastEditedAt,
          lastEditReason: row.tx.lastEditReason,
          items: (itemsByTx.get(row.tx.id) ?? []).map((it) => ({
            id: it.id,
            productId: it.productId,
            productNameSnapshot: it.productNameSnapshot,
            qty: it.qty,
            priceAtSale: Number(it.priceAtSale),
            hppAtSale: Number(it.hppAtSale),
          })),
        },
        role
      )
    );
  } catch (error) {
    console.error('Database query failed (listTransactionsForTenant):', error);
    throw new Error('Gagal memuat riwayat transaksi.', { cause: error });
  }
}

function buildPublicTxSummary(params: {
  channelName: string;
  grossTotal: number;
  discount: number;
  netTotal: number;
  items: Array<{ productNameSnapshot: string; qty: number }>;
}): string {
  const itemText = params.items
    .map((it) => `${it.productNameSnapshot} ×${it.qty}`)
    .join(', ');
  const customerPayable = Math.max(0, params.grossTotal - params.discount);
  return `${params.channelName} · Tagihan Rp ${customerPayable.toLocaleString('id-ID')} · Bersih Rp ${params.netTotal.toLocaleString('id-ID')} (${itemText})`;
}

export async function updateTransactionWithAudit(params: {
  tenantId: number;
  userId: number;
  role: UserRole;
  transactionId: number;
  channelId: number;
  discount: number;
  amountPaid?: number;
  customerName?: string | null;
  notes?: string | null;
  reason: string;
  items: Array<{ productId: number; qty: number }>;
}): Promise<{
  transaction: CashierTransactionDTO | OwnerTransactionDTO;
  auditLog: TransactionAuditLogDTO;
}> {
  try {
    return await db.transaction(async (tx) => {
      // 1. Verify transaction exists in this tenant (and owned by cashier if role === 'cashier')
      const txWhere =
        params.role === 'cashier'
          ? and(
              eq(transactions.id, params.transactionId),
              eq(transactions.tenantId, params.tenantId),
              eq(transactions.userId, params.userId)
            )
          : and(
              eq(transactions.id, params.transactionId),
              eq(transactions.tenantId, params.tenantId)
            );

      const existingRows = await tx
        .select({
          tx: transactions,
          channelName: marketingChannels.name,
          cashierName: users.name,
        })
        .from(transactions)
        .leftJoin(marketingChannels, eq(transactions.channelId, marketingChannels.id))
        .leftJoin(users, eq(transactions.userId, users.id))
        .where(txWhere)
        .limit(1);

      const existingRow = existingRows[0];
      if (!existingRow) {
        throw new Error('TRANSACTION_NOT_FOUND');
      }

      const existingItems = await tx
        .select()
        .from(transactionItems)
        .where(
          and(
            eq(transactionItems.tenantId, params.tenantId),
            eq(transactionItems.transactionId, params.transactionId)
          )
        )
        .orderBy(transactionItems.id);

      // 2. Validate selected channel belongs to this tenant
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

      // 3. Resolve products belonging to this tenant (preserve existing snapshot HPP & price for items already on tx)
      const existingByProductId = new Map<number, (typeof existingItems)[number]>();
      for (const it of existingItems) {
        if (it.productId !== null) {
          existingByProductId.set(it.productId, it);
        }
      }

      const requestedIds = Array.from(new Set(params.items.map((i) => i.productId)));
      const productRows = await tx
        .select()
        .from(products)
        .where(
          and(eq(products.tenantId, params.tenantId), inArray(products.id, requestedIds))
        );
      const productMap = new Map(productRows.map((p) => [p.id, p]));

      const nextSnapshots: Array<{
        productId: number;
        productNameSnapshot: string;
        qty: number;
        priceAtSale: number;
        hppAtSale: number;
      }> = [];

      for (const reqItem of params.items) {
        const existingItem = existingByProductId.get(reqItem.productId);
        const prod = productMap.get(reqItem.productId);
        if (!prod && !existingItem) {
          throw new Error('PRODUCT_NOT_FOUND');
        }
        nextSnapshots.push({
          productId: reqItem.productId,
          productNameSnapshot: existingItem?.productNameSnapshot ?? prod!.name,
          qty: reqItem.qty,
          priceAtSale: existingItem ? Number(existingItem.priceAtSale) : Number(prod!.sellingPrice),
          hppAtSale: existingItem ? Number(existingItem.hppAtSale) : Number(prod!.currentHpp),
        });
      }

      const totals = calculatePosTotals({
        items: nextSnapshots,
        discount: params.discount,
        commissionPct: Number(channel.commissionPct),
        fixedFee: Number(channel.fixedFee),
        amountPaid: params.amountPaid,
      });

      if (params.amountPaid !== undefined && params.amountPaid < totals.customerPayable) {
        throw new Error('INSUFFICIENT_PAYMENT');
      }

      const now = new Date();
      const trimmedReason = params.reason.trim();

      const previousSummary = buildPublicTxSummary({
        channelName: existingRow.channelName ?? 'Walk-in / Toko',
        grossTotal: Number(existingRow.tx.grossTotal),
        discount: Number(existingRow.tx.discount),
        netTotal: Number(existingRow.tx.netTotal),
        items: existingItems.map((it) => ({
          productNameSnapshot: it.productNameSnapshot,
          qty: it.qty,
        })),
      });

      const updatedSummary = buildPublicTxSummary({
        channelName: channel.name,
        grossTotal: totals.grossTotal,
        discount: totals.discount,
        netTotal: totals.netTotal,
        items: nextSnapshots.map((it) => ({
          productNameSnapshot: it.productNameSnapshot,
          qty: it.qty,
        })),
      });

      // 4. Update transaction & replace items atomically
      const [updatedTx] = await tx
        .update(transactions)
        .set({
          channelId: channel.id,
          grossTotal: totals.grossTotal,
          discount: totals.discount,
          channelFee: totals.channelFee,
          netTotal: totals.netTotal,
          amountPaid: totals.amountPaid,
          changeAmount: totals.changeAmount,
          customerName:
            params.customerName !== undefined
              ? params.customerName?.trim() || null
              : existingRow.tx.customerName,
          notes:
            params.notes !== undefined
              ? params.notes?.trim() || null
              : existingRow.tx.notes,
          lastEditedAt: now,
          lastEditReason: trimmedReason,
          lastEditedBy: params.userId,
        })
        .where(
          and(
            eq(transactions.id, params.transactionId),
            eq(transactions.tenantId, params.tenantId)
          )
        )
        .returning();

      await tx
        .delete(transactionItems)
        .where(
          and(
            eq(transactionItems.tenantId, params.tenantId),
            eq(transactionItems.transactionId, params.transactionId)
          )
        );

      const insertedItems = await tx
        .insert(transactionItems)
        .values(
          nextSnapshots.map((item) => ({
            tenantId: params.tenantId,
            transactionId: params.transactionId,
            productId: item.productId,
            productNameSnapshot: item.productNameSnapshot,
            qty: item.qty,
            priceAtSale: item.priceAtSale,
            hppAtSale: item.hppAtSale,
          }))
        )
        .returning();

      const [createdAudit] = await tx
        .insert(transactionAuditLogs)
        .values({
          tenantId: params.tenantId,
          transactionId: params.transactionId,
          invoiceNoSnapshot: updatedTx.invoiceNo,
          action: 'EDIT',
          reason: trimmedReason,
          previousSummary,
          updatedSummary,
          actedBy: params.userId,
          createdAt: now,
        })
        .returning();

      const actorRows = await tx
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, params.userId))
        .limit(1);

      return {
        transaction: sanitizeTransactionForRole(
          {
            id: updatedTx.id,
            invoiceNo: updatedTx.invoiceNo,
            entryMode: updatedTx.entryMode,
            channelId: updatedTx.channelId,
            channelName: channel.name,
            cashierName: existingRow.cashierName ?? null,
            grossTotal: Number(updatedTx.grossTotal),
            discount: Number(updatedTx.discount),
            channelFee: Number(updatedTx.channelFee),
            netTotal: Number(updatedTx.netTotal),
            amountPaid: Number(updatedTx.amountPaid),
            changeAmount: Number(updatedTx.changeAmount),
            paymentStatus: updatedTx.paymentStatus,
            customerName: updatedTx.customerName,
            notes: updatedTx.notes,
            transactedAt: updatedTx.transactedAt,
            lastEditedAt: updatedTx.lastEditedAt,
            lastEditReason: updatedTx.lastEditReason,
            items: insertedItems.map((it) => ({
              id: it.id,
              productId: it.productId,
              productNameSnapshot: it.productNameSnapshot,
              qty: it.qty,
              priceAtSale: Number(it.priceAtSale),
              hppAtSale: Number(it.hppAtSale),
            })),
          },
          params.role
        ),
        auditLog: {
          id: createdAudit.id,
          transactionId: createdAudit.transactionId,
          invoiceNoSnapshot: createdAudit.invoiceNoSnapshot,
          action: 'EDIT',
          reason: createdAudit.reason,
          previousSummary: createdAudit.previousSummary,
          updatedSummary: createdAudit.updatedSummary,
          actedByName: actorRows[0]?.name ?? 'Pengguna',
          createdAt: createdAudit.createdAt.toISOString(),
        },
      };
    });
  } catch (error) {
    if (
      error instanceof Error &&
      ['TRANSACTION_NOT_FOUND', 'CHANNEL_NOT_FOUND', 'PRODUCT_NOT_FOUND', 'INSUFFICIENT_PAYMENT'].includes(
        error.message
      )
    ) {
      throw error;
    }
    console.error('Database transaction failed (updateTransactionWithAudit):', error);
    throw new Error('Gagal memperbarui transaksi.', { cause: error });
  }
}

export async function deleteTransactionWithAudit(params: {
  tenantId: number;
  userId: number;
  role: UserRole;
  transactionId: number;
  reason: string;
}): Promise<{ deletedId: number; auditLog: TransactionAuditLogDTO }> {
  try {
    return await db.transaction(async (tx) => {
      const txWhere =
        params.role === 'cashier'
          ? and(
              eq(transactions.id, params.transactionId),
              eq(transactions.tenantId, params.tenantId),
              eq(transactions.userId, params.userId)
            )
          : and(
              eq(transactions.id, params.transactionId),
              eq(transactions.tenantId, params.tenantId)
            );

      const existingRows = await tx
        .select({
          tx: transactions,
          channelName: marketingChannels.name,
        })
        .from(transactions)
        .leftJoin(marketingChannels, eq(transactions.channelId, marketingChannels.id))
        .where(txWhere)
        .limit(1);

      const existingRow = existingRows[0];
      if (!existingRow) {
        throw new Error('TRANSACTION_NOT_FOUND');
      }

      const existingItems = await tx
        .select()
        .from(transactionItems)
        .where(
          and(
            eq(transactionItems.tenantId, params.tenantId),
            eq(transactionItems.transactionId, params.transactionId)
          )
        );

      const previousSummary = buildPublicTxSummary({
        channelName: existingRow.channelName ?? 'Walk-in / Toko',
        grossTotal: Number(existingRow.tx.grossTotal),
        discount: Number(existingRow.tx.discount),
        netTotal: Number(existingRow.tx.netTotal),
        items: existingItems.map((it) => ({
          productNameSnapshot: it.productNameSnapshot,
          qty: it.qty,
        })),
      });

      const now = new Date();
      const [createdAudit] = await tx
        .insert(transactionAuditLogs)
        .values({
          tenantId: params.tenantId,
          transactionId: null,
          invoiceNoSnapshot: existingRow.tx.invoiceNo,
          action: 'DELETE',
          reason: params.reason.trim(),
          previousSummary,
          updatedSummary: null,
          actedBy: params.userId,
          createdAt: now,
        })
        .returning();

      await tx
        .delete(transactions)
        .where(
          and(
            eq(transactions.id, params.transactionId),
            eq(transactions.tenantId, params.tenantId)
          )
        );

      const actorRows = await tx
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, params.userId))
        .limit(1);

      return {
        deletedId: params.transactionId,
        auditLog: {
          id: createdAudit.id,
          transactionId: null,
          invoiceNoSnapshot: createdAudit.invoiceNoSnapshot,
          action: 'DELETE',
          reason: createdAudit.reason,
          previousSummary: createdAudit.previousSummary,
          updatedSummary: null,
          actedByName: actorRows[0]?.name ?? 'Pengguna',
          createdAt: createdAudit.createdAt.toISOString(),
        },
      };
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'TRANSACTION_NOT_FOUND') {
      throw error;
    }
    console.error('Database transaction failed (deleteTransactionWithAudit):', error);
    throw new Error('Gagal menghapus transaksi.', { cause: error });
  }
}

export async function listTransactionAuditLogsForTenant(
  tenantId: number,
  limit = 30
): Promise<TransactionAuditLogDTO[]> {
  try {
    const rows = await db
      .select({
        log: transactionAuditLogs,
        actorName: users.name,
      })
      .from(transactionAuditLogs)
      .leftJoin(users, eq(transactionAuditLogs.actedBy, users.id))
      .where(eq(transactionAuditLogs.tenantId, tenantId))
      .orderBy(desc(transactionAuditLogs.createdAt), desc(transactionAuditLogs.id))
      .limit(limit);

    return rows.map((r) => ({
      id: r.log.id,
      transactionId: r.log.transactionId,
      invoiceNoSnapshot: r.log.invoiceNoSnapshot,
      action: r.log.action === 'DELETE' ? 'DELETE' : 'EDIT',
      reason: r.log.reason,
      previousSummary: r.log.previousSummary,
      updatedSummary: r.log.updatedSummary,
      actedByName: r.actorName ?? 'Pengguna',
      createdAt: r.log.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (listTransactionAuditLogsForTenant):', error);
    throw new Error('Gagal memuat riwayat perubahan transaksi.', { cause: error });
  }
}

