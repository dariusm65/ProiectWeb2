import type pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { ingestSeismicEvent, pollInfpOnce } from '../src/ingest/infp.js';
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
    expect(docsRes.body.paths['/api/buildings/stats']).toBeDefined();
    expect(docsRes.body.paths['/api/buildings/{id}']).toBeDefined();
    expect(docsRes.body.paths['/api/stats/summary']).toBeDefined();
    expect(docsRes.body.paths['/api/earthquakes']).toBeDefined();
    expect(docsRes.body.paths['/api/earthquakes/{id}']).toBeDefined();
  });

  it('computes live PostgreSQL aggregations on GET /api/buildings/stats without clashing with /:id', async () => {
    const app = createApp({ pool, config });

    // Empty table still returns 200 (proves /stats is matched before /:id)
    const emptyRes = await request(app).get('/api/buildings/stats');
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.totalBuildings).toBe(0);
    expect(emptyRes.body.geocodedCount).toBe(0);
    expect(emptyRes.body.pendingManualReview).toBe(0);
    expect(emptyRes.body.lastUpdatedAt).toBeNull();
    expect(emptyRes.body.sectorBreakdown).toHaveLength(6);
    expect(emptyRes.body.consolidationByYear).toEqual([]);
    expect(emptyRes.body.hasConsolidationYears).toBe(false);
    expect(typeof emptyRes.body.consolidationYearNote).toBe('string');

    // Non-UUID id still validates as 400 on /:id
    const invalidIdRes = await request(app).get('/api/buildings/not-a-uuid');
    expect(invalidIdRes.status).toBe(400);

    // Seed diverse rows across sectors, all 7 risk categories, geocode statuses, and duplicate candidates
    await pool.query(
      `INSERT INTO buildings (
         external_key, raw_address, street_address, normalized_address, search_address,
         normalized_street, street_number, number_start, number_end, sector, sector_number,
         risk_category, seismic_risk_class, consolidation_status, lat, lng,
         geocode_confidence, geocode_status, duplicate_group_key, duplicate_status, raw_hash
       ) VALUES
       (
         'stats-1', 'Calea Victoriei 10', 'Calea Victoriei',
         'Calea Victoriei 10, Sector 1, București', 'calea victoriei 10 sector 1 bucuresti',
         'calea victoriei', '10', 10, 10, 'Sector 1', 1,
         'RsI', 'RsI', 'not_consolidated', 44.435, 26.098, 0.92, 'auto_matched', NULL, 'none', 'sh1'
       ),
       (
         'stats-2', 'Calea Victoriei 12', 'Calea Victoriei',
         'Calea Victoriei 12, Sector 1, București', 'calea victoriei 12 sector 1 bucuresti',
         'calea victoriei', '12', 12, 12, 'Sector 1', 1,
         'RsII', 'RsII', 'not_consolidated', 44.436, 26.099, 0.70, 'auto_matched', 'dup:s1:victoriei:12', 'candidate', 'sh2'
       ),
       (
         'stats-3', 'Str. Batiștei 5', 'Strada Batiștei',
         'Strada Batiștei 5, Sector 2, București', 'strada batistei 5 sector 2 bucuresti',
         'strada batistei', '5', 5, 5, 'Sector 2', 2,
         'RsIII', 'RsIII', 'not_consolidated', 44.440, 26.105, 0.95, 'confirmed', 'dup:s2:batistei:5', 'candidate', 'sh3'
       ),
       (
         'stats-4', 'Str. Blănari 8', 'Strada Blănari',
         'Strada Blănari 8, Sector 3, București', 'strada blanari 8 sector 3 bucuresti',
         'strada blanari', '8', 8, 8, 'Sector 3', 3,
         'RsIV', 'RsIV', 'not_consolidated', NULL, NULL, NULL, 'pending', NULL, 'none', 'sh4'
       ),
       (
         'stats-5', 'Calea Moșilor 40', 'Calea Moșilor',
         'Calea Moșilor 40, Sector 3, București', 'calea mosilor 40 sector 3 bucuresti',
         'calea mosilor', '40', 40, 40, 'Sector 3', 3,
         'urgency', NULL, 'not_consolidated', 44.434, 26.109, 0.88, 'auto_matched', NULL, 'none', 'sh5'
       ),
       (
         'stats-6', 'Bd. Regina Elisabeta 3', 'Bulevardul Regina Elisabeta',
         'Bulevardul Regina Elisabeta 3, Sector 5, București', 'bulevardul regina elisabeta 3 sector 5 bucuresti',
         'bulevardul regina elisabeta', '3', 3, 3, 'Sector 5', 5,
         'consolidated', NULL, 'consolidated', 44.435, 26.096, 1.0, 'confirmed', NULL, 'none', 'sh6'
       ),
       (
         'stats-7', 'Bd. Iuliu Maniu 14', 'Bulevardul Iuliu Maniu',
         'Bulevardul Iuliu Maniu 14, Sector 6, București', 'bulevardul iuliu maniu 14 sector 6 bucuresti',
         'bulevardul iuliu maniu', '14', 14, 14, 'Sector 6', 6,
         'uncategorized', NULL, 'not_consolidated', NULL, NULL, NULL, 'rejected', NULL, 'none', 'sh7'
       )`
    );

    const statsRes = await request(app).get('/api/buildings/stats');
    expect(statsRes.status).toBe(200);

    expect(statsRes.body.totalBuildings).toBe(7);
    expect(statsRes.body.geocodedCount).toBe(5);
    expect(statsRes.body.geocoding.visibleOnMap).toBe(4);
    expect(statsRes.body.geocoding.confirmed).toBe(2);
    expect(statsRes.body.geocoding.autoMatched).toBe(3);
    expect(statsRes.body.geocoding.pending).toBe(1);
    expect(statsRes.body.geocoding.rejected).toBe(1);
    // Low-confidence auto_matched (stats-2) + pending (stats-4) + rejected (stats-7) = 3 geocode pending review
    expect(statsRes.body.geocoding.geocodePendingReview).toBe(3);
    // stats-2 + stats-3 = 2 duplicate candidates
    expect(statsRes.body.geocoding.duplicateCandidates).toBe(2);
    // Union of geocodePendingReview and duplicateCandidates = {stats-2, stats-3, stats-4, stats-7} = 4
    expect(statsRes.body.pendingManualReview).toBe(4);
    expect(statsRes.body.geocoding.pendingManualReview).toBe(4);
    expect(statsRes.body.geocoding.coveragePercent).toBe(57.14);
    expect(statsRes.body.lastUpdatedAt).not.toBeNull();

    expect(statsRes.body.byRiskCategory).toEqual({
      RsI: 1,
      RsII: 1,
      RsIII: 1,
      RsIV: 1,
      urgency: 1,
      consolidated: 1,
      uncategorized: 1
    });

    const riskSum = Object.values(statsRes.body.byRiskCategory as Record<string, number>).reduce(
      (sum, n) => sum + n,
      0
    );
    expect(riskSum).toBe(7);

    expect(statsRes.body.bySector).toEqual({
      'Sector 1': 2,
      'Sector 2': 1,
      'Sector 3': 2,
      'Sector 4': 0,
      'Sector 5': 1,
      'Sector 6': 1
    });

    const sectorBreakdown = statsRes.body.sectorBreakdown as Array<{
      sector: string;
      total: number;
      highRisk: number;
      consolidated: number;
      visibleOnMap: number;
      byRiskCategory: Record<string, number>;
    }>;
    expect(sectorBreakdown.map((s) => s.sector)).toEqual([
      'Sector 1',
      'Sector 2',
      'Sector 3',
      'Sector 4',
      'Sector 5',
      'Sector 6'
    ]);
    expect(sectorBreakdown[0]).toMatchObject({
      sector: 'Sector 1',
      total: 2,
      highRisk: 2,
      consolidated: 0,
      visibleOnMap: 1
    });
    expect(sectorBreakdown[2]).toMatchObject({
      sector: 'Sector 3',
      total: 2,
      highRisk: 0,
      consolidated: 0,
      visibleOnMap: 1
    });
    expect(sectorBreakdown[2]!.byRiskCategory.urgency).toBe(1);
    expect(sectorBreakdown[4]).toMatchObject({
      sector: 'Sector 5',
      total: 1,
      highRisk: 0,
      consolidated: 1,
      visibleOnMap: 1
    });

    expect(statsRes.body.byConsolidationStatus).toEqual({
      consolidated: 1,
      in_progress: 0,
      not_consolidated: 6
    });
    expect(statsRes.body.consolidationByYear).toEqual([]);
    expect(statsRes.body.hasConsolidationYears).toBe(false);

    // /api/stats/summary stays in exact parity with /api/buildings/stats
    const summaryRes = await request(app).get('/api/stats/summary');
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body).toEqual(statsRes.body);
  });

  it('sorts newest-first INFP batches chronologically and returns full sequence from both mainshock and aftershock IDs', async () => {
    // Newest-first FDSNWS payload (orderby=time): 2 aftershocks appear BEFORE their older mainshock
    const newestFirstFdsn = [
      '#EventID|Time|Latitude|Longitude|Depth/km|Author|Catalog|Contributor|ContributorID|MagType|Magnitude|MagAuthor|EventLocationName|EventType',
      'batch-after-2|2026-12-10T14:30:00Z|45.81|26.71|118|NIEP||niep|batch-after-2|ML|3.9|niep|Vrancea|earthquake',
      'batch-after-1|2026-12-10T13:00:00Z|45.80|26.70|119|NIEP||niep|batch-after-1|ML|4.1|niep|Vrancea|earthquake',
      'batch-root-0|2026-12-10T12:00:00Z|45.78|26.68|120|NIEP||niep|batch-root-0|ML|5.1|niep|Vrancea|earthquake'
    ].join('\n');

    const pollRes = await pollInfpOnce(pool, config, {
      fetchFn: (async () =>
        new Response(newestFirstFdsn, {
          status: 200,
          headers: { 'Content-Type': 'text/plain' }
        })) as typeof fetch
    });
    expect(pollRes.ok).toBe(true);
    expect(pollRes.insertedCount).toBe(3);

    const app = createApp({ pool, config });

    // Querying by root event returns parentEvent = null and both aftershocks in chronological order
    const rootRes = await request(app).get('/api/earthquakes/batch-root-0');
    expect(rootRes.status).toBe(200);
    expect(rootRes.body.parentEvent).toBeNull();
    expect(rootRes.body.aftershocks.map((e: { eventId: string }) => e.eventId)).toEqual([
      'batch-after-1',
      'batch-after-2'
    ]);

    // Querying by a linked aftershock returns the root in parentEvent AND the full sibling aftershock list
    const childRes = await request(app).get('/api/earthquakes/batch-after-1');
    expect(childRes.status).toBe(200);
    expect(childRes.body.event.eventId).toBe('batch-after-1');
    expect(childRes.body.parentEvent.eventId).toBe('batch-root-0');
    expect(childRes.body.aftershocks.map((e: { eventId: string }) => e.eventId)).toEqual([
      'batch-after-1',
      'batch-after-2'
    ]);

    // List endpoint exposes aftershockCount = 2 on the root event
    const listRes = await request(app).get('/api/earthquakes');
    expect(listRes.status).toBe(200);
    const rootItem = (
      listRes.body.items as Array<{ eventId: string; aftershockCount?: number }>
    ).find((e) => e.eventId === 'batch-root-0');
    expect(rootItem?.aftershockCount).toBe(2);
  });
});
