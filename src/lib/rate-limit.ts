import { lt, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { rateLimits } from "@/lib/db/schema";

/**
 * Fixed-window rate limiter backed by Postgres, so it works on serverless and
 * multi-instance deployments without Redis. One atomic upsert per check.
 */

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export async function rateLimit(key: string, limit: number, windowSeconds: number, now: Date = new Date()): Promise<RateLimitResult> {
  const db = await getDb();
  const nowIso = now.toISOString();
  const cutoffIso = new Date(now.getTime() - windowSeconds * 1000).toISOString();

  const [row] = await db
    .insert(rateLimits)
    .values({ key: key.slice(0, 200), windowStart: now, count: 1 })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`CASE WHEN ${rateLimits.windowStart} < ${cutoffIso}::timestamptz THEN 1 ELSE ${rateLimits.count} + 1 END`,
        windowStart: sql`CASE WHEN ${rateLimits.windowStart} < ${cutoffIso}::timestamptz THEN ${nowIso}::timestamptz ELSE ${rateLimits.windowStart} END`,
      },
    })
    .returning();

  const count = row?.count ?? 1;
  const windowStart = row?.windowStart ?? now;
  const retryAfterSeconds = Math.max(0, Math.ceil((windowStart.getTime() + windowSeconds * 1000 - now.getTime()) / 1000));
  return { ok: count <= limit, remaining: Math.max(0, limit - count), retryAfterSeconds };
}

export async function pruneRateLimits(olderThan: Date): Promise<void> {
  const db = await getDb();
  await db.delete(rateLimits).where(lt(rateLimits.windowStart, olderThan));
}

/** Named limits, so every call site is consistent and easy to audit. */
export const LIMITS = {
  joinPerIp: { limit: 6, windowSeconds: 3600 },
  signInPerEmail: { limit: 5, windowSeconds: 900 },
  signInPerIp: { limit: 20, windowSeconds: 3600 },
  requestsPerUser: { limit: 5, windowSeconds: 86_400 },
  uploadsPerUser: { limit: 30, windowSeconds: 3600 },
  volunteerPerUser: { limit: 15, windowSeconds: 86_400 },
  reportsPerUser: { limit: 10, windowSeconds: 86_400 },
} as const;

export function humanizeWait(seconds: number): string {
  if (seconds < 90) return "a minute";
  if (seconds < 3600) return `${Math.ceil(seconds / 60)} minutes`;
  return `${Math.ceil(seconds / 3600)} hours`;
}
