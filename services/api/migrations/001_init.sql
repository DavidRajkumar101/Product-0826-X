-- nego initial schema.
-- Conventions: money is integer paise, timestamps are timestamptz (UTC),
-- identifiers are uuid. Geo distance uses the earthdistance extension
-- (metres). PostGIS can later replace the discovery query without touching
-- the business logic, see docs/ARCHITECTURE.md.

CREATE TABLE IF NOT EXISTS schema_migrations (
  filename    text PRIMARY KEY,
  applied_at  timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------- identity

CREATE TABLE users (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone        text NOT NULL UNIQUE,
  email        text,
  role         text NOT NULL CHECK (role IN ('CUSTOMER','MERCHANT','RIDER','ADMIN')),
  status       text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','BLOCKED','DELETED')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE otp_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone         text NOT NULL,
  role          text NOT NULL,
  code_hash     text NOT NULL,
  attempts      integer NOT NULL DEFAULT 0,
  expires_at    timestamptz NOT NULL,
  consumed_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX otp_requests_phone_idx ON otp_requests (phone, created_at DESC);

CREATE TABLE refresh_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE customer_profiles (
  user_id      uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE addresses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label       text NOT NULL,
  line1       text NOT NULL,
  line2       text,
  area        text,
  city        text NOT NULL DEFAULT 'Chennai',
  pincode     text,
  lat         double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng         double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  is_default  boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX addresses_customer_idx ON addresses (customer_id);

CREATE TABLE rider_profiles (
  user_id          uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name     text,
  vehicle_type     text NOT NULL DEFAULT 'BIKE',
  is_online        boolean NOT NULL DEFAULT false,
  rating           numeric(2,1) NOT NULL DEFAULT 5.0,
  rating_count     integer NOT NULL DEFAULT 0,
  current_lat      double precision,
  current_lng      double precision,
  last_location_at timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rider_profiles_online_idx ON rider_profiles (is_online) WHERE is_online;

-- --------------------------------------------------------------- catalogue

CREATE TABLE shops (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id           uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name                    text NOT NULL,
  slug                    text NOT NULL UNIQUE,
  description             text,
  phone                   text,
  address_line            text NOT NULL,
  area                    text,
  city                    text NOT NULL DEFAULT 'Chennai',
  pincode                 text,
  lat                     double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng                     double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  status                  text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','SUSPENDED','REJECTED')),
  is_active               boolean NOT NULL DEFAULT true,
  is_open                 boolean NOT NULL DEFAULT false,
  opens_at                time NOT NULL DEFAULT '08:00',
  closes_at               time NOT NULL DEFAULT '22:00',
  rating                  numeric(2,1) NOT NULL DEFAULT 0,
  rating_count            integer NOT NULL DEFAULT 0,
  prep_time_minutes       integer NOT NULL DEFAULT 15 CHECK (prep_time_minutes >= 0),
  delivery_fee_paise      integer NOT NULL DEFAULT 2000 CHECK (delivery_fee_paise >= 0),
  min_order_paise         integer NOT NULL DEFAULT 0 CHECK (min_order_paise >= 0),
  max_concurrent_requests integer NOT NULL DEFAULT 10 CHECK (max_concurrent_requests > 0),
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shops_owner_idx ON shops (owner_user_id);
CREATE INDEX shops_geo_idx ON shops USING gist (ll_to_earth(lat, lng));

CREATE TABLE categories (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id  uuid REFERENCES categories(id) ON DELETE SET NULL,
  name       text NOT NULL,
  slug       text NOT NULL UNIQUE,
  sort_order integer NOT NULL DEFAULT 0,
  is_active  boolean NOT NULL DEFAULT true
);

CREATE TABLE products (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  name        text NOT NULL,
  brand       text,
  unit        text NOT NULL DEFAULT 'pc',
  pack_size   text,
  description text,
  image_url   text,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX products_name_trgm_idx ON products (lower(name));
CREATE INDEX products_category_idx ON products (category_id);

CREATE TABLE shop_products (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id         uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  product_id      uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  price_paise     integer NOT NULL CHECK (price_paise > 0),
  mrp_paise       integer NOT NULL CHECK (mrp_paise > 0),
  min_price_paise integer NOT NULL CHECK (min_price_paise > 0),
  stock_qty       integer NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  is_available    boolean NOT NULL DEFAULT true,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, product_id),
  CHECK (min_price_paise <= price_paise)
);
CREATE INDEX shop_products_shop_idx ON shop_products (shop_id);
CREATE INDEX shop_products_product_idx ON shop_products (product_id);

-- ----------------------------------------------------------- bid / quote

CREATE TABLE price_requests (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  address_id   uuid REFERENCES addresses(id) ON DELETE SET NULL,
  mode         text NOT NULL CHECK (mode IN ('FIXED','BID','QUOTE')),
  status       text NOT NULL DEFAULT 'SUBMITTED',
  radius_m     integer NOT NULL DEFAULT 1000 CHECK (radius_m > 0),
  lat          double precision NOT NULL,
  lng          double precision NOT NULL,
  notes        text,
  expires_at   timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX price_requests_customer_idx ON price_requests (customer_id, created_at DESC);
CREATE INDEX price_requests_open_idx ON price_requests (status, expires_at);

CREATE TABLE request_items (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id              uuid NOT NULL REFERENCES price_requests(id) ON DELETE CASCADE,
  product_id              uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  quantity                integer NOT NULL CHECK (quantity > 0),
  target_unit_price_paise integer CHECK (target_unit_price_paise > 0),
  max_unit_price_paise    integer CHECK (max_unit_price_paise > 0),
  notes                   text
);
CREATE INDEX request_items_request_idx ON request_items (request_id);

CREATE TABLE request_shops (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id   uuid NOT NULL REFERENCES price_requests(id) ON DELETE CASCADE,
  shop_id      uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  distance_m   integer NOT NULL,
  notified_at  timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  UNIQUE (request_id, shop_id)
);

CREATE TABLE shop_offers (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id            uuid NOT NULL REFERENCES price_requests(id) ON DELETE CASCADE,
  shop_id               uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  status                text NOT NULL DEFAULT 'SUBMITTED'
                        CHECK (status IN ('SUBMITTED','ACCEPTED_AT_TARGET','COUNTERED','REJECTED','WITHDRAWN','EXPIRED','SELECTED','INVALIDATED')),
  items_total_paise     integer NOT NULL CHECK (items_total_paise >= 0),
  delivery_fee_paise    integer NOT NULL DEFAULT 0 CHECK (delivery_fee_paise >= 0),
  platform_fee_paise    integer NOT NULL DEFAULT 0 CHECK (platform_fee_paise >= 0),
  tax_paise             integer NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  total_paise           integer NOT NULL CHECK (total_paise >= 0),
  eta_minutes           integer NOT NULL CHECK (eta_minutes > 0),
  distance_m            integer NOT NULL,
  note                  text,
  expires_at            timestamptz NOT NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (request_id, shop_id)
);
CREATE INDEX shop_offers_request_status_idx ON shop_offers (request_id, status);

CREATE TABLE offer_items (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id           uuid NOT NULL REFERENCES shop_offers(id) ON DELETE CASCADE,
  request_item_id    uuid NOT NULL REFERENCES request_items(id) ON DELETE CASCADE,
  shop_product_id    uuid NOT NULL REFERENCES shop_products(id) ON DELETE RESTRICT,
  quantity           integer NOT NULL CHECK (quantity > 0),
  unit_price_paise   integer NOT NULL CHECK (unit_price_paise > 0),
  UNIQUE (offer_id, request_item_id)
);

CREATE TABLE bidding_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid REFERENCES price_requests(id) ON DELETE CASCADE,
  offer_id   uuid REFERENCES shop_offers(id) ON DELETE CASCADE,
  actor_id   uuid,
  actor_role text,
  event_type text NOT NULL,
  payload    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bidding_events_request_idx ON bidding_events (request_id, created_at);

-- --------------------------------------------------------------- orders

CREATE TABLE orders (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                  text NOT NULL UNIQUE,
  customer_id           uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  shop_id               uuid NOT NULL REFERENCES shops(id) ON DELETE RESTRICT,
  offer_id              uuid REFERENCES shop_offers(id) ON DELETE SET NULL,
  address_id            uuid REFERENCES addresses(id) ON DELETE SET NULL,
  status                text NOT NULL DEFAULT 'PENDING_CONFIRMATION',
  mode                  text NOT NULL CHECK (mode IN ('FIXED','BID','QUOTE')),
  items_total_paise     integer NOT NULL CHECK (items_total_paise >= 0),
  delivery_fee_paise    integer NOT NULL CHECK (delivery_fee_paise >= 0),
  platform_fee_paise    integer NOT NULL CHECK (platform_fee_paise >= 0),
  tax_paise             integer NOT NULL CHECK (tax_paise >= 0),
  discount_paise        integer NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  total_paise           integer NOT NULL CHECK (total_paise >= 0),
  commission_paise      integer NOT NULL DEFAULT 0,
  rider_payout_paise    integer NOT NULL DEFAULT 0,
  payment_method        text NOT NULL DEFAULT 'COD' CHECK (payment_method IN ('COD','UPI','CARD')),
  payment_status        text NOT NULL DEFAULT 'PENDING',
  delivery_otp_hash     text,
  pickup_otp_hash       text,
  cancellation_reason   text,
  placed_at             timestamptz NOT NULL DEFAULT now(),
  confirmed_at          timestamptz,
  delivered_at          timestamptz,
  cancelled_at          timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX orders_customer_idx ON orders (customer_id, created_at DESC);
CREATE INDEX orders_shop_status_idx ON orders (shop_id, status);
CREATE INDEX orders_open_idx ON orders (status, created_at);

CREATE TABLE order_items (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id         uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id       uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  shop_product_id  uuid NOT NULL REFERENCES shop_products(id) ON DELETE RESTRICT,
  name_snapshot    text NOT NULL,
  unit_snapshot    text NOT NULL,
  quantity         integer NOT NULL CHECK (quantity > 0),
  unit_price_paise integer NOT NULL CHECK (unit_price_paise > 0),
  line_total_paise integer NOT NULL CHECK (line_total_paise > 0)
);
CREATE INDEX order_items_order_idx ON order_items (order_id);

CREATE TABLE order_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  from_status text,
  to_status   text NOT NULL,
  actor_id    uuid,
  actor_role  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_events_order_idx ON order_events (order_id, created_at);

CREATE TABLE inventory_reservations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  shop_product_id uuid NOT NULL REFERENCES shop_products(id) ON DELETE RESTRICT,
  quantity        integer NOT NULL CHECK (quantity > 0),
  created_at      timestamptz NOT NULL DEFAULT now(),
  released_at     timestamptz,
  UNIQUE (order_id, shop_product_id)
);

CREATE TABLE inventory_movements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_product_id uuid NOT NULL REFERENCES shop_products(id) ON DELETE CASCADE,
  delta           integer NOT NULL,
  reason          text NOT NULL,
  order_id        uuid REFERENCES orders(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inventory_movements_listing_idx ON inventory_movements (shop_product_id, created_at);

CREATE TABLE delivery_jobs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  status          text NOT NULL DEFAULT 'CREATED',
  rider_id        uuid REFERENCES users(id) ON DELETE SET NULL,
  payout_paise    integer NOT NULL CHECK (payout_paise >= 0),
  distance_m      integer NOT NULL DEFAULT 0,
  offered_at      timestamptz,
  accepted_at     timestamptz,
  picked_up_at    timestamptz,
  delivered_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX delivery_jobs_status_idx ON delivery_jobs (status, created_at);
CREATE INDEX delivery_jobs_rider_idx ON delivery_jobs (rider_id, status);

-- ----------------------------------------------------------------- money

CREATE TABLE payments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  provider        text NOT NULL,
  provider_ref    text,
  method          text NOT NULL,
  amount_paise    integer NOT NULL CHECK (amount_paise >= 0),
  status          text NOT NULL DEFAULT 'PENDING',
  idempotency_key text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_order_idx ON payments (order_id);

CREATE TABLE ledger_entries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  account     text NOT NULL CHECK (account IN ('SHOP','RIDER','PLATFORM','CUSTOMER')),
  kind        text NOT NULL,
  amount_paise integer NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_order_idx ON ledger_entries (order_id);
CREATE INDEX ledger_account_idx ON ledger_entries (account, created_at DESC);

-- ---------------------------------------------------------------- trust

CREATE TABLE reviews (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  shop_id     uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating      integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id)
);

CREATE TABLE platform_config (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE idempotency_records (
  key          text NOT NULL,
  user_id      uuid NOT NULL,
  endpoint     text NOT NULL,
  request_hash text NOT NULL,
  response     jsonb,
  status_code  integer,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key, user_id)
);

CREATE TABLE audit_logs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id   uuid,
  actor_role text,
  action     text NOT NULL,
  entity     text NOT NULL,
  entity_id  text,
  payload    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- -------------------------------------------------------------- triggers

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','shops','price_requests','shop_offers','orders','delivery_jobs','payments']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_set_updated_at', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t || '_set_updated_at', t);
  END LOOP;
END $$;
