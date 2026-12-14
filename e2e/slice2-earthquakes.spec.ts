import { expect, test } from '@playwright/test';
import { createPool } from '../backend/src/db/pool.js';

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:5432/p39_test';

test.describe('Slice 2: Vrancea earthquakes, Am simțit reporting, and persistent alert preferences', () => {
  test.beforeAll(async () => {
    const pool = createPool(DATABASE_URL);
    try {
      await pool.query(
        `INSERT INTO seismic_events (
           event_id, occurred_at, magnitude, magnitude_type, depth_km,
           lat, lng, region, distance_to_bucharest_km,
           estimated_intensity_bucharest, felt_in_bucharest
         ) VALUES (
           'e2e-vrancea-2026-001',
           NOW() - INTERVAL '1 hour',
           5.2,
           'ML',
           125.0,
           45.78,
           26.68,
           'Zona seismică Vrancea',
           156.4,
           4.1,
           TRUE
         )
         ON CONFLICT (event_id) DO UPDATE SET
           magnitude = EXCLUDED.magnitude,
           region = EXCLUDED.region`
      );
    } finally {
      await pool.end();
    }
  });

  test('renders /cutremure, submits an Am simțit report, and persists alert preferences', async ({
    page
  }) => {
    await page.goto('/cutremure');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Cutremure Vrancea și România' })
    ).toBeVisible();

    await expect(
      page.getByRole('heading', { level: 2, name: /5,2\s*ML · Zona seismică Vrancea/ })
    ).toBeVisible();
    await expect(page).toHaveTitle(/Cutremur 5,2 ML/);

    // Submit an "Am simțit" report
    await page.getByRole('button', { name: /5\s*Puternic/i }).click();
    await page.getByLabel('Sector / zonă aproximativă').selectOption('Sector 2');
    await page.getByLabel('Observații scurte (opțional)').fill('E2E test: balans ușor');
    await page.getByRole('button', { name: 'Trimite raportul „Am simțit”' }).click();

    await expect(page.getByRole('status')).toContainText('intensitate 5/10');

    // Sign in and persist alert preferences in PostgreSQL
    await page.goto('/login');
    await page.getByLabel('Email address').fill('visitor.e2e@p39-bucuresti.local');
    await page.getByLabel('Password').fill('VisitorE2ePassword!2026');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/protected$/);

    await page.goto('/cutremure');
    await page.getByRole('button', { name: 'Preferințe' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();

    await page.getByLabel('Sector preferat').selectOption('4');
    await page.getByLabel('Când primești email').selectOption('ro_4_5');
    await page.getByRole('button', { name: 'Salvează preferințele' }).click();
    await expect(page.getByRole('dialog').getByRole('status')).toContainText(
      'Preferințele au fost salvate.'
    );

    // Reload and verify preferences were persisted from PostgreSQL
    await page.reload();
    await page.getByRole('button', { name: 'Preferințe' }).click();
    await expect(page.getByLabel('Sector preferat')).toHaveValue('4');
    await expect(page.getByLabel('Când primești email')).toHaveValue('ro_4_5');
  });
});
