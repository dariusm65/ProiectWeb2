import pg from 'pg';
import { BUCHAREST_REFERENCE_CITY, type AppConfig } from '../../src/config.js';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres@127.0.0.1:5432/p39_test';

export function makeTestConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: 'test',
    port: 0,
    databaseUrl: TEST_DATABASE_URL,
    sessionSecret: 'test-only-session-secret-minimum-32-characters-long',
    csrfSecret: 'test-only-csrf-secret-minimum-32-characters-long-ok',
    cookieSecure: false,
    authRateLimitMax: 5,
    authRateLimitWindowMs: 60_000,
    referenceCity: { ...BUCHAREST_REFERENCE_CITY },
    smtp: {
      host: '127.0.0.1',
      port: 1025,
      from: 'test@p39-bucuresti.local'
    },
    uploadsDir: '/tmp/p39-test-uploads',
    seedOnStartup: false,
    geocodeConfidenceThreshold: 0.8,
    nominatimBaseUrl: 'https://nominatim.openstreetmap.org',
    nominatimUserAgent: 'P39-Bucharest-Test/0.1',
    infpPollEnabled: false,
    infpFeedUrl:
      'https://eida-sc3.infp.ro/fdsnws/event/1/query?format=text&minlat=43.5&maxlat=48.5&minlon=20.0&maxlon=30.0&orderby=time&limit=50',
    infpPollIntervalMs: 60_000,
    alertMinMagnitudeRo: 5.0,
    alertWindowHours: 6,
    alertRadiusKm: 50,
    alertEscalationDelta: 0.5,
    feltIntensityThreshold: 3.0,
    ...overrides
  };
}

export function createTestPool(): pg.Pool {
  return new pg.Pool({
    connectionString: TEST_DATABASE_URL,
    max: 5
  });
}

export async function resetMutableTables(pool: pg.Pool): Promise<void> {
  await pool.query(`
    TRUNCATE TABLE
      infp_poll_daily,
      felt_reports,
      alert_deliveries,
      subscriptions,
      seismic_events,
      building_photos,
      buildings,
      geocode_cache,
      auth_rate_limits,
      sessions,
      users
    RESTART IDENTITY CASCADE
  `);
}
