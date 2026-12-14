-- 004_slice2_indexes_and_constraints.sql
-- Performance indexes and atomic deduplication constraint for Slice 2.

CREATE UNIQUE INDEX IF NOT EXISTS idx_felt_reports_event_reporter
  ON felt_reports(seismic_event_id, reporter_hash)
  WHERE reporter_hash IS NOT NULL;

DROP INDEX IF EXISTS idx_felt_reports_seismic_event_id;
CREATE INDEX IF NOT EXISTS idx_felt_reports_event_created
  ON felt_reports(seismic_event_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_subscriptions_active
  ON subscriptions(id)
  WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_seismic_events_felt_occurred
  ON seismic_events(occurred_at DESC)
  WHERE felt_in_bucharest = TRUE;
