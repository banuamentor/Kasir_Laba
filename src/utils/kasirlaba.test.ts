import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSessionExpiry,
  filterAdminUsers,
  formatRupiah,
  generateTempPassword,
  getDashboardPathForRole,
  parseRupiahInput,
  parseUserAgentDevice,
  slugifyTenantName,
  validatePasswordStrength,
} from './kasirlaba';
import type { AdminUserRow } from '../types/kasirlaba';

test('formatRupiah handles BIGINT and large values without rounding drift', () => {
  assert.equal(formatRupiah(0), 'Rp 0');
  assert.equal(formatRupiah(99000), 'Rp 99.000');
  assert.equal(formatRupiah(249000), 'Rp 249.000');
  assert.equal(formatRupiah(45000000), 'Rp 45.000.000');
  assert.equal(formatRupiah(9007199254740991n), 'Rp 9.007.199.254.740.991');
  assert.equal(formatRupiah(-150000), '-Rp 150.000');
});

test('parseRupiahInput extracts exact integer values', () => {
  assert.equal(parseRupiahInput('Rp 45.000.000'), 45000000);
  assert.equal(parseRupiahInput('249000'), 249000);
  assert.equal(parseRupiahInput(''), 0);
});

test('slugifyTenantName produces clean URL-safe slugs', () => {
  assert.equal(slugifyTenantName('Kopi Kita Nusantara!'), 'kopi-kita-nusantara');
  assert.equal(slugifyTenantName('  Warung   Ibu Sari 99  '), 'warung-ibu-sari-99');
  assert.equal(slugifyTenantName('***'), 'tenant-umkm');
});

test('validatePasswordStrength enforces minimum security rules', () => {
  assert.equal(validatePasswordStrength('weak').valid, false);
  assert.equal(validatePasswordStrength('alllower123').valid, false);
  assert.equal(validatePasswordStrength('ALLUPPER123').valid, false);
  assert.equal(validatePasswordStrength('NoNumbersHere').valid, false);
  assert.equal(validatePasswordStrength('Owner123!').valid, true);
});

test('generateTempPassword always generates a valid strong password', () => {
  for (let i = 0; i < 10; i++) {
    const pwd = generateTempPassword(12);
    assert.equal(pwd.length, 12);
    assert.equal(validatePasswordStrength(pwd).valid, true);
  }
});

test('calculateSessionExpiry computes exact 180-day sliding window', () => {
  const base = new Date('2026-01-01T00:00:00.000Z');
  const exp = calculateSessionExpiry(base, 180);
  const diffDays = Math.round((exp.getTime() - base.getTime()) / (24 * 60 * 60 * 1000));
  assert.equal(diffDays, 180);
});

test('getDashboardPathForRole routes super_admin and tenant roles accurately', () => {
  assert.equal(getDashboardPathForRole('super_admin'), '/admin');
  assert.equal(getDashboardPathForRole('owner'), '/dashboard');
  assert.equal(getDashboardPathForRole('cashier'), '/dashboard');
});

test('filterAdminUsers filters by search, role, and status', () => {
  const sample: AdminUserRow[] = [
    {
      id: 1,
      name: 'Admin Utama',
      email: 'admin@kasirlaba.id',
      role: 'super_admin',
      mustChangePassword: false,
      tenantId: null,
      tenantName: null,
      createdBy: null,
      createdByName: null,
      isActive: true,
      activeSessionCount: 1,
      lastLoginAt: null,
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 2,
      name: 'Budi Owner',
      email: 'owner@kopikita.id',
      role: 'owner',
      mustChangePassword: true,
      tenantId: 1,
      tenantName: 'Kopi Kita Nusantara',
      createdBy: 1,
      createdByName: 'Admin Utama',
      isActive: true,
      activeSessionCount: 2,
      lastLoginAt: null,
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 3,
      name: 'Rina Kasir',
      email: 'kasir@kopikita.id',
      role: 'cashier',
      mustChangePassword: false,
      tenantId: 1,
      tenantName: 'Kopi Kita Nusantara',
      createdBy: 1,
      createdByName: 'Admin Utama',
      isActive: false,
      activeSessionCount: 0,
      lastLoginAt: null,
      createdAt: '2026-01-01T00:00:00Z',
    },
  ];

  assert.equal(filterAdminUsers(sample, { search: 'kopi', role: 'all', status: 'all' }).length, 2);
  assert.equal(filterAdminUsers(sample, { search: '', role: 'owner', status: 'all' }).length, 1);
  assert.equal(filterAdminUsers(sample, { search: '', role: 'all', status: 'must_change' })[0].id, 2);
  assert.equal(filterAdminUsers(sample, { search: '', role: 'all', status: 'inactive' })[0].id, 3);
});

test('parseUserAgentDevice detects readable device summary', () => {
  assert.equal(
    parseUserAgentDevice('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36'),
    'Chrome di Android'
  );
  assert.equal(parseUserAgentDevice(undefined), 'Perangkat Web');
});
