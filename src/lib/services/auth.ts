import { and, eq, gt, isNull, lt, or } from "drizzle-orm";
import { randomToken, sha256 } from "@/lib/auth/tokens";
import { getDb, type DbOrTx } from "@/lib/db";
import { authSessions, loginTokens, users, type User } from "@/lib/db/schema";
import { queueEmail } from "@/lib/email/outbox";
import { magicLinkEmail } from "@/lib/email/templates";
import { daysFromNow } from "@/lib/time";
import { absoluteUrl, safeRedirectPath } from "@/lib/urls";
import { logEvent } from "./events";

/**
 * Passwordless authentication.
 *
 * - A *login token* is emailed as a link, works once, and expires quickly.
 * - Using it creates a *session*: a random bearer token in an httpOnly cookie.
 * - Only SHA-256 hashes of either are stored.
 */

export const SESSION_COOKIE = "sl_session";
export const SESSION_TTL_DAYS = 30;
const SIGN_IN_TTL_MINUTES = 20;
const VERIFY_TTL_MINUTES = 24 * 60;

export async function issueLoginToken(db: DbOrTx, userId: string, redirectTo: string, ttlMinutes: number): Promise<string> {
  const raw = randomToken();
  await db.insert(loginTokens).values({
    userId,
    tokenHash: sha256(raw),
    redirectTo: safeRedirectPath(redirectTo),
    expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
  });
  return raw;
}

/** Queue the "confirm your email" / "sign in" email for a user. */
export async function sendMagicLink(db: DbOrTx, user: Pick<User, "id" | "name" | "email">, opts: { redirectTo: string; isNewAccount: boolean }) {
  const minutes = opts.isNewAccount ? VERIFY_TTL_MINUTES : SIGN_IN_TTL_MINUTES;
  const token = await issueLoginToken(db, user.id, opts.redirectTo, minutes);
  await queueEmail(db, magicLinkEmail({ name: user.name, url: absoluteUrl("/auth/verify", { token }), isNewAccount: opts.isNewAccount, minutes }), {
    to: { email: user.email, userId: user.id },
  });
}

/**
 * Sign-in request from the login page. Deliberately returns nothing: the caller
 * shows the same "check your inbox" message whether or not the address exists.
 */
export async function requestSignInLink(emailAddress: string, redirectTo: string): Promise<void> {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.email, emailAddress.toLowerCase())).limit(1);
  if (!user || user.status === "suspended") return;
  await sendMagicLink(db, user, { redirectTo, isNewAccount: !user.emailVerifiedAt });
}

export interface ConsumedLogin {
  user: User;
  redirectTo: string;
  /** True the first time this address is confirmed. */
  firstVerification: boolean;
}

export async function consumeLoginToken(raw: string): Promise<ConsumedLogin | null> {
  if (!raw || raw.length > 200) return null;
  const db = await getDb();
  const now = new Date();

  // Atomic: only one request can flip used_at.
  const [token] = await db
    .update(loginTokens)
    .set({ usedAt: now })
    .where(and(eq(loginTokens.tokenHash, sha256(raw)), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, now)))
    .returning();
  if (!token) return null;

  const [user] = await db.select().from(users).where(eq(users.id, token.userId)).limit(1);
  if (!user || user.status === "suspended") return null;

  let firstVerification = false;
  let current = user;
  if (!user.emailVerifiedAt) {
    const [updated] = await db
      .update(users)
      .set({ emailVerifiedAt: now })
      .where(and(eq(users.id, user.id), isNull(users.emailVerifiedAt)))
      .returning();
    if (updated) {
      current = updated;
      firstVerification = true;
      await logEvent(db, "member.verified", { actorId: user.id, subjectId: user.id });
    }
  }
  return { user: current, redirectTo: safeRedirectPath(token.redirectTo), firstVerification };
}

export async function createSession(userId: string, userAgent = ""): Promise<{ token: string; expiresAt: Date }> {
  const db = await getDb();
  const token = randomToken();
  const expiresAt = daysFromNow(SESSION_TTL_DAYS);
  await db.insert(authSessions).values({ userId, tokenHash: sha256(token), expiresAt, userAgent: userAgent.slice(0, 300) });
  return { token, expiresAt };
}

export async function getUserBySessionToken(raw: string | undefined | null): Promise<User | null> {
  if (!raw || raw.length > 200) return null;
  const db = await getDb();
  const now = new Date();
  const [row] = await db
    .select({ session: authSessions, user: users })
    .from(authSessions)
    .innerJoin(users, eq(users.id, authSessions.userId))
    .where(and(eq(authSessions.tokenHash, sha256(raw)), gt(authSessions.expiresAt, now)))
    .limit(1);
  if (!row || row.user.status === "suspended") return null;

  // Sliding expiry, written at most once a day to keep reads cheap.
  if (now.getTime() - row.session.lastSeenAt.getTime() > 24 * 3600_000) {
    await db
      .update(authSessions)
      .set({ lastSeenAt: now, expiresAt: daysFromNow(SESSION_TTL_DAYS, now) })
      .where(eq(authSessions.id, row.session.id));
  }
  return row.user;
}

export async function destroySession(raw: string | undefined | null): Promise<void> {
  if (!raw) return;
  const db = await getDb();
  await db.delete(authSessions).where(eq(authSessions.tokenHash, sha256(raw)));
}

export async function destroyAllSessions(userId: string): Promise<void> {
  const db = await getDb();
  await db.delete(authSessions).where(eq(authSessions.userId, userId));
}

/** Housekeeping for the cron job. */
export async function pruneAuthRecords(now: Date = new Date()): Promise<void> {
  const db = await getDb();
  await db.delete(authSessions).where(lt(authSessions.expiresAt, now));
  const weekAgo = daysFromNow(-7, now);
  await db.delete(loginTokens).where(or(lt(loginTokens.expiresAt, weekAgo), lt(loginTokens.usedAt, weekAgo)));
}
