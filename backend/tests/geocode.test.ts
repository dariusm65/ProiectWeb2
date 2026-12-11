import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import {
  cleanAddressForGeocode,
  geocodePendingBuildings,
  isWithinBucharestBounds,
  normalizeNumberTokenForGeocode
} from '../src/ingest/geocode.js';
import { createTestPool, makeTestConfig, resetMutableTables } from './helpers/db.js';

describe('Two-step Bucharest-bounded Nominatim geocoder', () => {
  let pool: pg.Pool;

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

  async function insertPendingBuilding(
    externalKey: string,
    streetAddress: string,
    streetNumber: string | null,
    numberStart: number | null,
    manualOverride = false
  ): Promise<void> {
    await pool.query(
      `INSERT INTO buildings (
         external_key, raw_address, street_address, normalized_address, search_address,
         normalized_street, street_number, number_start, number_end, sector, sector_number,
         risk_category, seismic_risk_class, consolidation_status, manual_override, raw_hash
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, $8, 'Sector 1', 1,
         'RsI', 'RsI', 'not_consolidated', $9, 'hash-test'
       )`,
      [
        externalKey,
        `${streetAddress} ${streetNumber ?? ''}`.trim(),
        streetAddress,
        `${streetAddress} ${streetNumber ?? ''}, Sector 1, București`.trim(),
        `${streetAddress} ${streetNumber ?? ''}`.toLowerCase(),
        streetAddress.toLowerCase(),
        streetNumber,
        numberStart,
        manualOverride
      ]
    );
  }

  it('validates Bucharest bounding box coordinates and strips parenthetical annotations / ÷ ranges', () => {
    expect(isWithinBucharestBounds(44.4268, 26.1025)).toBe(true);
    expect(isWithinBucharestBounds(45.7983, 24.1256)).toBe(false); // Sibiu

    expect(cleanAddressForGeocode('Strada Academiei (Hotelul “MUNTENIA”)')).toBe(
      'Strada Academiei'
    );
    expect(cleanAddressForGeocode('Calea Victoriei (imobil cu destinația de birouri)')).toBe(
      'Calea Victoriei'
    );
    expect(normalizeNumberTokenForGeocode(null, '19÷21 (corp A+B)')).toBe('19');
    expect(normalizeNumberTokenForGeocode(12, '12-14')).toBe('12');
  });

  it('uses Step 1 house match as auto_matched >= 0.80, Step 2 street fallback as pending < 0.80, and caches Nominatim responses', async () => {
    await insertPendingBuilding('b-exact', 'Strada Academiei', '12', 12, false);
    await insertPendingBuilding('b-fallback', 'Strada Necunoscuta', '999', 999, false);
    await insertPendingBuilding('b-override', 'Strada Academiei', '12', 12, true);

    const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string> | undefined;
      expect(headers?.['User-Agent']).toContain('P39-Bucharest-Test');

      const parsedUrl = new URL(url.toString());
      const q = (parsedUrl.searchParams.get('q') ?? '').toLowerCase();
      expect(parsedUrl.searchParams.get('bounded')).toBe('1');

      if (q.includes('strada academiei 12')) {
        return new Response(
          JSON.stringify([
            {
              lat: '44.4351',
              lon: '26.0989',
              addresstype: 'building',
              address: {
                road: 'Strada Academiei',
                house_number: '12',
                city: 'București'
              }
            }
          ]),
          { status: 200 }
        );
      }

      if (q.includes('strada necunoscuta 999')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }

      // Step 2 street-level fallback
      return new Response(
        JSON.stringify([
          {
            lat: '44.4410',
            lon: '26.1120',
            addresstype: 'road',
            address: {
              road: 'Strada Necunoscuta',
              city: 'București'
            }
          }
        ]),
        { status: 200 }
      );
    });

    const config = makeTestConfig();
    const result = await geocodePendingBuildings(pool, config, {
      fetchFn: fetchMock as unknown as typeof fetch,
      minIntervalMs: 0
    });

    expect(result.processed).toBe(2); // b-override skipped
    expect(result.autoMatched).toBe(1);
    expect(result.needsReview).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(3); // 1 for exact, 2 for fallback (step 1 empty + step 2)

    const exactRow = await pool.query<{
      geocode_status: string;
      geocode_confidence: string;
    }>(`SELECT geocode_status, geocode_confidence FROM buildings WHERE external_key = 'b-exact'`);
    expect(exactRow.rows[0]?.geocode_status).toBe('auto_matched');
    expect(Number(exactRow.rows[0]?.geocode_confidence)).toBeGreaterThanOrEqual(0.8);

    const fallbackRow = await pool.query<{
      geocode_status: string;
      geocode_confidence: string;
    }>(`SELECT geocode_status, geocode_confidence FROM buildings WHERE external_key = 'b-fallback'`);
    expect(fallbackRow.rows[0]?.geocode_status).toBe('pending');
    expect(Number(fallbackRow.rows[0]?.geocode_confidence)).toBeLessThan(0.8);

    // Re-running hits geocode_cache for b-cached (1) and b-fallback (2) with 0 new fetch calls
    await insertPendingBuilding('b-cached', 'Strada Academiei', '12', 12, false);
    const cachedResult = await geocodePendingBuildings(pool, config, {
      fetchFn: fetchMock as unknown as typeof fetch,
      minIntervalMs: 0
    });
    expect(cachedResult.cacheHits).toBe(3);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('marks out-of-bounds Nominatim results as rejected', async () => {
    await insertPendingBuilding('b-oob', 'Strada Sibiu', '1', 1, false);

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify([
          {
            lat: '45.7983',
            lon: '24.1256',
            addresstype: 'building',
            address: { road: 'Strada Sibiu', house_number: '1', city: 'Sibiu' }
          }
        ]),
        { status: 200 }
      );
    });

    const result = await geocodePendingBuildings(pool, makeTestConfig(), {
      fetchFn: fetchMock as unknown as typeof fetch,
      minIntervalMs: 0
    });
    expect(result.rejected).toBe(1);

    const row = await pool.query<{ geocode_status: string; lat: number | null }>(
      `SELECT geocode_status, lat FROM buildings WHERE external_key = 'b-oob'`
    );
    expect(row.rows[0]?.geocode_status).toBe('rejected');
    expect(row.rows[0]?.lat).toBeNull();
  });
});
