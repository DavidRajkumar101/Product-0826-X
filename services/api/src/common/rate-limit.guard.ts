import { CanActivate, ExecutionContext, Injectable, Logger } from "@nestjs/common";
import type { Request, Response } from "express";
import { AppConfig } from "../config/app-config";
import { Db } from "../db/db.service";
import { AppError } from "./errors";

/**
 * Fixed-window rate limit for state-changing requests, keyed by
 * user+method+route. Default store is Postgres (rate_limit_buckets), so the
 * limit is shared across API replicas; RATE_LIMIT_STORE=memory keeps the old
 * per-process behavior for tests. Reads and health/metrics are exempt.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);
  private readonly memoryHits = new Map<string, { windowStart: number; hits: number }>();
  private readonly sweeper = setInterval(() => void this.sweep(), 60_000);

  constructor(
    private readonly config: AppConfig,
    private readonly db: Db,
  ) {
    this.sweeper.unref?.();
  }

  private async sweep() {
    if (this.config.rateLimitStore !== "db") {
      const cutoff = Date.now() - this.config.rateLimitWindowSeconds * 1000;
      for (const [key, entry] of this.memoryHits) {
        if (entry.windowStart < cutoff) this.memoryHits.delete(key);
      }
      return;
    }
    // Opportunistic pruning of stale buckets (cheap, index-backed).
    await this.db
      .query("DELETE FROM rate_limit_buckets WHERE window_start < now() - interval '1 hour'")
      .catch((error: Error) => this.logger.warn(`rate-limit sweep failed: ${error.message}`));
  }

  private bucketFor(request: Request & { user?: { id: string } }): string {
    const route = request.path.replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      ":id",
    );
    return `${request.user?.id ?? request.ip ?? "unknown"}:${request.method}:${route}`;
  }

  private async recordDb(bucket: string): Promise<{ hits: number; windowStart: Date }> {
    const windowMs = this.config.rateLimitWindowSeconds * 1000;
    const rows = await this.db.query<{ hits: number; window_start: Date }>(
      `INSERT INTO rate_limit_buckets (bucket, window_start, hits)
       VALUES ($1, now(), 1)
       ON CONFLICT (bucket) DO UPDATE SET
         hits = CASE
           WHEN rate_limit_buckets.window_start <= now() - ($2 || ' milliseconds')::interval
             THEN 1 ELSE rate_limit_buckets.hits + 1 END,
         window_start = CASE
           WHEN rate_limit_buckets.window_start <= now() - ($2 || ' milliseconds')::interval
             THEN now() ELSE rate_limit_buckets.window_start END
       RETURNING hits, window_start`,
      [bucket, String(windowMs)],
    );
    const row = rows[0];
    if (!row) throw new Error("rate limit upsert returned no row");
    return { hits: row.hits, windowStart: row.window_start };
  }

  private recordMemory(bucket: string): { hits: number; windowStart: number } {
    const now = Date.now();
    const windowMs = this.config.rateLimitWindowSeconds * 1000;
    const entry = this.memoryHits.get(bucket);
    if (!entry || entry.windowStart <= now - windowMs) {
      this.memoryHits.set(bucket, { windowStart: now, hits: 1 });
      return { hits: 1, windowStart: now };
    }
    entry.hits += 1;
    return entry;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.config.rateLimitEnabled) return true;
    const request = context.switchToHttp().getRequest<Request & { user?: { id: string } }>();
    const response = context.switchToHttp().getResponse<Response>();
    if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") return true;
    if (request.path.endsWith("/health") || request.path.endsWith("/metrics")) return true;

    const bucket = this.bucketFor(request);
    const { hits, windowStart } =
      this.config.rateLimitStore === "db" ? await this.recordDb(bucket) : this.recordMemory(bucket);

    if (hits > this.config.rateLimitMaxRequests) {
      const windowStartMs = windowStart instanceof Date ? windowStart.getTime() : windowStart;
      const retryAfter = Math.max(
        1,
        Math.ceil((windowStartMs + this.config.rateLimitWindowSeconds * 1000 - Date.now()) / 1000),
      );
      response.setHeader("retry-after", String(retryAfter));
      throw AppError.tooManyRequests(
        "rate_limited",
        `Too many requests, slow down (retry after ${retryAfter}s)`,
      );
    }
    return true;
  }
}
