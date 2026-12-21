import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
  SEED_VISITOR_EMAIL: 'visitor.curator@p39-bucuresti.local',
  SEED_VISITOR_PASSWORD: 'VisitorCuratorPassword!2026',
  SEED_SUBSCRIBER_EMAIL: 'subscriber.curator@p39-bucuresti.local',
  SEED_SUBSCRIBER_PASSWORD: 'SubscriberCuratorPassword!2026',
  SEED_CURATOR_EMAIL: 'curator.curator@p39-bucuresti.local',
  SEED_CURATOR_PASSWORD: 'CuratorCuratorPassword!2026',
  SEED_ADMIN_EMAIL: 'admin.curator@p39-bucuresti.local',
  SEED_ADMIN_PASSWORD: 'AdminCuratorPassword!2026'
};

// Minimal valid 1x1 PNG, JPEG header, and WebP header buffers for magic-byte tests
const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89
]);
const VALID_JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const VALID_WEBP_BYTES = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1');

async function fetchCsrf(agent: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agent.get('/api/auth/csrf');
  expect(res.status).toBe(200);
  return res.body.csrfToken as string;
}

async function loginAs(
  app: Express,
  email: string,
  password: string
): Promise<{ agent: ReturnType<typeof request.agent>; csrf: string }> {
  const agent = request.agent(app);
  const csrf = await fetchCsrf(agent);
  const res = await agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', csrf)
    .send({ email, password });
  expect(res.status).toBe(200);
  return { agent, csrf: await fetchCsrf(agent) };
}

async function insertSampleBuilding(
  pool: pg.Pool,
  overrides: {
    externalKey?: string;
    geocodeConfidence?: number | null;
    geocodeStatus?: string;
    duplicateGroupKey?: string | null;
    duplicateStatus?: string;
  } = {}
): Promise<string> {
  const key = overrides.externalKey ?? 'amccrs-2026-test-1';
  const res = await pool.query<{ id: string }>(
    `INSERT INTO buildings (
       external_key, raw_address, street_address, normalized_address, search_address,
       normalized_street, street_number, number_start, number_end, sector, sector_number,
       risk_category, seismic_risk_class, consolidation_status, lat, lng,
       geocode_confidence, geocode_status, duplicate_group_key, duplicate_status, raw_hash
     ) VALUES (
       $1, 'Bd. Nicolae Bălcescu nr. 12-14', 'Strada Nicolae Bălcescu',
       'Strada Nicolae Bălcescu 12-14, Sector 1, București',
       'strada nicolae balcescu 12-14 sector 1 bucuresti',
       'strada nicolae balcescu', '12-14', 12, 14, 'Sector 1', 1,
       'RsI', 'RsI', 'not_consolidated', 44.436, 26.101,
       $2, $3, $4, $5, 'hash-test'
     ) RETURNING id`,
    [
      key,
      overrides.geocodeConfidence !== undefined ? overrides.geocodeConfidence : 0.62,
      overrides.geocodeStatus ?? 'auto_matched',
      overrides.duplicateGroupKey !== undefined
        ? overrides.duplicateGroupKey
        : 'dup:s1:balcescu:12-14',
      overrides.duplicateStatus ?? 'candidate'
    ]
  );
  return res.rows[0]!.id;
}

describe('Curator review queue, geocode confirmation, and building photo uploads', () => {
  let pool: pg.Pool;
  let app: Express;
  let uploadsDir: string;

  beforeAll(async () => {
    pool = createTestPool();
    await runMigrations(pool);
    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'p39-curator-uploads-'));
  });

  beforeEach(async () => {
    await resetMutableTables(pool);
    await seedTestRoles(pool, SEED_ENV);
    app = createApp({
      pool,
      config: makeTestConfig({ uploadsDir, geocodeConfidenceThreshold: 0.8 })
    });
  });

  afterAll(async () => {
    if (uploadsDir) {
      fs.rmSync(uploadsDir, { recursive: true, force: true });
    }
    await pool.end();
  });

  it('enforces the 5-actor RBAC matrix across review-queue, geocode PATCH, and photo POST', async () => {
    const buildingId = await insertSampleBuilding(pool);

    const actors: Array<{
      role: 'unauth' | UserRole;
      email?: string;
      password?: string;
      expectedGet: number;
      expectedPatch: number;
      expectedPost: number;
    }> = [
      { role: 'unauth', expectedGet: 401, expectedPatch: 401, expectedPost: 401 },
      {
        role: 'visitor',
        email: SEED_ENV.SEED_VISITOR_EMAIL,
        password: SEED_ENV.SEED_VISITOR_PASSWORD,
        expectedGet: 403,
        expectedPatch: 403,
        expectedPost: 403
      },
      {
        role: 'subscriber',
        email: SEED_ENV.SEED_SUBSCRIBER_EMAIL,
        password: SEED_ENV.SEED_SUBSCRIBER_PASSWORD,
        expectedGet: 403,
        expectedPatch: 403,
        expectedPost: 403
      },
      {
        role: 'curator',
        email: SEED_ENV.SEED_CURATOR_EMAIL,
        password: SEED_ENV.SEED_CURATOR_PASSWORD,
        expectedGet: 200,
        expectedPatch: 200,
        expectedPost: 201
      },
      {
        role: 'admin',
        email: SEED_ENV.SEED_ADMIN_EMAIL,
        password: SEED_ENV.SEED_ADMIN_PASSWORD,
        expectedGet: 200,
        expectedPatch: 200,
        expectedPost: 201
      }
    ];

    for (const actor of actors) {
      const session =
        actor.role === 'unauth'
          ? { agent: request.agent(app), csrf: await fetchCsrf(request.agent(app)) }
          : await loginAs(app, actor.email!, actor.password!);

      // For unauth, fetchCsrf on the same agent so cookie + header match
      let csrf = session.csrf;
      if (actor.role === 'unauth') {
        csrf = await fetchCsrf(session.agent);
      }

      const getRes = await session.agent.get('/api/buildings/review-queue');
      expect(getRes.status).toBe(actor.expectedGet);

      const patchRes = await session.agent
        .patch(`/api/buildings/${buildingId}/geocode`)
        .set('X-CSRF-Token', csrf)
        .send({ geocodeStatus: 'confirmed', lat: 44.4362, lng: 26.1015 });
      expect(patchRes.status).toBe(actor.expectedPatch);

      const postRes = await session.agent
        .post(`/api/buildings/${buildingId}/photos`)
        .set('X-CSRF-Token', csrf)
        .attach('photo', VALID_PNG_BYTES, { filename: 'facade.png', contentType: 'image/png' });
      expect(postRes.status).toBe(actor.expectedPost);
    }
  });

  it('enforces CSRF protection (403) on PATCH /:id/geocode and POST /:id/photos', async () => {
    const buildingId = await insertSampleBuilding(pool);
    const { agent } = await loginAs(
      app,
      SEED_ENV.SEED_CURATOR_EMAIL!,
      SEED_ENV.SEED_CURATOR_PASSWORD!
    );

    const patchNoCsrf = await agent
      .patch(`/api/buildings/${buildingId}/geocode`)
      .send({ geocodeStatus: 'confirmed', lat: 44.4362, lng: 26.1015 });
    expect(patchNoCsrf.status).toBe(403);

    const postNoCsrf = await agent
      .post(`/api/buildings/${buildingId}/photos`)
      .attach('photo', VALID_JPEG_BYTES, { filename: 'facade.jpg', contentType: 'image/jpeg' });
    expect(postNoCsrf.status).toBe(403);
  });

  it('validates photo magic bytes and size limits, serves uploads statically, and returns photos in GET /api/buildings/:id', async () => {
    const buildingId = await insertSampleBuilding(pool);
    const { agent, csrf } = await loginAs(
      app,
      SEED_ENV.SEED_CURATOR_EMAIL!,
      SEED_ENV.SEED_CURATOR_PASSWORD!
    );

    // 1. Reject spoofed .jpg containing HTML/text bytes
    const spoofedRes = await agent
      .post(`/api/buildings/${buildingId}/photos`)
      .set('X-CSRF-Token', csrf)
      .attach('photo', Buffer.from('<html><script>alert(1)</script></html>'), {
        filename: 'spoofed.jpg',
        contentType: 'image/jpeg'
      });
    expect(spoofedRes.status).toBe(400);

    // 2. Reject > 5 MB file
    const oversized = Buffer.concat([VALID_PNG_BYTES, Buffer.alloc(5 * 1024 * 1024 + 100)]);
    const oversizedRes = await agent
      .post(`/api/buildings/${buildingId}/photos`)
      .set('X-CSRF-Token', csrf)
      .attach('photo', oversized, { filename: 'huge.png', contentType: 'image/png' });
    expect(oversizedRes.status).toBe(413);

    // 3. Accept valid PNG, JPEG, and WebP
    const pngRes = await agent
      .post(`/api/buildings/${buildingId}/photos`)
      .set('X-CSRF-Token', csrf)
      .field('caption', 'Fațadă principală')
      .attach('photo', VALID_PNG_BYTES, { filename: 'main.png', contentType: 'image/png' });
    expect(pngRes.status).toBe(201);
    expect(pngRes.body.photo.mimeType).toBe('image/png');
    expect(pngRes.body.photo.url).toMatch(/^\/uploads\/[a-f0-9-]+\.png$/);

    const webpRes = await agent
      .post(`/api/buildings/${buildingId}/photos`)
      .set('X-CSRF-Token', csrf)
      .attach('photo', VALID_WEBP_BYTES, { filename: 'side.webp', contentType: 'image/webp' });
    expect(webpRes.status).toBe(201);
    expect(webpRes.body.photo.mimeType).toBe('image/webp');

    // 4. Serve uploaded file via /uploads/* with nosniff
    const staticRes = await request(app).get(pngRes.body.photo.url as string);
    expect(staticRes.status).toBe(200);
    expect(staticRes.headers['x-content-type-options']).toBe('nosniff');

    // 5. Return photos in GET /api/buildings/:id
    const detailRes = await request(app).get(`/api/buildings/${buildingId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.photos).toHaveLength(2);
    expect(detailRes.body.photos[1].url).toBe(pngRes.body.photo.url);
    expect(detailRes.body.photos[1].caption).toBe('Fațadă principală');
  });

  it('promotes a < 0.80 auto_matched building onto the public map after curator confirmation and preserves manual_override', async () => {
    const buildingId = await insertSampleBuilding(pool, {
      externalKey: 'amccrs-2026-lowconf',
      geocodeConfidence: 0.62,
      geocodeStatus: 'auto_matched',
      duplicateGroupKey: null,
      duplicateStatus: 'none'
    });

    // Excluded from public map initially
    const beforeMap = await request(app).get('/api/buildings?mapOnly=true');
    expect(beforeMap.status).toBe(200);
    expect(beforeMap.body.items).toHaveLength(0);

    // Appears in review queue
    const { agent, csrf } = await loginAs(
      app,
      SEED_ENV.SEED_CURATOR_EMAIL!,
      SEED_ENV.SEED_CURATOR_PASSWORD!
    );
    const queueRes = await agent.get('/api/buildings/review-queue?filter=geocode');
    expect(queueRes.status).toBe(200);
    expect(queueRes.body.summary.geocodePending).toBe(1);
    expect(queueRes.body.items[0].id).toBe(buildingId);

    // Curator confirms coordinates
    const patchRes = await agent
      .patch(`/api/buildings/${buildingId}/geocode`)
      .set('X-CSRF-Token', csrf)
      .send({
        geocodeStatus: 'confirmed',
        lat: 44.4365,
        lng: 26.1019,
        reviewNotes: 'Verificat manual pe planul cadastral.'
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.building.manualOverride).toBe(true);
    expect(patchRes.body.building.geocodeStatus).toBe('confirmed');

    // Now visible on public map
    const afterMap = await request(app).get('/api/buildings?mapOnly=true');
    expect(afterMap.status).toBe(200);
    expect(afterMap.body.items).toHaveLength(1);
    expect(afterMap.body.items[0].id).toBe(buildingId);
  });

  it('allows curator to delete a building photo from DB and disk while rejecting visitor/subscriber with 403', async () => {
    const buildingId = await insertSampleBuilding(pool);
    const curator = await loginAs(
      app,
      SEED_ENV.SEED_CURATOR_EMAIL!,
      SEED_ENV.SEED_CURATOR_PASSWORD!
    );

    const uploadRes = await curator.agent
      .post(`/api/buildings/${buildingId}/photos`)
      .set('X-CSRF-Token', curator.csrf)
      .attach('photo', VALID_PNG_BYTES, 'facade.png')
      .field('caption', 'Fațadă test');
    expect(uploadRes.status).toBe(201);
    const photoId = uploadRes.body.photo.id as string;
    const savedFilename = path.basename(uploadRes.body.photo.filePath as string);
    const savedPath = path.join(uploadsDir, savedFilename);
    expect(fs.existsSync(savedPath)).toBe(true);

    // Visitor and subscriber are rejected with 403
    const deniedActors: Array<[string, string]> = [
      [SEED_ENV.SEED_VISITOR_EMAIL!, SEED_ENV.SEED_VISITOR_PASSWORD!],
      [SEED_ENV.SEED_SUBSCRIBER_EMAIL!, SEED_ENV.SEED_SUBSCRIBER_PASSWORD!]
    ];
    for (const [email, password] of deniedActors) {
      const actor = await loginAs(app, email, password);
      const denied = await actor.agent
        .delete(`/api/buildings/${buildingId}/photos/${photoId}`)
        .set('X-CSRF-Token', actor.csrf);
      expect(denied.status).toBe(403);
    }

    // Curator deletes photo from DB and disk
    const delRes = await curator.agent
      .delete(`/api/buildings/${buildingId}/photos/${photoId}`)
      .set('X-CSRF-Token', curator.csrf);
    expect(delRes.status).toBe(200);
    expect(delRes.body).toEqual({ deleted: true, id: photoId });
    expect(fs.existsSync(savedPath)).toBe(false);

    // Building detail now has 0 photos and repeat delete returns 404
    const detailRes = await request(app).get(`/api/buildings/${buildingId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.photos).toHaveLength(0);

    const repeatDel = await curator.agent
      .delete(`/api/buildings/${buildingId}/photos/${photoId}`)
      .set('X-CSRF-Token', curator.csrf);
    expect(repeatDel.status).toBe(404);
  });

  it('returns review-queue items and counts for filter=all, filter=geocode, and filter=duplicate', async () => {
    const geocodeOnlyId = await insertSampleBuilding(pool, {
      externalKey: 'amccrs-2026-rq-geocode-only',
      geocodeConfidence: 0.62,
      geocodeStatus: 'auto_matched',
      duplicateGroupKey: null,
      duplicateStatus: 'none'
    });
    const dupAId = await insertSampleBuilding(pool, {
      externalKey: 'amccrs-2026-rq-dup-a',
      geocodeConfidence: 1.0,
      geocodeStatus: 'confirmed',
      duplicateGroupKey: 'dup:s1:magheru:10',
      duplicateStatus: 'candidate'
    });
    const dupBId = await insertSampleBuilding(pool, {
      externalKey: 'amccrs-2026-rq-dup-b',
      geocodeConfidence: 1.0,
      geocodeStatus: 'confirmed',
      duplicateGroupKey: 'dup:s1:magheru:10',
      duplicateStatus: 'candidate'
    });
    const bothId = await insertSampleBuilding(pool, {
      externalKey: 'amccrs-2026-rq-both',
      geocodeConfidence: null,
      geocodeStatus: 'pending',
      duplicateGroupKey: 'dup:s1:victoriei:5',
      duplicateStatus: 'candidate'
    });

    const { agent } = await loginAs(
      app,
      SEED_ENV.SEED_CURATOR_EMAIL!,
      SEED_ENV.SEED_CURATOR_PASSWORD!
    );

    const allRes = await agent.get('/api/buildings/review-queue?filter=all&page=1&limit=25');
    expect(allRes.status).toBe(200);
    expect(allRes.body.total).toBe(4);
    expect(allRes.body.summary).toEqual({
      geocodePending: 2,
      duplicateCandidates: 3,
      totalPending: 4,
      reviewed: 0
    });
    expect(
      (allRes.body.items as Array<{ id: string }>).map((item) => item.id).sort()
    ).toEqual([geocodeOnlyId, dupAId, dupBId, bothId].sort());

    const geocodeRes = await agent.get('/api/buildings/review-queue?filter=geocode&page=1&limit=25');
    expect(geocodeRes.status).toBe(200);
    expect(geocodeRes.body.total).toBe(2);
    expect(
      (geocodeRes.body.items as Array<{ id: string }>).map((item) => item.id).sort()
    ).toEqual([geocodeOnlyId, bothId].sort());

    const duplicateRes = await agent.get(
      '/api/buildings/review-queue?filter=duplicate&page=1&limit=25'
    );
    expect(duplicateRes.status).toBe(200);
    expect(duplicateRes.body.total).toBe(3);
    expect(
      (duplicateRes.body.items as Array<{ id: string }>).map((item) => item.id).sort()
    ).toEqual([dupAId, dupBId, bothId].sort());

    const dupAItem = (
      duplicateRes.body.items as Array<{ id: string; duplicateGroup: Array<{ id: string }> }>
    ).find((item) => item.id === dupAId);
    expect(dupAItem?.duplicateGroup.map((s) => s.id)).toEqual([dupBId]);
  });

  it('excludes unreviewed auto-rejected rows from filter=reviewed, includes curator-reviewed rows, and supports q search', async () => {
    await insertSampleBuilding(pool, {
      externalKey: 'amccrs-2026-auto-rejected',
      geocodeConfidence: 0.2,
      geocodeStatus: 'rejected',
      duplicateGroupKey: null,
      duplicateStatus: 'none'
    });
    const buildingId = await insertSampleBuilding(pool, {
      externalKey: 'amccrs-2026-rq-reviewed',
      geocodeConfidence: 0.55,
      geocodeStatus: 'auto_matched',
      duplicateGroupKey: 'dup:s1:magheru:22',
      duplicateStatus: 'candidate'
    });

    const { agent, csrf } = await loginAs(
      app,
      SEED_ENV.SEED_CURATOR_EMAIL!,
      SEED_ENV.SEED_CURATOR_PASSWORD!
    );

    // Auto-rejected building (reviewed_at IS NULL) must NOT appear in filter=reviewed
    const beforeRes = await agent.get('/api/buildings/review-queue?filter=reviewed&page=1&limit=25');
    expect(beforeRes.status).toBe(200);
    expect(beforeRes.body.total).toBe(0);
    expect(beforeRes.body.summary.reviewed).toBe(0);

    // Search by external_key (amccrs key) and by address in pending queue
    const byKeyRes = await agent.get(
      '/api/buildings/review-queue?filter=all&q=amccrs-2026-auto-rejected'
    );
    expect(byKeyRes.status).toBe(200);
    expect(byKeyRes.body.total).toBe(1);
    expect(byKeyRes.body.items[0].externalKey).toBe('amccrs-2026-auto-rejected');
    expect(byKeyRes.body.summary.totalPending).toBe(2);

    const byAddrRes = await agent.get(
      '/api/buildings/review-queue?filter=all&q=balcescu'
    );
    expect(byAddrRes.status).toBe(200);
    expect(byAddrRes.body.total).toBe(2);

    const noMatchRes = await agent.get(
      '/api/buildings/review-queue?filter=all&q=adresa-inexistenta-xyz'
    );
    expect(noMatchRes.status).toBe(200);
    expect(noMatchRes.body.total).toBe(0);
    expect(noMatchRes.body.items).toHaveLength(0);

    // Curator saves a review decision
    const patchRes = await agent
      .patch(`/api/buildings/${buildingId}/geocode`)
      .set('X-CSRF-Token', csrf)
      .send({
        geocodeStatus: 'confirmed',
        lat: 44.4412,
        lng: 26.0987,
        duplicateStatus: 'confirmed_distinct',
        reviewNotes: 'Verificat pe ortofotoplan; corp A distinct de corp B.'
      });
    expect(patchRes.status).toBe(200);

    // Now appears in filter=reviewed (and still excludes the auto-rejected row)
    const afterRes = await agent.get('/api/buildings/review-queue?filter=reviewed&page=1&limit=25');
    expect(afterRes.status).toBe(200);
    expect(afterRes.body.total).toBe(1);
    expect(afterRes.body.summary.reviewed).toBe(1);
    expect(afterRes.body.items).toHaveLength(1);
    expect(afterRes.body.items[0].id).toBe(buildingId);
    expect(afterRes.body.items[0].geocodeStatus).toBe('confirmed');
    expect(afterRes.body.items[0].duplicateStatus).toBe('confirmed_distinct');
    expect(afterRes.body.items[0].reviewNotes).toBe(
      'Verificat pe ortofotoplan; corp A distinct de corp B.'
    );
    expect(typeof afterRes.body.items[0].reviewedAt).toBe('string');

    // Search inside filter=reviewed by key
    const reviewedSearchRes = await agent.get(
      '/api/buildings/review-queue?filter=reviewed&q=rq-reviewed'
    );
    expect(reviewedSearchRes.status).toBe(200);
    expect(reviewedSearchRes.body.total).toBe(1);
    expect(reviewedSearchRes.body.items[0].id).toBe(buildingId);
  });
});
