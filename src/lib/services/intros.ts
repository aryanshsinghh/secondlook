import { and, desc, eq, inArray, ne, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb, type DbOrTx } from "@/lib/db";
import { calls, feedback, helpRequests, intros, users, type Call, type Feedback, type HelpRequest, type Intro, type User } from "@/lib/db/schema";
import { queueEmail } from "@/lib/email/outbox";
import {
  callConfirmedEmail,
  expertAcceptedEmail,
  feedbackReceivedEmail,
  feedbackRequestEmail,
  firstName,
  introCancelledEmail,
  slotsProposedEmail,
} from "@/lib/email/templates";
import { buildIcs, meetingUrlFor } from "@/lib/scheduling/ics";
import { introUrl } from "@/lib/urls";
import { DomainError, type FeedbackInput, type RespondInput } from "@/lib/validation";
import { logEvent } from "./events";
import { explainPairing, runMatching, toPerson } from "./matching";

/**
 * The life of an introduction:
 *
 *   pending ──accept──▶ accepted ──confirm a time──▶ scheduled ──▶ completed
 *      │                   │                            │
 *      ├─decline─▶ declined└────────────cancel──────────┴─▶ cancelled
 *      ├─no reply─▶ expired
 *      └─request filled/closed─▶ withdrawn
 *
 * Every transition is guarded by the current status in the WHERE clause, so
 * double clicks and races resolve to exactly one winner.
 */

export interface IntroBundle {
  intro: Intro;
  request: HelpRequest;
  requester: User;
  expert: User;
  call: Call | null;
  feedback: Feedback[];
}

export type IntroRole = "expert" | "requester";

export async function getIntroBundle(introId: string): Promise<IntroBundle | null> {
  if (!/^[0-9a-f-]{36}$/i.test(introId)) return null;
  const db = await getDb();
  const [intro] = await db.select().from(intros).where(eq(intros.id, introId)).limit(1);
  if (!intro) return null;
  const [request] = await db.select().from(helpRequests).where(eq(helpRequests.id, intro.requestId)).limit(1);
  if (!request) return null;
  const people = await db
    .select()
    .from(users)
    .where(inArray(users.id, [intro.expertId, request.requesterId]));
  const expert = people.find((p) => p.id === intro.expertId);
  const requester = people.find((p) => p.id === request.requesterId);
  if (!expert || !requester) return null;
  const [call] = await db.select().from(calls).where(eq(calls.introId, introId)).limit(1);
  const notes = await db.select().from(feedback).where(eq(feedback.introId, introId));
  return { intro, request, requester, expert, call: call ?? null, feedback: notes };
}

export function roleIn(bundle: IntroBundle, userId: string): IntroRole | null {
  if (userId === bundle.expert.id) return "expert";
  if (userId === bundle.requester.id) return "requester";
  return null;
}

function requireRole(bundle: IntroBundle, userId: string): IntroRole {
  const role = roleIn(bundle, userId);
  if (!role) throw new DomainError("You're not part of this introduction.", "forbidden");
  return role;
}

const STATUS_MESSAGES: Partial<Record<Intro["status"], string>> = {
  accepted: "You've already said yes to this one.",
  scheduled: "This one is already on the calendar.",
  completed: "This conversation has already happened.",
  declined: "You already passed on this one.",
  expired: "This request was held for you for a few days and has since gone to someone else.",
  withdrawn: "Someone else picked this up, or the request was closed. Thanks for looking.",
  cancelled: "This introduction was cancelled.",
};

const MIN_LEAD_MS = 30 * 60_000;
const MAX_LEAD_MS = 90 * 24 * 3600_000;

function validSlots(slots: string[], now: Date): Date[] {
  const out = new Map<number, Date>();
  for (const iso of slots) {
    const date = new Date(iso);
    const lead = date.getTime() - now.getTime();
    if (Number.isNaN(date.getTime())) continue;
    if (lead < MIN_LEAD_MS) throw new DomainError("Offer times at least half an hour from now.", "slot_past");
    if (lead > MAX_LEAD_MS) throw new DomainError("Offer times within the next three months.", "slot_far");
    out.set(date.getTime(), date);
  }
  return [...out.values()].sort((a, b) => a.getTime() - b.getTime());
}

/* ------------------------------------------------------------------ */
/* Expert responds                                                     */
/* ------------------------------------------------------------------ */

async function notifyAccepted(tx: DbOrTx, bundle: IntroBundle, intro: Intro, volunteered: boolean): Promise<void> {
  await queueEmail(
    tx,
    expertAcceptedEmail({
      requester: toPerson(bundle.requester),
      expert: { name: bundle.expert.name, headline: bundle.expert.headline, email: bundle.expert.email },
      request: { id: bundle.request.id, title: bundle.request.title },
      reasons: intro.reasons,
      note: intro.expertNote,
      volunteered,
      mode: intro.schedulingMode ?? "slots",
      slots: intro.proposedSlots.map((s) => new Date(s)),
      durationMinutes: intro.durationMinutes,
      schedulingUrl: intro.schedulingUrl ?? undefined,
      scheduleUrl: introUrl(intro.id, bundle.requester.id),
    }),
    { to: { email: bundle.requester.email, userId: bundle.requester.id }, dedupeKey: `accepted:${intro.id}` },
  );
}

function schedulingColumns(input: RespondInput, expert: User, now: Date) {
  if (input.mode === "link") {
    const url = input.schedulingUrl ?? expert.schedulingUrl;
    if (!url) throw new DomainError("Add your booking link, or offer times instead.", "no_link");
    return { schedulingMode: "link" as const, schedulingUrl: url, proposedSlots: [] as string[], slotsProposedBy: null };
  }
  const slots = validSlots(input.slots, now);
  if (slots.length === 0) throw new DomainError("Offer at least one time.", "no_slots");
  return {
    schedulingMode: "slots" as const,
    schedulingUrl: null,
    proposedSlots: slots.map((s) => s.toISOString()),
    slotsProposedBy: "expert" as const,
  };
}

/** "I can help." The first expert to accept takes the request; other pending intros are released. */
export async function acceptIntro(introId: string, actorId: string, input: RespondInput, now: Date = new Date()): Promise<void> {
  const db = await getDb();
  const bundle = await getIntroBundle(introId);
  if (!bundle) throw new DomainError("That introduction doesn't exist.", "not_found");
  if (roleIn(bundle, actorId) !== "expert") throw new DomainError("Only the person we asked can accept this.", "forbidden");
  if (bundle.intro.status !== "pending") throw new DomainError(STATUS_MESSAGES[bundle.intro.status] ?? "This is no longer open.", "state");
  if (bundle.request.status !== "open") throw new DomainError("This request has already been taken care of. Thanks for looking.", "state");

  const scheduling = schedulingColumns(input, bundle.expert, now);

  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(intros)
      .set({ status: "accepted", respondedAt: now, expertNote: input.note, durationMinutes: input.durationMinutes, ...scheduling })
      .where(and(eq(intros.id, introId), eq(intros.status, "pending")))
      .returning();
    if (!updated) throw new DomainError("This is no longer open.", "state");

    const [claimed] = await tx
      .update(helpRequests)
      .set({ status: "matched" })
      .where(and(eq(helpRequests.id, bundle.request.id), eq(helpRequests.status, "open")))
      .returning({ id: helpRequests.id });
    if (!claimed) throw new DomainError("Someone else accepted a moment before you. Thanks for looking.", "state");

    await tx
      .update(intros)
      .set({ status: "withdrawn" })
      .where(and(eq(intros.requestId, bundle.request.id), eq(intros.status, "pending"), ne(intros.id, introId)));

    await notifyAccepted(tx, bundle, updated, false);
    await logEvent(tx, "intro.accepted", { actorId, subjectId: introId, data: { mode: scheduling.schedulingMode, round: updated.round } });
  });
}

export async function declineIntro(introId: string, actorId: string, reason: string, now: Date = new Date()): Promise<void> {
  const db = await getDb();
  const bundle = await getIntroBundle(introId);
  if (!bundle) throw new DomainError("That introduction doesn't exist.", "not_found");
  if (roleIn(bundle, actorId) !== "expert") throw new DomainError("Only the person we asked can respond to this.", "forbidden");
  if (bundle.intro.status === "declined") return;
  if (bundle.intro.status !== "pending") throw new DomainError(STATUS_MESSAGES[bundle.intro.status] ?? "This is no longer open.", "state");

  await db
    .update(intros)
    .set({ status: "declined", respondedAt: now, declineReason: reason.trim().slice(0, 500) })
    .where(and(eq(intros.id, introId), eq(intros.status, "pending")));
  await logEvent(db, "intro.declined", { actorId, subjectId: introId, data: { reason: reason.trim().slice(0, 200) } });

  // If that was the last person we were waiting on, ask the next best matches now.
  await runMatching(bundle.request.id, { force: true, now });
}

/** A member offers to help with a request they found on the board. */
export async function volunteerForRequest(requestId: string, actor: User, input: RespondInput, now: Date = new Date()): Promise<string> {
  const db = await getDb();
  const [request] = await db.select().from(helpRequests).where(eq(helpRequests.id, requestId)).limit(1);
  if (!request) throw new DomainError("That request doesn't exist.", "not_found");
  if (request.requesterId === actor.id) throw new DomainError("This is your own request.", "self");
  if (!actor.emailVerifiedAt || actor.status === "suspended") throw new DomainError("Confirm your email address first.", "unverified");
  if (request.status !== "open") throw new DomainError("Someone is already helping with this one. Thanks for offering.", "state");

  const [existing] = await db
    .select()
    .from(intros)
    .where(and(eq(intros.requestId, requestId), eq(intros.expertId, actor.id)))
    .limit(1);
  if (existing?.status === "pending") {
    await acceptIntro(existing.id, actor.id, input, now);
    return existing.id;
  }
  if (existing) throw new DomainError(STATUS_MESSAGES[existing.status] ?? "You've already responded to this request.", "state");
  if (request.visibility !== "network") throw new DomainError("This request isn't open to offers.", "forbidden");

  const [requester] = await db.select().from(users).where(eq(users.id, request.requesterId)).limit(1);
  if (!requester) throw new DomainError("That request doesn't exist.", "not_found");

  const scheduling = schedulingColumns(input, actor, now);
  const pairing = await explainPairing(db, request, actor.id);

  return db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(helpRequests)
      .set({ status: "matched" })
      .where(and(eq(helpRequests.id, requestId), eq(helpRequests.status, "open")))
      .returning({ id: helpRequests.id });
    if (!claimed) throw new DomainError("Someone is already helping with this one. Thanks for offering.", "state");

    const [intro] = await tx
      .insert(intros)
      .values({
        requestId,
        expertId: actor.id,
        source: "volunteer",
        status: "accepted",
        round: request.matchRound,
        score: pairing.score,
        scoreBreakdown: pairing.candidate?.breakdown,
        reasons: pairing.reasons,
        expertNote: input.note,
        durationMinutes: input.durationMinutes,
        respondedAt: now,
        ...scheduling,
      })
      .returning();

    await tx
      .update(intros)
      .set({ status: "withdrawn" })
      .where(and(eq(intros.requestId, requestId), eq(intros.status, "pending")));

    await notifyAccepted(tx, { intro, request, requester, expert: actor, call: null, feedback: [] }, intro, true);
    await logEvent(tx, "intro.volunteered", { actorId: actor.id, subjectId: intro.id, data: { requestId } });
    return intro.id;
  });
}

/* ------------------------------------------------------------------ */
/* Agreeing on a time                                                  */
/* ------------------------------------------------------------------ */

/** Either side suggests (new) times; the other side then picks one. */
export async function proposeSlots(introId: string, actorId: string, slots: string[], now: Date = new Date()): Promise<void> {
  const db = await getDb();
  const bundle = await getIntroBundle(introId);
  if (!bundle) throw new DomainError("That introduction doesn't exist.", "not_found");
  const role = requireRole(bundle, actorId);
  if (bundle.intro.status !== "accepted") throw new DomainError("Times can only be suggested before a call is booked.", "state");
  const valid = validSlots(slots, now);
  if (valid.length === 0) throw new DomainError("Suggest at least one time.", "no_slots");
  const isoSlots = valid.map((s) => s.toISOString());

  await db
    .update(intros)
    .set({ schedulingMode: "slots", proposedSlots: isoSlots, slotsProposedBy: role })
    .where(and(eq(intros.id, introId), eq(intros.status, "accepted")));

  const other = role === "expert" ? bundle.requester : bundle.expert;
  const me = role === "expert" ? bundle.expert : bundle.requester;
  await queueEmail(
    db,
    slotsProposedEmail({
      to: toPerson(other),
      fromName: me.name,
      request: { title: bundle.request.title },
      slots: valid,
      durationMinutes: bundle.intro.durationMinutes,
      scheduleUrl: introUrl(introId, other.id),
    }),
    { to: { email: other.email, userId: other.id }, dedupeKey: `slots:${introId}:${role}:${isoSlots.join(",")}` },
  );
  await logEvent(db, "intro.slots_proposed", { actorId, subjectId: introId, data: { by: role, count: valid.length } });
}

/** The side that did *not* propose picks one of the offered times: the call is booked. */
export async function confirmSlot(introId: string, actorId: string, slotIso: string, now: Date = new Date()): Promise<Call> {
  const db = await getDb();
  const bundle = await getIntroBundle(introId);
  if (!bundle) throw new DomainError("That introduction doesn't exist.", "not_found");
  const role = requireRole(bundle, actorId);
  const { intro } = bundle;
  if (intro.status === "scheduled" && bundle.call) return bundle.call;
  if (intro.status !== "accepted" || intro.schedulingMode !== "slots") throw new DomainError("There's nothing to confirm here right now.", "state");
  if (intro.slotsProposedBy === role) throw new DomainError("You suggested these times. The other person picks one.", "own_slots");

  const startsAt = new Date(slotIso);
  if (!intro.proposedSlots.some((s) => new Date(s).getTime() === startsAt.getTime())) {
    throw new DomainError("That time is no longer on offer. Pick one from the list.", "slot_unknown");
  }
  if (startsAt.getTime() <= now.getTime()) throw new DomainError("That time has passed. Pick another, or suggest new ones.", "slot_past");

  const meetingUrl = meetingUrlFor(bundle.expert.meetingUrl);

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(intros)
      .set({ status: "scheduled" })
      .where(and(eq(intros.id, introId), eq(intros.status, "accepted")))
      .returning({ id: intros.id });
    if (!updated) throw new DomainError("There's nothing to confirm here right now.", "state");

    const [call] = await tx.insert(calls).values({ introId, startsAt, durationMinutes: intro.durationMinutes, meetingUrl, createdAt: now }).returning();
    await tx.update(helpRequests).set({ status: "scheduled" }).where(eq(helpRequests.id, bundle.request.id));

    const ics = buildIcs({
      uid: call.id,
      startsAt,
      durationMinutes: call.durationMinutes,
      summary: `${firstName(bundle.requester.name)} × ${firstName(bundle.expert.name)}: ${bundle.request.title}`,
      description: `Join: ${meetingUrl}\n\nAbout: ${bundle.request.title}`,
      url: meetingUrl,
      now,
    });
    for (const [to, other, toRole] of [
      [bundle.requester, bundle.expert, "requester"],
      [bundle.expert, bundle.requester, "expert"],
    ] as const) {
      await queueEmail(
        tx,
        callConfirmedEmail({
          to: toPerson(to),
          other: { name: other.name, email: other.email, headline: other.headline },
          role: toRole,
          request: { id: bundle.request.id, title: bundle.request.title },
          startsAt,
          durationMinutes: call.durationMinutes,
          meetingUrl,
          introUrl: introUrl(introId, to.id),
          ics,
        }),
        { to: { email: to.email, userId: to.id }, dedupeKey: `call-confirmed:${call.id}:${to.id}` },
      );
    }
    await logEvent(tx, "call.scheduled", { actorId, subjectId: introId, data: { startsAt: startsAt.toISOString() } });
    return call;
  });
}

/* ------------------------------------------------------------------ */
/* Cancelling and completing                                           */
/* ------------------------------------------------------------------ */

/** Either side backs out after accepting. The request re-opens and matching resumes. */
export async function cancelIntro(introId: string, actorId: string, reason: string, now: Date = new Date()): Promise<void> {
  const db = await getDb();
  const bundle = await getIntroBundle(introId);
  if (!bundle) throw new DomainError("That introduction doesn't exist.", "not_found");
  const role = requireRole(bundle, actorId);
  if (bundle.intro.status === "cancelled") return;
  if (bundle.intro.status !== "accepted" && bundle.intro.status !== "scheduled") {
    throw new DomainError("There's nothing to cancel here.", "state");
  }
  const other = role === "expert" ? bundle.requester : bundle.expert;
  const me = role === "expert" ? bundle.expert : bundle.requester;

  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(intros)
      .set({ status: "cancelled", declineReason: reason.trim().slice(0, 500) })
      .where(and(eq(intros.id, introId), inArray(intros.status, ["accepted", "scheduled"])))
      .returning({ id: intros.id });
    if (!updated) return;
    await tx.update(calls).set({ status: "cancelled" }).where(eq(calls.introId, introId));
    await tx
      .update(helpRequests)
      .set({ status: "open" })
      .where(and(eq(helpRequests.id, bundle.request.id), inArray(helpRequests.status, ["matched", "scheduled"])));
    await queueEmail(
      tx,
      introCancelledEmail({
        to: toPerson(other),
        byName: me.name,
        request: { id: bundle.request.id, title: bundle.request.title },
        reason,
        toRole: role === "expert" ? "requester" : "expert",
      }),
      { to: { email: other.email, userId: other.id }, dedupeKey: `intro-cancelled:${introId}` },
    );
    await logEvent(tx, "intro.cancelled", { actorId, subjectId: introId, data: { by: role } });
  });

  await runMatching(bundle.request.id, { force: true, now });
}

async function queueFeedbackRequests(tx: DbOrTx, bundle: IntroBundle): Promise<void> {
  for (const [to, other, role] of [
    [bundle.requester, bundle.expert, "requester"],
    [bundle.expert, bundle.requester, "expert"],
  ] as const) {
    await queueEmail(
      tx,
      feedbackRequestEmail({
        to: toPerson(to),
        otherName: other.name,
        role,
        request: { title: bundle.request.title },
        feedbackUrl: introUrl(bundle.intro.id, to.id, { params: { feedback: "1" } }),
      }),
      { to: { email: to.email, userId: to.id }, dedupeKey: `feedback-request:${bundle.intro.id}:${to.id}` },
    );
  }
}

/** Mark the conversation as done (by a participant, or by the cron job after the call ends). */
export async function completeIntro(introId: string, actorId: string | null): Promise<void> {
  const db = await getDb();
  const bundle = await getIntroBundle(introId);
  if (!bundle) throw new DomainError("That introduction doesn't exist.", "not_found");
  if (actorId) requireRole(bundle, actorId);
  if (bundle.intro.status === "completed") return;
  if (bundle.intro.status !== "accepted" && bundle.intro.status !== "scheduled") throw new DomainError("This can't be marked as done.", "state");

  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(intros)
      .set({ status: "completed" })
      .where(and(eq(intros.id, introId), inArray(intros.status, ["accepted", "scheduled"])))
      .returning({ id: intros.id });
    if (!updated) return;
    await tx
      .update(calls)
      .set({ status: "completed" })
      .where(and(eq(calls.introId, introId), eq(calls.status, "confirmed")));
    await tx
      .update(helpRequests)
      .set({ status: "completed" })
      .where(and(eq(helpRequests.id, bundle.request.id), inArray(helpRequests.status, ["matched", "scheduled"])));
    await queueFeedbackRequests(tx, bundle);
    await logEvent(tx, "intro.completed", { actorId, subjectId: introId });
  });
}

/** For booking-link intros we never learn the time; a week on, ask how it went. */
export async function sendFollowUp(introId: string): Promise<void> {
  const db = await getDb();
  const bundle = await getIntroBundle(introId);
  if (!bundle || bundle.intro.status !== "accepted") return;
  await db.transaction(async (tx) => {
    await tx.update(intros).set({ followUpSentAt: new Date() }).where(eq(intros.id, introId));
    await queueFeedbackRequests(tx, bundle);
  });
}

/* ------------------------------------------------------------------ */
/* Feedback                                                            */
/* ------------------------------------------------------------------ */

export async function submitFeedback(introId: string, actorId: string, input: FeedbackInput): Promise<void> {
  const db = await getDb();
  const bundle = await getIntroBundle(introId);
  if (!bundle) throw new DomainError("That introduction doesn't exist.", "not_found");
  const role = requireRole(bundle, actorId);
  if (!["accepted", "scheduled", "completed"].includes(bundle.intro.status)) {
    throw new DomainError("Feedback opens once you've been introduced.", "state");
  }
  const other = role === "expert" ? bundle.requester : bundle.expert;

  await db.transaction(async (tx) => {
    await tx
      .insert(feedback)
      .values({ introId, fromUserId: actorId, toUserId: other.id, rating: input.rating, happened: input.happened, comment: input.comment })
      .onConflictDoUpdate({
        target: [feedback.introId, feedback.fromUserId],
        set: { rating: input.rating, happened: input.happened, comment: input.comment },
      });

    if (input.happened && bundle.intro.status !== "completed") {
      await tx.update(intros).set({ status: "completed" }).where(eq(intros.id, introId));
      await tx
        .update(calls)
        .set({ status: "completed" })
        .where(and(eq(calls.introId, introId), eq(calls.status, "confirmed")));
      await tx
        .update(helpRequests)
        .set({ status: "completed" })
        .where(and(eq(helpRequests.id, bundle.request.id), inArray(helpRequests.status, ["matched", "scheduled"])));
    }

    if (role === "requester" && input.happened) {
      await queueEmail(
        tx,
        feedbackReceivedEmail({
          expert: toPerson(bundle.expert),
          requesterFirstName: firstName(bundle.requester.name),
          request: { title: bundle.request.title },
          rating: input.rating,
          comment: input.comment,
        }),
        { to: { email: bundle.expert.email, userId: bundle.expert.id }, dedupeKey: `feedback-received:${introId}` },
      );
    }
    await logEvent(tx, "feedback.submitted", { actorId, subjectId: introId, data: { role, rating: input.rating, happened: input.happened } });
  });
}

/* ------------------------------------------------------------------ */
/* Lists for the dashboard                                             */
/* ------------------------------------------------------------------ */

export interface IntroListItem {
  intro: Intro;
  request: Pick<HelpRequest, "id" | "title" | "domains" | "kind" | "problem">;
  counterpartName: string;
  call: Call | null;
}

/** Intros where this member is the expert, newest first. */
export async function listIntrosForExpert(userId: string, limit = 50): Promise<IntroListItem[]> {
  const db = await getDb();
  const rows = await db
    .select({ intro: intros, request: helpRequests, requesterName: users.name, call: calls })
    .from(intros)
    .innerJoin(helpRequests, eq(helpRequests.id, intros.requestId))
    .innerJoin(users, eq(users.id, helpRequests.requesterId))
    .leftJoin(calls, eq(calls.introId, intros.id))
    .where(eq(intros.expertId, userId))
    .orderBy(desc(intros.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    intro: r.intro,
    request: { id: r.request.id, title: r.request.title, domains: r.request.domains, kind: r.request.kind, problem: r.request.problem },
    // The requester's full name is only revealed once the expert has said yes.
    counterpartName: ["accepted", "scheduled", "completed"].includes(r.intro.status) ? r.requesterName : firstName(r.requesterName),
    call: r.call,
  }));
}

export async function listUpcomingCalls(userId: string, now: Date = new Date()) {
  const db = await getDb();
  const rows = await db
    .select({ call: calls, intro: intros, request: helpRequests })
    .from(calls)
    .innerJoin(intros, eq(intros.id, calls.introId))
    .innerJoin(helpRequests, eq(helpRequests.id, intros.requestId))
    .where(and(eq(calls.status, "confirmed"), or(eq(intros.expertId, userId), eq(helpRequests.requesterId, userId))))
    .orderBy(calls.startsAt)
    .limit(20);
  return rows.filter((r) => r.call.startsAt.getTime() + r.call.durationMinutes * 60_000 > now.getTime());
}

/** Finished calls this member hasn't left feedback on yet (most recent first). */
export async function listFeedbackDue(userId: string): Promise<{ introId: string; title: string; otherName: string }[]> {
  const db = await getDb();
  const expertUser = alias(users, "expert_user");
  const rows = await db
    .select({
      introId: intros.id,
      title: helpRequests.title,
      expertId: intros.expertId,
      expertName: expertUser.name,
      requesterName: users.name,
      feedbackId: feedback.id,
    })
    .from(intros)
    .innerJoin(helpRequests, eq(helpRequests.id, intros.requestId))
    .innerJoin(users, eq(users.id, helpRequests.requesterId))
    .innerJoin(expertUser, eq(expertUser.id, intros.expertId))
    .leftJoin(feedback, and(eq(feedback.introId, intros.id), eq(feedback.fromUserId, userId)))
    .where(and(eq(intros.status, "completed"), or(eq(intros.expertId, userId), eq(helpRequests.requesterId, userId))))
    .orderBy(desc(intros.updatedAt))
    .limit(20);
  return rows
    .filter((r) => r.feedbackId === null)
    .map((r) => ({ introId: r.introId, title: r.title, otherName: r.expertId === userId ? r.requesterName : r.expertName }));
}
