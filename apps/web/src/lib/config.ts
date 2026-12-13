/**
 * Runtime API target resolution.
 *
 * - Web dev (`vite`, port 5173): the dev server proxies /api and /socket.io,
 *   so an empty origin means "same origin".
 * - Static host (IIS, nginx, `vite preview`, …): there is no proxy, so we
 *   derive the API from the page's own origin, pointing at port 3000 on the
 *   same host (the Node API listens on 0.0.0.0:3000 with CORS wide open).
 * - Native Android shell: emulator loopback, overridable for a physical device.
 */

const STORAGE_KEY = "nego.apiBase";
const EMULATOR_HOST = "http://10.0.2.2:3000";
const API_PORT = 3000;

/**
 * True only for `vite dev` / `vite build --mode development` output. Deployed
 * builds (Workers, APK) are production builds, so every dev convenience in the
 * UI (one-tap demo logins, demo-payment labels, dev OTP hints) is compiled
 * out of them — wave 5 go-live.
 */
export const isDevBuild = import.meta.env.DEV === true;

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

function isViteDev(): boolean {
  return window.location.port === "5173";
}

function stripSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

/** Returns the origin (scheme://host:port) to reach the API, or "" for same-origin. */
export function apiOrigin(): string {
  // An explicit runtime choice must work in production/native builds too.
  // This lets a physical device recover from an expired tunnel without an APK rebuild.
  const override = readOverride();
  if (override) return override;
  const fromEnv = import.meta.env.VITE_API_BASE as string | undefined;
  if (fromEnv) return stripSlash(fromEnv);
  if (isNative()) return EMULATOR_HOST;
  if (isViteDev()) return "";
  // IIS serves the SPA on :8080 and reverse-proxies /api/v1 and /socket.io
  // to the NestJS process on :3000, so same-origin is correct there.
  if (window.location.port === "8080") return "";
  const protocol = window.location.protocol === "https:" ? "https" : "http";
  return `${protocol}://${window.location.hostname}:${API_PORT}`;
}

export function apiBase(): string {
  const origin = apiOrigin();
  return `${origin}/api/v1`;
}

/** Socket.IO namespace URL: `/rt` same-origin, or `<origin>/rt` cross-origin. */
export function socketEndpoint(): string {
  const origin = apiOrigin();
  return origin === "" ? "/rt" : `${origin}/rt`;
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
