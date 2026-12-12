-- Order-scoped customer/rider chat. Audio is stored in the database so it
-- inherits the same authorization and lifecycle as the message row.

CREATE TABLE order_messages (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id             uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sender_id            uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  sender_role          text NOT NULL CHECK (sender_role IN ('CUSTOMER', 'RIDER')),
  kind                 text NOT NULL CHECK (kind IN ('TEXT', 'VOICE')),
  body                 text,
  audio                bytea,
  audio_mime           text,
  audio_duration_ms    integer,
  read_by_customer_at  timestamptz,
  read_by_rider_at     timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT order_messages_text_shape CHECK (
    kind <> 'TEXT' OR (
      body IS NOT NULL
      AND char_length(body) BETWEEN 1 AND 1000
      AND audio IS NULL
      AND audio_mime IS NULL
      AND audio_duration_ms IS NULL
    )
  ),
  CONSTRAINT order_messages_voice_shape CHECK (
    kind <> 'VOICE' OR (
      body IS NULL
      AND audio IS NOT NULL
      AND octet_length(audio) BETWEEN 1 AND 2097152
      AND audio_mime IN ('audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg')
      AND audio_duration_ms BETWEEN 1 AND 60000
    )
  ),
  CONSTRAINT order_messages_customer_read_after_create CHECK (
    read_by_customer_at IS NULL OR read_by_customer_at >= created_at
  ),
  CONSTRAINT order_messages_rider_read_after_create CHECK (
    read_by_rider_at IS NULL OR read_by_rider_at >= created_at
  )
);

CREATE INDEX order_messages_order_created_idx
  ON order_messages (order_id, created_at DESC, id DESC);
CREATE INDEX order_messages_sender_created_idx
  ON order_messages (sender_id, created_at DESC);
