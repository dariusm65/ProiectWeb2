import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  normalizeRiskClassification,
  normalizeSector,
  parseAmccrsCsv,
  parseRfc4180Csv,
  sanitizeAmccrsText,
  writeNormalizedAmccrsJson
} from '../src/ingest/amccrs.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const realCsvPath = path.join(repoRoot, 'data', 'raw', 'Lista Cladiri 2026.csv');

describe('Deterministic AMCCRS Bucharest buildings CSV normalization (D-009, C-006)', () => {
  it('sanitizes legacy CP1252 C1 control punctuation and collapses whitespace', () => {
    expect(sanitizeAmccrsText('Strada ACADEMIEI (Hotelul \u0093MUNTENIA\u0094)')).toBe(
      'Strada ACADEMIEI (Hotelul “MUNTENIA”)'
    );
    expect(sanitizeAmccrsText('birouri \u0096 PRIMARIA \u0084PMB\u0094\u0085')).toBe(
      'birouri – PRIMARIA „PMB”…'
    );
  });

  it('parses RFC 4180 CSV rows containing UTF-8 BOM, escaped quotes, and embedded newlines', () => {
    const sample =
      '\uFEFF"Nr. Ctr.","Adresa","Observatii"\r\n' +
      '1,"Strada ""Test""","Linia 1\nLinia 2"\r\n' +
      '2,"Calea Victoriei","Simplu"\r\n';

    const parsed = parseRfc4180Csv(sample);
    expect(parsed).toHaveLength(3);
    expect(parsed[0]?.fields).toEqual(['Nr. Ctr.', 'Adresa', 'Observatii']);
    expect(parsed[1]?.lineNumber).toBe(2);
    expect(parsed[1]?.fields).toEqual(['1', 'Strada "Test"', 'Linia 1\nLinia 2']);
    expect(parsed[2]?.lineNumber).toBe(4);
    expect(parsed[2]?.fields).toEqual(['2', 'Calea Victoriei', 'Simplu']);
  });

  it('normalizes all AMCCRS risk class variants and flags malformed or blank classifications', () => {
    expect(normalizeRiskClassification('1.Clasa de risc seismic RsI.')).toMatchObject({
      riskCategory: 'RsI',
      seismicRiskClass: 'RsI',
      consolidationStatus: 'not_consolidated',
      isMalformed: false
    });
    expect(normalizeRiskClassification('     1.RSI.')).toMatchObject({
      riskCategory: 'RsI',
      seismicRiskClass: 'RsI',
      isMalformed: false
    });
    expect(normalizeRiskClassification('2.Clasa de RISC Seismic RSII.\t')).toMatchObject({
      riskCategory: 'RsII',
      seismicRiskClass: 'RsII',
      isMalformed: false
    });
    expect(normalizeRiskClassification('3.Clsa de risc seismic RSIII')).toMatchObject({
      riskCategory: 'RsIII',
      seismicRiskClass: 'RsIII',
      isMalformed: false
    });
    expect(normalizeRiskClassification('4.Clasa de risc seismic RsIV.')).toMatchObject({
      riskCategory: 'RsIV',
      seismicRiskClass: 'RsIV',
      isMalformed: false
    });
    expect(
      normalizeRiskClassification(
        '\t  INCADRARE IN CATEGORIE DE URGENTA; NEINCADRATE IN CLASE DE RISC SEISMIC CORESPUNZATOARE'
      )
    ).toMatchObject({
      riskCategory: 'urgency',
      seismicRiskClass: null,
      isMalformed: false
    });
    expect(normalizeRiskClassification('ÎNCADRARE ÎN CATEGORIE DE URGENȚĂ U2.')).toMatchObject({
      riskCategory: 'urgency',
      seismicRiskClass: null,
      isMalformed: false
    });
    expect(normalizeRiskClassification('5.Consolidate')).toMatchObject({
      riskCategory: 'consolidated',
      seismicRiskClass: null,
      consolidationStatus: 'consolidated',
      isMalformed: false
    });
    expect(
      normalizeRiskClassification(
        'NEINCADRAT IN CATEGORIE DE URGENTA SAU CLASE DE RISC SEISMIC CORESPUNZATOARE'
      )
    ).toMatchObject({
      riskCategory: 'uncategorized',
      seismicRiskClass: null,
      isMalformed: false
    });

    expect(normalizeRiskClassification('Popescu V. Dumitru Dan')).toMatchObject({
      riskCategory: null,
      seismicRiskClass: null,
      isMalformed: true,
      anomalyType: 'malformed_risk_class'
    });
    expect(normalizeRiskClassification('   ')).toMatchObject({
      riskCategory: null,
      seismicRiskClass: null,
      isMalformed: true,
      anomalyType: 'blank_risk_class'
    });
  });

  it('normalizes messy Bucharest sector strings into Sector 1..Sector 6 and extracts leaked wing suffix', () => {
    expect(normalizeSector('sector3')).toEqual({
      sector: 'Sector 3',
      sectorNumber: 3,
      extractedWing: null
    });
    expect(normalizeSector('Sector      5')).toEqual({
      sector: 'Sector 5',
      sectorNumber: 5,
      extractedWing: null
    });
    expect(normalizeSector('Sector 5(bloc 1)')).toEqual({
      sector: 'Sector 5',
      sectorNumber: 5,
      extractedWing: 'bloc 1'
    });
    expect(normalizeSector('Sector 9')).toEqual({
      sector: null,
      sectorNumber: null,
      extractedWing: null
    });
  });

  it('parses the real 2,801-row AMCCRS CSV deterministically with exact category and sector counts', () => {
    const rawBuffer = fs.readFileSync(realCsvPath);
    const dataset = parseAmccrsCsv(rawBuffer);

    expect(dataset.provenance.sha256).toBe(
      '2504d0eca7a13e00f8b0450a9c12d1ef7dd177ef6d297de7e3cd2c20142fd6f1'
    );
    expect(dataset.summary.totalRows).toBe(2801);
    expect(dataset.buildings).toHaveLength(2801);
    expect(dataset.summary.validRows).toBe(2799);
    expect(dataset.summary.malformedRows).toBe(2);

    expect(dataset.summary.byRiskCategory).toEqual({
      RsI: 415,
      RsII: 492,
      RsIII: 168,
      RsIV: 11,
      urgency: 1451,
      consolidated: 118,
      uncategorized: 144
    });

    expect(dataset.summary.bySector).toEqual({
      'Sector 1': 733,
      'Sector 2': 888,
      'Sector 3': 559,
      'Sector 4': 365,
      'Sector 5': 209,
      'Sector 6': 47
    });

    // Unique external keys across all 2,801 rows even though Nr. Ctr. repeats 22 times
    const uniqueKeys = new Set(dataset.buildings.map((b) => b.externalKey));
    expect(uniqueKeys.size).toBe(2801);

    // Malformed expert-name row (Nr. Ctr. 1615, Strada ICOANEI 110, bl.110)
    const malformedExpertRow = dataset.buildings.find((b) => b.registrationNumber === 1615);
    expect(malformedExpertRow).toBeDefined();
    expect(malformedExpertRow?.isMalformed).toBe(true);
    expect(malformedExpertRow?.anomalyType).toBe('malformed_risk_class');
    expect(malformedExpertRow?.riskCategory).toBeNull();
    expect(malformedExpertRow?.rawRiskClassification).toBe('Popescu V. Dumitru Dan');

    // Blank classification row (Nr. Ctr. 2490, Strada VITEJESCU 16)
    const blankRiskRow = dataset.buildings.find((b) => b.registrationNumber === 2490);
    expect(blankRiskRow).toBeDefined();
    expect(blankRiskRow?.isMalformed).toBe(true);
    expect(blankRiskRow?.anomalyType).toBe('blank_risk_class');
    expect(blankRiskRow?.riskCategory).toBeNull();

    // Sector 5(bloc 1) row preserves wing annotation
    const baltaguluiRow = dataset.buildings.find((b) => b.registrationNumber === 2760);
    expect(baltaguluiRow?.sector).toBe('Sector 5');
    expect(baltaguluiRow?.buildingWing).toBe('bloc 1');

    // Byte-for-byte deterministic JSON serialization
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'p39-amccrs-test-'));
    try {
      const outA = path.join(tmpDir, 'out-a.json');
      const outB = path.join(tmpDir, 'out-b.json');
      writeNormalizedAmccrsJson(realCsvPath, outA);
      writeNormalizedAmccrsJson(realCsvPath, outB);
      expect(fs.readFileSync(outA, 'utf8')).toBe(fs.readFileSync(outB, 'utf8'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
