import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  History,
  Home,
  KeyRound,
  LogOut,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type {
  AdminUserRow,
  AuditLogRow,
  ResetPasswordReason,
  TenantInfo,
  UserRole,
} from '../types/kasirlaba';
import {
  filterAdminUsers,
  formatDateTimeId,
  formatRupiah,
  getPlanLabel,
  getRoleLabel,
} from '../utils/kasirlaba';
import { MustChangePasswordBanner } from './MustChangePasswordBanner';
import { PaginationBar, usePagination } from './PaginationBar';
import { CreateTenantUserForm } from './admin/CreateTenantUserForm';
import { ResetPasswordModal } from './admin/ResetPasswordModal';
import { KasirLabaLogo } from './KasirLabaLogo';

interface SuperAdminPanelProps {
  onNavigate: (path: string) => void;
}

type AdminTab = 'tenants' | 'users' | 'create' | 'audit';

function formatAuditActionLabel(action: string): string {
  switch (action) {
    case 'CREATE_TENANT':
      return 'Buat Tenant & Owner';
    case 'CREATE_USER':
      return 'Tambah Pengguna';
    case 'RESET_PASSWORD':
      return 'Reset Password';
    case 'TOGGLE_USER_STATUS':
      return 'Ubah Status Akun';
    default:
      return action;
  }
}

function parseAuditMetadataSummary(metadata: string | null): string {
  if (!metadata) return '-';
  try {
    const obj = JSON.parse(metadata) as Record<string, unknown>;
    const parts: string[] = [];
    if (typeof obj.revokedSessions === 'number') {
      parts.push(`${obj.revokedSessions} sesi dicabut`);
    }
    if (typeof obj.plan === 'string') {
      parts.push(`Paket ${obj.plan === 'pro' ? 'Pro' : 'Starter'}`);
    }
    if (typeof obj.role === 'string') {
      parts.push(`Peran ${getRoleLabel(obj.role as UserRole)}`);
    }
    if (typeof obj.newStatus === 'string') {
      parts.push(obj.newStatus === 'active' ? 'Diaktifkan' : 'Dinonaktifkan');
    }
    if (typeof obj.note === 'string' && obj.note) {
      parts.push(`Catatan: ${obj.note}`);
    }
    return parts.join(' · ') || '-';
  } catch {
    return metadata;
  }
}

export function SuperAdminPanel({ onNavigate }: SuperAdminPanelProps) {
  const { user, authFetch, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('tenants');
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [tenantSearch, setTenantSearch] = useState('');
  const [tenantPlanFilter, setTenantPlanFilter] = useState<'all' | 'starter' | 'pro'>('all');
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [userStatusFilter, setUserStatusFilter] = useState<
    'all' | 'active' | 'inactive' | 'must_change'
  >('all');
  const [auditFilter, setAuditFilter] = useState<'all' | 'RESET_PASSWORD' | 'CREATE'>('all');

  // Action states
  const [resetTarget, setResetTarget] = useState<AdminUserRow | null>(null);
  const [preselectedTenantId, setPreselectedTenantId] = useState<number | null>(null);
  const [togglingUserId, setTogglingUserId] = useState<number | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await authFetch('/api/admin/overview');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoadError(data.error || 'Gagal memuat data Panel Super Admin.');
        return;
      }
      setTenants(data.tenants ?? []);
      setUsersList(data.users ?? []);
      setAuditLogs(data.auditLogs ?? []);
    } catch {
      setLoadError('Tidak dapat terhubung ke server.');
    } finally {
      setIsLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredTenants = useMemo(() => {
    const q = tenantSearch.trim().toLowerCase();
    return tenants.filter((t) => {
      if (tenantPlanFilter !== 'all' && t.plan !== tenantPlanFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.businessType.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q)
      );
    });
  }, [tenants, tenantSearch, tenantPlanFilter]);

  const filteredUsers = useMemo(
    () =>
      filterAdminUsers(usersList, {
        search: userSearch,
        role: userRoleFilter,
        status: userStatusFilter,
      }),
    [usersList, userSearch, userRoleFilter, userStatusFilter]
  );

  const filteredAuditLogs = useMemo(() => {
    if (auditFilter === 'all') return auditLogs;
    if (auditFilter === 'RESET_PASSWORD') {
      return auditLogs.filter((l) => l.action === 'RESET_PASSWORD');
    }
    return auditLogs.filter((l) => l.action === 'CREATE_TENANT' || l.action === 'CREATE_USER');
  }, [auditLogs, auditFilter]);

  const tenantsPagination = usePagination(filteredTenants, 10);
  const usersPagination = usePagination(filteredUsers, 10);
  const auditPagination = usePagination(filteredAuditLogs, 10);

  const metrics = useMemo(() => {
    const activeTenants = tenants.filter((t) => t.isActive).length;
    const totalMrrRp = tenants
      .filter((t) => t.isActive)
      .reduce((acc, t) => acc + t.monthlyFeeRp, 0);
    const totalActiveSessions = usersList.reduce((acc, u) => acc + u.activeSessionCount, 0);
    return {
      activeTenants,
      totalUsers: usersList.length,
      totalActiveSessions,
      totalMrrRp,
    };
  }, [tenants, usersList]);

  const handleResetPasswordSubmit = async (payload: {
    userId: number;
    newPassword: string;
    reason: ResetPasswordReason;
    note: string;
  }) => {
    const res = await authFetch(`/api/admin/users/${payload.userId}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        newPassword: payload.newPassword,
        reason: payload.reason,
        note: payload.note || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Gagal mereset password pengguna.');
    }
    await loadData();
    return { revokedSessionsCount: data.revokedSessionsCount ?? 0 };
  };

  const handleToggleUserStatus = async (target: AdminUserRow) => {
    setTogglingUserId(target.id);
    setActionFeedback(null);
    try {
      const nextStatus = !target.isActive;
      const res = await authFetch(`/api/admin/users/${target.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionFeedback(data.error || 'Gagal memperbarui status akun.');
        return;
      }
      setActionFeedback(
        nextStatus
          ? `Akun ${target.name} kembali diaktifkan.`
          : `Akun ${target.name} dinonaktifkan (${data.revokedSessionsCount ?? 0} sesi dicabut).`
      );
      await loadData();
    } finally {
      setTogglingUserId(null);
    }
  };

  const handleLogout = async () => {
    await logout();
    onNavigate('/login');
  };

  if (!user) return null;

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof Building2 }> = [
    { id: 'tenants', label: 'Tenant UMKM', icon: Building2 },
    { id: 'users', label: 'Pengguna', icon: Users },
    { id: 'create', label: 'Tambah Baru', icon: Plus },
    { id: 'audit', label: 'Audit Log', icon: History },
  ];

  const currentTabTitle = navItems.find((item) => item.id === activeTab)?.label ?? 'Panel Super Admin';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 pb-20 lg:pb-0">
      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
          <div className="flex h-16 items-center border-b border-slate-200 px-6">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              aria-label="KasirLaba"
              className="inline-flex items-center whitespace-nowrap"
            >
              <KasirLabaLogo size="md" />
            </button>
          </div>

          <nav aria-label="Navigasi Super Admin" className="flex-1 space-y-1 p-4">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id !== 'create') setPreselectedTenantId(null);
                    setActiveTab(item.id);
                  }}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-900 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="border-t border-slate-200 p-4 space-y-1">
            <div className="px-3 pb-2">
              <p className="text-sm font-semibold text-slate-900 truncate">{user.name}</p>
              <p className="text-xs text-slate-500 truncate">Super Admin · {user.email}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
            >
              <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
              Beranda SaaS
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/change-password')}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
            >
              <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
              Ubah Password
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 text-sm text-red-700 hover:bg-red-50 whitespace-nowrap"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              Keluar
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Bar */}
          <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-md">
            <div className="flex h-14 items-center justify-between gap-4 px-4 sm:px-6 lg:h-16 lg:px-8">
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <span className="inline-flex items-center lg:hidden">
                  <KasirLabaLogo size="sm" />
                </span>
                <span className="text-slate-300 lg:hidden" aria-hidden="true">/</span>
                <span className="hidden text-slate-500 lg:inline">Panel Super Admin</span>
                <span className="hidden text-slate-300 lg:inline" aria-hidden="true">/</span>
                <h1 className="truncate font-display text-base font-bold text-slate-950">
                  {currentTabTitle}
                </h1>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('/change-password')}
                  aria-label="Ubah Password"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 lg:hidden"
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  Password
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Keluar dari akun"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 lg:hidden"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Keluar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreselectedTenantId(null);
                    setActiveTab('create');
                  }}
                  className="hidden min-h-[42px] items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap lg:inline-flex"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Tenant / Pengguna Baru
                </button>
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {user.mustChangePassword && (
              <MustChangePasswordBanner
                userName={user.name}
                onNavigateChangePassword={() => onNavigate('/change-password')}
              />
            )}

            {loadError && (
              <div
                role="alert"
                className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
              >
                <span>{loadError}</span>
                <button
                  type="button"
                  onClick={() => void loadData()}
                  className="font-semibold underline whitespace-nowrap"
                >
                  Coba Lagi
                </button>
              </div>
            )}

            {actionFeedback && (
              <div className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-950">
                {actionFeedback}
              </div>
            )}

            {/* KPI Strip */}
            <section aria-label="Ringkasan Platform" className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                <p className="text-xs font-medium text-slate-500">Tenant Aktif</p>
                <p className="mt-2 font-mono text-2xl font-bold text-slate-950 tabular-nums">
                  {metrics.activeTenants}
                </p>
                <p className="mt-1 text-xs text-slate-500">dari {tenants.length} terdaftar</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                <p className="text-xs font-medium text-slate-500">Total Pengguna</p>
                <p className="mt-2 font-mono text-2xl font-bold text-slate-950 tabular-nums">
                  {metrics.totalUsers}
                </p>
                <p className="mt-1 text-xs text-slate-500">lintas semua peran</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                <p className="text-xs font-medium text-slate-500">Sesi Perangkat Aktif</p>
                <p className="mt-2 font-mono text-2xl font-bold text-slate-950 tabular-nums">
                  {metrics.totalActiveSessions}
                </p>
                <p className="mt-1 text-xs text-slate-500">token 180 hari aktif</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                <p className="text-xs font-medium text-slate-500">Langganan Bulanan</p>
                <p className="mt-2 font-mono text-xl font-bold text-emerald-800 tabular-nums sm:text-2xl">
                  {formatRupiah(metrics.totalMrrRp)}
                </p>
                <p className="mt-1 text-xs text-slate-500">estimasi MRR aktif</p>
              </div>
            </section>

            {/* TAB 1: TENANTS */}
            {activeTab === 'tenants' && (
              <section aria-label="Daftar Tenant UMKM" className="space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="relative flex-1 sm:max-w-sm">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={tenantSearch}
                      onChange={(e) => setTenantSearch(e.target.value)}
                      placeholder="Cari nama usaha atau kategori..."
                      aria-label="Cari tenant UMKM"
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                  </div>

                  <div className="inline-flex rounded-xl bg-slate-100 p-1">
                    {(
                      [
                        ['all', 'Semua'],
                        ['pro', 'Pro'],
                        ['starter', 'Starter'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setTenantPlanFilter(val)}
                        className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          tenantPlanFilter === val
                            ? 'bg-white text-slate-950 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {isLoading ? (
                  <div className="space-y-3">
                    {[1, 2].map((n) => (
                      <div key={n} className="h-20 animate-pulse rounded-2xl border border-slate-200 bg-white" />
                    ))}
                  </div>
                ) : filteredTenants.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
                    <p className="text-sm font-medium text-slate-700">Tidak ada tenant yang cocok.</p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('create')}
                      className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Tambah Tenant Baru
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                            <th className="px-5 py-3.5">Usaha / Tenant</th>
                            <th className="px-5 py-3.5">Paket & Biaya</th>
                            <th className="px-5 py-3.5 text-right">Target Bulanan</th>
                            <th className="px-5 py-3.5 text-right">Pengguna</th>
                            <th className="px-5 py-3.5">Status</th>
                            <th className="px-5 py-3.5 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {tenantsPagination.pageItems.map((t) => (
                            <tr key={t.id} className="hover:bg-slate-50/60">
                              <td className="px-5 py-4">
                                <p className="font-semibold text-slate-950">{t.name}</p>
                                <p className="text-xs text-slate-500">
                                  {t.businessType} · {t.slug}
                                </p>
                              </td>
                              <td className="px-5 py-4">
                                <p className="font-medium text-slate-900">{getPlanLabel(t.plan)}</p>
                                <p className="font-mono text-xs text-slate-500 tabular-nums">
                                  {formatRupiah(t.monthlyFeeRp)}/bln
                                </p>
                              </td>
                              <td className="px-5 py-4 text-right font-mono text-sm text-slate-800 tabular-nums">
                                {formatRupiah(t.monthlyRevenueTargetRp)}
                              </td>
                              <td className="px-5 py-4 text-right font-mono text-sm text-slate-800 tabular-nums">
                                {t.userCount ?? 0} akun
                              </td>
                              <td className="px-5 py-4 text-xs font-semibold">
                                <span className={t.isActive ? 'text-emerald-700' : 'text-slate-500'}>
                                  {t.isActive ? 'Aktif' : 'Nonaktif'}
                                </span>
                              </td>
                              <td className="px-5 py-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreselectedTenantId(t.id);
                                    setActiveTab('create');
                                  }}
                                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                                >
                                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                  Tambah Akun
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Cards */}
                    <div className="space-y-3 md:hidden">
                      {tenantsPagination.pageItems.map((t) => (
                        <article
                          key={t.id}
                          className="rounded-2xl border border-slate-200 bg-white p-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h3 className="font-bold text-slate-950">{t.name}</h3>
                              <p className="text-xs text-slate-500">
                                {t.businessType} · {getPlanLabel(t.plan)}
                              </p>
                            </div>
                            <span
                              className={`text-xs font-semibold ${
                                t.isActive ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {t.isActive ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
                            <span className="font-mono tabular-nums">
                              Biaya: {formatRupiah(t.monthlyFeeRp)}/bln
                            </span>
                            <span className="font-mono tabular-nums">
                              {t.userCount ?? 0} akun
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setPreselectedTenantId(t.id);
                              setActiveTab('create');
                            }}
                            className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            Tambah Pengguna di {t.name}
                          </button>
                        </article>
                      ))}
                    </div>

                    <PaginationBar
                      currentPage={tenantsPagination.currentPage}
                      totalPages={tenantsPagination.totalPages}
                      totalItems={tenantsPagination.totalItems}
                      startItem={tenantsPagination.startItem}
                      endItem={tenantsPagination.endItem}
                      pageSize={tenantsPagination.pageSize}
                      onPageChange={tenantsPagination.setPage}
                      onPageSizeChange={tenantsPagination.setPageSize}
                      pageSizeOptions={[5, 10, 20, 50]}
                      itemLabel="tenant"
                      standalone
                    />
                  </>
                )}
              </section>
            )}

            {/* TAB 2: ALL USERS CROSS-TENANT */}
            {activeTab === 'users' && (
              <section aria-label="Daftar Seluruh Pengguna" className="space-y-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="relative flex-1 lg:max-w-sm">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Cari nama, email, atau tenant..."
                      aria-label="Cari pengguna lintas tenant"
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter peran pengguna"
                      value={userRoleFilter}
                      onChange={(e) => setUserRoleFilter(e.target.value as 'all' | UserRole)}
                      className="min-h-[44px] rounded-xl border border-slate-300 bg-white pl-3.5 pr-8 text-sm text-slate-800 focus:border-emerald-700 focus:outline-none"
                    >
                      <option value="all">Semua Peran</option>
                      <option value="super_admin">Super Admin</option>
                      <option value="owner">Owner UMKM</option>
                      <option value="cashier">Kasir</option>
                    </select>

                    <select
                      aria-label="Filter status pengguna"
                      value={userStatusFilter}
                      onChange={(e) =>
                        setUserStatusFilter(
                          e.target.value as 'all' | 'active' | 'inactive' | 'must_change'
                        )
                      }
                      className="min-h-[44px] rounded-xl border border-slate-300 bg-white pl-3.5 pr-8 text-sm text-slate-800 focus:border-emerald-700 focus:outline-none"
                    >
                      <option value="all">Semua Status</option>
                      <option value="active">Aktif</option>
                      <option value="inactive">Nonaktif</option>
                      <option value="must_change">Wajib Ganti Password</option>
                    </select>
                  </div>
                </div>

                {filteredUsers.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
                    Tidak ada pengguna yang cocok dengan filter saat ini.
                  </div>
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                            <th className="px-5 py-3.5">Pengguna</th>
                            <th className="px-5 py-3.5">Peran & Tenant</th>
                            <th className="px-5 py-3.5">Status Akun</th>
                            <th className="px-5 py-3.5 text-right">Sesi Aktif</th>
                            <th className="px-5 py-3.5 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {usersPagination.pageItems.map((u) => (
                            <tr key={u.id} className="hover:bg-slate-50/60">
                              <td className="px-5 py-4">
                                <p className="font-semibold text-slate-950">{u.name}</p>
                                <p className="font-mono text-xs text-slate-500">{u.email}</p>
                              </td>
                              <td className="px-5 py-4">
                                <p className="font-medium text-slate-900">{getRoleLabel(u.role)}</p>
                                <p className="text-xs text-slate-500">
                                  {u.tenantName || 'Platform KasirLaba'}
                                </p>
                              </td>
                              <td className="px-5 py-4 text-xs">
                                <p className={u.isActive ? 'font-semibold text-emerald-700' : 'font-semibold text-red-700'}>
                                  {u.isActive ? 'Aktif' : 'Nonaktif'}
                                </p>
                                {u.mustChangePassword && (
                                  <p className="mt-0.5 font-medium text-amber-700">
                                    Wajib Ganti Password
                                  </p>
                                )}
                              </td>
                              <td className="px-5 py-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                                {u.activeSessionCount} perangkat
                              </td>
                              <td className="px-5 py-4 text-right">
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setResetTarget(u)}
                                    aria-label={`Reset Password ${u.name}`}
                                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50/70 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
                                  >
                                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                    Reset Password
                                  </button>
                                  {u.id !== user.id && (
                                    <button
                                      type="button"
                                      disabled={togglingUserId === u.id}
                                      onClick={() => void handleToggleUserStatus(u)}
                                      aria-label={`${u.isActive ? 'Nonaktifkan' : 'Aktifkan'} ${u.name}`}
                                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                                    >
                                      {u.isActive ? (
                                        <>
                                          <UserMinus className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                                          Nonaktifkan
                                        </>
                                      ) : (
                                        <>
                                          <UserCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                                          Aktifkan
                                        </>
                                      )}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Cards */}
                    <div className="space-y-3 md:hidden">
                      {usersPagination.pageItems.map((u) => (
                        <article
                          key={u.id}
                          className="rounded-2xl border border-slate-200 bg-white p-4"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="font-bold text-slate-950 truncate">{u.name}</h3>
                              <p className="font-mono text-xs text-slate-500 truncate">{u.email}</p>
                            </div>
                            <span
                              className={`shrink-0 text-xs font-semibold ${
                                u.isActive ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {u.isActive ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </div>
                          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                            <span>{getRoleLabel(u.role)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{u.tenantName || 'Platform KasirLaba'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{u.activeSessionCount} sesi</span>
                          </div>
                          {u.mustChangePassword && (
                            <p className="mt-1.5 text-xs font-semibold text-amber-700">
                              Wajib Ganti Password saat login berikutnya
                            </p>
                          )}
                          <div className="mt-3.5 flex gap-2 border-t border-slate-100 pt-3">
                            <button
                              type="button"
                              onClick={() => setResetTarget(u)}
                              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50/70 px-3 text-xs font-semibold text-amber-900"
                            >
                              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                              Reset Password
                            </button>
                            {u.id !== user.id && (
                              <button
                                type="button"
                                disabled={togglingUserId === u.id}
                                onClick={() => void handleToggleUserStatus(u)}
                                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-3.5 text-xs font-medium text-slate-700"
                              >
                                {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                              </button>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>

                    <PaginationBar
                      currentPage={usersPagination.currentPage}
                      totalPages={usersPagination.totalPages}
                      totalItems={usersPagination.totalItems}
                      startItem={usersPagination.startItem}
                      endItem={usersPagination.endItem}
                      pageSize={usersPagination.pageSize}
                      onPageChange={usersPagination.setPage}
                      onPageSizeChange={usersPagination.setPageSize}
                      pageSizeOptions={[5, 10, 20, 50]}
                      itemLabel="pengguna"
                      standalone
                    />
                  </>
                )}
              </section>
            )}

            {/* TAB 3: CREATE TENANT / USER */}
            {activeTab === 'create' && (
              <CreateTenantUserForm
                tenants={tenants}
                initialTenantId={preselectedTenantId}
                authFetch={authFetch}
                onCreated={loadData}
              />
            )}

            {/* TAB 4: AUDIT LOG */}
            {activeTab === 'audit' && (
              <section aria-label="Audit Log Super Admin" className="space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2 text-sm text-slate-600">
                    <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    <span>Rekam jejak pembuatan tenant, penambahan akun, dan reset password.</span>
                  </div>

                  <div className="inline-flex rounded-xl bg-slate-100 p-1">
                    {(
                      [
                        ['all', 'Semua'],
                        ['RESET_PASSWORD', 'Reset Password'],
                        ['CREATE', 'Buat Akun / Tenant'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setAuditFilter(val)}
                        className={`min-h-[38px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                          auditFilter === val
                            ? 'bg-white text-slate-950 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredAuditLogs.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
                    Belum ada catatan audit pada kategori ini.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                            <th className="px-5 py-3.5">Waktu</th>
                            <th className="px-5 py-3.5">Aksi</th>
                            <th className="px-5 py-3.5">Target Pengguna / Tenant</th>
                            <th className="px-5 py-3.5">Alasan</th>
                            <th className="px-5 py-3.5">Pelaku & Detail</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {auditPagination.pageItems.map((log) => (
                            <tr key={log.id} className="hover:bg-slate-50/60">
                              <td className="px-5 py-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                                {formatDateTimeId(log.createdAt)}
                              </td>
                              <td className="px-5 py-4 font-semibold text-slate-900 whitespace-nowrap">
                                {formatAuditActionLabel(log.action)}
                              </td>
                              <td className="px-5 py-4">
                                <p className="font-medium text-slate-900">
                                  {log.targetUserName || log.targetTenantName || '-'}
                                </p>
                                <p className="text-xs text-slate-500">
                                  {[log.targetUserEmail, log.targetTenantName].filter(Boolean).join(' · ') || '-'}
                                </p>
                              </td>
                              <td className="px-5 py-4 text-xs font-medium text-slate-800">
                                {log.reason}
                              </td>
                              <td className="px-5 py-4 text-xs text-slate-600">
                                <p className="font-medium text-slate-800">{log.adminName}</p>
                                <p className="mt-0.5 text-slate-500">
                                  {parseAuditMetadataSummary(log.metadata)}
                                </p>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <PaginationBar
                      currentPage={auditPagination.currentPage}
                      totalPages={auditPagination.totalPages}
                      totalItems={auditPagination.totalItems}
                      startItem={auditPagination.startItem}
                      endItem={auditPagination.endItem}
                      pageSize={auditPagination.pageSize}
                      onPageChange={auditPagination.setPage}
                      onPageSizeChange={auditPagination.setPageSize}
                      pageSizeOptions={[5, 10, 20, 50]}
                      itemLabel="log"
                    />
                  </div>
                )}
              </section>
            )}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Tab Bar (Within 15% sticky height cap) */}
      <nav
        aria-label="Navigasi Bawah Super Admin"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden"
      >
        <div className="grid h-16 grid-cols-4 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id !== 'create') setPreselectedTenantId(null);
                  setActiveTab(item.id);
                }}
                className={`flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                  isActive ? 'text-emerald-800 font-semibold' : 'text-slate-500'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {resetTarget && (
        <ResetPasswordModal
          targetUser={resetTarget}
          onClose={() => setResetTarget(null)}
          onSubmitReset={handleResetPasswordSubmit}
        />
      )}
    </div>
  );
}
