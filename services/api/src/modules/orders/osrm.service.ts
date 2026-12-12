import { Injectable } from "@nestjs/common";
import { AppConfig } from "../../config/app-config";

export interface RouteEstimate {
  distanceM: number;
  durationSeconds: number;
  path: { lat: number; lng: number }[];
}

/** Calls the open-source OSRM routing engine for road distance and ETA. */
@Injectable()
export class OsrmService {
  constructor(private readonly config: AppConfig) {}

  async route(
    from: { lat: number; lng: number },
    to: { lat: number; lng: number },
  ): Promise<RouteEstimate> {
    const coordinates = `${from.lng},${from.lat};${to.lng},${to.lat}`;
    const response = await fetch(`${this.config.osrmBaseUrl}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`OSRM returned ${response.status}`);
    const data = (await response.json()) as {
      code: string;
      routes?: {
        distance: number;
        duration: number;
        geometry?: { coordinates?: [number, number][] };
      }[];
    };
    if (data.code !== "Ok" || !data.routes?.[0]) {
      throw new Error("OSRM could not find a route");
    }
    const route = data.routes[0];
    return {
      distanceM: Math.round(route.distance),
      durationSeconds: Math.round(route.duration),
      path: (route.geometry?.coordinates ?? []).map(([lng, lat]) => ({ lat, lng })),
    };
  }
}
