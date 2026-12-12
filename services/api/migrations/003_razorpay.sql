-- Razorpay provider references are kept separately from the legacy provider_ref.
-- Existing payment rows and their history are not modified.
ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS provider_order_id text,
  ADD COLUMN IF NOT EXISTS provider_payment_id text,
  ADD COLUMN IF NOT EXISTS verified_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_order_uidx
  ON payments (provider_order_id)
  WHERE provider_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_payment_uidx
  ON payments (provider_payment_id)
  WHERE provider_payment_id IS NOT NULL;

-- Checkout currently writes one payment per order. Preserve older databases that
-- may contain historical duplicates: only add the stronger invariant when the
-- existing data already satisfies it. No historical rows are deleted or merged.
DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
     WHERE schemaname = current_schema()
       AND indexname = 'payments_order_uidx'
  ) AND NOT EXISTS (
    SELECT 1 FROM payments
     GROUP BY order_id
     HAVING count(*) > 1
     LIMIT 1
  ) THEN
    EXECUTE 'CREATE UNIQUE INDEX payments_order_uidx ON payments (order_id)';
  END IF;
END
$migration$;
