import { DurableObject } from "cloudflare:workers";

const API_PORT = 3000;

/** Proxies public API traffic to the packaged NestJS + PostgreSQL container. */
export class NegoApiContainer extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    const container = this.ctx.container!;
    if (!container.running) {
      // Default scheduling policy: image and instance size come from Wrangler.
      container.start();
    }

    const port = container.getTcpPort(API_PORT);

    // Postgres migration + seed can take a little while on the first boot.
    for (let attempt = 0; attempt < 150; attempt++) {
      try {
        const response = await port.fetch("http://container/api/v1/health", {
          signal: AbortSignal.timeout(1500),
        });
        await response.body?.cancel();
        if (response.ok) return forward(request, port);
      } catch {
        // The HTTP server is not listening yet; retry readiness only.
      }
      await scheduler.wait(200);
    }

    return new Response("nego API container is not ready", { status: 503 });
  }
}

function forward(request: Request, port: Fetcher): Promise<Response> {
  const url = new URL(request.url);
  url.protocol = "http:";
  url.host = "container";
  const forwarded = new Request(url, request);
  forwarded.headers.delete("host");
  return port.fetch(forwarded);
}

export default {
  async fetch(request: Request, env: { NEGO_API: DurableObjectNamespace<NegoApiContainer> }) {
    return env.NEGO_API.getByName("singleton").fetch(request);
  },
};
