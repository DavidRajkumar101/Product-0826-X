# Current-location address display — design

**Date:** 2026-12-12
**Status:** approved by the user

## Intent

When a customer taps the location button, show where they actually are rather than the generic label `Current location` or the T. Nagar demo fallback.

## Goals

- Request a fresh, high-accuracy position on web and native Android.
- Convert the coordinates into a readable road/area/city address.
- Keep the full address visible in the nearby-shops context and accessible from the location button.
- Show exact coordinates if address lookup fails; show actionable errors if GPS fails.
- Preserve the existing Chennai demo fallback only before a real position is obtained.

## Non-goals

- Continuous background tracking or storing location history.
- Adding Google Maps/Geocoding credentials or billing.
- Expanding shop serviceability beyond the current pilot inventory.

## Constraints

- Android needs declared coarse/fine permissions and the Capacitor Geolocation plugin.
- Reverse geocoding is a user-initiated, low-frequency request to OpenStreetMap Nominatim; no autocomplete or polling.
- Coordinates and address remain local except for the necessary discovery and reverse-geocoding requests.

## Approaches

1. **OpenStreetMap Nominatim (selected):** no new API key, consistent with existing Leaflet/OSM maps, suitable for single user-initiated lookups. Public-service availability is not guaranteed, so coordinates remain the fallback.
2. **Google Geocoding:** rejected for this change because it needs a new key, restrictions, and possible billing.
3. **Coordinates only:** rejected as the primary display because the user explicitly asked what/where the current location is; retained as the resilient fallback.

## Implementation

- Keep the existing location provider as the single source of coordinates and label.
- After GPS succeeds, immediately store valid coordinates, request `zoom=18` reverse-geocoding with address details, then replace the coordinate fallback label with the returned display address.
- Constrain the top-bar label with ellipsis while exposing the full address in its tooltip and nearby-shops text.
- Do not turn an address-service failure into a GPS failure.

## Verification

- Web build/typecheck and Android debug build.
- Mock a known GPS position and address response; confirm coordinates, label, persistence, and discovery query.
- Mock reverse-geocoding failure; confirm exact coordinates remain visible and discovery still works.
- Mock GPS permission denial; confirm actionable error UI.
- Repeat expired-access-token recovery on Bids and Orders, then deploy IIS/Cloudflare and sync/rebuild Android.
