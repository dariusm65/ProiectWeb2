import type pg from 'pg';
import type { AppConfig } from '../config.js';
import { normalizeStreetName, stripDiacriticsLower } from './importAmccrs.js';

export const BUCHAREST_BOUNDS = {
  minLat: 44.33,
  maxLat: 44.55,
  minLng: 25.95,
  maxLng: 26.25
} as const;

export interface NominatimCandidate {
  lat: string;
  lon: string;
  addresstype?: string;
  class?: string;
  type?: string;
  display_name?: string;
  address?: {
    road?: string;
    house_number?: string;
    city?: string;
    suburb?: string;
  };
}

export interface GeocodeSummary {
  processed: number;
  autoMatched: number;
  needsReview: number;
  rejected: number;
  cacheHits: number;
}

export interface GeocodeOptions {
  limit?: number;
  dryRun?: boolean;
  fetchFn?: typeof fetch;
  minIntervalMs?: number;
}

interface PendingBuildingRow {
  id: string;
  external_key: string;
  street_address: string;
  normalized_street: string;
  street_number: string | null;
  number_start: number | null;
  number_end: number | null;
  sector: string;
}

export function cleanAddressForGeocode(input: string): string {
  return input
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\([^)]*$/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeNumberTokenForGeocode(
  numberStart: number | null,
  streetNumber: string | null
): string {
  if (numberStart !== null) {
    return String(numberStart);
  }
  if (!streetNumber) {
    return '';
  }
  const cleaned = cleanAddressForGeocode(streetNumber);
  const rangeFirst = cleaned.match(/(\d+)\s*[÷–—-]\s*\d+/);
  if (rangeFirst?.[1]) {
    return rangeFirst[1];
  }
  return cleaned;
}

export function isWithinBucharestBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= BUCHAREST_BOUNDS.minLat &&
    lat <= BUCHAREST_BOUNDS.maxLat &&
    lng >= BUCHAREST_BOUNDS.minLng &&
    lng <= BUCHAREST_BOUNDS.maxLng
  );
}

function scoreCandidate(
  candidate: NominatimCandidate,
  building: PendingBuildingRow,
  isStreetFallback: boolean
): number {
  const lat = Number(candidate.lat);
  const lng = Number(candidate.lon);
  if (!isWithinBucharestBounds(lat, lng)) {
    return 0;
  }

  let score = isStreetFallback ? 0.45 : 0.65;

  const road = stripDiacriticsLower(candidate.address?.road ?? '');
  const expectedStreet = building.normalized_street;
  const roadTokens = new Set(road.split(/\s+/).filter((t) => t.length > 2));
  const expectedTokens = expectedStreet.split(/\s+/).filter((t) => t.length > 2);
  if (expectedTokens.length > 0) {
    const matched = expectedTokens.filter((t) => roadTokens.has(t)).length;
    score += 0.15 * (matched / expectedTokens.length);
  }

  const houseNum = candidate.address?.house_number?.trim();
  if (!isStreetFallback && houseNum && building.number_start !== null) {
    const parsedNum = Number.parseInt(houseNum, 10);
    if (
      Number.isFinite(parsedNum) &&
      parsedNum >= building.number_start &&
      parsedNum <= (building.number_end ?? building.number_start)
    ) {
      score += 0.16;
    }
  }

  if (!isStreetFallback && (candidate.addresstype === 'building' || candidate.addresstype === 'house')) {
    score += 0.04;
  }

  if (isStreetFallback) {
    return Math.min(0.65, Number(score.toFixed(3)));
  }
  return Math.min(0.98, Number(score.toFixed(3)));
}

async function queryNominatimWithCache(
  pool: pg.Pool,
  config: AppConfig,
  query: string,
  fetchFn: typeof fetch,
  state: { lastRequestAt: number; cacheHits: number; minIntervalMs: number }
): Promise<NominatimCandidate[]> {
  const normalizedQuery = stripDiacriticsLower(query).replace(/\s+/g, ' ').trim();
  const cached = await pool.query<{ raw_response: NominatimCandidate[] }>(
    'SELECT raw_response FROM geocode_cache WHERE normalized_query = $1',
    [normalizedQuery]
  );
  if (cached.rows[0]) {
    state.cacheHits += 1;
    return Array.isArray(cached.rows[0].raw_response) ? cached.rows[0].raw_response : [];
  }

  const elapsed = Date.now() - state.lastRequestAt;
  if (state.minIntervalMs > 0 && elapsed < state.minIntervalMs) {
    await new Promise((resolve) => setTimeout(resolve, state.minIntervalMs - elapsed));
  }
  state.lastRequestAt = Date.now();

  const url = new URL('/search', config.nominatimBaseUrl);
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('countrycodes', 'ro');
  url.searchParams.set(
    'viewbox',
    `${BUCHAREST_BOUNDS.minLng},${BUCHAREST_BOUNDS.maxLat},${BUCHAREST_BOUNDS.maxLng},${BUCHAREST_BOUNDS.minLat}`
  );
  url.searchParams.set('bounded', '1');
  url.searchParams.set('limit', '5');

  const response = await fetchFn(url.toString(), {
    headers: {
      'User-Agent': config.nominatimUserAgent,
      Accept: 'application/json'
    }
  });
  if (!response.ok) {
    throw new Error(`Nominatim HTTP ${response.status} for query "${query}"`);
  }

  const payload = (await response.json()) as NominatimCandidate[];
  const best = payload[0];
  const bestLat = best ? Number(best.lat) : null;
  const bestLng = best ? Number(best.lon) : null;

  await pool.query(
    `INSERT INTO geocode_cache (normalized_query, raw_response, lat, lng, provider)
     VALUES ($1, $2::jsonb, $3, $4, 'nominatim')
     ON CONFLICT (normalized_query) DO UPDATE SET
       raw_response = EXCLUDED.raw_response,
       lat = EXCLUDED.lat,
       lng = EXCLUDED.lng,
       fetched_at = NOW()`,
    [
      normalizedQuery,
      JSON.stringify(payload),
      bestLat !== null && Number.isFinite(bestLat) ? bestLat : null,
      bestLng !== null && Number.isFinite(bestLng) ? bestLng : null
    ]
  );

  return payload;
}

export async function geocodePendingBuildings(
  pool: pg.Pool,
  config: AppConfig,
  options: GeocodeOptions = {}
): Promise<GeocodeSummary> {
  const fetchFn = options.fetchFn ?? fetch;
  const minIntervalMs = options.minIntervalMs ?? 1050;
  const limit = options.limit ?? 200;

  const pending = await pool.query<PendingBuildingRow>(
    `SELECT id, external_key, street_address, normalized_street, street_number, number_start, number_end, sector
     FROM buildings
     WHERE manual_override = FALSE AND geocode_status = 'pending'
     ORDER BY external_key ASC
     LIMIT $1`,
    [limit]
  );

  const summary: GeocodeSummary = {
    processed: 0,
    autoMatched: 0,
    needsReview: 0,
    rejected: 0,
    cacheHits: 0
  };
  const state = { lastRequestAt: 0, cacheHits: 0, minIntervalMs };

  for (const building of pending.rows) {
    summary.processed += 1;
    const cleanedStreet = cleanAddressForGeocode(building.street_address);
    const expandedStreet = normalizeStreetName(cleanedStreet) || cleanedStreet;
    const numberToken = normalizeNumberTokenForGeocode(
      building.number_start,
      building.street_number
    );
    const step1Query = `${expandedStreet} ${numberToken}, ${building.sector}, București, Romania`
      .replace(/\s+/g, ' ')
      .trim();

    let candidates = await queryNominatimWithCache(pool, config, step1Query, fetchFn, state);
    let isFallback = false;

    if (candidates.length === 0) {
      isFallback = true;
      const step2Query = `${expandedStreet}, ${building.sector}, București, Romania`;
      candidates = await queryNominatimWithCache(pool, config, step2Query, fetchFn, state);
    }

    let bestCandidate: NominatimCandidate | null = null;
    let bestScore = 0;
    for (const candidate of candidates) {
      const score = scoreCandidate(candidate, building, isFallback);
      if (score > bestScore) {
        bestScore = score;
        bestCandidate = candidate;
      }
    }

    if (!bestCandidate || bestScore <= 0) {
      summary.rejected += 1;
      if (!options.dryRun) {
        await pool.query(
          `UPDATE buildings
           SET lat = NULL, lng = NULL, geocode_confidence = 0, geocode_status = 'rejected', updated_at = NOW()
           WHERE id = $1 AND manual_override = FALSE`,
          [building.id]
        );
      }
      continue;
    }

    const lat = Number(bestCandidate.lat);
    const lng = Number(bestCandidate.lon);
    const status = bestScore >= config.geocodeConfidenceThreshold ? 'auto_matched' : 'pending';
    if (status === 'auto_matched') {
      summary.autoMatched += 1;
    } else {
      summary.needsReview += 1;
    }

    if (!options.dryRun) {
      await pool.query(
        `UPDATE buildings
         SET lat = $2, lng = $3, geocode_confidence = $4, geocode_status = $5, updated_at = NOW()
         WHERE id = $1 AND manual_override = FALSE`,
        [building.id, lat, lng, bestScore, status]
      );
    }
  }

  summary.cacheHits = state.cacheHits;
  return summary;
}
