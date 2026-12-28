import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { getDb, getDbKind } from "@/lib/db";

/** Liveness + database check for load balancers and uptime monitors. */
export async function GET() {
  await connection();
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    return Response.json({ ok: true, database: await getDbKind() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[health] database check failed:", error);
    return Response.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
