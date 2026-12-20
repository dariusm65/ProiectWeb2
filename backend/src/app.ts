import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express, {
  type ErrorRequestHandler,
  type Express,
  type RequestHandler
} from 'express';
import helmet from 'helmet';
import type pg from 'pg';
import swaggerUi from 'swagger-ui-express';
import type { AppConfig } from './config.js';
import { requireCsrf } from './middleware/csrf.js';
import { openApiSpec } from './openapi.js';
import { createAuthRouter } from './routes/auth.js';
import { createBuildingsRouter } from './routes/buildings.js';
import { createEarthquakesRouter } from './routes/earthquakes.js';
import { createHealthRouter } from './routes/health.js';
import { createRbacRouter } from './routes/rbac.js';
import { createStatsRouter } from './routes/stats.js';
import { createSubscriptionsRouter } from './routes/subscriptions.js';

export interface AppDependencies {
  pool: pg.Pool;
  config: AppConfig;
  staticDir?: string;
}

function resolveDefaultFrontendDist(): string | undefined {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, '../../frontend/dist'),
    path.resolve(currentDir, '../../../frontend/dist')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'index.html'))) {
      return candidate;
    }
  }
  return undefined;
}

export function createApp({ pool, config, staticDir }: AppDependencies): Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          workerSrc: ["'self'", 'blob:'],
          childSrc: ["'self'", 'blob:'],
          styleSrc: ["'self'"],
          imgSrc: [
            "'self'",
            'data:',
            'blob:',
            'https://*.tile.openstreetmap.org',
            'https://tile.openstreetmap.org',
            'https://server.arcgisonline.com'
          ],
          connectSrc: [
            "'self'",
            'https://*.tile.openstreetmap.org',
            'https://tile.openstreetmap.org',
            'https://server.arcgisonline.com',
            'https://demotiles.maplibre.org'
          ],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: config.nodeEnv === 'production' ? [] : null
        }
      },
      hsts:
        config.nodeEnv === 'production'
          ? {
              maxAge: 31_536_000,
              includeSubDomains: true
            }
          : false
    })
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // OpenAPI JSON + Swagger UI (scoped CSP relaxation for Swagger UI assets only)
  app.get('/api/docs.json', (_req, res) => {
    res.status(200).json(openApiSpec);
  });

  const swaggerCsp: RequestHandler = (_req, res, next) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'"
    );
    next();
  };

  app.use('/api/docs', swaggerCsp, swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Enforce CSRF across all mutating /api/* endpoints
  app.use('/api', requireCsrf(config));

  app.use('/api/health', createHealthRouter(pool));
  app.use('/api/auth', createAuthRouter(pool, config));
  app.use('/api/rbac', createRbacRouter(pool, config));
  app.use('/api/buildings', createBuildingsRouter(pool, config));
  app.use('/api/stats', createStatsRouter(pool, config));
  app.use('/api/earthquakes', createEarthquakesRouter(pool, config));
  app.use('/api/subscriptions', createSubscriptionsRouter(pool, config));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const resolvedUploadsDir = path.resolve(config.uploadsDir);
  fs.mkdirSync(resolvedUploadsDir, { recursive: true });
  app.use(
    '/uploads',
    express.static(resolvedUploadsDir, {
      fallthrough: true,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      }
    })
  );

  const resolvedStaticDir = staticDir ?? resolveDefaultFrontendDist();
  if (resolvedStaticDir && fs.existsSync(resolvedStaticDir)) {
    app.use(
      express.static(resolvedStaticDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          } else if (path.basename(filePath) === 'sw.js') {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
          }
        }
      })
    );
    app.get('*', (req, res, next) => {
      if (
        req.path.startsWith('/api/') ||
        req.path.startsWith('/uploads/') ||
        req.path.startsWith('/assets/') ||
        req.path.startsWith('/fonts/') ||
        req.path === '/sw.js' ||
        req.path === '/manifest.webmanifest' ||
        req.path === '/theme-init.js'
      ) {
        next();
        return;
      }
      res.sendFile(path.join(resolvedStaticDir, 'index.html'));
    });
  }

  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    if (config.nodeEnv !== 'test') {
      console.error('[p39-api] unhandled error:', err instanceof Error ? err.message : err);
    }
    res.status(500).json({
      error: 'An unexpected server error occurred. Try again shortly.'
    });
  };
  app.use(errorHandler);

  return app;
}
