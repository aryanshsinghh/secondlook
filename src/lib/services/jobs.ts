import { and, asc, count, eq, gt, inArray, isNotNull, isNull, lt, lte, or } from "drizzle-orm";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import { ACTIVE_INTRO_STATUSES, attachments, calls, helpRequests, intros, users } from "@/lib/db/schema";
import { deliverQueuedEmails, queueEmail, type DeliveryResult } from "@/lib/email/outbox";
import { callReminderEmail, digestEmail, firstName, introEmail } from "@/lib/email/templates";
import { pruneRateLimits, rateLimit } from "@/lib/rate-limit";
import { daysFromNow, hoursFromNow } from "@/lib/time";
import { introUrl, volunteerUrl } from "@/lib/urls";
import { pruneAuthRecords } from "./auth";
import { completeIntro, getIntroBundle, sendFollowUp } from "./intros";
import { fitsByExpert, runMatching, summarizeRequest, toPerson } from "./matching";
import { pruneOrphanUploads } from "./requests";

/**
 * Background work. Call `runTick()` every 5–15 minutes from any scheduler
 * (Vercel Cron, GitHub Actions, system cron hitting /api/cron, or
 * `npm run cron`). Every job is idempotent and safe to run concurrently.
 */

export interface TickSummary {
  expiredIntros: number;
  introReminders: number;
  matchingRuns: number;
  callReminders: number;
  completedCalls: number;
  followUps: number;
  digests: number;
  prunedUploads: number;
  emails: DeliveryResult;
  errors: string[];
  durationMs: number;
}

/** Pending intros nobody answered: release them and ask the next best matches. */
export async function expireStaleIntros(now: Date): Promise<number> {
  const db = await getDb();
  const expired = await db
    .update(intros)
    .set({ status: "expired" })
    .where(and(eq(intros.status, "pending"), lt(intros.expiresAt, now)))
    .returning({ id: intros.id, requestId: intros.requestId });
  for (const requestId of new Set(expired.map((e) => e.requestId))) {
    await runMatching(requestId, { force: true, now });
  }
  return expired.length;
}

/** One gentle nudge, about two days in. */
export async function remindPendingIntros(now: Date): Promise<number> {
  const db = await getDb();
  const { introReminderHours } = getConfig().matching;
  const due = await db
    .select({ id: intros.id })
    .from(intros)
    .where(
      and(
        eq(intros.status, "pending"),
        isNull(intros.remindedAt),
        lt(intros.sentAt, hoursFromNow(-introReminderHours, now)),
        gt(intros.expiresAt, hoursFromNow(12, now)),
      ),
    )
    .limit(100);

  let sent = 0;
  for (const { id } of due) {
    const bundle = await getIntroBundle(id);
    if (!bundle || bundle.intro.status !== "pending" || !bundle.intro.reasons || !bundle.intro.expiresAt) continue;
    const [{ value: attachmentCount }] = await db.select({ value: count() }).from(attachments).where(eq(attachments.requestId, bundle.request.id));
    await db.update(intros).set({ remindedAt: now }).where(eq(intros.id, id));
    const queued = await queueEmail(
      db,
      introEmail({
        expert: toPerson(bundle.expert),
        requesterFirstName: firstName(bundle.requester.name),
        request: summarizeRequest(bundle.request, attachmentCount),
        reasons: bundle.intro.reasons,
        acceptUrl: introUrl(id, bundle.expert.id),
        declineUrl: introUrl(id, bundle.expert.id, { params: { respond: "decline" } }),
        expiresAt: bundle.intro.expiresAt,
        reminder: true,
      }),
      { to: { email: bundle.expert.email, userId: bundle.expert.id }, dedupeKey: `intro-reminder:${id}` },
    );
    if (queued) sent++;
  }
  return sent;
}

/**
 * Safety net and retry loop for matching:
 * - requests that were never matched (the post-submit task didn't run), and
 * - requests with nobody in flight, retried twice a day as new experts join.
 */
export async function advanceOpenRequests(now: Date, limit = 10): Promise<number> {
  const db = await getDb();
  const { maxRounds } = getConfig().matching;
  const candidates = await db
    .select({ id: helpRequests.id })
    .from(helpRequests)
    .where(
      and(
        eq(helpRequests.status, "open"),
        lt(helpRequests.matchRound, maxRounds),
        or(isNull(helpRequests.lastMatchedAt), lt(helpRequests.lastMatchedAt, hoursFromNow(-12, now))),
      ),
    )
    .orderBy(asc(helpRequests.lastMatchedAt))
    .limit(limit * 3);
  if (candidates.length === 0) return 0;

  const busy = await db
    .select({ requestId: intros.requestId })
    .from(intros)
    .where(
      and(
        inArray(
          intros.requestId,
          candidates.map((c) => c.id),
        ),
        inArray(intros.status, ACTIVE_INTRO_STATUSES),
      ),
    );
  const busyIds = new Set(busy.map((b) => b.requestId));

  let runs = 0;
  for (const { id } of candidates) {
    if (busyIds.has(id) || runs >= limit) continue;
    await runMatching(id, { now });
    runs++;
  }
  return runs;
}

export async function sendCallReminders(now: Date): Promise<number> {
  const db = await getDb();
  let sent = 0;

  const send = async (callId: string, window: "day" | "hour") => {
    const [row] = await db.select().from(calls).where(eq(calls.id, callId)).limit(1);
    if (!row) return;
    const bundle = await getIntroBundle(row.introId);
    if (!bundle || bundle.intro.status !== "scheduled") return;
    await db
      .update(calls)
      .set(window === "day" ? { dayReminderSentAt: now } : { hourReminderSentAt: now })
      .where(eq(calls.id, callId));
    for (const [to, other] of [
      [bundle.requester, bundle.expert],
      [bundle.expert, bundle.requester],
    ] as const) {
      const queued = await queueEmail(
        db,
        callReminderEmail({
          to: toPerson(to),
          otherName: other.name,
          request: { title: bundle.request.title },
          startsAt: row.startsAt,
          meetingUrl: row.meetingUrl,
          introUrl: introUrl(bundle.intro.id, to.id),
          window,
        }),
        { to: { email: to.email, userId: to.id }, dedupeKey: `call-reminder:${callId}:${window}:${to.id}` },
      );
      if (queued) sent++;
    }
  };

  // "Tomorrow": 2–24h ahead, and only if the call wasn't booked within the last few hours.
  const dayDue = await db
    .select({ id: calls.id })
    .from(calls)
    .where(
      and(
        eq(calls.status, "confirmed"),
        isNull(calls.dayReminderSentAt),
        lte(calls.startsAt, hoursFromNow(24, now)),
        gt(calls.startsAt, hoursFromNow(2, now)),
        lt(calls.createdAt, hoursFromNow(-3, now)),
      ),
    );
  for (const { id } of dayDue) await send(id, "day");

  const hourDue = await db
    .select({ id: calls.id })
    .from(calls)
    .where(
      and(
        eq(calls.status, "confirmed"),
        isNull(calls.hourReminderSentAt),
        lte(calls.startsAt, hoursFromNow(1.25, now)),
        gt(calls.startsAt, now),
        lt(calls.createdAt, hoursFromNow(-1, now)),
      ),
    );
  for (const { id } of hourDue) await send(id, "hour");

  return sent;
}

/** Half an hour after a call was due to end, close it out and ask both sides how it went. */
export async function completeFinishedCalls(now: Date): Promise<number> {
  const db = await getDb();
  const confirmed = await db
    .select()
    .from(calls)
    .where(and(eq(calls.status, "confirmed"), lt(calls.startsAt, now)))
    .limit(200);
  let done = 0;
  for (const call of confirmed) {
    if (call.startsAt.getTime() + (call.durationMinutes + 30) * 60_000 > now.getTime()) continue;
    await completeIntro(call.introId, null);
    done++;
  }
  return done;
}

/** Booking-link intros: we never see the calendar, so check in a week after the yes. */
export async function followUpLinkIntros(now: Date): Promise<number> {
  const db = await getDb();
  const due = await db
    .select({ id: intros.id })
    .from(intros)
    .where(and(eq(intros.status, "accepted"), eq(intros.schedulingMode, "link"), isNull(intros.followUpSentAt), lt(intros.respondedAt, daysFromNow(-7, now))))
    .limit(100);
  for (const { id } of due) await sendFollowUp(id);
  return due.length;
}

/**
 * "People who could use your expertise": for each expert who is due a digest,
 * the open board requests that fit them best. Experts with nothing relevant get
 * no email.
 */
export async function sendDigests(now: Date): Promise<number> {
  // The scoring pass is the expensive part; once an hour is plenty.
  const gate = await rateLimit("job:digest", 1, 3600, now);
  if (!gate.ok) return 0;

  const db = await getDb();
  const { digestIntervalDays } = getConfig().matching;
  const dueExperts = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.status, "active"),
        eq(users.canHelp, true),
        eq(users.unsubscribedAll, false),
        isNotNull(users.emailVerifiedAt),
        or(isNull(users.lastDigestAt), lt(users.lastDigestAt, daysFromNow(-digestIntervalDays, now))),
      ),
    )
    .limit(500);
  const eligible = dueExperts.filter((u) => u.emailPrefs?.digest !== false);
  if (eligible.length === 0) return 0;

  const open = await db
    .select()
    .from(helpRequests)
    .where(
      and(
        eq(helpRequests.status, "open"),
        eq(helpRequests.visibility, "network"),
        // Give direct introductions a head start before advertising a request more widely.
        lt(helpRequests.createdAt, hoursFromNow(-6, now)),
      ),
    )
    .limit(300);
  if (open.length === 0) return 0;

  const fits = await fitsByExpert(db, open, { now });
  let sent = 0;
  for (const expert of eligible) {
    const mine = (fits.get(expert.id) ?? []).filter((f) => f.request.requesterId !== expert.id).slice(0, 3);
    if (mine.length === 0) continue;
    await db.update(users).set({ lastDigestAt: now }).where(eq(users.id, expert.id));
    const queued = await queueEmail(
      db,
      digestEmail({
        expert: toPerson(expert),
        items: mine.map((f) => ({
          title: f.request.title,
          problem: f.request.problem,
          domains: f.request.domains,
          reason: f.reasons.bullets[0] ?? f.reasons.headline,
          url: volunteerUrl(f.request.id, expert.id),
        })),
      }),
      { to: { email: expert.email, userId: expert.id }, dedupeKey: `digest:${expert.id}:${now.toISOString().slice(0, 10)}` },
    );
    if (queued) sent++;
  }
  return sent;
}

export async function runTick(now: Date = new Date()): Promise<TickSummary> {
  const started = Date.now();
  const errors: string[] = [];
  const guard = async <T>(name: string, fallback: T, job: () => Promise<T>): Promise<T> => {
    try {
      return await job();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[cron] ${name} failed:`, error);
      errors.push(`${name}: ${message}`);
      return fallback;
    }
  };

  const expiredIntros = await guard("expireStaleIntros", 0, () => expireStaleIntros(now));
  const introReminders = await guard("remindPendingIntros", 0, () => remindPendingIntros(now));
  const matchingRuns = await guard("advanceOpenRequests", 0, () => advanceOpenRequests(now));
  const callReminders = await guard("sendCallReminders", 0, () => sendCallReminders(now));
  const completedCalls = await guard("completeFinishedCalls", 0, () => completeFinishedCalls(now));
  const followUps = await guard("followUpLinkIntros", 0, () => followUpLinkIntros(now));
  const digests = await guard("sendDigests", 0, () => sendDigests(now));
  const prunedUploads = await guard("pruneOrphanUploads", 0, () => pruneOrphanUploads(daysFromNow(-1, now)));
  await guard("pruneAuthRecords", undefined, () => pruneAuthRecords(now));
  await guard("pruneRateLimits", undefined, () => pruneRateLimits(daysFromNow(-2, now)));
  // Last, so everything queued above goes out in this tick.
  const emails = await guard("deliverQueuedEmails", { sent: 0, failed: 0, retried: 0 }, () => deliverQueuedEmails(100, now));

  return {
    expiredIntros,
    introReminders,
    matchingRuns,
    callReminders,
    completedCalls,
    followUps,
    digests,
    prunedUploads,
    emails,
    errors,
    durationMs: Date.now() - started,
  };
}
