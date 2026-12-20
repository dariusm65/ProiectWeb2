import { Router } from 'express';
import type pg from 'pg';
import type { AppConfig } from '../config.js';

export interface SectorRiskCounts {
  RsI: number;
  RsII: number;
  RsIII: number;
  RsIV: number;
  urgency: number;
  consolidated: number;
  uncategorized: number;
}

export interface SectorStatsRow {
  sector: string;
  sectorNumber: number | null;
  total: number;
  highRisk: number;
  consolidated: number;
  visibleOnMap: number;
  byRiskCategory: SectorRiskCounts;
}

export interface ConsolidationYearRow {
  year: number;
  count: number;
}

export interface BuildingStatsResponse {
  totalBuildings: number;
  geocodedCount: number;
  pendingManualReview: number;
  lastUpdatedAt: string | null;
  byRiskCategory: Record<string, number>;
  bySector: Record<string, number>;
  sectorBreakdown: SectorStatsRow[];
  byConsolidationStatus: Record<string, number>;
  geocoding: {
    threshold: number;
    visibleOnMap: number;
    geocodedCount: number;
    confirmed: number;
    autoMatched: number;
    pending: number;
    rejected: number;
    geocodePendingReview: number;
    duplicateCandidates: number;
    pendingManualReview: number;
    coveragePercent: number;
  };
  consolidationByYear: ConsolidationYearRow[];
  hasConsolidationYears: boolean;
  consolidationYearNote: string;
}

const CANONICAL_SECTORS: ReadonlyArray<{ sector: string; sectorNumber: number }> = [
  { sector: 'Sector 1', sectorNumber: 1 },
  { sector: 'Sector 2', sectorNumber: 2 },
  { sector: 'Sector 3', sectorNumber: 3 },
  { sector: 'Sector 4', sectorNumber: 4 },
  { sector: 'Sector 5', sectorNumber: 5 },
  { sector: 'Sector 6', sectorNumber: 6 }
];

const CONSOLIDATION_YEAR_NOTE =
  'Registrul oficial AMCCRS nu conține o coloană structurată cu anul finalizării consolidării pentru toate imobilele consolidate; evoluția anuală nu poate fi calculată exact din datele disponibile.';

export async function computeBuildingsStats(
  pool: pg.Pool,
  config: AppConfig
): Promise<BuildingStatsResponse> {
  const threshold = config.geocodeConfidenceThreshold;

  const [riskRes, sectorRes, consolidationRes, geocodeRes] = await Promise.all([
    pool.query<{ risk_category: string; count: string }>(
      'SELECT risk_category, COUNT(*) AS count FROM buildings GROUP BY risk_category ORDER BY risk_category ASC'
    ),
    pool.query<{
      sector: string;
      sector_number: number | null;
      total: string;
      rs1: string;
      rs2: string;
      rs3: string;
      rs4: string;
      urgency: string;
      consolidated: string;
      uncategorized: string;
      high_risk: string;
      visible_on_map: string;
    }>(
      `SELECT
         COALESCE(NULLIF(TRIM(sector), ''), 'Necunoscut') AS sector,
         sector_number,
         COUNT(*) AS total,
         COUNT(*) FILTER (WHERE risk_category = 'RsI') AS rs1,
         COUNT(*) FILTER (WHERE risk_category = 'RsII') AS rs2,
         COUNT(*) FILTER (WHERE risk_category = 'RsIII') AS rs3,
         COUNT(*) FILTER (WHERE risk_category = 'RsIV') AS rs4,
         COUNT(*) FILTER (WHERE risk_category = 'urgency') AS urgency,
         COUNT(*) FILTER (WHERE risk_category = 'consolidated' OR consolidation_status = 'consolidated') AS consolidated,
         COUNT(*) FILTER (WHERE risk_category = 'uncategorized') AS uncategorized,
         COUNT(*) FILTER (WHERE risk_category IN ('RsI', 'RsII')) AS high_risk,
         COUNT(*) FILTER (
           WHERE lat IS NOT NULL AND lng IS NOT NULL
             AND (geocode_status = 'confirmed' OR (geocode_status = 'auto_matched' AND geocode_confidence >= $1))
         ) AS visible_on_map
       FROM buildings
       GROUP BY COALESCE(NULLIF(TRIM(sector), ''), 'Necunoscut'), sector_number
       ORDER BY sector_number ASC NULLS LAST, sector ASC`,
      [threshold]
    ),
    pool.query<{ consolidation_status: string; count: string }>(
      'SELECT consolidation_status, COUNT(*) AS count FROM buildings GROUP BY consolidation_status ORDER BY consolidation_status ASC'
    ),
    pool.query<{
      total: string;
      geocoded_count: string;
      visible_on_map: string;
      confirmed: string;
      auto_matched: string;
      pending: string;
      rejected: string;
      geocode_pending_review: string;
      duplicate_candidates: string;
      pending_manual_review: string;
      last_updated_at: Date | null;
    }>(
      `SELECT
         COUNT(*) AS total,
         COUNT(*) FILTER (WHERE lat IS NOT NULL AND lng IS NOT NULL) AS geocoded_count,
         COUNT(*) FILTER (
           WHERE lat IS NOT NULL AND lng IS NOT NULL
             AND (geocode_status = 'confirmed' OR (geocode_status = 'auto_matched' AND geocode_confidence >= $1))
         ) AS visible_on_map,
         COUNT(*) FILTER (WHERE geocode_status = 'confirmed') AS confirmed,
         COUNT(*) FILTER (WHERE geocode_status = 'auto_matched') AS auto_matched,
         COUNT(*) FILTER (WHERE geocode_status = 'pending') AS pending,
         COUNT(*) FILTER (WHERE geocode_status = 'rejected') AS rejected,
         COUNT(*) FILTER (
           WHERE geocode_status IN ('pending', 'rejected')
             OR (geocode_status = 'auto_matched' AND (lat IS NULL OR lng IS NULL OR geocode_confidence IS NULL OR geocode_confidence < $1))
         ) AS geocode_pending_review,
         COUNT(*) FILTER (WHERE duplicate_status = 'candidate') AS duplicate_candidates,
         COUNT(*) FILTER (
           WHERE geocode_status IN ('pending', 'rejected')
             OR (geocode_status = 'auto_matched' AND (lat IS NULL OR lng IS NULL OR geocode_confidence IS NULL OR geocode_confidence < $1))
             OR duplicate_status = 'candidate'
         ) AS pending_manual_review,
         MAX(updated_at) AS last_updated_at
       FROM buildings`,
      [threshold]
    )
  ]);

  const byRiskCategory: Record<string, number> = {
    RsI: 0,
    RsII: 0,
    RsIII: 0,
    RsIV: 0,
    urgency: 0,
    consolidated: 0,
    uncategorized: 0
  };
  for (const row of riskRes.rows) {
    byRiskCategory[row.risk_category] = Number(row.count);
  }

  const byConsolidationStatus: Record<string, number> = {
    consolidated: 0,
    in_progress: 0,
    not_consolidated: 0
  };
  for (const row of consolidationRes.rows) {
    byConsolidationStatus[row.consolidation_status] = Number(row.count);
  }

  const sectorMap = new Map<string, SectorStatsRow>();
  for (const canonical of CANONICAL_SECTORS) {
    sectorMap.set(canonical.sector, {
      sector: canonical.sector,
      sectorNumber: canonical.sectorNumber,
      total: 0,
      highRisk: 0,
      consolidated: 0,
      visibleOnMap: 0,
      byRiskCategory: {
        RsI: 0,
        RsII: 0,
        RsIII: 0,
        RsIV: 0,
        urgency: 0,
        consolidated: 0,
        uncategorized: 0
      }
    });
  }

  const extraSectors: SectorStatsRow[] = [];
  for (const row of sectorRes.rows) {
    const parsed: SectorStatsRow = {
      sector: row.sector,
      sectorNumber: row.sector_number !== null ? Number(row.sector_number) : null,
      total: Number(row.total),
      highRisk: Number(row.high_risk),
      consolidated: Number(row.consolidated),
      visibleOnMap: Number(row.visible_on_map),
      byRiskCategory: {
        RsI: Number(row.rs1),
        RsII: Number(row.rs2),
        RsIII: Number(row.rs3),
        RsIV: Number(row.rs4),
        urgency: Number(row.urgency),
        consolidated: Number(row.consolidated),
        uncategorized: Number(row.uncategorized)
      }
    };
    if (sectorMap.has(row.sector)) {
      sectorMap.set(row.sector, parsed);
    } else if (parsed.total > 0) {
      extraSectors.push(parsed);
    }
  }

  const sectorBreakdown = [...CANONICAL_SECTORS.map((c) => sectorMap.get(c.sector)!), ...extraSectors];
  const bySector: Record<string, number> = Object.fromEntries(
    sectorBreakdown.map((s) => [s.sector, s.total])
  );

  const geoRow = geocodeRes.rows[0];
  const totalBuildings = Number(geoRow?.total ?? 0);
  const geocodedCount = Number(geoRow?.geocoded_count ?? 0);
  const visibleOnMap = Number(geoRow?.visible_on_map ?? 0);
  const geocodePendingReview = Number(geoRow?.geocode_pending_review ?? 0);
  const duplicateCandidates = Number(geoRow?.duplicate_candidates ?? 0);
  const pendingManualReview = Number(geoRow?.pending_manual_review ?? 0);

  return {
    totalBuildings,
    geocodedCount,
    pendingManualReview,
    lastUpdatedAt: geoRow?.last_updated_at ? geoRow.last_updated_at.toISOString() : null,
    byRiskCategory,
    bySector,
    sectorBreakdown,
    byConsolidationStatus,
    geocoding: {
      threshold,
      visibleOnMap,
      geocodedCount,
      confirmed: Number(geoRow?.confirmed ?? 0),
      autoMatched: Number(geoRow?.auto_matched ?? 0),
      pending: Number(geoRow?.pending ?? 0),
      rejected: Number(geoRow?.rejected ?? 0),
      geocodePendingReview,
      duplicateCandidates,
      pendingManualReview,
      coveragePercent:
        totalBuildings > 0 ? Number(((visibleOnMap / totalBuildings) * 100).toFixed(2)) : 0
    },
    consolidationByYear: [],
    hasConsolidationYears: false,
    consolidationYearNote: CONSOLIDATION_YEAR_NOTE
  };
}

export function createStatsRouter(pool: pg.Pool, config: AppConfig): Router {
  const router = Router();

  router.get('/summary', async (_req, res, next) => {
    try {
      const stats = await computeBuildingsStats(pool, config);
      res.status(200).json(stats);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
