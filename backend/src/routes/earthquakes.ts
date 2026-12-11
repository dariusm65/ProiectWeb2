import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';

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
  page: z.coerce.number().int().min(1).default(1),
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

export function createEarthquakesRouter(pool: pg.Pool): Router {
  const router = Router();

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

      const [aftershocksRes, parentRes, feltCountRes] = await Promise.all([
        pool.query<SeismicEventRow>(
          `SELECT id, event_id, occurred_at, magnitude, magnitude_type, depth_km,
                  lat, lng, region, distance_to_bucharest_km,
                  estimated_intensity_bucharest, felt_in_bucharest,
                  parent_event_id, alert_sent_at
           FROM seismic_events
           WHERE parent_event_id = $1
           ORDER BY occurred_at ASC`,
          [row.id]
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

  return router;
}
