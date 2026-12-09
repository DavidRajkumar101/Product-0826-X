import { Injectable } from "@nestjs/common";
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
