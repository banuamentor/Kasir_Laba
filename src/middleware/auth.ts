import type { NextFunction, Request, Response } from 'express';
import {
  REFRESH_COOKIE_NAME,
  hashRefreshToken,
  timingSafeHashEqual,
  verifyAccessToken,
} from '../server/auth-service.ts';
import { findActiveSessionForAuth } from '../db/repository.ts';
import type { AuthUser } from '../types/kasirlaba.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  sessionId?: number;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk kembali.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Token akses kedaluwarsa atau tidak valid.', code: 'TOKEN_EXPIRED' });
    return;
  }

  try {
    const active = await findActiveSessionForAuth(payload.sid, payload.sub);
    if (!active) {
      res.status(401).json({
        error: 'Sesi Anda telah diakhiri atau direset oleh admin. Silakan masuk kembali.',
        code: 'SESSION_REVOKED',
      });
      return;
    }

    // If HttpOnly session cookie is attached by browser, enforce constant-time binding to the active DB session.
    // When running inside a cross-site preview iframe where browser privacy blocks third-party cookies,
    // the short-lived signed Bearer JWT is still strictly verified against user_sessions.revoked_at IS NULL in Cloud SQL.
    const rawCookie = req.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof rawCookie === 'string' && rawCookie.length > 0) {
      const cookieHash = hashRefreshToken(rawCookie);
      if (!timingSafeHashEqual(cookieHash, active.session.refreshTokenHash)) {
        res.status(401).json({
          error: 'Sesi perangkat tidak cocok atau telah diperbarui. Silakan masuk kembali.',
          code: 'SESSION_MISMATCH',
        });
        return;
      }
    }

    if (!active.record.isActive) {
      res.status(403).json({
        error: 'Akun Anda sedang dinonaktifkan. Hubungi Owner atau Super Admin KasirLaba.',
        code: 'ACCOUNT_INACTIVE',
      });
      return;
    }

    if (active.tenant && !active.tenant.isActive) {
      res.status(403).json({
        error: 'Tenant usaha Anda sedang dinonaktifkan.',
        code: 'TENANT_INACTIVE',
      });
      return;
    }

    // Prevent stale token role or tenant drift
    if (payload.role !== active.authUser.role || payload.tenantId !== active.authUser.tenantId) {
      res.status(401).json({
        error: 'Hak akses akun Anda telah diperbarui. Silakan masuk kembali.',
        code: 'SESSION_REVOKED',
      });
      return;
    }

    req.authUser = active.authUser;
    req.sessionId = active.session.id;
    next();
  } catch (error) {
    console.error('Auth middleware database error:', error);
    res.status(500).json({ error: 'Terjadi gangguan saat memverifikasi sesi.' });
  }
}

export function requireSuperAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.authUser || req.authUser.role !== 'super_admin') {
    res.status(403).json({ error: 'Akses ditolak. Khusus Super Admin KasirLaba.' });
    return;
  }
  next();
}

export function requireTenantMember(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.authUser || !req.authUser.tenantId || req.authUser.role === 'super_admin') {
    res.status(403).json({ error: 'Akses khusus pengguna tenant UMKM (Owner atau Kasir).' });
    return;
  }
  next();
}

export function requireOwner(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.authUser || req.authUser.role !== 'owner' || !req.authUser.tenantId) {
    res.status(403).json({ error: 'Akses ditolak. Fitur ini khusus Owner UMKM.' });
    return;
  }
  next();
}
