import express, { type Express } from 'express';
import type pg from 'pg';
import type { AppConfig } from './config.js';

export interface AppDependencies {
  pool: pg.Pool;
  config: AppConfig;
  staticDir?: string;
}

export function createApp(_deps: AppDependencies): Express {
  const app = express();
  app.use((_req, res) => {
    res.status(501).json({ error: 'Not implemented yet' });
  });
  return app;
}
