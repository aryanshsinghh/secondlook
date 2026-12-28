import type { NextRequest } from "next/server";
import { getCurrentUser, resolveIntroActor } from "@/lib/auth/session";
import { getDownload } from "@/lib/services/requests";

/**
 * Download an attachment. Access is decided by the request's visibility rules:
 * the owner, experts we introduced, and admins. Someone arriving from an email
 * link passes `?intro=<id>&k=<capability>` instead of a session.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const introId = request.nextUrl.searchParams.get("intro");
  const capability = request.nextUrl.searchParams.get("k");

  let viewer = await getCurrentUser();
  if (!viewer && introId && capability) {
    viewer = (await resolveIntroActor(introId, capability))?.actor ?? null;
  }

  const download = await getDownload(id, viewer);
  if (!download) return new Response("Not found", { status: 404 });

  const { attachment, data } = download;
  const asciiName = attachment.filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return new Response(new Uint8Array(data), {
    headers: {
      // Member-supplied bytes are never rendered by the browser on our origin.
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`,
      "Content-Length": String(data.length),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
}
