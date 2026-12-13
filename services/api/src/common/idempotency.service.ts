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
    return this.db.tx(async (client) => {
      // The lock serializes retries across API processes. Db's transaction
      // context makes every query in fn() use this same client, so the business
      // mutation and replay response either both commit or both roll back.
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`${userId}:${key}`]);
      const existingResult = await client.query<{
        request_hash: string;
        response: T;
        status_code: number;
      }>(
        "SELECT request_hash, response, status_code FROM idempotency_records WHERE key = $1 AND user_id = $2",
        [key, userId],
      );
      const existing = existingResult.rows[0];
      if (existing) {
        if (existing.request_hash !== requestHash) {
          throw AppError.conflict(
            "idempotency_key_reused",
            "This Idempotency-Key was already used with a different request body",
          );
        }
        return { status: existing.status_code, body: existing.response, replayed: true };
      }

      const result = await fn();
      await client.query(
        `INSERT INTO idempotency_records (key, user_id, endpoint, request_hash, response, status_code)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
        [key, userId, endpoint, requestHash, JSON.stringify(result.body), result.status],
      );
      return { ...result, replayed: false };
    });
  }
}
