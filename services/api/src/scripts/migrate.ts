import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgresql://nego:nego@localhost:5433/nego";
const MIGRATIONS_DIR = process.env.MIGRATIONS_DIR ?? "migrations";

async function ensureExtensions(client: Client): Promise<void> {
  const required = ["cube", "earthdistance", "pgcrypto"];
  const existing = await client.query<{ extname: string }>(
    "SELECT extname FROM pg_extension WHERE extname = ANY($1::text[])",
    [required],
  );
  const present = new Set(existing.rows.map((row) => row.extname));
  for (const extension of required) {
    if (present.has(extension)) continue;
    try {
      await client.query(`CREATE EXTENSION IF NOT EXISTS "${extension}"`);
      console.log(`created extension ${extension}`);
    } catch {
      console.warn(
        `WARNING: extension "${extension}" is missing and could not be created.\n` +
          `Run as a superuser:  psql -d <db> -c 'CREATE EXTENSION ${extension};'\n` +
          `geo discovery will fail until this is fixed.`,
      );
    }
  }
}

async function main(): Promise<void> {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    await ensureExtensions(client);

    const files = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith(".sql")).sort();
    let applied = 0;
    for (const file of files) {
      const done = await client.query("SELECT 1 FROM schema_migrations WHERE filename = $1", [file]);
      if ((done.rowCount ?? 0) > 0) {
        console.log(`skip   ${file}`);
        continue;
      }
      const sql = await readFile(join(MIGRATIONS_DIR, file), "utf8");
      console.log(`apply  ${file}`);
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [file]);
        await client.query("COMMIT");
        applied += 1;
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`${file}: ${(error as Error).message}`);
      }
    }
    console.log(`migrations complete (${applied} applied, ${files.length - applied} skipped)`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("migration failed:", (error as Error).message);
  process.exit(1);
});
