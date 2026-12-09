/**
 * Distance helpers. Straight-line distance is used for candidate discovery;
 * road distance and ETA come from the routing provider and are labelled
 * separately everywhere they surface.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_M = 6_371_008.8;

export function assertLatLng(point: LatLng): LatLng {
  const { lat, lng } = point;
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new Error(`invalid latitude: ${lat}`);
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) throw new Error(`invalid longitude: ${lng}`);
  return point;
}

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversineMeters(a: LatLng, b: LatLng): number {
  assertLatLng(a);
  assertLatLng(b);
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

/** Cheap pre-filter box for a radius, before exact distance comparison. */
export function boundingBox(center: LatLng, radiusM: number): BoundingBox {
  assertLatLng(center);
  if (!(radiusM > 0)) throw new Error(`radius must be positive, received ${radiusM}`);
  const latDelta = (radiusM / EARTH_RADIUS_M) * (180 / Math.PI);
  const cosLat = Math.cos(toRadians(center.lat));
  const lngDelta = radiusM / (EARTH_RADIUS_M * Math.max(cosLat, 1e-6)) * (180 / Math.PI);
  return {
    minLat: Math.max(-90, center.lat - latDelta),
    maxLat: Math.min(90, center.lat + latDelta),
    minLng: Math.max(-180, center.lng - lngDelta),
    maxLng: Math.min(180, center.lng + lngDelta),
  };
}

export function isWithinRadius(center: LatLng, point: LatLng, radiusM: number): boolean {
  return haversineMeters(center, point) <= radiusM;
}
