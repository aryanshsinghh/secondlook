import { and, asc, count, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { getConfig } from "@/lib/config";
import { getDb, type DbOrTx } from "@/lib/db";
import {
  ACTIVE_INTRO_STATUSES,
  attachments,
  expertise,
  feedback,
  helpRequests,
  intros,
  users,
  type FitReasons,
  type HelpRequest,
  type User,
} from "@/lib/db/schema";
import { queueEmail } from "@/lib/email/outbox";
import { firstName, introEmail, requestMatchedEmail, requestSearchingEmail, type Person, type RequestSummary } from "@/lib/email/templates";
import { explainMatch, matchArea } from "@/lib/matching/explain";
import { applyLlmAssessments, rerankWithLlm, type LlmAssessment } from "@/lib/matching/llm";
import { EMPTY_STATS, scoreCandidates, type ExpertCandidate, type RequestProfile, type ScoredCandidate } from "@/lib/matching/score";
import { inferDomains } from "@/lib/matching/taxonomy";
import { daysFromNow, hoursFromNow } from "@/lib/time";
import { introUrl } from "@/lib/urls";
import { logEvent } from "./events";

/**
 * The matching engine: turns an open request into a small batch of
 * introductions, each with a written reason.
 *
 *   1. Load every active, verified expert with their track record.
 *   2. Score them deterministically (lib/matching/score.ts).
 *   3. Optionally let Claude re-rank the shortlist and write the reasons.
 *   4. Email the top few. If they pass or go quiet, the next round asks others.
 */

export function toPerson(user: Pick<User, "id" | "name" | "email" | "timezone">): Person {
  return { id: user.id, name: user.name, email: user.email, timezone: user.timezone };
}

export function toRequestProfile(request: HelpRequest, requesterTimezone: string): RequestProfile {
  const domains =
    request.domains.length > 0 ? request.domains : inferDomains([request.title, request.goal, request.problem, request.aiOutputSummary].join(" "));
  return {
    id: request.id,
    requesterId: request.requesterId,
    requesterTimezone,
    title: request.title,
    goal: request.goal,
    aiTool: request.aiTool,
    aiOutputSummary: request.aiOutputSummary,
    problem: request.problem,
    desiredOutcome: request.desiredOutcome,
    domains,
    skills: request.skills,
    kind: request.kind,
    urgency: request.urgency,
  };
}

export function summarizeRequest(request: HelpRequest, attachmentCount: number): RequestSummary {
  return {
    id: request.id,
    title: request.title,
    goal: request.goal,
    aiTool: request.aiTool,
    aiOutputSummary: request.aiOutputSummary,
    problem: request.problem,
    desiredOutcome: request.desiredOutcome,
    domains: request.domains,
    kind: request.kind,
    linkCount: request.links.length,
    attachmentCount,
  };
}

/** Every member we could introduce someone to, with the stats the scorer needs. */
export async function loadExpertPool(db: DbOrTx, now: Date = new Date()): Promise<ExpertCandidate[]> {
  const people = await db
    .select()
    .from(users)
    .where(and(eq(users.status, "active"), eq(users.canHelp, true), isNotNull(users.emailVerifiedAt)));
  if (people.length === 0) return [];

  const weekAgo = daysFromNow(-7, now).toISOString();
  const [expertiseRows, introStats, ratingStats] = await Promise.all([
    db.select().from(expertise),
    db
      .select({
        expertId: intros.expertId,
        total: sql<number>`count(*)`.mapWith(Number),
        accepted: sql<number>`count(*) filter (where ${intros.status} in ('accepted', 'scheduled', 'completed', 'cancelled'))`.mapWith(Number),
        declined: sql<number>`count(*) filter (where ${intros.status} = 'declined')`.mapWith(Number),
        expired: sql<number>`count(*) filter (where ${intros.status} = 'expired')`.mapWith(Number),
        pending: sql<number>`count(*) filter (where ${intros.status} = 'pending')`.mapWith(Number),
        last7: sql<number>`count(*) filter (where ${intros.source} = 'engine' and ${intros.createdAt} > ${weekAgo}::timestamptz)`.mapWith(Number),
      })
      .from(intros)
      .groupBy(intros.expertId),
    db
      .select({
        userId: feedback.toUserId,
        ratingCount: sql<number>`count(*)`.mapWith(Number),
        ratingSum: sql<number>`coalesce(sum(${feedback.rating}), 0)`.mapWith(Number),
      })
      .from(feedback)
      .innerJoin(intros, eq(intros.id, feedback.introId))
      .where(and(eq(intros.expertId, feedback.toUserId), eq(feedback.happened, true)))
      .groupBy(feedback.toUserId),
  ]);

  const expertiseByUser = new Map<string, typeof expertiseRows>();
  for (const row of expertiseRows) expertiseByUser.set(row.userId, [...(expertiseByUser.get(row.userId) ?? []), row]);
  const introsByUser = new Map(introStats.map((s) => [s.expertId, s]));
  const ratingsByUser = new Map(ratingStats.map((s) => [s.userId, s]));

  const pool: ExpertCandidate[] = [];
  for (const u of people) {
    const mine = expertiseByUser.get(u.id) ?? [];
    if (mine.length === 0) continue;
    const i = introsByUser.get(u.id);
    const r = ratingsByUser.get(u.id);
    pool.push({
      id: u.id,
      name: u.name,
      headline: u.headline,
      bio: u.bio,
      timezone: u.timezone,
      openToMentoring: u.openToMentoring,
      weeklyCapacity: u.weeklyCapacity,
      expertise: mine.map((e) => ({
        domain: e.domain,
        title: e.title,
        skills: e.skills,
        years: e.years,
        description: e.description,
        proof: e.proof,
      })),
      stats: {
        ...EMPTY_STATS,
        ratingCount: r?.ratingCount ?? 0,
        ratingSum: r?.ratingSum ?? 0,
        introsAccepted: i?.accepted ?? 0,
        introsDeclined: i?.declined ?? 0,
        introsExpired: i?.expired ?? 0,
        introsLast7Days: i?.last7 ?? 0,
        pendingIntros: i?.pending ?? 0,
        totalIntros: i?.total ?? 0,
      },
    });
  }
  return pool;
}

/* ------------------------------------------------------------------ */
/* Ranking                                                             */
/* ------------------------------------------------------------------ */

export interface RankedMatch {
  candidate: ScoredCandidate;
  reasons: FitReasons;
}

type Reranker = typeof rerankWithLlm;
let reranker: Reranker = rerankWithLlm;

/** Test helper: replace the Claude call. */
export function setRerankerForTests(fn: Reranker | undefined): void {
  reranker = fn ?? rerankWithLlm;
}

/** Stage 1 + optional stage 2. Returns matches best first, each with its written reasons. */
export async function rankExperts(
  profile: RequestProfile,
  pool: ExpertCandidate[],
  opts: { excludeExpertIds?: Set<string>; useLlm?: boolean; now?: Date } = {},
): Promise<RankedMatch[]> {
  const { matching } = getConfig();
  const scored = scoreCandidates(profile, pool, {
    excludeExpertIds: opts.excludeExpertIds,
    minScore: matching.minScore,
    now: opts.now,
  });
  if (scored.length === 0) return [];

  const useLlm = opts.useLlm ?? matching.llm.enabled;
  let assessments: Map<string, LlmAssessment> | null = null;
  const shortlist = scored.slice(0, matching.llm.candidates);
  if (useLlm) {
    assessments = await reranker(profile, shortlist, { model: matching.llm.model, effort: matching.llm.effort });
  }

  if (assessments) {
    const merged = applyLlmAssessments(shortlist, assessments);
    return merged.map((m) => ({
      candidate: m.candidate,
      reasons: m.reasons ? { ...m.reasons, area: matchArea(m.candidate) } : explainMatch(profile, m.candidate),
    }));
  }
  return scored.map((candidate) => ({ candidate, reasons: explainMatch(profile, candidate) }));
}

/* ------------------------------------------------------------------ */
/* Running a round                                                     */
/* ------------------------------------------------------------------ */

export type MatchingOutcome =
  { status: "sent"; introIds: string[]; round: number } | { status: "no_candidates" } | { status: "exhausted" } | { status: "skipped"; reason: string };

export async function runMatching(requestId: string, opts: { force?: boolean; now?: Date } = {}): Promise<MatchingOutcome> {
  const db = await getDb();
  const { matching } = getConfig();
  const now = opts.now ?? new Date();

  // Claim the request so two concurrent runs (post-submit + cron) can't both send a batch.
  const guard = new Date(now.getTime() - 60_000);
  const [request] = await db
    .update(helpRequests)
    .set({ lastMatchedAt: now })
    .where(
      and(
        eq(helpRequests.id, requestId),
        eq(helpRequests.status, "open"),
        opts.force ? undefined : or(isNull(helpRequests.lastMatchedAt), lt(helpRequests.lastMatchedAt, guard)),
      ),
    )
    .returning();
  if (!request) return { status: "skipped", reason: "not open, or matched moments ago" };

  const [requester] = await db.select().from(users).where(eq(users.id, request.requesterId)).limit(1);
  if (!requester || requester.status === "suspended") return { status: "skipped", reason: "requester unavailable" };

  const existing = await db.select({ expertId: intros.expertId, status: intros.status }).from(intros).where(eq(intros.requestId, requestId));
  if (existing.some((i) => ACTIVE_INTRO_STATUSES.includes(i.status))) {
    return { status: "skipped", reason: "an intro is still in flight" };
  }

  const notifySearching = async () => {
    if (request.exhaustedNotifiedAt) return;
    await db.update(helpRequests).set({ exhaustedNotifiedAt: now }).where(eq(helpRequests.id, requestId));
    await queueEmail(
      db,
      requestSearchingEmail({
        requester: toPerson(requester),
        request: { id: request.id, title: request.title },
        onBoard: request.visibility === "network",
      }),
      { to: { email: requester.email, userId: requester.id }, dedupeKey: `request-searching:${request.id}` },
    );
  };

  if (request.matchRound >= matching.maxRounds) {
    await notifySearching();
    return { status: "exhausted" };
  }

  const pool = await loadExpertPool(db, now);
  const profile = toRequestProfile(request, requester.timezone);
  const ranked = await rankExperts(profile, pool, { excludeExpertIds: new Set(existing.map((i) => i.expertId)), now });
  const chosen = ranked.slice(0, matching.batchSize);

  if (chosen.length === 0) {
    await notifySearching();
    await logEvent(db, "matching.no_candidates", { subjectId: request.id, data: { pool: pool.length, round: request.matchRound } });
    return { status: "no_candidates" };
  }

  const [{ value: attachmentCount }] = await db.select({ value: count() }).from(attachments).where(eq(attachments.requestId, requestId));
  const summary = summarizeRequest(request, attachmentCount);
  const round = request.matchRound + 1;
  const expiresAt = hoursFromNow(matching.introTtlHours, now);
  const expertRows = await db
    .select()
    .from(users)
    .where(
      inArray(
        users.id,
        chosen.map((c) => c.candidate.expert.id),
      ),
    );
  const expertById = new Map(expertRows.map((u) => [u.id, u]));

  const introIds = await db.transaction(async (tx) => {
    const ids: string[] = [];
    for (const match of chosen) {
      const expert = expertById.get(match.candidate.expert.id);
      if (!expert) continue;
      const [intro] = await tx
        .insert(intros)
        .values({
          requestId,
          expertId: expert.id,
          source: "engine",
          status: "pending",
          round,
          score: match.candidate.score,
          scoreBreakdown: match.candidate.breakdown,
          reasons: match.reasons,
          sentAt: now,
          expiresAt,
        })
        .onConflictDoNothing({ target: [intros.requestId, intros.expertId] })
        .returning({ id: intros.id });
      if (!intro) continue;
      ids.push(intro.id);
      await queueEmail(
        tx,
        introEmail({
          expert: toPerson(expert),
          requesterFirstName: firstName(requester.name),
          request: summary,
          reasons: match.reasons,
          acceptUrl: introUrl(intro.id, expert.id),
          declineUrl: introUrl(intro.id, expert.id, { params: { respond: "decline" } }),
          expiresAt,
        }),
        { to: { email: expert.email, userId: expert.id }, dedupeKey: `intro:${intro.id}` },
      );
    }
    await tx.update(helpRequests).set({ matchRound: round, lastMatchedAt: now }).where(eq(helpRequests.id, requestId));

    if (round === 1 && ids.length > 0) {
      await queueEmail(
        tx,
        requestMatchedEmail({
          requester: toPerson(requester),
          request: { id: request.id, title: request.title },
          experts: chosen.map((c) => ({ headline: c.candidate.expert.headline, reason: toRequesterReason(c.reasons) })),
        }),
        { to: { email: requester.email, userId: requester.id }, dedupeKey: `request-matched:${request.id}` },
      );
    }
    await logEvent(tx, "matching.round_sent", {
      subjectId: request.id,
      data: { round, intros: ids.length, pool: pool.length, llm: chosen.some((c) => c.reasons.source === "llm") },
    });
    return ids;
  });

  return introIds.length > 0 ? { status: "sent", introIds, round } : { status: "no_candidates" };
}

/** The reasons are written to the expert ("You've…"); give the requester a neutral one-liner. */
function toRequesterReason(reasons: FitReasons): string {
  return reasons.helpWith ? `We asked them to help with: ${reasons.helpWith}` : reasons.headline;
}

/* ------------------------------------------------------------------ */
/* The other direction: which open requests fit a given expert?        */
/* ------------------------------------------------------------------ */

export interface RequestFit {
  request: HelpRequest;
  score: number;
  reasons: FitReasons;
}

/**
 * Score a set of open requests against the whole pool once, then read off the
 * fit for each expert. Used by the members' board and the weekly digest.
 * Heuristic only: we don't spend LLM calls on speculative matches.
 */
export async function fitsByExpert(db: DbOrTx, requests: HelpRequest[], opts: { onlyExpertId?: string; now?: Date } = {}): Promise<Map<string, RequestFit[]>> {
  const out = new Map<string, RequestFit[]>();
  if (requests.length === 0) return out;
  const pool = await loadExpertPool(db, opts.now);
  if (pool.length === 0) return out;
  if (opts.onlyExpertId && !pool.some((e) => e.id === opts.onlyExpertId)) return out;

  const requesterIds = [...new Set(requests.map((r) => r.requesterId))];
  const requesters = await db.select({ id: users.id, timezone: users.timezone }).from(users).where(inArray(users.id, requesterIds));
  const tzById = new Map(requesters.map((r) => [r.id, r.timezone]));

  const existing = await db
    .select({ requestId: intros.requestId, expertId: intros.expertId })
    .from(intros)
    .where(
      inArray(
        intros.requestId,
        requests.map((r) => r.id),
      ),
    );
  const introduced = new Map<string, Set<string>>();
  for (const row of existing) introduced.set(row.requestId, (introduced.get(row.requestId) ?? new Set()).add(row.expertId));

  // The board and digest ignore weekly capacity: the expert is choosing to look.
  const roomy = pool.map((e) => ({ ...e, weeklyCapacity: Number.MAX_SAFE_INTEGER }));
  const { minScore } = getConfig().matching;

  for (const request of requests) {
    const profile = toRequestProfile(request, tzById.get(request.requesterId) ?? "UTC");
    const scored = scoreCandidates(profile, roomy, { excludeExpertIds: introduced.get(request.id), minScore, now: opts.now });
    for (const candidate of scored) {
      if (opts.onlyExpertId && candidate.expert.id !== opts.onlyExpertId) continue;
      const list = out.get(candidate.expert.id) ?? [];
      list.push({ request, score: candidate.score, reasons: explainMatch(profile, candidate) });
      out.set(candidate.expert.id, list);
    }
  }
  for (const list of out.values()) list.sort((a, b) => b.score - a.score);
  return out;
}

/**
 * Someone just became available as an expert (they joined, or changed what they
 * offer). Re-run matching straight away for requests that are waiting with nobody
 * in flight and that this person fits, rather than leaving the requester to the
 * twice-daily retry. The fit check is heuristic, so no LLM call is spent unless
 * there is a real candidate.
 */
export async function matchWaitingRequestsFor(expertId: string, opts: { now?: Date; limit?: number } = {}): Promise<number> {
  const db = await getDb();
  const now = opts.now ?? new Date();
  const waiting = await db
    .select()
    .from(helpRequests)
    .where(and(eq(helpRequests.status, "open"), lt(helpRequests.matchRound, getConfig().matching.maxRounds)))
    .orderBy(asc(helpRequests.createdAt))
    .limit(200);
  if (waiting.length === 0) return 0;

  const busy = await db
    .select({ requestId: intros.requestId })
    .from(intros)
    .where(
      and(
        inArray(
          intros.requestId,
          waiting.map((r) => r.id),
        ),
        inArray(intros.status, ACTIVE_INTRO_STATUSES),
      ),
    );
  const busyIds = new Set(busy.map((b) => b.requestId));
  const idle = waiting.filter((r) => !busyIds.has(r.id));

  const fits = (await fitsByExpert(db, idle, { onlyExpertId: expertId, now })).get(expertId) ?? [];
  let sent = 0;
  for (const fit of fits.slice(0, opts.limit ?? 5)) {
    const outcome = await runMatching(fit.request.id, { now });
    if (outcome.status === "sent") sent++;
  }
  return sent;
}

/** Reasons for one specific pairing (used when someone volunteers from the board). */
export async function explainPairing(
  db: DbOrTx,
  request: HelpRequest,
  expertId: string,
): Promise<{ score: number; candidate?: ScoredCandidate; reasons: FitReasons }> {
  const pool = await loadExpertPool(db);
  const [requester] = await db.select({ timezone: users.timezone }).from(users).where(eq(users.id, request.requesterId)).limit(1);
  const profile = toRequestProfile(request, requester?.timezone ?? "UTC");
  const me = pool.filter((e) => e.id === expertId).map((e) => ({ ...e, weeklyCapacity: Number.MAX_SAFE_INTEGER }));
  // Score against the full pool for honest corpus statistics, but only keep this expert.
  const scored = scoreCandidates(profile, [...pool.filter((e) => e.id !== expertId), ...me], { minScore: 0 }).find((c) => c.expert.id === expertId);
  if (scored) return { score: scored.score, candidate: scored, reasons: explainMatch(profile, scored) };
  return {
    score: 0,
    reasons: {
      headline: "They read your request on the members' board and offered to help.",
      bullets: [],
      helpWith: "",
      source: "heuristic",
    },
  };
}
