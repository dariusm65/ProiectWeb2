export const ROLES = ['visitor', 'subscriber', 'curator', 'admin'] as const;
export type UserRole = (typeof ROLES)[number];

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  sessionSecret: string;
  csrfSecret: string;
  cookieSecure: boolean;
  authRateLimitMax: number;
  authRateLimitWindowMs: number;
  smtp: {
    host?: string;
    port?: number;
    user?: string;
    pass?: string;
    from?: string;
  };
  uploadsDir: string;
  seedOnStartup: boolean;
}

export function parseConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    nodeEnv: (env.NODE_ENV as AppConfig['nodeEnv']) ?? 'test',
    port: Number(env.PORT ?? 3000),
    databaseUrl: env.DATABASE_URL ?? '',
    sessionSecret: env.SESSION_SECRET ?? '',
    csrfSecret: env.CSRF_SECRET ?? '',
    cookieSecure: env.NODE_ENV === 'production',
    authRateLimitMax: Number(env.AUTH_RATE_LIMIT_MAX ?? 10),
    authRateLimitWindowMs: Number(env.AUTH_RATE_LIMIT_WINDOW_MS ?? 900_000),
    smtp: {},
    uploadsDir: env.UPLOADS_DIR ?? './uploads',
    seedOnStartup: env.SEED_ON_STARTUP === 'true'
  };
}
