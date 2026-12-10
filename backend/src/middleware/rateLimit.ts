import type { RequestHandler } from 'express';
import type pg from 'pg';
import type { AppConfig } from '../config.js';

export function createDbAuthRateLimiter(
  pool: pg.Pool,
  config: AppConfig
): RequestHandler {
  return async (req, res, next) => {
    try {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const bucketKey = `${req.baseUrl}${req.path}:${clientIp}`;

      const result = await pool.query<{
        attempt_count: number;
        retry_after_seconds: number;
      }>(
        `
        INSERT INTO auth_rate_limits (key, attempt_count, window_start, updated_at)
        VALUES ($1, 1, NOW(), NOW())
        ON CONFLICT (key) DO UPDATE
          SET attempt_count = CASE
                WHEN auth_rate_limits.window_start + ($2::bigint * INTERVAL '1 millisecond') <= NOW()
                THEN 1
                ELSE auth_rate_limits.attempt_count + 1
              END,
              window_start = CASE
                WHEN auth_rate_limits.window_start + ($2::bigint * INTERVAL '1 millisecond') <= NOW()
                THEN NOW()
                ELSE auth_rate_limits.window_start
              END,
              updated_at = NOW()
        RETURNING
          attempt_count,
          GREATEST(
            1,
            CEIL(
              EXTRACT(
                EPOCH FROM (
                  window_start + ($2::bigint * INTERVAL '1 millisecond') - NOW()
                )
              )
            )
          )::int AS retry_after_seconds
        `,
        [bucketKey, config.authRateLimitWindowMs]
      );

      const row = result.rows[0];
      if (row && row.attempt_count > config.authRateLimitMax) {
        res.setHeader('Retry-After', String(row.retry_after_seconds));
        res.status(429).json({
          error: 'Too many authentication attempts. Wait before trying again.',
          retryAfterSeconds: row.retry_after_seconds
        });
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
