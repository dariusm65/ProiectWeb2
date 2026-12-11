import fs from 'node:fs';
import { createApp } from './app.js';
import { parseConfig } from './config.js';
import { runMigrations } from './db/migrate.js';
import { createPool } from './db/pool.js';
import { seedTestRoles } from './seed.js';
import { startInfpPoller } from './workers/infpPoller.js';

async function start(): Promise<void> {
  const config = parseConfig(process.env);
  fs.mkdirSync(config.uploadsDir, { recursive: true });

  const pool = createPool(config.databaseUrl);
  const migrationResult = await runMigrations(pool);
  console.log(
    `[p39-api] migrations complete (applied=${migrationResult.applied.length}, skipped=${migrationResult.skipped.length})`
  );

  if (config.seedOnStartup) {
    const seeded = await seedTestRoles(pool, process.env);
    console.log(
      `[p39-api] startup role seed complete (${seeded.seeded.map((s) => s.role).join(', ')})`
    );
  }

  const app = createApp({ pool, config });
  const infpPoller = startInfpPoller(pool, config);
  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`[p39-api] listening on port ${config.port} (env=${config.nodeEnv})`);
  });

  const shutdown = (signal: string) => {
    console.log(`[p39-api] received ${signal}, shutting down...`);
    infpPoller.stop();
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  console.error('[p39-api] startup failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
