-- Idempotency mutations and responses now commit in one transaction. No
-- pending reservation rows exist at deployment; disallow them permanently.

DELETE FROM idempotency_records WHERE status_code IS NULL OR response IS NULL;
ALTER TABLE idempotency_records
  ALTER COLUMN response SET NOT NULL,
  ALTER COLUMN status_code SET NOT NULL;
