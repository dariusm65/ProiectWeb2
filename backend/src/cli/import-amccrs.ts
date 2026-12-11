import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseConfig } from '../config.js';
import { runMigrations } from '../db/migrate.js';
import { createPool } from '../db/pool.js';
import type { AmccrsDatasetOutput } from '../ingest/amccrs.js';
import { importAmccrsBuildings } from '../ingest/importAmccrs.js';

function resolveDefaultJsonPath(): string {
  const cwdCandidate = path.resolve(process.cwd(), 'data', 'processed', 'bucharest-buildings.json');
  if (fs.existsSync(cwdCandidate)) {
    return cwdCandidate;
  }
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  return path.join(repoRoot, 'data', 'processed', 'bucharest-buildings.json');
}

export async function main(): Promise<void> {
  const inputPath = process.argv[2] ? path.resolve(process.argv[2]) : resolveDefaultJsonPath();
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
