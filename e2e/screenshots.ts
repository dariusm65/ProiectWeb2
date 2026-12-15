import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { createApp } from '../backend/src/app.js';
import { BUCHAREST_REFERENCE_CITY, type AppConfig } from '../backend/src/config.js';
import { runMigrations } from '../backend/src/db/migrate.js';
import { createPool } from '../backend/src/db/pool.js';
import { seedTestRoles } from '../backend/src/seed.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mocksDir = path.join(rootDir, 'docs', 'design', 'mocks');
const screensDir = path.join(rootDir, 'docs', 'design', 'screens');
const frontendDist = path.join(rootDir, 'frontend', 'dist');

const MOCK_IDS = [
  'DS-p39-001',
  'DS-p39-002',
  'DS-p39-003',
  'DS-p39-004',
  'DS-p39-005',
  'DS-p39-006',
  'DS-p39-007'
] as const;

async function assertNoHorizontalOverflow(page: import('@playwright/test').Page, label: string) {
  const overflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth;
  });
  if (overflow) {
    throw new Error(`Horizontal overflow detected on ${label}`);
  }
}

async function captureMocks(): Promise<void> {
  fs.mkdirSync(screensDir, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const id of MOCK_IDS) {
      const mockPath = path.join(mocksDir, `${id}.html`);
      if (!fs.existsSync(mockPath)) {
        throw new Error(`Mock file not found: ${mockPath}`);
      }
      const mockUrl = pathToFileURL(mockPath).href;

      for (const theme of ['dark', 'light'] as const) {
        const context = await browser.newContext({
          viewport: { width: 1440, height: 900 },
          colorScheme: theme
        });
        const page = await context.newPage();
        await page.goto(mockUrl, { waitUntil: 'load' });
        await page.evaluate((t) => {
          document.documentElement.dataset.theme = t;
        }, theme);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(50);

        await assertNoHorizontalOverflow(page, `${id} desktop ${theme}`);
        await page.screenshot({
          path: path.join(screensDir, `${id}.${theme}.png`),
          fullPage: true
        });

        await page.setViewportSize({ width: 360, height: 800 });
        await assertNoHorizontalOverflow(page, `${id} mobile ${theme}`);

        if (id === 'DS-p39-004') {
          await page.setViewportSize({ width: 1440, height: 900 });
          await page.goto(`${mockUrl}?view=detail`, { waitUntil: 'load' });
          await page.evaluate((t) => {
            document.documentElement.dataset.theme = t;
          }, theme);
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(50);
          await assertNoHorizontalOverflow(page, `${id}-detail desktop ${theme}`);
          await page.screenshot({
            path: path.join(screensDir, `${id}-detail.${theme}.png`),
            fullPage: true
          });
          await page.setViewportSize({ width: 360, height: 800 });
          await assertNoHorizontalOverflow(page, `${id}-detail mobile ${theme}`);
        }

        await context.close();
      }
    }
    console.log(`[screenshots] saved ${MOCK_IDS.join(', ')} (plus DS-p39-004-detail) dark/light PNGs to ${screensDir}`);
  } finally {
    await browser.close();
  }
}

async function captureApp(): Promise<void> {
  if (!fs.existsSync(path.join(frontendDist, 'index.html'))) {
    throw new Error('frontend/dist not found — run `npm run build` before `SCREENSHOT_SOURCE=app npm run screenshots`');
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
    for (const theme of ['dark', 'light'] as const) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        colorScheme: theme
      });
      await context.addInitScript((t) => {
        window.localStorage.setItem('p39_theme', t);
      }, theme);

      const page = await context.newPage();

      await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
      await assertNoHorizontalOverflow(page, `DS-p39-002 desktop ${theme}`);
      await page.screenshot({
        path: path.join(screensDir, `DS-p39-002.${theme}.png`),
        fullPage: true
      });

      await page.setViewportSize({ width: 360, height: 800 });
      await assertNoHorizontalOverflow(page, `DS-p39-002 mobile ${theme}`);
      await page.setViewportSize({ width: 1440, height: 900 });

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
    console.log(`[screenshots] saved live app DS-p39-002 & DS-p39-003 dark/light PNGs to ${screensDir}`);
  } finally {
    await browser.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  }
}

async function main(): Promise<void> {
  if (process.env.SCREENSHOT_SOURCE === 'app') {
    await captureApp();
  } else {
    await captureMocks();
  }
}

main().catch((err) => {
  console.error('[screenshots] failed:', err);
  process.exit(1);
});
