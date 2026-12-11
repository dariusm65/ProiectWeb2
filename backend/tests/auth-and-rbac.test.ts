import type { Express } from 'express';
import type pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { UserRole } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedTestRoles } from '../src/seed.js';
import { createTestPool, makeTestConfig, resetMutableTables } from './helpers/db.js';

const SEED_ENV: NodeJS.ProcessEnv = {
  SEED_VISITOR_EMAIL: 'visitor.matrix@p39-bucuresti.local',
  SEED_VISITOR_PASSWORD: 'VisitorMatrixPassword!2026',
  SEED_SUBSCRIBER_EMAIL: 'subscriber.matrix@p39-bucuresti.local',
  SEED_SUBSCRIBER_PASSWORD: 'SubscriberMatrixPassword!2026',
  SEED_CURATOR_EMAIL: 'curator.matrix@p39-bucuresti.local',
  SEED_CURATOR_PASSWORD: 'CuratorMatrixPassword!2026',
  SEED_ADMIN_EMAIL: 'admin.matrix@p39-bucuresti.local',
  SEED_ADMIN_PASSWORD: 'AdminMatrixPassword!2026'
};

async function fetchCsrf(agent: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agent.get('/api/auth/csrf');
  expect(res.status).toBe(200);
  expect(typeof res.body.csrfToken).toBe('string');
  return res.body.csrfToken as string;
}

describe('Cookie sessions, CSRF protection, PostgreSQL rate limiting, and live-DB RBAC matrix', () => {
  let pool: pg.Pool;
  let app: Express;

  beforeAll(async () => {
    pool = createTestPool();
    await runMigrations(pool);
  });

  beforeEach(async () => {
    await resetMutableTables(pool);
    app = createApp({
      pool,
      config: makeTestConfig({ authRateLimitMax: 4, authRateLimitWindowMs: 60_000 })
    });
  });

  afterAll(async () => {
    await pool.end();
  });

  it('rejects mutating auth requests without a valid CSRF token (403)', async () => {
    const noCsrfRes = await request(app).post('/api/auth/register').send({
      email: 'citizen@p39-bucuresti.local',
      password: 'SafeCitizenPassword!1'
    });
    expect(noCsrfRes.status).toBe(403);

    const agent = request.agent(app);
    await fetchCsrf(agent);
    const tamperedRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', 'tampered.invalidsignature')
      .send({
        email: 'citizen@p39-bucuresti.local',
        password: 'SafeCitizenPassword!1'
      });
    expect(tamperedRes.status).toBe(403);
  });

  it('sets HttpOnly + SameSite=Lax (+ Secure in production) session cookies, hashes DB tokens, and invalidates on logout', async () => {
    const prodApp = createApp({
      pool,
      config: makeTestConfig({
        nodeEnv: 'production',
        cookieSecure: true
      })
    });
    const prodAgent = request.agent(prodApp);
    const prodCsrf = await fetchCsrf(prodAgent);

    const regRes = await prodAgent
      .post('/api/auth/register')
      .set('X-CSRF-Token', prodCsrf)
      .set('X-Forwarded-Proto', 'https')
      .send({
        email: 'NewCitizen@p39-bucuresti.local',
        password: 'SafeCitizenPassword!1'
      });

    expect(regRes.status).toBe(201);
    expect(regRes.body.user).toMatchObject({
      email: 'newcitizen@p39-bucuresti.local',
      role: 'visitor'
    });

    const rawSetCookies = regRes.headers['set-cookie'];
    const setCookies = Array.isArray(rawSetCookies)
      ? rawSetCookies
      : rawSetCookies
        ? [rawSetCookies]
        : [];
    const sessionCookie = setCookies.find((c) => c.startsWith('p39_session='));
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain('HttpOnly');
    expect(sessionCookie).toContain('SameSite=Lax');
    expect(sessionCookie).toContain('Secure');

    const rawCookieValue = decodeURIComponent(
      (sessionCookie?.split(';')[0] ?? '').replace('p39_session=', '')
    );
    const rawTokenPart = rawCookieValue.split('.')[0] ?? '';
    const dbSession = await pool.query<{ token_hash: string }>(
      'SELECT token_hash FROM sessions LIMIT 1'
    );
    expect(dbSession.rows).toHaveLength(1);
    expect(dbSession.rows[0]?.token_hash).not.toBe(rawTokenPart);
    expect(dbSession.rows[0]?.token_hash).not.toBe(rawCookieValue);

    const agent = request.agent(app);
    const csrf = await fetchCsrf(agent);
    const loginRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({
        email: 'newcitizen@p39-bucuresti.local',
        password: 'SafeCitizenPassword!1'
      });
    expect(loginRes.status).toBe(200);

    const meBeforeLogout = await agent.get('/api/auth/me');
    expect(meBeforeLogout.status).toBe(200);

    const logoutCsrf = await fetchCsrf(agent);
    const logoutRes = await agent
      .post('/api/auth/logout')
      .set('X-CSRF-Token', logoutCsrf);
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await agent.get('/api/auth/me');
    expect(meAfterLogout.status).toBe(401);
  });

  it('enforces PostgreSQL-backed auth rate limiting across app instances (429 + Retry-After)', async () => {
    await seedTestRoles(pool, SEED_ENV);

    const agent1 = request.agent(app);
    const csrf1 = await fetchCsrf(agent1);

    for (let i = 0; i < 4; i += 1) {
      const attempt = await agent1
        .post('/api/auth/login')
        .set('X-CSRF-Token', csrf1)
        .send({
          email: SEED_ENV.SEED_VISITOR_EMAIL,
          password: 'WrongPassword!123'
        });
      expect(attempt.status).toBe(401);
    }

    // Create a brand-new Express instance sharing only PostgreSQL to prove persistence across restarts
    const restartedApp = createApp({
      pool,
      config: makeTestConfig({ authRateLimitMax: 4, authRateLimitWindowMs: 60_000 })
    });
    const agent2 = request.agent(restartedApp);
    const csrf2 = await fetchCsrf(agent2);

    const blocked = await agent2
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf2)
      .send({
        email: SEED_ENV.SEED_VISITOR_EMAIL,
        password: SEED_ENV.SEED_VISITOR_PASSWORD
      });

    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);

    const limitRows = await pool.query<{ attempt_count: number }>(
      'SELECT attempt_count FROM auth_rate_limits'
    );
    expect(limitRows.rows.length).toBeGreaterThan(0);
  });

  it('enforces the full 5-actor (unauth + 4 roles) × 4-route 401/403/200 matrix and live-DB role revocation', async () => {
    await seedTestRoles(pool, SEED_ENV);

    const routes = [
      '/api/rbac/visitor',
      '/api/rbac/subscriber',
      '/api/rbac/curator',
      '/api/rbac/admin'
    ] as const;

    const expectedMatrix: Record<
      'unauth' | UserRole,
      Record<(typeof routes)[number], number>
    > = {
      unauth: {
        '/api/rbac/visitor': 401,
        '/api/rbac/subscriber': 401,
        '/api/rbac/curator': 401,
        '/api/rbac/admin': 401
      },
      visitor: {
        '/api/rbac/visitor': 200,
        '/api/rbac/subscriber': 403,
        '/api/rbac/curator': 403,
        '/api/rbac/admin': 403
      },
      subscriber: {
        '/api/rbac/visitor': 200,
        '/api/rbac/subscriber': 200,
        '/api/rbac/curator': 403,
        '/api/rbac/admin': 403
      },
      curator: {
        '/api/rbac/visitor': 200,
        '/api/rbac/subscriber': 200,
        '/api/rbac/curator': 200,
        '/api/rbac/admin': 403
      },
      admin: {
        '/api/rbac/visitor': 200,
        '/api/rbac/subscriber': 200,
        '/api/rbac/curator': 200,
        '/api/rbac/admin': 200
      }
    };

    for (const route of routes) {
      const res = await request(app).get(route);
      expect(res.status, `unauth -> ${route}`).toBe(expectedMatrix.unauth[route]);
    }

    const credentialsByRole: Record<UserRole, { email: string; password: string }> = {
      visitor: {
        email: SEED_ENV.SEED_VISITOR_EMAIL!,
        password: SEED_ENV.SEED_VISITOR_PASSWORD!
      },
      subscriber: {
        email: SEED_ENV.SEED_SUBSCRIBER_EMAIL!,
        password: SEED_ENV.SEED_SUBSCRIBER_PASSWORD!
      },
      curator: {
        email: SEED_ENV.SEED_CURATOR_EMAIL!,
        password: SEED_ENV.SEED_CURATOR_PASSWORD!
      },
      admin: {
        email: SEED_ENV.SEED_ADMIN_EMAIL!,
        password: SEED_ENV.SEED_ADMIN_PASSWORD!
      }
    };

    // High rate limit app so matrix logins don't trip the per-IP auth rate limit
    const matrixApp = createApp({
      pool,
      config: makeTestConfig({ authRateLimitMax: 50, authRateLimitWindowMs: 60_000 })
    });

    let adminAgent: ReturnType<typeof request.agent> | undefined;

    for (const role of ['visitor', 'subscriber', 'curator', 'admin'] as const) {
      const agent = request.agent(matrixApp);
      const csrf = await fetchCsrf(agent);
      const loginRes = await agent
        .post('/api/auth/login')
        .set('X-CSRF-Token', csrf)
        .send(credentialsByRole[role]);
      expect(loginRes.status, `login as ${role}`).toBe(200);
      expect(loginRes.body.user.role).toBe(role);

      for (const route of routes) {
        const res = await agent.get(route);
        expect(res.status, `${role} -> ${route}`).toBe(expectedMatrix[role][route]);
      }

      if (role === 'admin') {
        adminAgent = agent;
      }
    }

    // Live-DB RBAC verification: demote active admin directly in PostgreSQL without clearing cookie
    await pool.query(`UPDATE users SET role = 'visitor' WHERE email = $1`, [
      SEED_ENV.SEED_ADMIN_EMAIL
    ]);

    const afterDemotion = await adminAgent!.get('/api/rbac/admin');
    expect(afterDemotion.status).toBe(403);
  });
});
