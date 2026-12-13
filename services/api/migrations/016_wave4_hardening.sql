-- Wave 4 (hardening): push notification tokens + object media (R2 with DB fallback).

CREATE TABLE IF NOT EXISTS push_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token       text NOT NULL UNIQUE,
  platform    text NOT NULL CHECK (platform IN ('ANDROID','IOS','WEB')),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_tokens_user_idx ON push_tokens (user_id);

-- DB fallback for media when MEDIA_DRIVER != 'r2'. R2 mode stores the object in
-- the bucket and only keeps the key here.
CREATE TABLE IF NOT EXISTS media_files (
  key         text PRIMARY KEY,
  mime        text NOT NULL,
  bytes       bytea NOT NULL,
  size_bytes  integer NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE delivery_jobs
  ADD COLUMN IF NOT EXISTS pod_photo_key text;
