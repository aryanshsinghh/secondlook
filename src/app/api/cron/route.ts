import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { getConfig } from "@/lib/config";
import { runTick } from "@/lib/services/jobs";

/**
 * The scheduler entry point. Call it every 10–15 minutes with
 * `Authorization: Bearer $CRON_SECRET` (Vercel Cron sends exactly this header).
 * Every job inside is idempotent, so overlapping or repeated calls are safe.
 */
async function handle(request: NextRequest) {
  const { cronSecret, isProduction } = getConfig();
  if (!cronSecret) {
    if (isProduction) return Response.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  } else {
    const given = Buffer.from(request.headers.get("authorization") ?? "");
    const expected = Buffer.from(`Bearer ${cronSecret}`);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
  const summary = await runTick();
  return Response.json(summary, { status: summary.errors.length > 0 ? 500 : 200, headers: { "Cache-Control": "no-store" } });
}

export const GET = handle;
export const POST = handle;

// A tick can include LLM calls and email delivery.
export const maxDuration = 60;
