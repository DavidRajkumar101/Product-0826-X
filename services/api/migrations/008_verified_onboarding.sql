-- Rider/shop KYC metadata and encrypted private documents.

ALTER TABLE rider_profiles
  ADD COLUMN vehicle_registration text,
  ADD COLUMN local_address text,
  ADD COLUMN kyc_status text NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN review_note text,
  ADD COLUMN reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN submitted_at timestamptz,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE rider_profiles
  ADD CONSTRAINT rider_profiles_kyc_status_check
    CHECK (kyc_status IN ('DRAFT','PENDING','APPROVED','REJECTED','SUSPENDED')),
  ADD CONSTRAINT rider_profiles_vehicle_registration_length CHECK (
    vehicle_registration IS NULL OR char_length(vehicle_registration) <= 24
  ),
  ADD CONSTRAINT rider_profiles_local_address_length CHECK (
    local_address IS NULL OR char_length(local_address) <= 300
  );

UPDATE rider_profiles SET kyc_status = 'APPROVED'
WHERE user_id IN (SELECT id FROM users WHERE phone IN ('+919000000021','+919000000022'));
DROP TRIGGER IF EXISTS rider_profiles_set_updated_at ON rider_profiles;
CREATE TRIGGER rider_profiles_set_updated_at
  BEFORE UPDATE ON rider_profiles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE merchant_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  owner_name text CHECK (
    owner_name IS NULL OR (char_length(owner_name) BETWEEN 1 AND 80 AND btrim(owner_name) = owner_name)
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER merchant_profiles_set_updated_at
  BEFORE UPDATE ON merchant_profiles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE shops DROP CONSTRAINT shops_status_check;
ALTER TABLE shops ALTER COLUMN status SET DEFAULT 'DRAFT';
ALTER TABLE shops
  ADD CONSTRAINT shops_status_check
    CHECK (status IN ('DRAFT','PENDING','APPROVED','SUSPENDED','REJECTED')),
  ADD COLUMN photo_data bytea,
  ADD COLUMN photo_mime text,
  ADD COLUMN review_note text,
  ADD COLUMN reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN submitted_at timestamptz;

ALTER TABLE shops
  ADD CONSTRAINT shops_photo_shape CHECK (
    (photo_data IS NULL AND photo_mime IS NULL) OR
    (photo_data IS NOT NULL AND photo_mime IN ('image/jpeg','image/png','image/webp'))
  ),
  ADD CONSTRAINT shops_photo_size CHECK (
    photo_data IS NULL OR octet_length(photo_data) <= 5242880
  ),
  ADD CONSTRAINT shops_review_note_length CHECK (
    review_note IS NULL OR char_length(review_note) <= 500
  );

CREATE TABLE kyc_documents (
  id uuid PRIMARY KEY,
  owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shop_id uuid REFERENCES shops(id) ON DELETE CASCADE,
  subject_type text NOT NULL CHECK (subject_type IN ('RIDER','MERCHANT')),
  document_type text NOT NULL CHECK (
    document_type IN ('DRIVING_LICENCE','RC_BOOK','ADDRESS_PROOF','AADHAAR')
  ),
  ciphertext bytea NOT NULL,
  iv bytea NOT NULL CHECK (octet_length(iv) = 12),
  auth_tag bytea NOT NULL CHECK (octet_length(auth_tag) = 16),
  key_version integer NOT NULL CHECK (key_version > 0),
  mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','application/pdf')),
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  is_test boolean NOT NULL,
  is_current boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','APPROVED','REJECTED','SUPERSEDED')),
  rejection_note text CHECK (
    rejection_note IS NULL OR char_length(rejection_note) <= 500
  ),
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT kyc_documents_current_shape CHECK (is_current OR status = 'SUPERSEDED')
);

CREATE INDEX kyc_documents_owner_idx
  ON kyc_documents (owner_user_id, shop_id, is_current, status);
CREATE UNIQUE INDEX kyc_documents_one_current_idx
  ON kyc_documents (owner_user_id, COALESCE(shop_id, '00000000-0000-0000-0000-000000000000'::uuid), document_type)
  WHERE is_current;

-- Only known seeded demo shops remain approved. Any other pre-existing shop
-- must complete the new owner/Aadhaar/photo review before opening again.
UPDATE shops SET status = 'DRAFT', is_open = false
WHERE NOT EXISTS (
  SELECT 1 FROM users u
  WHERE u.id = shops.owner_user_id
    AND u.phone IN ('+919000000011','+919000000012','+919000000013','+919000000014')
);

-- Newly created shops use DRAFT until all owner/shop requirements are reviewed.
