import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseConfig } from '../backend/src/config.js';
import { runMigrations } from '../backend/src/db/migrate.js';
import { createPool } from '../backend/src/db/pool.js';
import type { AmccrsDatasetOutput } from '../backend/src/ingest/amccrs.js';
import { importAmccrsBuildings } from '../backend/src/ingest/importAmccrs.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultJsonPath = path.join(rootDir, 'data', 'processed', 'bucharest-buildings.json');

async function main(): Promise<void> {
  const inputPath = process.argv[2] ? path.resolve(process.argv[2]) : defaultJsonPath;
  const dataset = JSON.parse(fs.readFileSync(inputPath, 'utf8')) as AmccrsDatasetOutput;

  const config = parseConfig(process.env);
  const pool = createPool(config.databaseUrl);

  try {
    await runMigrations(pool);
    const summary = await importAmccrsBuildings(pool, dataset.buildings);
    console.log(
      `[import-amccrs] imported=${summary.importedCount}, skippedMalformed=${summary.skippedMalformedCount}, ` +
        `manualOverridesPreserved=${summary.manualOverridesPreserved}, duplicateGroups=${summary.duplicateGroupCount}`
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[import-amccrs] failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
