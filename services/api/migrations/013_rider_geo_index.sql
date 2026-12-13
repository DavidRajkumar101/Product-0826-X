-- Nearby-rider discovery needs a geo index on rider positions. Riders without
-- a current location stay out of the partial index and out of results.

CREATE INDEX IF NOT EXISTS rider_profiles_geo_idx
  ON rider_profiles USING gist (ll_to_earth(current_lat, current_lng))
  WHERE current_lat IS NOT NULL AND current_lng IS NOT NULL;
