-- 001_initial_schema.sql
-- Initial PostgreSQL 16 schema for P39 (Sibiu seismic risk & real-time seismic events).
-- Raw SQL migrations applied sequentially on startup (D-001, D-002, D-004, D-005).

CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Users & live-DB RBAC roles (D-002)
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('visitor', 'subscriber', 'curator', 'admin')),
  email_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Cookie-backed opaque sessions (stores SHA-256 token_hash only, never raw cookie token)
CREATE TABLE sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  ip_address TEXT,
  user_agent TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);

-- 3. Persistent PostgreSQL-backed authentication rate limits (D-002)
CREATE TABLE auth_rate_limits (
  key TEXT PRIMARY KEY,
  attempt_count INTEGER NOT NULL DEFAULT 1 CHECK (attempt_count >= 0),
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  blocked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_auth_rate_limits_window_start ON auth_rate_limits(window_start);

-- 4. Nominatim geocoding cache bounded to Sibiu (D-004, C-004)
CREATE TABLE geocode_cache (
  normalized_query TEXT PRIMARY KEY,
  raw_response JSONB NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  confidence NUMERIC(4, 3) CHECK (confidence >= 0 AND confidence <= 1),
  provider TEXT NOT NULL DEFAULT 'nominatim',
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Sibiu assessed buildings registry (D-004, C-002, MUST-01, TECH-01, TWIST-01)
CREATE TABLE buildings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_key TEXT NOT NULL UNIQUE,
  raw_address TEXT NOT NULL,
  normalized_address TEXT NOT NULL,
  search_address TEXT NOT NULL,
  street_name TEXT,
  street_number TEXT,
  building_wing TEXT,
  neighborhood TEXT,
  seismic_risk_class TEXT NOT NULL CHECK (seismic_risk_class IN ('RsI', 'RsII', 'RsIII', 'RsIV')),
  assessment_year INTEGER CHECK (assessment_year IS NULL OR (assessment_year >= 1800 AND assessment_year <= 2100)),
  consolidation_status TEXT NOT NULL DEFAULT 'not_consolidated'
    CHECK (consolidation_status IN ('consolidated', 'in_progress', 'not_consolidated')),
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  geocode_confidence NUMERIC(4, 3) CHECK (geocode_confidence IS NULL OR (geocode_confidence >= 0 AND geocode_confidence <= 1)),
  geocode_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (geocode_status IN ('pending', 'auto_accepted', 'needs_review', 'confirmed', 'rejected')),
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  source_dataset_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_buildings_search_address_trgm ON buildings USING GIN (search_address gin_trgm_ops);
CREATE INDEX idx_buildings_seismic_risk_class ON buildings(seismic_risk_class);
CREATE INDEX idx_buildings_public_map_gate ON buildings(geocode_status, geocode_confidence);

-- 6. INFP seismic events catalog (D-005, C-003, MUST-03, TECH-02)
CREATE TABLE earthquakes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_event_id TEXT NOT NULL UNIQUE,
  occurred_at TIMESTAMPTZ NOT NULL,
  epicenter_lat DOUBLE PRECISION NOT NULL CHECK (epicenter_lat BETWEEN -90 AND 90),
  epicenter_lng DOUBLE PRECISION NOT NULL CHECK (epicenter_lng BETWEEN -180 AND 180),
  focal_depth_km DOUBLE PRECISION NOT NULL CHECK (focal_depth_km >= 0),
  magnitude NUMERIC(3, 1) NOT NULL,
  magnitude_type TEXT NOT NULL DEFAULT 'ML',
  seismic_source TEXT,
  distance_to_sibiu_km DOUBLE PRECISION NOT NULL CHECK (distance_to_sibiu_km >= 0),
  estimated_sibiu_intensity NUMERIC(3, 1),
  raw_payload JSONB,
  ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_earthquakes_occurred_at ON earthquakes(occurred_at DESC);
CREATE INDEX idx_earthquakes_magnitude ON earthquakes(magnitude DESC);

-- 7. Subscriber seismic event alert preferences (D-005, MUST-04)
CREATE TABLE alert_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  min_magnitude NUMERIC(3, 1) NOT NULL DEFAULT 5.0,
  notify_felt_in_sibiu BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  verified_at TIMESTAMPTZ,
  unsubscribe_token_hash TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, email)
);

-- 8. Deduplicated aftershock alert deliveries (D-005, TECH-03, TWIST-02)
CREATE TABLE alert_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  earthquake_id UUID NOT NULL REFERENCES earthquakes(id) ON DELETE CASCADE,
  sequence_root_earthquake_id UUID REFERENCES earthquakes(id) ON DELETE SET NULL,
  subscription_id UUID REFERENCES alert_subscriptions(id) ON DELETE SET NULL,
  recipient_email TEXT NOT NULL,
  delivery_reason TEXT NOT NULL
    CHECK (delivery_reason IN ('initial_threshold', 'felt_in_sibiu', 'aftershock_escalation')),
  status TEXT NOT NULL CHECK (status IN ('queued', 'sent', 'suppressed', 'failed')),
  sent_at TIMESTAMPTZ,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (earthquake_id, subscription_id)
);

CREATE INDEX idx_alert_deliveries_sequence_root ON alert_deliveries(sequence_root_earthquake_id);

-- 9. Citizen felt intensity reports ("am simțit", MUST-06)
CREATE TABLE felt_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  earthquake_id UUID NOT NULL REFERENCES earthquakes(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  intensity SMALLINT NOT NULL CHECK (intensity BETWEEN 1 AND 10),
  approx_lat DOUBLE PRECISION NOT NULL CHECK (approx_lat BETWEEN -90 AND 90),
  approx_lng DOUBLE PRECISION NOT NULL CHECK (approx_lng BETWEEN -180 AND 180),
  neighborhood TEXT,
  notes TEXT,
  reporter_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_felt_reports_earthquake_id ON felt_reports(earthquake_id);
