/**
 * Server start-up: database migrations, then the in-process scheduler.
 *
 * On a long-running server (`next start`, Docker, `next dev`) there is nothing
 * to call /api/cron, so we run the tick ourselves every few minutes. Every job
 * is idempotent, which makes this safe with several instances.
 *
 * On serverless platforms timers don't survive between requests: there, set
 * CRON_MODE=external and have the platform call /api/cron (see docs/deployment.md).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Fail at boot, with a readable message, rather than on the first request.
  const { getConfig } = await import("@/lib/config");
  const config = getConfig();
  if (config.isProduction && config.email.provider === "console") {
    console.warn('[config] EMAIL_PROVIDER is "console": no email is being delivered. Set RESEND_API_KEY or SMTP_* to send mail.');
  }
  if (config.isProduction && config.appUrl.startsWith("http://localhost")) {
    console.warn(`[config] APP_URL is ${config.appUrl}: links in emails will only work on this machine. Set it to the public address before inviting people.`);
  }

  // Keep the schema current on boot, so a plain `docker run` or `next start` just works.
  // On serverless, migrate in the build step instead (MIGRATE_ON_START defaults to off on Vercel).
  const migrateOnStart = process.env.MIGRATE_ON_START ?? (process.env.VERCEL ? "false" : "true");
  if (migrateOnStart === "true" && process.env.DATABASE_URL) {
    const { runMigrations } = await import("@/lib/db");
    await runMigrations();
  }

  const mode = process.env.CRON_MODE ?? (process.env.VERCEL ? "external" : "internal");
  if (mode !== "internal") return;

  const store = globalThis as typeof globalThis & { __secondlookCron?: NodeJS.Timeout };
  if (store.__secondlookCron) return; // dev hot reload

  const minutes = Math.max(1, Number(process.env.CRON_INTERVAL_MINUTES) || 10);
  const tick = async () => {
    try {
      const { runTick } = await import("@/lib/services/jobs");
      const summary = await runTick();
      if (summary.errors.length > 0) console.error("[cron] tick finished with errors:", summary.errors);
    } catch (error) {
      console.error("[cron] tick failed:", error);
    }
  };

  store.__secondlookCron = setInterval(tick, minutes * 60_000);
  store.__secondlookCron.unref();
  // First run shortly after boot, once the server is taking requests.
  setTimeout(tick, 20_000).unref();
}
