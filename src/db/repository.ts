import { and, desc, eq, gt, isNull, ne } from 'drizzle-orm';
import { db } from './index.ts';
import { adminAuditLogs, marketingChannels, tenants, userSessions, users } from './schema.ts';
import { getDefaultMarketingChannelsSeed } from '../utils/pos.ts';
import type {
  AdminUserRow,
  AuditLogRow,
  AuthUser,
  ResetPasswordReason,
  SessionMeta,
  TenantInfo,
  TenantOverviewResponse,
  TenantPlan,
  UserRole,
} from '../types/kasirlaba.ts';

function toAuthUser(
  row: typeof users.$inferSelect,
  tenant: typeof tenants.$inferSelect | null
): AuthUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role as UserRole,
    mustChangePassword: row.mustChangePassword,
    tenantId: row.tenantId,
    tenantName: tenant?.name ?? null,
    tenantPlan: (tenant?.plan as TenantPlan) ?? null,
    isActive: row.isActive,
    lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function findUserRecordByEmail(email: string) {
  try {
    const normalized = email.trim().toLowerCase();
    const rows = await db
      .select({ user: users, tenant: tenants })
      .from(users)
      .leftJoin(tenants, eq(users.tenantId, tenants.id))
      .where(eq(users.email, normalized))
      .limit(1);
    if (!rows[0]) return null;
    return {
      record: rows[0].user,
      tenant: rows[0].tenant,
      authUser: toAuthUser(rows[0].user, rows[0].tenant),
    };
  } catch (error) {
    console.error('Database query failed (findUserRecordByEmail):', error);
    throw new Error('Gagal memproses data pengguna. Silakan coba lagi.', { cause: error });
  }
}

export async function findUserRecordById(id: number) {
  try {
    const rows = await db
      .select({ user: users, tenant: tenants })
      .from(users)
      .leftJoin(tenants, eq(users.tenantId, tenants.id))
      .where(eq(users.id, id))
      .limit(1);
    if (!rows[0]) return null;
    return {
      record: rows[0].user,
      tenant: rows[0].tenant,
      authUser: toAuthUser(rows[0].user, rows[0].tenant),
    };
  } catch (error) {
    console.error('Database query failed (findUserRecordById):', error);
    throw new Error('Gagal mengambil profil pengguna.', { cause: error });
  }
}

export async function linkFirebaseUidToUser(userId: number, firebaseUid: string): Promise<void> {
  try {
    await db
      .update(users)
      .set({ firebaseUid })
      .where(eq(users.id, userId));
  } catch (error) {
    console.error('Database update failed (linkFirebaseUidToUser):', error);
  }
}

export async function createSessionAndTouchLogin(
  userId: number,
  refreshTokenHash: string,
  deviceInfo: string,
  expiresAt: Date
): Promise<typeof userSessions.$inferSelect> {
  try {
    const now = new Date();
    const [session] = await db
      .insert(userSessions)
      .values({
        userId,
        refreshTokenHash,
        deviceInfo,
        expiresAt,
        lastUsedAt: now,
      })
      .returning();

    await db
      .update(users)
      .set({ lastLoginAt: now })
      .where(eq(users.id, userId));

    return session;
  } catch (error) {
    console.error('Database query failed (createSessionAndTouchLogin):', error);
    throw new Error('Gagal membuat sesi login. Silakan coba lagi.', { cause: error });
  }
}

export async function findValidSessionByRefreshHash(refreshTokenHash: string) {
  try {
    const now = new Date();
    const rows = await db
      .select({
        session: userSessions,
        user: users,
        tenant: tenants,
      })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .leftJoin(tenants, eq(users.tenantId, tenants.id))
      .where(
        and(
          eq(userSessions.refreshTokenHash, refreshTokenHash),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, now)
        )
      )
      .limit(1);

    if (!rows[0]) return null;
    return {
      session: rows[0].session,
      record: rows[0].user,
      tenant: rows[0].tenant,
      authUser: toAuthUser(rows[0].user, rows[0].tenant),
    };
  } catch (error) {
    console.error('Database query failed (findValidSessionByRefreshHash):', error);
    throw new Error('Gagal memverifikasi sesi login.', { cause: error });
  }
}

export async function findActiveSessionForAuth(sessionId: number, userId: number) {
  try {
    const now = new Date();
    const rows = await db
      .select({
        session: userSessions,
        user: users,
        tenant: tenants,
      })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .leftJoin(tenants, eq(users.tenantId, tenants.id))
      .where(
        and(
          eq(userSessions.id, sessionId),
          eq(userSessions.userId, userId),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, now)
        )
      )
      .limit(1);

    if (!rows[0]) return null;
    return {
      session: rows[0].session,
      record: rows[0].user,
      tenant: rows[0].tenant,
      authUser: toAuthUser(rows[0].user, rows[0].tenant),
    };
  } catch (error) {
    console.error('Database query failed (findActiveSessionForAuth):', error);
    throw new Error('Gagal memverifikasi status sesi.', { cause: error });
  }
}

export async function rotateSessionRefreshToken(
  sessionId: number,
  newRefreshTokenHash: string,
  newExpiresAt: Date,
  deviceInfo: string
): Promise<void> {
  try {
    await db
      .update(userSessions)
      .set({
        refreshTokenHash: newRefreshTokenHash,
        expiresAt: newExpiresAt,
        lastUsedAt: new Date(),
        deviceInfo,
      })
      .where(eq(userSessions.id, sessionId));
  } catch (error) {
    console.error('Database update failed (rotateSessionRefreshToken):', error);
    throw new Error('Gagal memperpanjang sesi login.', { cause: error });
  }
}

export async function revokeSessionByHash(refreshTokenHash: string): Promise<void> {
  try {
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(userSessions.refreshTokenHash, refreshTokenHash), isNull(userSessions.revokedAt)));
  } catch (error) {
    console.error('Database update failed (revokeSessionByHash):', error);
    throw new Error('Gagal mengakhiri sesi.', { cause: error });
  }
}

export async function revokeSessionById(sessionId: number, userId: number): Promise<void> {
  try {
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(userSessions.id, sessionId),
          eq(userSessions.userId, userId),
          isNull(userSessions.revokedAt)
        )
      );
  } catch (error) {
    console.error('Database update failed (revokeSessionById):', error);
    throw new Error('Gagal mengakhiri sesi.', { cause: error });
  }
}

export async function changeOwnPassword(
  userId: number,
  currentSessionId: number,
  newPasswordHash: string
): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          passwordHash: newPasswordHash,
          mustChangePassword: false,
        })
        .where(eq(users.id, userId));

      // Keep the current active session alive, revoke other older device sessions
      await tx
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(userSessions.userId, userId),
            ne(userSessions.id, currentSessionId),
            isNull(userSessions.revokedAt)
          )
        );
    });
  } catch (error) {
    console.error('Database update failed (changeOwnPassword):', error);
    throw new Error('Gagal menyimpan password baru.', { cause: error });
  }
}

export async function listAllTenantsWithStats(): Promise<TenantInfo[]> {
  try {
    const now = new Date();
    const [allTenants, allUsers, activeSessions] = await Promise.all([
      db.select().from(tenants).orderBy(desc(tenants.createdAt)),
      db.select({ id: users.id, tenantId: users.tenantId }).from(users),
      db
        .select({ userId: userSessions.userId })
        .from(userSessions)
        .where(and(isNull(userSessions.revokedAt), gt(userSessions.expiresAt, now))),
    ]);

    const userTenantMap = new Map<number, number | null>();
    const userCountByTenant = new Map<number, number>();
    for (const u of allUsers) {
      userTenantMap.set(u.id, u.tenantId);
      if (u.tenantId !== null) {
        userCountByTenant.set(u.tenantId, (userCountByTenant.get(u.tenantId) ?? 0) + 1);
      }
    }

    const sessionCountByTenant = new Map<number, number>();
    for (const s of activeSessions) {
      const tId = userTenantMap.get(s.userId);
      if (tId !== null && tId !== undefined) {
        sessionCountByTenant.set(tId, (sessionCountByTenant.get(tId) ?? 0) + 1);
      }
    }

    return allTenants.map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      businessType: t.businessType,
      plan: t.plan as TenantPlan,
      monthlyFeeRp: Number(t.monthlyFeeRp),
      monthlyRevenueTargetRp: Number(t.monthlyRevenueTargetRp),
      phone: t.phone,
      address: t.address,
      isActive: t.isActive,
      createdAt: t.createdAt.toISOString(),
      userCount: userCountByTenant.get(t.id) ?? 0,
      activeSessionCount: sessionCountByTenant.get(t.id) ?? 0,
    }));
  } catch (error) {
    console.error('Database query failed (listAllTenantsWithStats):', error);
    throw new Error('Gagal memuat daftar tenant.', { cause: error });
  }
}

export async function listAllUsersWithStats(): Promise<AdminUserRow[]> {
  try {
    const now = new Date();
    const [allUsers, allTenants, activeSessions] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select({ id: tenants.id, name: tenants.name }).from(tenants),
      db
        .select({ userId: userSessions.userId })
        .from(userSessions)
        .where(and(isNull(userSessions.revokedAt), gt(userSessions.expiresAt, now))),
    ]);

    const tenantNameMap = new Map<number, string>(allTenants.map((t) => [t.id, t.name]));
    const userNameMap = new Map<number, string>(allUsers.map((u) => [u.id, u.name]));
    const sessionCountByUser = new Map<number, number>();
    for (const s of activeSessions) {
      sessionCountByUser.set(s.userId, (sessionCountByUser.get(s.userId) ?? 0) + 1);
    }

    return allUsers.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role as UserRole,
      mustChangePassword: u.mustChangePassword,
      tenantId: u.tenantId,
      tenantName: u.tenantId ? tenantNameMap.get(u.tenantId) ?? null : null,
      createdBy: u.createdBy,
      createdByName: u.createdBy ? userNameMap.get(u.createdBy) ?? null : null,
      isActive: u.isActive,
      activeSessionCount: sessionCountByUser.get(u.id) ?? 0,
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      createdAt: u.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (listAllUsersWithStats):', error);
    throw new Error('Gagal memuat daftar pengguna.', { cause: error });
  }
}

export async function listAdminAuditLogs(): Promise<AuditLogRow[]> {
  try {
    const [logs, allUsers, allTenants] = await Promise.all([
      db.select().from(adminAuditLogs).orderBy(desc(adminAuditLogs.createdAt)).limit(200),
      db.select({ id: users.id, name: users.name, email: users.email }).from(users),
      db.select({ id: tenants.id, name: tenants.name }).from(tenants),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const tenantMap = new Map(allTenants.map((t) => [t.id, t]));

    return logs.map((l) => {
      const admin = l.adminId ? userMap.get(l.adminId) : undefined;
      const targetUser = l.targetUserId ? userMap.get(l.targetUserId) : undefined;
      const targetTenant = l.targetTenantId ? tenantMap.get(l.targetTenantId) : undefined;
      return {
        id: l.id,
        adminId: l.adminId,
        adminName: admin?.name ?? 'Sistem',
        adminEmail: admin?.email ?? null,
        targetUserId: l.targetUserId,
        targetUserName: targetUser?.name ?? null,
        targetUserEmail: targetUser?.email ?? null,
        targetTenantId: l.targetTenantId,
        targetTenantName: targetTenant?.name ?? null,
        action: l.action,
        reason: l.reason,
        metadata: l.metadata,
        createdAt: l.createdAt.toISOString(),
      };
    });
  } catch (error) {
    console.error('Database query failed (listAdminAuditLogs):', error);
    throw new Error('Gagal memuat riwayat audit log.', { cause: error });
  }
}

export async function createTenantAndOwnerAsAdmin(params: {
  adminId: number;
  tenantName: string;
  slug: string;
  businessType: string;
  plan: TenantPlan;
  monthlyFeeRp: number;
  monthlyRevenueTargetRp: number;
  phone?: string;
  address?: string;
  ownerName: string;
  ownerEmail: string;
  ownerPasswordHash: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const [createdTenant] = await tx
        .insert(tenants)
        .values({
          name: params.tenantName,
          slug: params.slug,
          businessType: params.businessType,
          plan: params.plan,
          monthlyFeeRp: params.monthlyFeeRp,
          monthlyRevenueTargetRp: params.monthlyRevenueTargetRp,
          phone: params.phone || null,
          address: params.address || null,
          isActive: true,
        })
        .returning();

      const [createdOwner] = await tx
        .insert(users)
        .values({
          name: params.ownerName,
          email: params.ownerEmail.trim().toLowerCase(),
          passwordHash: params.ownerPasswordHash,
          role: 'owner',
          mustChangePassword: true,
          tenantId: createdTenant.id,
          createdBy: params.adminId,
          isActive: true,
        })
        .returning();

      const defaultChannels = getDefaultMarketingChannelsSeed();
      await tx.insert(marketingChannels).values(
        defaultChannels.map((ch) => ({
          tenantId: createdTenant.id,
          name: ch.name,
          commissionPct: ch.commissionPct,
          fixedFee: ch.fixedFee,
          isDefault: ch.isDefault,
        }))
      );

      await tx.insert(adminAuditLogs).values({
        adminId: params.adminId,
        targetUserId: createdOwner.id,
        targetTenantId: createdTenant.id,
        action: 'CREATE_TENANT',
        reason: 'Pembuatan Tenant & Akun Owner Baru',
        metadata: JSON.stringify({
          tenantName: createdTenant.name,
          plan: createdTenant.plan,
          monthlyFeeRp: createdTenant.monthlyFeeRp,
          ownerEmail: createdOwner.email,
        }),
      });

      return { tenant: createdTenant, owner: createdOwner };
    });
  } catch (error: unknown) {
    const pgCode = (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      throw new Error('CONFLICT_DUPLICATE');
    }
    console.error('Database transaction failed (createTenantAndOwnerAsAdmin):', error);
    throw new Error('Gagal membuat tenant dan owner baru.', { cause: error });
  }
}

export async function createUserAsAdmin(params: {
  adminId: number;
  name: string;
  email: string;
  passwordHash: string;
  role: 'owner' | 'cashier';
  tenantId: number;
}) {
  try {
    return await db.transaction(async (tx) => {
      const tenantRows = await tx
        .select()
        .from(tenants)
        .where(eq(tenants.id, params.tenantId))
        .limit(1);

      if (!tenantRows[0]) {
        throw new Error('TENANT_NOT_FOUND');
      }

      const [createdUser] = await tx
        .insert(users)
        .values({
          name: params.name,
          email: params.email.trim().toLowerCase(),
          passwordHash: params.passwordHash,
          role: params.role,
          mustChangePassword: true,
          tenantId: params.tenantId,
          createdBy: params.adminId,
          isActive: true,
        })
        .returning();

      await tx.insert(adminAuditLogs).values({
        adminId: params.adminId,
        targetUserId: createdUser.id,
        targetTenantId: params.tenantId,
        action: 'CREATE_USER',
        reason: 'Pembuatan Akun Pengguna Baru',
        metadata: JSON.stringify({
          role: createdUser.role,
          email: createdUser.email,
          tenantName: tenantRows[0].name,
        }),
      });

      return { user: createdUser, tenant: tenantRows[0] };
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'TENANT_NOT_FOUND') {
      throw error;
    }
    const pgCode = (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      throw new Error('CONFLICT_EMAIL');
    }
    console.error('Database transaction failed (createUserAsAdmin):', error);
    throw new Error('Gagal membuat akun pengguna baru.', { cause: error });
  }
}

export async function resetUserPasswordAsAdmin(params: {
  adminId: number;
  targetUserId: number;
  newPasswordHash: string;
  reason: ResetPasswordReason;
  note?: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const targetRows = await tx
        .select()
        .from(users)
        .where(eq(users.id, params.targetUserId))
        .limit(1);

      const targetUser = targetRows[0];
      if (!targetUser) {
        throw new Error('USER_NOT_FOUND');
      }

      await tx
        .update(users)
        .set({
          passwordHash: params.newPasswordHash,
          mustChangePassword: true,
        })
        .where(eq(users.id, targetUser.id));

      const revokedRows = await tx
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(userSessions.userId, targetUser.id), isNull(userSessions.revokedAt)))
        .returning({ id: userSessions.id });

      await tx.insert(adminAuditLogs).values({
        adminId: params.adminId,
        targetUserId: targetUser.id,
        targetTenantId: targetUser.tenantId,
        action: 'RESET_PASSWORD',
        reason: params.reason,
        metadata: JSON.stringify({
          targetEmail: targetUser.email,
          revokedSessions: revokedRows.length,
          note: params.note?.trim() || null,
        }),
      });

      return {
        targetUser,
        revokedSessionsCount: revokedRows.length,
      };
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'USER_NOT_FOUND') {
      throw error;
    }
    console.error('Database transaction failed (resetUserPasswordAsAdmin):', error);
    throw new Error('Gagal mereset password pengguna.', { cause: error });
  }
}

export async function toggleUserStatusAsAdmin(params: {
  adminId: number;
  targetUserId: number;
  isActive: boolean;
}) {
  try {
    return await db.transaction(async (tx) => {
      const targetRows = await tx
        .select()
        .from(users)
        .where(eq(users.id, params.targetUserId))
        .limit(1);

      const targetUser = targetRows[0];
      if (!targetUser) {
        throw new Error('USER_NOT_FOUND');
      }

      await tx
        .update(users)
        .set({ isActive: params.isActive })
        .where(eq(users.id, targetUser.id));

      let revokedCount = 0;
      if (!params.isActive) {
        const revoked = await tx
          .update(userSessions)
          .set({ revokedAt: new Date() })
          .where(and(eq(userSessions.userId, targetUser.id), isNull(userSessions.revokedAt)))
          .returning({ id: userSessions.id });
        revokedCount = revoked.length;
      }

      await tx.insert(adminAuditLogs).values({
        adminId: params.adminId,
        targetUserId: targetUser.id,
        targetTenantId: targetUser.tenantId,
        action: 'TOGGLE_USER_STATUS',
        reason: params.isActive ? 'Aktivasi Akun oleh Admin' : 'Penonaktifan Akun oleh Admin',
        metadata: JSON.stringify({
          targetEmail: targetUser.email,
          newStatus: params.isActive ? 'active' : 'inactive',
          revokedSessions: revokedCount,
        }),
      });

      return { targetUser, revokedCount };
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'USER_NOT_FOUND') {
      throw error;
    }
    console.error('Database transaction failed (toggleUserStatusAsAdmin):', error);
    throw new Error('Gagal mengubah status akun pengguna.', { cause: error });
  }
}

export async function getTenantOverview(tenantId: number, userId: number): Promise<TenantOverviewResponse | null> {
  try {
    const now = new Date();
    const [tenantRows, teamRows, sessionRows] = await Promise.all([
      db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1),
      db.select().from(users).where(eq(users.tenantId, tenantId)).orderBy(users.role, users.name),
      db
        .select()
        .from(userSessions)
        .where(
          and(
            eq(userSessions.userId, userId),
            isNull(userSessions.revokedAt),
            gt(userSessions.expiresAt, now)
          )
        )
        .orderBy(desc(userSessions.lastUsedAt)),
    ]);

    const t = tenantRows[0];
    if (!t) return null;

    const sessions: SessionMeta[] = sessionRows.map((s) => ({
      id: s.id,
      deviceInfo: s.deviceInfo,
      expiresAt: s.expiresAt.toISOString(),
      lastUsedAt: s.lastUsedAt.toISOString(),
    }));

    return {
      tenant: {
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
      },
      team: teamRows.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role as UserRole,
        isActive: u.isActive,
        mustChangePassword: u.mustChangePassword,
        lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      })),
      sessions,
    };
  } catch (error) {
    console.error('Database query failed (getTenantOverview):', error);
    throw new Error('Gagal memuat ringkasan tenant.', { cause: error });
  }
}
