-- 005_curator_and_photos.sql
-- Slice 3: Curator duplicate resolution status, review notes, review-queue index,
-- and building photo MIME/size metadata.

ALTER TABLE buildings
  ADD COLUMN IF NOT EXISTS duplicate_status TEXT NOT NULL DEFAULT 'none'
    CHECK (duplicate_status IN ('none', 'candidate', 'confirmed_distinct')),
  ADD COLUMN IF NOT EXISTS review_notes TEXT;

UPDATE buildings
SET duplicate_status = 'candidate'
WHERE duplicate_group_key IS NOT NULL
  AND duplicate_status = 'none';

CREATE INDEX IF NOT EXISTS idx_buildings_review_queue
  ON buildings(geocode_status, geocode_confidence, duplicate_status)
  WHERE geocode_status IN ('pending', 'auto_matched', 'rejected')
     OR duplicate_status = 'candidate';

ALTER TABLE building_photos
  ADD COLUMN IF NOT EXISTS mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  ADD COLUMN IF NOT EXISTS file_size_bytes INTEGER NOT NULL DEFAULT 1
    CHECK (file_size_bytes > 0);
