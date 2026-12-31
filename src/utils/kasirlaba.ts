import type { AdminUserRow, TenantPlan, UserRole } from '../types/kasirlaba.ts';

export const REFRESH_TOKEN_DAYS = 180;
export const ACCESS_TOKEN_MINUTES = 15;

export const PLAN_MONTHLY_FEE_RP: Record<TenantPlan, number> = {
  starter: 99000,
  pro: 249000,
};

/**
 * Format integer Rupiah (BIGINT-safe) without floating point rounding errors.
 */
export function formatRupiah(amount: number | bigint | null | undefined): string {
  if (amount === null || amount === undefined) return 'Rp 0';
  const raw = typeof amount === 'bigint' ? amount : Math.trunc(amount);
  const isNegative = raw < 0;
  const digits = (isNegative ? -raw : raw).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${isNegative ? '-Rp ' : 'Rp '}${grouped}`;
}

/**
 * Parse a user-entered Rupiah string (e.g. "Rp 45.000.000" or "250000") into a safe integer.
 */
export function parseRupiahInput(input: string): number {
  const digits = input.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  if (!Number.isSafeInteger(parsed)) {
    return Number.MAX_SAFE_INTEGER;
  }
  return parsed;
}

/**
 * Create a clean URL-safe tenant slug from an UMKM business name.
 */
export function slugifyTenantName(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return base || 'tenant-umkm';
}

export interface PasswordStrengthResult {
  valid: boolean;
  hasMinLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
  errors: string[];
}

export function validatePasswordStrength(password: string): PasswordStrengthResult {
  const hasMinLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);

  const errors: string[] = [];
  if (!hasMinLength) errors.push('Minimal 8 karakter');
  if (!hasUppercase) errors.push('Minimal 1 huruf besar (A-Z)');
  if (!hasLowercase) errors.push('Minimal 1 huruf kecil (a-z)');
  if (!hasNumber) errors.push('Minimal 1 angka (0-9)');

  return {
    valid: errors.length === 0,
    hasMinLength,
    hasUppercase,
    hasLowercase,
    hasNumber,
    errors,
  };
}

/**
 * Generate a readable, strong temporary password guaranteed to pass validatePasswordStrength.
 */
export function generateTempPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%';
  const all = upper + lower + digits + symbols;

  const targetLen = Math.max(10, length);
  const chars: string[] = [
    upper[randomIndex(upper.length)],
    lower[randomIndex(lower.length)],
    digits[randomIndex(digits.length)],
    symbols[randomIndex(symbols.length)],
  ];

  while (chars.length < targetLen) {
    chars.push(all[randomIndex(all.length)]);
  }

  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

function randomIndex(max: number): number {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return arr[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/**
 * Compute sliding refresh token expiry (default 180 days from reference time).
 */
export function calculateSessionExpiry(fromDate: Date = new Date(), days: number = REFRESH_TOKEN_DAYS): Date {
  return new Date(fromDate.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * Determine target dashboard route for a given user role.
 */
export function getDashboardPathForRole(role: UserRole): string {
  return role === 'super_admin' ? '/admin' : '/dashboard';
}

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'owner':
      return 'Owner UMKM';
    case 'cashier':
      return 'Kasir';
    default:
      return role;
  }
}

export function getPlanLabel(plan: TenantPlan | null | undefined): string {
  if (plan === 'pro') return 'UMKM Pro';
  if (plan === 'starter') return 'UMKM Starter';
  return 'Platform';
}

export function formatDateTimeId(isoString: string | null | undefined): string {
  if (!isoString) return 'Belum pernah';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function filterAdminUsers(
  usersList: AdminUserRow[],
  options: {
    search: string;
    role: 'all' | UserRole;
    status: 'all' | 'active' | 'inactive' | 'must_change';
  }
): AdminUserRow[] {
  const q = options.search.trim().toLowerCase();
  return usersList.filter((u) => {
    if (options.role !== 'all' && u.role !== options.role) return false;
    if (options.status === 'active' && !u.isActive) return false;
    if (options.status === 'inactive' && u.isActive) return false;
    if (options.status === 'must_change' && !u.mustChangePassword) return false;
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.tenantName ? u.tenantName.toLowerCase().includes(q) : false)
    );
  });
}

export function parseUserAgentDevice(userAgent: string | undefined): string {
  if (!userAgent) return 'Perangkat Web';
  const ua = userAgent.toLowerCase();
  let os = 'Desktop';
  if (ua.includes('iphone') || ua.includes('ipad')) os = 'iOS';
  else if (ua.includes('android')) os = 'Android';
  else if (ua.includes('mac os')) os = 'macOS';
  else if (ua.includes('windows')) os = 'Windows';
  else if (ua.includes('linux')) os = 'Linux';

  let browser = 'Browser';
  if (ua.includes('edg/')) browser = 'Edge';
  else if (ua.includes('chrome/')) browser = 'Chrome';
  else if (ua.includes('firefox/')) browser = 'Firefox';
  else if (ua.includes('safari/') && !ua.includes('chrome/')) browser = 'Safari';

  return `${browser} di ${os}`;
}
