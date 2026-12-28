import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { getDb, type DbOrTx } from "@/lib/db";
import { emails, users, type EmailCategory, type EmailPrefs } from "@/lib/db/schema";
import { oneClickUnsubscribeUrl } from "@/lib/urls";
import { getEmailProvider } from "./providers";
import type { BuiltEmail } from "./templates";

/**
 * Transactional outbox.
 *
 * Emails are written to the `emails` table in the same transaction as the
 * state change that caused them, then delivered separately. That gives us
 * retries with back-off, de-duplication, a full audit trail and one place to
 * enforce unsubscribe preferences.
 */

const MAX_ATTEMPTS = 5;

/** Categories a member can opt out of. Auth and transactional mail always sends. */
const OPTIONAL: Partial<Record<EmailCategory, keyof EmailPrefs>> = {
  intros: "intros",
  digest: "digest",
  reminders: "reminders",
};

export interface QueueOptions {
  to: { email: string; userId?: string };
  /** Same key → the email is queued at most once, ever. */
  dedupeKey?: string;
  sendAfter?: Date;
}

/** Returns the email id, or null if it was a duplicate. */
export async function queueEmail(db: DbOrTx, built: BuiltEmail, opts: QueueOptions): Promise<string | null> {
  let status: "queued" | "suppressed" = "queued";
  const headers: Record<string, string> = {};

  const prefKey = OPTIONAL[built.category];
  if (opts.to.userId) {
    const [recipient] = await db
      .select({ prefs: users.emailPrefs, unsubscribedAll: users.unsubscribedAll, status: users.status })
      .from(users)
      .where(eq(users.id, opts.to.userId))
      .limit(1);
    if (recipient && prefKey) {
      if (recipient.unsubscribedAll || recipient.prefs?.[prefKey] === false || recipient.status === "suspended") {
        status = "suppressed";
      }
      // RFC 8058 one-click unsubscribe, required by Gmail and Yahoo for bulk senders.
      headers["List-Unsubscribe"] = `<${oneClickUnsubscribeUrl(opts.to.userId, built.category)}>`;
      headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
    }
  }

  const inserted = await db
    .insert(emails)
    .values({
      toEmail: opts.to.email,
      toUserId: opts.to.userId,
      template: built.template,
      category: built.category,
      subject: built.subject,
      html: built.html,
      text: built.text,
      replyTo: built.replyTo,
      headers,
      attachments: built.attachments ?? [],
      status,
      dedupeKey: opts.dedupeKey,
      sendAfter: opts.sendAfter ?? new Date(),
    })
    .onConflictDoNothing({ target: emails.dedupeKey })
    .returning({ id: emails.id });

  return inserted[0]?.id ?? null;
}

export interface DeliveryResult {
  sent: number;
  failed: number;
  retried: number;
}

/** Deliver due, queued emails. Safe to run concurrently: each row is claimed atomically. */
export async function deliverQueuedEmails(limit = 50, now: Date = new Date()): Promise<DeliveryResult> {
  const db = await getDb();
  const result: DeliveryResult = { sent: 0, failed: 0, retried: 0 };

  // Rescue rows stuck in `sending` (a worker died mid-send).
  await db
    .update(emails)
    .set({ status: "queued" })
    .where(and(eq(emails.status, "sending"), lte(emails.sendAfter, new Date(now.getTime() - 10 * 60_000))));

  const due = await db
    .select({ id: emails.id })
    .from(emails)
    .where(and(eq(emails.status, "queued"), lte(emails.sendAfter, now)))
    .orderBy(asc(emails.sendAfter))
    .limit(limit);
  if (due.length === 0) return result;

  const claimed = await db
    .update(emails)
    .set({ status: "sending", attempts: sql`${emails.attempts} + 1`, sendAfter: now })
    .where(
      and(
        inArray(
          emails.id,
          due.map((d) => d.id),
        ),
        eq(emails.status, "queued"),
      ),
    )
    .returning();

  const provider = getEmailProvider();
  for (const email of claimed) {
    try {
      const { messageId } = await provider.send({
        to: email.toEmail,
        subject: email.subject,
        html: email.html,
        text: email.text,
        replyTo: email.replyTo ?? undefined,
        headers: email.headers,
        attachments: email.attachments,
      });
      await db
        .update(emails)
        .set({ status: "sent", sentAt: new Date(), providerMessageId: messageId ?? null, lastError: null })
        .where(eq(emails.id, email.id));
      result.sent++;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const giveUp = email.attempts >= MAX_ATTEMPTS;
      await db
        .update(emails)
        .set({
          status: giveUp ? "failed" : "queued",
          lastError: message.slice(0, 1000),
          // 2, 4, 8, 16 minutes
          sendAfter: new Date(now.getTime() + Math.pow(2, email.attempts) * 60_000),
        })
        .where(eq(emails.id, email.id));
      if (giveUp) result.failed++;
      else result.retried++;
      console.error(`[email] delivery failed (${email.template} → ${email.toEmail}, attempt ${email.attempts}): ${message}`);
    }
  }
  return result;
}

/** Fire-and-forget delivery right after a request; the cron job is the safety net. */
export async function flushOutbox(): Promise<void> {
  try {
    await deliverQueuedEmails(25);
  } catch (error) {
    console.error("[email] flush failed", error);
  }
}
