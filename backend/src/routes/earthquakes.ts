import crypto from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { parseSessionCookie, SESSION_COOKIE_NAME } from '../auth/cookies.js';
import type { AppConfig } from '../config.js';
import { createDbAuthRateLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';

const listEarthquakesQuerySchema = z.object({
  minMagnitude: z.coerce.number().min(0).max(10).optional(),
  feltOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  rootOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50)
});

interface SeismicEventRow {
  id: string;
  event_id: string;
  occurred_at: Date;
  magnitude: string;
  magnitude_type: string;
  depth_km: number;
  lat: number;
  lng: number;
  region: string | null;
  distance_to_bucharest_km: number;
  estimated_intensity_bucharest: string | null;
  felt_in_bucharest: boolean;
  parent_event_id: string | null;
  alert_sent_at: Date | null;
  aftershock_count?: string;
}

function mapEventRow(row: SeismicEventRow) {
  return {
    id: row.id,
    eventId: row.event_id,
    occurredAt: row.occurred_at.toISOString(),
    magnitude: Number(row.magnitude),
    magnitudeType: row.magnitude_type,
    depthKm: row.depth_km,
    lat: row.lat,
    lng: row.lng,
    region: row.region,
    distanceToBucharestKm: row.distance_to_bucharest_km,
    estimatedIntensityBucharest:
      row.estimated_intensity_bucharest !== null ? Number(row.estimated_intensity_bucharest) : null,
    feltInBucharest: row.felt_in_bucharest,
    parentEventId: row.parent_event_id,
    alertSentAt: row.alert_sent_at ? row.alert_sent_at.toISOString() : null,
    aftershockCount: row.aftershock_count !== undefined ? Number(row.aftershock_count) : undefined
  };
}

const SECTOR_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  'Sector 1': { lat: 44.462, lng: 26.075 },
  'Sector 2': { lat: 44.451, lng: 26.132 },
  'Sector 3': { lat: 44.419, lng: 26.142 },
  'Sector 4': { lat: 44.395, lng: 26.112 },
  'Sector 5': { lat: 44.405, lng: 26.065 },
  'Sector 6': { lat: 44.435, lng: 26.035 }
};

const feltReportSchema = z.object({
  intensity: z.number().int().min(1).max(10),
  sector: z
    .enum(['Sector 1', 'Sector 2', 'Sector 3', 'Sector 4', 'Sector 5', 'Sector 6'])
    .optional(),
  approxLat: z.number().min(43.5).max(48.5).optional(),
  approxLng: z.number().min(20.0).max(30.0).optional(),
  notes: z.string().trim().max(240).optional()
});

interface FeltReportRow {
  id: string;
  seismic_event_id: string;
  user_id: string | null;
  intensity: number;
  approx_lat: number;
  approx_lng: number;
  sector: string | null;
  notes: string | null;
  created_at: Date;
}

function mapFeltRow(row: FeltReportRow) {
  return {
    id: row.id,
    seismicEventId: row.seismic_event_id,
    intensity: row.intensity,
    approxLat: row.approx_lat,
    approxLng: row.approx_lng,
    sector: row.sector,
    notes: row.notes,
    createdAt: row.created_at.toISOString()
  };
}

export function createEarthquakesRouter(pool: pg.Pool, config: AppConfig): Router {
  const router = Router();
  const feltRateLimit: RequestHandler = createDbAuthRateLimiter(pool, config);

  router.get('/', async (req, res, next) => {
    try {
      const parsed = listEarthquakesQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid query parameters.' });
        return;
      }

      const { minMagnitude, feltOnly, rootOnly, page, limit } = parsed.data;
      const where: string[] = [];
      const params: unknown[] = [];

      if (minMagnitude !== undefined) {
        params.push(minMagnitude);
        where.push(`e.magnitude >= $${params.length}`);
      }
      if (feltOnly) {
        where.push(`e.felt_in_bucharest = TRUE`);
      }
      if (rootOnly) {
        where.push(`e.parent_event_id IS NULL`);
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const countRes = await pool.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM seismic_events e ${whereSql}`,
        params
      );
      const total = Number(countRes.rows[0]?.total ?? 0);

      const offset = (page - 1) * limit;
      const listParams = [...params, limit, offset];
      const rowsRes = await pool.query<SeismicEventRow>(
        `SELECT e.id, e.event_id, e.occurred_at, e.magnitude, e.magnitude_type, e.depth_km,
                e.lat, e.lng, e.region, e.distance_to_bucharest_km,
                e.estimated_intensity_bucharest, e.felt_in_bucharest,
                e.parent_event_id, e.alert_sent_at,
                (SELECT COUNT(*) FROM seismic_events c WHERE c.parent_event_id = e.id) AS aftershock_count
         FROM seismic_events e
         ${whereSql}
         ORDER BY e.occurred_at DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
      );

      res.status(200).json({
        page,
        limit,
        total,
        items: rowsRes.rows.map(mapEventRow)
      });
    } catch (err) {
      next(err);
    }
  });

  // Registered before /:id so Express does not treat "status" as an event ID
  router.get('/status', async (_req, res, next) => {
    try {
      const [latestRes, totalsRes, recentRes] = await Promise.all([
        pool.query<{
          last_poll_at: Date;
          last_status: 'ok' | 'error';
          last_polled_count: number;
          last_inserted_count: number;
        }>(
          `SELECT last_poll_at, last_status, last_polled_count, last_inserted_count
           FROM infp_poll_daily
           ORDER BY last_poll_at DESC, poll_date DESC
           LIMIT 1`
        ),
        pool.query<{
          first_poll_at: Date | null;
          active_days: string;
          total_success_polls: string;
          total_error_polls: string;
          first_ingested_at: Date | null;
        }>(
          `SELECT
             (SELECT MIN(first_poll_at) FROM infp_poll_daily) AS first_poll_at,
             (SELECT COUNT(*) FILTER (WHERE success_count > 0) FROM infp_poll_daily) AS active_days,
             (SELECT COALESCE(SUM(success_count), 0) FROM infp_poll_daily) AS total_success_polls,
             (SELECT COALESCE(SUM(error_count), 0) FROM infp_poll_daily) AS total_error_polls,
             (SELECT MIN(ingested_at) FROM seismic_events) AS first_ingested_at`
        ),
        pool.query<{
          poll_date: string;
          first_poll_at: Date;
          last_poll_at: Date;
          success_count: number;
          error_count: number;
          last_status: 'ok' | 'error';
          last_polled_count: number;
          last_inserted_count: number;
          last_error: string | null;
        }>(
          `SELECT
             TO_CHAR(poll_date, 'YYYY-MM-DD') AS poll_date,
             first_poll_at,
             last_poll_at,
             success_count,
             error_count,
             last_status,
             last_polled_count,
             last_inserted_count,
             last_error
           FROM infp_poll_daily
           ORDER BY poll_date DESC
           LIMIT 30`
        )
      ]);

      const latest = latestRes.rows[0] ?? null;
      const totals = totalsRes.rows[0];

      res.status(200).json({
        lastPollAt: latest ? latest.last_poll_at.toISOString() : null,
        lastStatus: latest ? latest.last_status : null,
        lastPolledCount: latest ? Number(latest.last_polled_count) : 0,
        lastInsertedCount: latest ? Number(latest.last_inserted_count) : 0,
        firstPollAt: totals?.first_poll_at ? totals.first_poll_at.toISOString() : null,
        firstIngestedAt: totals?.first_ingested_at ? totals.first_ingested_at.toISOString() : null,
        activeDays: Number(totals?.active_days ?? 0),
        totalSuccessPolls: Number(totals?.total_success_polls ?? 0),
        totalErrorPolls: Number(totals?.total_error_polls ?? 0),
        recentDays: recentRes.rows.map((row) => ({
          pollDate: row.poll_date,
          firstPollAt: row.first_poll_at.toISOString(),
          lastPollAt: row.last_poll_at.toISOString(),
          successCount: Number(row.success_count),
          errorCount: Number(row.error_count),
          lastStatus: row.last_status,
          lastPolledCount: Number(row.last_polled_count),
          lastInsertedCount: Number(row.last_inserted_count),
          lastError: row.last_error
        }))
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const rawId = req.params.id.trim();
      const isUuid = z.string().uuid().safeParse(rawId).success;

      const eventRes = await pool.query<SeismicEventRow>(
        `SELECT id, event_id, occurred_at, magnitude, magnitude_type, depth_km,
                lat, lng, region, distance_to_bucharest_km,
                estimated_intensity_bucharest, felt_in_bucharest,
                parent_event_id, alert_sent_at
         FROM seismic_events
         WHERE ${isUuid ? 'id = $1' : 'event_id = $1'}`,
        [rawId]
      );

      const row = eventRes.rows[0];
      if (!row) {
        res.status(404).json({ error: 'Seismic event not found.' });
        return;
      }

      const rootId = row.parent_event_id ?? row.id;

      const [aftershocksRes, parentRes, feltCountRes] = await Promise.all([
        pool.query<SeismicEventRow>(
          `SELECT id, event_id, occurred_at, magnitude, magnitude_type, depth_km,
                  lat, lng, region, distance_to_bucharest_km,
                  estimated_intensity_bucharest, felt_in_bucharest,
                  parent_event_id, alert_sent_at
           FROM seismic_events
           WHERE parent_event_id = $1
           ORDER BY occurred_at ASC`,
          [rootId]
        ),
        row.parent_event_id
          ? pool.query<SeismicEventRow>(
              `SELECT id, event_id, occurred_at, magnitude, magnitude_type, depth_km,
                      lat, lng, region, distance_to_bucharest_km,
                      estimated_intensity_bucharest, felt_in_bucharest,
                      parent_event_id, alert_sent_at
               FROM seismic_events
               WHERE id = $1`,
              [row.parent_event_id]
            )
          : Promise.resolve({ rows: [] as SeismicEventRow[] }),
        pool.query<{ total: string }>(
          'SELECT COUNT(*) AS total FROM felt_reports WHERE seismic_event_id = $1',
          [row.id]
        )
      ]);

      res.status(200).json({
        event: mapEventRow(row),
        parentEvent: parentRes.rows[0] ? mapEventRow(parentRes.rows[0]) : null,
        aftershocks: aftershocksRes.rows.map(mapEventRow),
        feltReportsCount: Number(feltCountRes.rows[0]?.total ?? 0)
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/felt', async (req, res, next) => {
    try {
      const rawId = req.params.id.trim();
      const isUuid = z.string().uuid().safeParse(rawId).success;
      const eventRes = await pool.query<{ id: string }>(
        `SELECT id FROM seismic_events WHERE ${isUuid ? 'id = $1' : 'event_id = $1'}`,
        [rawId]
      );
      const eventRow = eventRes.rows[0];
      if (!eventRow) {
        res.status(404).json({ error: 'Seismic event not found.' });
        return;
      }

      const reportsRes = await pool.query<FeltReportRow>(
        `SELECT id, seismic_event_id, user_id, intensity, approx_lat, approx_lng, sector, notes, created_at
         FROM felt_reports
         WHERE seismic_event_id = $1
         ORDER BY created_at DESC
         LIMIT 500`,
        [eventRow.id]
      );

      const reports = reportsRes.rows.map(mapFeltRow);
      const total = reports.length;
      const averageIntensity =
        total > 0
          ? Number(
              (reports.reduce((acc, r) => acc + r.intensity, 0) / total).toFixed(1)
            )
          : null;

      res.status(200).json({
        total,
        averageIntensity,
        reports
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/felt', feltRateLimit, validateBody(feltReportSchema), async (req, res, next) => {
    try {
      const rawId = String(req.params.id ?? '').trim();
      const isUuid = z.string().uuid().safeParse(rawId).success;
      const eventRes = await pool.query<{ id: string }>(
        `SELECT id FROM seismic_events WHERE ${isUuid ? 'id = $1' : 'event_id = $1'}`,
        [rawId]
      );
      const eventRow = eventRes.rows[0];
      if (!eventRow) {
        res.status(404).json({ error: 'Seismic event not found.' });
        return;
      }

      let userId: string | null = null;
      const parsedCookie = parseSessionCookie(
        req.cookies?.[SESSION_COOKIE_NAME] as string | undefined,
        config.sessionSecret
      );
      if (parsedCookie) {
        const sessRes = await pool.query<{ user_id: string }>(
          `SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > NOW() LIMIT 1`,
          [parsedCookie.tokenHash]
        );
        userId = sessRes.rows[0]?.user_id ?? null;
      }

      const body = req.body as z.infer<typeof feltReportSchema>;
      const centroid = body.sector ? SECTOR_CENTROIDS[body.sector] : undefined;
      const approxLat = body.approxLat ?? centroid?.lat ?? 44.4268;
      const approxLng = body.approxLng ?? centroid?.lng ?? 26.1025;
      const sector = body.sector ?? null;
      const notes = body.notes && body.notes.length > 0 ? body.notes : null;

      const rawFingerprint = userId
        ? `user:${userId}`
        : `anon:${req.ip ?? 'unknown'}`;
      const reporterHash = crypto
        .createHmac('sha256', config.sessionSecret)
        .update(rawFingerprint)
        .digest('hex');

      const upserted = await pool.query<FeltReportRow & { is_new: boolean }>(
        `INSERT INTO felt_reports (
           seismic_event_id, user_id, intensity, approx_lat, approx_lng, sector, notes, reporter_hash
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (seismic_event_id, reporter_hash) WHERE reporter_hash IS NOT NULL
         DO UPDATE SET
           intensity = EXCLUDED.intensity,
           approx_lat = EXCLUDED.approx_lat,
           approx_lng = EXCLUDED.approx_lng,
           sector = EXCLUDED.sector,
           notes = EXCLUDED.notes,
           user_id = COALESCE(EXCLUDED.user_id, felt_reports.user_id)
         RETURNING id, seismic_event_id, user_id, intensity, approx_lat, approx_lng, sector, notes, created_at,
                   (xmax = 0) AS is_new`,
        [eventRow.id, userId, body.intensity, approxLat, approxLng, sector, notes, reporterHash]
      );

      const savedRow = upserted.rows[0]!;
      res.status(savedRow.is_new ? 201 : 200).json({
        updated: !savedRow.is_new,
        report: mapFeltRow(savedRow)
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
