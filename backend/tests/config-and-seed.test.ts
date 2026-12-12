import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BUCHAREST_REFERENCE_CITY, parseConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedTestRoles } from '../src/seed.js';
import { createTestPool, resetMutableTables, TEST_DATABASE_URL } from './helpers/db.js';

describe('Fail-fast secret validation and idempotent 4-role production seed', () => {
  let pool: pg.Pool;

  beforeAll(async () => {
    pool = createTestPool();
    await runMigrations(pool);
  });

  beforeEach(async () => {
    await resetMutableTables(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('fails fast when required secrets are missing or too short (no fallback secrets)', () => {
    expect(() =>
      parseConfig({
        NODE_ENV: 'production',
        DATABASE_URL: TEST_DATABASE_URL
      })
    ).toThrow(/SESSION_SECRET|CSRF_SECRET/);

    expect(() =>
      parseConfig({
        NODE_ENV: 'production',
        DATABASE_URL: TEST_DATABASE_URL,
        SESSION_SECRET: 'too-short',
        CSRF_SECRET: 'also-too-short',
        SMTP_HOST: 'smtp-relay.brevo.com',
        SMTP_PORT: '587',
        SMTP_FROM: 'alerts@p39-bucuresti.duckdns.org'
      })
    ).toThrow();

    expect(() =>
      parseConfig({
        NODE_ENV: 'production',
        DATABASE_URL: TEST_DATABASE_URL,
        SESSION_SECRET: 'replace-with-at-least-32-char-random-session-secret',
        CSRF_SECRET: 'a'.repeat(40),
        SMTP_HOST: 'smtp-relay.brevo.com',
        SMTP_PORT: '587',
        SMTP_FROM: 'alerts@p39-bucuresti.duckdns.org'
      })
    ).toThrow(/SESSION_SECRET/);
  });

  it('fails fast in production when SMTP transport settings are missing', () => {
    expect(() =>
      parseConfig({
        NODE_ENV: 'production',
        DATABASE_URL: TEST_DATABASE_URL,
        SESSION_SECRET: 's'.repeat(40),
        CSRF_SECRET: 'c'.repeat(40)
      })
    ).toThrow(/SMTP_HOST|SMTP_FROM/);
  });

  it('idempotently seeds one account per role from environment variables without hardcoding', async () => {
    const seedEnv: NodeJS.ProcessEnv = {
      SEED_VISITOR_EMAIL: 'visitor.seed@p39-bucuresti.local',
      SEED_VISITOR_PASSWORD: 'VisitorTestPassword!2026',
      SEED_SUBSCRIBER_EMAIL: 'subscriber.seed@p39-bucuresti.local',
      SEED_SUBSCRIBER_PASSWORD: 'SubscriberTestPassword!2026',
      SEED_CURATOR_EMAIL: 'curator.seed@p39-bucuresti.local',
      SEED_CURATOR_PASSWORD: 'CuratorTestPassword!2026',
      SEED_ADMIN_EMAIL: 'admin.seed@p39-bucuresti.local',
      SEED_ADMIN_PASSWORD: 'AdminTestPassword!2026'
    };

    const first = await seedTestRoles(pool, seedEnv);
    expect(first.seeded.map((u) => u.role)).toEqual([
      'visitor',
      'subscriber',
      'curator',
      'admin'
    ]);

    const second = await seedTestRoles(pool, seedEnv);
    expect(second.seeded).toHaveLength(4);

    const dbUsers = await pool.query<{ email: string; role: string; password_hash: string }>(
      'SELECT email, role, password_hash FROM users ORDER BY email ASC'
    );
    expect(dbUsers.rows).toHaveLength(4);
    for (const row of dbUsers.rows) {
      expect(row.password_hash).not.toContain('Password!2026');
    }

    await expect(seedTestRoles(pool, {})).rejects.toThrow(/SEED_VISITOR_EMAIL/);
  });

  it('defaults reference city coordinates to Bucharest (44.4268, 26.1025) and accepts valid coordinate overrides', () => {
    expect(BUCHAREST_REFERENCE_CITY).toEqual({
      name: 'Bucharest',
      lat: 44.4268,
      lng: 26.1025
    });

    const defaultCfg = parseConfig({
      NODE_ENV: 'development',
      DATABASE_URL: TEST_DATABASE_URL,
      SESSION_SECRET: 's'.repeat(40),
      CSRF_SECRET: 'c'.repeat(40)
    });
    expect(defaultCfg.referenceCity).toEqual({
      name: 'Bucharest',
      lat: 44.4268,
      lng: 26.1025
    });
    expect(defaultCfg.infpFeedUrl).toBe(
      'https://eida-sc3.infp.ro/fdsnws/event/1/query?format=text&minlat=43.5&maxlat=48.5&minlon=20.0&maxlon=30.0&orderby=time&limit=50'
    );

    const overriddenCfg = parseConfig({
      NODE_ENV: 'development',
      DATABASE_URL: TEST_DATABASE_URL,
      SESSION_SECRET: 's'.repeat(40),
      CSRF_SECRET: 'c'.repeat(40),
      REFERENCE_CITY_NAME: 'București',
      REFERENCE_CITY_LAT: '44.4268',
      REFERENCE_CITY_LNG: '26.1025'
    });
    expect(overriddenCfg.referenceCity).toEqual({
      name: 'București',
      lat: 44.4268,
      lng: 26.1025
    });
  });
});
