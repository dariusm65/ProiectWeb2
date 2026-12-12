import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import {
  estimateBucharestIntensity,
  haversineKm,
  ingestSeismicEvent,
  parseInfpFeed,
  pollInfpOnce
} from '../src/ingest/infp.js';
import { createTestPool, makeTestConfig, resetMutableTables } from './helpers/db.js';

const testDir = path.dirname(fileURLToPath(import.meta.url));

describe('INFP poller, Bucharest distance/felt estimation, and simulated-time aftershock grouping', () => {
  let pool: pg.Pool;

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

  it('parses multiple INFP feed fixture formats and handles feed unavailability gracefully', async () => {
    const geojson = JSON.parse(
      fs.readFileSync(path.join(testDir, 'fixtures', 'infp-geojson.json'), 'utf8')
    );
    const arrayPayload = JSON.parse(
      fs.readFileSync(path.join(testDir, 'fixtures', 'infp-array.json'), 'utf8')
    );

    const parsedGeo = parseInfpFeed(geojson);
    expect(parsedGeo).toHaveLength(1);
    expect(parsedGeo[0]?.eventId).toBe('infp-2026-vr-001');
    expect(parsedGeo[0]?.magnitude).toBe(5.2);
    expect(parsedGeo[0]?.depthKm).toBe(125.0);

    const parsedArr = parseInfpFeed(arrayPayload);
    expect(parsedArr).toHaveLength(1);
    expect(parsedArr[0]?.eventId).toBe('infp-2026-vr-002');

    const fdsnText = fs.readFileSync(path.join(testDir, 'fixtures', 'infp-fdsn.txt'), 'utf8');
    const parsedFdsn = parseInfpFeed(fdsnText);
    expect(parsedFdsn).toHaveLength(2);
    expect(parsedFdsn[0]?.eventId).toBe('quakeml:apiv2.infp.ro/event/atlas24/2026286/00000036');
    expect(parsedFdsn[0]?.magnitude).toBe(1.5);
    expect(parsedFdsn[0]?.magnitudeType).toBe('ML');
    expect(parsedFdsn[0]?.region).toBeNull();
    expect(parsedFdsn[1]?.region).toBe('Zona seismica Vrancea');
    expect(parsedFdsn[1]?.depthKm).toBe(120);

    // Feed outage returns error result without throwing
    const failingFetch = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    const config = makeTestConfig({ infpFeedUrl: 'https://infp.example.local/feed.json' });
    const pollResult = await pollInfpOnce(pool, config, {
      fetchFn: failingFetch as unknown as typeof fetch
    });
    expect(pollResult.ok).toBe(false);
    expect(pollResult.ingestedCount).toBe(0);
  });

  it('computes Haversine distance to Bucharest (44.4268, 26.1025) and is idempotent by event_id', async () => {
    const vranceaLat = 45.78;
    const vranceaLng = 26.68;
    const dist = haversineKm(vranceaLat, vranceaLng, 44.4268, 26.1025);
    expect(dist).toBeGreaterThan(140);
    expect(dist).toBeLessThan(170);

    const intensity = estimateBucharestIntensity(5.5, dist, 125);
    expect(intensity).toBeGreaterThan(3.0);

    const config = makeTestConfig();
    const first = await ingestSeismicEvent(
      pool,
      {
        eventId: 'infp-idem-1',
        occurredAt: new Date('2026-12-10T10:00:00Z'),
        magnitude: 5.2,
        magnitudeType: 'ML',
        depthKm: 120,
        lat: 45.78,
        lng: 26.68,
        region: 'Zona seismica Vrancea',
        rawPayload: { source: 'test' }
      },
      config
    );
    expect(first.inserted).toBe(true);

    const second = await ingestSeismicEvent(
      pool,
      {
        eventId: 'infp-idem-1',
        occurredAt: new Date('2026-12-10T10:00:00Z'),
        magnitude: 5.2,
        magnitudeType: 'ML',
        depthKm: 120,
        lat: 45.78,
        lng: 26.68,
        region: 'Zona seismica Vrancea',
        rawPayload: { source: 'test-2' }
      },
      config
    );
    expect(second.inserted).toBe(false);

    const countRes = await pool.query<{ total: string }>('SELECT COUNT(*) AS total FROM seismic_events');
    expect(Number(countRes.rows[0]?.total)).toBe(1);
  });

  it('sets feltInBucharest only when estimatedIntensityBucharest >= feltIntensityThreshold', async () => {
    const config = makeTestConfig();

    // Distant M5.2 event (~409 km away in Banat): triggers initial_threshold alert, but NOT felt in Bucharest
    const distant = await ingestSeismicEvent(
      pool,
      {
        eventId: 'infp-distant-m52',
        occurredAt: new Date('2026-12-10T11:00:00Z'),
        magnitude: 5.2,
        magnitudeType: 'ML',
        depthKm: 10,
        lat: 45.75,
        lng: 21.23,
        region: 'Banat, Romania'
      },
      config
    );
    expect(distant.estimatedIntensityBucharest).toBeLessThan(config.feltIntensityThreshold);
    expect(distant.feltInBucharest).toBe(false);
    expect(distant.shouldAlert).toBe(true);
    expect(distant.alertReason).toBe('initial_threshold');

    // Nearby M4.4 event (~20 km from Bucharest): below M5.0, but felt in Bucharest
    const nearby = await ingestSeismicEvent(
      pool,
      {
        eventId: 'infp-nearby-m44',
        occurredAt: new Date('2026-12-10T12:00:00Z'),
        magnitude: 4.4,
        magnitudeType: 'ML',
        depthKm: 10,
        lat: 44.6,
        lng: 26.15,
        region: 'Muntenia, Romania'
      },
      config
    );
    expect(nearby.estimatedIntensityBucharest).toBeGreaterThanOrEqual(config.feltIntensityThreshold);
    expect(nearby.feltInBucharest).toBe(true);
    expect(nearby.shouldAlert).toBe(true);
    expect(nearby.alertReason).toBe('felt_in_bucharest');
  });

  // --- Simulated-time aftershock grouping tests (DOD-03: >= 5 tests) ---

  it('[sim-time 1] triggers initial alert for M5.2 root event with parent_event_id = null', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T08:00:00Z'));

    const res = await ingestSeismicEvent(
      pool,
      {
        eventId: 'sim-root-1',
        occurredAt: new Date(),
        magnitude: 5.2,
        magnitudeType: 'ML',
        depthKm: 120,
        lat: 45.78,
        lng: 26.68,
        region: 'Vrancea'
      },
      makeTestConfig()
    );

    expect(res.parentEventId).toBeNull();
    expect(res.shouldAlert).toBe(true);
    expect(res.alertReason).toBe('initial_threshold');
  });

  it('[sim-time 2] groups smaller M4.6 aftershock at +2h and 15 km under root and suppresses alert', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T08:00:00Z'));
    const config = makeTestConfig();

    const root = await ingestSeismicEvent(
      pool,
      {
        eventId: 'sim-root-2',
        occurredAt: new Date(),
        magnitude: 5.2,
        magnitudeType: 'ML',
        depthKm: 120,
        lat: 45.78,
        lng: 26.68,
        region: 'Vrancea'
      },
      config
    );

    vi.advanceTimersByTime(2 * 60 * 60 * 1000); // +2 hours
    const aftershock = await ingestSeismicEvent(
      pool,
      {
        eventId: 'sim-after-2',
        occurredAt: new Date(),
        magnitude: 4.6,
        magnitudeType: 'ML',
        depthKm: 118,
        lat: 45.85,
        lng: 26.75, // ~9.5 km from root
        region: 'Vrancea'
      },
      config
    );

    expect(aftershock.parentEventId).toBe(root.id);
    expect(aftershock.shouldAlert).toBe(false);
    expect(aftershock.alertReason).toBe('suppressed');
  });

  it('[sim-time 3] escalates alert when grouped aftershock exceeds sequence max by >= 0.5', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T08:00:00Z'));
    const config = makeTestConfig();

    const root = await ingestSeismicEvent(
      pool,
      {
        eventId: 'sim-root-3',
        occurredAt: new Date(),
        magnitude: 5.1,
        magnitudeType: 'ML',
        depthKm: 120,
        lat: 45.78,
        lng: 26.68,
        region: 'Vrancea'
      },
      config
    );

    vi.advanceTimersByTime(90 * 60 * 1000); // +1.5h: M5.4 (+0.3 < 0.5 -> suppressed)
    const mid = await ingestSeismicEvent(
      pool,
      {
        eventId: 'sim-mid-3',
        occurredAt: new Date(),
        magnitude: 5.4,
        magnitudeType: 'ML',
        depthKm: 120,
        lat: 45.8,
        lng: 26.7,
        region: 'Vrancea'
      },
      config
    );
    expect(mid.parentEventId).toBe(root.id);
    expect(mid.shouldAlert).toBe(false);

    vi.advanceTimersByTime(90 * 60 * 1000); // +3h total: M5.9 (+0.5 over 5.4 -> escalates)
    const escalation = await ingestSeismicEvent(
      pool,
      {
        eventId: 'sim-esc-3',
        occurredAt: new Date(),
        magnitude: 5.9,
        magnitudeType: 'ML',
        depthKm: 120,
        lat: 45.79,
        lng: 26.69,
        region: 'Vrancea'
      },
      config
    );

    expect(escalation.parentEventId).toBe(root.id);
    expect(escalation.shouldAlert).toBe(true);
    expect(escalation.alertReason).toBe('aftershock_escalation');
  });

  it('[sim-time 4] enforces 6-hour boundary: +5h59m groups, +6h01m starts new sequence', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T08:00:00Z'));
    const config = makeTestConfig();

    const root = await ingestSeismicEvent(
      pool,
      {
        eventId: 'sim-root-4',
        occurredAt: new Date(),
        magnitude: 5.3,
        magnitudeType: 'ML',
        depthKm: 120,
        lat: 45.78,
        lng: 26.68,
        region: 'Vrancea'
      },
      config
    );

    vi.advanceTimersByTime((5 * 60 + 59) * 60 * 1000); // +5h59m
    const insideWindow = await ingestSeismicEvent(
      pool,
      {
        eventId: 'sim-inside-4',
        occurredAt: new Date(),
        magnitude: 4.5,
        magnitudeType: 'ML',
        depthKm: 120,
        lat: 45.79,
        lng: 26.69,
        region: 'Vrancea'
      },
      config
    );
    expect(insideWindow.parentEventId).toBe(root.id);

    vi.advanceTimersByTime(2 * 60 * 1000); // +6h01m from root
    const outsideWindow = await ingestSeismicEvent(
      pool,
      {
        eventId: 'sim-outside-4',
        occurredAt: new Date(),
        magnitude: 5.1,
        magnitudeType: 'ML',
        depthKm: 120,
        lat: 45.79,
        lng: 26.69,
        region: 'Vrancea'
      },
      config
    );
    expect(outsideWindow.parentEventId).toBeNull();
    expect(outsideWindow.shouldAlert).toBe(true);
  });

  it('[sim-time 5] starts new sequence when event within 6h is > 50 km away', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T08:00:00Z'));
    const config = makeTestConfig();

    await ingestSeismicEvent(
      pool,
      {
        eventId: 'sim-root-5',
        occurredAt: new Date(),
        magnitude: 5.2,
        magnitudeType: 'ML',
        depthKm: 120,
        lat: 45.78,
        lng: 26.68,
        region: 'Vrancea'
      },
      config
    );

    vi.advanceTimersByTime(2 * 60 * 60 * 1000); // +2h, ~180 km away in Fagaras
    const distantEvent = await ingestSeismicEvent(
      pool,
      {
        eventId: 'sim-far-5',
        occurredAt: new Date(),
        magnitude: 5.1,
        magnitudeType: 'ML',
        depthKm: 15,
        lat: 45.3,
        lng: 24.6,
        region: 'Fagaras-Campulung'
      },
      config
    );

    expect(distantEvent.parentEventId).toBeNull();
    expect(distantEvent.shouldAlert).toBe(true);
  });
});
