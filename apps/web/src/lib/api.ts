import { apiBase } from "./config";
import {
  identityForToken,
  readSession,
  sameSession,
  writeSession,
  type Session,
  type SessionIdentity,
} from "./session";

export interface ApiErrorShape {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

const BASE = apiBase();

interface ApiOptions {
  method?: string;
  token?: string | null;
  body?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
  responseType?: "json" | "blob";
}

interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
}

function newIdempotencyKey(scope: string): string {
  const random = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
  return `${scope}-${random}`;
}

async function request<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = "GET", token, body, idempotencyKey, signal } = options;
  const headers: Record<string, string> = {};
  const multipart = typeof FormData !== "undefined" && body instanceof FormData;
  // The browser supplies the multipart boundary. FormData and its Blob parts
  // remain reusable when api() retries this same options object after refresh.
  if (body !== undefined && !multipart) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;

  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : multipart ? (body as FormData) : JSON.stringify(body),
    signal,
  });

  if (response.ok && options.responseType === "blob") return (await response.blob()) as T;

  const text = await response.text();
  let payload: any = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }

  if (!response.ok) {
    const error: ApiErrorShape | undefined = payload?.error;
    throw new ApiError(
      response.status,
      error?.code ?? "request_failed",
      error?.message ?? `Request failed (${response.status})`,
      error?.details,
    );
  }
  return payload as T;
}

function isAuthenticationError(error: unknown, token: string | null | undefined): error is ApiError {
  return Boolean(token) && error instanceof ApiError && error.status === 401;
}

function identityOf(session: Session): SessionIdentity {
  return { generation: session.generation, userId: session.user.id };
}

function sessionChangedError(): ApiError {
  return new ApiError(401, "session_changed", "Your login changed. Please retry the request.");
}

function discardRotatedToken(refreshToken: string): void {
  // Best effort server revocation; the token is never persisted either way.
  void request("/auth/logout", { method: "POST", body: { refreshToken } }).catch(() => undefined);
}

const refreshInFlight = new Map<string, Promise<Session>>();

/** Refreshes once per login generation across concurrent requests. */
export function refreshAuthSession(): Promise<Session> {
  const session = readSession();
  if (!session?.refreshToken) {
    return Promise.reject(new ApiError(401, "session_expired", "Please sign in again."));
  }
  const identity = identityOf(session);
  const key = `${identity.generation}:${identity.userId}`;
  const existing = refreshInFlight.get(key);
  if (existing) return existing;

  let inFlight: Promise<Session> | null = null;
  inFlight = (async () => {
    try {
      const next = await request<RefreshResponse>("/auth/refresh", {
        method: "POST",
        body: { refreshToken: session.refreshToken },
      });
      const latest = readSession();
      if (!latest || !sameSession(identity, identityOf(latest))) {
        discardRotatedToken(next.refreshToken);
        throw sessionChangedError();
      }
      // Another tab may have rotated this same login while the request ran.
      if (latest.refreshToken !== session.refreshToken) return latest;

      const refreshed: Session = {
        ...session,
        accessToken: next.accessToken,
        refreshToken: next.refreshToken,
      };
      writeSession(refreshed);
      return refreshed;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && error.code !== "session_changed") {
        const latest = readSession();
        if (latest && sameSession(identity, identityOf(latest))) {
          if (latest.refreshToken !== session.refreshToken) return latest;
          writeSession(null);
        }
        // Logout/account switch already owns the current session; do not clear it.
      }
      // Network failures keep the session so a temporary outage cannot log out.
      throw error;
    } finally {
      if (refreshInFlight.get(key) === inFlight) refreshInFlight.delete(key);
    }
  })();

  refreshInFlight.set(key, inFlight);
  return inFlight;
}

export async function api<T = any>(path: string, options: ApiOptions = {}): Promise<T> {
  const originIdentity = options.token ? identityForToken(options.token) : null;
  try {
    return await request<T>(path, options);
  } catch (error) {
    if (!isAuthenticationError(error, options.token) || !originIdentity) throw error;

    const stored = readSession();
    // Never replay a pending GET or mutation after logout/account switch.
    if (!stored || !sameSession(originIdentity, identityOf(stored))) throw error;

    // A different tab or an earlier request may have rotated this same login.
    if (stored.accessToken !== options.token) {
      try {
        return await request<T>(path, { ...options, token: stored.accessToken });
      } catch (retryError) {
        if (!isAuthenticationError(retryError, stored.accessToken)) throw retryError;
      }
    }

    const current = readSession();
    if (!current || !sameSession(originIdentity, identityOf(current))) throw error;
    const refreshed = await refreshAuthSession();
    if (!sameSession(originIdentity, identityOf(refreshed))) throw error;
    return request<T>(path, { ...options, token: refreshed.accessToken });
  }
}

export function idempotencyKey(scope: string): string {
  return newIdempotencyKey(scope);
}

export async function loginWithOtp(phone: string, role: string) {
  const request = await api<{ requestId: string; phone: string; devCode?: string; expiresAt: string }>(
    "/auth/otp/request",
    { method: "POST", body: { phone, role } },
  );
  const code = request.devCode ?? window.prompt("Enter the OTP sent to your phone") ?? "";
  const session = await api<{
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    user: { id: string; phone: string; role: string };
  }>("/auth/otp/verify", { method: "POST", body: { requestId: request.requestId, code } });
  return session;
}
