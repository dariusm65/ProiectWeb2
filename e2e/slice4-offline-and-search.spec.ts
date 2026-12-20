import { expect, test } from '@playwright/test';
import { createPool } from '../backend/src/db/pool.js';

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:5432/p39_test';

const SEEDED_ADDRESSES = [
  {
    externalKey: 'e2e-search-2026-001',
    rawAddress: 'Calea Victoriei nr. 101',
    streetAddress: 'Calea Victoriei',
    normalizedAddress: 'Calea Victoriei 101, Sector 1, București',
    searchAddress: 'calea victoriei 101 sector 1 bucuresti',
    normalizedStreet: 'calea victoriei',
    streetNumber: '101',
    numberStart: 101,
    numberEnd: 101,
    sector: 'Sector 1',
    sectorNumber: 1,
    riskCategory: 'RsI',
    seismicRiskClass: 'RsI',
    consolidationStatus: 'not_consolidated',
    lat: 44.4445,
    lng: 26.0912,
    rawHash: 'e2e-search-hash-001'
  },
  {
    externalKey: 'e2e-search-2026-002',
    rawAddress: 'Str. Blănari nr. 14',
    streetAddress: 'Strada Blănari',
    normalizedAddress: 'Strada Blănari 14, Sector 3, București',
    searchAddress: 'strada blanari 14 sector 3 bucuresti',
    normalizedStreet: 'strada blanari',
    streetNumber: '14',
    numberStart: 14,
    numberEnd: 14,
    sector: 'Sector 3',
    sectorNumber: 3,
    riskCategory: 'RsII',
    seismicRiskClass: 'RsII',
    consolidationStatus: 'not_consolidated',
    lat: 44.4322,
    lng: 26.1011,
    rawHash: 'e2e-search-hash-002'
  },
  {
    externalKey: 'e2e-search-2026-003',
    rawAddress: 'Bd. Nicolae Bălcescu nr. 24',
    streetAddress: 'Bulevardul Nicolae Bălcescu',
    normalizedAddress: 'Bulevardul Nicolae Bălcescu 24, Sector 1, București',
    searchAddress: 'bulevardul nicolae balcescu 24 sector 1 bucuresti',
    normalizedStreet: 'bulevardul nicolae balcescu',
    streetNumber: '24',
    numberStart: 24,
    numberEnd: 24,
    sector: 'Sector 1',
    sectorNumber: 1,
    riskCategory: 'consolidated',
    seismicRiskClass: null,
    consolidationStatus: 'consolidated',
    lat: 44.4388,
    lng: 26.1018,
    rawHash: 'e2e-search-hash-003'
  },
  {
    externalKey: 'e2e-search-2026-004',
    rawAddress: 'Șos. Ștefan cel Mare nr. 19',
    streetAddress: 'Șoseaua Ștefan cel Mare',
    normalizedAddress: 'Șoseaua Ștefan cel Mare 19, Sector 2, București',
    searchAddress: 'soseaua stefan cel mare 19 sector 2 bucuresti',
    normalizedStreet: 'soseaua stefan cel mare',
    streetNumber: '19',
    numberStart: 19,
    numberEnd: 19,
    sector: 'Sector 2',
    sectorNumber: 2,
    riskCategory: 'RsIII',
    seismicRiskClass: 'RsIII',
    consolidationStatus: 'not_consolidated',
    lat: 44.4519,
    lng: 26.1085,
    rawHash: 'e2e-search-hash-004'
  },
  {
    externalKey: 'e2e-search-2026-005',
    rawAddress: 'Str. Batiștei nr. 21',
    streetAddress: 'Strada Batiștei',
    normalizedAddress: 'Strada Batiștei 21, Sector 2, București',
    searchAddress: 'strada batistei 21 sector 2 bucuresti',
    normalizedStreet: 'strada batistei',
    streetNumber: '21',
    numberStart: 21,
    numberEnd: 21,
    sector: 'Sector 2',
    sectorNumber: 2,
    riskCategory: 'RsIV',
    seismicRiskClass: 'RsIV',
    consolidationStatus: 'not_consolidated',
    lat: 44.4391,
    lng: 26.1045,
    rawHash: 'e2e-search-hash-005'
  }
];

test.describe('Slice 4: Offline PWA safety guide (DOD-05) and 5-address search (DOD-04)', () => {
  test.beforeAll(async () => {
    const pool = createPool(DATABASE_URL);
    try {
      for (const b of SEEDED_ADDRESSES) {
        await pool.query(
          `INSERT INTO buildings (
             external_key, raw_address, street_address, normalized_address, search_address,
             normalized_street, street_number, number_start, number_end, sector, sector_number,
             risk_category, seismic_risk_class, consolidation_status, lat, lng,
             geocode_confidence, geocode_status, duplicate_status, raw_hash
           ) VALUES (
             $1, $2, $3, $4, $5,
             $6, $7, $8, $9, $10, $11,
             $12, $13, $14, $15, $16,
             0.95, 'confirmed', 'none', $17
           )
           ON CONFLICT (external_key) DO UPDATE SET
             normalized_address = EXCLUDED.normalized_address,
             search_address = EXCLUDED.search_address,
             geocode_confidence = 0.95,
             geocode_status = 'confirmed'`,
          [
            b.externalKey,
            b.rawAddress,
            b.streetAddress,
            b.normalizedAddress,
            b.searchAddress,
            b.normalizedStreet,
            b.streetNumber,
            b.numberStart,
            b.numberEnd,
            b.sector,
            b.sectorNumber,
            b.riskCategory,
            b.seismicRiskClass,
            b.consolidationStatus,
            b.lat,
            b.lng,
            b.rawHash
          ]
        );
      }
    } finally {
      await pool.end();
    }
  });

  test('DOD-05: serves valid /manifest.webmanifest and renders /ghid offline via Service Worker', async ({
    page,
    context,
    request
  }) => {
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifestJson = (await manifestRes.json()) as Record<string, unknown>;
    expect(manifestJson.short_name).toBe('Seismo');
    expect(manifestJson.start_url).toBe('/harta');
    expect(manifestJson.display).toBe('standalone');

    await page.goto('/ghid');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Ghid de siguranță la cutremur' })
    ).toBeVisible();

    // Wait for Service Worker registration, activation, and controller attachment
    await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) {
        throw new Error('Service Worker not supported in browser');
      }
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise<void>((resolve) => {
          navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
            once: true
          });
        });
      }
    });

    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(
        page.getByRole('heading', { level: 1, name: 'Ghid de siguranță la cutremur' })
      ).toBeVisible();
      await expect(page.getByRole('heading', { name: 'ÎN TIMPUL CUTREMURULUI' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'DUPĂ CUTREMUR' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'ÎNAINTE DE CUTREMUR' })).toBeVisible();
      await expect(page.getByText('Disponibil și fără internet')).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
  });

  test('DOD-04: returns matching Bucharest assessed buildings for 5 address queries (diacritics, no-diacritics, street numbers)', async ({
    page,
    request
  }) => {
    const queries = [
      { q: 'Calea Victoriei 101', expected: 'Calea Victoriei 101, Sector 1, București' },
      { q: 'Blanari 14', expected: 'Strada Blănari 14, Sector 3, București' },
      { q: 'Bălcescu 24', expected: 'Bulevardul Nicolae Bălcescu 24, Sector 1, București' },
      { q: 'Stefan cel Mare 19', expected: 'Șoseaua Ștefan cel Mare 19, Sector 2, București' },
      { q: 'Batistei', expected: 'Strada Batiștei 21, Sector 2, București' }
    ];

    // Verify API search directly
    for (const item of queries) {
      const apiRes = await request.get(`/api/buildings?q=${encodeURIComponent(item.q)}`);
      expect(apiRes.status()).toBe(200);
      const body = (await apiRes.json()) as {
        total: number;
        items: Array<{ normalizedAddress: string }>;
      };
      expect(body.total).toBeGreaterThanOrEqual(1);
      expect(body.items.some((b) => b.normalizedAddress === item.expected)).toBe(true);
    }

    // Verify UI search on /harta
    await page.goto('/harta');
    const searchInput = page.getByLabel('Caută strada sau adresa');
    for (const item of queries) {
      await searchInput.fill(item.q);
      const matchingCard = page.locator('.building-card', { hasText: item.expected }).first();
      await expect(matchingCard).toBeVisible();
    }
  });

  test('/harta mounts visible MapLibre canvas with zero console/page errors, no default selection, and clean detail open', async ({
    page
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Unauthenticated visitors receive an expected 401 from /api/auth/me on initial load
        if (text.includes('status of 401 (Unauthorized)')) {
          return;
        }
        consoleErrors.push(text);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/harta');

    const canvas = page.locator('.maplibre-container canvas.maplibregl-canvas');
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(0);
    expect(box!.height).toBeGreaterThan(0);

    // No building selected by default
    await expect(page.locator('.detail-view')).toHaveCount(0);
    await expect(page.locator('.building-card[aria-current="true"]')).toHaveCount(0);
    await expect(page).not.toHaveURL(/view=detail/);

    // Clicking a geocoded building opens its detail panel cleanly and renders a single selected highlight
    const targetCard = page.locator('.building-card', { hasText: 'Calea Victoriei 101' }).first();
    await expect(targetCard).toBeVisible();
    await targetCard.click();

    await expect(page.locator('.detail-view')).toBeVisible();
    await expect(page).toHaveURL(/view=detail/);
    await expect(page.locator('.selected-building-pin')).toHaveCount(1);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('MUST-07: renders live PostgreSQL building statistics on /ghid matching GET /api/buildings/stats', async ({
    page,
    request
  }) => {
    const apiRes = await request.get('/api/buildings/stats');
    expect(apiRes.status()).toBe(200);
    const stats = (await apiRes.json()) as {
      totalBuildings: number;
      geocoding: { visibleOnMap: number };
      byConsolidationStatus: Record<string, number>;
      sectorBreakdown: Array<{ sector: string; total: number; highRisk: number; consolidated: number }>;
      hasConsolidationYears: boolean;
    };
    expect(stats.totalBuildings).toBeGreaterThanOrEqual(SEEDED_ADDRESSES.length);

    await page.goto('/ghid');
    await expect(page.getByTestId('stats-total-buildings')).toHaveText(
      stats.totalBuildings.toLocaleString('ro-RO')
    );
    await expect(page.getByTestId('stats-visible-on-map')).toHaveText(
      stats.geocoding.visibleOnMap.toLocaleString('ro-RO')
    );
    await expect(page.getByTestId('stats-consolidated-count')).toHaveText(
      (stats.byConsolidationStatus.consolidated ?? 0).toLocaleString('ro-RO')
    );

    const sectorTable = page.getByTestId('stats-sector-table');
    await expect(sectorTable).toBeVisible();
    for (const row of stats.sectorBreakdown) {
      const tr = sectorTable.locator('tbody tr', { hasText: row.sector });
      await expect(tr).toBeVisible();
      await expect(tr.locator('td').last()).toHaveText(row.total.toLocaleString('ro-RO'));
    }

    const riskBreakdown = page.getByTestId('stats-risk-breakdown');
    await expect(riskBreakdown.locator('[data-risk-category="urgency"] .risk-fill')).toHaveCSS(
      'background-color',
      'rgb(168, 85, 247)'
    );
    await expect(riskBreakdown.locator('[data-risk-category="consolidated"] .risk-fill')).toHaveCSS(
      'background-color',
      'rgb(59, 130, 246)'
    );

    if (!stats.hasConsolidationYears) {
      await expect(page.getByTestId('stats-consolidation-note')).toBeVisible();
    }

    // All decimal percentages on /ghid use Romanian comma separator (no dot decimals like 4.2%)
    const statsText = await page.locator('.hero-zone, .data-zone').allInnerTexts();
    expect(statsText.join(' ')).not.toMatch(/\d+\.\d+%/);
  });
});
