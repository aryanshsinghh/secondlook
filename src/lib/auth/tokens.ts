import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getConfig } from "@/lib/config";

/** URL-safe random token (256 bits by default). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** We only ever store hashes of bearer tokens. */
export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/* ------------------------------------------------------------------ */
/* Capability tokens                                                   */
/* ------------------------------------------------------------------ */

/**
 * Links in emails must work with one click, but must not sign the holder in to
 * the whole account (people forward emails). So each link carries a
 * *capability*: an HMAC over a narrow scope such as "act as user U on intro I".
 * It authorises exactly that and nothing else, and it expires.
 *
 * Format: `<expiry, base36 seconds>.<base64url HMAC-SHA256>`
 */

function sign(scope: string, expiry: number, secret: string): string {
  return createHmac("sha256", secret).update(`${scope}\n${expiry}`).digest("base64url");
}

export function signCapability(scope: string, ttlSeconds: number, now: Date = new Date()): string {
  const expiry = Math.floor(now.getTime() / 1000) + ttlSeconds;
  return `${expiry.toString(36)}.${sign(scope, expiry, getConfig().authSecret)}`;
}

export function verifyCapability(token: string | null | undefined, scope: string, now: Date = new Date()): boolean {
  if (!token || token.length > 200) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const expiry = parseInt(token.slice(0, dot), 36);
  if (!Number.isFinite(expiry) || expiry * 1000 < now.getTime()) return false;
  const expected = Buffer.from(sign(scope, expiry, getConfig().authSecret));
  const actual = Buffer.from(token.slice(dot + 1));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export const scopes = {
  /** Act as `userId` on a single intro: view the request, respond, schedule, leave feedback. */
  intro: (introId: string, userId: string) => `intro:${introId}:${userId}`,
  /** Manage email preferences for `userId`. */
  emailPrefs: (userId: string) => `email-prefs:${userId}`,
  /** Offer to help on one request (digest links). */
  volunteer: (requestId: string, userId: string) => `volunteer:${requestId}:${userId}`,
};

export const CAPABILITY_TTL = {
  intro: 45 * 24 * 3600,
  emailPrefs: 365 * 24 * 3600,
  volunteer: 21 * 24 * 3600,
};
