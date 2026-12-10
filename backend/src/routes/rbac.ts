import { Router } from 'express';
import type pg from 'pg';
import type { AppConfig } from '../config.js';
import { requireRole } from '../middleware/auth.js';

export function createRbacRouter(pool: pg.Pool, config: AppConfig): Router {
  const router = Router();

  router.get(
    '/visitor',
    requireRole(pool, config, 'visitor', 'subscriber', 'curator', 'admin'),
    (req, res) => {
      res.status(200).json({
        ok: true,
        tier: 'visitor',
        role: req.authUser!.role
      });
    }
  );

  router.get(
    '/subscriber',
    requireRole(pool, config, 'subscriber', 'curator', 'admin'),
    (req, res) => {
      res.status(200).json({
        ok: true,
        tier: 'subscriber',
        role: req.authUser!.role
      });
    }
  );

  router.get(
    '/curator',
    requireRole(pool, config, 'curator', 'admin'),
    (req, res) => {
      res.status(200).json({
        ok: true,
        tier: 'curator',
        role: req.authUser!.role
      });
    }
  );

  router.get(
    '/admin',
    requireRole(pool, config, 'admin'),
    (req, res) => {
      res.status(200).json({
        ok: true,
        tier: 'admin',
        role: req.authUser!.role
      });
    }
  );

  return router;
}
