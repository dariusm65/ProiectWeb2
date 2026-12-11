import { Router } from 'express';
import type pg from 'pg';
import type { AppConfig } from '../config.js';

export function createStatsRouter(pool: pg.Pool, config: AppConfig): Router {
  const router = Router();

  router.get('/summary', async (_req, res, next) => {
    try {
      const [riskRes, sectorRes, consolidationRes, geocodeRes] = await Promise.all([
        pool.query<{ risk_category: string; count: string }>(
          'SELECT risk_category, COUNT(*) AS count FROM buildings GROUP BY risk_category ORDER BY risk_category ASC'
        ),
        pool.query<{ sector: string; count: string }>(
          'SELECT sector, COUNT(*) AS count FROM buildings GROUP BY sector ORDER BY sector ASC'
        ),
        pool.query<{ consolidation_status: string; count: string }>(
          'SELECT consolidation_status, COUNT(*) AS count FROM buildings GROUP BY consolidation_status ORDER BY consolidation_status ASC'
        ),
        pool.query<{
          total: string;
          visible_on_map: string;
          confirmed: string;
          auto_matched: string;
          pending: string;
          rejected: string;
        }>(
          `SELECT
             COUNT(*) AS total,
             COUNT(*) FILTER (
               WHERE lat IS NOT NULL AND lng IS NOT NULL
                 AND (geocode_status = 'confirmed' OR (geocode_status = 'auto_matched' AND geocode_confidence >= $1))
             ) AS visible_on_map,
             COUNT(*) FILTER (WHERE geocode_status = 'confirmed') AS confirmed,
             COUNT(*) FILTER (WHERE geocode_status = 'auto_matched') AS auto_matched,
             COUNT(*) FILTER (WHERE geocode_status = 'pending') AS pending,
             COUNT(*) FILTER (WHERE geocode_status = 'rejected') AS rejected
           FROM buildings`,
          [config.geocodeConfidenceThreshold]
        )
      ]);

      const geoRow = geocodeRes.rows[0];
      const totalBuildings = Number(geoRow?.total ?? 0);
      const visibleOnMap = Number(geoRow?.visible_on_map ?? 0);

      res.status(200).json({
        totalBuildings,
        byRiskCategory: Object.fromEntries(riskRes.rows.map((r) => [r.risk_category, Number(r.count)])),
        bySector: Object.fromEntries(sectorRes.rows.map((r) => [r.sector, Number(r.count)])),
        byConsolidationStatus: Object.fromEntries(
          consolidationRes.rows.map((r) => [r.consolidation_status, Number(r.count)])
        ),
        geocoding: {
          threshold: config.geocodeConfidenceThreshold,
          visibleOnMap,
          confirmed: Number(geoRow?.confirmed ?? 0),
          autoMatched: Number(geoRow?.auto_matched ?? 0),
          pending: Number(geoRow?.pending ?? 0),
          rejected: Number(geoRow?.rejected ?? 0),
          coveragePercent:
            totalBuildings > 0 ? Number(((visibleOnMap / totalBuildings) * 100).toFixed(2)) : 0
        }
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
