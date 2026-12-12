-- Durable Razorpay webhook inbox for replay/concurrency deduplication.
CREATE TABLE payment_webhook_events (
  event_id             text PRIMARY KEY,
  event_type           text NOT NULL,
  provider_payment_id  text,
  status               text NOT NULL CHECK (status IN ('PROCESSING','PROCESSED','FAILED','REVIEW_REQUIRED')),
  received_at          timestamptz NOT NULL DEFAULT now(),
  processed_at         timestamptz,
  last_error           text CHECK (last_error IS NULL OR char_length(last_error) <= 500)
);
CREATE INDEX payment_webhook_events_status_idx ON payment_webhook_events (status, received_at DESC);
CREATE INDEX payment_webhook_events_payment_idx ON payment_webhook_events (provider_payment_id) WHERE provider_payment_id IS NOT NULL;
