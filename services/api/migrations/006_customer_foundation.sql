-- Customer profile photos, bounded address books and immutable order delivery snapshots.

ALTER TABLE customer_profiles
  ADD COLUMN photo_data bytea,
  ADD COLUMN photo_mime text,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE customer_profiles
  ADD CONSTRAINT customer_profiles_photo_shape CHECK (
    (photo_data IS NULL AND photo_mime IS NULL) OR
    (photo_data IS NOT NULL AND photo_mime IN ('image/jpeg','image/png','image/webp'))
  ),
  ADD CONSTRAINT customer_profiles_photo_size CHECK (
    photo_data IS NULL OR octet_length(photo_data) <= 2097152
  ),
  ADD CONSTRAINT customer_profiles_display_name_length CHECK (
    display_name IS NULL OR (char_length(display_name) BETWEEN 1 AND 80 AND btrim(display_name) = display_name)
  );

DROP TRIGGER IF EXISTS customer_profiles_set_updated_at ON customer_profiles;
CREATE TRIGGER customer_profiles_set_updated_at
  BEFORE UPDATE ON customer_profiles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE addresses
  ADD COLUMN delivery_instructions text,
  ADD COLUMN recipient_name text,
  ADD COLUMN recipient_phone text,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE addresses
  ADD CONSTRAINT addresses_delivery_instructions_length CHECK (
    delivery_instructions IS NULL OR char_length(delivery_instructions) <= 300
  ),
  ADD CONSTRAINT addresses_recipient_shape CHECK (
    (recipient_name IS NULL AND recipient_phone IS NULL) OR
    (recipient_name IS NOT NULL AND char_length(recipient_name) BETWEEN 1 AND 80 AND
     recipient_phone ~ '^\+91[6-9][0-9]{9}$')
  );

DROP TRIGGER IF EXISTS addresses_set_updated_at ON addresses;
CREATE TRIGGER addresses_set_updated_at
  BEFORE UPDATE ON addresses FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Never discard legacy addresses to make a migration pass. Current seeded data
-- has one address per customer; an unexpected excess must be resolved explicitly.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM addresses GROUP BY customer_id HAVING count(*) > 4) THEN
    RAISE EXCEPTION 'Customer with more than four addresses exists; reconcile before 006_customer_foundation';
  END IF;
END $$;

WITH duplicate_defaults AS (
  SELECT id, row_number() OVER (PARTITION BY customer_id ORDER BY created_at, id) AS position
  FROM addresses WHERE is_default
)
UPDATE addresses SET is_default = false
WHERE id IN (SELECT id FROM duplicate_defaults WHERE position > 1);

CREATE UNIQUE INDEX addresses_one_default_idx
  ON addresses (customer_id) WHERE is_default;

CREATE OR REPLACE FUNCTION enforce_customer_address_limit()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(NEW.customer_id::text));
  IF (SELECT count(*) FROM addresses WHERE customer_id = NEW.customer_id) >= 4 THEN
    RAISE EXCEPTION 'A customer can save at most four addresses' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER addresses_max_four
  BEFORE INSERT ON addresses FOR EACH ROW EXECUTE FUNCTION enforce_customer_address_limit();

ALTER TABLE orders
  ADD COLUMN delivery_label text,
  ADD COLUMN delivery_line1 text,
  ADD COLUMN delivery_line2 text,
  ADD COLUMN delivery_area text,
  ADD COLUMN delivery_city text,
  ADD COLUMN delivery_pincode text,
  ADD COLUMN delivery_instructions text,
  ADD COLUMN delivery_lat double precision,
  ADD COLUMN delivery_lng double precision,
  ADD COLUMN recipient_name text,
  ADD COLUMN recipient_phone text;

UPDATE orders o
SET delivery_label = a.label,
    delivery_line1 = a.line1,
    delivery_line2 = a.line2,
    delivery_area = a.area,
    delivery_city = a.city,
    delivery_pincode = a.pincode,
    delivery_instructions = a.delivery_instructions,
    delivery_lat = a.lat,
    delivery_lng = a.lng,
    recipient_name = COALESCE(
      a.recipient_name,
      (SELECT cp.display_name FROM customer_profiles cp WHERE cp.user_id = o.customer_id),
      'Customer'
    ),
    recipient_phone = COALESCE(
      a.recipient_phone,
      (SELECT u.phone FROM users u WHERE u.id = o.customer_id)
    )
FROM addresses a
WHERE o.address_id = a.id;

-- Legacy orders without an address remain readable, but every new checkout
-- resolves a complete snapshot before inserting the order.
ALTER TABLE orders
  ADD CONSTRAINT orders_delivery_coordinate_shape CHECK (
    (delivery_lat IS NULL AND delivery_lng IS NULL) OR
    (delivery_lat BETWEEN -90 AND 90 AND delivery_lng BETWEEN -180 AND 180)
  ),
  ADD CONSTRAINT orders_delivery_snapshot_shape CHECK (
    (delivery_line1 IS NULL AND delivery_lat IS NULL AND delivery_lng IS NULL) OR
    (delivery_line1 IS NOT NULL AND delivery_city IS NOT NULL AND
     delivery_lat IS NOT NULL AND delivery_lng IS NOT NULL)
  ),
  ADD CONSTRAINT orders_recipient_snapshot_shape CHECK (
    (recipient_name IS NULL AND recipient_phone IS NULL) OR
    (recipient_name IS NOT NULL AND char_length(recipient_name) BETWEEN 1 AND 80 AND
     recipient_phone ~ '^\+91[6-9][0-9]{9}$')
  );
