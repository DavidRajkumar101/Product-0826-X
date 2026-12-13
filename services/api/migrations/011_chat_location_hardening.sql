-- Repair the nullable CHECK from 010 on databases where it was already applied.
-- LOCATION rows must contain a complete, bounded pin and no audio payload.

ALTER TABLE order_messages DROP CONSTRAINT order_messages_location_shape;
ALTER TABLE order_messages
  ADD CONSTRAINT order_messages_location_shape CHECK (
    (
      kind = 'LOCATION' AND
      location_lat IS NOT NULL AND location_lat BETWEEN -90 AND 90 AND
      location_lng IS NOT NULL AND location_lng BETWEEN -180 AND 180 AND
      location_source IS NOT NULL AND location_source IN ('GPS','GOOGLE_MAPS','MANUAL') AND
      (location_accuracy_m IS NULL OR location_accuracy_m BETWEEN 0 AND 10000) AND
      location_map_url IS NOT NULL AND
      location_map_url ~ '^https://www\.google\.com/maps/search/\?api=1&query=' AND
      (body IS NULL OR char_length(body) <= 200) AND
      audio IS NULL AND audio_mime IS NULL AND audio_duration_ms IS NULL
    ) OR (
      kind <> 'LOCATION' AND
      location_lat IS NULL AND location_lng IS NULL AND location_accuracy_m IS NULL AND
      location_source IS NULL AND location_map_url IS NULL
    )
  );
