import type pg from 'pg';

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

export async function runMigrations(
  _pool: pg.Pool,
  _migrationsDir?: string
): Promise<MigrationResult> {
  return { applied: [], skipped: [] };
}
