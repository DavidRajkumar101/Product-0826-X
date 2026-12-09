import { Injectable } from "@nestjs/common";
import { Db } from "../db/db.service";

interface CacheEntry {
  value: unknown;
  loadedAt: number;
}

const TTL_MS = 15_000;

@Injectable()
export class Settings {
  private readonly cache = new Map<string, CacheEntry>();

  constructor(private readonly db: Db) {}

  private async load(key: string): Promise<unknown | undefined> {
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.loadedAt < TTL_MS) return cached.value;
    const row = await this.db.one<{ value: unknown }>(
      "SELECT value FROM platform_config WHERE key = $1",
      [key],
    );
    if (!row) {
      this.cache.delete(key);
      return undefined;
    }
    this.cache.set(key, { value: row.value, loadedAt: Date.now() });
    return row.value;
  }

  async number(key: string, fallback: number): Promise<number> {
    const value = await this.load(key);
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
  }

  async text(key: string, fallback: string): Promise<string> {
    const value = await this.load(key);
    return typeof value === "string" ? value : fallback;
  }

  async set(key: string, value: unknown): Promise<void> {
    await this.db.query(
      `INSERT INTO platform_config (key, value) VALUES ($1, $2::jsonb)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [key, JSON.stringify(value)],
    );
    this.cache.set(key, { value, loadedAt: Date.now() });
  }

  async all(): Promise<Record<string, unknown>> {
    const rows = await this.db.query<{ key: string; value: unknown }>(
      "SELECT key, value FROM platform_config ORDER BY key",
    );
    return Object.fromEntries(rows.map((row) => [row.key, row.value]));
  }
}
