-- 007_backfill_seismic_sequences.sql
-- Idempotently links unlinked seismic events chronologically into aftershock sequences
-- using the same 6-hour / 50 km haversine root-matching rule as ingestSeismicEvent (D-010, D-014).

DO $$
DECLARE
  ev RECORD;
  matched_root_id UUID;
BEGIN
  FOR ev IN
    SELECT id, occurred_at, lat, lng
    FROM seismic_events
    WHERE parent_event_id IS NULL
    ORDER BY occurred_at ASC, id ASC
  LOOP
    SELECT candidate.id
      INTO matched_root_id
      FROM seismic_events AS candidate
     WHERE candidate.parent_event_id IS NULL
       AND candidate.id <> ev.id
       AND candidate.occurred_at >= ev.occurred_at - INTERVAL '6 hours'
       AND candidate.occurred_at <= ev.occurred_at
       AND (
         6371.0 * acos(
           LEAST(
             1.0,
             GREATEST(
               -1.0,
               cos(radians(candidate.lat)) * cos(radians(ev.lat)) * cos(radians(ev.lng - candidate.lng))
               + sin(radians(candidate.lat)) * sin(radians(ev.lat))
             )
           )
         )
       ) <= 50.0
     ORDER BY candidate.occurred_at DESC, candidate.id ASC
     LIMIT 1;

    IF matched_root_id IS NOT NULL THEN
      UPDATE seismic_events
         SET parent_event_id = matched_root_id
       WHERE id = ev.id
         AND parent_event_id IS NULL;
    END IF;
  END LOOP;
END $$;
