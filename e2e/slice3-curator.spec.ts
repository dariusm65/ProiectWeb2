import { expect, test } from '@playwright/test';
import { createPool } from '../backend/src/db/pool.js';

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:5432/p39_test';

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89
]);

test.describe('Slice 3: Curator review queue (DS-p39-007) and building photo uploads', () => {
  test.beforeAll(async () => {
    const pool = createPool(DATABASE_URL);
    try {
      await pool.query(
        `INSERT INTO buildings (
           external_key, raw_address, street_address, normalized_address, search_address,
           normalized_street, street_number, number_start, number_end, sector, sector_number,
           risk_category, seismic_risk_class, consolidation_status, lat, lng,
           geocode_confidence, geocode_status, duplicate_status, raw_hash
         ) VALUES (
           'e2e-curator-2026-001',
           'Str. E2E Test nr. 14',
           'Strada E2E Test',
           'Strada E2E Test 14, Sector 1, București',
           'strada e2e test 14 sector 1 bucuresti',
           'strada e2e test',
           '14',
           14,
           14,
           'Sector 1',
           1,
           'RsI',
           'RsI',
           'not_consolidated',
           44.436,
           26.101,
           0.61,
           'auto_matched',
           'none',
           'e2e-hash-001'
         )
         ON CONFLICT (external_key) DO UPDATE SET
           geocode_confidence = 0.61,
           geocode_status = 'auto_matched',
           manual_override = FALSE`
      );
      await pool.query(
        `DELETE FROM building_photos
         WHERE building_id IN (SELECT id FROM buildings WHERE external_key = 'e2e-curator-2026-001')`
      );
    } finally {
      await pool.end();
    }
  });

  test('curator confirms low-confidence building on /curatori, verifies it on /harta, and uploads a photo', async ({
    page
  }) => {
    await page.goto('/login');
    await page.getByLabel('Email address').fill('curator.e2e@p39-bucuresti.local');
    await page.getByLabel('Password').fill('CuratorE2ePassword!2026');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/protected$/);

    await page.goto('/curatori');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Coada de verificare curatori' })
    ).toBeVisible();

    await page.getByRole('tab', { name: /Geocodare/ }).click();
    await page.getByRole('button', { name: /Strada E2E Test 14/ }).click();

    await page.getByLabel('Latitudine (București)').fill('44.4362');
    await page.getByLabel('Longitudine (București)').fill('26.1015');
    await page.getByRole('button', { name: 'Salvează decizia' }).click();
    await expect(page.getByRole('status')).toContainText('e2e-curator-2026-001');

    // Verify building now appears on /harta and upload a PNG photo in the detail panel
    await page.goto('/harta?q=Strada%20E2E%20Test%2014');
    const buildingBtn = page.locator('.building-card', { hasText: 'Strada E2E Test 14' });
    await expect(buildingBtn).toBeVisible();
    await buildingBtn.click();

    await expect(page.getByText('Fotografii clădire')).toBeVisible();
    await page.getByLabel(/Adaugă fotografie/).setInputFiles({
      name: 'facade.png',
      mimeType: 'image/png',
      buffer: VALID_PNG_BYTES
    });
    await page.getByPlaceholder(/Descriere opțională/).fill('E2E Fațadă');
    await page.getByRole('button', { name: 'Încarcă fotografie' }).click();

    await expect(page.getByRole('status')).toContainText('Fotografia a fost încărcată.');
    await expect(page.locator('.photo-gallery img')).toBeVisible();
    await expect(page.locator('.photo-gallery figcaption')).toContainText('E2E Fațadă');
  });
});
