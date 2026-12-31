import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';

export const tenants = pgTable('tenants', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  businessType: text('business_type').notNull().default('Kuliner & Kopi'),
  plan: text('plan').notNull().default('starter'), // 'starter' | 'pro'
  monthlyFeeRp: bigint('monthly_fee_rp', { mode: 'number' }).notNull().default(99000),
  monthlyRevenueTargetRp: bigint('monthly_revenue_target_rp', { mode: 'number' }).notNull().default(0),
  phone: text('phone'),
  whatsappNumber: text('whatsapp_number'),
  address: text('address'),
  bankInfo: text('bank_info'),
  logoBase64: text('logo_base64'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  firebaseUid: text('firebase_uid').unique(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull(), // 'super_admin' | 'owner' | 'cashier'
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  tenantId: integer('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
  createdBy: integer('created_by'),
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const userSessions = pgTable(
  'user_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    refreshTokenHash: text('refresh_token_hash').notNull().unique(),
    deviceInfo: text('device_info').notNull().default('Perangkat Web'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_user_sessions_user_revoked').on(table.userId, table.revokedAt)]
);

export const adminAuditLogs = pgTable('admin_audit_logs', {
  id: serial('id').primaryKey(),
  adminId: integer('admin_id').references(() => users.id, { onDelete: 'set null' }),
  targetUserId: integer('target_user_id').references(() => users.id, { onDelete: 'set null' }),
  targetTenantId: integer('target_tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
  action: text('action').notNull(), // 'CREATE_TENANT' | 'CREATE_USER' | 'RESET_PASSWORD' | 'TOGGLE_USER_STATUS'
  reason: text('reason').notNull(),
  metadata: text('metadata'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// ========================
// STAGE 2: PRODUCTS, HPP HISTORY, CHANNELS, POS TRANSACTIONS
// ========================

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  category: text('category').notNull().default('Minuman'),
  sellingPrice: bigint('selling_price', { mode: 'number' }).notNull(),
  currentHpp: bigint('current_hpp', { mode: 'number' }).notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const productHppHistory = pgTable(
  'product_hpp_history',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    oldHpp: bigint('old_hpp', { mode: 'number' }).notNull(),
    newHpp: bigint('new_hpp', { mode: 'number' }).notNull(),
    effectiveFrom: timestamp('effective_from', { withTimezone: true }).defaultNow().notNull(),
    reason: text('reason').notNull(),
    changedBy: integer('changed_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (table) => [
    index('idx_product_hpp_history_tenant_product_eff_desc').on(
      table.tenantId,
      table.productId,
      table.effectiveFrom.desc()
    ),
  ]
);

export const marketingChannels = pgTable('marketing_channels', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  commissionPct: numeric('commission_pct', { precision: 5, scale: 2 }).notNull().default('0.00'),
  fixedFee: bigint('fixed_fee', { mode: 'number' }).notNull().default(0),
  isDefault: boolean('is_default').notNull().default(false),
});

export const transactions = pgTable(
  'transactions',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    invoiceNo: text('invoice_no').notNull().unique(),
    entryMode: text('entry_mode').notNull().default('pos'), // 'pos' | 'manual_log'
    channelId: integer('channel_id').references(() => marketingChannels.id, {
      onDelete: 'set null',
    }),
    grossTotal: bigint('gross_total', { mode: 'number' }).notNull(),
    discount: bigint('discount', { mode: 'number' }).notNull().default(0),
    channelFee: bigint('channel_fee', { mode: 'number' }).notNull().default(0),
    netTotal: bigint('net_total', { mode: 'number' }).notNull(),
    amountPaid: bigint('amount_paid', { mode: 'number' }).notNull().default(0),
    changeAmount: bigint('change_amount', { mode: 'number' }).notNull().default(0),
    paymentStatus: text('payment_status').notNull().default('paid'),
    customerName: text('customer_name'),
    notes: text('notes'),
    transactedAt: timestamp('transacted_at', { withTimezone: true }).defaultNow().notNull(),
    lastEditedAt: timestamp('last_edited_at', { withTimezone: true }),
    lastEditReason: text('last_edit_reason'),
    lastEditedBy: integer('last_edited_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (table) => [
    index('idx_transactions_tenant_transacted_channel').on(
      table.tenantId,
      table.transactedAt,
      table.channelId
    ),
  ]
);

export const transactionAuditLogs = pgTable(
  'transaction_audit_logs',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    transactionId: integer('transaction_id').references(() => transactions.id, {
      onDelete: 'set null',
    }),
    invoiceNoSnapshot: text('invoice_no_snapshot').notNull(),
    action: text('action').notNull(), // 'EDIT' | 'DELETE'
    reason: text('reason').notNull(),
    previousSummary: text('previous_summary'),
    updatedSummary: text('updated_summary'),
    actedBy: integer('acted_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_tx_audit_logs_tenant_created').on(table.tenantId, table.createdAt.desc()),
  ]
);

export const transactionItems = pgTable(
  'transaction_items',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    transactionId: integer('transaction_id')
      .references(() => transactions.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
    productNameSnapshot: text('product_name_snapshot').notNull(),
    qty: integer('qty').notNull(),
    priceAtSale: bigint('price_at_sale', { mode: 'number' }).notNull(),
    hppAtSale: bigint('hpp_at_sale', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_transaction_items_tenant_tx_product').on(
      table.tenantId,
      table.transactionId,
      table.productId
    ),
  ]
);

// ========================
// STAGE 3: OPERATIONAL EXPENSES (OPEX)
// ========================

export const operationalExpenses = pgTable(
  'operational_expenses',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    category: text('category').notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    expenseDate: date('expense_date').notNull(),
    isRecurring: boolean('is_recurring').notNull().default(false),
    notes: text('notes'),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_operational_expenses_tenant_date_category').on(
      table.tenantId,
      table.expenseDate,
      table.category
    ),
  ]
);

// ========================
// STAGE 4: FORMAL CUSTOMER INVOICES
// ========================

export const invoices = pgTable(
  'invoices',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    transactionId: integer('transaction_id').references(() => transactions.id, {
      onDelete: 'set null',
    }),
    invoiceNumber: text('invoice_number').notNull(),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone'),
    dueDate: date('due_date'),
    dpAmount: bigint('dp_amount', { mode: 'number' }).notNull().default(0),
    paymentNote: text('payment_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [unique('invoices_tenant_number_unique').on(table.tenantId, table.invoiceNumber)]
);

// ========================
// RELATIONS
// ========================

export const tenantsRelations = relations(tenants, ({ many }) => ({
  users: many(users),
  auditLogs: many(adminAuditLogs),
  products: many(products),
  marketingChannels: many(marketingChannels),
  transactions: many(transactions),
  operationalExpenses: many(operationalExpenses),
  invoices: many(invoices),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [users.tenantId],
    references: [tenants.id],
  }),
  sessions: many(userSessions),
}));

export const userSessionsRelations = relations(userSessions, ({ one }) => ({
  user: one(users, {
    fields: [userSessions.userId],
    references: [users.id],
  }),
}));

export const adminAuditLogsRelations = relations(adminAuditLogs, ({ one }) => ({
  admin: one(users, {
    fields: [adminAuditLogs.adminId],
    references: [users.id],
  }),
  targetUser: one(users, {
    fields: [adminAuditLogs.targetUserId],
    references: [users.id],
  }),
  targetTenant: one(tenants, {
    fields: [adminAuditLogs.targetTenantId],
    references: [tenants.id],
  }),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [products.tenantId],
    references: [tenants.id],
  }),
  hppHistory: many(productHppHistory),
}));

export const productHppHistoryRelations = relations(productHppHistory, ({ one }) => ({
  product: one(products, {
    fields: [productHppHistory.productId],
    references: [products.id],
  }),
  changedByUser: one(users, {
    fields: [productHppHistory.changedBy],
    references: [users.id],
  }),
}));

export const marketingChannelsRelations = relations(marketingChannels, ({ one }) => ({
  tenant: one(tenants, {
    fields: [marketingChannels.tenantId],
    references: [tenants.id],
  }),
}));

export const transactionsRelations = relations(transactions, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [transactions.tenantId],
    references: [tenants.id],
  }),
  cashier: one(users, {
    fields: [transactions.userId],
    references: [users.id],
  }),
  channel: one(marketingChannels, {
    fields: [transactions.channelId],
    references: [marketingChannels.id],
  }),
  items: many(transactionItems),
}));

export const transactionItemsRelations = relations(transactionItems, ({ one }) => ({
  transaction: one(transactions, {
    fields: [transactionItems.transactionId],
    references: [transactions.id],
  }),
  product: one(products, {
    fields: [transactionItems.productId],
    references: [products.id],
  }),
}));

export const operationalExpensesRelations = relations(operationalExpenses, ({ one }) => ({
  tenant: one(tenants, {
    fields: [operationalExpenses.tenantId],
    references: [tenants.id],
  }),
  creator: one(users, {
    fields: [operationalExpenses.createdBy],
    references: [users.id],
  }),
}));

export const invoicesRelations = relations(invoices, ({ one }) => ({
  tenant: one(tenants, {
    fields: [invoices.tenantId],
    references: [tenants.id],
  }),
  transaction: one(transactions, {
    fields: [invoices.transactionId],
    references: [transactions.id],
  }),
}));
