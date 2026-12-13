-- Structured participant-only chat locations.

ALTER TABLE order_messages DROP CONSTRAINT order_messages_kind_check;
ALTER TABLE order_messages
  ADD CONSTRAINT order_messages_kind_check CHECK (kind IN ('TEXT','VOICE','LOCATION')),
  ADD COLUMN location_lat double precision,
  ADD COLUMN location_lng double precision,
  ADD COLUMN location_accuracy_m double precision,
  ADD COLUMN location_source text,
  ADD COLUMN location_map_url text;

ALTER TABLE order_messages
  ADD CONSTRAINT order_messages_location_shape CHECK (
    kind <> 'LOCATION' OR (
      location_lat BETWEEN -90 AND 90 AND
      location_lng BETWEEN -180 AND 180 AND
      location_source IN ('GPS','GOOGLE_MAPS','MANUAL') AND
      (location_accuracy_m IS NULL OR location_accuracy_m >= 0) AND
      location_map_url ~ '^https://www\.google\.com/maps/search/\?api=1&query=' AND
      (body IS NULL OR char_length(body) <= 200) AND
      audio IS NULL AND audio_mime IS NULL AND audio_duration_ms IS NULL
    )
  );
