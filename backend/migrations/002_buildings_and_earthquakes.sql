-- 002_buildings_and_earthquakes.sql
-- Bucharest Slice 1 domain schema: AMCCRS assessed buildings, building photos,
-- INFP seismic events with aftershock grouping, felt reports, subscriptions, and alert deliveries.
-- Leaves 001_initial_schema.sql untouched (PATTERN-001).

DROP TABLE IF EXISTS felt_reports CASCADE;
DROP TABLE IF EXISTS alert_deliveries CASCADE;
DROP TABLE IF EXISTS alert_subscriptions CASCADE;
DROP TABLE IF EXISTS earthquakes CASCADE;
DROP TABLE IF EXISTS buildings CASCADE;

-- 1. Bucharest AMCCRS assessed buildings registry (D-009, D-013, D-015, C-006)
CREATE TABLE buildings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_key TEXT NOT NULL UNIQUE,
  registration_number INTEGER,
  raw_address TEXT NOT NULL,
  street_address TEXT NOT NULL,
  normalized_address TEXT NOT NULL,
  search_address TEXT NOT NULL,
  normalized_street TEXT NOT NULL,
  street_number TEXT,
  number_start INTEGER,
  number_end INTEGER,
  building_wing TEXT,
  sector TEXT NOT NULL CHECK (sector IN ('Sector 1', 'Sector 2', 'Sector 3', 'Sector 4', 'Sector 5', 'Sector 6')),
  sector_number SMALLINT NOT NULL CHECK (sector_number BETWEEN 1 AND 6),
  build_year INTEGER CHECK (build_year IS NULL OR (build_year >= 1700 AND build_year <= 2100)),
  raw_build_year TEXT,
  height_regime TEXT,
  apartment_count INTEGER CHECK (apartment_count IS NULL OR apartment_count >= 0),
  raw_apartment_count TEXT,
  assessment_year INTEGER CHECK (assessment_year IS NULL OR (assessment_year >= 1800 AND assessment_year <= 2100)),
  raw_assessment_year TEXT,
  technical_expert TEXT,
  risk_category TEXT NOT NULL CHECK (
    risk_category IN ('RsI', 'RsII', 'RsIII', 'RsIV', 'urgency', 'consolidated', 'uncategorized')
  ),
  seismic_risk_class TEXT CHECK (
    seismic_risk_class IS NULL OR seismic_risk_class IN ('RsI', 'RsII', 'RsIII', 'RsIV')
  ),
  consolidation_status TEXT NOT NULL DEFAULT 'not_consolidated' CHECK (
    consolidation_status IN ('consolidated', 'in_progress', 'not_consolidated')
  ),
  previous_classifications TEXT,
  notes TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  geocode_confidence NUMERIC(4, 3) CHECK (
    geocode_confidence IS NULL OR (geocode_confidence >= 0 AND geocode_confidence <= 1)
  ),
  geocode_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    geocode_status IN ('pending', 'auto_matched', 'confirmed', 'rejected')
  ),
  manual_override BOOLEAN NOT NULL DEFAULT FALSE,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  duplicate_group_key TEXT,
  raw_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_buildings_search_address_trgm ON buildings USING GIN (search_address gin_trgm_ops);
CREATE INDEX idx_buildings_risk_category ON buildings(risk_category);
CREATE INDEX idx_buildings_seismic_risk_class ON buildings(seismic_risk_class);
CREATE INDEX idx_buildings_sector_number ON buildings(sector_number);
CREATE INDEX idx_buildings_public_map_gate ON buildings(geocode_status, geocode_confidence);
CREATE INDEX idx_buildings_duplicate_group ON buildings(duplicate_group_key);
CREATE INDEX idx_buildings_street_range ON buildings(normalized_street, sector_number, number_start, number_end);

-- 2. Assessed building photos uploaded by curators/admins (D-012)
CREATE TABLE building_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  building_id UUID NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  file_path TEXT NOT NULL,
  caption TEXT,
  taken_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_building_photos_building_id ON building_photos(building_id);

-- 3. INFP seismic events catalog with aftershock grouping (D-010, D-014, C-003)
CREATE TABLE seismic_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id TEXT NOT NULL UNIQUE,
  occurred_at TIMESTAMPTZ NOT NULL,
  magnitude NUMERIC(3, 1) NOT NULL,
  magnitude_type TEXT NOT NULL DEFAULT 'ML',
  depth_km DOUBLE PRECISION NOT NULL CHECK (depth_km >= 0),
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  region TEXT,
  distance_to_bucharest_km DOUBLE PRECISION NOT NULL CHECK (distance_to_bucharest_km >= 0),
  estimated_intensity_bucharest NUMERIC(3, 1),
  felt_in_bucharest BOOLEAN NOT NULL DEFAULT FALSE,
  parent_event_id UUID REFERENCES seismic_events(id) ON DELETE SET NULL,
  alert_sent_at TIMESTAMPTZ,
  raw_payload JSONB,
  ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_seismic_events_occurred_at ON seismic_events(occurred_at DESC);
CREATE INDEX idx_seismic_events_magnitude ON seismic_events(magnitude DESC);
CREATE INDEX idx_seismic_events_parent_event_id ON seismic_events(parent_event_id);

-- 4. Citizen felt intensity reports ("am simtit", MUST-06)
CREATE TABLE felt_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seismic_event_id UUID NOT NULL REFERENCES seismic_events(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  intensity SMALLINT NOT NULL CHECK (intensity BETWEEN 1 AND 10),
  approx_lat DOUBLE PRECISION NOT NULL CHECK (approx_lat BETWEEN -90 AND 90),
  approx_lng DOUBLE PRECISION NOT NULL CHECK (approx_lng BETWEEN -180 AND 180),
  sector TEXT,
  notes TEXT,
  reporter_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_felt_reports_seismic_event_id ON felt_reports(seismic_event_id);

-- 5. Subscriber seismic event alert preferences (D-010, MUST-04)
CREATE TABLE subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  min_magnitude NUMERIC(3, 1) NOT NULL DEFAULT 5.0,
  notify_felt_in_bucharest BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  verified_at TIMESTAMPTZ,
  unsubscribe_token_hash TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, email)
);

-- 6. Deduplicated aftershock alert deliveries (D-010, D-014, TECH-03, TWIST-02)
CREATE TABLE alert_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seismic_event_id UUID NOT NULL REFERENCES seismic_events(id) ON DELETE CASCADE,
  sequence_root_event_id UUID REFERENCES seismic_events(id) ON DELETE SET NULL,
  subscription_id UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
  recipient_email TEXT NOT NULL,
  delivery_reason TEXT NOT NULL
    CHECK (delivery_reason IN ('initial_threshold', 'felt_in_bucharest', 'aftershock_escalation')),
  status TEXT NOT NULL CHECK (status IN ('queued', 'sent', 'suppressed', 'failed')),
  sent_at TIMESTAMPTZ,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (seismic_event_id, subscription_id)
);

CREATE INDEX idx_alert_deliveries_sequence_root ON alert_deliveries(sequence_root_event_id);
