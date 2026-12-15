import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

export interface Coords {
  lat: number;
  lng: number;
  label: string;
}

export const DEFAULT_LOCATION: Coords = { lat: 13.0418, lng: 80.2341, label: "T. Nagar, Chennai" };

interface LocationState {
  location: Coords;
  locating: boolean;
  locationError: string | null;
  useMyLocation: () => void;
  setLabel: (label: string) => void;
}

export interface DevicePosition {
  coords: {
    latitude: number;
    longitude: number;
    accuracy?: number;
  };
}

const STORAGE_KEY = "nego.location";
const LOCATION_TIMEOUT_MS = 15_000;
const POSITION_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: LOCATION_TIMEOUT_MS,
  maximumAge: 0,
};
const LocationContext = createContext<LocationState | null>(null);

function read(): Coords {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Coords;
      if (Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng)) return parsed;
    }
  } catch {
    // Use the demo fallback when storage is unavailable or malformed.
  }
  return DEFAULT_LOCATION;
}

export function locationErrorMessage(error: unknown): string {
  const code = typeof error === "object" && error && "code" in error
    ? Number((error as { code?: unknown }).code)
    : 0;
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  if (code === 1 || message.includes("denied") || message.includes("permission")) {
    return "Location permission is off. Allow precise location in your browser or Android settings, then retry.";
  }
  if (code === 3 || message.includes("timeout")) {
    return "GPS timed out. Turn on location services and try again from an open area.";
  }
  if (code === 2 || message.includes("disabled") || message.includes("unavailable")) {
    return "Your device location is unavailable. Turn on GPS/location services, then retry.";
  }
  return "Could not get your current location. Check location permission and GPS, then retry.";
}

function browserPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation is unavailable"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, POSITION_OPTIONS);
  });
}

async function nativePosition(): Promise<DevicePosition> {
  let timer: number | undefined;
  const timeout = new Promise<never>((_, reject) => {
    // Capacitor Android ignores PositionOptions.timeout for one-shot fixes.
    timer = window.setTimeout(() => reject(new Error("Location request timeout")), LOCATION_TIMEOUT_MS);
  });
  try {
    return await Promise.race([Geolocation.getCurrentPosition(POSITION_OPTIONS), timeout]);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

export async function devicePosition(): Promise<DevicePosition> {
  if (!Capacitor.isNativePlatform()) return browserPosition();

  let permissions = await Geolocation.checkPermissions();
  if (permissions.location !== "granted" && permissions.coarseLocation !== "granted") {
    permissions = await Geolocation.requestPermissions({ permissions: ["location"] });
  }
  if (permissions.location !== "granted" && permissions.coarseLocation !== "granted") {
    throw new Error("Location permission denied");
  }
  return nativePosition();
}

export async function reverseGeocode(lat: number, lng: number, signal?: AbortSignal): Promise<string> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  const params = new URLSearchParams({
    format: "jsonv2",
    addressdetails: "1",
    zoom: "18",
    lat: String(lat),
    lon: String(lng),
  });
  try {
    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
      headers: { accept: "application/json", "accept-language": "en" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Address lookup failed (${response.status})`);
    const payload = await response.json() as { display_name?: unknown };
    if (typeof payload.display_name !== "string" || !payload.display_name.trim()) {
      throw new Error("Address lookup returned no address");
    }
    return payload.display_name.trim();
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

function persistLocation(location: Coords): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(location));
  } catch {
    // The in-memory location still works when storage is unavailable.
  }
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<Coords>(read);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const locationRequest = useRef(0);
  const locatingRef = useRef(false);

  const useMyLocation = useCallback(() => {
    // A ref keeps this callback stable across locating-state renders. That makes
    // launch detection run once even when React Strict Mode replays the effect.
    if (locatingRef.current) return;
    locatingRef.current = true;
    const requestId = ++locationRequest.current;
    setLocating(true);
    setLocationError(null);
    void (async () => {
      try {
        const position = await devicePosition();
        if (requestId !== locationRequest.current) return;
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
          throw new Error("Invalid location coordinates");
        }
        const coordinates: Coords = {
          lat,
          lng,
          label: `Current location (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        };
        setLocation(coordinates);
        persistLocation(coordinates);
        try {
          const address = await reverseGeocode(lat, lng);
          if (requestId !== locationRequest.current) return;
          const resolved = { ...coordinates, label: address };
          setLocation(resolved);
          persistLocation(resolved);
        } catch {
          // GPS succeeded: keep exact coordinates when only address lookup fails.
        }
      } catch (error) {
        if (requestId === locationRequest.current) setLocationError(locationErrorMessage(error));
      } finally {
        if (requestId === locationRequest.current) {
          locatingRef.current = false;
          setLocating(false);
        }
      }
    })();
  }, []);

  useEffect(() => {
    useMyLocation();
  }, [useMyLocation]);

  const setLabel = useCallback((label: string) => {
    setLocation((current) => {
      const next = { ...current, label };
      persistLocation(next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ location, locating, locationError, useMyLocation, setLabel }),
    [location, locating, locationError, useMyLocation, setLabel],
  );
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation(): LocationState {
  const context = useContext(LocationContext);
  if (!context) throw new Error("useLocation must be used inside LocationProvider");
  return context;
}
