const ORIGIN_KEY = "origin";
const API_PREFIXES = ["/api/", "/socket.io/"];

function errorResponse(message, status = 503) {
  return Response.json(
    {
      statusCode: status,
      error: status === 503 ? "Service Unavailable" : "Unauthorized",
      message,
    },
    {
      status,
      headers: { "cache-control": "no-store" },
    },
  );
}

function normalizeOrigin(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim().replace(/\/+$/, ""));
    if (url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

async function handleOriginSync(request, env) {
  if (request.method !== "POST") {
    return errorResponse("Use POST to update the API origin.", 401);
  }

  const expected = env.ORIGIN_SYNC_TOKEN;
  const authorization = request.headers.get("authorization") || "";
  if (!expected || authorization !== `Bearer ${expected}`) {
    return errorResponse("Invalid origin sync token.", 401);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return Response.json(
      { statusCode: 400, error: "Bad Request", message: "Invalid JSON body." },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }

  const origin = normalizeOrigin(payload?.origin);
  if (!origin) {
    return Response.json(
      { statusCode: 400, error: "Bad Request", message: "A valid HTTPS origin is required." },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }

  await env.NEGO_API_ORIGIN.put(ORIGIN_KEY, origin);
  return Response.json(
    { ok: true, origin },
    { headers: { "cache-control": "no-store" } },
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/__nego/origin") {
      return handleOriginSync(request, env);
    }

    if (API_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
      const origin = await env.NEGO_API_ORIGIN.get(ORIGIN_KEY);
      if (!origin) {
        return errorResponse("API origin is not configured yet.");
      }

      let upstream;
      try {
        upstream = new URL(origin);
      } catch {
        return errorResponse("API origin is invalid.");
      }

      const target = new URL(request.url);
      target.protocol = upstream.protocol;
      target.host = upstream.host;

      // Preserve the method, headers (including WebSocket Upgrade), body and
      // redirect mode. The backend remains responsible for auth, CORS and
      // cache-control headers.
      return fetch(new Request(target.toString(), request));
    }

    return env.ASSETS.fetch(request);
  },
};
