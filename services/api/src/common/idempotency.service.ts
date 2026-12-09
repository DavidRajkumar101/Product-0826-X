import { Injectable } from "@nestjs/common";
import { Db } from "../db/db.service";
import { stableStringify } from "./crypto";
import { AppError } from "./errors";

export interface IdempotentResult<T> {
  status: number;
  body: T;
  replayed: boolean;
}

/**
 * Replay-safe mutation wrapper. A repeated (key, user) pair with the same body
 * returns the first stored response; the same key with a different body is a
 * client bug and is rejected instead of silently doing something new.
 */
@Injectable()
export class Idempotency {
  constructor(private readonly db: Db) {}

  async run<T>(
    key: string | undefined,
    userId: string,
    endpoint: string,
    body: unknown,
    fn: () => Promise<{ status: number; body: T }>,
  ): Promise<IdempotentResult<T>> {
    if (!key) {
      const result = await fn();
      return { ...result, replayed: false };
    }

    const requestHash = stableStringify(body ?? null);
    const existing = await this.db.one<{
      request_hash: string;
      response: T | null;
      status_code: number | null;
    }>(
      "SELECT request_hash, response, status_code FROM idempotency_records WHERE key = $1 AND user_id = $2",
      [key, userId],
    );

    if (existing) {
      if (existing.request_hash !== requestHash) {
        throw AppError.conflict(
          "idempotency_key_reused",
          "This Idempotency-Key was already used with a different request body",
        );
      }
      return {
        status: existing.status_code ?? 200,
        body: existing.response as T,
        replayed: true,
      };
    }

    const result = await fn();
    await this.db.query(
      `INSERT INTO idempotency_records (key, user_id, endpoint, request_hash, response, status_code)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)
       ON CONFLICT (key, user_id) DO NOTHING`,
      [key, userId, endpoint, requestHash, JSON.stringify(result.body), result.status],
    );
    return { ...result, replayed: false };
  }
}
