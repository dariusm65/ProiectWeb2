import { z } from 'zod';

export const ROLES = ['visitor', 'subscriber', 'curator', 'admin'] as const;
export type UserRole = (typeof ROLES)[number];

export const BUCHAREST_REFERENCE_CITY = {
  name: 'Bucharest',
  lat: 44.4268,
  lng: 26.1025
} as const;

export interface ReferenceCityConfig {
  name: string;
  lat: number;
  lng: number;
}

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  sessionSecret: string;
  csrfSecret: string;
  cookieSecure: boolean;
  authRateLimitMax: number;
  authRateLimitWindowMs: number;
  referenceCity: ReferenceCityConfig;
  smtp: {
    host?: string;
    port?: number;
    user?: string;
    pass?: string;
    from?: string;
  };
  uploadsDir: string;
  seedOnStartup: boolean;
  geocodeConfidenceThreshold: number;
  nominatimBaseUrl: string;
  nominatimUserAgent: string;
  infpPollEnabled: boolean;
  infpFeedUrl: string;
  infpPollIntervalMs: number;
  alertMinMagnitudeRo: number;
  alertWindowHours: number;
  alertRadiusKm: number;
  alertEscalationDelta: number;
  feltIntensityThreshold: number;
}

const FORBIDDEN_PLACEHOLDERS = ['replace-with', 'changeme', 'fallback', 'example-secret'];

function isSafeSecret(val: string): boolean {
  const lower = val.toLowerCase();
  return !FORBIDDEN_PLACEHOLDERS.some((token) => lower.includes(token));
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (u) => u.startsWith('postgres://') || u.startsWith('postgresql://'),
      'DATABASE_URL must be a PostgreSQL connection URI'
    ),
  SESSION_SECRET: z
    .string()
    .min(32, 'SESSION_SECRET must be at least 32 characters')
    .refine(isSafeSecret, 'SESSION_SECRET contains a placeholder value'),
  CSRF_SECRET: z
    .string()
    .min(32, 'CSRF_SECRET must be at least 32 characters')
    .refine(isSafeSecret, 'CSRF_SECRET contains a placeholder value'),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(900_000),
  REFERENCE_CITY_NAME: z.string().trim().min(1).default(BUCHAREST_REFERENCE_CITY.name),
  REFERENCE_CITY_LAT: z.coerce
    .number()
    .min(-90)
    .max(90)
    .default(BUCHAREST_REFERENCE_CITY.lat),
  REFERENCE_CITY_LNG: z.coerce
    .number()
    .min(-180)
    .max(180)
    .default(BUCHAREST_REFERENCE_CITY.lng),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  UPLOADS_DIR: z.string().min(1).default('./uploads'),
  SEED_ON_STARTUP: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  GEOCODE_CONFIDENCE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.8),
  NOMINATIM_BASE_URL: z.string().url().default('https://nominatim.openstreetmap.org'),
  NOMINATIM_USER_AGENT: z
    .string()
    .trim()
    .min(1)
    .default('P39-Bucharest-Seismic-Risk/0.1 (contact: admin@p39-bucuresti.duckdns.org)'),
  INFP_POLL_ENABLED: z
    .enum(['true', 'false'])
    .optional(),
  INFP_FEED_URL: z
    .string()
    .url()
    .default(
      'https://eida-sc3.infp.ro/fdsnws/event/1/query?format=text&minlat=43.5&maxlat=48.5&minlon=20.0&maxlon=30.0&orderby=time&limit=50'
    ),
  INFP_POLL_INTERVAL_MS: z.coerce.number().int().min(1000).default(60_000),
  ALERT_MIN_MAGNITUDE_RO: z.coerce.number().min(0).max(10).default(5.0),
  ALERT_WINDOW_HOURS: z.coerce.number().min(0.1).max(168).default(6),
  ALERT_RADIUS_KM: z.coerce.number().min(1).max(1000).default(50),
  ALERT_ESCALATION_DELTA: z.coerce.number().min(0.1).max(5).default(0.5),
  FELT_INTENSITY_THRESHOLD: z.coerce.number().min(1).max(12).default(3.0)
});

export function parseConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const normalizedEnv: Record<string, string | undefined> = { ...env };
  for (const optionalKey of [
    'SMTP_PORT',
    'REFERENCE_CITY_NAME',
    'REFERENCE_CITY_LAT',
    'REFERENCE_CITY_LNG',
    'INFP_POLL_ENABLED',
    'INFP_FEED_URL',
    'GEOCODE_CONFIDENCE_THRESHOLD',
    'INFP_POLL_INTERVAL_MS',
    'ALERT_MIN_MAGNITUDE_RO',
    'ALERT_WINDOW_HOURS',
    'ALERT_RADIUS_KM',
    'ALERT_ESCALATION_DELTA',
    'FELT_INTENSITY_THRESHOLD'
  ]) {
    if (normalizedEnv[optionalKey]?.trim() === '') {
      delete normalizedEnv[optionalKey];
    }
  }

  const parsed = envSchema.safeParse(normalizedEnv);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration (${details})`);
  }

  const data = parsed.data;
  if (data.NODE_ENV === 'production') {
    const missingProd: string[] = [];
    if (!data.SMTP_HOST || data.SMTP_HOST.trim() === '') {
      missingProd.push('SMTP_HOST');
    }
    if (!data.SMTP_PORT) {
      missingProd.push('SMTP_PORT');
    }
    if (!data.SMTP_FROM || data.SMTP_FROM.trim() === '') {
      missingProd.push('SMTP_FROM');
    }
    if (missingProd.length > 0) {
      throw new Error(
        `Missing required production SMTP configuration: ${missingProd.join(', ')}`
      );
    }
  }

  return {
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    databaseUrl: data.DATABASE_URL,
    sessionSecret: data.SESSION_SECRET,
    csrfSecret: data.CSRF_SECRET,
    cookieSecure: data.NODE_ENV === 'production',
    authRateLimitMax: data.AUTH_RATE_LIMIT_MAX,
    authRateLimitWindowMs: data.AUTH_RATE_LIMIT_WINDOW_MS,
    referenceCity: {
      name: data.REFERENCE_CITY_NAME,
      lat: data.REFERENCE_CITY_LAT,
      lng: data.REFERENCE_CITY_LNG
    },
    smtp: {
      host: data.SMTP_HOST,
      port: data.SMTP_PORT,
      user: data.SMTP_USER,
      pass: data.SMTP_PASS,
      from: data.SMTP_FROM
    },
    uploadsDir: data.UPLOADS_DIR,
    seedOnStartup: data.SEED_ON_STARTUP,
    geocodeConfidenceThreshold: data.GEOCODE_CONFIDENCE_THRESHOLD,
    nominatimBaseUrl: data.NOMINATIM_BASE_URL,
    nominatimUserAgent: data.NOMINATIM_USER_AGENT,
    infpPollEnabled:
      data.INFP_POLL_ENABLED !== undefined
        ? data.INFP_POLL_ENABLED === 'true'
        : data.NODE_ENV !== 'test',
    infpFeedUrl: data.INFP_FEED_URL,
    infpPollIntervalMs: data.INFP_POLL_INTERVAL_MS,
    alertMinMagnitudeRo: data.ALERT_MIN_MAGNITUDE_RO,
    alertWindowHours: data.ALERT_WINDOW_HOURS,
    alertRadiusKm: data.ALERT_RADIUS_KM,
    alertEscalationDelta: data.ALERT_ESCALATION_DELTA,
    feltIntensityThreshold: data.FELT_INTENSITY_THRESHOLD
  };
}
