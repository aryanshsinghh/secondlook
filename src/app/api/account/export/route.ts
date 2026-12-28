import { getCurrentUser } from "@/lib/auth/session";
import { exportMemberData } from "@/lib/services/members";

/** Everything we hold about the signed-in member, as one JSON file. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const data = await exportMemberData(user.id);
  if (!data) return Response.json({ error: "Not found" }, { status: 404 });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="my-data.json"',
      "Cache-Control": "private, no-store",
    },
  });
}
