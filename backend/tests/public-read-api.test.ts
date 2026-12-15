import type pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { ingestSeismicEvent } from '../src/ingest/infp.js';
import { createTestPool, makeTestConfig, resetMutableTables } from './helpers/db.js';

describe('Public read API endpoints (C-008) & OpenAPI documentation', () => {
  let pool: pg.Pool;
  const config = makeTestConfig({ geocodeConfidenceThreshold: 0.8 });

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

  it('enforces strict mapOnly visibility gate (>= 0.80 auto_matched or confirmed) and supports unaccent search', async () => {
    await pool.query(
      `INSERT INTO buildings (
         external_key, raw_address, street_address, normalized_address, search_address,
         normalized_street, street_number, number_start, number_end, sector, sector_number,
         risk_category, seismic_risk_class, consolidation_status, lat, lng,
         geocode_confidence, geocode_status, duplicate_group_key, raw_hash
       ) VALUES
       (
         'b-auto-visible', 'Str. Nicolae Bălcescu 12', 'Strada Nicolae Bălcescu',
         'Strada Nicolae Bălcescu 12, Sector 1, București', 'strada nicolae balcescu 12 sector 1 bucuresti',
         'strada nicolae balcescu', '12', 12, 12, 'Sector 1', 1,
         'RsI', 'RsI', 'not_consolidated', 44.435, 26.101, 0.85, 'auto_matched', 'dup:s1:balcescu:12-14', 'h1'
       ),
       (
         'b-auto-hidden', 'Str. Nicolae Bălcescu 12-14', 'Strada Nicolae Bălcescu',
         'Strada Nicolae Bălcescu 12-14, Sector 1, București', 'strada nicolae balcescu 12-14 sector 1 bucuresti',
         'strada nicolae balcescu', '12-14', 12, 14, 'Sector 1', 1,
         'RsII', 'RsII', 'not_consolidated', 44.436, 26.102, 0.72, 'auto_matched', 'dup:s1:balcescu:12-14', 'h2'
       ),
       (
         'b-confirmed', 'Calea Victoriei 45', 'Calea Victoriei',
         'Calea Victoriei 45, Sector 1, București', 'calea victoriei 45 sector 1 bucuresti',
         'calea victoriei', '45', 45, 45, 'Sector 1', 1,
         'consolidated', NULL, 'consolidated', 44.441, 26.096, 0.65, 'confirmed', NULL, 'h3'
       )`
    );

    const app = createApp({ pool, config });

    const mapRes = await request(app).get('/api/buildings?mapOnly=true&limit=3000');
    expect(mapRes.status).toBe(200);
    const mapKeys = (mapRes.body.items as Array<{ externalKey: string }>).map((b) => b.externalKey);
    expect(mapKeys.sort()).toEqual(['b-auto-visible', 'b-confirmed']);
    const firstMarker = mapRes.body.items[0] as Record<string, unknown>;
    expect(Object.keys(firstMarker).sort()).toEqual([
      'externalKey',
      'geocodeConfidence',
      'geocodeStatus',
      'id',
      'lat',
      'lng',
      'normalizedAddress',
      'riskCategory',
      'sector'
    ]);

    const overLimitRes = await request(app).get('/api/buildings?limit=501');
    expect(overLimitRes.status).toBe(400);

    const searchRes = await request(app).get('/api/buildings?q=balcescu');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.total).toBe(2);

    const visibleId = (mapRes.body.items as Array<{ id: string; externalKey: string }>).find(
      (b) => b.externalKey === 'b-auto-visible'
    )!.id;
    const detailRes = await request(app).get(`/api/buildings/${visibleId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.building.externalKey).toBe('b-auto-visible');
    expect(detailRes.body.duplicateGroup).toHaveLength(1);
    expect(detailRes.body.duplicateGroup[0].externalKey).toBe('b-auto-hidden');

    const statsRes = await request(app).get('/api/stats/summary');
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.totalBuildings).toBe(3);
    expect(statsRes.body.geocoding.visibleOnMap).toBe(2);
  });

  it('serves paginated seismic events, aftershock relations, and OpenAPI spec entries', async () => {
    const root = await ingestSeismicEvent(
      pool,
      {
        eventId: 'api-eq-root',
        occurredAt: new Date('2026-12-10T12:00:00Z'),
        magnitude: 5.3,
        magnitudeType: 'ML',
        depthKm: 120,
        lat: 45.78,
        lng: 26.68,
        region: 'Vrancea'
      },
      config
    );
    await ingestSeismicEvent(
      pool,
      {
        eventId: 'api-eq-child',
        occurredAt: new Date('2026-12-10T13:00:00Z'),
        magnitude: 4.2,
        magnitudeType: 'ML',
        depthKm: 115,
        lat: 45.8,
        lng: 26.7,
        region: 'Vrancea'
      },
      config
    );

    const app = createApp({ pool, config });

    const listRes = await request(app).get('/api/earthquakes');
    expect(listRes.status).toBe(200);
    expect(listRes.body.total).toBe(2);

    const detailRes = await request(app).get(`/api/earthquakes/${root.id}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.event.eventId).toBe('api-eq-root');
    expect(detailRes.body.aftershocks).toHaveLength(1);
    expect(detailRes.body.aftershocks[0].eventId).toBe('api-eq-child');

    const docsRes = await request(app).get('/api/docs.json');
    expect(docsRes.status).toBe(200);
    expect(docsRes.body.paths['/api/buildings']).toBeDefined();
    expect(docsRes.body.paths['/api/buildings/{id}']).toBeDefined();
    expect(docsRes.body.paths['/api/stats/summary']).toBeDefined();
    expect(docsRes.body.paths['/api/earthquakes']).toBeDefined();
    expect(docsRes.body.paths['/api/earthquakes/{id}']).toBeDefined();
  });
});
