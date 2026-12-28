import type { NextRequest } from "next/server";
import { scopes, verifyCapability } from "@/lib/auth/tokens";
import { EMAIL_CATEGORIES, type EmailCategory } from "@/lib/db/schema";
import { unsubscribeCategory } from "@/lib/services/members";

function read(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const category = params.get("c") as EmailCategory | null;
  return {
    userId: params.get("u") ?? "",
    capability: params.get("k") ?? "",
    category: category && EMAIL_CATEGORIES.includes(category) ? category : null,
  };
}

/** RFC 8058 one-click unsubscribe: mail clients POST here from the List-Unsubscribe header. */
export async function POST(request: NextRequest) {
  const { userId, capability, category } = read(request);
  if (!category || !verifyCapability(capability, scopes.emailPrefs(userId))) {
    return Response.json({ error: "Invalid or expired link" }, { status: 400 });
  }
  const changed = await unsubscribeCategory(userId, category);
  return Response.json({ ok: true, unsubscribed: changed ? category : null });
}

/** A person who opens the link lands on the preferences page; a GET never changes anything. */
export async function GET(request: NextRequest) {
  const destination = new URL("/email-preferences", request.nextUrl.origin);
  for (const key of ["u", "k", "c"]) {
    const value = request.nextUrl.searchParams.get(key);
    if (value) destination.searchParams.set(key, value);
  }
  return Response.redirect(destination, 303);
}
