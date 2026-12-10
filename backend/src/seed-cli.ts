import { parseConfig } from './config.js';
import { runMigrations } from './db/migrate.js';
import { createPool } from './db/pool.js';
import { seedTestRoles } from './seed.js';

async function main(): Promise<void> {
  const config = parseConfig(process.env);
  const pool = createPool(config.databaseUrl);

  try {
    await runMigrations(pool);
    const result = await seedTestRoles(pool, process.env);
    for (const item of result.seeded) {
      console.log(`[p39-seed] upserted role=${item.role} email=${item.email}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[p39-seed] fatal:', err instanceof Error ? err.message : err);
  process.exit(1);
});
