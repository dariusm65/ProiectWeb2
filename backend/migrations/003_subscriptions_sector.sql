-- 003_subscriptions_sector.sql
-- Add preferred_sector to subscriptions for persistent alert preferences (DS-p39-003).

ALTER TABLE subscriptions
  ADD COLUMN IF NOT EXISTS preferred_sector TEXT NOT NULL DEFAULT 'all'
  CHECK (preferred_sector IN ('all', '1', '2', '3', '4', '5', '6'));
