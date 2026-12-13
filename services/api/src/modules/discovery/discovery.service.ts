import { Injectable } from "@nestjs/common";
import { BUSY_DELIVERY_STATUSES } from "@nego/domain";
import { AppError } from "../../common/errors";
import { AppConfig } from "../../config/app-config";
import { Db } from "../../db/db.service";
import { CatalogService, type ShopRow } from "../catalog/catalog.service";

@Injectable()
export class DiscoveryService {
  constructor(
    private readonly db: Db,
    private readonly catalog: CatalogService,
    private readonly config: AppConfig,
  ) {}

  async nearby(input: { lat: number; lng: number; radiusM?: number; limit?: number }) {
    const radiusM = Math.min(Math.max(input.radiusM ?? this.config.shopDiscoveryRadiusM, 100), 10_000);
    const limit = Math.min(Math.max(input.limit ?? 20, 1), 50);

    const shops = await this.db.query<ShopRow>(
      `SELECT s.*,
              earth_distance(ll_to_earth($1, $2), ll_to_earth(s.lat, s.lng)) AS distance_m,
              (SELECT count(*)::int FROM shop_products sp
                WHERE sp.shop_id = s.id AND sp.is_available AND sp.stock_qty > 0) AS listing_count
         FROM shops s
        WHERE s.status = 'APPROVED'
          AND s.is_active
          AND ll_to_earth(s.lat, s.lng) <@ earth_box(ll_to_earth($1, $2), $3::float8)
          AND earth_distance(ll_to_earth($1, $2), ll_to_earth(s.lat, s.lng)) <= $3::float8
        ORDER BY (CASE WHEN s.is_open THEN 0 ELSE 1 END), distance_m
        LIMIT $4`,
      [input.lat, input.lng, radiusM, limit],
    );

    return {
      center: { lat: input.lat, lng: input.lng },
      radiusM,
      distanceKind: "straight_line" as const,
      items: shops.map((shop) => ({
        ...this.catalog.presentShop(shop),
        listingCount: (shop as ShopRow & { listing_count?: number }).listing_count ?? 0,
      })),
    };
  }

  /**
   * Coarse nearby-riders list for signed-in customers/merchants. Never returns
   * coordinates or user ids; distance is rounded down to 500 m bands.
   */
  async nearbyRiders(input: { lat: number; lng: number; radiusM?: number; limit?: number }) {
    const radiusM = Math.min(Math.max(input.radiusM ?? this.config.riderDiscoveryRadiusM, 100), 10_000);
    const limit = Math.min(Math.max(input.limit ?? 20, 1), 50);

    const rows = await this.db.query<{
      display_name: string | null;
      vehicle_type: string;
      rating: string;
      rating_count: number;
      last_location_at: Date | null;
      distance_m: number;
      busy: boolean;
    }>(
      `SELECT rp.display_name, rp.vehicle_type, rp.rating::text AS rating, rp.rating_count,
              rp.last_location_at,
              earth_distance(ll_to_earth($1, $2), ll_to_earth(rp.current_lat, rp.current_lng)) AS distance_m,
              EXISTS (SELECT 1 FROM delivery_jobs j
                       WHERE j.rider_id = rp.user_id AND j.status = ANY($5::text[])) AS busy
         FROM rider_profiles rp
        WHERE rp.is_online AND rp.kyc_status = 'APPROVED'
          AND rp.current_lat IS NOT NULL AND rp.current_lng IS NOT NULL
          AND ll_to_earth(rp.current_lat, rp.current_lng) <@ earth_box(ll_to_earth($1, $2), $3::float8)
          AND earth_distance(ll_to_earth($1, $2), ll_to_earth(rp.current_lat, rp.current_lng)) <= $3::float8
        ORDER BY distance_m
        LIMIT $4`,
      [input.lat, input.lng, radiusM, limit, [...BUSY_DELIVERY_STATUSES]],
    );

    return {
      center: { lat: input.lat, lng: input.lng },
      radiusM,
      distanceKind: "straight_line" as const,
      items: rows.map((row) => ({
        displayName: row.display_name,
        vehicleType: row.vehicle_type,
        rating: Number(row.rating),
        ratingCount: row.rating_count,
        busy: row.busy,
        lastLocationAt: row.last_location_at ? row.last_location_at.toISOString() : null,
        distanceBandM: Math.floor(row.distance_m / 500) * 500,
      })),
    };
  }

  /**
   * Availability counts around a shop: how many approved riders are online in
   * the radius, and how many of those are free (no active delivery job).
   * Numbers only — no identities, no coordinates.
   */
  async riderCountNearShop(input: { shopId: string; radiusM?: number }) {
    const shop = await this.db.one<{ lat: number; lng: number }>(
      "SELECT lat, lng FROM shops WHERE id = $1",
      [input.shopId],
    );
    if (!shop) throw AppError.notFound("shop_not_found", "Shop not found");
    const radiusM = Math.min(Math.max(input.radiusM ?? this.config.riderDiscoveryRadiusM, 100), 10_000);

    const row = await this.db.one<{ online_count: string; available_count: string }>(
      `SELECT count(*) FILTER (WHERE rp.is_online)::text AS online_count,
              count(*) FILTER (WHERE rp.is_online AND NOT EXISTS (
                SELECT 1 FROM delivery_jobs j
                 WHERE j.rider_id = rp.user_id AND j.status = ANY($4::text[])))::text AS available_count
         FROM rider_profiles rp
        WHERE rp.kyc_status = 'APPROVED'
          AND rp.current_lat IS NOT NULL AND rp.current_lng IS NOT NULL
          AND ll_to_earth(rp.current_lat, rp.current_lng) <@ earth_box(ll_to_earth($1, $2), $3::float8)
          AND earth_distance(ll_to_earth($1, $2), ll_to_earth(rp.current_lat, rp.current_lng)) <= $3::float8`,
      [shop.lat, shop.lng, radiusM, [...BUSY_DELIVERY_STATUSES]],
    );

    return {
      shopId: input.shopId,
      radiusM,
      onlineCount: Number(row?.online_count ?? 0),
      availableCount: Number(row?.available_count ?? 0),
    };
  }

  async serviceability(input: { lat: number; lng: number; radiusM?: number }) {
    const radiusM = Math.min(Math.max(input.radiusM ?? this.config.shopDiscoveryRadiusM, 100), 10_000);
    const row = await this.db.one<{ shop_count: string; open_count: string }>(
      `SELECT count(*)::text AS shop_count,
              count(*) FILTER (WHERE s.is_open)::text AS open_count
         FROM shops s
        WHERE s.status = 'APPROVED' AND s.is_active
          AND ll_to_earth(s.lat, s.lng) <@ earth_box(ll_to_earth($1, $2), $3::float8)
          AND earth_distance(ll_to_earth($1, $2), ll_to_earth(s.lat, s.lng)) <= $3::float8`,
      [input.lat, input.lng, radiusM],
    );
    const shopCount = Number(row?.shop_count ?? 0);
    return {
      serviceable: shopCount > 0,
      shopCount,
      openShopCount: Number(row?.open_count ?? 0),
      radiusM,
    };
  }
}
