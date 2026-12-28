import { CAPABILITY_TTL, scopes, signCapability } from "@/lib/auth/tokens";
import { getConfig } from "@/lib/config";
import type { EmailCategory } from "@/lib/db/schema";

/** Absolute URL on this deployment. */
export function absoluteUrl(path: string, params?: Record<string, string | undefined>): string {
  const url = new URL(path, `${getConfig().appUrl}/`);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.toString();
}

/** One-click link for `userId` to act on an intro (see auth/tokens.ts). */
export function introUrl(introId: string, userId: string, extra?: { path?: string; params?: Record<string, string> }): string {
  const k = signCapability(scopes.intro(introId, userId), CAPABILITY_TTL.intro);
  return absoluteUrl(`/intros/${introId}${extra?.path ?? ""}`, { ...extra?.params, k });
}

export function volunteerUrl(requestId: string, userId: string): string {
  const k = signCapability(scopes.volunteer(requestId, userId), CAPABILITY_TTL.volunteer);
  return absoluteUrl(`/requests/${requestId}`, { u: userId, k });
}

export function emailPrefsUrl(userId: string, category?: EmailCategory): string {
  const k = signCapability(scopes.emailPrefs(userId), CAPABILITY_TTL.emailPrefs);
  return absoluteUrl("/email-preferences", { u: userId, k, c: category });
}

export function oneClickUnsubscribeUrl(userId: string, category: EmailCategory): string {
  const k = signCapability(scopes.emailPrefs(userId), CAPABILITY_TTL.emailPrefs);
  return absoluteUrl("/api/unsubscribe", { u: userId, k, c: category });
}

/** Only allow same-site relative redirects. */
export function safeRedirectPath(input: string | null | undefined, fallback = "/dashboard"): string {
  if (!input) return fallback;
  if (!input.startsWith("/") || input.startsWith("//") || input.includes("\\") || input.includes("\n")) return fallback;
  return input.slice(0, 500);
}

/** Accept only http(s) URLs; returns a normalised string or null. */
export function cleanHttpUrl(input: string | null | undefined, maxLength = 500): string | null {
  if (!input) return null;
  let value = input.trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".") && url.hostname !== "localhost") return null;
    const out = url.toString();
    return out.length <= maxLength ? out : null;
  } catch {
    return null;
  }
}
