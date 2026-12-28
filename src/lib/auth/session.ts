import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import { users, type User } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { scopes, verifyCapability } from "@/lib/auth/tokens";
import { SESSION_COOKIE, createSession, destroySession, getUserBySessionToken } from "@/lib/services/auth";
import { getIntroBundle, roleIn, type IntroBundle, type IntroRole } from "@/lib/services/intros";
import { isAdmin } from "@/lib/services/members";

/**
 * The only module that touches request cookies. Everything else receives a
 * `User`, so services stay framework-free and testable.
 */

/** The signed-in member, or null. De-duplicated per request. */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  // With Partial Prefetching, cookies() can resolve during a runtime prerender. Session
  // lookups read the clock and the database, so they must only ever run for a real request.
  await connection();
  const store = await cookies();
  return getUserBySessionToken(store.get(SESSION_COOKIE)?.value);
});

/** Redirects to sign-in (and back again) when there is no session. */
export async function requireUser(returnTo: string): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  return user;
}

export async function requireAdmin(returnTo: string): Promise<User> {
  const user = await requireUser(returnTo);
  if (!isAdmin(user)) redirect("/dashboard");
  return user;
}

export async function startSession(userId: string): Promise<void> {
  const requestHeaders = await headers();
  const { token, expiresAt } = await createSession(userId, requestHeaders.get("user-agent") ?? "");
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: getConfig().appUrl.startsWith("https://"),
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  await destroySession(store.get(SESSION_COOKIE)?.value);
  store.delete(SESSION_COOKIE);
}

/** Best-effort client address for rate limiting. Trust only what your proxy sets. */
export async function clientIp(): Promise<string> {
  const requestHeaders = await headers();
  const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || requestHeaders.get("x-real-ip") || "unknown";
}

/* ------------------------------------------------------------------ */
/* Capability-based actors                                             */
/* ------------------------------------------------------------------ */

export interface IntroActor {
  bundle: IntroBundle;
  actor: User;
  role: IntroRole;
  /** How we know who this is. Capability holders can act on this intro only. */
  via: "session" | "capability";
}

/**
 * Who is acting on an intro? A signed-in participant, or the holder of the
 * one-click link we emailed to one of the two participants.
 */
export async function resolveIntroActor(introId: string, capability: string | null | undefined): Promise<IntroActor | null> {
  await connection();
  const bundle = await getIntroBundle(introId);
  if (!bundle) return null;

  const user = await getCurrentUser();
  if (user) {
    const role = roleIn(bundle, user.id);
    if (role) return { bundle, actor: user, role, via: "session" };
  }
  if (capability) {
    for (const [candidate, role] of [
      [bundle.expert, "expert"],
      [bundle.requester, "requester"],
    ] as const) {
      if (candidate.status !== "suspended" && verifyCapability(capability, scopes.intro(introId, candidate.id))) {
        return { bundle, actor: candidate, role, via: "capability" };
      }
    }
  }
  return null;
}

/** A member viewing a request: signed in, or arriving from a digest link. */
export async function resolveRequestViewer(
  requestId: string,
  link: { userId?: string | null; capability?: string | null },
): Promise<{ viewer: User; via: "session" | "capability" } | null> {
  await connection();
  const user = await getCurrentUser();
  if (user) return { viewer: user, via: "session" };
  if (link.userId && link.capability && verifyCapability(link.capability, scopes.volunteer(requestId, link.userId))) {
    const viewer = await loadUser(link.userId);
    if (viewer && viewer.status !== "suspended") return { viewer, via: "capability" };
  }
  return null;
}

/** Email preferences can be changed from a link in any email, without signing in. */
export async function resolvePrefsUser(link: { userId?: string | null; capability?: string | null }): Promise<User | null> {
  await connection();
  if (link.userId && link.capability && verifyCapability(link.capability, scopes.emailPrefs(link.userId))) {
    return loadUser(link.userId);
  }
  return getCurrentUser();
}

async function loadUser(id: string): Promise<User | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return user ?? null;
}
