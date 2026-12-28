import type { DbOrTx } from "@/lib/db";
import { events } from "@/lib/db/schema";

/** Append to the product/audit log. Never throws: logging must not break a user action. */
export async function logEvent(
  db: DbOrTx,
  type: string,
  details: { actorId?: string | null; subjectId?: string | null; data?: Record<string, unknown> } = {},
): Promise<void> {
  try {
    await db.insert(events).values({
      type,
      actorId: details.actorId ?? null,
      subjectId: details.subjectId ?? null,
      data: details.data ?? {},
    });
  } catch (error) {
    console.error(`[events] failed to record ${type}`, error);
  }
}
