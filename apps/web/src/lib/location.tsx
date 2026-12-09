import { createContext, useCallback, useContext, useMemo, useState } from "react";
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
  useMyLocation: () => void;
  setLabel: (label: string) => void;
}

const STORAGE_KEY = "nego.location";
const LocationContext = createContext<LocationState | null>(null);

function read(): Coords {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Coords;
      if (Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng)) return parsed;
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_LOCATION;
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<Coords>(read);
  const [locating, setLocating] = useState(false);

  const useMyLocation = useCallback(() => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next: Coords = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          label: "Current location",
        };
        setLocation(next);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        setLocating(false);
      },
      () => setLocating(false),
      { timeout: 8000, maximumAge: 60_000 },
    );
  }, []);

  const setLabel = useCallback((label: string) => {
    setLocation((current) => {
      const next = { ...current, label };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ location, locating, useMyLocation, setLabel }),
    [location, locating, useMyLocation, setLabel],
  );
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation(): LocationState {
  const context = useContext(LocationContext);
  if (!context) throw new Error("useLocation must be used inside LocationProvider");
  return context;
}
