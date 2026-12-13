import { Controller, Get, Query } from "@nestjs/common";
import { Public, Roles } from "../../common/auth";
import { AppError } from "../../common/errors";
import { DiscoveryService } from "./discovery.service";

function coordinate(value: string | undefined, name: string, min: number, max: number): number {
  const parsed = Number(value);
  if (value === undefined || !Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw AppError.badRequest("invalid_coordinate", `${name} is required and must be between ${min} and ${max}`);
  }
  return parsed;
}

function optionalRadius(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw AppError.badRequest("invalid_radius", "radiusM must be a number");
  return parsed;
}

function shopId(value: string | undefined): string {
  if (!value || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw AppError.badRequest("invalid_shop", "shopId is required and must be a UUID");
  }
  return value;
}

@Controller("discovery")
export class DiscoveryController {
  constructor(private readonly discovery: DiscoveryService) {}

  @Public()
  @Get("shops")
  shops(
    @Query("lat") lat?: string,
    @Query("lng") lng?: string,
    @Query("radiusM") radiusM?: string,
    @Query("limit") limit?: string,
  ) {
    return this.discovery.nearby({
      lat: coordinate(lat, "lat", -90, 90),
      lng: coordinate(lng, "lng", -180, 180),
      radiusM: radiusM ? Number(radiusM) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Roles("CUSTOMER", "MERCHANT")
  @Get("riders/count")
  riderCount(@Query("shopId") shopIdParam?: string, @Query("radiusM") radiusM?: string) {
    return this.discovery.riderCountNearShop({
      shopId: shopId(shopIdParam),
      radiusM: optionalRadius(radiusM),
    });
  }

  @Roles("CUSTOMER", "MERCHANT")
  @Get("riders")
  riders(
    @Query("lat") lat?: string,
    @Query("lng") lng?: string,
    @Query("radiusM") radiusM?: string,
    @Query("limit") limit?: string,
  ) {
    return this.discovery.nearbyRiders({
      lat: coordinate(lat, "lat", -90, 90),
      lng: coordinate(lng, "lng", -180, 180),
      radiusM: optionalRadius(radiusM),
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Public()
  @Get("serviceability")
  serviceability(
    @Query("lat") lat?: string,
    @Query("lng") lng?: string,
    @Query("radiusM") radiusM?: string,
  ) {
    return this.discovery.serviceability({
      lat: coordinate(lat, "lat", -90, 90),
      lng: coordinate(lng, "lng", -180, 180),
      radiusM: radiusM ? Number(radiusM) : undefined,
    });
  }
}
