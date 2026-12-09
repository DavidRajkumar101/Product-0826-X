# Bidding engine

## Modes

| Mode | Customer supplies | Shops may | Result |
| --- | --- | --- | --- |
| `FIXED` | shop + items | — | immediate checkout at listed price |
| `BID` | items + target unit price | accept / counter / reject | offers to compare |
| `QUOTE` | items only | quote any price | offers to compare |

## Defaults (pilot, tunable in `platform_config`)

| Setting | Value |
| --- | --- |
| Shop discovery radius | 1000 m |
| Bidding window | 120 s |
| Offer validity after submission | 120 s |
| Counter-offers | enabled |
| Stock reservation | at order confirmation |
| Rider allocation | after order confirmation |
| Rider payout | platform-calculated, not rider-bid |

## Request lifecycle

```
SUBMITTED → SHOPS_NOTIFIED → OFFERS_RECEIVED → SELECTION_PENDING → SELECTED → (order created)
                          ↘ EXPIRED
      ↘ CANCELLED
```

Expiry is swept in-process every 30 s; open requests and offers move to
`EXPIRED` when their window closes.

## Offer lifecycle

```
SUBMITTED → ACCEPTED_AT_TARGET | COUNTERED | REJECTED | WITHDRAWN | EXPIRED
ACCEPTED_AT_TARGET | COUNTERED → SELECTED → (order created)
                              ↘ INVALIDATED (stock/eligibility change)
```

One live offer per shop per request (upserted on `(request_id, shop_id)`); a
counter replaces the previous offer. Only one offer per request may reach
`SELECTED`.

## Validation rules (enforced in `packages/domain/bidding-rules.ts`)

Customer request:
- authenticated, active, location inside a serviceable area
- product active; quantity within `[1, maxQuantity]`
- `BID` requires `targetUnitPrice > 0`; `QUOTE` must not send one
- no duplicate open request for the same basket within the cooldown window

Shop eligibility:
- approved, active, open (or scheduled), inside radius
- lists **all** requested products with sufficient stock
- under its concurrent-request cap, not suspended

Shop offer:
- request still open and inside its window
- at least one line; every line references a request item
- `unitPrice >= shop_products.min_price_paise` (merchant guardrail)
- `unitPrice` and totals are `> 0`
- offer expiry `<= request expiry`

## Ranking (why not cheapest-only)

`packages/domain/offer-ranking.ts` produces a transparent score:

```
score = w_price·normalised(totalLandedCost)
      + w_distance·normalised(distanceM)
      + w_rating·(1 − normalised(rating))
      + w_eta·normalised(etaMinutes)
```

Weights ship as config (`PRICE 0.5, DISTANCE 0.2, RATING 0.15, ETA 0.15`).
The response always includes the factors and their normalised values so the
customer can see **why** an offer is recommended. Ranking never hides an offer.

## Concurrency guarantees

- Offer mutation: `SELECT ... FOR UPDATE` on the offer row.
- Selection: single transaction; siblings move to `INVALIDATED`.
- Checkout: row-level lock on `inventory_reservations` target rows; unique
  constraint on `inventory_reservations (shop_product_id, order_id)`.
- Rider accept: compare-and-set on `delivery_jobs.status`.
- Every mutation writes `bidding_events` / `audit_logs` with actor and timestamp.
- Requests and offers are rate-limited per user and per shop.

## Anti-abuse

- Max open requests per customer (configurable, default 3).
- Max offers per shop per request (default 1, counter replaces).
- Velocity check on repeated identical bids; flags go to admin review, never
  silent rejection.

## Deliberately not in MVP

- Multi-shop basket splitting
- Group buying
- Withdrawable wallet
- Rider bidding on price
- Automatic shop pre-selection
