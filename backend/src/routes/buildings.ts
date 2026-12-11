import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import { stripDiacriticsLower } from '../ingest/importAmccrs.js';

const listBuildingsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  riskCategory: z
    .enum(['RsI', 'RsII', 'RsIII', 'RsIV', 'urgency', 'consolidated', 'uncategorized'])
    .optional(),
  riskClass: z.enum(['RsI', 'RsII', 'RsIII', 'RsIV']).optional(),
  sector: z.coerce.number().int().min(1).max(6).optional(),
  consolidationStatus: z.enum(['consolidated', 'in_progress', 'not_consolidated']).optional(),
  mapOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(50)
});

const uuidParamSchema = z.string().uuid();

interface BuildingRow {
  id: string;
  external_key: string;
  registration_number: number | null;
  raw_address: string;
  street_address: string;
  normalized_address: string;
  street_number: string | null;
  number_start: number | null;
  number_end: number | null;
  building_wing: string | null;
  sector: string;
  sector_number: number;
  build_year: number | null;
  raw_build_year: string | null;
  height_regime: string | null;
  apartment_count: number | null;
  assessment_year: number | null;
  raw_assessment_year: string | null;
  technical_expert: string | null;
  risk_category: string;
  seismic_risk_class: string | null;
  consolidation_status: string;
  previous_classifications: string | null;
  notes: string | null;
  lat: number | null;
  lng: number | null;
  geocode_confidence: string | null;
  geocode_status: string;
  manual_override: boolean;
  duplicate_group_key: string | null;
  updated_at: Date;
}

function mapBuildingRow(row: BuildingRow) {
  return {
    id: row.id,
    externalKey: row.external_key,
    registrationNumber: row.registration_number,
    rawAddress: row.raw_address,
    streetAddress: row.street_address,
    normalizedAddress: row.normalized_address,
    streetNumber: row.street_number,
    numberStart: row.number_start,
    numberEnd: row.number_end,
    buildingWing: row.building_wing,
    sector: row.sector,
    sectorNumber: row.sector_number,
    buildYear: row.build_year,
    rawBuildYear: row.raw_build_year,
    heightRegime: row.height_regime,
    apartmentCount: row.apartment_count,
    assessmentYear: row.assessment_year,
    rawAssessmentYear: row.raw_assessment_year,
    technicalExpert: row.technical_expert,
    riskCategory: row.risk_category,
    seismicRiskClass: row.seismic_risk_class,
    consolidationStatus: row.consolidation_status,
    previousClassifications: row.previous_classifications,
    notes: row.notes,
    lat: row.lat,
    lng: row.lng,
    geocodeConfidence: row.geocode_confidence !== null ? Number(row.geocode_confidence) : null,
    geocodeStatus: row.geocode_status,
    manualOverride: row.manual_override,
    duplicateGroupKey: row.duplicate_group_key,
    updatedAt: row.updated_at.toISOString()
  };
}

export function createBuildingsRouter(pool: pg.Pool, config: AppConfig): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const parsed = listBuildingsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid query parameters.' });
        return;
      }

      const { q, riskCategory, riskClass, sector, consolidationStatus, mapOnly, page, limit } =
        parsed.data;
      const where: string[] = [];
      const params: unknown[] = [];

      if (mapOnly) {
        params.push(config.geocodeConfidenceThreshold);
        where.push(
          `lat IS NOT NULL AND lng IS NOT NULL AND (geocode_status = 'confirmed' OR (geocode_status = 'auto_matched' AND geocode_confidence >= $${params.length}))`
        );
      }
      if (riskCategory) {
        params.push(riskCategory);
        where.push(`risk_category = $${params.length}`);
      }
      if (riskClass) {
        params.push(riskClass);
        where.push(`seismic_risk_class = $${params.length}`);
      }
      if (sector) {
        params.push(sector);
        where.push(`sector_number = $${params.length}`);
      }
      if (consolidationStatus) {
        params.push(consolidationStatus);
        where.push(`consolidation_status = $${params.length}`);
      }

      let orderBy = 'ORDER BY external_key ASC';
      if (q && q.length > 0) {
        const cleanQ = stripDiacriticsLower(q);
        params.push(`%${cleanQ}%`);
        const likeIdx = params.length;
        params.push(cleanQ);
        const simIdx = params.length;
        where.push(`(search_address LIKE $${likeIdx} OR similarity(search_address, $${simIdx}) > 0.25)`);
        orderBy = `ORDER BY similarity(search_address, $${simIdx}) DESC, external_key ASC`;
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const countRes = await pool.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM buildings ${whereSql}`,
        params
      );
      const total = Number(countRes.rows[0]?.total ?? 0);

      const offset = (page - 1) * limit;
      const listParams = [...params, limit, offset];
      const rowsRes = await pool.query<BuildingRow>(
        `SELECT id, external_key, registration_number, raw_address, street_address,
                normalized_address, street_number, number_start, number_end, building_wing,
                sector, sector_number, build_year, raw_build_year, height_regime,
                apartment_count, assessment_year, raw_assessment_year, technical_expert,
                risk_category, seismic_risk_class, consolidation_status,
                previous_classifications, notes, lat, lng, geocode_confidence,
                geocode_status, manual_override, duplicate_group_key, updated_at
         FROM buildings
         ${whereSql}
         ${orderBy}
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
      );

      res.status(200).json({
        page,
        limit,
        total,
        items: rowsRes.rows.map(mapBuildingRow)
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const idParsed = uuidParamSchema.safeParse(req.params.id);
      if (!idParsed.success) {
        res.status(400).json({ error: 'Invalid building id.' });
        return;
      }

      const buildingRes = await pool.query<BuildingRow>(
        `SELECT id, external_key, registration_number, raw_address, street_address,
                normalized_address, street_number, number_start, number_end, building_wing,
                sector, sector_number, build_year, raw_build_year, height_regime,
                apartment_count, assessment_year, raw_assessment_year, technical_expert,
                risk_category, seismic_risk_class, consolidation_status,
                previous_classifications, notes, lat, lng, geocode_confidence,
                geocode_status, manual_override, duplicate_group_key, updated_at
         FROM buildings WHERE id = $1`,
        [idParsed.data]
      );

      const row = buildingRes.rows[0];
      if (!row) {
        res.status(404).json({ error: 'Assessed building not found.' });
        return;
      }

      const photosRes = await pool.query<{
        id: string;
        file_path: string;
        caption: string | null;
        taken_at: Date | null;
        created_at: Date;
      }>(
        `SELECT id, file_path, caption, taken_at, created_at
         FROM building_photos WHERE building_id = $1 ORDER BY created_at DESC`,
        [row.id]
      );

      let duplicateGroup: Array<{ id: string; externalKey: string; normalizedAddress: string }> = [];
      if (row.duplicate_group_key) {
        const dupRes = await pool.query<{
          id: string;
          external_key: string;
          normalized_address: string;
        }>(
          `SELECT id, external_key, normalized_address
           FROM buildings
           WHERE duplicate_group_key = $1 AND id <> $2
           ORDER BY external_key ASC`,
          [row.duplicate_group_key, row.id]
        );
        duplicateGroup = dupRes.rows.map((d) => ({
          id: d.id,
          externalKey: d.external_key,
          normalizedAddress: d.normalized_address
        }));
      }

      res.status(200).json({
        building: mapBuildingRow(row),
        photos: photosRes.rows.map((p) => ({
          id: p.id,
          filePath: p.file_path,
          caption: p.caption,
          takenAt: p.taken_at ? p.taken_at.toISOString() : null,
          createdAt: p.created_at.toISOString()
        })),
        duplicateGroup
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
