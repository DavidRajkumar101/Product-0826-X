import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { AsyncLocalStorage } from "node:async_hooks";
import { Pool, PoolClient, QueryResultRow } from "pg";
import { AppConfig } from "../config/app-config";

export type Sql = string;

interface TransactionContext {
  client: PoolClient;
  afterCommit: Array<() => void>;
}

@Injectable()
export class Db implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(Db.name);
  private readonly pool: Pool;
  private readonly transactions = new AsyncLocalStorage<TransactionContext>();
  private savepointSequence = 0;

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
    const client = this.transactions.getStore()?.client;
    const result = client
      ? await client.query<T>(sql, params as unknown[])
      : await this.pool.query<T>(sql, params as unknown[]);
    return result.rows;
  }

  async one<T extends QueryResultRow = QueryResultRow>(
    sql: Sql,
    params: unknown[] = [],
  ): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  /** Run side effects only after the surrounding transaction commits. */
  afterCommit(fn: () => void): void {
    const transaction = this.transactions.getStore();
    if (transaction) transaction.afterCommit.push(fn);
    else fn();
  }

  /** Runs fn inside a transaction; nested transactions use savepoints. */
  async tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const parent = this.transactions.getStore();
    if (parent) {
      const savepoint = `nego_sp_${++this.savepointSequence}`;
      const callbackCount = parent.afterCommit.length;
      await parent.client.query(`SAVEPOINT ${savepoint}`);
      try {
        const result = await fn(parent.client);
        await parent.client.query(`RELEASE SAVEPOINT ${savepoint}`);
        return result;
      } catch (error) {
        await parent.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`).catch(() => undefined);
        await parent.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
        parent.afterCommit.length = callbackCount;
        throw error;
      }
    }

    const client = await this.pool.connect();
    const context: TransactionContext = { client, afterCommit: [] };
    try {
      await client.query("BEGIN");
      const result = await this.transactions.run(context, () => fn(client));
      await client.query("COMMIT");
      for (const callback of context.afterCommit) {
        try {
          callback();
        } catch (error) {
          this.logger.error(`after-commit side effect failed: ${(error as Error).message}`);
        }
      }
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
