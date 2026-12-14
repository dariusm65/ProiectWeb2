import type pg from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { dispatchSeismicAlerts, type MailTransport } from '../src/alerts/mailer.js';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { ingestSeismicEvent } from '../src/ingest/infp.js';
import { createTestPool, makeTestConfig, resetMutableTables } from './helpers/db.js';

async function getCsrf(agent: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agent.get('/api/auth/csrf');
  expect(res.status).toBe(200);
  return res.body.csrfToken as string;
}

describe('Felt reports, persistent alert subscriptions, and Nodemailer alert dispatch', () => {
  let pool: pg.Pool;
  const config = makeTestConfig();

  beforeAll(async () => {
    pool = createTestPool();
    await runMigrations(pool);
  });

  beforeEach(async () => {
    await resetMutableTables(pool);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('validates, deduplicates, and aggregates anonymous and authenticated "Am simțit" reports', async () => {
    const ingested = await ingestSeismicEvent(
      pool,
      {
        eventId: 'infp-felt-001',
        occurredAt: new Date('2026-12-14T09:42:00Z'),
        magnitude: 5.2,
        magnitudeType: 'ML',
        depthKm: 125,
        lat: 45.78,
        lng: 26.68,
        region: 'Zona seismică Vrancea',
        rawPayload: { source: 'test' }
      },
      config
    );

    const app = createApp({ pool, config });
    const anonAgent = request.agent(app);

    // Missing CSRF should fail
    const noCsrf = await anonAgent.post(`/api/earthquakes/${ingested.id}/felt`).send({
      intensity: 4,
      sector: 'Sector 3'
    });
    expect(noCsrf.status).toBe(403);

    const csrf = await getCsrf(anonAgent);

    // Invalid intensity (1..10)
    const invalidRes = await anonAgent
      .post(`/api/earthquakes/${ingested.id}/felt`)
      .set('X-CSRF-Token', csrf)
      .send({ intensity: 11, sector: 'Sector 3' });
    expect(invalidRes.status).toBe(400);

    // First anonymous submission
    const firstRes = await anonAgent
      .post(`/api/earthquakes/${ingested.id}/felt`)
      .set('X-CSRF-Token', csrf)
      .send({
        intensity: 4,
        sector: 'Sector 3',
        notes: 'Etaj 5, s-a mișcat lustra'
      });
    expect(firstRes.status).toBe(201);
    expect(firstRes.body.report.intensity).toBe(4);
    expect(firstRes.body.report.sector).toBe('Sector 3');

    // Repeat submission from same anonymous reporter updates instead of duplicating
    const repeatRes = await anonAgent
      .post(`/api/earthquakes/${ingested.id}/felt`)
      .set('X-CSRF-Token', csrf)
      .send({
        intensity: 5,
        sector: 'Sector 3',
        notes: 'Actualizat: balans puternic'
      });
    expect(repeatRes.status).toBe(200);
    expect(repeatRes.body.updated).toBe(true);
    expect(repeatRes.body.report.intensity).toBe(5);

    // Authenticated user submission adds a second distinct report
    const userAgent = request.agent(app);
    const userCsrf = await getCsrf(userAgent);
    const regRes = await userAgent
      .post('/api/auth/register')
      .set('X-CSRF-Token', userCsrf)
      .send({ email: 'citizen.felt@p39-bucuresti.local', password: 'StrongPassword!2026' });
    expect(regRes.status).toBe(201);

    const authFeltRes = await userAgent
      .post(`/api/earthquakes/${ingested.id}/felt`)
      .set('X-CSRF-Token', userCsrf)
      .send({
        intensity: 3,
        sector: 'Sector 1',
        approxLat: 44.451,
        approxLng: 26.085
      });
    expect(authFeltRes.status).toBe(201);

    const listRes = await request(app).get(`/api/earthquakes/${ingested.id}/felt`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.total).toBe(2);
    expect(listRes.body.averageIntensity).toBe(4);
    expect(listRes.body.reports).toHaveLength(2);
  });

  it('persists subscriber alert preferences, promotes visitor to subscriber, and supports unsubscribe token', async () => {
    const app = createApp({ pool, config });
    const unauthRes = await request(app).get('/api/subscriptions/me');
    expect(unauthRes.status).toBe(401);

    const agent = request.agent(app);
    const csrf = await getCsrf(agent);
    const regRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'alert.user@p39-bucuresti.local', password: 'StrongPassword!2026' });
    expect(regRes.status).toBe(201);
    expect(regRes.body.user.role).toBe('visitor');

    // CSRF required on PUT
    const noCsrfPut = await agent.put('/api/subscriptions/me').send({
      preferredSector: '2',
      minMagnitude: 5.0,
      notifyFeltInBucharest: true,
      isActive: true
    });
    expect(noCsrfPut.status).toBe(403);

    // Activating subscription promotes visitor -> subscriber
    const putRes = await agent
      .put('/api/subscriptions/me')
      .set('X-CSRF-Token', csrf)
      .send({
        preferredSector: '2',
        minMagnitude: 5.0,
        notifyFeltInBucharest: true,
        isActive: true
      });
    expect(putRes.status).toBe(200);
    expect(putRes.body.subscription.preferredSector).toBe('2');
    expect(putRes.body.subscription.isActive).toBe(true);
    expect(putRes.body.role).toBe('subscriber');

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.role).toBe('subscriber');

    const getSubRes = await agent.get('/api/subscriptions/me');
    expect(getSubRes.status).toBe(200);
    expect(getSubRes.body.subscription.preferredSector).toBe('2');
    expect(getSubRes.body.subscription.minMagnitude).toBe(5);
    expect(getSubRes.body.subscription.notifyFeltInBucharest).toBe(true);

    // Curator role must never be downgraded when updating subscription
    await pool.query("UPDATE users SET role = 'curator' WHERE email = 'alert.user@p39-bucuresti.local'");
    const curatorPut = await agent
      .put('/api/subscriptions/me')
      .set('X-CSRF-Token', csrf)
      .send({
        preferredSector: 'all',
        minMagnitude: 4.5,
        notifyFeltInBucharest: false,
        isActive: true
      });
    expect(curatorPut.status).toBe(200);
    expect(curatorPut.body.role).toBe('curator');

    // Unsubscribe token flow
    const rawToken = 'test-unsub-token-value-12345';
    const crypto = await import('node:crypto');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    await pool.query(
      "UPDATE subscriptions SET unsubscribe_token_hash = $1 WHERE email = 'alert.user@p39-bucuresti.local'",
      [tokenHash]
    );

    const unsubRes = await request(app).get(`/api/subscriptions/unsubscribe?token=${rawToken}`);
    expect(unsubRes.status).toBe(200);
    expect(unsubRes.body.unsubscribed).toBe(true);

    const afterUnsub = await agent.get('/api/subscriptions/me');
    expect(afterUnsub.body.subscription.isActive).toBe(false);

    // Reactivate then DELETE /api/subscriptions/me
    await agent
      .put('/api/subscriptions/me')
      .set('X-CSRF-Token', csrf)
      .send({
        preferredSector: '3',
        minMagnitude: 5.0,
        notifyFeltInBucharest: true,
        isActive: true
      });
    const delRes = await agent.delete('/api/subscriptions/me').set('X-CSRF-Token', csrf);
    expect(delRes.status).toBe(200);
    expect(delRes.body.subscription.isActive).toBe(false);
  });

  it('dispatches deduplicated Nodemailer alerts across a simulated-time aftershock sequence', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T10:00:00Z'));

    // Seed two users: one active matching subscriber, one inactive subscriber
    const u1 = await pool.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role)
       VALUES ('sub1@p39-bucuresti.local', 'hash', 'subscriber') RETURNING id`
    );
    const u2 = await pool.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role)
       VALUES ('sub2@p39-bucuresti.local', 'hash', 'subscriber') RETURNING id`
    );
    await pool.query(
      `INSERT INTO subscriptions (user_id, email, preferred_sector, min_magnitude, notify_felt_in_bucharest, is_active)
       VALUES
         ($1, 'sub1@p39-bucuresti.local', 'all', 5.0, TRUE, TRUE),
         ($2, 'sub2@p39-bucuresti.local', '1', 5.0, TRUE, FALSE)`,
      [u1.rows[0]!.id, u2.rows[0]!.id]
    );

    const sendMail = vi.fn(async () => ({ messageId: 'mock-msg-id' }));
    const transport: MailTransport = { sendMail };

    // 1. Mainshock 5.2 ML -> should alert sub1 once
    const main = await ingestSeismicEvent(
      pool,
      {
        eventId: 'infp-sim-main',
        occurredAt: new Date('2026-12-14T10:00:00Z'),
        magnitude: 5.2,
        magnitudeType: 'ML',
        depthKm: 125,
        lat: 45.78,
        lng: 26.68,
        region: 'Zona seismică Vrancea'
      },
      config,
      { mailTransport: transport }
    );
    expect(main.shouldAlert).toBe(true);
    expect(sendMail).toHaveBeenCalledTimes(1);

    // Calling dispatchSeismicAlerts again for same event must be idempotent
    await dispatchSeismicAlerts(pool, config, main, {
      eventId: 'infp-sim-main',
      occurredAt: new Date('2026-12-14T10:00:00Z'),
      magnitude: 5.2,
      magnitudeType: 'ML',
      depthKm: 125,
      lat: 45.78,
      lng: 26.68,
      region: 'Zona seismică Vrancea'
    }, transport);
    expect(sendMail).toHaveBeenCalledTimes(1);

    // 2. +1h aftershock 3.4 ML -> suppressed, no email
    vi.advanceTimersByTime(60 * 60 * 1000);
    const smallAftershock = await ingestSeismicEvent(
      pool,
      {
        eventId: 'infp-sim-after-1',
        occurredAt: new Date('2026-12-14T11:00:00Z'),
        magnitude: 3.4,
        magnitudeType: 'ML',
        depthKm: 118,
        lat: 45.79,
        lng: 26.69,
        region: 'Zona seismică Vrancea'
      },
      config,
      { mailTransport: transport }
    );
    expect(smallAftershock.shouldAlert).toBe(false);
    expect(sendMail).toHaveBeenCalledTimes(1);

    // 3. +2h aftershock 5.8 ML (+0.6 ML escalation) -> sends escalation email
    vi.advanceTimersByTime(2 * 60 * 60 * 1000);
    const escalated = await ingestSeismicEvent(
      pool,
      {
        eventId: 'infp-sim-after-2',
        occurredAt: new Date('2026-12-14T13:00:00Z'),
        magnitude: 5.8,
        magnitudeType: 'ML',
        depthKm: 122,
        lat: 45.77,
        lng: 26.67,
        region: 'Zona seismică Vrancea'
      },
      config,
      { mailTransport: transport }
    );
    expect(escalated.shouldAlert).toBe(true);
    expect(escalated.alertReason).toBe('aftershock_escalation');
    expect(sendMail).toHaveBeenCalledTimes(2);

    const deliveries = await pool.query<{ status: string; delivery_reason: string }>(
      `SELECT status, delivery_reason FROM alert_deliveries ORDER BY created_at ASC`
    );
    expect(deliveries.rows).toHaveLength(2);
    expect(deliveries.rows.every((r) => r.status === 'sent')).toBe(true);
  });
});
