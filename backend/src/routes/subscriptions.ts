import crypto from 'node:crypto';
import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import type { AppConfig, UserRole } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const upsertSubscriptionSchema = z.object({
  preferredSector: z.enum(['all', '1', '2', '3', '4', '5', '6']).default('all'),
  minMagnitude: z.number().min(1).max(10).default(5.0),
  notifyFeltInBucharest: z.boolean().default(true),
  isActive: z.boolean().default(true)
});

interface SubscriptionRow {
  id: string;
  user_id: string;
  email: string;
  preferred_sector: string;
  min_magnitude: string;
  notify_felt_in_bucharest: boolean;
  is_active: boolean;
  updated_at: Date;
}

function mapSubscription(row: SubscriptionRow) {
  return {
    id: row.id,
    email: row.email,
    preferredSector: row.preferred_sector,
    minMagnitude: Number(row.min_magnitude),
    notifyFeltInBucharest: row.notify_felt_in_bucharest,
    isActive: row.is_active,
    updatedAt: row.updated_at.toISOString()
  };
}

export function createSubscriptionsRouter(pool: pg.Pool, config: AppConfig): Router {
  const router = Router();

  router.get('/me', requireAuth(pool, config), async (req, res, next) => {
    try {
      const user = req.authUser!;
      const subRes = await pool.query<SubscriptionRow>(
        `SELECT id, user_id, email, preferred_sector, min_magnitude,
                notify_felt_in_bucharest, is_active, updated_at
         FROM subscriptions
         WHERE user_id = $1
         LIMIT 1`,
        [user.id]
      );

      res.status(200).json({
        subscription: subRes.rows[0] ? mapSubscription(subRes.rows[0]) : null,
        role: user.role
      });
    } catch (err) {
      next(err);
    }
  });

  router.put(
    '/me',
    requireAuth(pool, config),
    validateBody(upsertSubscriptionSchema),
    async (req, res, next) => {
      try {
        const user = req.authUser!;
        const body = req.body as z.infer<typeof upsertSubscriptionSchema>;
        const unsubTokenHash = crypto
          .createHash('sha256')
          .update(crypto.randomBytes(32).toString('hex'))
          .digest('hex');

        const upsertRes = await pool.query<SubscriptionRow>(
          `INSERT INTO subscriptions (
             user_id, email, preferred_sector, min_magnitude,
             notify_felt_in_bucharest, is_active, unsubscribe_token_hash
           ) VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (user_id, email) DO UPDATE SET
             preferred_sector = EXCLUDED.preferred_sector,
             min_magnitude = EXCLUDED.min_magnitude,
             notify_felt_in_bucharest = EXCLUDED.notify_felt_in_bucharest,
             is_active = EXCLUDED.is_active,
             unsubscribe_token_hash = COALESCE(subscriptions.unsubscribe_token_hash, EXCLUDED.unsubscribe_token_hash),
             updated_at = NOW()
           RETURNING id, user_id, email, preferred_sector, min_magnitude,
                     notify_felt_in_bucharest, is_active, updated_at`,
          [
            user.id,
            user.email,
            body.preferredSector,
            body.minMagnitude,
            body.notifyFeltInBucharest,
            body.isActive,
            unsubTokenHash
          ]
        );

        let effectiveRole: UserRole = user.role;
        if (body.isActive && user.role === 'visitor') {
          const promoted = await pool.query<{ role: UserRole }>(
            `UPDATE users
             SET role = 'subscriber', updated_at = NOW()
             WHERE id = $1 AND role = 'visitor'
             RETURNING role`,
            [user.id]
          );
          if (promoted.rows[0]) {
            effectiveRole = promoted.rows[0].role;
          }
        }

        res.status(200).json({
          subscription: mapSubscription(upsertRes.rows[0]!),
          role: effectiveRole
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete('/me', requireAuth(pool, config), async (req, res, next) => {
    try {
      const user = req.authUser!;
      const updated = await pool.query<SubscriptionRow>(
        `UPDATE subscriptions
         SET is_active = FALSE, updated_at = NOW()
         WHERE user_id = $1
         RETURNING id, user_id, email, preferred_sector, min_magnitude,
                   notify_felt_in_bucharest, is_active, updated_at`,
        [user.id]
      );

      res.status(200).json({
        subscription: updated.rows[0] ? mapSubscription(updated.rows[0]) : null,
        role: user.role
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/unsubscribe', async (req, res, next) => {
    try {
      const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
      if (!token) {
        res.status(400).json({ error: 'Unsubscribe token is required.' });
        return;
      }
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const updated = await pool.query<{ id: string }>(
        `UPDATE subscriptions
         SET is_active = FALSE, updated_at = NOW()
         WHERE unsubscribe_token_hash = $1
         RETURNING id`,
        [tokenHash]
      );

      if (!updated.rows[0]) {
        res.status(404).json({ error: 'Invalid or expired unsubscribe token.' });
        return;
      }

      res.status(200).json({ unsubscribed: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
