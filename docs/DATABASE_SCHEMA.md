# Database schema

Source of truth: `services/api/migrations/001_init.sql`. Plain SQL, applied by
`services/api/src/scripts/migrate.ts` and tracked in `schema_migrations`.

## Conventions

- Identifiers: `uuid` (`gen_random_uuid()`).
- Money: `integer` paise. Never `float`/`numeric` for currency arithmetic.
- Timestamps: `timestamptz` (UTC); clients receive ISO-8601.
- Soft state: status enums (text + `CHECK`), not booleans, for anything with a
  lifecycle.
- Append-only: `ledger_entries`, `audit_logs`, `bidding_events`,
  `inventory_movements`, `order_events`.
- Natural dedupe: `idempotency_records` for client-mutating endpoints.
- `set_updated_at()` trigger maintains `updated_at`.

## Entities

### Identity & auth

- `users` — phone (unique), email, role (`CUSTOMER|MERCHANT|RIDER|ADMIN`), status.
- `otp_requests` — hashed code, expiry, attempt count.
- `refresh_tokens` — hashed, rotated on use.
- `customer_profiles` / `rider_profiles` — one row per role.
- `shops` — merchant store: name, slug, area, `lat`/`lng`, hours, rating,
  delivery fee, `owner_user_id`.
- `addresses` — customer saved locations with `lat`/`lng`, default flag.

### Catalogue

- `categories` — self-referencing tree.
- `products` — central master: canonical name, brand, unit, pack size.
- `shop_products` — per-shop listing: `price_paise`, `mrp_paise`,
  `min_price_paise`, `stock_qty`, `is_available`.

### Price discovery

- `price_requests` — customer, location, mode (`FIXED|BID|QUOTE`), status,
  expiry, radius.
- `request_items` — product, quantity, optional `target_unit_price_paise`.
- `request_shops` — the eligible shops a request was fanned out to, with
  `distance_m`.
- `shop_offers` — request × shop, status, `expires_at`, totals, `distance_m`.
- `offer_items` — per-item accepted quantity and unit price.
- `bidding_events` — append-only audit of every request/offer transition.

### Fulfilment

- `orders` / `order_items` — price snapshot at checkout.
- `order_events` — status timeline (from → to, actor, role).
- `inventory_reservations` — held stock, released on cancellation.
- `inventory_movements` — why stock changed, append-only.
- `delivery_jobs` — order, rider, payout, distance, status, pickup/delivery
  OTP hashes.

### Money

- `payments` — provider, method, amount, status, idempotency key.
- `ledger_entries` — account (`SHOP|RIDER|PLATFORM|CUSTOMER`), kind, amount,
  order reference. The settlement model is derived from these rows.

### Trust & ops

- `reviews`, `platform_config` (tunables), `idempotency_records`,
  `audit_logs`.

## Indexing

- `users.phone` unique.
- `shops_geo_idx` GiST on `ll_to_earth(lat, lng)` (earthdistance).
- `shop_products (shop_id, product_id)` unique.
- `orders (customer_id, created_at)`, `orders (shop_id, status)`.
- `shop_offers (price_request_id, shop_id)` unique (one live offer per shop).
- `delivery_jobs (status, created_at)`.
- `ledger_entries (order_id)`, `inventory_reservations (shop_product_id, order_id)`.

## Transaction boundaries

| Operation | Must be atomic |
| --- | --- |
| Offer selection | revalidate expiry + stock, mark selected, invalidate siblings |
| Checkout | revalidate, reserve stock, create order + items |
| Order cancellation | release reservation, close job, restore stock |
| Rider assignment | conditional update on `status='OFFERED'` (compare-and-set) |
| Delivery settlement | three ledger entries that must sum to the order total |
