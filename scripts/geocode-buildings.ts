import { parseConfig } from '../backend/src/config.js';
import { runMigrations } from '../backend/src/db/migrate.js';
import { createPool } from '../backend/src/db/pool.js';
import { geocodePendingBuildings } from '../backend/src/ingest/geocode.js';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const limitIdx = args.indexOf('--limit');
  const limit = limitIdx !== -1 && args[limitIdx + 1] ? Number.parseInt(args[limitIdx + 1]!, 10) : 200;

  const config = parseConfig(process.env);
  const pool = createPool(config.databaseUrl);

  try {
    await runMigrations(pool);
    const summary = await geocodePendingBuildings(pool, config, { limit, dryRun });
    console.log(
      `[geocode-buildings] processed=${summary.processed}, autoMatched=${summary.autoMatched}, ` +
        `needsReview=${summary.needsReview}, rejected=${summary.rejected}, cacheHits=${summary.cacheHits}`
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[geocode-buildings] failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
