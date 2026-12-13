-- Wave 3 (retention & monetization): wallet, coupons, referrals, reorder,
-- favorites, scheduled orders, delivery slots, rider tips.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS referral_code text UNIQUE,
  ADD COLUMN IF NOT EXISTS referred_by uuid REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS wallets (
  user_id       uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance_paise integer NOT NULL DEFAULT 0 CHECK (balance_paise >= 0),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type         text NOT NULL CHECK (type IN ('CREDIT','DEBIT')),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  reason       text NOT NULL,
  order_id     uuid REFERENCES orders(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wallet_tx_user_idx ON wallet_transactions (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS coupons (
  code              text PRIMARY KEY,
  kind              text NOT NULL CHECK (kind IN ('PERCENT','FLAT')),
  value             integer NOT NULL CHECK (value > 0), -- bps for PERCENT, paise for FLAT
  min_order_paise   integer NOT NULL DEFAULT 0,
  max_discount_paise integer,                            -- cap for PERCENT coupons
  active            boolean NOT NULL DEFAULT true,
  expires_at        timestamptz,
  usage_limit       integer,
  used_count        integer NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS discount_paise integer NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  ADD COLUMN IF NOT EXISTS coupon_code text,
  ADD COLUMN IF NOT EXISTS scheduled_for timestamptz,
  ADD COLUMN IF NOT EXISTS slot_id uuid,
  ADD COLUMN IF NOT EXISTS tip_paise integer NOT NULL DEFAULT 0 CHECK (tip_paise >= 0);

ALTER TABLE delivery_jobs
  ADD COLUMN IF NOT EXISTS tip_paise integer NOT NULL DEFAULT 0 CHECK (tip_paise >= 0);

CREATE TABLE IF NOT EXISTS shop_delivery_slots (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id     uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  start_minute integer NOT NULL CHECK (start_minute >= 0 AND start_minute < 1440),
  end_minute   integer NOT NULL CHECK (end_minute > start_minute AND end_minute <= 1440),
  capacity    integer NOT NULL CHECK (capacity > 0),
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_slots_shop_idx ON shop_delivery_slots (shop_id, active);
ALTER TABLE orders
  ADD CONSTRAINT orders_slot_fk FOREIGN KEY (slot_id) REFERENCES shop_delivery_slots(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS orders_scheduled_idx ON orders (scheduled_for) WHERE scheduled_for IS NOT NULL;

CREATE TABLE IF NOT EXISTS favorites (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shop_id    uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, shop_id)
);

-- Launch coupons (idempotent).
INSERT INTO coupons (code, kind, value, min_order_paise, max_discount_paise, usage_limit)
VALUES ('WELCOME10', 'PERCENT', 1000, 20000, 5000, NULL),
       ('FLAT50', 'FLAT', 5000, 30000, NULL, NULL)
ON CONFLICT (code) DO NOTHING;
