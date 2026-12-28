import type { NextRequest } from "next/server";
import { resolveIntroActor } from "@/lib/auth/session";
import { firstName } from "@/lib/email/templates";
import { buildIcs } from "@/lib/scheduling/ics";

/** "Add to calendar": the same invite we attach to the confirmation email. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const who = await resolveIntroActor(id, request.nextUrl.searchParams.get("k"));
  if (!who?.bundle.call || who.bundle.call.status === "cancelled") return new Response("Not found", { status: 404 });

  const { call, request: helpRequest, requester, expert } = who.bundle;
  const ics = buildIcs({
    uid: call.id,
    startsAt: call.startsAt,
    durationMinutes: call.durationMinutes,
    summary: `${firstName(requester.name)} × ${firstName(expert.name)}: ${helpRequest.title}`,
    description: `Join: ${call.meetingUrl}\n\nAbout: ${helpRequest.title}`,
    url: call.meetingUrl,
  });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="call.ics"',
      "Cache-Control": "private, no-store",
    },
  });
}
