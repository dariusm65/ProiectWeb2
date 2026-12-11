import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type SeismicRiskClass = 'RsI' | 'RsII' | 'RsIII' | 'RsIV';

export type NormalizedRiskCategory =
  | SeismicRiskClass
  | 'urgency'
  | 'consolidated'
  | 'uncategorized';

export type BucharestSector =
  | 'Sector 1'
  | 'Sector 2'
  | 'Sector 3'
  | 'Sector 4'
  | 'Sector 5'
  | 'Sector 6';

export type BucharestSectorNumber = 1 | 2 | 3 | 4 | 5 | 6;

export type ConsolidationStatus = 'consolidated' | 'not_consolidated';

export type AmccrsAnomalyType =
  | 'malformed_risk_class'
  | 'blank_risk_class'
  | 'invalid_sector'
  | 'column_count_mismatch';

export interface NormalizedAmccrsBuilding {
  externalKey: string;
  sourceRowNumber: number;
  csvLineNumber: number;
  registrationNumber: number | null;
  rawStreetAddress: string;
  streetAddress: string;
  rawStreetNumber: string;
  streetNumber: string;
  buildingWing: string | null;
  rawSector: string;
  sector: BucharestSector | null;
  sectorNumber: BucharestSectorNumber | null;
  normalizedAddress: string;
  rawBuildYear: string;
  buildYear: number | null;
  heightRegime: string | null;
  rawApartmentCount: string;
  apartmentCount: number | null;
  rawAssessmentYear: string;
  assessmentYear: number | null;
  technicalExpert: string | null;
  rawRiskClassification: string;
  riskCategory: NormalizedRiskCategory | null;
  seismicRiskClass: SeismicRiskClass | null;
  consolidationStatus: ConsolidationStatus;
  previousClassifications: string | null;
  notes: string | null;
  isMalformed: boolean;
  anomalyType: AmccrsAnomalyType | null;
  anomalyMessage: string | null;
}

export interface AmccrsAnomalyRecord {
  sourceRowNumber: number;
  csvLineNumber: number;
  registrationNumber: number | null;
  anomalyType: AmccrsAnomalyType;
  anomalyMessage: string;
  rawRiskClassification: string;
}

export interface AmccrsDatasetOutput {
  provenance: {
    authority: string;
    sourceUrl: string;
    officialUpdateDate: string;
    downloadDate: string;
    rawFile: string;
    sha256: string;
  };
  summary: {
    totalRows: number;
    validRows: number;
    malformedRows: number;
    byRiskCategory: Record<NormalizedRiskCategory, number>;
    bySector: Record<BucharestSector, number>;
    anomalies: AmccrsAnomalyRecord[];
  };
  buildings: NormalizedAmccrsBuilding[];
}

export interface CsvRowRecord {
  lineNumber: number;
  fields: string[];
}

const CP1252_C1_MAP: Record<string, string> = {
  '\u0084': '„',
  '\u0085': '…',
  '\u0091': '‘',
  '\u0092': '’',
  '\u0093': '“',
  '\u0094': '”',
  '\u0096': '–',
  '\u0097': '—'
};

export function sanitizeAmccrsText(input: string): string {
  let out = '';
  for (const ch of input) {
    out += CP1252_C1_MAP[ch] ?? ch;
  }
  return out.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function stripDiacriticsUpper(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[șş]/gi, 's')
    .replace(/[țţ]/gi, 't')
    .toUpperCase();
}

export function parseRfc4180Csv(rawText: string): CsvRowRecord[] {
  const text = rawText.startsWith('\uFEFF') ? rawText.slice(1) : rawText;
  const rows: CsvRowRecord[] = [];

  let fields: string[] = [];
  let field = '';
  let inQuotes = false;
  let currentLine = 1;
  let rowStartLine = 1;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\r' && text[i + 1] === '\n') {
          field += '\n';
          currentLine += 1;
          i += 1;
        } else if (ch === '\n' || ch === '\r') {
          field += '\n';
          currentLine += 1;
        } else {
          field += ch;
        }
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i += 1;
      }
      fields.push(field);
      rows.push({ lineNumber: rowStartLine, fields });
      fields = [];
      field = '';
      currentLine += 1;
      rowStartLine = currentLine;
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || fields.length > 0) {
    fields.push(field);
    rows.push({ lineNumber: rowStartLine, fields });
  }

  return rows;
}

export interface NormalizedSectorResult {
  sector: BucharestSector | null;
  sectorNumber: BucharestSectorNumber | null;
  extractedWing: string | null;
}

export function normalizeSector(rawSector: string): NormalizedSectorResult {
  const cleaned = sanitizeAmccrsText(rawSector);
  const match = /^sector\s*([1-6])(?:\s*\(([^)]+)\))?$/i.exec(cleaned);
  if (!match) {
    return { sector: null, sectorNumber: null, extractedWing: null };
  }

  const num = Number(match[1]) as BucharestSectorNumber;
  const sector = `Sector ${num}` as BucharestSector;
  const extractedWing = match[2] ? sanitizeAmccrsText(match[2]) : null;
  return {
    sector,
    sectorNumber: num,
    extractedWing: extractedWing && extractedWing.length > 0 ? extractedWing : null
  };
}

export interface NormalizedRiskResult {
  riskCategory: NormalizedRiskCategory | null;
  seismicRiskClass: SeismicRiskClass | null;
  consolidationStatus: ConsolidationStatus;
  isMalformed: boolean;
  anomalyType: AmccrsAnomalyType | null;
  anomalyMessage: string | null;
}

export function normalizeRiskClassification(rawValue: string): NormalizedRiskResult {
  const cleaned = sanitizeAmccrsText(rawValue);
  if (cleaned === '') {
    return {
      riskCategory: null,
      seismicRiskClass: null,
      consolidationStatus: 'not_consolidated',
      isMalformed: true,
      anomalyType: 'blank_risk_class',
      anomalyMessage:
        'Blank classification value in column 10 (Ultima incadrare in clasa de risc)'
    };
  }

  const folded = stripDiacriticsUpper(cleaned);

  if (/^NEINCADRAT\b/.test(folded)) {
    return {
      riskCategory: 'uncategorized',
      seismicRiskClass: null,
      consolidationStatus: 'not_consolidated',
      isMalformed: false,
      anomalyType: null,
      anomalyMessage: null
    };
  }

  if (/\bCONSOLIDAT/.test(folded)) {
    return {
      riskCategory: 'consolidated',
      seismicRiskClass: null,
      consolidationStatus: 'consolidated',
      isMalformed: false,
      anomalyType: null,
      anomalyMessage: null
    };
  }

  if (/\bCATEGORIE\s+DE\s+URGENTA\b/.test(folded)) {
    return {
      riskCategory: 'urgency',
      seismicRiskClass: null,
      consolidationStatus: 'not_consolidated',
      isMalformed: false,
      anomalyType: null,
      anomalyMessage: null
    };
  }

  if (/\bRS\s*IV\b/.test(folded)) {
    return {
      riskCategory: 'RsIV',
      seismicRiskClass: 'RsIV',
      consolidationStatus: 'not_consolidated',
      isMalformed: false,
      anomalyType: null,
      anomalyMessage: null
    };
  }

  if (/\bRS\s*III\b/.test(folded)) {
    return {
      riskCategory: 'RsIII',
      seismicRiskClass: 'RsIII',
      consolidationStatus: 'not_consolidated',
      isMalformed: false,
      anomalyType: null,
      anomalyMessage: null
    };
  }

  if (/\bRS\s*II\b/.test(folded)) {
    return {
      riskCategory: 'RsII',
      seismicRiskClass: 'RsII',
      consolidationStatus: 'not_consolidated',
      isMalformed: false,
      anomalyType: null,
      anomalyMessage: null
    };
  }

  if (/\bRS\s*I\b/.test(folded)) {
    return {
      riskCategory: 'RsI',
      seismicRiskClass: 'RsI',
      consolidationStatus: 'not_consolidated',
      isMalformed: false,
      anomalyType: null,
      anomalyMessage: null
    };
  }

  return {
    riskCategory: null,
    seismicRiskClass: null,
    consolidationStatus: 'not_consolidated',
    isMalformed: true,
    anomalyType: 'malformed_risk_class',
    anomalyMessage: `Unrecognized risk classification in column 10: "${cleaned}"`
  };
}

function extractBuildingWing(streetNumber: string, sectorWing: string | null): string | null {
  const parts: string[] = [];
  const parenMatch = /\(((?:corp|bl\.?|bloc|sc\.?|scara|tronson)[^)]*)\)/i.exec(streetNumber);
  if (parenMatch?.[1]) {
    parts.push(sanitizeAmccrsText(parenMatch[1]));
  } else {
    const inlineMatch = /(?:,\s*|\s+)((?:corp|bl\.?|bloc)\s*[A-Za-z0-9+.-]+)$/i.exec(streetNumber);
    if (inlineMatch?.[1]) {
      parts.push(sanitizeAmccrsText(inlineMatch[1]));
    }
  }

  if (sectorWing && !parts.includes(sectorWing)) {
    parts.push(sectorWing);
  }

  return parts.length > 0 ? parts.join('; ') : null;
}

function parseNonNegativeInt(raw: string): number | null {
  const cleaned = sanitizeAmccrsText(raw);
  if (!/^\d+$/.test(cleaned)) {
    return null;
  }
  return Number(cleaned);
}

function parseExactYear(raw: string): number | null {
  const cleaned = sanitizeAmccrsText(raw);
  if (!/^\d{4}$/.test(cleaned)) {
    return null;
  }
  const year = Number(cleaned);
  return year >= 1800 && year <= 2026 ? year : null;
}

function parseLatestAssessmentYear(raw: string): number | null {
  const cleaned = sanitizeAmccrsText(raw);
  const matches = cleaned.match(/\b(?:18\d{2}|19\d{2}|20[0-2]\d)\b/g);
  if (!matches || matches.length === 0) {
    return null;
  }
  const valid = matches
    .map((token) => Number(token))
    .filter((year) => year >= 1800 && year <= 2026);
  return valid.length > 0 ? Math.max(...valid) : null;
}

function toNullableText(raw: string, treatDashAsNull = false): string | null {
  const cleaned = sanitizeAmccrsText(raw);
  if (cleaned === '' || (treatDashAsNull && cleaned === '-')) {
    return null;
  }
  return cleaned;
}

export function parseAmccrsCsv(
  rawBuffer: Buffer,
  rawFileLabel = 'data/raw/Lista Cladiri 2026.csv'
): AmccrsDatasetOutput {
  const sha256 = crypto.createHash('sha256').update(rawBuffer).digest('hex');
  const csvRows = parseRfc4180Csv(rawBuffer.toString('utf8'));

  if (csvRows.length < 2) {
    throw new Error('AMCCRS CSV file must contain a header row and at least one building row');
  }

  const headerRow = csvRows[0]!;
  if (headerRow.fields.length !== 12) {
    throw new Error(
      `Expected 12 columns in AMCCRS CSV header, found ${headerRow.fields.length}`
    );
  }

  const byRiskCategory: Record<NormalizedRiskCategory, number> = {
    RsI: 0,
    RsII: 0,
    RsIII: 0,
    RsIV: 0,
    urgency: 0,
    consolidated: 0,
    uncategorized: 0
  };

  const bySector: Record<BucharestSector, number> = {
    'Sector 1': 0,
    'Sector 2': 0,
    'Sector 3': 0,
    'Sector 4': 0,
    'Sector 5': 0,
    'Sector 6': 0
  };

  const anomalies: AmccrsAnomalyRecord[] = [];
  const buildings: NormalizedAmccrsBuilding[] = [];

  const dataRows = csvRows.slice(1);

  for (let index = 0; index < dataRows.length; index += 1) {
    const record = dataRows[index]!;
    const sourceRowNumber = index + 1;
    const externalKey = `amccrs-2026-${String(sourceRowNumber).padStart(4, '0')}`;
    const fields = record.fields;

    const rawRegNo = fields[0] ?? '';
    const rawStreetAddress = fields[1] ?? '';
    const rawStreetNumber = fields[2] ?? '';
    const rawSector = fields[3] ?? '';
    const rawBuildYear = fields[4] ?? '';
    const rawHeightRegime = fields[5] ?? '';
    const rawApartmentCount = fields[6] ?? '';
    const rawAssessmentYear = fields[7] ?? '';
    const rawExpert = fields[8] ?? '';
    const rawRiskClassification = fields[9] ?? '';
    const rawPrevious = fields[10] ?? '';
    const rawNotes = fields[11] ?? '';

    const registrationNumber = parseNonNegativeInt(rawRegNo);
    const streetAddress = sanitizeAmccrsText(rawStreetAddress);
    const streetNumber = sanitizeAmccrsText(rawStreetNumber);
    const sectorInfo = normalizeSector(rawSector);
    const riskInfo = normalizeRiskClassification(rawRiskClassification);

    let isMalformed = riskInfo.isMalformed;
    let anomalyType = riskInfo.anomalyType;
    let anomalyMessage = riskInfo.anomalyMessage;

    if (fields.length !== 12) {
      isMalformed = true;
      anomalyType = 'column_count_mismatch';
      anomalyMessage = `Expected 12 CSV columns, found ${fields.length}`;
    } else if (!sectorInfo.sector) {
      isMalformed = true;
      anomalyType = anomalyType ?? 'invalid_sector';
      anomalyMessage =
        anomalyMessage ?? `Unrecognized Bucharest sector value: "${sanitizeAmccrsText(rawSector)}"`;
    }

    if (sectorInfo.sector) {
      bySector[sectorInfo.sector] += 1;
    }

    if (riskInfo.riskCategory && !isMalformed) {
      byRiskCategory[riskInfo.riskCategory] += 1;
    }

    if (isMalformed && anomalyType && anomalyMessage) {
      anomalies.push({
        sourceRowNumber,
        csvLineNumber: record.lineNumber,
        registrationNumber,
        anomalyType,
        anomalyMessage,
        rawRiskClassification: sanitizeAmccrsText(rawRiskClassification)
      });
    }

    const addressParts = [
      streetNumber ? `${streetAddress} nr. ${streetNumber}` : streetAddress,
      sectorInfo.sector,
      'București'
    ].filter((part): part is string => Boolean(part && part.length > 0));

    buildings.push({
      externalKey,
      sourceRowNumber,
      csvLineNumber: record.lineNumber,
      registrationNumber,
      rawStreetAddress,
      streetAddress,
      rawStreetNumber,
      streetNumber,
      buildingWing: extractBuildingWing(streetNumber, sectorInfo.extractedWing),
      rawSector,
      sector: sectorInfo.sector,
      sectorNumber: sectorInfo.sectorNumber,
      normalizedAddress: addressParts.join(', '),
      rawBuildYear: sanitizeAmccrsText(rawBuildYear),
      buildYear: parseExactYear(rawBuildYear),
      heightRegime: toNullableText(rawHeightRegime, true),
      rawApartmentCount: sanitizeAmccrsText(rawApartmentCount),
      apartmentCount: parseNonNegativeInt(rawApartmentCount),
      rawAssessmentYear: sanitizeAmccrsText(rawAssessmentYear),
      assessmentYear: parseLatestAssessmentYear(rawAssessmentYear),
      technicalExpert: toNullableText(rawExpert, true),
      rawRiskClassification,
      riskCategory: isMalformed ? null : riskInfo.riskCategory,
      seismicRiskClass: isMalformed ? null : riskInfo.seismicRiskClass,
      consolidationStatus: riskInfo.consolidationStatus,
      previousClassifications: toNullableText(rawPrevious, true),
      notes: toNullableText(rawNotes, true),
      isMalformed,
      anomalyType,
      anomalyMessage
    });
  }

  return {
    provenance: {
      authority:
        'AMCCRS — Administrația Municipală pentru Consolidarea Clădirilor cu Risc Seismic (PMB)',
      sourceUrl: 'https://amccrs-pmb.ro/lista-imobile-2/',
      officialUpdateDate: '2026-10-06',
      downloadDate: '2026-12-11',
      rawFile: rawFileLabel,
      sha256
    },
    summary: {
      totalRows: buildings.length,
      validRows: buildings.length - anomalies.length,
      malformedRows: anomalies.length,
      byRiskCategory,
      bySector,
      anomalies
    },
    buildings
  };
}

export function writeNormalizedAmccrsJson(
  inputCsvPath: string,
  outputJsonPath: string,
  rawFileLabel = 'data/raw/Lista Cladiri 2026.csv'
): AmccrsDatasetOutput {
  const rawBuffer = fs.readFileSync(inputCsvPath);
  const dataset = parseAmccrsCsv(rawBuffer, rawFileLabel);
  fs.mkdirSync(path.dirname(outputJsonPath), { recursive: true });
  fs.writeFileSync(outputJsonPath, `${JSON.stringify(dataset, null, 2)}\n`, 'utf8');
  return dataset;
}
