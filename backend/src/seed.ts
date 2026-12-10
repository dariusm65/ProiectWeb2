import type pg from 'pg';
import type { UserRole } from './config.js';

export interface SeedResult {
  seeded: Array<{ role: UserRole; email: string }>;
}

export async function seedTestRoles(
  _pool: pg.Pool,
  _env: NodeJS.ProcessEnv = process.env
): Promise<SeedResult> {
  return { seeded: [] };
}
