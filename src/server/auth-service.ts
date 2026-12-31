import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Request, Response } from 'express';
import type { UserRole } from '../types/kasirlaba.ts';

export const REFRESH_COOKIE_NAME = 'kasirlaba_rt';
export const ACCESS_TOKEN_EXPIRY = '15m';
export const REFRESH_WINDOW_DAYS = 180;

// Never hardcode a signing secret: read from environment or generate an ephemeral runtime secret.
const runtimeFallbackSecret = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : runtimeFallbackSecret;
}

export interface AccessTokenPayload {
  sub: number;
  sid: number;
  role: UserRole;
  tenantId: number | null;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: ACCESS_TOKEN_EXPIRY,
    issuer: 'kasirlaba',
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      issuer: 'kasirlaba',
    });
    if (typeof decoded !== 'object' || decoded === null) return null;
    const sub = Number(decoded.sub);
    const sid = Number((decoded as Record<string, unknown>).sid);
    const role = (decoded as Record<string, unknown>).role as UserRole;
    const rawTenantId = (decoded as Record<string, unknown>).tenantId;
    const tenantId = rawTenantId === null || rawTenantId === undefined ? null : Number(rawTenantId);
    if (!Number.isInteger(sub) || !Number.isInteger(sid)) return null;
    return { sub, sid, role, tenantId };
  } catch {
    return null;
  }
}

export function generateOpaqueRefreshToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashRefreshToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function timingSafeHashEqual(hashA: string, hashB: string): boolean {
  const bufA = Buffer.from(hashA, 'utf8');
  const bufB = Buffer.from(hashB, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isRequestHttps(req: Request): boolean {
  const protoHeader = req.headers['x-forwarded-proto'];
  if (typeof protoHeader === 'string' && protoHeader.trim().length > 0) {
    return protoHeader.split(',')[0].trim().toLowerCase() === 'https';
  }
  if (req.secure) return true;

  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.startsWith('https://')) return true;

  const referer = req.headers.referer;
  if (typeof referer === 'string' && referer.startsWith('https://')) return true;

  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  const isLocalHost = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  if (!isLocalHost && process.env.APP_URL?.startsWith('https://')) {
    return true;
  }

  return false;
}

export function setRefreshTokenCookie(req: Request, res: Response, rawToken: string, expiresAt: Date): void {
  const maxAgeSeconds = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  const https = isRequestHttps(req);
  const parts = [
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/api',
    `Max-Age=${maxAgeSeconds}`,
    `Expires=${expiresAt.toUTCString()}`,
    'HttpOnly',
  ];

  if (https) {
    // Cloud Run / HTTPS iframe-compatible secure cookie
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    // Local HTTP development fallback
    parts.push('SameSite=Lax');
  }

  res.append('Set-Cookie', parts.join('; '));
}

export function clearRefreshTokenCookie(req: Request, res: Response): void {
  const https = isRequestHttps(req);
  const paths = ['/api', '/api/auth'];

  for (const cookiePath of paths) {
    const parts = [
      `${REFRESH_COOKIE_NAME}=`,
      `Path=${cookiePath}`,
      'Max-Age=0',
      'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
      'HttpOnly',
    ];

    if (https) {
      parts.push('Secure', 'SameSite=None', 'Partitioned');
    } else {
      parts.push('SameSite=Lax');
    }

    res.append('Set-Cookie', parts.join('; '));
  }
}

/**
 * CSRF protection for cookie-authenticated mutating routes:
 * requires either X-Requested-With custom header or a matching Origin host.
 */
export function hasValidCsrfCheck(req: Request): boolean {
  const xrw = req.headers['x-requested-with'];
  if (typeof xrw === 'string' && xrw.toLowerCase() === 'xmlhttprequest') {
    return true;
  }

  const origin = req.headers.origin;
  if (!origin || typeof origin !== 'string') return false;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    return Boolean(expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}
