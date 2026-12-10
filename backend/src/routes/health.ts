import { Router } from 'express';
import type pg from 'pg';

export function createHealthRouter(pool: pg.Pool): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    try {
      await pool.query('SELECT 1 AS ok');
      res.status(200).json({
        status: 'ok',
        db: 'up',
        timestamp: new Date().toISOString()
      });
    } catch {
      res.status(503).json({
        status: 'degraded',
        db: 'down',
        timestamp: new Date().toISOString()
      });
    }
  });

  return router;
}
