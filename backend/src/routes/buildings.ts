import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import type pg from 'pg';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import { stripDiacriticsLower } from '../ingest/importAmccrs.js';
import { requireRole } from '../middleware/auth.js';
import { computeBuildingsStats } from './stats.js';

const listBuildingsQuerySchema = z
  .object({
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
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    limit: z.coerce.number().int().min(1).max(3000).default(50)
  })
  .refine((data) => data.mapOnly || data.limit <= 500, {
    message: 'limit cannot exceed 500 unless mapOnly=true',
    path: ['limit']
  });

const reviewQueueQuerySchema = z.object({
  filter: z.enum(['all', 'geocode', 'duplicate', 'reviewed']).default('all'),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25)
});

const patchGeocodeSchema = z.object({
  geocodeStatus: z.enum(['confirmed', 'rejected']),
  lat: z.number().min(44.33).max(44.55).nullable().optional(),
  lng: z.number().min(25.95).max(26.25).nullable().optional(),
  duplicateStatus: z.enum(['none', 'candidate', 'confirmed_distinct']).optional(),
  reviewNotes: z.string().trim().max(1000).nullable().optional()
});

const uploadCaptionSchema = z.object({
  caption: z.string().trim().max(300).optional()
});

const uuidParamSchema = z.string().uuid();

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PHOTO_BYTES,
    files: 1
  }
});

const handlePhotoUpload: RequestHandler = (req, res, next) => {
  photoUpload.single('photo')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Photo exceeds the maximum allowed size of 5 MB.' });
        return;
      }
      res.status(400).json({ error: `Invalid photo upload: ${err.message}` });
      return;
    }
    if (err instanceof Error) {
      res.status(400).json({ error: 'Invalid multipart upload payload.' });
      return;
    }
    next(err);
  });
};

function detectImageMagic(
  buf: Buffer
): { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  return null;
}

interface BuildingRow {
  id: string;
  external_key: string;
  registration_number: number | null;
  raw_address: string;
  street_address: string;
  normalized_address: string;
  normalized_street: string;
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
  duplicate_status: string;
  review_notes: string | null;
  reviewed_at: Date | null;
  updated_at: Date;
}

const BUILDING_COLUMNS = `
  id, external_key, registration_number, raw_address, street_address,
  normalized_address, normalized_street, street_number, number_start, number_end, building_wing,
  sector, sector_number, build_year, raw_build_year, height_regime,
  apartment_count, assessment_year, raw_assessment_year, technical_expert,
  risk_category, seismic_risk_class, consolidation_status,
  previous_classifications, notes, lat, lng, geocode_confidence,
  geocode_status, manual_override, duplicate_group_key, duplicate_status,
  review_notes, reviewed_at, updated_at
`;

const MAP_MARKER_COLUMNS = `
  id, external_key, normalized_address, sector, risk_category,
  lat, lng, geocode_confidence, geocode_status
`;

interface MapMarkerRow {
  id: string;
  external_key: string;
  normalized_address: string;
  sector: string;
  risk_category: string;
  lat: number | null;
  lng: number | null;
  geocode_confidence: string | null;
  geocode_status: string;
}

function mapMarkerRow(row: MapMarkerRow) {
  return {
    id: row.id,
    externalKey: row.external_key,
    normalizedAddress: row.normalized_address,
    sector: row.sector,
    riskCategory: row.risk_category,
    lat: row.lat,
    lng: row.lng,
    geocodeConfidence: row.geocode_confidence !== null ? Number(row.geocode_confidence) : null,
    geocodeStatus: row.geocode_status
  };
}

function mapBuildingRow(row: BuildingRow) {
  return {
    id: row.id,
    externalKey: row.external_key,
    registrationNumber: row.registration_number,
    rawAddress: row.raw_address,
    streetAddress: row.street_address,
    normalizedAddress: row.normalized_address,
    normalizedStreet: row.normalized_street,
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
    duplicateStatus: row.duplicate_status,
    reviewNotes: row.review_notes,
    reviewedAt: row.reviewed_at ? row.reviewed_at.toISOString() : null,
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
      if (mapOnly) {
        const markerRes = await pool.query<MapMarkerRow>(
          `SELECT ${MAP_MARKER_COLUMNS}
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
          items: markerRes.rows.map(mapMarkerRow)
        });
        return;
      }

      const rowsRes = await pool.query<BuildingRow>(
        `SELECT ${BUILDING_COLUMNS}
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

  // Registered before /:id so Express does not treat "stats" or "review-queue" as a UUID parameter
  router.get('/stats', async (_req, res, next) => {
    try {
      const stats = await computeBuildingsStats(pool, config);
      res.status(200).json(stats);
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/review-queue',
    requireRole(pool, config, 'curator', 'admin'),
    async (req, res, next) => {
      try {
        const parsed = reviewQueueQuerySchema.safeParse(req.query);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid review queue query parameters.' });
          return;
        }

        const { filter, q, page, limit } = parsed.data;
        const threshold = config.geocodeConfidenceThreshold;
        const geocodeCond = `(geocode_status IN ('pending', 'rejected') OR (geocode_status = 'auto_matched' AND (lat IS NULL OR lng IS NULL OR geocode_confidence IS NULL OR geocode_confidence < $1)))`;
        const dupCond = `duplicate_status = 'candidate'`;
        const reviewedCond = `(reviewed_at IS NOT NULL OR reviewed_by IS NOT NULL)`;

        const summaryRes = await pool.query<{
          geocode_pending: string;
          duplicate_candidates: string;
          total_pending: string;
          reviewed: string;
        }>(
          `SELECT
             COUNT(*) FILTER (WHERE ${geocodeCond}) AS geocode_pending,
             COUNT(*) FILTER (WHERE ${dupCond}) AS duplicate_candidates,
             COUNT(*) FILTER (WHERE ${geocodeCond} OR ${dupCond}) AS total_pending,
             COUNT(*) FILTER (WHERE ${reviewedCond}) AS reviewed
           FROM buildings`,
          [threshold]
        );

        const summary = {
          geocodePending: Number(summaryRes.rows[0]?.geocode_pending ?? 0),
          duplicateCandidates: Number(summaryRes.rows[0]?.duplicate_candidates ?? 0),
          totalPending: Number(summaryRes.rows[0]?.total_pending ?? 0),
          reviewed: Number(summaryRes.rows[0]?.reviewed ?? 0)
        };

        const filterParams: unknown[] =
          filter === 'duplicate' || filter === 'reviewed' ? [] : [threshold];
        const filterWhere =
          filter === 'geocode'
            ? geocodeCond
            : filter === 'duplicate'
              ? dupCond
              : filter === 'reviewed'
                ? reviewedCond
                : `(${geocodeCond} OR ${dupCond})`;
        const whereParts: string[] = [filterWhere];
        if (q && q.length > 0) {
          const rawPattern = `%${q}%`;
          filterParams.push(rawPattern);
          const rawIdx = filterParams.length;
          const cleanPattern = `%${stripDiacriticsLower(q)}%`;
          filterParams.push(cleanPattern);
          const cleanIdx = filterParams.length;
          whereParts.push(
            `(normalized_address ILIKE $${rawIdx} OR raw_address ILIKE $${rawIdx} OR normalized_street ILIKE $${rawIdx} OR external_key ILIKE $${rawIdx} OR search_address LIKE $${cleanIdx})`
          );
        }
        const whereSql = whereParts.join(' AND ');
        const orderBy =
          filter === 'reviewed'
            ? 'ORDER BY reviewed_at DESC NULLS LAST, updated_at DESC, external_key ASC'
            : "ORDER BY (duplicate_status = 'candidate') DESC, geocode_confidence ASC NULLS FIRST, external_key ASC";

        const countRes = await pool.query<{ total: string }>(
          `SELECT COUNT(*) AS total FROM buildings WHERE ${whereSql}`,
          filterParams
        );
        const total = Number(countRes.rows[0]?.total ?? 0);

        const offset = (page - 1) * limit;
        const rowsParams = [...filterParams, limit, offset];
        const limitIdx = rowsParams.length - 1;
        const offsetIdx = rowsParams.length;
        const rowsRes = await pool.query<BuildingRow>(
          `SELECT ${BUILDING_COLUMNS}
           FROM buildings
           WHERE ${whereSql}
           ${orderBy}
           LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
          rowsParams
        );

        const groupKeys = Array.from(
          new Set(
            rowsRes.rows
              .map((r) => r.duplicate_group_key)
              .filter((k): k is string => Boolean(k))
          )
        );
        const siblingsByGroup = new Map<
          string,
          Array<{ id: string; externalKey: string; normalizedAddress: string; geocodeStatus: string; geocodeConfidence: number | null }>
        >();
        if (groupKeys.length > 0) {
          const sibRes = await pool.query<{
            id: string;
            external_key: string;
            normalized_address: string;
            duplicate_group_key: string;
            geocode_status: string;
            geocode_confidence: string | null;
          }>(
            `SELECT id, external_key, normalized_address, duplicate_group_key, geocode_status, geocode_confidence
             FROM buildings
             WHERE duplicate_group_key = ANY($1)
             ORDER BY external_key ASC`,
            [groupKeys]
          );
          for (const s of sibRes.rows) {
            const list = siblingsByGroup.get(s.duplicate_group_key) ?? [];
            list.push({
              id: s.id,
              externalKey: s.external_key,
              normalizedAddress: s.normalized_address,
              geocodeStatus: s.geocode_status,
              geocodeConfidence: s.geocode_confidence !== null ? Number(s.geocode_confidence) : null
            });
            siblingsByGroup.set(s.duplicate_group_key, list);
          }
        }

        res.status(200).json({
          page,
          limit,
          total,
          summary,
          items: rowsRes.rows.map((row) => ({
            ...mapBuildingRow(row),
            duplicateGroup: row.duplicate_group_key
              ? (siblingsByGroup.get(row.duplicate_group_key) ?? []).filter((s) => s.id !== row.id)
              : []
          }))
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:id/geocode',
    requireRole(pool, config, 'curator', 'admin'),
    async (req, res, next) => {
      try {
        const idParsed = uuidParamSchema.safeParse(req.params.id);
        if (!idParsed.success) {
          res.status(400).json({ error: 'Invalid building id.' });
          return;
        }

        const bodyParsed = patchGeocodeSchema.safeParse(req.body);
        if (!bodyParsed.success) {
          res.status(400).json({
            error: 'Invalid geocode review payload.',
            details: bodyParsed.error.flatten().fieldErrors
          });
          return;
        }

        const existingRes = await pool.query<BuildingRow>(
          `SELECT ${BUILDING_COLUMNS} FROM buildings WHERE id = $1`,
          [idParsed.data]
        );
        const existing = existingRes.rows[0];
        if (!existing) {
          res.status(404).json({ error: 'Assessed building not found.' });
          return;
        }

        const { geocodeStatus, lat, lng, duplicateStatus, reviewNotes } = bodyParsed.data;
        const nextLat = lat !== undefined ? lat : existing.lat;
        const nextLng = lng !== undefined ? lng : existing.lng;

        if (geocodeStatus === 'confirmed' && (nextLat === null || nextLng === null)) {
          res.status(400).json({
            error: 'Latitude and longitude within Bucharest bounds are required to confirm coordinates.'
          });
          return;
        }

        const nextConfidence =
          geocodeStatus === 'confirmed' ? 1.0 : existing.geocode_confidence;
        const nextDupStatus = duplicateStatus ?? existing.duplicate_status;
        const nextNotes = reviewNotes !== undefined ? reviewNotes : existing.review_notes;

        const updatedRes = await pool.query<BuildingRow>(
          `UPDATE buildings
           SET geocode_status = $1,
               lat = $2,
               lng = $3,
               geocode_confidence = $4,
               duplicate_status = $5,
               review_notes = $6,
               manual_override = TRUE,
               reviewed_by = $7,
               reviewed_at = NOW(),
               updated_at = NOW()
           WHERE id = $8
           RETURNING ${BUILDING_COLUMNS}`,
          [
            geocodeStatus,
            nextLat,
            nextLng,
            nextConfidence,
            nextDupStatus,
            nextNotes,
            req.authUser!.id,
            idParsed.data
          ]
        );

        res.status(200).json({ building: mapBuildingRow(updatedRes.rows[0]!) });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/photos',
    requireRole(pool, config, 'curator', 'admin'),
    handlePhotoUpload,
    async (req, res, next) => {
      try {
        const idParsed = uuidParamSchema.safeParse(req.params.id);
        if (!idParsed.success) {
          res.status(400).json({ error: 'Invalid building id.' });
          return;
        }

        const buildingCheck = await pool.query<{ id: string }>(
          'SELECT id FROM buildings WHERE id = $1',
          [idParsed.data]
        );
        if (!buildingCheck.rows[0]) {
          res.status(404).json({ error: 'Assessed building not found.' });
          return;
        }

        if (!req.file || req.file.buffer.length === 0) {
          res.status(400).json({ error: 'A photo file is required in the "photo" field.' });
          return;
        }

        const magic = detectImageMagic(req.file.buffer);
        if (!magic) {
          res.status(400).json({
            error: 'Unsupported image format. Only valid JPEG, PNG, or WebP files are accepted.'
          });
          return;
        }

        const captionParsed = uploadCaptionSchema.safeParse(req.body ?? {});
        if (!captionParsed.success) {
          res.status(400).json({ error: 'Invalid photo caption.' });
          return;
        }

        const filename = `${randomUUID()}.${magic.ext}`;
        const uploadsRoot = path.resolve(config.uploadsDir);
        await fs.mkdir(uploadsRoot, { recursive: true });
        await fs.writeFile(path.join(uploadsRoot, filename), req.file.buffer);

        const publicUrl = `/uploads/${filename}`;
        const insertRes = await pool.query<{
          id: string;
          file_path: string;
          caption: string | null;
          mime_type: string;
          file_size_bytes: number;
          taken_at: Date | null;
          created_at: Date;
        }>(
          `INSERT INTO building_photos (
             building_id, uploaded_by, file_path, caption, mime_type, file_size_bytes
           ) VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id, file_path, caption, mime_type, file_size_bytes, taken_at, created_at`,
          [
            idParsed.data,
            req.authUser!.id,
            publicUrl,
            captionParsed.data.caption || null,
            magic.mimeType,
            req.file.size
          ]
        );

        const p = insertRes.rows[0]!;
        res.status(201).json({
          photo: {
            id: p.id,
            url: p.file_path,
            filePath: p.file_path,
            caption: p.caption,
            mimeType: p.mime_type,
            fileSizeBytes: p.file_size_bytes,
            takenAt: p.taken_at ? p.taken_at.toISOString() : null,
            createdAt: p.created_at.toISOString()
          }
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/:id/photos/:photoId',
    requireRole(pool, config, 'curator', 'admin'),
    async (req, res, next) => {
      try {
        const buildingIdParsed = uuidParamSchema.safeParse(req.params.id);
        const photoIdParsed = uuidParamSchema.safeParse(req.params.photoId);
        if (!buildingIdParsed.success || !photoIdParsed.success) {
          res.status(400).json({ error: 'Invalid building or photo id.' });
          return;
        }

        const deletedRes = await pool.query<{ id: string; file_path: string }>(
          `DELETE FROM building_photos
           WHERE id = $1 AND building_id = $2
           RETURNING id, file_path`,
          [photoIdParsed.data, buildingIdParsed.data]
        );
        const deleted = deletedRes.rows[0];
        if (!deleted) {
          res.status(404).json({ error: 'Building photo not found.' });
          return;
        }

        const uploadsRoot = path.resolve(config.uploadsDir);
        const filename = path.basename(deleted.file_path);
        const candidatePath = path.resolve(uploadsRoot, filename);
        if (candidatePath.startsWith(uploadsRoot + path.sep)) {
          await fs.unlink(candidatePath).catch((unlinkErr: NodeJS.ErrnoException) => {
            if (unlinkErr.code !== 'ENOENT') {
              throw unlinkErr;
            }
          });
        }

        res.status(200).json({ deleted: true, id: deleted.id });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/:id', async (req, res, next) => {
    try {
      const idParsed = uuidParamSchema.safeParse(req.params.id);
      if (!idParsed.success) {
        res.status(400).json({ error: 'Invalid building id.' });
        return;
      }

      const buildingRes = await pool.query<BuildingRow>(
        `SELECT ${BUILDING_COLUMNS} FROM buildings WHERE id = $1`,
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
        mime_type: string;
        file_size_bytes: number;
        taken_at: Date | null;
        created_at: Date;
      }>(
        `SELECT id, file_path, caption, mime_type, file_size_bytes, taken_at, created_at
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
          url: p.file_path,
          filePath: p.file_path,
          caption: p.caption,
          mimeType: p.mime_type,
          fileSizeBytes: p.file_size_bytes,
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
