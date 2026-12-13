import { api, idempotencyKey } from "./api";
import { devicePosition, locationErrorMessage } from "./location";

export type LocationSource = "GPS" | "GOOGLE_MAPS" | "MANUAL";

export interface LocationDraft {
  lat: number;
  lng: number;
  label: string;
  source: LocationSource;
  accuracyM?: number;
}

export interface ResolvedMapLink {
  lat: number | null;
  lng: number | null;
  label: string | null;
  sourceUrl: string;
  requiresPin: boolean;
}

export interface LocationMessageData {
  lat: number;
  lng: number;
  label: string | null;
  accuracyM: number | null;
  source: LocationSource;
  googleMapsUrl: string;
}

export async function currentLocationDraft(): Promise<LocationDraft> {
  try {
    const position = await devicePosition();
    const lat = position.coords.latitude;
    const lng = position.coords.longitude;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      throw new Error("Invalid location coordinates");
    }
    return {
      lat,
      lng,
      label: "Current GPS location",
      source: "GPS",
      accuracyM: position.coords.accuracy,
    };
  } catch (error) {
    throw new Error(locationErrorMessage(error));
  }
}

export async function resolveMapLink(token: string, url: string, signal?: AbortSignal): Promise<ResolvedMapLink> {
  return api<ResolvedMapLink>("/locations/resolve", {
    method: "POST",
    token,
    body: { url },
    signal,
  });
}

export async function sendLocationMessage(orderId: string, token: string, draft: LocationDraft, key?: string) {
  return api(`/orders/${orderId}/messages/location`, {
    method: "POST",
    token,
    idempotencyKey: key ?? idempotencyKey("chat-location"),
    body: {
      lat: draft.lat,
      lng: draft.lng,
      label: draft.label.trim() || undefined,
      source: draft.source,
      accuracyM: draft.accuracyM,
    },
  });
}

export function locationSourceLabel(source: LocationSource): string {
  return source === "GPS" ? "Current GPS" : source === "GOOGLE_MAPS" ? "Google Maps" : "Adjusted pin";
}
