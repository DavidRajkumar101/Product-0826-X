import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Pool, PoolClient, QueryResultRow } from "pg";
import { AppConfig } from "../config/app-config";

export type Sql = string;

@Injectable()
export class Db implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(Db.name);
  private readonly pool: Pool;

  constructor(config: AppConfig) {
    this.pool = new Pool({
      connectionString: config.databaseUrl,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    this.pool.on("error", (error) => this.logger.error(`idle client error: ${error.message}`));
  }

  async onModuleInit(): Promise<void> {
    await this.pool.query("select 1");
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    sql: Sql,
    params: unknown[] = [],
  ): Promise<T[]> {
    const result = await this.pool.query<T>(sql, params as unknown[]);
    return result.rows;
  }

  async one<T extends QueryResultRow = QueryResultRow>(
    sql: Sql,
    params: unknown[] = [],
  ): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  /** Runs fn inside a transaction; rolls back on any throw. */
  async tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Test/seed helper: truncate every application table. */
  async reset(): Promise<void> {
    await this.pool.query(`
      TRUNCATE TABLE
        payment_webhook_events, kyc_documents, merchant_profiles, ledger_entries, payments, delivery_jobs, inventory_movements,
        inventory_reservations, order_events, order_items, orders,
        bidding_events, offer_items, shop_offers, request_shops,
        request_items, price_requests, shop_products, products, categories,
        shops, rider_profiles, addresses, customer_profiles, refresh_tokens,
        otp_requests, audit_logs, idempotency_records, reviews, users
      RESTART IDENTITY CASCADE
    `);
  }
}
