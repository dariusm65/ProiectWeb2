import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createApp } from '../backend/src/app.js';
import { BUCHAREST_REFERENCE_CITY, type AppConfig } from '../backend/src/config.js';
import { runMigrations } from '../backend/src/db/migrate.js';
import { createPool } from '../backend/src/db/pool.js';
import { seedTestRoles } from '../backend/src/seed.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const screensDir = path.join(rootDir, 'docs', 'design', 'screens');
const frontendDist = path.join(rootDir, 'frontend', 'dist');

async function assertNoHorizontalOverflow(page: import('@playwright/test').Page, label: string) {
  const overflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth;
  });
  if (overflow) {
    throw new Error(`Horizontal overflow detected on ${label}`);
  }
}

async function main(): Promise<void> {
  if (!fs.existsSync(path.join(frontendDist, 'index.html'))) {
    throw new Error('frontend/dist not found — run `npm run build` before `npm run screenshots`');
  }
  fs.mkdirSync(screensDir, { recursive: true });

  const databaseUrl =
    process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:5432/p39_test';

  const config: AppConfig = {
    nodeEnv: 'development',
    port: 0,
    databaseUrl,
    sessionSecret: 'screenshot-session-secret-minimum-32-characters-long',
    csrfSecret: 'screenshot-csrf-secret-minimum-32-characters-long-ok',
    cookieSecure: false,
    authRateLimitMax: 50,
    authRateLimitWindowMs: 60_000,
    referenceCity: { ...BUCHAREST_REFERENCE_CITY },
    smtp: {},
    uploadsDir: '/tmp/p39-screenshot-uploads',
    seedOnStartup: false,
    geocodeConfidenceThreshold: 0.8,
    nominatimBaseUrl: 'https://nominatim.openstreetmap.org',
    nominatimUserAgent: 'P39-Bucharest-Screenshots/0.1',
    infpPollEnabled: false,
    infpFeedUrl: 'https://eida-sc3.infp.ro/fdsnws/event/1/query?format=text&limit=50',
    infpPollIntervalMs: 60_000,
    alertMinMagnitudeRo: 5.0,
    alertWindowHours: 6,
    alertRadiusKm: 50,
    alertEscalationDelta: 0.5,
    feltIntensityThreshold: 3.0
  };

  const pool = createPool(databaseUrl);
  await runMigrations(pool);
  await seedTestRoles(pool, {
    SEED_VISITOR_EMAIL: 'visitor.screen@p39-bucuresti.local',
    SEED_VISITOR_PASSWORD: 'VisitorScreenPassword!2026',
    SEED_SUBSCRIBER_EMAIL: 'subscriber.screen@p39-bucuresti.local',
    SEED_SUBSCRIBER_PASSWORD: 'SubscriberScreenPassword!2026',
    SEED_CURATOR_EMAIL: 'curator.screen@p39-bucuresti.local',
    SEED_CURATOR_PASSWORD: 'CuratorScreenPassword!2026',
    SEED_ADMIN_EMAIL: 'admin.screen@p39-bucuresti.local',
    SEED_ADMIN_PASSWORD: 'AdminScreenPassword!2026'
  });

  const app = createApp({ pool, config, staticDir: frontendDist });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const browser = await chromium.launch();
  try {
    for (const theme of ['light', 'dark'] as const) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        colorScheme: theme
      });
      await context.addInitScript((t) => {
        window.localStorage.setItem('p39_theme', t);
      }, theme);

      const page = await context.newPage();

      // DS-p39-002 · Login screen (desktop + mobile overflow check)
      await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
      await assertNoHorizontalOverflow(page, `DS-p39-002 desktop ${theme}`);
      await page.screenshot({
        path: path.join(screensDir, `DS-p39-002.${theme}.png`),
        fullPage: true
      });

      await page.setViewportSize({ width: 360, height: 800 });
      await assertNoHorizontalOverflow(page, `DS-p39-002 mobile ${theme}`);
      await page.setViewportSize({ width: 1440, height: 900 });

      // Sign in as curator and capture DS-p39-003 · Protected screen
      await page.getByLabel('Email address').fill('curator.screen@p39-bucuresti.local');
      await page.getByLabel('Password').fill('CuratorScreenPassword!2026');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.waitForURL('**/protected');

      await page.getByRole('button', { name: 'Check curator route' }).click();
      await page.getByRole('button', { name: 'Check admin route' }).click();
      await page.waitForTimeout(150);

      await assertNoHorizontalOverflow(page, `DS-p39-003 desktop ${theme}`);
      await page.screenshot({
        path: path.join(screensDir, `DS-p39-003.${theme}.png`),
        fullPage: true
      });

      await page.setViewportSize({ width: 360, height: 800 });
      await assertNoHorizontalOverflow(page, `DS-p39-003 mobile ${theme}`);

      await context.close();
    }
    console.log(`[screenshots] saved DS-p39-002 & DS-p39-003 light/dark PNGs to ${screensDir}`);
  } finally {
    await browser.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[screenshots] failed:', err);
  process.exit(1);
});
