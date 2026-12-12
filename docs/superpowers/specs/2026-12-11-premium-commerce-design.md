# Premium commerce capabilities design

## Intent
Make nego feel premium throughout the customer journey while adding three practical capabilities: useful live delivery maps, real online payments, and order-scoped customer/rider communication including voice notes.

## Decisions
- Keep the existing dark magenta/yellow identity, Playfair Display headings and Inter body copy. Use responsive image-led product cards, subtle motion, glass surfaces and time-aware content; respect reduced-motion preferences.
- Use keyless OpenStreetMap tiles with a dark CSS treatment and OSRM GeoJSON road geometry. Rider updates must not repeatedly reset a user's map viewport.
- Use Razorpay Standard Checkout for UPI/cards/net banking. The server creates gateway orders and verifies the checkout signature before confirming an order. Keep the existing demo payment flow only when Razorpay is not configured. Real keys remain deployment configuration.
- Scope chat to one order's customer and assigned rider. Support real-time text and short voice notes, with participant authorization on list, send and audio download. Store bounded voice data in PostgreSQL so IIS/local deployment needs no new file service.
- No real payment charge or SMS credential setup will be attempted without user credentials. Existing fixed-price, COD, bidding and settlement behavior must remain intact.

## Alternatives considered
- Stripe Checkout: strong hosted flow, but Razorpay is a better fit for India-first UPI and local payment methods.
- Socket-only chat with local audio files: simpler initially, but messages would not survive cleanly and IIS process restarts/multi-instance storage would be fragile.
- CARTO dark tiles: visually suitable, but browser verification returned API-key placeholder tiles; keyless OSM with a dark treatment is reliable and credential-free.
- Default light OSM tiles: functional but visually inconsistent with the premium dark application.

## Verification
TypeScript builds, domain tests, backend payment signature tests, chat authorization tests where practical, full marketplace E2E, browser smoke tests for storefront/cart/map/chat, then Cloudflare deployment and public E2E.
