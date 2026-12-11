import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import type { AmccrsDatasetOutput, NormalizedAmccrsBuilding } from '../src/ingest/amccrs.js';
import {
  importAmccrsBuildings,
  normalizeStreetName,
  parseStreetNumberRange
} from '../src/ingest/importAmccrs.js';
import { createTestPool, resetMutableTables } from './helpers/db.js';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testDir, '../..');

function makeSyntheticBuilding(
  overrides: Partial<NormalizedAmccrsBuilding>
): NormalizedAmccrsBuilding {
  return {
    externalKey: 'amccrs-test-0001',
    sourceRowNumber: 1,
    csvLineNumber: 2,
    registrationNumber: 1,
    rawStreetAddress: 'Str. Academiei',
    streetAddress: 'Str. Academiei',
    rawStreetNumber: '12-14',
    streetNumber: '12-14',
    buildingWing: null,
    rawSector: 'Sector 1',
    sector: 'Sector 1',
    sectorNumber: 1,
    normalizedAddress: 'Str. Academiei 12-14, Sector 1, București',
    rawBuildYear: '1935',
    buildYear: 1935,
    heightRegime: 'S+P+4E',
    rawApartmentCount: '12',
    apartmentCount: 12,
    rawAssessmentYear: '2022',
    assessmentYear: 2022,
    technicalExpert: 'Expert Test',
    rawRiskClassification: '1.Clasa de risc seismic RsI.',
    riskCategory: 'RsI',
    seismicRiskClass: 'RsI',
    consolidationStatus: 'not_consolidated',
    previousClassifications: null,
    notes: null,
    isMalformed: false,
    anomalyType: null,
    anomalyMessage: null,
    ...overrides
  };
}

describe('AMCCRS database importer, duplicate flagging, and manual_override preservation', () => {
  let pool: pg.Pool;

  beforeAll(async () => {
    pool = createTestPool();
    await runMigrations(pool);
  });

  beforeEach(async () => {
    await resetMutableTables(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('normalizes Romanian street prefixes and extracts numeric street-number ranges', () => {
    expect(normalizeStreetName('Str. Nicolae Bălcescu')).toBe('strada nicolae balcescu');
    expect(normalizeStreetName('B-dul Magheru')).toBe('bulevardul magheru');
    expect(normalizeStreetName('Șos. Iancului')).toBe('soseaua iancului');
    expect(normalizeStreetName('Cal. Victoriei')).toBe('calea victoriei');

    expect(parseStreetNumberRange('12-14')).toEqual({ numberStart: 12, numberEnd: 14 });
    expect(parseStreetNumberRange('19÷21 (corp A+B)')).toEqual({ numberStart: 19, numberEnd: 21 });
    expect(parseStreetNumberRange('14A')).toEqual({ numberStart: 14, numberEnd: 14 });
    expect(parseStreetNumberRange('FN')).toEqual({ numberStart: null, numberEnd: null });
  });

  it('flags overlapping street-number ranges into duplicate_group_key without destructive auto-merging', async () => {
    const records: NormalizedAmccrsBuilding[] = [
      makeSyntheticBuilding({
        externalKey: 'amccrs-dup-1',
        rawStreetAddress: 'Str. Exemplu',
        streetAddress: 'Str. Exemplu',
        streetNumber: '12-14',
        rawStreetNumber: '12-14',
        normalizedAddress: 'Str. Exemplu 12-14, Sector 1, București'
      }),
      makeSyntheticBuilding({
        externalKey: 'amccrs-dup-2',
        sourceRowNumber: 2,
        csvLineNumber: 3,
        rawStreetAddress: 'Strada Exemplu',
        streetAddress: 'Strada Exemplu',
        streetNumber: 'nr. 14',
        rawStreetNumber: 'nr. 14',
        normalizedAddress: 'Strada Exemplu nr. 14, Sector 1, București'
      }),
      makeSyntheticBuilding({
        externalKey: 'amccrs-unique-3',
        sourceRowNumber: 3,
        csvLineNumber: 4,
        rawStreetAddress: 'Str. Exemplu',
        streetAddress: 'Str. Exemplu',
        streetNumber: '20',
        rawStreetNumber: '20',
        normalizedAddress: 'Str. Exemplu 20, Sector 1, București'
      })
    ];

    const summary = await importAmccrsBuildings(pool, records);
    expect(summary.importedCount).toBe(3);
    expect(summary.duplicateGroupCount).toBe(1);

    const rows = await pool.query<{
      external_key: string;
      number_start: number | null;
      number_end: number | null;
      duplicate_group_key: string | null;
    }>(
      `SELECT external_key, number_start, number_end, duplicate_group_key
       FROM buildings
       ORDER BY external_key ASC`
    );

    expect(rows.rows).toHaveLength(3);
    expect(rows.rows[0]?.duplicate_group_key).toBeTruthy();
    expect(rows.rows[0]?.duplicate_group_key).toBe(rows.rows[1]?.duplicate_group_key);
    expect(rows.rows[2]?.duplicate_group_key).toBeNull();
  });

  it('is idempotent on re-import and preserves manual_override coordinates and status', async () => {
    const initial = [makeSyntheticBuilding({ externalKey: 'amccrs-override-1' })];
    await importAmccrsBuildings(pool, initial);

    await pool.query(
      `UPDATE buildings
       SET lat = 44.4355,
           lng = 26.0981,
           geocode_confidence = 1.0,
           geocode_status = 'confirmed',
           manual_override = TRUE
       WHERE external_key = 'amccrs-override-1'`
    );

    const updated = [
      makeSyntheticBuilding({
        externalKey: 'amccrs-override-1',
        normalizedAddress: 'Strada Academiei 12-14 (actualizat), Sector 1, București',
        notes: 'Updated note from AMCCRS'
      })
    ];
    const summary = await importAmccrsBuildings(pool, updated);
    expect(summary.importedCount).toBe(1);
    expect(summary.manualOverridesPreserved).toBe(1);

    const row = await pool.query<{
      lat: number;
      lng: number;
      geocode_status: string;
      manual_override: boolean;
      notes: string;
    }>(
      `SELECT lat, lng, geocode_status, manual_override, notes
       FROM buildings WHERE external_key = 'amccrs-override-1'`
    );
    expect(row.rows[0]).toEqual({
      lat: 44.4355,
      lng: 26.0981,
      geocode_status: 'confirmed',
      manual_override: true,
      notes: 'Updated note from AMCCRS'
    });
  });

  it('imports all 2,799 valid records from data/processed/bucharest-buildings.json and skips the 2 malformed rows', async () => {
    const jsonPath = path.join(repoRoot, 'data', 'processed', 'bucharest-buildings.json');
    const dataset = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as AmccrsDatasetOutput;

    const summary = await importAmccrsBuildings(pool, dataset.buildings);
    expect(summary.importedCount).toBe(2799);
    expect(summary.skippedMalformedCount).toBe(2);

    const countResult = await pool.query<{ total: string }>('SELECT COUNT(*) AS total FROM buildings');
    expect(Number(countResult.rows[0]?.total)).toBe(2799);
  });
});
