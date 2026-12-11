import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3100';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  use: {
    baseURL,
    trace: 'retain-on-failure'
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ],
  webServer: process.env.PLAYWRIGHT_SKIP_WEBSERVER
    ? undefined
    : {
        command: 'node backend/dist/index.js',
        url: `${baseURL}/api/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 20_000,
        env: {
          NODE_ENV: 'development',
          PORT: '3100',
          DATABASE_URL:
            process.env.DATABASE_URL ??
            'postgresql://postgres:postgres@127.0.0.1:5432/p39_test',
          SESSION_SECRET:
            process.env.SESSION_SECRET ??
            'e2e-test-session-secret-minimum-32-characters-long',
          CSRF_SECRET:
            process.env.CSRF_SECRET ??
            'e2e-test-csrf-secret-minimum-32-characters-long-ok',
          AUTH_RATE_LIMIT_MAX: '50',
          AUTH_RATE_LIMIT_WINDOW_MS: '60000',
          SEED_ON_STARTUP: 'true',
          SEED_VISITOR_EMAIL: 'visitor.e2e@p39-bucuresti.local',
          SEED_VISITOR_PASSWORD: 'VisitorE2ePassword!2026',
          SEED_SUBSCRIBER_EMAIL: 'subscriber.e2e@p39-bucuresti.local',
          SEED_SUBSCRIBER_PASSWORD: 'SubscriberE2ePassword!2026',
          SEED_CURATOR_EMAIL: 'curator.e2e@p39-bucuresti.local',
          SEED_CURATOR_PASSWORD: 'CuratorE2ePassword!2026',
          SEED_ADMIN_EMAIL: 'admin.e2e@p39-bucuresti.local',
          SEED_ADMIN_PASSWORD: 'AdminE2ePassword!2026'
        }
      }
});
