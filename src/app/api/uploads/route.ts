import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getConfig } from "@/lib/config";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { saveUpload } from "@/lib/services/requests";
import { DomainError } from "@/lib/validation";

/**
 * Uploads go through a route handler rather than a Server Action because
 * actions have a small body limit. Files are stored unattached and linked to a
 * request when it is posted; orphans are pruned by the cron tick.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sign in to attach files." }, { status: 401 });

  const { maxUploadBytes } = getConfig().storage;
  // Reject oversized bodies before reading them into memory.
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > maxUploadBytes + 64 * 1024) {
    return Response.json({ error: "That file is too large. Share a link to it instead." }, { status: 413 });
  }

  const limit = await rateLimit(`upload:${user.id}`, LIMITS.uploadsPerUser.limit, LIMITS.uploadsPerUser.windowSeconds);
  if (!limit.ok) return Response.json({ error: "You've uploaded a lot in the last hour. Try again later." }, { status: 429 });

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return Response.json({ error: "We couldn't read that upload." }, { status: 400 });
  }
  if (!(file instanceof File) || file.size === 0) return Response.json({ error: "Choose a file to upload." }, { status: 400 });

  try {
    const saved = await saveUpload(user, { name: file.name, type: file.type, data: Buffer.from(await file.arrayBuffer()) });
    return Response.json({ id: saved.id, filename: saved.filename, size: saved.size });
  } catch (error) {
    if (error instanceof DomainError) return Response.json({ error: error.message }, { status: 400 });
    console.error("[uploads] failed:", error);
    return Response.json({ error: "We couldn't store that file. Please try again." }, { status: 500 });
  }
}
