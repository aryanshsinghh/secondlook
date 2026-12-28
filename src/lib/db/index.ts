import fs from "node:fs";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { getConfig } from "@/lib/config";
import * as schema from "./schema";

/**
 * Database access.
 *
 * - With `DATABASE_URL` set we talk to a real Postgres through `pg`.
 * - Without it we boot PGlite (Postgres compiled to WASM) on local disk, so
 *   `npm run dev` works with zero setup. PGlite is single-process: use real
 *   Postgres for anything that runs more than one server instance.
 *
 * Both speak the same SQL dialect and run the same migrations.
 */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

interface DbHandle {
  db: Db;
  kind: "postgres" | "pglite";
  close: () => Promise<void>;
}

const globalStore = globalThis as unknown as { __secondlookDb?: Promise<DbHandle> };

export const MIGRATIONS_FOLDER = path.join(/*turbopackIgnore: true*/ process.cwd(), "drizzle");

async function connectPostgres(url: string, ssl: boolean): Promise<DbHandle> {
  const { Pool } = await import("pg");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const pool = new Pool({
    connectionString: url,
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    idleTimeoutMillis: 30_000,
    ssl: ssl ? { rejectUnauthorized: false } : undefined,
  });
  pool.on("error", (err) => console.error("[db] idle client error", err));
  const db = drizzle(pool, { schema }) as unknown as Db;
  return { db, kind: "postgres", close: () => pool.end() };
}

/** `dataDir` undefined → in-memory (used by tests). */
export async function connectPglite(dataDir?: string): Promise<DbHandle> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  if (dataDir) fs.mkdirSync(dataDir, { recursive: true });
  const client = dataDir ? new PGlite(dataDir) : new PGlite();
  const pgliteDb = drizzle(client, { schema });
  // Embedded mode has no separate deploy step, so keep the schema current here.
  await migrate(pgliteDb, { migrationsFolder: MIGRATIONS_FOLDER });
  return { db: pgliteDb as unknown as Db, kind: "pglite", close: () => client.close() };
}

async function connect(): Promise<DbHandle> {
  const { database, isProduction } = getConfig();
  if (database.url) return connectPostgres(database.url, database.ssl);
  if (isProduction) {
    console.warn("[db] DATABASE_URL is not set – falling back to embedded PGlite. This is fine for a demo, not for production.");
  }
  return connectPglite(path.resolve(/*turbopackIgnore: true*/ process.cwd(), database.pgliteDir));
}

function handle(): Promise<DbHandle> {
  if (!globalStore.__secondlookDb) {
    globalStore.__secondlookDb = connect().catch((err) => {
      globalStore.__secondlookDb = undefined;
      throw err;
    });
  }
  return globalStore.__secondlookDb;
}

export async function getDb(): Promise<Db> {
  return (await handle()).db;
}

export async function getDbKind(): Promise<"postgres" | "pglite"> {
  return (await handle()).kind;
}

export async function closeDb(): Promise<void> {
  const current = globalStore.__secondlookDb;
  globalStore.__secondlookDb = undefined;
  if (current) await (await current).close();
}

/** Run pending migrations against the configured database (Postgres mode). */
export async function runMigrations(): Promise<void> {
  const { database } = getConfig();
  if (!database.url) {
    await getDb(); // PGlite migrates on connect.
    return;
  }
  const { Pool } = await import("pg");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const pool = new Pool({
    connectionString: database.url,
    max: 1,
    ssl: database.ssl ? { rejectUnauthorized: false } : undefined,
  });
  // One connection, so the advisory lock and the migration share a session. The lock
  // makes it safe for several instances to boot (and migrate) at the same moment.
  const MIGRATION_LOCK = 7_346_521;
  try {
    await pool.query("select pg_advisory_lock($1)", [MIGRATION_LOCK]);
    try {
      await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_FOLDER });
    } finally {
      await pool.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK]);
    }
  } finally {
    await pool.end();
  }
}

/** Test helper: swap in an isolated in-memory database. */
export async function connectInMemoryDbForTests(): Promise<Db> {
  await closeDb();
  const fresh = connectPglite();
  globalStore.__secondlookDb = fresh;
  return (await fresh).db;
}

export { schema };
