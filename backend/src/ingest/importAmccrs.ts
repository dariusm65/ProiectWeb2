import crypto from 'node:crypto';
import type pg from 'pg';
import type { NormalizedAmccrsBuilding } from './amccrs.js';

export interface StreetNumberRange {
  numberStart: number | null;
  numberEnd: number | null;
}

export interface PreparedAmccrsBuilding {
  record: NormalizedAmccrsBuilding;
  normalizedStreet: string;
  searchAddress: string;
  numberStart: number | null;
  numberEnd: number | null;
  duplicateGroupKey: string | null;
  rawHash: string;
}

export interface ImportAmccrsSummary {
  importedCount: number;
  skippedMalformedCount: number;
  manualOverridesPreserved: number;
  duplicateGroupCount: number;
}

const STREET_PREFIX_REPLACEMENTS: Array<[RegExp, string]> = [
  [/^str\.?\b/i, 'strada'],
  [/^(?:b-dul|bdul|bd|bul)\.?\b/i, 'bulevardul'],
  [/^cal\.?\b/i, 'calea'],
  [/^sos\.?\b/i, 'soseaua'],
  [/^spl\.?\b/i, 'splaiul'],
  [/^intr\.?\b/i, 'intrarea'],
  [/^p-?ta\.?\b/i, 'piata'],
  [/^al\.?\b/i, 'aleea'],
  [/^dr\.?\b/i, 'drumul']
];

export function stripDiacriticsLower(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function normalizeStreetName(streetAddress: string): string {
  let normalized = stripDiacriticsLower(streetAddress)
    .replace(/[.,;:/\\()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [pattern, replacement] of STREET_PREFIX_REPLACEMENTS) {
    if (pattern.test(normalized)) {
      normalized = normalized.replace(pattern, replacement);
      break;
    }
  }

  return normalized.replace(/\s+/g, ' ').trim();
}

export function parseStreetNumberRange(rawNumber: string): StreetNumberRange {
  const cleaned = rawNumber.trim();
  if (!cleaned || /^fn$/i.test(cleaned)) {
    return { numberStart: null, numberEnd: null };
  }

  // Strip parenthetical wing/corp suffixes before extracting street numbers
  const withoutParens = cleaned.replace(/\([^)]*\)/g, ' ').trim();
  const rangeMatch = withoutParens.match(/(\d+)\s*[-–—÷/]\s*(\d+)/);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    return {
      numberStart: Math.min(a, b),
      numberEnd: Math.max(a, b)
    };
  }

  const allNumbers = [...withoutParens.matchAll(/\d+/g)].map((m) => Number(m[0]));
  if (allNumbers.length === 0) {
    return { numberStart: null, numberEnd: null };
  }
  return {
    numberStart: Math.min(...allNumbers),
    numberEnd: Math.max(...allNumbers)
  };
}

function computeRawHash(b: NormalizedAmccrsBuilding): string {
  const canonical = JSON.stringify({
    externalKey: b.externalKey,
    registrationNumber: b.registrationNumber,
    streetAddress: b.streetAddress,
    streetNumber: b.streetNumber,
    buildingWing: b.buildingWing,
    sector: b.sector,
    buildYear: b.buildYear,
    heightRegime: b.heightRegime,
    apartmentCount: b.apartmentCount,
    assessmentYear: b.assessmentYear,
    technicalExpert: b.technicalExpert,
    riskCategory: b.riskCategory,
    consolidationStatus: b.consolidationStatus,
    previousClassifications: b.previousClassifications,
    notes: b.notes
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function rangesOverlap(
  aStart: number | null,
  aEnd: number | null,
  bStart: number | null,
  bEnd: number | null
): boolean {
  if (aStart === null || aEnd === null || bStart === null || bEnd === null) {
    return false;
  }
  return aStart <= bEnd && bStart <= aEnd;
}

export function prepareAmccrsRecords(records: NormalizedAmccrsBuilding[]): {
  prepared: PreparedAmccrsBuilding[];
  skippedMalformedCount: number;
  duplicateGroupCount: number;
} {
  const valid = records.filter((r) => !r.isMalformed && r.riskCategory !== null && r.sector !== null && r.sectorNumber !== null);
  const skippedMalformedCount = records.length - valid.length;

  const prepared: PreparedAmccrsBuilding[] = valid.map((record) => {
    const normalizedStreet = normalizeStreetName(record.streetAddress);
    const { numberStart, numberEnd } = parseStreetNumberRange(record.streetNumber);
    const searchAddress = stripDiacriticsLower(
      `${normalizedStreet} ${record.streetNumber} ${record.buildingWing ?? ''} ${record.sector ?? ''} bucuresti`
    )
      .replace(/\s+/g, ' ')
      .trim();

    return {
      record,
      normalizedStreet,
      searchAddress,
      numberStart,
      numberEnd,
      duplicateGroupKey: null,
      rawHash: computeRawHash(record)
    };
  });

  // Group by (sectorNumber, normalizedStreet) and find connected components of overlapping ranges (D-015)
  const buckets = new Map<string, PreparedAmccrsBuilding[]>();
  for (const item of prepared) {
    if (!item.normalizedStreet || item.numberStart === null) continue;
    const bucketKey = `s${item.record.sectorNumber}:${item.normalizedStreet}`;
    const list = buckets.get(bucketKey) ?? [];
    list.push(item);
    buckets.set(bucketKey, list);
  }

  let duplicateGroupCount = 0;
  for (const [bucketKey, items] of buckets.entries()) {
    if (items.length < 2) continue;
    const visited = new Set<number>();

    for (let i = 0; i < items.length; i++) {
      if (visited.has(i)) continue;
      const component: number[] = [];
      const queue = [i];
      visited.add(i);

      while (queue.length > 0) {
        const curr = queue.shift()!;
        component.push(curr);
        const a = items[curr]!;
        for (let j = 0; j < items.length; j++) {
          if (visited.has(j)) continue;
          const b = items[j]!;
          if (rangesOverlap(a.numberStart, a.numberEnd, b.numberStart, b.numberEnd)) {
            visited.add(j);
            queue.push(j);
          }
        }
      }

      if (component.length >= 2) {
        duplicateGroupCount += 1;
        const minStart = Math.min(...component.map((idx) => items[idx]!.numberStart!));
        const maxEnd = Math.max(...component.map((idx) => items[idx]!.numberEnd!));
        const slug = bucketKey.replace(/[^a-z0-9:]+/g, '-').slice(0, 64);
        const groupKey = `dup:${slug}:${minStart}-${maxEnd}`;
        for (const idx of component) {
          items[idx]!.duplicateGroupKey = groupKey;
        }
      }
    }
  }

  return { prepared, skippedMalformedCount, duplicateGroupCount };
}

export async function importAmccrsBuildings(
  pool: pg.Pool,
  records: NormalizedAmccrsBuilding[]
): Promise<ImportAmccrsSummary> {
  const { prepared, skippedMalformedCount, duplicateGroupCount } = prepareAmccrsRecords(records);

  const client = await pool.connect();
  let manualOverridesPreserved = 0;

  try {
    await client.query('BEGIN');

    for (const item of prepared) {
      const b = item.record;
      const res = await client.query<{ manual_override: boolean }>(
        `INSERT INTO buildings (
           external_key, registration_number, raw_address, street_address, normalized_address,
           search_address, normalized_street, street_number, number_start, number_end,
           building_wing, sector, sector_number, build_year, raw_build_year, height_regime,
           apartment_count, raw_apartment_count, assessment_year, raw_assessment_year,
           technical_expert, risk_category, seismic_risk_class, consolidation_status,
           previous_classifications, notes, duplicate_group_key, raw_hash
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9, $10,
           $11, $12, $13, $14, $15, $16,
           $17, $18, $19, $20,
           $21, $22, $23, $24,
           $25, $26, $27, $28
         )
         ON CONFLICT (external_key) DO UPDATE SET
           registration_number = EXCLUDED.registration_number,
           raw_address = EXCLUDED.raw_address,
           street_address = EXCLUDED.street_address,
           normalized_address = EXCLUDED.normalized_address,
           search_address = EXCLUDED.search_address,
           normalized_street = EXCLUDED.normalized_street,
           street_number = EXCLUDED.street_number,
           number_start = EXCLUDED.number_start,
           number_end = EXCLUDED.number_end,
           building_wing = EXCLUDED.building_wing,
           sector = EXCLUDED.sector,
           sector_number = EXCLUDED.sector_number,
           build_year = EXCLUDED.build_year,
           raw_build_year = EXCLUDED.raw_build_year,
           height_regime = EXCLUDED.height_regime,
           apartment_count = EXCLUDED.apartment_count,
           raw_apartment_count = EXCLUDED.raw_apartment_count,
           assessment_year = EXCLUDED.assessment_year,
           raw_assessment_year = EXCLUDED.raw_assessment_year,
           technical_expert = EXCLUDED.technical_expert,
           risk_category = EXCLUDED.risk_category,
           seismic_risk_class = EXCLUDED.seismic_risk_class,
           consolidation_status = EXCLUDED.consolidation_status,
           previous_classifications = EXCLUDED.previous_classifications,
           notes = EXCLUDED.notes,
           duplicate_group_key = EXCLUDED.duplicate_group_key,
           raw_hash = EXCLUDED.raw_hash,
           geocode_status = CASE
             WHEN buildings.manual_override THEN buildings.geocode_status
             WHEN buildings.normalized_address IS DISTINCT FROM EXCLUDED.normalized_address THEN 'pending'
             ELSE buildings.geocode_status
           END,
           updated_at = NOW()
         RETURNING manual_override`,
        [
          b.externalKey,
          b.registrationNumber,
          `${b.rawStreetAddress} ${b.rawStreetNumber}`.trim(),
          b.streetAddress,
          b.normalizedAddress,
          item.searchAddress,
          item.normalizedStreet,
          b.streetNumber || null,
          item.numberStart,
          item.numberEnd,
          b.buildingWing,
          b.sector,
          b.sectorNumber,
          b.buildYear,
          b.rawBuildYear || null,
          b.heightRegime,
          b.apartmentCount,
          b.rawApartmentCount || null,
          b.assessmentYear,
          b.rawAssessmentYear || null,
          b.technicalExpert,
          b.riskCategory,
          b.seismicRiskClass,
          b.consolidationStatus,
          b.previousClassifications,
          b.notes,
          item.duplicateGroupKey,
          item.rawHash
        ]
      );

      if (res.rows[0]?.manual_override) {
        manualOverridesPreserved += 1;
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return {
    importedCount: prepared.length,
    skippedMalformedCount,
    manualOverridesPreserved,
    duplicateGroupCount
  };
}
