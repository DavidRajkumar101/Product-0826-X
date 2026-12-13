# API specification

Base path `/api/v1`. JSON only. Bearer JWT on everything except the public
endpoints noted below. Mutating endpoints accept an `Idempotency-Key` header and
return the original result on replay (a conflicting body returns `409`).

Error envelope:

```json
{ "error": { "code": "offer_expired", "message": "...", "details": { "offerId": "..." } } }
```

## Auth

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/auth/otp/request` | `{ phone, role }` → `{ requestId, expiresAt }`; dev mode adds `devCode` |
| POST | `/auth/otp/verify` | `{ requestId, code }` → `{ accessToken, refreshToken, user }` |
| POST | `/auth/refresh` | `{ refreshToken }` → new pair (old refresh is revoked) |
| POST | `/auth/logout` | revoke refresh token |
| GET | `/auth/me` | public user + role profile (customer/addresses, merchant/shops, rider) |

## Discovery (public)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/discovery/shops?lat&lng&radiusM&limit` | approved, open shops inside radius ordered by distance |
| GET | `/discovery/serviceability?lat&lng&radiusM` | `{ serviceable, shopCount, radiusM }` |

## Discovery — riders (CUSTOMER, MERCHANT)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/discovery/riders?lat&lng&radiusM&limit` | online + KYC-approved + located riders in radius (default 2000 m, clamped 100–10 000). Items carry displayName, vehicleType, rating, busy, distanceBandM (rounded down to 500 m) — never coordinates or user ids |
| GET | `/discovery/riders/count?shopId&radiusM` | `{ shopId, radiusM, onlineCount, availableCount }` — available = online and no active delivery job (`BUSY_DELIVERY_STATUSES`) |

## Search (public)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/catalog/autosuggest?q&limit` | top matching products + approved open shops (prefix or substring) |
| GET | `/catalog/products?q&categoryId&minPricePaise&maxPricePaise&limit&offset` | `min/maxPricePaise` filter on best available price |
| GET | `/shops/:id/reviews?limit` | APPROVED order reviews for the shop; every entry `verified: true` (tied to a delivered order) |

## Issues & refunds

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/orders/:id/issue` | CUSTOMER/RIDER on a delivered/cancelled order; one per order; `{ type: DAMAGED|MISSING|LATE|WRONG_ITEM|OTHER, description }` → OPEN |
| GET | `/orders/:id/issue` | participants + admin read the issue |
| PATCH | `/issues/:id` | MERCHANT (shop owner) or ADMIN; domain-checked transition (`canTransitionIssue`); `RESOLVED` may set `refundPaise`, capped at the paid amount, posts REFUND_CREDIT/REFUND_DEBIT ledger entries |
| GET | `/admin/issues?status` | admin list |

## POD (proof of delivery)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/delivery/jobs/:id/pod` | RIDER multipart `photo` (JPEG/PNG/WebP ≤ 2 MiB, signature-checked); only on the customer-bound leg (`canUploadPod`); emits `pod.uploaded` to customer + shop and pushes the customer |
| GET | `/orders/:id/pod` | participants only; binary `no-store` from `media_files`, or `302` to the R2/CDN URL when `MEDIA_DRIVER=r2` |

## Media, push, metrics (wave 4)

| Method | Path | Notes |
| --- | --- | --- |
| POST/DELETE/GET | `/push/tokens` | any role: register/remove/list device tokens (`{ token, platform: ANDROID\|IOS\|WEB }`); native tokens go to Expo push when `EXPO_ACCESS_TOKEN` is set, otherwise dev-logged |
| GET | `/metrics` | ADMIN only; Prometheus text (`nego_http_requests_total`, `nego_http_errors_total`, `nego_orders_by_status`, `nego_riders_online`, uptime) |

Media driver: `MEDIA_DRIVER=db` (default) stores upload bytes in `media_files`; `MEDIA_DRIVER=r2` + `R2_ACCOUNT_ID/ACCESS_KEY_ID/SECRET_ACCESS_KEY/BUCKET` uploads via SigV4 and serves `R2_PUBLIC_BASE_URL/<key>`. Rate limiting: sliding window on non-GET requests, `RATE_LIMIT_ENABLED` (default on), `RATE_LIMIT_MAX_REQUESTS`/`RATE_LIMIT_WINDOW_SECONDS` (default 120/60 s), keyed per user+method+route, `429 rate_limited` with `retry-after`. Stable-domain cutover: `docs/STABLE_API_DOMAIN.md` |

## Help & Support (separate from order chat)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/support/tickets` | any role: `{ subject, message }`; emits `support.ticket.created` to admins |
| GET | `/support/tickets` | own tickets with admin-unread count |
| GET | `/support/tickets/:id` | owner or admin: ticket + message thread |
| POST | `/support/tickets/:id/messages` | owner or admin; emits `support.message.created` to the other side |
| PATCH | `/support/tickets/:id/status` | admin any status; owner may CLOSE own ticket |
| GET | `/support/inbox?status` | ADMIN: all tickets with unread counts + last message |

## Wallet, coupons & referrals

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/wallet` | any role: `{ balancePaise, transactions[] }` |
| POST | `/wallet/topup` | `{ amountPaise }` — dev-mode only; refused when Razorpay is enabled |
| GET | `/admin/coupons` · POST `/admin/coupons` · PATCH `/admin/coupons/:code` | ADMIN coupon admin; seeded `WELCOME10` (10% up to ₹50, min ₹200), `FLAT50` (₹50 off, min ₹300) |
| POST | `/auth/otp/verify` | optional `referralCode`; first-time accounts credit ₹50 to both wallets (`REFERRAL_BONUS_PAISE`) |
| GET | `/auth/me` | includes `referralCode` |

## Checkout extensions (POST `/orders/checkout`)

`couponCode`, `tipPaise` (clamped 0–`MAX_TIP_PAISE`), `walletPaise` (must not exceed balance; debit journaled as `ORDER_PAYMENT`, provider only sees the remainder), `slotId`, `scheduledFor` (30 min – 7 days ahead; a sweeper offers the delivery job at the scheduled time).

## Reorder, favorites, slots, analytics, insights

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/orders/:id/reorder` | CUSTOMER owner-only; clones items + address into a fresh COD checkout at current prices |
| GET/POST/DELETE | `/favorites`, `/favorites/:shopId` | CUSTOMER shop favorites |
| GET | `/shops/:id/slots` | public; `{ id, start, end, capacity, used, remaining }` per active slot |
| GET/POST | `/merchant/slots` · PATCH `/merchant/slots/:id` | MERCHANT slot management; slots become mandatory at checkout when any are active |
| GET | `/merchant/analytics` | MERCHANT: lifetime GMV/customers/rating, 14-day daily GMV + avg prep (from order events), top products |
| GET | `/riders/insights` | RIDER: tips, hourly demand, acceptance funnel + avg rating (30 days) |

## Catalogue

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/catalog/categories` | tree (public) |
| GET | `/catalog/products?q&categoryId&limit&offset` | master catalogue (public) |
| GET | `/catalog/products/:id` | product detail (public) |
| GET | `/shops/:id` | shop detail + categories (public) |
| GET | `/shops/:id/products` | listings (public) |
| POST | `/shops/:id/quote` | basket quote → landed-cost breakdown (public) |
| GET | `/catalog/shops` | merchant's own shops |
| POST | `/catalog/shop` | merchant: create shop |
| PATCH | `/catalog/shops/:shopId` | merchant: update shop |
| GET/POST | `/merchant/shop/products` | merchant: list / upsert listings — POST takes a global `productId` + the shop's own `pricePaise`/`stockQty`; the product must be active |
| PATCH | `/merchant/shop-products/:id` | merchant: price/stock/availability |
| POST | `/merchant/products` | merchant: add a product to the **global** catalogue (active immediately; same-name reuse returns the existing product with `reused: true`) |

Wave 5 go-live: web dev conveniences (one-tap demo logins, demo OTP hints, demo-gateway labels) are compiled out of production builds via `import.meta.env.DEV`; `OTP_DEV_MODE` defaults off when `NODE_ENV=production` |

## Bidding

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/bids` | create request (`mode`: `BID` or `QUOTE`); `lat`/`lng` or `addressId` |
| GET | `/bids` | customer's requests (with items + offer count) |
| GET | `/bids/:id` | request detail + items + offers |
| POST | `/bids/:id/cancel` | customer |
| GET | `/bids/:id/offers` | ranked offers (weighted score, factors included) |
| POST | `/bids/:id/select` | customer selects one offer (locks request) |
| GET | `/merchant/bids` | open requests for the calling shop |
| POST | `/merchant/bids/:id/offers` | accept-at-target / counter |
| POST | `/merchant/bids/:id/reject` | decline |

## Orders

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/orders/checkout` | `{ offerId }` (after selection) or `{ shopId, items[] }` (fixed) |
| GET | `/orders` / `/orders/:id` | customer |
| GET | `/orders/:id/tracking` | CUSTOMER/MERCHANT/RIDER/ADMIN (order participants). Rider pin (`lat`/`lng` + `job_status`) is live for the whole post-acceptance journey (`LIVE_TRACKING_JOB_STATUSES`: HEADING_TO_SHOP … ARRIVED_AT_CUSTOMER); null before acceptance. `rider.location.updated` is emitted to both the customer and the shop on every accepted-leg position update |
| POST | `/orders/:id/pay` | demo UPI confirm: `AWAITING_PAYMENT → CONFIRMED` |
| POST | `/orders/:id/cancel` | customer requests cancellation |
| GET | `/merchant/orders` | shop queue |
| GET | `/merchant/orders/:id` | shop view |
| PATCH | `/merchant/orders/:id/status` | `SHOP_ACCEPTED → PREPARING → READY_FOR_PICKUP`, or `CANCELLED` |

Payment methods: `COD` goes straight to `CONFIRMED`. `UPI` creates the order in
`AWAITING_PAYMENT` (gateway stub); the shop is not notified and no job is
created until `/orders/:id/pay` simulates the gateway callback.

## Order codes

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/order-codes/:id/pickup/reveal` | shop reveals pickup OTP (rotates) |
| POST | `/order-codes/:id/delivery/reveal` | customer reveals delivery OTP (rotates) |

## Delivery

| Method | Path | Notes |
| --- | --- | --- |
| PATCH | `/riders/availability` | `{ isOnline }` |
| POST | `/riders/location` | `{ lat, lng }` → broadcast to customer |
| GET | `/riders/earnings` | lifetime/today/week + recent payouts |
| GET | `/delivery/jobs` | `{ available, active }` |
| GET | `/delivery/jobs/:id` | job detail |
| POST | `/delivery/jobs/:id/accept` | atomic CAS; 409 if taken |
| POST | `/delivery/jobs/:id/arrive` | at shop |
| POST | `/delivery/jobs/:id/pickup` | `{ otp }` pickup code |
| POST | `/delivery/jobs/:id/start` | `PICKED_UP → OUT_FOR_DELIVERY` |
| POST | `/delivery/jobs/:id/deliver` | `{ otp }` delivery code → settle |

Rider job state machine: `OFFERED → HEADING_TO_SHOP → ARRIVED_AT_SHOP →
PICKED_UP → HEADING_TO_CUSTOMER → ARRIVED_AT_CUSTOMER → DELIVERED`. `deliver`
auto-chains the arrival steps when the rider has not sent them.

## Admin

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/admin/dashboard` | today/live/lifetime + config |
| GET | `/admin/shops` / `PATCH /admin/shops/:id` | approve / suspend |
| GET | `/admin/orders` | order list |
| GET | `/admin/requests` | price requests |
| GET/PATCH | `/admin/config` | read / update tunables |
| GET | `/admin/ledger/:orderId` | settlement rows |
| GET | `/admin/audit` | audit log |
| GET | `/admin/riders` | rider list |
| PATCH | `/admin/products/:id` | product moderation |

## Realtime

Socket.IO (`/rt` namespace), authenticated with the same access token. Rooms:
`user:<id>`, `shop:<id>`, `rider:<id>`, `role:<role>`.

Emitted: `bid.request.created`, `bid.request.cancelled`, `bid.offer.created`,
`bid.offer.selected`, `bid.offer.expired`, `order.created`, `order.confirmed`,
`order.updated`, `rider.job.offered`, `rider.job.accepted`, `order.picked_up`,
`order.out_for_delivery`, `order.delivered`, `rider.location.updated`.

Events are notifications of state change, never the source of truth — clients
refetch after reconnect.
