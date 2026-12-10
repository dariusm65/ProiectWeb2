import type { Request, RequestHandler } from 'express';
import type pg from 'pg';
import { parseSessionCookie, SESSION_COOKIE_NAME } from '../auth/cookies.js';
import type { AppConfig, UserRole } from '../config.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  sessionId: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    authUser?: AuthenticatedUser;
  }
}

export async function resolveLiveSessionUser(
  req: Request,
  pool: pg.Pool,
  config: AppConfig
): Promise<AuthenticatedUser | null> {
  const rawCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const parsed = parseSessionCookie(rawCookie, config.sessionSecret);
  if (!parsed) {
    return null;
  }

  const result = await pool.query<{
    session_id: string;
    user_id: string;
    email: string;
    role: UserRole;
  }>(
    `
    SELECT
      s.id AS session_id,
      u.id AS user_id,
      u.email AS email,
      u.role AS role
    FROM sessions s
    INNER JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = $1
      AND s.expires_at > NOW()
    LIMIT 1
    `,
    [parsed.tokenHash]
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }

  return {
    id: row.user_id,
    email: row.email,
    role: row.role,
    sessionId: row.session_id
  };
}

export function requireAuth(pool: pg.Pool, config: AppConfig): RequestHandler {
  return async (req, res, next) => {
    try {
      const user = await resolveLiveSessionUser(req, pool, config);
      if (!user) {
        res.status(401).json({
          error: 'Authentication required. Sign in to access this resource.'
        });
        return;
      }
      req.authUser = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireRole(
  pool: pg.Pool,
  config: AppConfig,
  ...allowedRoles: UserRole[]
): RequestHandler {
  return async (req, res, next) => {
    try {
      const user = await resolveLiveSessionUser(req, pool, config);
      if (!user) {
        res.status(401).json({
          error: 'Authentication required. Sign in to access this resource.'
        });
        return;
      }
      if (!allowedRoles.includes(user.role)) {
        res.status(403).json({
          error: 'Your account role does not have permission for this action.',
          requiredRoles: allowedRoles,
          currentRole: user.role
        });
        return;
      }
      req.authUser = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}
