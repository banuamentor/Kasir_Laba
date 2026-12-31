export type UserRole = 'super_admin' | 'owner' | 'cashier';
export type TenantPlan = 'starter' | 'pro';
export type ResetPasswordReason = 'Permintaan Pengguna' | 'Kebijakan Admin';
export type EntryMode = 'pos' | 'manual_log' | 'leisure';

export interface TenantInfo {
  id: number;
  name: string;
  slug: string;
  businessType: string;
  plan: TenantPlan;
  monthlyFeeRp: number;
  monthlyRevenueTargetRp: number;
  phone: string | null;
  whatsappNumber?: string | null;
  address: string | null;
  bankInfo?: string | null;
  logoBase64?: string | null;
  isActive: boolean;
  createdAt: string;
  userCount?: number;
  activeSessionCount?: number;
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  mustChangePassword: boolean;
  tenantId: number | null;
  tenantName: string | null;
  tenantPlan: TenantPlan | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface SessionMeta {
  id: number;
  deviceInfo: string;
  expiresAt: string;
  lastUsedAt: string;
}

export interface AdminUserRow {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  mustChangePassword: boolean;
  tenantId: number | null;
  tenantName: string | null;
  createdBy: number | null;
  createdByName: string | null;
  isActive: boolean;
  activeSessionCount: number;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AuditLogRow {
  id: number;
  adminId: number | null;
  adminName: string | null;
  adminEmail: string | null;
  targetUserId: number | null;
  targetUserName: string | null;
  targetUserEmail: string | null;
  targetTenantId: number | null;
  targetTenantName: string | null;
  action: string;
  reason: string;
  metadata: string | null;
  createdAt: string;
}

export interface TenantTeamMember {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  activeSessionCount?: number;
  lastLoginAt: string | null;
}

export interface TenantOverviewResponse {
  tenant: TenantInfo;
  team: TenantTeamMember[];
  sessions: SessionMeta[];
}

// ========================
// STAGE 2 TYPES
// ========================

export interface CashierProductDTO {
  id: number;
  name: string;
  category: string;
  sellingPrice: number;
  isActive: boolean;
  updatedAt: string;
}

export interface OwnerProductDTO extends CashierProductDTO {
  currentHpp: number;
  grossProfit: number;
  marginPct: number;
}

export type ProductDTO = CashierProductDTO | OwnerProductDTO;

export interface ProductHppHistoryDTO {
  id: number;
  productId: number;
  oldHpp: number;
  newHpp: number;
  effectiveFrom: string;
  reason: string;
  changedByName: string | null;
}

export interface MarketingChannelDTO {
  id: number;
  name: string;
  commissionPct: number;
  fixedFee: number;
  isDefault: boolean;
}

export interface CashierTransactionItemDTO {
  id: number;
  productId: number | null;
  productNameSnapshot: string;
  qty: number;
  priceAtSale: number;
  lineTotal: number;
}

export interface OwnerTransactionItemDTO extends CashierTransactionItemDTO {
  hppAtSale: number;
  lineHpp: number;
  lineProfit: number;
}

export interface CashierTransactionDTO {
  id: number;
  invoiceNo: string;
  entryMode: EntryMode;
  channelId: number | null;
  channelName: string;
  cashierName: string | null;
  grossTotal: number;
  discount: number;
  customerPayable: number;
  channelFee: number;
  netTotal: number;
  amountPaid: number;
  changeAmount: number;
  paymentStatus: string;
  customerName?: string | null;
  notes?: string | null;
  transactedAt: string;
  lastEditedAt?: string | null;
  lastEditReason?: string | null;
  items: CashierTransactionItemDTO[];
}

export interface OwnerTransactionDTO extends Omit<CashierTransactionDTO, 'items'> {
  totalHpp: number;
  grossProfit: number;
  marginPct: number;
  items: OwnerTransactionItemDTO[];
}

export type TransactionDTO = CashierTransactionDTO | OwnerTransactionDTO;

export interface TransactionAuditLogDTO {
  id: number;
  transactionId: number | null;
  invoiceNoSnapshot: string;
  action: 'EDIT' | 'DELETE';
  reason: string;
  previousSummary: string | null;
  updatedSummary: string | null;
  actedByName: string | null;
  createdAt: string;
}

// ========================
// STAGE 3 TYPES: HISTORICAL HPP & OPEX BOOKKEEPING
// ========================

export type HistoricalHppSource = 'history' | 'history_before_change' | 'current_hpp';

export interface HistoricalHppResolutionDTO {
  productId: number;
  resolvedHpp: number;
  currentHpp: number;
  source: HistoricalHppSource;
  matchedEffectiveFrom: string | null;
}

export interface OperationalExpenseDTO {
  id: number;
  category: string;
  amount: number;
  expenseDate: string; // YYYY-MM-DD
  isRecurring: boolean;
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: string;
}

export interface ExpensesListResponse {
  expenses: OperationalExpenseDTO[];
  summary: {
    totalAmount: number;
    recurringAmount: number;
    recurringCount: number;
    count: number;
  };
}

// ========================
// STAGE 4 TYPES: ANALYTICS, SHIFT SUMMARY, FORMAL INVOICES
// ========================

export type AnalyticsPeriodPreset = 'today' | '7d' | 'month' | 'quarter' | 'custom';

export interface AnalyticsTrendPointDTO {
  bucket: string; // YYYY-MM-DD or YYYY-MM
  label: string;
  grossRevenue: number;
  netRevenue: number;
  grossProfit: number;
  transactionCount: number;
}

export interface AnalyticsTopProductDTO {
  key: string;
  productId: number | null;
  productName: string;
  qtySold: number;
  grossRevenue: number;
  totalHpp: number;
  grossProfit: number;
  marginPct: number;
}

export interface AnalyticsChannelStatDTO {
  channelId: number | null;
  channelName: string;
  transactionCount: number;
  aov: number;
  grossRevenue: number;
  totalDiscount: number;
  totalChannelFee: number;
  netRevenue: number;
  totalHpp: number;
  grossProfit: number;
}

export interface AnalyticsOpexCategoryDTO {
  category: string;
  totalAmount: number;
  count: number;
}

export interface AnalyticsTransactionDetailDTO {
  id: number;
  invoiceNo: string;
  transactedAt: string;
  channelName: string;
  cashierName: string | null;
  customerName: string | null;
  notes: string | null;
  itemsSummary: string;
  grossTotal: number;
  discount: number;
  channelFee: number;
  netTotal: number;
  totalHpp: number;
  grossProfit: number;
  lastEditedAt: string | null;
  lastEditReason: string | null;
}

export interface OwnerAnalyticsReportDTO {
  period: {
    preset: AnalyticsPeriodPreset;
    startDate: string; // YYYY-MM-DD
    endDate: string; // YYYY-MM-DD
    label: string;
    granularity: 'day' | 'month';
  };
  pnl: {
    transactionCount: number;
    grossRevenue: number;
    totalDiscount: number;
    totalChannelFee: number;
    totalDeductions: number;
    netRevenue: number;
    totalHpp: number;
    grossProfit: number;
    grossMarginPct: number;
    totalOpex: number;
    netProfit: number;
    netMarginPct: number;
  };
  trend: AnalyticsTrendPointDTO[];
  topProducts: AnalyticsTopProductDTO[];
  channels: AnalyticsChannelStatDTO[];
  opexByCategory: AnalyticsOpexCategoryDTO[];
  transactions: AnalyticsTransactionDetailDTO[];
  auditLogs: TransactionAuditLogDTO[];
}

export interface CashierShiftSummaryDTO {
  date: string; // YYYY-MM-DD
  cashierName: string;
  transactionCount: number;
  totalGrossSales: number;
  totalDiscount: number;
  totalCustomerPayable: number;
  transactions: CashierTransactionDTO[];
}

export type FormalInvoicePaymentStatus = 'Lunas' | 'DP' | 'Belum Lunas';

export interface FormalInvoiceItemDTO {
  productNameSnapshot: string;
  qty: number;
  priceAtSale: number;
  lineTotal: number;
}

export interface FormalInvoiceDTO {
  id: number;
  transactionId: number | null;
  transactionInvoiceNo: string | null;
  invoiceNumber: string;
  customerName: string;
  customerPhone: string | null;
  dueDate: string | null;
  dpAmount: number;
  paymentNote: string | null;
  createdAt: string;
  channelName: string;
  grossTotal: number;
  discount: number;
  customerPayable: number;
  remainingAmount: number;
  paymentStatusLabel: FormalInvoicePaymentStatus;
  items: FormalInvoiceItemDTO[];
}


