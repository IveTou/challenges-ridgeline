import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { createPool, requireDatabaseUrl } from "./pool.js";

const dbDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../db",
);
const migrationsDir = path.join(dbDir, "migrations");
const seedRulesPath = path.join(dbDir, "seed_rules_v1.sql");

const MIGRATE_LOCK_ID = 1001;

export async function migrate(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATE_LOCK_ID]);
    const files = (await readdir(migrationsDir))
      .filter((file) => file.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const sql = await readFile(path.join(migrationsDir, file), "utf8");
      await client.query(sql);
    }

    await client.query(await readFile(seedRulesPath, "utf8"));
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [MIGRATE_LOCK_ID]);
    client.release();
  }
}

export async function runMigrateCli(
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const databaseUrl = requireDatabaseUrl(env);
  const pool = createPool(databaseUrl);
  try {
    await migrate(pool);
  } finally {
    await pool.end();
  }
}
