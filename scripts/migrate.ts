/**
 * Apply database migrations.
 *
 *   npm run db:migrate
 *
 * Run this on every deploy when using Postgres (DATABASE_URL). The embedded
 * development database migrates itself on start-up, so this is a no-op there.
 */
import { loadEnv } from "./_env";

loadEnv();

async function main() {
  const { closeDb, getDbKind, runMigrations } = await import("@/lib/db");
  await runMigrations();
  console.log(`Migrations applied (${await getDbKind()}).`);
  await closeDb();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
