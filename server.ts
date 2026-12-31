import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { closeDatabase } from './src/db/index.ts';
import { ensureSeedData } from './src/db/seed.ts';
import {
  changeOwnPassword,
  createSessionAndTouchLogin,
  createTenantAndOwnerAsAdmin,
  createUserAsAdmin,
  findUserRecordByEmail,
  findUserRecordById,
  findValidSessionByRefreshHash,
  getTenantOverview,
  linkFirebaseUidToUser,
  listAdminAuditLogs,
  listAllTenantsWithStats,
  listAllUsersWithStats,
  resetUserPasswordAsAdmin,
  revokeSessionByHash,
  revokeSessionById,
  rotateSessionRefreshToken,
  toggleUserStatusAsAdmin,
} from './src/db/repository.ts';
import {
  REFRESH_COOKIE_NAME,
  REFRESH_WINDOW_DAYS,
  clearRefreshTokenCookie,
  generateOpaqueRefreshToken,
  hasValidCsrfCheck,
  hashRefreshToken,
  setRefreshTokenCookie,
  signAccessToken,
  verifyAccessToken,
} from './src/server/auth-service.ts';
import {
  ProductPricingValidationError,
  createCashierForOwnerTenant,
  createMarketingChannelForTenant,
  createPosTransaction,
  createProductForTenant,
  deleteMarketingChannelForTenant,
  deleteTransactionWithAudit,
  listCashiersForOwnerTenant,
  listMarketingChannelsForTenant,
  listProductHppHistory,
  listProductsForTenant,
  listTransactionAuditLogsForTenant,
  listTransactionsForTenant,
  resetCashierPasswordForOwnerTenant,
  toggleCashierStatusForOwnerTenant,
  updateMarketingChannelForTenant,
  updateProductDetailsForTenant,
  updateProductHppWithHistory,
  updateTransactionWithAudit,
} from './src/db/pos-repository.ts';
import {
  copyRecurringExpensesFromPreviousMonth,
  createExpenseForTenant,
  createManualLogTransaction,
  deleteExpenseForTenant,
  listExpensesForTenant,
  resolveHistoricalHppForTenant,
  updateExpenseForTenant,
} from './src/db/bookkeeping-repository.ts';
import {
  createFormalInvoiceForTenant,
  deleteFormalInvoiceForTenant,
  getCashierShiftSummary,
  getOwnerAnalyticsReport,
  listInvoicesForTenant,
  updateFormalInvoiceForTenant,
  updateTenantBusinessProfile,
} from './src/db/analytics-repository.ts';
import { OPEX_CATEGORIES } from './src/utils/bookkeeping.ts';
import {
  requireAuth,
  requireOwner,
  requireSuperAdmin,
  requireTenantMember,
} from './src/middleware/auth.ts';
import type { AuthenticatedRequest } from './src/middleware/auth.ts';
import {
  PLAN_MONTHLY_FEE_RP,
  calculateSessionExpiry,
  parseUserAgentDevice,
  slugifyTenantName,
  validatePasswordStrength,
} from './src/utils/kasirlaba.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, 'dist');
const hasBuiltDist = fs.existsSync(path.join(distDir, 'index.html'));
const rawPort = process.env.PORT?.trim();
const PORT: number | string = rawPort
  ? /^\d+$/.test(rawPort)
    ? Number(rawPort)
    : rawPort
  : 3000;
const isDevRuntime =
  process.env.npm_lifecycle_event === 'dev' || process.env.DISABLE_HMR === 'true';
const isProduction =
  process.env.NODE_ENV === 'production' || (hasBuiltDist && !isDevRuntime);

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Baseline security headers (compatible with AI Studio iframe embedding)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Prevent browser/SW/proxy caching of authenticated API responses
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  next();
});

// Lightweight Cloud Run health & public runtime configuration routes (no DB seed probe required)
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'kasirlaba',
    storage: 'cloud_sql_postgresql',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/public/config', (_req, res) => {
  const showDemoAccounts =
    process.env.SHOW_DEMO_ACCOUNTS !== 'false' &&
    process.env.VITE_SHOW_DEMO_ACCOUNTS !== 'false';
  res.json({
    showDemoAccounts,
    cloudRunStateless: true,
  });
});

// Ensure idempotent seed data exists lazily on first data/auth API hit
app.use('/api', async (_req, res, next) => {
  try {
    await ensureSeedData();
    next();
  } catch (error) {
    console.error('Lazy seed error:', error);
    res.status(500).json({ error: 'Database sedang tidak tersedia. Silakan coba beberapa saat lagi.' });
  }
});

// ========================
// AUTH ROUTES
// ========================

const loginSchema = z.object({
  email: z.string().email('Format email tidak valid.'),
  password: z.string().min(1, 'Password wajib diisi.'),
});

app.post('/api/auth/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Input login tidak valid.' });
    return;
  }

  try {
    const found = await findUserRecordByEmail(parsed.data.email);
    if (!found) {
      res.status(401).json({ error: 'Email atau password tidak sesuai.' });
      return;
    }

    const passwordMatches = await bcrypt.compare(parsed.data.password, found.record.passwordHash);
    if (!passwordMatches) {
      res.status(401).json({ error: 'Email atau password tidak sesuai.' });
      return;
    }

    if (!found.record.isActive) {
      res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan. Hubungi Super Admin KasirLaba.' });
      return;
    }

    if (found.tenant && !found.tenant.isActive) {
      res.status(403).json({ error: 'Akun usaha (tenant) sedang nonaktif.' });
      return;
    }

    const rawRefreshToken = generateOpaqueRefreshToken();
    const refreshTokenHash = hashRefreshToken(rawRefreshToken);
    const expiresAt = calculateSessionExpiry(new Date(), REFRESH_WINDOW_DAYS);
    const deviceInfo = parseUserAgentDevice(req.headers['user-agent']);

    const session = await createSessionAndTouchLogin(
      found.record.id,
      refreshTokenHash,
      deviceInfo,
      expiresAt
    );

    const accessToken = signAccessToken({
      sub: found.record.id,
      sid: session.id,
      role: found.authUser.role,
      tenantId: found.authUser.tenantId,
    });

    setRefreshTokenCookie(req, res, rawRefreshToken, expiresAt);

    res.json({
      accessToken,
      user: {
        ...found.authUser,
        lastLoginAt: new Date().toISOString(),
      },
      sessionExpiresAt: expiresAt.toISOString(),
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Gagal memproses login. Silakan coba lagi.' });
  }
});

// Optional secondary Google Sign-In via Firebase ID Token (matches registered account by email)
const firebaseLoginSchema = z.object({
  idToken: z.string().min(10),
});

app.post('/api/auth/firebase', async (req, res) => {
  const parsed = firebaseLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Token Google tidak valid.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(parsed.data.idToken);
    if (!decoded.email) {
      res.status(400).json({ error: 'Akun Google tidak memiliki alamat email terverifikasi.' });
      return;
    }

    const found = await findUserRecordByEmail(decoded.email);
    if (!found) {
      res.status(404).json({
        error: 'Email Google ini belum terdaftar di KasirLaba. Minta Super Admin mendaftarkan akun Anda terlebih dahulu.',
      });
      return;
    }

    if (!found.record.isActive) {
      res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan.' });
      return;
    }

    if (found.tenant && !found.tenant.isActive) {
      res.status(403).json({ error: 'Akun usaha (tenant) sedang nonaktif.' });
      return;
    }

    if (!found.record.firebaseUid) {
      await linkFirebaseUidToUser(found.record.id, decoded.uid);
    }

    const rawRefreshToken = generateOpaqueRefreshToken();
    const refreshTokenHash = hashRefreshToken(rawRefreshToken);
    const expiresAt = calculateSessionExpiry(new Date(), REFRESH_WINDOW_DAYS);
    const deviceInfo = parseUserAgentDevice(req.headers['user-agent']);

    const session = await createSessionAndTouchLogin(
      found.record.id,
      refreshTokenHash,
      deviceInfo,
      expiresAt
    );

    const accessToken = signAccessToken({
      sub: found.record.id,
      sid: session.id,
      role: found.authUser.role,
      tenantId: found.authUser.tenantId,
    });

    setRefreshTokenCookie(req, res, rawRefreshToken, expiresAt);

    res.json({
      accessToken,
      user: {
        ...found.authUser,
        lastLoginAt: new Date().toISOString(),
      },
      sessionExpiresAt: expiresAt.toISOString(),
    });
  } catch (error) {
    console.error('Firebase auth error:', error);
    res.status(401).json({ error: 'Verifikasi Google Sign-In gagal.' });
  }
});

// Persistent login sliding token refresh (180-day sliding rotation)
app.post('/api/auth/refresh', async (req, res) => {
  if (!hasValidCsrfCheck(req)) {
    res.status(403).json({ error: 'Permintaan tidak diizinkan.' });
    return;
  }

  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!rawToken || typeof rawToken !== 'string') {
    res.status(200).json({ authenticated: false, accessToken: null, user: null });
    return;
  }

  try {
    const tokenHash = hashRefreshToken(rawToken);
    const valid = await findValidSessionByRefreshHash(tokenHash);
    if (!valid || !valid.record.isActive || (valid.tenant && !valid.tenant.isActive)) {
      clearRefreshTokenCookie(req, res);
      res.status(200).json({ authenticated: false, accessToken: null, user: null });
      return;
    }

    // Rotate refresh token + slide expiry forward by 180 days
    const nextRawToken = generateOpaqueRefreshToken();
    const nextTokenHash = hashRefreshToken(nextRawToken);
    const nextExpiresAt = calculateSessionExpiry(new Date(), REFRESH_WINDOW_DAYS);
    const deviceInfo = parseUserAgentDevice(req.headers['user-agent']);

    await rotateSessionRefreshToken(valid.session.id, nextTokenHash, nextExpiresAt, deviceInfo);

    const accessToken = signAccessToken({
      sub: valid.record.id,
      sid: valid.session.id,
      role: valid.authUser.role,
      tenantId: valid.authUser.tenantId,
    });

    setRefreshTokenCookie(req, res, nextRawToken, nextExpiresAt);

    res.json({
      authenticated: true,
      accessToken,
      user: valid.authUser,
      sessionExpiresAt: nextExpiresAt.toISOString(),
    });
  } catch (error) {
    console.error('Refresh error:', error);
    res.status(500).json({ error: 'Gagal memperpanjang sesi login.' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  if (!hasValidCsrfCheck(req)) {
    res.status(403).json({ error: 'Permintaan tidak diizinkan.' });
    return;
  }

  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  const authHeader = req.headers.authorization;
  try {
    if (rawToken && typeof rawToken === 'string') {
      await revokeSessionByHash(hashRefreshToken(rawToken));
    }
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const payload = verifyAccessToken(authHeader.slice('Bearer '.length).trim());
      if (payload) {
        await revokeSessionById(payload.sid, payload.sub);
      }
    }
  } catch (error) {
    console.error('Logout revoke error:', error);
  } finally {
    clearRefreshTokenCookie(req, res);
  }

  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.authUser });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Password saat ini wajib diisi.'),
  newPassword: z.string().min(8, 'Password baru minimal 8 karakter.'),
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Input tidak valid.' });
    return;
  }

  const strength = validatePasswordStrength(parsed.data.newPassword);
  if (!strength.valid) {
    res.status(400).json({ error: `Password baru belum memenuhi syarat: ${strength.errors.join(', ')}.` });
    return;
  }

  if (parsed.data.currentPassword === parsed.data.newPassword) {
    res.status(400).json({ error: 'Password baru harus berbeda dari password saat ini.' });
    return;
  }

  try {
    const userId = req.authUser!.id;
    const found = await findUserRecordById(userId);
    if (!found) {
      res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
      return;
    }

    const matches = await bcrypt.compare(parsed.data.currentPassword, found.record.passwordHash);
    if (!matches) {
      res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
      return;
    }

    const nextHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await changeOwnPassword(userId, req.sessionId!, nextHash);

    res.json({
      ok: true,
      user: {
        ...found.authUser,
        mustChangePassword: false,
      },
    });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Gagal mengubah password. Silakan coba lagi.' });
  }
});

// ========================
// SUPER ADMIN ROUTES
// ========================

app.get('/api/admin/overview', requireAuth, requireSuperAdmin, async (_req, res) => {
  try {
    const [tenantsList, usersList, auditLogs] = await Promise.all([
      listAllTenantsWithStats(),
      listAllUsersWithStats(),
      listAdminAuditLogs(),
    ]);
    res.json({
      tenants: tenantsList,
      users: usersList,
      auditLogs,
    });
  } catch (error) {
    console.error('Admin overview error:', error);
    res.status(500).json({ error: 'Gagal memuat data Panel Super Admin.' });
  }
});

const createTenantSchema = z.object({
  tenantName: z.string().trim().min(2, 'Nama usaha minimal 2 karakter.').max(120),
  businessType: z.string().trim().min(2, 'Jenis usaha wajib diisi.').max(80),
  plan: z.enum(['starter', 'pro']),
  monthlyRevenueTargetRp: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
  phone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(240).optional(),
  ownerName: z.string().trim().min(2, 'Nama owner minimal 2 karakter.').max(100),
  ownerEmail: z.string().trim().email('Format email owner tidak valid.'),
  ownerPassword: z.string().min(8, 'Password awal minimal 8 karakter.'),
});

app.post('/api/admin/tenants', requireAuth, requireSuperAdmin, async (req: AuthenticatedRequest, res) => {
  const parsed = createTenantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data tenant tidak valid.' });
    return;
  }

  const strength = validatePasswordStrength(parsed.data.ownerPassword);
  if (!strength.valid) {
    res.status(400).json({ error: `Password awal belum memenuhi syarat: ${strength.errors.join(', ')}.` });
    return;
  }

  try {
    const ownerPasswordHash = await bcrypt.hash(parsed.data.ownerPassword, 10);
    const slugBase = slugifyTenantName(parsed.data.tenantName);
    const uniqueSuffix = Math.floor(100 + Math.random() * 900);
    const slug = `${slugBase}-${uniqueSuffix}`;
    const monthlyFeeRp = PLAN_MONTHLY_FEE_RP[parsed.data.plan];

    const created = await createTenantAndOwnerAsAdmin({
      adminId: req.authUser!.id,
      tenantName: parsed.data.tenantName,
      slug,
      businessType: parsed.data.businessType,
      plan: parsed.data.plan,
      monthlyFeeRp,
      monthlyRevenueTargetRp: parsed.data.monthlyRevenueTargetRp,
      phone: parsed.data.phone,
      address: parsed.data.address,
      ownerName: parsed.data.ownerName,
      ownerEmail: parsed.data.ownerEmail,
      ownerPasswordHash,
    });

    res.status(201).json({
      tenant: {
        id: created.tenant.id,
        name: created.tenant.name,
        slug: created.tenant.slug,
        plan: created.tenant.plan,
        monthlyFeeRp: Number(created.tenant.monthlyFeeRp),
      },
      owner: {
        id: created.owner.id,
        name: created.owner.name,
        email: created.owner.email,
        role: created.owner.role,
        mustChangePassword: created.owner.mustChangePassword,
      },
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'CONFLICT_DUPLICATE') {
      res.status(409).json({ error: 'Email owner atau slug tenant sudah terdaftar.' });
      return;
    }
    console.error('Create tenant error:', error);
    res.status(500).json({ error: 'Gagal membuat tenant baru.' });
  }
});

const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Nama pengguna minimal 2 karakter.').max(100),
  email: z.string().trim().email('Format email tidak valid.'),
  password: z.string().min(8, 'Password awal minimal 8 karakter.'),
  role: z.enum(['owner', 'cashier']),
  tenantId: z.number().int().positive('Tenant usaha wajib dipilih.'),
});

app.post('/api/admin/users', requireAuth, requireSuperAdmin, async (req: AuthenticatedRequest, res) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data pengguna tidak valid.' });
    return;
  }

  const strength = validatePasswordStrength(parsed.data.password);
  if (!strength.valid) {
    res.status(400).json({ error: `Password awal belum memenuhi syarat: ${strength.errors.join(', ')}.` });
    return;
  }

  try {
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const created = await createUserAsAdmin({
      adminId: req.authUser!.id,
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
      role: parsed.data.role,
      tenantId: parsed.data.tenantId,
    });

    res.status(201).json({
      user: {
        id: created.user.id,
        name: created.user.name,
        email: created.user.email,
        role: created.user.role,
        tenantId: created.user.tenantId,
        tenantName: created.tenant.name,
        mustChangePassword: created.user.mustChangePassword,
      },
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'TENANT_NOT_FOUND') {
      res.status(404).json({ error: 'Tenant yang dipilih tidak ditemukan.' });
      return;
    }
    if (error instanceof Error && error.message === 'CONFLICT_EMAIL') {
      res.status(409).json({ error: 'Email tersebut sudah terdaftar di sistem.' });
      return;
    }
    console.error('Create user error:', error);
    res.status(500).json({ error: 'Gagal menambahkan pengguna baru.' });
  }
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(8, 'Password sementara minimal 8 karakter.'),
  reason: z.enum(['Permintaan Pengguna', 'Kebijakan Admin']),
  note: z.string().trim().max(240).optional(),
});

app.post(
  '/api/admin/users/:id/reset-password',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthenticatedRequest, res) => {
    const targetUserId = Number(req.params.id);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }

    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Input reset password tidak valid.' });
      return;
    }

    const strength = validatePasswordStrength(parsed.data.newPassword);
    if (!strength.valid) {
      res.status(400).json({
        error: `Password sementara belum memenuhi syarat: ${strength.errors.join(', ')}.`,
      });
      return;
    }

    try {
      const newPasswordHash = await bcrypt.hash(parsed.data.newPassword, 10);
      const result = await resetUserPasswordAsAdmin({
        adminId: req.authUser!.id,
        targetUserId,
        newPasswordHash,
        reason: parsed.data.reason,
        note: parsed.data.note,
      });

      res.json({
        ok: true,
        targetEmail: result.targetUser.email,
        revokedSessionsCount: result.revokedSessionsCount,
      });
    } catch (error: unknown) {
      if (error instanceof Error && error.message === 'USER_NOT_FOUND') {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      console.error('Reset password error:', error);
      res.status(500).json({ error: 'Gagal mereset password pengguna.' });
    }
  }
);

const toggleStatusSchema = z.object({
  isActive: z.boolean(),
});

app.patch(
  '/api/admin/users/:id/status',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthenticatedRequest, res) => {
    const targetUserId = Number(req.params.id);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }

    if (targetUserId === req.authUser!.id) {
      res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Super Admin Anda sendiri.' });
      return;
    }

    const parsed = toggleStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Status akun tidak valid.' });
      return;
    }

    try {
      const result = await toggleUserStatusAsAdmin({
        adminId: req.authUser!.id,
        targetUserId,
        isActive: parsed.data.isActive,
      });
      res.json({
        ok: true,
        isActive: parsed.data.isActive,
        revokedSessionsCount: result.revokedCount,
      });
    } catch (error: unknown) {
      if (error instanceof Error && error.message === 'USER_NOT_FOUND') {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      console.error('Toggle status error:', error);
      res.status(500).json({ error: 'Gagal memperbarui status akun.' });
    }
  }
);

// ========================
// TENANT (OWNER & CASHIER) ROUTES
// ========================

app.get('/api/tenant/overview', requireAuth, requireTenantMember, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  try {
    const overview = await getTenantOverview(user.tenantId!, user.id);
    if (!overview) {
      res.status(404).json({ error: 'Data tenant tidak ditemukan.' });
      return;
    }
    res.json(overview);
  } catch (error) {
    console.error('Tenant overview error:', error);
    res.status(500).json({ error: 'Gagal memuat dashboard tenant.' });
  }
});

// ========================
// STAGE 2: PRODUCTS & DYNAMIC HPP
// ========================

app.get('/api/tenant/products', requireAuth, requireTenantMember, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const activeOnly = req.query.activeOnly === 'true' || user.role === 'cashier';
  try {
    const items = await listProductsForTenant(user.tenantId!, user.role, activeOnly);
    res.json({ products: items });
  } catch (error) {
    console.error('List products error:', error);
    res.status(500).json({ error: 'Gagal memuat daftar produk.' });
  }
});

const createProductSchema = z.object({
  name: z.string().trim().min(2, 'Nama produk minimal 2 karakter.').max(120),
  category: z.string().trim().min(1, 'Kategori wajib diisi.').max(60),
  sellingPrice: z.number().int().min(0, 'Harga jual tidak boleh negatif.').max(Number.MAX_SAFE_INTEGER),
  currentHpp: z.number().int().min(0, 'HPP tidak boleh negatif.').max(Number.MAX_SAFE_INTEGER),
  isActive: z.boolean().default(true),
});

app.post('/api/tenant/products', requireAuth, requireOwner, async (req: AuthenticatedRequest, res) => {
  const parsed = createProductSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data produk tidak valid.' });
    return;
  }

  try {
    const product = await createProductForTenant({
      tenantId: req.authUser!.tenantId!,
      ...parsed.data,
    });
    res.status(201).json({ product });
  } catch (error) {
    if (error instanceof ProductPricingValidationError) {
      res.status(400).json({ error: error.message });
      return;
    }
    console.error('Create product error:', error);
    res.status(500).json({ error: 'Gagal menambahkan produk.' });
  }
});

const updateProductSchema = z.object({
  name: z.string().trim().min(2, 'Nama produk minimal 2 karakter.').max(120),
  category: z.string().trim().min(1, 'Kategori wajib diisi.').max(60),
  sellingPrice: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  isActive: z.boolean(),
});

app.patch('/api/tenant/products/:id', requireAuth, requireOwner, async (req: AuthenticatedRequest, res) => {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    res.status(400).json({ error: 'ID produk tidak valid.' });
    return;
  }

  const parsed = updateProductSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data produk tidak valid.' });
    return;
  }

  try {
    const product = await updateProductDetailsForTenant({
      tenantId: req.authUser!.tenantId!,
      productId,
      ...parsed.data,
    });
    if (!product) {
      res.status(404).json({ error: 'Produk tidak ditemukan di usaha Anda.' });
      return;
    }
    res.json({ product });
  } catch (error) {
    if (error instanceof ProductPricingValidationError) {
      res.status(400).json({ error: error.message });
      return;
    }
    console.error('Update product error:', error);
    res.status(500).json({ error: 'Gagal memperbarui produk.' });
  }
});

const updateHppSchema = z.object({
  newHpp: z.number().int().min(0, 'HPP baru tidak boleh negatif.').max(Number.MAX_SAFE_INTEGER),
  reason: z.string().trim().min(3, 'Alasan perubahan HPP wajib diisi (minimal 3 karakter).').max(240),
});

app.post('/api/tenant/products/:id/hpp', requireAuth, requireOwner, async (req: AuthenticatedRequest, res) => {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    res.status(400).json({ error: 'ID produk tidak valid.' });
    return;
  }

  const parsed = updateHppSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Input update HPP tidak valid.' });
    return;
  }

  try {
    const result = await updateProductHppWithHistory({
      tenantId: req.authUser!.tenantId!,
      productId,
      newHpp: parsed.data.newHpp,
      reason: parsed.data.reason,
      changedByUserId: req.authUser!.id,
    });
    if (!result) {
      res.status(404).json({ error: 'Produk tidak ditemukan di usaha Anda.' });
      return;
    }
    res.json(result);
  } catch (error) {
    if (error instanceof ProductPricingValidationError) {
      res.status(400).json({ error: error.message });
      return;
    }
    console.error('Update HPP error:', error);
    res.status(500).json({ error: 'Gagal memperbarui HPP produk.' });
  }
});

app.get('/api/tenant/products/:id/hpp-history', requireAuth, requireOwner, async (req: AuthenticatedRequest, res) => {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    res.status(400).json({ error: 'ID produk tidak valid.' });
    return;
  }

  try {
    const history = await listProductHppHistory(req.authUser!.tenantId!, productId);
    res.json({ history });
  } catch (error) {
    console.error('List HPP history error:', error);
    res.status(500).json({ error: 'Gagal memuat riwayat HPP.' });
  }
});

// ========================
// STAGE 2: MARKETING CHANNELS
// ========================

app.get('/api/tenant/channels', requireAuth, requireTenantMember, async (req: AuthenticatedRequest, res) => {
  try {
    const channels = await listMarketingChannelsForTenant(req.authUser!.tenantId!);
    res.json({ channels });
  } catch (error) {
    console.error('List channels error:', error);
    res.status(500).json({ error: 'Gagal memuat kanal pemasaran.' });
  }
});

const channelSchema = z.object({
  name: z.string().trim().min(2, 'Nama kanal minimal 2 karakter.').max(80),
  commissionPct: z.number().min(0, 'Komisi minimal 0%.').max(100, 'Komisi maksimal 100%.'),
  fixedFee: z.number().int().min(0, 'Biaya tetap tidak boleh negatif.').max(Number.MAX_SAFE_INTEGER).default(0),
  isDefault: z.boolean().default(false),
});

app.post('/api/tenant/channels', requireAuth, requireOwner, async (req: AuthenticatedRequest, res) => {
  const parsed = channelSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data kanal tidak valid.' });
    return;
  }

  try {
    const channel = await createMarketingChannelForTenant({
      tenantId: req.authUser!.tenantId!,
      ...parsed.data,
    });
    res.status(201).json({ channel });
  } catch (error) {
    console.error('Create channel error:', error);
    res.status(500).json({ error: 'Gagal menambahkan kanal pemasaran.' });
  }
});

app.patch('/api/tenant/channels/:id', requireAuth, requireOwner, async (req: AuthenticatedRequest, res) => {
  const channelId = Number(req.params.id);
  if (!Number.isInteger(channelId) || channelId <= 0) {
    res.status(400).json({ error: 'ID kanal tidak valid.' });
    return;
  }

  const parsed = channelSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data kanal tidak valid.' });
    return;
  }

  try {
    const channel = await updateMarketingChannelForTenant({
      tenantId: req.authUser!.tenantId!,
      channelId,
      ...parsed.data,
    });
    if (!channel) {
      res.status(404).json({ error: 'Kanal pemasaran tidak ditemukan.' });
      return;
    }
    res.json({ channel });
  } catch (error) {
    console.error('Update channel error:', error);
    res.status(500).json({ error: 'Gagal memperbarui kanal pemasaran.' });
  }
});

app.delete('/api/tenant/channels/:id', requireAuth, requireOwner, async (req: AuthenticatedRequest, res) => {
  const channelId = Number(req.params.id);
  if (!Number.isInteger(channelId) || channelId <= 0) {
    res.status(400).json({ error: 'ID kanal tidak valid.' });
    return;
  }

  try {
    const deleted = await deleteMarketingChannelForTenant(req.authUser!.tenantId!, channelId);
    if (!deleted) {
      res.status(404).json({ error: 'Kanal pemasaran tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'CANNOT_DELETE_DEFAULT') {
      res.status(400).json({ error: 'Kanal default tidak dapat dihapus. Jadikan kanal lain sebagai default terlebih dahulu.' });
      return;
    }
    console.error('Delete channel error:', error);
    res.status(500).json({ error: 'Gagal menghapus kanal pemasaran.' });
  }
});

// ========================
// STAGE 2: OWNER CASHIER MANAGEMENT
// ========================

app.get('/api/tenant/cashiers', requireAuth, requireOwner, async (req: AuthenticatedRequest, res) => {
  try {
    const cashiers = await listCashiersForOwnerTenant(req.authUser!.tenantId!);
    res.json({ cashiers });
  } catch (error) {
    console.error('List cashiers error:', error);
    res.status(500).json({ error: 'Gagal memuat daftar kasir.' });
  }
});

const createCashierSchema = z.object({
  name: z.string().trim().min(2, 'Nama kasir minimal 2 karakter.').max(100),
  email: z.string().trim().email('Format email kasir tidak valid.'),
  password: z.string().min(8, 'Password awal minimal 8 karakter.'),
});

app.post('/api/tenant/cashiers', requireAuth, requireOwner, async (req: AuthenticatedRequest, res) => {
  const parsed = createCashierSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data kasir tidak valid.' });
    return;
  }

  const strength = validatePasswordStrength(parsed.data.password);
  if (!strength.valid) {
    res.status(400).json({ error: `Password awal belum memenuhi syarat: ${strength.errors.join(', ')}.` });
    return;
  }

  try {
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const cashier = await createCashierForOwnerTenant({
      tenantId: req.authUser!.tenantId!,
      ownerId: req.authUser!.id,
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
    });
    res.status(201).json({ cashier });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'CONFLICT_EMAIL') {
      res.status(409).json({ error: 'Email tersebut sudah terdaftar di KasirLaba.' });
      return;
    }
    console.error('Create cashier error:', error);
    res.status(500).json({ error: 'Gagal menambahkan akun kasir.' });
  }
});

app.patch('/api/tenant/cashiers/:id/status', requireAuth, requireOwner, async (req: AuthenticatedRequest, res) => {
  const cashierId = Number(req.params.id);
  if (!Number.isInteger(cashierId) || cashierId <= 0) {
    res.status(400).json({ error: 'ID kasir tidak valid.' });
    return;
  }

  const parsed = toggleStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Status kasir tidak valid.' });
    return;
  }

  try {
    const result = await toggleCashierStatusForOwnerTenant({
      tenantId: req.authUser!.tenantId!,
      cashierId,
      isActive: parsed.data.isActive,
    });
    if (!result) {
      res.status(404).json({ error: 'Akun kasir tidak ditemukan di usaha Anda.' });
      return;
    }
    res.json({ ok: true, isActive: parsed.data.isActive, revokedSessionsCount: result.revokedSessionsCount });
  } catch (error) {
    console.error('Toggle cashier status error:', error);
    res.status(500).json({ error: 'Gagal memperbarui status kasir.' });
  }
});

const ownerResetCashierPwdSchema = z.object({
  newPassword: z.string().min(8, 'Password sementara minimal 8 karakter.'),
});

app.post('/api/tenant/cashiers/:id/reset-password', requireAuth, requireOwner, async (req: AuthenticatedRequest, res) => {
  const cashierId = Number(req.params.id);
  if (!Number.isInteger(cashierId) || cashierId <= 0) {
    res.status(400).json({ error: 'ID kasir tidak valid.' });
    return;
  }

  const parsed = ownerResetCashierPwdSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Password sementara tidak valid.' });
    return;
  }

  const strength = validatePasswordStrength(parsed.data.newPassword);
  if (!strength.valid) {
    res.status(400).json({ error: `Password sementara belum memenuhi syarat: ${strength.errors.join(', ')}.` });
    return;
  }

  try {
    const newPasswordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    const result = await resetCashierPasswordForOwnerTenant({
      tenantId: req.authUser!.tenantId!,
      cashierId,
      newPasswordHash,
    });
    if (!result) {
      res.status(404).json({ error: 'Akun kasir tidak ditemukan di usaha Anda.' });
      return;
    }
    res.json({ ok: true, ...result });
  } catch (error) {
    console.error('Owner reset cashier password error:', error);
    res.status(500).json({ error: 'Gagal mereset password kasir.' });
  }
});

// ========================
// STAGE 2: POS TRANSACTIONS (IMMUTABLE HPP SNAPSHOT)
// ========================

app.get('/api/tenant/transactions', requireAuth, requireTenantMember, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  try {
    const list = await listTransactionsForTenant(user.tenantId!, user.role, 500);
    res.json({ transactions: list });
  } catch (error) {
    console.error('List transactions error:', error);
    res.status(500).json({ error: 'Gagal memuat riwayat transaksi.' });
  }
});

const createTransactionSchema = z.object({
  channelId: z.number().int().positive('Kanal pemasaran wajib dipilih.'),
  entryMode: z.enum(['pos', 'leisure']).default('pos'),
  discount: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
  amountPaid: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  customerName: z.string().trim().max(120, 'Nama pembeli maksimal 120 karakter.').optional().nullable(),
  notes: z.string().trim().max(500, 'Deskripsi/catatan maksimal 500 karakter.').optional().nullable(),
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        qty: z.number().int().min(1).max(9999),
      })
    )
    .min(1, 'Keranjang belanja minimal memiliki 1 produk.'),
});

app.post('/api/tenant/transactions', requireAuth, requireTenantMember, async (req: AuthenticatedRequest, res) => {
  const parsed = createTransactionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data transaksi tidak valid.' });
    return;
  }

  const user = req.authUser!;
  try {
    const transaction = await createPosTransaction({
      tenantId: user.tenantId!,
      userId: user.id,
      role: user.role,
      channelId: parsed.data.channelId,
      entryMode: parsed.data.entryMode,
      discount: parsed.data.discount,
      amountPaid: parsed.data.amountPaid,
      customerName: parsed.data.customerName ?? null,
      notes: parsed.data.notes ?? null,
      items: parsed.data.items,
    });
    res.status(201).json({ transaction });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === 'CHANNEL_NOT_FOUND') {
        res.status(404).json({ error: 'Kanal pemasaran tidak ditemukan di usaha Anda.' });
        return;
      }
      if (error.message === 'PRODUCT_NOT_FOUND') {
        res.status(400).json({ error: 'Salah satu produk di keranjang tidak aktif atau tidak ditemukan.' });
        return;
      }
      if (error.message === 'INSUFFICIENT_PAYMENT') {
        res.status(400).json({ error: 'Nominal uang bayar kurang dari total tagihan pelanggan.' });
        return;
      }
    }
    console.error('Create transaction error:', error);
    res.status(500).json({ error: 'Gagal menyimpan transaksi POS.' });
  }
});

app.get('/api/tenant/transactions/audit-logs', requireAuth, requireTenantMember, async (req: AuthenticatedRequest, res) => {
  try {
    const logs = await listTransactionAuditLogsForTenant(req.authUser!.tenantId!, 300);
    res.json({ logs });
  } catch (error) {
    console.error('List transaction audit logs error:', error);
    res.status(500).json({ error: 'Gagal memuat riwayat perubahan transaksi.' });
  }
});

const updateTransactionSchema = z.object({
  channelId: z.number().int().positive('Kanal pemasaran wajib dipilih.'),
  discount: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
  amountPaid: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  customerName: z.string().trim().max(120, 'Nama pembeli maksimal 120 karakter.').optional().nullable(),
  notes: z.string().trim().max(500, 'Deskripsi/catatan maksimal 500 karakter.').optional().nullable(),
  reason: z
    .string()
    .trim()
    .min(3, 'Alasan pengeditan transaksi wajib diisi minimal 3 karakter.')
    .max(300, 'Alasan maksimal 300 karakter.'),
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        qty: z.number().int().min(1).max(9999),
      })
    )
    .min(1, 'Transaksi minimal harus memiliki 1 produk.'),
});

app.patch('/api/tenant/transactions/:id', requireAuth, requireTenantMember, async (req: AuthenticatedRequest, res) => {
  const transactionId = Number(req.params.id);
  if (!Number.isInteger(transactionId) || transactionId <= 0) {
    res.status(400).json({ error: 'ID transaksi tidak valid.' });
    return;
  }

  const parsed = updateTransactionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data perubahan transaksi tidak valid.' });
    return;
  }

  const user = req.authUser!;
  try {
    const result = await updateTransactionWithAudit({
      tenantId: user.tenantId!,
      userId: user.id,
      role: user.role,
      transactionId,
      channelId: parsed.data.channelId,
      discount: parsed.data.discount,
      amountPaid: parsed.data.amountPaid,
      customerName: parsed.data.customerName,
      notes: parsed.data.notes,
      reason: parsed.data.reason,
      items: parsed.data.items,
    });
    res.json(result);
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === 'TRANSACTION_NOT_FOUND') {
        res.status(404).json({ error: 'Transaksi tidak ditemukan atau Anda tidak memiliki izin mengubahnya.' });
        return;
      }
      if (error.message === 'CHANNEL_NOT_FOUND') {
        res.status(404).json({ error: 'Kanal pemasaran tidak ditemukan di usaha Anda.' });
        return;
      }
      if (error.message === 'PRODUCT_NOT_FOUND') {
        res.status(400).json({ error: 'Salah satu produk tidak ditemukan di usaha Anda.' });
        return;
      }
      if (error.message === 'INSUFFICIENT_PAYMENT') {
        res.status(400).json({ error: 'Nominal uang bayar kurang dari total tagihan pelanggan.' });
        return;
      }
    }
    console.error('Update transaction error:', error);
    res.status(500).json({ error: 'Gagal memperbarui transaksi.' });
  }
});

const deleteTransactionSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Alasan penghapusan transaksi wajib diisi minimal 3 karakter.')
    .max(300, 'Alasan maksimal 300 karakter.'),
});

app.delete('/api/tenant/transactions/:id', requireAuth, requireTenantMember, async (req: AuthenticatedRequest, res) => {
  const transactionId = Number(req.params.id);
  if (!Number.isInteger(transactionId) || transactionId <= 0) {
    res.status(400).json({ error: 'ID transaksi tidak valid.' });
    return;
  }

  const parsed = deleteTransactionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Alasan penghapusan wajib diisi.' });
    return;
  }

  const user = req.authUser!;
  try {
    const result = await deleteTransactionWithAudit({
      tenantId: user.tenantId!,
      userId: user.id,
      role: user.role,
      transactionId,
      reason: parsed.data.reason,
    });
    res.json({ ok: true, ...result });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'TRANSACTION_NOT_FOUND') {
      res.status(404).json({ error: 'Transaksi tidak ditemukan atau Anda tidak memiliki izin menghapusnya.' });
      return;
    }
    console.error('Delete transaction error:', error);
    res.status(500).json({ error: 'Gagal menghapus transaksi.' });
  }
});

// ========================
// STAGE 3: BACKDATED MANUAL LOG & HISTORICAL HPP (OWNER ONLY)
// ========================

app.get(
  '/api/tenant/products/historical-hpp',
  requireAuth,
  requireOwner,
  async (req: AuthenticatedRequest, res) => {
    const rawAt = typeof req.query.at === 'string' ? req.query.at : '';
    const targetDate = rawAt ? new Date(rawAt) : new Date();
    if (Number.isNaN(targetDate.getTime())) {
      res.status(400).json({ error: 'Format tanggal transaksi tidak valid.' });
      return;
    }

    try {
      const resolutions = await resolveHistoricalHppForTenant(
        req.authUser!.tenantId!,
        targetDate
      );
      res.json({
        targetDate: targetDate.toISOString(),
        resolutions,
      });
    } catch (error) {
      console.error('Historical HPP lookup error:', error);
      res.status(500).json({ error: 'Gagal mencari nilai HPP historis.' });
    }
  }
);

const createManualLogSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('sku'),
    channelId: z.number().int().positive('Kanal pemasaran wajib dipilih.'),
    transactedAt: z.string().min(1, 'Tanggal dan jam transaksi wajib diisi.'),
    discount: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
    items: z
      .array(
        z.object({
          productId: z.number().int().positive(),
          qty: z.number().int().min(1).max(9999),
          priceAtSale: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
          hppAtSale: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
        })
      )
      .min(1, 'Pilih minimal 1 produk untuk dicatat.'),
  }),
  z.object({
    mode: z.literal('recap'),
    channelId: z.number().int().positive('Kanal pemasaran wajib dipilih.'),
    transactedAt: z.string().min(1, 'Tanggal dan jam transaksi wajib diisi.'),
    discount: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
    recap: z.object({
      label: z.string().trim().min(2, 'Keterangan rekap minimal 2 karakter.').max(140),
      omzet: z.number().int().min(1, 'Nominal omzet harus lebih dari Rp 0.').max(Number.MAX_SAFE_INTEGER),
      estimatedHpp: z.number().int().min(0, 'Estimasi HPP tidak boleh negatif.').max(Number.MAX_SAFE_INTEGER),
    }),
  }),
]);

app.post(
  '/api/tenant/transactions/manual-log',
  requireAuth,
  requireOwner,
  async (req: AuthenticatedRequest, res) => {
    const parsed = createManualLogSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Data catatan penjualan tidak valid.',
      });
      return;
    }

    const transactedAt = new Date(parsed.data.transactedAt);
    if (Number.isNaN(transactedAt.getTime())) {
      res.status(400).json({ error: 'Format tanggal & jam transaksi tidak valid.' });
      return;
    }

    const user = req.authUser!;
    try {
      const transaction = await createManualLogTransaction({
        tenantId: user.tenantId!,
        userId: user.id,
        channelId: parsed.data.channelId,
        transactedAt,
        discount: parsed.data.discount,
        mode: parsed.data.mode,
        items: parsed.data.mode === 'sku' ? parsed.data.items : undefined,
        recap: parsed.data.mode === 'recap' ? parsed.data.recap : undefined,
      });
      res.status(201).json({ transaction });
    } catch (error: unknown) {
      if (error instanceof Error) {
        if (error.message === 'CHANNEL_NOT_FOUND') {
          res.status(404).json({ error: 'Kanal pemasaran tidak ditemukan di usaha Anda.' });
          return;
        }
        if (error.message === 'PRODUCT_NOT_FOUND') {
          res.status(400).json({ error: 'Salah satu produk tidak ditemukan di katalog usaha Anda.' });
          return;
        }
      }
      console.error('Create manual log transaction error:', error);
      res.status(500).json({ error: 'Gagal menyimpan catatan penjualan manual.' });
    }
  }
);

// ========================
// STAGE 3: OPERATIONAL EXPENSES / OPEX (OWNER ONLY)
// ========================

const opexSchema = z.object({
  category: z.enum(OPEX_CATEGORIES),
  amount: z.number().int().min(1, 'Nominal pengeluaran harus lebih dari Rp 0.').max(Number.MAX_SAFE_INTEGER),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal pengeluaran harus berformat YYYY-MM-DD.'),
  isRecurring: z.boolean().default(false),
  notes: z.string().trim().max(300).optional().nullable(),
});

app.get(
  '/api/tenant/expenses',
  requireAuth,
  requireOwner,
  async (req: AuthenticatedRequest, res) => {
    const month = typeof req.query.month === 'string' ? req.query.month : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    try {
      const result = await listExpensesForTenant({
        tenantId: req.authUser!.tenantId!,
        month,
        category,
      });
      res.json(result);
    } catch (error) {
      console.error('List expenses error:', error);
      res.status(500).json({ error: 'Gagal memuat daftar biaya operasional.' });
    }
  }
);

app.post(
  '/api/tenant/expenses',
  requireAuth,
  requireOwner,
  async (req: AuthenticatedRequest, res) => {
    const parsed = opexSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Data biaya operasional tidak valid.',
      });
      return;
    }

    try {
      const expense = await createExpenseForTenant({
        tenantId: req.authUser!.tenantId!,
        userId: req.authUser!.id,
        ...parsed.data,
      });
      res.status(201).json({ expense });
    } catch (error) {
      console.error('Create expense error:', error);
      res.status(500).json({ error: 'Gagal mencatat biaya operasional.' });
    }
  }
);

app.patch(
  '/api/tenant/expenses/:id',
  requireAuth,
  requireOwner,
  async (req: AuthenticatedRequest, res) => {
    const expenseId = Number(req.params.id);
    if (!Number.isInteger(expenseId) || expenseId <= 0) {
      res.status(400).json({ error: 'ID pengeluaran tidak valid.' });
      return;
    }

    const parsed = opexSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Data biaya operasional tidak valid.',
      });
      return;
    }

    try {
      const expense = await updateExpenseForTenant({
        tenantId: req.authUser!.tenantId!,
        expenseId,
        ...parsed.data,
      });
      if (!expense) {
        res.status(404).json({ error: 'Catatan pengeluaran tidak ditemukan di usaha Anda.' });
        return;
      }
      res.json({ expense });
    } catch (error) {
      console.error('Update expense error:', error);
      res.status(500).json({ error: 'Gagal memperbarui biaya operasional.' });
    }
  }
);

app.delete(
  '/api/tenant/expenses/:id',
  requireAuth,
  requireOwner,
  async (req: AuthenticatedRequest, res) => {
    const expenseId = Number(req.params.id);
    if (!Number.isInteger(expenseId) || expenseId <= 0) {
      res.status(400).json({ error: 'ID pengeluaran tidak valid.' });
      return;
    }

    try {
      const deleted = await deleteExpenseForTenant(req.authUser!.tenantId!, expenseId);
      if (!deleted) {
        res.status(404).json({ error: 'Catatan pengeluaran tidak ditemukan di usaha Anda.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete expense error:', error);
      res.status(500).json({ error: 'Gagal menghapus biaya operasional.' });
    }
  }
);

const copyRecurringSchema = z.object({
  targetMonth: z.string().regex(/^\d{4}-\d{2}$/, 'Format bulan target harus YYYY-MM.'),
});

app.post(
  '/api/tenant/expenses/copy-recurring',
  requireAuth,
  requireOwner,
  async (req: AuthenticatedRequest, res) => {
    const parsed = copyRecurringSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Bulan target tidak valid.',
      });
      return;
    }

    try {
      const result = await copyRecurringExpensesFromPreviousMonth({
        tenantId: req.authUser!.tenantId!,
        userId: req.authUser!.id,
        targetMonth: parsed.data.targetMonth,
      });
      res.json(result);
    } catch (error) {
      console.error('Copy recurring expenses error:', error);
      res.status(500).json({ error: 'Gagal menyalin biaya rutin bulan lalu.' });
    }
  }
);

// ========================
// STAGE 4: ANALYTICS, CASHIER SHIFT, BUSINESS PROFILE & FORMAL INVOICES
// ========================

app.get(
  '/api/tenant/analytics',
  requireAuth,
  requireOwner,
  async (req: AuthenticatedRequest, res) => {
    const preset = typeof req.query.preset === 'string' ? req.query.preset : undefined;
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      res.status(400).json({ error: 'Format startDate harus YYYY-MM-DD.' });
      return;
    }
    if (endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      res.status(400).json({ error: 'Format endDate harus YYYY-MM-DD.' });
      return;
    }

    try {
      const report = await getOwnerAnalyticsReport({
        tenantId: req.authUser!.tenantId!,
        preset,
        startDate,
        endDate,
      });
      res.json({ report });
    } catch (error) {
      console.error('Owner analytics error:', error);
      res.status(500).json({ error: 'Gagal memuat laporan analitik periode.' });
    }
  }
);

app.get(
  '/api/tenant/cashier/shift-summary',
  requireAuth,
  requireTenantMember,
  async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    try {
      const summary = await getCashierShiftSummary({
        tenantId: user.tenantId!,
        userId: user.id,
        cashierName: user.name,
      });
      res.json({ summary });
    } catch (error) {
      console.error('Cashier shift summary error:', error);
      res.status(500).json({ error: 'Gagal memuat rekap shift kasir.' });
    }
  }
);

const ALLOWED_LOGO_DATA_URI = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

const updateBusinessProfileSchema = z.object({
  name: z.string().trim().min(2, 'Nama usaha minimal 2 karakter.').max(120),
  businessType: z.string().trim().min(2, 'Jenis usaha minimal 2 karakter.').max(80).optional(),
  address: z.string().trim().max(300).optional().nullable(),
  phone: z.string().trim().max(32).optional().nullable(),
  whatsappNumber: z.string().trim().max(32).optional().nullable(),
  bankInfo: z.string().trim().max(500).optional().nullable(),
  logoBase64: z
    .string()
    .max(140000, 'Ukuran logo base64 melebihi batas maksimal 100 KB.')
    .refine((val) => ALLOWED_LOGO_DATA_URI.test(val), {
      message: 'Format logo harus PNG, JPEG, atau WebP base64 yang valid.',
    })
    .optional()
    .nullable(),
});

app.patch(
  '/api/tenant/profile',
  requireAuth,
  requireOwner,
  async (req: AuthenticatedRequest, res) => {
    const parsed = updateBusinessProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Data profil usaha tidak valid.',
      });
      return;
    }

    try {
      const tenant = await updateTenantBusinessProfile({
        tenantId: req.authUser!.tenantId!,
        ...parsed.data,
      });
      if (!tenant) {
        res.status(404).json({ error: 'Data usaha tidak ditemukan.' });
        return;
      }
      res.json({ tenant });
    } catch (error) {
      console.error('Update business profile error:', error);
      res.status(500).json({ error: 'Gagal menyimpan profil usaha.' });
    }
  }
);

const createInvoiceSchema = z.object({
  transactionId: z.number().int().positive('Transaksi sumber wajib dipilih.'),
  customerName: z.string().trim().min(2, 'Nama pelanggan minimal 2 karakter.').max(120),
  customerPhone: z.string().trim().max(32).optional().nullable(),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal jatuh tempo harus berformat YYYY-MM-DD.')
    .optional()
    .nullable()
    .or(z.literal('')),
  dpAmount: z.number().int().min(0, 'Nominal DP tidak boleh negatif.').max(Number.MAX_SAFE_INTEGER).default(0),
  paymentNote: z.string().trim().max(400).optional().nullable(),
});

const updateInvoiceSchema = z.object({
  customerName: z.string().trim().min(2, 'Nama pelanggan minimal 2 karakter.').max(120),
  customerPhone: z.string().trim().max(32).optional().nullable(),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal jatuh tempo harus berformat YYYY-MM-DD.')
    .optional()
    .nullable()
    .or(z.literal('')),
  dpAmount: z.number().int().min(0, 'Nominal DP tidak boleh negatif.').max(Number.MAX_SAFE_INTEGER).default(0),
  paymentNote: z.string().trim().max(400).optional().nullable(),
});

app.get(
  '/api/tenant/invoices',
  requireAuth,
  requireOwner,
  async (req: AuthenticatedRequest, res) => {
    try {
      const invoices = await listInvoicesForTenant(req.authUser!.tenantId!);
      res.json({ invoices });
    } catch (error) {
      console.error('List invoices error:', error);
      res.status(500).json({ error: 'Gagal memuat daftar invoice formal.' });
    }
  }
);

app.post(
  '/api/tenant/invoices',
  requireAuth,
  requireOwner,
  async (req: AuthenticatedRequest, res) => {
    const parsed = createInvoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Data invoice formal tidak valid.',
      });
      return;
    }

    try {
      const invoice = await createFormalInvoiceForTenant({
        tenantId: req.authUser!.tenantId!,
        transactionId: parsed.data.transactionId,
        customerName: parsed.data.customerName,
        customerPhone: parsed.data.customerPhone,
        dueDate: parsed.data.dueDate || null,
        dpAmount: parsed.data.dpAmount,
        paymentNote: parsed.data.paymentNote,
      });
      res.status(201).json({ invoice });
    } catch (error: unknown) {
      if (error instanceof Error && error.message === 'TRANSACTION_NOT_FOUND') {
        res.status(404).json({ error: 'Transaksi tidak ditemukan di usaha Anda.' });
        return;
      }
      console.error('Create invoice error:', error);
      res.status(500).json({ error: 'Gagal menerbitkan invoice formal.' });
    }
  }
);

app.patch(
  '/api/tenant/invoices/:id',
  requireAuth,
  requireOwner,
  async (req: AuthenticatedRequest, res) => {
    const invoiceId = Number(req.params.id);
    if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
      res.status(400).json({ error: 'ID invoice tidak valid.' });
      return;
    }

    const parsed = updateInvoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Data perubahan invoice tidak valid.',
      });
      return;
    }

    try {
      const invoice = await updateFormalInvoiceForTenant({
        tenantId: req.authUser!.tenantId!,
        invoiceId,
        customerName: parsed.data.customerName,
        customerPhone: parsed.data.customerPhone,
        dueDate: parsed.data.dueDate || null,
        dpAmount: parsed.data.dpAmount,
        paymentNote: parsed.data.paymentNote,
      });
      if (!invoice) {
        res.status(404).json({ error: 'Invoice tidak ditemukan di usaha Anda.' });
        return;
      }
      res.json({ invoice });
    } catch (error) {
      console.error('Update invoice error:', error);
      res.status(500).json({ error: 'Gagal memperbarui invoice formal.' });
    }
  }
);

app.delete(
  '/api/tenant/invoices/:id',
  requireAuth,
  requireOwner,
  async (req: AuthenticatedRequest, res) => {
    const invoiceId = Number(req.params.id);
    if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
      res.status(400).json({ error: 'ID invoice tidak valid.' });
      return;
    }

    try {
      const deleted = await deleteFormalInvoiceForTenant(req.authUser!.tenantId!, invoiceId);
      if (!deleted) {
        res.status(404).json({ error: 'Invoice tidak ditemukan di usaha Anda.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete invoice error:', error);
      res.status(500).json({ error: 'Gagal menghapus invoice formal.' });
    }
  }
);

// ========================
// FRONTEND SERVING (VITE DEV / STATIC PROD)
// ========================

async function startDevServer() {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: {
      middlewareMode: true,
      hmr: false,
      ws: false,
    },
    appType: 'spa',
  });
  // In Vite 8 middlewareMode with hmr: false / ws: false, /@vite/client still
  // invokes transport.connect() against port 24678, which throws
  // "WebSocket closed without opened." behind Cloud Run HTTPS proxies.
  // Serve the exact transformed client module with only the WS connect skipped
  // so CSS updateStyle / createHotContext continue working cleanly.
  app.get('/@vite/client', async (_req, res, next) => {
    try {
      const result = await vite.transformRequest('/@vite/client');
      if (!result?.code) {
        next();
        return;
      }
      const safeCode = result.code
        .replace(
          'await wsTransport.connect(handlers);',
          'return; /* HMR WebSocket disabled in middlewareMode */'
        )
        .replace(
          'wsTransport.send(data);',
          '/* HMR WebSocket disabled in middlewareMode */'
        );
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.send(safeCode);
    } catch (err) {
      next(err);
    }
  });
  app.use(vite.middlewares);

  app.listen(typeof PORT === 'number' ? PORT : 3000, '0.0.0.0', () => {
    console.log(`KasirLaba dev server listening on http://0.0.0.0:${PORT}`);
  });
}

let shuttingDown = false;
async function handleGracefulShutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    await closeDatabase();
  } finally {
    process.exit(signal === 'SIGINT' ? 130 : 0);
  }
}

process.once('SIGTERM', () => {
  void handleGracefulShutdown('SIGTERM');
});
process.once('SIGINT', () => {
  void handleGracefulShutdown('SIGINT');
});

if (isProduction) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });

  // Bind synchronously without hardcoded host so Hostinger LiteSpeed (lsnode),
  // Phusion Passenger, Cloud Run, and Node dual-stack TCP all work cleanly.
  app.listen(PORT, () => {
    console.log(`KasirLaba server listening on port ${PORT} (production)`);
  });
} else {
  startDevServer().catch((err) => {
    console.error('Failed to start KasirLaba dev server:', err);
    process.exit(1);
  });
}
