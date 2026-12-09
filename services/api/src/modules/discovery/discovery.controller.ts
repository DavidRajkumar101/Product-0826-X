import { Controller, Get, Query } from "@nestjs/common";
import { Public } from "../../common/auth";
import { AppError } from "../../common/errors";
import { DiscoveryService } from "./discovery.service";

function coordinate(value: string | undefined, name: string, min: number, max: number): number {
  const parsed = Number(value);
  if (value === undefined || !Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw AppError.badRequest("invalid_coordinate", `${name} is required and must be between ${min} and ${max}`);
  }
  return parsed;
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
