import { apiBase } from "./config";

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

function newIdempotencyKey(scope: string): string {
  const random = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
  return `${scope}-${random}`;
}

export async function api<T = any>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
    idempotencyKey?: string;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const { method = "GET", token, body, idempotencyKey, signal } = options;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;

  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });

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
