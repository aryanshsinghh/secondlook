import { NextResponse, type NextRequest } from "next/server";

/**
 * An early, optimistic sign-in redirect for pages that are only for members.
 *
 * This is a convenience, not the security boundary: it only checks that a
 * session cookie is present, so signed-out visitors get a real HTTP redirect
 * instead of a streamed page shell. Every page, action and route handler still
 * verifies the session against the database before reading or changing anything.
 */
const SESSION_COOKIE = "sl_session"; // keep in step with src/lib/services/auth.ts

const MEMBERS_ONLY = new Set(["/dashboard", "/profile", "/admin", "/requests", "/requests/new"]);

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname.replace(/\/+$/, "") || "/";
  // Exact paths only: /requests/:id must stay reachable from the one-click links in emails.
  if (!MEMBERS_ONLY.has(path) || request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/dashboard", "/profile", "/admin", "/requests", "/requests/new"],
};
