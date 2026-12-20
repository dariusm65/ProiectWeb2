import type pg from 'pg';
import { dispatchSeismicAlerts, type MailTransport } from '../alerts/mailer.js';
import type { AppConfig } from '../config.js';

export interface ParsedInfpEvent {
  eventId: string;
  occurredAt: Date;
  magnitude: number;
  magnitudeType: string;
  depthKm: number;
  lat: number;
  lng: number;
  region: string | null;
  rawPayload?: unknown;
}

export type AlertDecisionReason =
  | 'initial_threshold'
  | 'felt_in_bucharest'
  | 'aftershock_escalation'
  | 'suppressed'
  | 'below_threshold';

export interface IngestSeismicEventResult {
  id: string;
  eventId: string;
  inserted: boolean;
  distanceToBucharestKm: number;
  estimatedIntensityBucharest: number;
  feltInBucharest: boolean;
  parentEventId: string | null;
  shouldAlert: boolean;
  alertReason: AlertDecisionReason;
}

export interface PollInfpResult {
  ok: boolean;
  fetchedCount: number;
  ingestedCount: number;
  insertedCount: number;
  error?: string;
}

const EARTH_RADIUS_KM = 6371;

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

export function estimateBucharestIntensity(
  magnitude: number,
  distanceKm: number,
  depthKm: number
): number {
  const hypocentralDist = Math.max(10, Math.hypot(distanceKm, depthKm));
  const raw = 1.5 * magnitude - 3.5 * Math.log10(hypocentralDist) + 3.0;
  const clamped = Math.max(1, Math.min(12, raw));
  return Number(clamped.toFixed(1));
}

function parseUtcTimestamp(raw: string): Date {
  const trimmed = raw.trim();
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed) && !hasTz) {
    return new Date(`${trimmed}Z`);
  }
  return new Date(trimmed);
}

function asNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function asString(val: unknown): string | null {
  return typeof val === 'string' && val.trim() !== '' ? val.trim() : null;
}

function normalizeRecord(raw: Record<string, unknown>, fallbackId?: unknown): ParsedInfpEvent | null {
  const eventId =
    asString(raw.eventId) ??
    asString(raw.event_id) ??
    asString(raw.evid) ??
    asString(raw.id) ??
    asString(fallbackId);

  const timeRaw = raw.occurredAt ?? raw.occurred_at ?? raw.time ?? raw.origintime ?? raw.date;
  const occurredAt =
    timeRaw instanceof Date
      ? timeRaw
      : typeof timeRaw === 'string'
        ? parseUtcTimestamp(timeRaw)
        : typeof timeRaw === 'number'
          ? new Date(timeRaw)
          : null;

  const lat = asNumber(raw.lat ?? raw.latitude);
  const lng = asNumber(raw.lng ?? raw.lon ?? raw.longitude);
  const depthKm = asNumber(raw.depthKm ?? raw.depth_km ?? raw.depth) ?? 10;
  const magnitude = asNumber(raw.magnitude ?? raw.mag);

  if (
    !eventId ||
    !occurredAt ||
    Number.isNaN(occurredAt.getTime()) ||
    lat === null ||
    lng === null ||
    magnitude === null
  ) {
    return null;
  }

  return {
    eventId,
    occurredAt,
    magnitude: Number(magnitude.toFixed(1)),
    magnitudeType: asString(raw.magnitudeType ?? raw.magType) ?? 'ML',
    depthKm: Math.max(0, Number(depthKm.toFixed(2))),
    lat,
    lng,
    region: asString(raw.region ?? raw.place ?? raw.location) ?? null,
    rawPayload: raw
  };
}

function parseFdsnTextFeed(text: string): ParsedInfpEvent[] {
  const events: ParsedInfpEvent[] = [];
  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const cols = line.split('|');
    if (cols.length < 11) {
      continue;
    }
    const eventId = asString(cols[0]);
    const timeStr = asString(cols[1]);
    const lat = asNumber(cols[2]);
    const lng = asNumber(cols[3]);
    const depthKm = asNumber(cols[4]) ?? 10;
    const magType = asString(cols[9])?.toUpperCase() ?? 'ML';
    const magnitude = asNumber(cols[10]);
    const region = asString(cols[12]);

    if (!eventId || !timeStr || lat === null || lng === null || magnitude === null) {
      continue;
    }
    const occurredAt = parseUtcTimestamp(timeStr);
    if (Number.isNaN(occurredAt.getTime())) {
      continue;
    }

    events.push({
      eventId,
      occurredAt,
      magnitude: Number(magnitude.toFixed(1)),
      magnitudeType: magType,
      depthKm: Math.max(0, Number(depthKm.toFixed(2))),
      lat,
      lng,
      region,
      rawPayload: { format: 'fdsn-text', line }
    });
  }
  return events;
}

export function parseInfpFeed(payload: unknown): ParsedInfpEvent[] {
  if (typeof payload === 'string') {
    const trimmed = payload.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return parseInfpFeed(JSON.parse(trimmed) as unknown);
      } catch {
        return [];
      }
    }
    return parseFdsnTextFeed(trimmed);
  }
  if (!payload || typeof payload !== 'object') {
    return [];
  }

  const events: ParsedInfpEvent[] = [];

  // GeoJSON FeatureCollection
  if ('type' in payload && payload.type === 'FeatureCollection' && 'features' in payload && Array.isArray(payload.features)) {
    for (const feature of payload.features) {
      if (!feature || typeof feature !== 'object') continue;
      const f = feature as Record<string, unknown>;
      const props = (f.properties && typeof f.properties === 'object' ? f.properties : {}) as Record<string, unknown>;
      const geom = (f.geometry && typeof f.geometry === 'object' ? f.geometry : {}) as Record<string, unknown>;
      const coords = Array.isArray(geom.coordinates) ? geom.coordinates : [];
      const merged: Record<string, unknown> = {
        ...props,
        lng: props.lng ?? props.lon ?? coords[0],
        lat: props.lat ?? coords[1],
        depth: props.depth ?? props.depthKm ?? coords[2]
      };
      const parsed = normalizeRecord(merged, f.id);
      if (parsed) {
        parsed.rawPayload = feature;
        events.push(parsed);
      }
    }
    return events;
  }

  const list = Array.isArray(payload)
    ? payload
    : 'data' in payload && Array.isArray(payload.data)
      ? payload.data
      : 'events' in payload && Array.isArray(payload.events)
        ? payload.events
        : [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const parsed = normalizeRecord(item as Record<string, unknown>);
    if (parsed) {
      events.push(parsed);
    }
  }

  return events;
}

export async function ingestSeismicEvent(
  pool: pg.Pool,
  event: ParsedInfpEvent,
  config: AppConfig,
  options: { mailTransport?: MailTransport | null; skipAlertDispatch?: boolean } = {}
): Promise<IngestSeismicEventResult> {
  const distanceToBucharestKm = haversineKm(
    event.lat,
    event.lng,
    config.referenceCity.lat,
    config.referenceCity.lng
  );
  const estimatedIntensityBucharest = estimateBucharestIntensity(
    event.magnitude,
    distanceToBucharestKm,
    event.depthKm
  );
  const feltInBucharest = estimatedIntensityBucharest >= config.feltIntensityThreshold;

  const meetsAlertCriteria =
    event.magnitude >= config.alertMinMagnitudeRo || feltInBucharest;

  const existing = await pool.query<{
    id: string;
    parent_event_id: string | null;
  }>('SELECT id, parent_event_id FROM seismic_events WHERE event_id = $1', [event.eventId]);

  if (existing.rows[0]) {
    const row = existing.rows[0];
    await pool.query(
      `UPDATE seismic_events
       SET occurred_at = $2,
           magnitude = $3,
           magnitude_type = $4,
           depth_km = $5,
           lat = $6,
           lng = $7,
           region = $8,
           distance_to_bucharest_km = $9,
           estimated_intensity_bucharest = $10,
           felt_in_bucharest = $11,
           raw_payload = $12::jsonb
       WHERE id = $1`,
      [
        row.id,
        event.occurredAt.toISOString(),
        event.magnitude,
        event.magnitudeType,
        event.depthKm,
        event.lat,
        event.lng,
        event.region,
        distanceToBucharestKm,
        estimatedIntensityBucharest,
        feltInBucharest,
        JSON.stringify(event.rawPayload ?? null)
      ]
    );

    return {
      id: row.id,
      eventId: event.eventId,
      inserted: false,
      distanceToBucharestKm,
      estimatedIntensityBucharest,
      feltInBucharest,
      parentEventId: row.parent_event_id,
      shouldAlert: false,
      alertReason: 'suppressed'
    };
  }

  // Check for an active root event within ALERT_WINDOW_HOURS and ALERT_RADIUS_KM (D-010, D-014)
  const windowStart = new Date(
    event.occurredAt.getTime() - config.alertWindowHours * 60 * 60 * 1000
  );
  const candidates = await pool.query<{
    id: string;
    lat: number;
    lng: number;
    magnitude: string;
    occurred_at: Date;
  }>(
    `SELECT id, lat, lng, magnitude, occurred_at
     FROM seismic_events
     WHERE parent_event_id IS NULL
       AND occurred_at >= $1
       AND occurred_at <= $2
     ORDER BY occurred_at DESC`,
    [windowStart.toISOString(), event.occurredAt.toISOString()]
  );

  let parentEventId: string | null = null;
  for (const candidate of candidates.rows) {
    const dist = haversineKm(event.lat, event.lng, candidate.lat, candidate.lng);
    if (dist <= config.alertRadiusKm) {
      parentEventId = candidate.id;
      break;
    }
  }

  let shouldAlert = false;
  let alertReason: AlertDecisionReason = 'below_threshold';

  if (parentEventId !== null) {
    const maxRes = await pool.query<{ max_mag: string }>(
      `SELECT MAX(magnitude) AS max_mag
       FROM seismic_events
       WHERE id = $1 OR parent_event_id = $1`,
      [parentEventId]
    );
    const sequenceMax = Number(maxRes.rows[0]?.max_mag ?? 0);
    if (
      meetsAlertCriteria &&
      event.magnitude >= Number((sequenceMax + config.alertEscalationDelta).toFixed(1))
    ) {
      shouldAlert = true;
      alertReason = 'aftershock_escalation';
    } else {
      shouldAlert = false;
      alertReason = 'suppressed';
    }
  } else if (meetsAlertCriteria) {
    shouldAlert = true;
    alertReason =
      event.magnitude >= config.alertMinMagnitudeRo ? 'initial_threshold' : 'felt_in_bucharest';
  }

  const inserted = await pool.query<{ id: string }>(
    `INSERT INTO seismic_events (
       event_id, occurred_at, magnitude, magnitude_type, depth_km, lat, lng, region,
       distance_to_bucharest_km, estimated_intensity_bucharest, felt_in_bucharest,
       parent_event_id, raw_payload
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8,
       $9, $10, $11,
       $12, $13::jsonb
     )
     RETURNING id`,
    [
      event.eventId,
      event.occurredAt.toISOString(),
      event.magnitude,
      event.magnitudeType,
      event.depthKm,
      event.lat,
      event.lng,
      event.region,
      distanceToBucharestKm,
      estimatedIntensityBucharest,
      feltInBucharest,
      parentEventId,
      JSON.stringify(event.rawPayload ?? null)
    ]
  );

  const result: IngestSeismicEventResult = {
    id: inserted.rows[0]!.id,
    eventId: event.eventId,
    inserted: true,
    distanceToBucharestKm,
    estimatedIntensityBucharest,
    feltInBucharest,
    parentEventId,
    shouldAlert,
    alertReason
  };

  if (result.shouldAlert && !options.skipAlertDispatch) {
    try {
      await dispatchSeismicAlerts(pool, config, result, event, options.mailTransport);
    } catch (err) {
      if (config.nodeEnv !== 'test') {
        console.warn(
          '[p39-alerts] dispatch warning:',
          err instanceof Error ? err.message : String(err)
        );
      }
    }
  }

  return result;
}

export function buildInfpRequestUrl(feedUrl: string): string {
  let url: URL;
  try {
    url = new URL(feedUrl);
  } catch {
    return feedUrl;
  }

  if (!url.pathname.includes('/fdsnws/event')) {
    return feedUrl;
  }

  if (!url.searchParams.get('orderby')?.trim()) {
    url.searchParams.set('orderby', 'time');
  }

  return url.toString();
}

export interface RecordInfpPollRunInput {
  status: 'ok' | 'error';
  polledCount?: number;
  insertedCount?: number;
  errorMessage?: string | null;
  polledAt?: Date;
}

export async function recordInfpPollRun(
  pool: pg.Pool,
  input: RecordInfpPollRunInput
): Promise<void> {
  const polledAt = input.polledAt ?? new Date();
  const pollDateUtc = polledAt.toISOString().slice(0, 10);
  const successInc = input.status === 'ok' ? 1 : 0;
  const errorInc = input.status === 'error' ? 1 : 0;
  const polledCount = Math.max(0, Math.trunc(input.polledCount ?? 0));
  const insertedCount = Math.max(0, Math.trunc(input.insertedCount ?? 0));
  const lastError =
    input.status === 'ok'
      ? null
      : (input.errorMessage?.trim() || 'Unknown INFP poll error').slice(0, 500);

  await pool.query(
    `INSERT INTO infp_poll_daily (
       poll_date,
       first_poll_at,
       last_poll_at,
       success_count,
       error_count,
       last_status,
       last_polled_count,
       last_inserted_count,
       last_error
     ) VALUES ($1::date, $2::timestamptz, $2::timestamptz, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (poll_date) DO UPDATE SET
       first_poll_at = LEAST(infp_poll_daily.first_poll_at, EXCLUDED.first_poll_at),
       last_poll_at = GREATEST(infp_poll_daily.last_poll_at, EXCLUDED.last_poll_at),
       success_count = infp_poll_daily.success_count + EXCLUDED.success_count,
       error_count = infp_poll_daily.error_count + EXCLUDED.error_count,
       last_status = EXCLUDED.last_status,
       last_polled_count = EXCLUDED.last_polled_count,
       last_inserted_count = EXCLUDED.last_inserted_count,
       last_error = EXCLUDED.last_error`,
    [
      pollDateUtc,
      polledAt.toISOString(),
      successInc,
      errorInc,
      input.status,
      polledCount,
      insertedCount,
      lastError
    ]
  );
}

export async function pollInfpOnce(
  pool: pg.Pool,
  config: AppConfig,
  options: { fetchFn?: typeof fetch; mailTransport?: MailTransport | null } = {}
): Promise<PollInfpResult> {
  if (!config.infpFeedUrl) {
    return { ok: true, fetchedCount: 0, ingestedCount: 0, insertedCount: 0 };
  }

  const fetchFn = options.fetchFn ?? fetch;
  const requestUrl = buildInfpRequestUrl(config.infpFeedUrl);
  try {
    const response = await fetchFn(requestUrl, {
      headers: { Accept: 'application/json, text/plain;q=0.9, */*;q=0.8' },
      signal: AbortSignal.timeout(15_000)
    });
    if (!response.ok) {
      return {
        ok: false,
        fetchedCount: 0,
        ingestedCount: 0,
        insertedCount: 0,
        error: `INFP feed HTTP ${response.status}`
      };
    }
    const bodyText = await response.text();
    const events = parseInfpFeed(bodyText).sort(
      (a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.eventId.localeCompare(b.eventId)
    );
    let ingestedCount = 0;
    let insertedCount = 0;
    for (const event of events) {
      const res = await ingestSeismicEvent(pool, event, config, {
        mailTransport: options.mailTransport
      });
      ingestedCount += 1;
      if (res.inserted) {
        insertedCount += 1;
      }
    }
    return { ok: true, fetchedCount: events.length, ingestedCount, insertedCount };
  } catch (err) {
    return {
      ok: false,
      fetchedCount: 0,
      ingestedCount: 0,
      insertedCount: 0,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
