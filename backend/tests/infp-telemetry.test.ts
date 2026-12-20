import type pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { ingestSeismicEvent, recordInfpPollRun } from '../src/ingest/infp.js';
import { createTestPool, makeTestConfig, resetMutableTables } from './helpers/db.js';

describe('INFP daily poll telemetry (infp_poll_daily) & GET /api/earthquakes/status', () => {
  let pool: pg.Pool;
  const config = makeTestConfig();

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

  it('upserts daily success and error polls on the same UTC day and across two UTC days', async () => {
    const day1First = new Date('2026-12-19T08:00:00Z');
    const day1Err = new Date('2026-12-19T09:15:00Z');
    const day1Recovery = new Date('2026-12-19T10:30:00Z');
    const day2Ok = new Date('2026-12-20T06:00:00Z');

    await recordInfpPollRun(pool, {
      status: 'ok',
      polledCount: 25,
      insertedCount: 3,
      polledAt: day1First
    });

    const longError = 'E'.repeat(650);
    await recordInfpPollRun(pool, {
      status: 'error',
      polledCount: 0,
      insertedCount: 0,
      errorMessage: longError,
      polledAt: day1Err
    });

    const afterErr = await pool.query<{
      poll_date: string;
      first_poll_at: Date;
      last_poll_at: Date;
      success_count: number;
      error_count: number;
      last_status: string;
      last_error: string | null;
    }>(
      `SELECT TO_CHAR(poll_date, 'YYYY-MM-DD') AS poll_date,
              first_poll_at, last_poll_at, success_count, error_count, last_status, last_error
       FROM infp_poll_daily WHERE poll_date = '2026-12-19'`
    );
    expect(afterErr.rows).toHaveLength(1);
    expect(afterErr.rows[0]!.first_poll_at.toISOString()).toBe(day1First.toISOString());
    expect(afterErr.rows[0]!.last_poll_at.toISOString()).toBe(day1Err.toISOString());
    expect(afterErr.rows[0]!.success_count).toBe(1);
    expect(afterErr.rows[0]!.error_count).toBe(1);
    expect(afterErr.rows[0]!.last_status).toBe('error');
    expect(afterErr.rows[0]!.last_error).toHaveLength(500);

    // Subsequent success on the same UTC day clears last_error and preserves first_poll_at
    await recordInfpPollRun(pool, {
      status: 'ok',
      polledCount: 30,
      insertedCount: 1,
      polledAt: day1Recovery
    });

    // Second UTC day poll
    await recordInfpPollRun(pool, {
      status: 'ok',
      polledCount: 18,
      insertedCount: 0,
      polledAt: day2Ok
    });

    const rows = await pool.query<{
      poll_date: string;
      first_poll_at: Date;
      last_poll_at: Date;
      success_count: number;
      error_count: number;
      last_status: string;
      last_polled_count: number;
      last_inserted_count: number;
      last_error: string | null;
    }>(
      `SELECT TO_CHAR(poll_date, 'YYYY-MM-DD') AS poll_date,
              first_poll_at, last_poll_at, success_count, error_count,
              last_status, last_polled_count, last_inserted_count, last_error
       FROM infp_poll_daily
       ORDER BY poll_date DESC`
    );

    expect(rows.rows).toHaveLength(2);
    expect(rows.rows[0]).toMatchObject({
      poll_date: '2026-12-20',
      success_count: 1,
      error_count: 0,
      last_status: 'ok',
      last_polled_count: 18,
      last_inserted_count: 0,
      last_error: null
    });
    expect(rows.rows[1]).toMatchObject({
      poll_date: '2026-12-19',
      success_count: 2,
      error_count: 1,
      last_status: 'ok',
      last_polled_count: 30,
      last_inserted_count: 1,
      last_error: null
    });
    expect(rows.rows[1]!.first_poll_at.toISOString()).toBe(day1First.toISOString());
    expect(rows.rows[1]!.last_poll_at.toISOString()).toBe(day1Recovery.toISOString());
  });

  it('serves GET /api/earthquakes/status without clashing with /:id and returns accurate aggregates', async () => {
    const app = createApp({ pool, config });

    // Empty state returns 200 (never 404 from /:id)
    const emptyRes = await request(app).get('/api/earthquakes/status');
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body).toEqual({
      lastPollAt: null,
      lastStatus: null,
      lastPolledCount: 0,
      lastInsertedCount: 0,
      firstPollAt: null,
      firstIngestedAt: null,
      activeDays: 0,
      totalSuccessPolls: 0,
      totalErrorPolls: 0,
      recentDays: []
    });

    // Unknown /:id still returns 404
    const missingEventRes = await request(app).get('/api/earthquakes/nonexistent-event-id');
    expect(missingEventRes.status).toBe(404);

    // Seed one seismic event + 3 poll days (one error-only day should NOT count toward activeDays)
    await ingestSeismicEvent(
      pool,
      {
        eventId: 'status-eq-1',
        occurredAt: new Date('2026-12-19T12:00:00Z'),
        magnitude: 3.4,
        magnitudeType: 'ML',
        depthKm: 110,
        lat: 45.75,
        lng: 26.65,
        region: 'Vrancea'
      },
      config
    );

    await recordInfpPollRun(pool, {
      status: 'error',
      polledCount: 0,
      insertedCount: 0,
      errorMessage: 'INFP feed HTTP 503',
      polledAt: new Date('2026-12-18T10:00:00Z')
    });
    await recordInfpPollRun(pool, {
      status: 'ok',
      polledCount: 40,
      insertedCount: 2,
      polledAt: new Date('2026-12-19T12:05:00Z')
    });
    await recordInfpPollRun(pool, {
      status: 'ok',
      polledCount: 50,
      insertedCount: 1,
      polledAt: new Date('2026-12-20T14:00:00Z')
    });

    const statusRes = await request(app).get('/api/earthquakes/status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.lastPollAt).toBe('2026-12-20T14:00:00.000Z');
    expect(statusRes.body.lastStatus).toBe('ok');
    expect(statusRes.body.lastPolledCount).toBe(50);
    expect(statusRes.body.lastInsertedCount).toBe(1);
    expect(statusRes.body.firstPollAt).toBe('2026-12-18T10:00:00.000Z');
    expect(statusRes.body.firstIngestedAt).not.toBeNull();
    expect(statusRes.body.activeDays).toBe(2);
    expect(statusRes.body.totalSuccessPolls).toBe(2);
    expect(statusRes.body.totalErrorPolls).toBe(1);
    expect(statusRes.body.recentDays).toHaveLength(3);
    expect(statusRes.body.recentDays.map((d: { pollDate: string }) => d.pollDate)).toEqual([
      '2026-12-20',
      '2026-12-19',
      '2026-12-18'
    ]);

    const docsRes = await request(app).get('/api/docs.json');
    expect(docsRes.status).toBe(200);
    expect(docsRes.body.paths['/api/earthquakes/status']).toBeDefined();
  });
});
