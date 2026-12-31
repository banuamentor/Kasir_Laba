import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  ClipboardList,
  FileText,
  Home,
  KeyRound,
  LogOut,
  Megaphone,
  Package,
  ReceiptText,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type {
  MarketingChannelDTO,
  OwnerProductDTO,
  ProductDTO,
  TenantInfo,
  TenantOverviewResponse,
  TenantTeamMember,
  TransactionAuditLogDTO,
  TransactionDTO,
} from '../types/kasirlaba';
import {
  formatDateTimeId,
  formatRupiah,
  getPlanLabel,
  getRoleLabel,
} from '../utils/kasirlaba';
import { MustChangePasswordBanner } from './MustChangePasswordBanner';
import { PaginationBar, usePagination } from './PaginationBar';
import { PWAInstallButton } from './PWAInstallButton';
import { KasirLabaLogo } from './KasirLabaLogo';
import { BusinessProfileSettings } from './tenant/BusinessProfileSettings';
import { CashierShiftSummaryView } from './tenant/CashierShiftSummaryView';
import { CashiersManager } from './tenant/CashiersManager';
import { ChannelsManager } from './tenant/ChannelsManager';
import { InvoicesManager } from './tenant/InvoicesManager';
import { OpexBookManager } from './tenant/OpexBookManager';
import { OwnerAnalyticsDashboard } from './tenant/OwnerAnalyticsDashboard';
import { PosScreen } from './tenant/PosScreen';
import { ProductsHppManager } from './tenant/ProductsHppManager';
import { TransactionsHistoryView } from './tenant/TransactionsHistoryView';

interface TenantDashboardProps {
  onNavigate: (path: string) => void;
}

type TenantTab =
  | 'pos'
  | 'analytics'
  | 'shift'
  | 'products'
  | 'expenses'
  | 'invoices'
  | 'channels'
  | 'cashiers'
  | 'history'
  | 'profile';

interface NavItem {
  id: TenantTab;
  label: string;
  shortLabel: string;
  icon: typeof ShoppingBag;
  showInMobileBottom: boolean;
}

export function TenantDashboard({ onNavigate }: TenantDashboardProps) {
  const { user, sessionExpiresAt, authFetch, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<TenantTab>('pos');
  const [previousTab, setPreviousTab] = useState<TenantTab | null>(null);

  const [overview, setOverview] = useState<TenantOverviewResponse | null>(null);
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [channels, setChannels] = useState<MarketingChannelDTO[]>([]);
  const [cashiers, setCashiers] = useState<TenantTeamMember[]>([]);
  const [transactions, setTransactions] = useState<TransactionDTO[]>([]);
  const [txAuditLogs, setTxAuditLogs] = useState<TransactionAuditLogDTO[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analyticsRefreshSignal, setAnalyticsRefreshSignal] = useState(0);
  const [preselectedInvoiceTxId, setPreselectedInvoiceTxId] = useState<number | null>(null);
  const [quickFeedback, setQuickFeedback] = useState<string | null>(null);

  const isOwner = user?.role === 'owner';

  const selectTab = useCallback((nextTab: TenantTab) => {
    setActiveTab((prev) => {
      if (prev !== nextTab) {
        setPreviousTab(prev);
      }
      return nextTab;
    });
  }, []);

  const navItems: NavItem[] = useMemo(() => {
    if (isOwner) {
      return [
        { id: 'pos', label: 'Kasir POS', shortLabel: 'POS', icon: ShoppingBag, showInMobileBottom: true },
        { id: 'analytics', label: 'Analitik', shortLabel: 'Analitik', icon: BarChart3, showInMobileBottom: true },
        { id: 'expenses', label: 'Biaya OpEx', shortLabel: 'Biaya', icon: Wallet, showInMobileBottom: true },
        { id: 'history', label: 'Riwayat', shortLabel: 'Riwayat', icon: ReceiptText, showInMobileBottom: true },
        { id: 'products', label: 'Produk & HPP', shortLabel: 'Produk', icon: Package, showInMobileBottom: false },
        { id: 'invoices', label: 'Invoice', shortLabel: 'Invoice', icon: FileText, showInMobileBottom: false },
        { id: 'channels', label: 'Kanal Jual', shortLabel: 'Kanal', icon: Megaphone, showInMobileBottom: false },
        { id: 'cashiers', label: 'Akun Kasir', shortLabel: 'Kasir', icon: Users, showInMobileBottom: false },
        { id: 'profile', label: 'Info Gerai', shortLabel: 'Gerai', icon: Store, showInMobileBottom: true },
      ];
    }
    return [
      { id: 'pos', label: 'Kasir POS', shortLabel: 'POS', icon: ShoppingBag, showInMobileBottom: true },
      { id: 'shift', label: 'Rekap Shift Saya', shortLabel: 'Shift Saya', icon: ClipboardList, showInMobileBottom: true },
      { id: 'history', label: 'Riwayat', shortLabel: 'Riwayat', icon: ReceiptText, showInMobileBottom: true },
      { id: 'profile', label: 'Akun & Sesi', shortLabel: 'Akun', icon: Store, showInMobileBottom: true },
    ];
  }, [isOwner]);

  const mobileBottomItems = useMemo(
    () => navItems.filter((item) => item.showInMobileBottom),
    [navItems]
  );

  // Guard against cashier somehow being on an owner-only tab (and owner on cashier-only shift tab)
  useEffect(() => {
    if (
      !isOwner &&
      (activeTab === 'analytics' ||
        activeTab === 'products' ||
        activeTab === 'expenses' ||
        activeTab === 'invoices' ||
        activeTab === 'channels' ||
        activeTab === 'cashiers')
    ) {
      setActiveTab('pos');
    } else if (isOwner && activeTab === 'shift') {
      setActiveTab('analytics');
    }
  }, [isOwner, activeTab]);

  const refreshProducts = useCallback(async () => {
    const res = await authFetch('/api/tenant/products');
    const data = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(data.products)) {
      setProducts(data.products as ProductDTO[]);
    }
  }, [authFetch]);

  const refreshChannels = useCallback(async () => {
    const res = await authFetch('/api/tenant/channels');
    const data = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(data.channels)) {
      setChannels(data.channels as MarketingChannelDTO[]);
    }
  }, [authFetch]);

  const refreshCashiers = useCallback(async () => {
    if (!isOwner) return;
    const [cashiersRes, overviewRes] = await Promise.all([
      authFetch('/api/tenant/cashiers'),
      authFetch('/api/tenant/overview'),
    ]);
    const cashiersData = await cashiersRes.json().catch(() => ({}));
    if (cashiersRes.ok && Array.isArray(cashiersData.cashiers)) {
      setCashiers(cashiersData.cashiers as TenantTeamMember[]);
    }
    const overviewData = await overviewRes.json().catch(() => ({}));
    if (overviewRes.ok && overviewData.tenant) {
      setOverview(overviewData as TenantOverviewResponse);
    }
  }, [authFetch, isOwner]);

  useEffect(() => {
    if (!user) return;
    let active = true;

    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const requests: Promise<Response>[] = [
          authFetch('/api/tenant/overview'),
          authFetch('/api/tenant/products'),
          authFetch('/api/tenant/channels'),
          authFetch('/api/tenant/transactions?limit=500'),
          authFetch('/api/tenant/transactions/audit-logs'),
        ];
        if (isOwner) {
          requests.push(authFetch('/api/tenant/cashiers'));
        }

        const responses = await Promise.all(requests);
        const payloads = await Promise.all(responses.map((r) => r.json().catch(() => ({}))));

        if (!active) return;

        if (!responses[0].ok) {
          setError(payloads[0].error || 'Gagal memuat informasi gerai.');
        } else {
          setOverview(payloads[0] as TenantOverviewResponse);
        }

        if (responses[1].ok && Array.isArray(payloads[1].products)) {
          setProducts(payloads[1].products as ProductDTO[]);
        }
        if (responses[2].ok && Array.isArray(payloads[2].channels)) {
          setChannels(payloads[2].channels as MarketingChannelDTO[]);
        }
        if (responses[3].ok && Array.isArray(payloads[3].transactions)) {
          setTransactions(payloads[3].transactions as TransactionDTO[]);
        }
        if (responses[4].ok && Array.isArray(payloads[4].logs)) {
          setTxAuditLogs(payloads[4].logs as TransactionAuditLogDTO[]);
        }
        if (isOwner && responses[5]?.ok && Array.isArray(payloads[5].cashiers)) {
          setCashiers(payloads[5].cashiers as TenantTeamMember[]);
        }
      } catch {
        if (active) setError('Gagal terhubung ke server.');
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [authFetch, isOwner, user]);

  const handleTransactionCreated = useCallback((tx: TransactionDTO) => {
    setTransactions((prev) =>
      [tx, ...prev].sort(
        (a, b) => new Date(b.transactedAt).getTime() - new Date(a.transactedAt).getTime()
      )
    );
    setAnalyticsRefreshSignal((n) => n + 1);
  }, []);

  const handleTransactionUpdated = useCallback(
    (updatedTx: TransactionDTO, auditLog: TransactionAuditLogDTO) => {
      setTransactions((prev) =>
        prev.map((tx) => (tx.id === updatedTx.id ? updatedTx : tx))
      );
      setTxAuditLogs((prev) => [auditLog, ...prev]);
      setAnalyticsRefreshSignal((n) => n + 1);
      setQuickFeedback(
        `Transaksi ${updatedTx.invoiceNo} berhasil diperbarui dan pencatatan laporan telah disinkronkan.`
      );
    },
    []
  );

  const handleTransactionDeleted = useCallback(
    (deletedId: number, auditLog: TransactionAuditLogDTO) => {
      setTransactions((prev) => prev.filter((tx) => tx.id !== deletedId));
      setTxAuditLogs((prev) => [auditLog, ...prev]);
      setAnalyticsRefreshSignal((n) => n + 1);
      setQuickFeedback(
        `Transaksi ${auditLog.invoiceNoSnapshot} telah dihapus dengan alasan tercatat.`
      );
    },
    []
  );

  const handlePosBack = useCallback(() => {
    if (previousTab && previousTab !== 'pos') {
      selectTab(previousTab);
      return;
    }
    selectTab(isOwner ? 'analytics' : 'shift');
  }, [isOwner, previousTab, selectTab]);

  const handleTenantProfileUpdated = useCallback((updatedTenant: TenantInfo) => {
    setOverview((prev) => (prev ? { ...prev, tenant: updatedTenant } : prev));
  }, []);

  const handleCreateFormalInvoiceFromTx = useCallback((tx: TransactionDTO) => {
    setPreselectedInvoiceTxId(tx.id);
    selectTab('invoices');
  }, [selectTab]);

  const handleLogout = async () => {
    await logout();
    onNavigate('/login');
  };

  const teamMembers = useMemo(() => overview?.team ?? [], [overview?.team]);
  const activeSessions = useMemo(() => overview?.sessions ?? [], [overview?.sessions]);
  const teamPagination = usePagination(teamMembers, 5);
  const sessionsPagination = usePagination(activeSessions, 5);

  if (!user) return null;

  const activeNavMeta = navItems.find((item) => item.id === activeTab) ?? navItems[0];
  const tenantDisplayName = overview?.tenant.name || user.tenantName || 'Gerai UMKM';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 md:flex">
      {/* TABLET NAVIGATION RAIL (768px - 1024px) */}
      <aside
        aria-label="Navigasi Tablet"
        className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-20 md:shrink-0 md:flex-col md:justify-between md:border-r md:border-slate-200 md:bg-white md:py-4 lg:hidden"
      >
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            title="Beranda KasirLaba"
            aria-label="Beranda KasirLaba"
            className="flex h-11 w-11 items-center justify-center rounded-xl transition-transform hover:scale-105"
          >
            <KasirLabaLogo size="lg" iconOnly />
          </button>

          <nav className="mt-2 flex w-full flex-col items-center gap-1.5 px-2" aria-label="Menu Utama">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[48px] w-full flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-semibold transition-colors ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span className="leading-none whitespace-nowrap">{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-1.5 px-2">
          <button
            type="button"
            onClick={() => onNavigate('/change-password')}
            title="Ubah Password"
            aria-label="Ubah Password"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-950"
          >
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title="Keluar"
            aria-label="Keluar"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-red-700 hover:bg-red-50"
          >
            <LogOut className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </aside>

      {/* DESKTOP FULL SIDEBAR (> 1024px) */}
      <aside
        aria-label="Navigasi Desktop"
        className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-slate-200 lg:bg-white"
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              aria-label="KasirLaba"
              className="inline-flex items-center whitespace-nowrap"
            >
              <KasirLabaLogo size="md" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              title="Beranda SaaS"
              aria-label="Beranda SaaS"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 border-y border-slate-100 py-2.5">
            <p className="truncate text-sm font-bold text-slate-950">{tenantDisplayName}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {getRoleLabel(user.role)} · {getPlanLabel(user.tenantPlan)}
            </p>
          </div>

          <nav className="mt-3 space-y-0.5" aria-label="Menu Workspace">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-semibold transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="shrink-0 border-t border-slate-200 p-3.5">
          <div className="mb-2.5 px-1">
            <p className="truncate text-xs font-semibold text-slate-900">{user.name}</p>
            <p className="truncate font-mono text-[11px] text-slate-500">{user.email}</p>
          </div>
          <div className="space-y-1.5">
            <PWAInstallButton variant="sidebar" />
            <button
              type="button"
              onClick={() => onNavigate('/change-password')}
              className="flex min-h-[38px] w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              Ubah Password
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex min-h-[38px] w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Keluar
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT SHELL */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Sticky Top Header */}
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 md:h-16">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('/')}
                aria-label="KasirLaba"
                className="inline-flex items-center whitespace-nowrap md:hidden"
              >
                <KasirLabaLogo size="sm" />
              </button>
              <span className="text-slate-300 md:hidden" aria-hidden="true">/</span>
              <div className="min-w-0">
                <h1 className="truncate font-display text-base font-bold text-slate-950 md:text-lg">
                  {activeNavMeta.label}
                </h1>
                <p className="hidden truncate text-xs text-slate-500 md:block">
                  {tenantDisplayName} · {user.name} ({getRoleLabel(user.role)})
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('/change-password')}
                aria-label="Ubah Password"
                className="inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 lg:hidden whitespace-nowrap"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Password</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Keluar"
                className="inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 lg:hidden whitespace-nowrap"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          </div>
        </header>

        {/* Active View Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 pb-28 sm:px-6 md:py-6 md:pb-10">
          {user.mustChangePassword && (
            <MustChangePasswordBanner
              userName={user.name}
              onNavigateChangePassword={() => onNavigate('/change-password')}
            />
          )}

          {quickFeedback && (
            <div
              role="status"
              className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            >
              <span>{quickFeedback}</span>
              <button
                type="button"
                onClick={() => setQuickFeedback(null)}
                className="text-xs font-semibold text-emerald-800 underline whitespace-nowrap"
              >
                Tutup
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
            >
              {error}
            </div>
          )}

          {/* Mobile Owner Quick Sub-Navigation when inside Gerai / Produk / Invoice / Kanal / Kasir */}
          {isOwner &&
            (activeTab === 'profile' ||
              activeTab === 'products' ||
              activeTab === 'invoices' ||
              activeTab === 'channels' ||
              activeTab === 'cashiers') && (
              <div className="mb-5 flex gap-1.5 overflow-x-auto rounded-xl bg-slate-200/70 p-1 md:hidden">
                {(
                  [
                    { id: 'profile', label: 'Profil' },
                    { id: 'products', label: 'Produk & HPP' },
                    { id: 'invoices', label: 'Invoice' },
                    { id: 'channels', label: 'Kanal' },
                    { id: 'cashiers', label: 'Kasir' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setActiveTab(sub.id)}
                    className={`min-h-[44px] shrink-0 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeTab === sub.id
                        ? 'bg-white text-emerald-800 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            )}

          {activeTab === 'pos' && (
            <PosScreen
              tenant={overview?.tenant ?? null}
              isOwner={isOwner}
              products={products}
              channels={channels}
              isLoading={isLoading}
              authFetch={authFetch}
              onTransactionCreated={handleTransactionCreated}
              onCreateFormalInvoice={isOwner ? handleCreateFormalInvoiceFromTx : undefined}
              onBack={handlePosBack}
            />
          )}

          {activeTab === 'analytics' && isOwner && (
            <OwnerAnalyticsDashboard
              tenant={overview?.tenant ?? null}
              authFetch={authFetch}
              refreshSignal={analyticsRefreshSignal}
            />
          )}

          {activeTab === 'shift' && !isOwner && (
            <CashierShiftSummaryView
              tenant={overview?.tenant ?? null}
              authFetch={authFetch}
              refreshSignal={analyticsRefreshSignal}
            />
          )}

          {activeTab === 'products' && isOwner && (
            <ProductsHppManager
              products={products as OwnerProductDTO[]}
              isLoading={isLoading}
              authFetch={authFetch}
              onRefresh={refreshProducts}
            />
          )}

          {activeTab === 'expenses' && isOwner && (
            <OpexBookManager
              authFetch={authFetch}
              refreshSignal={analyticsRefreshSignal}
            />
          )}

          {activeTab === 'invoices' && isOwner && (
            <InvoicesManager
              tenant={overview?.tenant ?? null}
              transactions={transactions}
              authFetch={authFetch}
              preselectedTransactionId={preselectedInvoiceTxId}
              onConsumePreselectedTx={() => setPreselectedInvoiceTxId(null)}
            />
          )}

          {activeTab === 'channels' && isOwner && (
            <ChannelsManager
              channels={channels}
              isLoading={isLoading}
              authFetch={authFetch}
              onRefresh={refreshChannels}
            />
          )}

          {activeTab === 'cashiers' && isOwner && (
            <CashiersManager
              cashiers={cashiers}
              isLoading={isLoading}
              authFetch={authFetch}
              onRefresh={refreshCashiers}
            />
          )}

          {activeTab === 'history' && (
            <TransactionsHistoryView
              role={user.role}
              tenant={overview?.tenant ?? null}
              transactions={transactions}
              auditLogs={txAuditLogs}
              products={products}
              channels={channels}
              isLoading={isLoading}
              authFetch={authFetch}
              onTransactionUpdated={handleTransactionUpdated}
              onTransactionDeleted={handleTransactionDeleted}
              onCreateFormalInvoice={isOwner ? handleCreateFormalInvoiceFromTx : undefined}
            />
          )}

          {activeTab === 'profile' && (
            <div className="space-y-6">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-emerald-800">
                    {getRoleLabel(user.role)} · {getPlanLabel(user.tenantPlan)}
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950">
                    Halo, {user.name}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {tenantDisplayName}
                    {overview?.tenant.businessType ? ` · ${overview.tenant.businessType}` : ''}
                  </p>
                </div>
                <p className="font-mono text-xs text-slate-500 tabular-nums">
                  {user.email}
                </p>
              </div>

              {isLoading ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
                    />
                  ))}
                </div>
              ) : overview ? (
                <>
                  <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="rounded-2xl border border-slate-200 bg-white p-5">
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                        <Store className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                        <span>Paket Langganan Aktif</span>
                      </div>
                      <p className="mt-2 font-display text-xl font-bold text-slate-950">
                        {getPlanLabel(overview.tenant.plan)}
                      </p>
                      <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                        {formatRupiah(overview.tenant.monthlyFeeRp)} / bulan
                      </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white p-5">
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                        <Building2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                        <span>Target Omzet Bulanan</span>
                      </div>
                      <p className="mt-2 font-mono text-xl font-bold text-emerald-800 tabular-nums">
                        {formatRupiah(overview.tenant.monthlyRevenueTargetRp)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Presisi nilai Rupiah BIGINT
                      </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white p-5">
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                        <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                        <span>Status Persistent Login</span>
                      </div>
                      <p className="mt-2 font-display text-xl font-bold text-slate-950">
                        Aktif 180 Hari
                      </p>
                      <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                        Berlaku s.d.{' '}
                        {formatDateTimeId(sessionExpiresAt || overview.sessions[0]?.expiresAt)}
                      </p>
                    </div>
                  </section>

                  <PWAInstallButton variant="card" />

                  {isOwner && (
                    <BusinessProfileSettings
                      tenant={overview.tenant}
                      authFetch={authFetch}
                      onUpdated={handleTenantProfileUpdated}
                    />
                  )}

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-7">
                      <div className="p-6">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Users className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                            <h3 className="text-base font-bold text-slate-950">
                              {isOwner
                                ? 'Tim Terdaftar di Gerai Anda'
                                : 'Informasi Gerai & Akses Kasir'}
                            </h3>
                          </div>
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            {overview.team.length} akun
                          </span>
                        </div>

                        {isOwner ? (
                          <div className="mt-4 divide-y divide-slate-100">
                            {teamPagination.pageItems.map((member) => (
                              <div
                                key={member.id}
                                className="flex flex-col gap-1 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div>
                                  <p className="text-sm font-semibold text-slate-900">
                                    {member.name}
                                  </p>
                                  <p className="font-mono text-xs text-slate-500">
                                    {member.email} · {getRoleLabel(member.role)}
                                  </p>
                                </div>
                                <div className="text-xs">
                                  <span
                                    className={
                                      member.isActive
                                        ? 'font-semibold text-emerald-700'
                                        : 'font-semibold text-red-700'
                                    }
                                  >
                                    {member.isActive ? 'Aktif' : 'Nonaktif'}
                                  </span>
                                  {member.mustChangePassword && (
                                    <span className="ml-2 text-amber-700">
                                      · Wajib Ganti Password
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="mt-4 space-y-3 text-sm text-slate-600">
                            <p>
                              Anda masuk sebagai <strong>Kasir</strong> untuk gerai{' '}
                              <strong>{overview.tenant.name}</strong>.
                            </p>
                            <p>
                              Akun Anda terisolasi penuh pada data gerai ini. Sesi kasir tetap aktif
                              otomatis saat membuka kembali aplikasi sampai Anda menekan tombol Keluar.
                            </p>
                            {overview.tenant.address && (
                              <p className="text-xs text-slate-500">
                                Alamat gerai: {overview.tenant.address}
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      {isOwner && (
                        <PaginationBar
                          currentPage={teamPagination.currentPage}
                          totalPages={teamPagination.totalPages}
                          totalItems={teamPagination.totalItems}
                          startItem={teamPagination.startItem}
                          endItem={teamPagination.endItem}
                          pageSize={teamPagination.pageSize}
                          onPageChange={teamPagination.setPage}
                          onPageSizeChange={teamPagination.setPageSize}
                          pageSizeOptions={[5, 10, 20]}
                          itemLabel="akun"
                          compact
                        />
                      )}
                    </section>

                    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-5">
                      <div className="p-6">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Smartphone className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                            <h3 className="text-base font-bold text-slate-950">
                              Perangkat Aktif Anda
                            </h3>
                          </div>
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            {overview.sessions.length} sesi
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          Riwayat login perangkat aktif (sliding 180 hari).
                        </p>

                        <div className="mt-4 divide-y divide-slate-100">
                          {sessionsPagination.pageItems.map((s) => (
                            <div key={s.id} className="py-3">
                              <p className="text-sm font-semibold text-slate-900">{s.deviceInfo}</p>
                              <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                                Terakhir aktif: {formatDateTimeId(s.lastUsedAt)}
                              </p>
                              <p className="font-mono text-xs text-slate-400 tabular-nums">
                                Berlaku s.d. {formatDateTimeId(s.expiresAt)}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>

                      <PaginationBar
                        currentPage={sessionsPagination.currentPage}
                        totalPages={sessionsPagination.totalPages}
                        totalItems={sessionsPagination.totalItems}
                        startItem={sessionsPagination.startItem}
                        endItem={sessionsPagination.endItem}
                        pageSize={sessionsPagination.pageSize}
                        onPageChange={sessionsPagination.setPage}
                        onPageSizeChange={sessionsPagination.setPageSize}
                        pageSizeOptions={[5, 10, 20]}
                        itemLabel="sesi"
                        compact
                      />
                    </section>
                  </div>
                </>
              ) : null}
            </div>
          )}
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR (< 768px) */}
      <nav
        aria-label="Navigasi Bawah Ponsel"
        className="fixed bottom-0 left-0 right-0 z-30 h-16 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
      >
        <div
          className={`grid h-full ${
            mobileBottomItems.length === 5
              ? 'grid-cols-5'
              : mobileBottomItems.length === 4
                ? 'grid-cols-4'
                : 'grid-cols-3'
          }`}
        >
          {mobileBottomItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeTab === item.id ||
              (item.id === 'profile' &&
                isOwner &&
                (activeTab === 'products' ||
                  activeTab === 'invoices' ||
                  activeTab === 'channels' ||
                  activeTab === 'cashiers'));
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold transition-colors ${
                  isActive ? 'text-emerald-800' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-5 w-5 ${isActive ? 'text-emerald-700' : 'text-slate-500'}`}
                  aria-hidden="true"
                />
                <span className="leading-none whitespace-nowrap">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

