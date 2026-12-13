-- Platform tech-debt pass: durable, cross-process rate limiting.
-- Fixed-window counters in Postgres replace the per-process in-memory map, so
-- multiple API replicas share one limit. One atomic row upsert per mutating
-- request; rows self-prune via the sweeper in RateLimitGuard.

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket       text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  hits         integer NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS rate_limit_buckets_window_idx ON rate_limit_buckets (window_start);
