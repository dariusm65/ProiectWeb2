import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeNormalizedAmccrsJson } from '../backend/src/ingest/amccrs.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultInputCsv = path.join(rootDir, 'data', 'raw', 'Lista Cladiri 2026.csv');
const defaultOutputJson = path.join(rootDir, 'data', 'processed', 'bucharest-buildings.json');

function main(): void {
  const inputCsvPath = process.argv[2] ? path.resolve(process.argv[2]) : defaultInputCsv;
  const outputJsonPath = process.argv[3] ? path.resolve(process.argv[3]) : defaultOutputJson;

  const dataset = writeNormalizedAmccrsJson(
    inputCsvPath,
    outputJsonPath,
    path.relative(rootDir, inputCsvPath).split(path.sep).join('/')
  );

  console.log(
    `[parse-amccrs] normalized ${dataset.summary.totalRows} rows ` +
      `(${dataset.summary.validRows} valid, ${dataset.summary.malformedRows} flagged) ` +
      `-> ${path.relative(rootDir, outputJsonPath)}`
  );
  console.log('[parse-amccrs] SHA-256:', dataset.provenance.sha256);
  console.log('[parse-amccrs] byRiskCategory:', JSON.stringify(dataset.summary.byRiskCategory));
  console.log('[parse-amccrs] bySector:', JSON.stringify(dataset.summary.bySector));
  for (const anomaly of dataset.summary.anomalies) {
    console.log(
      `[parse-amccrs] flagged row=${anomaly.sourceRowNumber} (CSV line ${anomaly.csvLineNumber}, Nr. Ctr. ${anomaly.registrationNumber ?? 'n/a'}): ` +
        `${anomaly.anomalyType} — ${anomaly.anomalyMessage}`
    );
  }
}

main();
