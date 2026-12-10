import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import {
  buildClearSessionCookieOptions,
  buildSessionCookieOptions,
  createSessionTokens,
  parseSessionCookie,
  SESSION_COOKIE_NAME
} from '../auth/cookies.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import type { AppConfig, UserRole } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { issueCsrfHandler, requireCsrf } from '../middleware/csrf.js';
import { createDbAuthRateLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';

const credentialsSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Enter a valid email address.')
    .max(254)
    .transform((v) => v.toLowerCase()),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password must be at most 128 characters.')
});

// Precomputed dummy hash so non-existent email logins still perform full scrypt work
const DUMMY_SCRYPT_HASH =
  'scrypt$0123456789abcdef0123456789abcdef$' + '00'.repeat(64);

export function createAuthRouter(pool: pg.Pool, config: AppConfig): Router {
  const router = Router();
  const rateLimit = createDbAuthRateLimiter(pool, config);
  const csrfCheck = requireCsrf(config);

  router.get('/csrf', issueCsrfHandler(config));

  router.post(
    '/register',
    csrfCheck,
    rateLimit,
    validateBody(credentialsSchema),
    async (req, res, next) => {
      try {
        const { email, password } = req.body as z.infer<typeof credentialsSchema>;
        const passwordHash = await hashPassword(password);

        let userRow: { id: string; email: string; role: UserRole } | undefined;
        try {
          const insertUser = await pool.query<{
            id: string;
            email: string;
            role: UserRole;
          }>(
            `
            INSERT INTO users (email, password_hash, role)
            VALUES ($1, $2, 'visitor')
            RETURNING id, email, role
            `,
            [email, passwordHash]
          );
          userRow = insertUser.rows[0];
        } catch (err) {
          const pgErr = err as { code?: string };
          if (pgErr.code === '23505') {
            res.status(409).json({
              error: 'An account with this email address already exists. Sign in instead.'
            });
            return;
          }
          throw err;
        }

        if (!userRow) {
          throw new Error('Failed to create user record');
        }

        const priorCookie = parseSessionCookie(
          req.cookies?.[SESSION_COOKIE_NAME] as string | undefined,
          config.sessionSecret
        );
        if (priorCookie) {
          await pool.query('DELETE FROM sessions WHERE token_hash = $1', [
            priorCookie.tokenHash
          ]);
        }

        const session = createSessionTokens(config.sessionSecret);
        await pool.query(
          `
          INSERT INTO sessions (user_id, token_hash, ip_address, user_agent, expires_at)
          VALUES ($1, $2, $3, $4, $5)
          `,
          [
            userRow.id,
            session.tokenHash,
            req.ip ?? null,
            req.get('User-Agent') ?? null,
            session.expiresAt
          ]
        );

        res.cookie(
          SESSION_COOKIE_NAME,
          session.cookieValue,
          buildSessionCookieOptions(config.cookieSecure)
        );

        res.status(201).json({
          user: {
            id: userRow.id,
            email: userRow.email,
            role: userRow.role
          }
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/login',
    csrfCheck,
    rateLimit,
    validateBody(credentialsSchema),
    async (req, res, next) => {
      try {
        const { email, password } = req.body as z.infer<typeof credentialsSchema>;

        const userResult = await pool.query<{
          id: string;
          email: string;
          password_hash: string;
          role: UserRole;
        }>(
          'SELECT id, email, password_hash, role FROM users WHERE email = $1 LIMIT 1',
          [email]
        );

        const user = userResult.rows[0];
        const passwordValid = await verifyPassword(
          password,
          user ? user.password_hash : DUMMY_SCRYPT_HASH
        );

        if (!user || !passwordValid) {
          res.status(401).json({
            error: 'Invalid email address or password. Check your credentials and try again.'
          });
          return;
        }

        const priorCookie = parseSessionCookie(
          req.cookies?.[SESSION_COOKIE_NAME] as string | undefined,
          config.sessionSecret
        );
        if (priorCookie) {
          await pool.query('DELETE FROM sessions WHERE token_hash = $1', [
            priorCookie.tokenHash
          ]);
        }

        const session = createSessionTokens(config.sessionSecret);
        await pool.query(
          `
          INSERT INTO sessions (user_id, token_hash, ip_address, user_agent, expires_at)
          VALUES ($1, $2, $3, $4, $5)
          `,
          [
            user.id,
            session.tokenHash,
            req.ip ?? null,
            req.get('User-Agent') ?? null,
            session.expiresAt
          ]
        );

        res.cookie(
          SESSION_COOKIE_NAME,
          session.cookieValue,
          buildSessionCookieOptions(config.cookieSecure)
        );

        res.status(200).json({
          user: {
            id: user.id,
            email: user.email,
            role: user.role
          }
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/logout',
    csrfCheck,
    requireAuth(pool, config),
    async (req, res, next) => {
      try {
        if (req.authUser) {
          await pool.query('DELETE FROM sessions WHERE id = $1', [
            req.authUser.sessionId
          ]);
        }
        res.clearCookie(
          SESSION_COOKIE_NAME,
          buildClearSessionCookieOptions(config.cookieSecure)
        );
        res.status(200).json({ ok: true });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/me', requireAuth(pool, config), (req, res) => {
    const u = req.authUser!;
    res.status(200).json({
      user: {
        id: u.id,
        email: u.email,
        role: u.role
      }
    });
  });

  return router;
}
