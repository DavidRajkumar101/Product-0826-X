import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import type { Request, Response } from "express";
import { AppConfig } from "../config/app-config";
import { AppError } from "./errors";

/**
 * Sliding-window rate limit for state-changing requests, keyed by user when
 * authenticated and by IP otherwise. In-memory per process: fine for a single
 * API instance; use a shared store when running multiple replicas.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly hits = new Map<string, number[]>();
  private readonly sweeper = setInterval(() => this.sweep(), 60_000);

  constructor(private readonly config: AppConfig) {
    this.sweeper.unref?.();
  }

  private sweep() {
    const cutoff = Date.now() - this.config.rateLimitWindowSeconds * 1000;
    for (const [key, stamps] of this.hits) {
      const kept = stamps.filter((stamp) => stamp > cutoff);
      if (kept.length === 0) this.hits.delete(key);
      else this.hits.set(key, kept);
    }
  }

  canActivate(context: ExecutionContext): boolean {
    if (!this.config.rateLimitEnabled) return true;
    const request = context.switchToHttp().getRequest<Request & { user?: { id: string } }>();
    const response = context.switchToHttp().getResponse<Response>();
    if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") return true;
    if (request.path.endsWith("/health") || request.path.endsWith("/metrics")) return true;

    // Keyed by user+method+path so a busy but varied client is not throttled;
    // hammering one mutation endpoint is.
    const route = request.path.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ":id");
    const key = `${request.user?.id ?? request.ip ?? "unknown"}:${request.method}:${route}`;
    const windowMs = this.config.rateLimitWindowSeconds * 1000;
    const now = Date.now();
    const stamps = (this.hits.get(key) ?? []).filter((stamp) => stamp > now - windowMs);
    if (stamps.length >= this.config.rateLimitMaxRequests) {
      const retryAfter = Math.ceil(((stamps[0] ?? now) + windowMs - now) / 1000);
      response.setHeader("retry-after", String(retryAfter));
      throw AppError.tooManyRequests("rate_limited", `Too many requests, slow down (retry after ${retryAfter}s)`);
    }
    stamps.push(now);
    this.hits.set(key, stamps);
    return true;
  }
}
