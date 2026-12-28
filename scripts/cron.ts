/**
 * Call the scheduler endpoint on a timer. Only needed when the app runs with
 * CRON_MODE=external and your platform has no cron of its own.
 *
 *   npm run cron            # every CRON_INTERVAL_MINUTES (default 10)
 *   npm run cron -- --once  # a single tick, e.g. from system cron
 */
import { loadEnv } from "./_env";

loadEnv();

const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const secret = process.env.CRON_SECRET;
const minutes = Math.max(1, Number(process.env.CRON_INTERVAL_MINUTES) || 10);
const once = process.argv.includes("--once");

async function tick(): Promise<boolean> {
  try {
    const response = await fetch(`${appUrl}/api/cron`, {
      method: "POST",
      headers: secret ? { Authorization: `Bearer ${secret}` } : {},
    });
    const body = await response.text();
    console.log(`[${new Date().toISOString()}] ${response.status} ${body}`);
    return response.ok;
  } catch (error) {
    console.error(`[${new Date().toISOString()}] could not reach ${appUrl}:`, error instanceof Error ? error.message : error);
    return false;
  }
}

async function main() {
  if (once) {
    process.exit((await tick()) ? 0 : 1);
  }
  console.log(`Calling ${appUrl}/api/cron every ${minutes} minute(s). Ctrl+C to stop.`);
  await tick();
  setInterval(tick, minutes * 60_000);
}

void main();
