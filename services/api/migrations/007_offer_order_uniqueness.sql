-- One accepted offer can produce only one order, even when a client retries
-- with a different idempotency key after losing the first successful response.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM orders WHERE offer_id IS NOT NULL
    GROUP BY offer_id HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate offer orders exist; reconcile before 007_offer_order_uniqueness';
  END IF;
END $$;

CREATE UNIQUE INDEX orders_one_offer_order_idx
  ON orders (offer_id) WHERE offer_id IS NOT NULL;
