import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { createTestPool, makeTestConfig } from './helpers/db.js';

describe('Health endpoint and OpenAPI docs', () => {
  let pool: pg.Pool;

  beforeAll(async () => {
    pool = createTestPool();
    await runMigrations(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('GET /api/health returns 200 when PostgreSQL 16 is reachable and sets Helmet headers', async () => {
    const app = createApp({ pool, config: makeTestConfig() });
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: 'ok',
      db: 'up'
    });
    expect(typeof res.body.timestamp).toBe('string');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('GET /api/health returns 503 when PostgreSQL is unreachable without leaking credentials', async () => {
    const brokenPool = new pg.Pool({
      connectionString: 'postgresql://postgres:secretpass@127.0.0.1:59999/nonexistent',
      connectionTimeoutMillis: 300
    });

    try {
      const app = createApp({ pool: brokenPool, config: makeTestConfig() });
      const res = await request(app).get('/api/health');

      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({
        status: 'degraded',
        db: 'down'
      });
      expect(JSON.stringify(res.body)).not.toContain('secretpass');
    } finally {
      await brokenPool.end();
    }
  });

  it('serves OpenAPI 3 specification JSON and Swagger UI at /api/docs', async () => {
    const app = createApp({ pool, config: makeTestConfig() });

    const jsonRes = await request(app).get('/api/docs.json');
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.body.openapi).toMatch(/^3\.0\./);
    expect(jsonRes.body.paths['/api/health']).toBeDefined();
    expect(jsonRes.body.paths['/api/auth/login']).toBeDefined();

    const uiRes = await request(app).get('/api/docs/');
    expect(uiRes.status).toBe(200);
    expect(uiRes.text).toContain('Swagger UI');
  });
});
