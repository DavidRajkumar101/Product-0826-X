/**
 * Runtime API target resolution.
 *
 * On the web build the app is served behind a dev proxy (or from the same
 * origin), so an empty base means "same origin". Inside the native Android
 * shell there is no proxy, so we default to the emulator's host loopback
 * (10.0.2.2) and let the user override it with a LAN address for a physical
 * device.
 */

const STORAGE_KEY = "nego.apiBase";
const EMULATOR_HOST = "http://10.0.2.2:3000";

declare global {
  interface Window {
    Capacitor?: {
      isNativePlatform?: () => boolean;
    };
  }
}

function isNative(): boolean {
  return typeof window.Capacitor?.isNativePlatform === "function" && window.Capacitor.isNativePlatform();
}

function stripSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

/** Returns the origin (scheme://host:port) to reach the API, or "" for same-origin. */
export function apiOrigin(): string {
  const fromEnv = import.meta.env.VITE_API_BASE as string | undefined;
  if (fromEnv) return stripSlash(fromEnv);
  const override = readOverride();
  if (override) return override;
  if (isNative()) return EMULATOR_HOST;
  return "";
}

export function apiBase(): string {
  const origin = apiOrigin();
  return `${origin}/api/v1`;
}

export function socketUrl(): string | undefined {
  const origin = apiOrigin();
  return origin === "" ? undefined : origin;
}

function readOverride(): string {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? stripSlash(raw) : "";
  } catch {
    return "";
  }
}

export function getApiOverride(): string {
  return readOverride();
}

export function setApiOverride(value: string): void {
  try {
    const trimmed = value.trim().replace(/\/+$/, "");
    if (trimmed) localStorage.setItem(STORAGE_KEY, trimmed);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage may be unavailable in private mode */
  }
}
