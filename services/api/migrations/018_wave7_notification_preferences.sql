-- Wave 7: per-user notification preferences (client sync endpoint only;
-- the notification center itself is client-side over realtime + localStorage).
-- prefs is a JSONB object of booleans, e.g. {"orderPush":true,"promoPush":false,"quietHours":true}.

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id    uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  prefs      jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
