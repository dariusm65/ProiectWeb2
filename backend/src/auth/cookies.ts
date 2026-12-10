import crypto from 'node:crypto';
import type { CookieOptions } from 'express';

export const SESSION_COOKIE_NAME = 'p39_session';
export const CSRF_COOKIE_NAME = 'p39_csrf';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const CSRF_TTL_MS = 2 * 60 * 60 * 1000;

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function hmacHex(secret: string, payload: string): string {
  return crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
}

function safeHexEqual(aHex: string, bHex: string): boolean {
  if (aHex.length !== bHex.length || aHex.length % 2 !== 0) {
    return false;
  }
  const aBuf = Buffer.from(aHex, 'hex');
  const bBuf = Buffer.from(bHex, 'hex');
  if (aBuf.length !== bBuf.length || aBuf.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function createSessionTokens(sessionSecret: string): {
  cookieValue: string;
  tokenHash: string;
  expiresAt: Date;
} {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const sig = hmacHex(sessionSecret, rawToken);
  return {
    cookieValue: `${rawToken}.${sig}`,
    tokenHash: sha256Hex(rawToken),
    expiresAt: new Date(Date.now() + SESSION_TTL_MS)
  };
}

export function parseSessionCookie(
  cookieValue: string | undefined,
  sessionSecret: string
): { tokenHash: string } | null {
  if (!cookieValue) {
    return null;
  }
  const parts = cookieValue.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [rawToken, providedSig] = parts;
  if (!rawToken || !providedSig || rawToken.length !== 64) {
    return null;
  }
  const expectedSig = hmacHex(sessionSecret, rawToken);
  if (!safeHexEqual(providedSig, expectedSig)) {
    return null;
  }
  return { tokenHash: sha256Hex(rawToken) };
}

export function createCsrfPair(csrfSecret: string): {
  nonce: string;
  csrfToken: string;
} {
  const nonce = crypto.randomBytes(24).toString('hex');
  const sig = hmacHex(csrfSecret, `csrf:${nonce}`);
  return {
    nonce,
    csrfToken: `${nonce}.${sig}`
  };
}

export function verifyCsrfPair(
  cookieNonce: string | undefined,
  headerToken: string | undefined,
  csrfSecret: string
): boolean {
  if (!cookieNonce || !headerToken) {
    return false;
  }
  const parts = headerToken.split('.');
  if (parts.length !== 2) {
    return false;
  }
  const [headerNonce, providedSig] = parts;
  if (!headerNonce || !providedSig || headerNonce !== cookieNonce) {
    return false;
  }
  const expectedSig = hmacHex(csrfSecret, `csrf:${cookieNonce}`);
  return safeHexEqual(providedSig, expectedSig);
}

export function buildSessionCookieOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS
  };
}

export function buildClearSessionCookieOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/'
  };
}

export function buildCsrfCookieOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: CSRF_TTL_MS
  };
}
