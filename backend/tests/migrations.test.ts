import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { runMigrations } from '../src/db/migrate.js';
import { createTestPool } from './helpers/db.js';

describe('PostgreSQL 16 startup migrations and initial P39 schema', () => {
  let pool: pg.Pool;

  beforeAll(async () => {
    pool = createTestPool();
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  });

  afterAll(async () => {
    await pool.end();
  });

  it('applies sequential SQL migrations, records checksums, and is idempotent on re-run', async () => {
    const firstRun = await runMigrations(pool);
    expect(firstRun.applied).toContain('001_initial_schema.sql');
    expect(firstRun.skipped).toHaveLength(0);

    const secondRun = await runMigrations(pool);
    expect(secondRun.applied).toHaveLength(0);
    expect(secondRun.skipped).toContain('001_initial_schema.sql');

    const ledger = await pool.query<{ version: string; checksum: string }>(
      'SELECT version, checksum FROM schema_migrations ORDER BY version ASC'
    );
    expect(ledger.rows).toHaveLength(1);
    expect(ledger.rows[0]?.version).toBe('001_initial_schema.sql');
    expect(ledger.rows[0]?.checksum).toMatch(/^[a-f0-9]{64}$/);
  });

  it('enables unaccent and pg_trgm extensions and supports diacritic-insensitive trigram search', async () => {
    const extResult = await pool.query<{ extname: string }>(
      `SELECT extname FROM pg_extension WHERE extname IN ('unaccent', 'pg_trgm') ORDER BY extname ASC`
    );
    expect(extResult.rows.map((r) => r.extname)).toEqual(['pg_trgm', 'unaccent']);

    const searchProbe = await pool.query<{ normalized: string; sim: number }>(
      `SELECT lower(unaccent('Strada Nicolae Bălcescu nr. 12')) AS normalized,
              similarity(lower(unaccent('Strada Nicolae Bălcescu')), 'nicolae balcescu') AS sim`
    );
    expect(searchProbe.rows[0]?.normalized).toBe('strada nicolae balcescu nr. 12');
    expect(Number(searchProbe.rows[0]?.sim)).toBeGreaterThan(0.5);
  });

  it('creates all required auth, rate-limit, and core P39 domain tables with role and risk class constraints', async () => {
    const expectedTables = [
      'alert_deliveries',
      'alert_subscriptions',
      'auth_rate_limits',
      'buildings',
      'earthquakes',
      'felt_reports',
      'geocode_cache',
      'schema_migrations',
      'sessions',
      'users'
    ];

    const tablesResult = await pool.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename ASC`
    );
    expect(tablesResult.rows.map((r) => r.tablename)).toEqual(expectedTables);

    await expect(
      pool.query(
        `INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3)`,
        ['invalid-role@example.com', 'hash', 'superadmin']
      )
    ).rejects.toThrow();

    await expect(
      pool.query(
        `INSERT INTO buildings (external_key, raw_address, normalized_address, search_address, seismic_risk_class)
         VALUES ($1, $2, $3, $4, $5)`,
        ['b-invalid', 'Str. Test 1', 'Strada Test 1', 'strada test 1', 'RsV']
      )
    ).rejects.toThrow();
  });
});
