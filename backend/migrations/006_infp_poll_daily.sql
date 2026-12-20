-- 006_infp_poll_daily.sql
-- Persistent daily INFP poller telemetry for feed health and 14-day continuity tracking (DOD-02).

CREATE TABLE IF NOT EXISTS infp_poll_daily (
  poll_date DATE PRIMARY KEY,
  first_poll_at TIMESTAMPTZ NOT NULL,
  last_poll_at TIMESTAMPTZ NOT NULL,
  success_count INTEGER NOT NULL DEFAULT 0 CHECK (success_count >= 0),
  error_count INTEGER NOT NULL DEFAULT 0 CHECK (error_count >= 0),
  last_status TEXT NOT NULL CHECK (last_status IN ('ok', 'error')),
  last_polled_count INTEGER NOT NULL DEFAULT 0 CHECK (last_polled_count >= 0),
  last_inserted_count INTEGER NOT NULL DEFAULT 0 CHECK (last_inserted_count >= 0),
  last_error TEXT
);
