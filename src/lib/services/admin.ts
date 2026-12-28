import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { emails, feedback, helpRequests, intros, reports, users, type Email, type HelpRequest, type Report, type User } from "@/lib/db/schema";
import { DomainError } from "@/lib/validation";
import { destroyAllSessions } from "./auth";
import { logEvent } from "./events";
import { runMatching, type MatchingOutcome } from "./matching";
import { isAdmin } from "./members";

/** Everything here assumes the caller has already checked `isAdmin(actor)`. */

function assertAdmin(actor: User): void {
  if (!isAdmin(actor)) throw new DomainError("Admins only.", "forbidden");
}

export interface AdminOverview {
  members: { total: number; verified: number; experts: number; paused: number; suspended: number };
  requests: Record<string, number>;
  intros: Record<string, number>;
  /** Share of answered-or-expired engine intros that were accepted. */
  acceptanceRate: number | null;
  /** Median hours from intro email to "I can help". */
  medianHoursToAccept: number | null;
  averageRating: number | null;
  ratings: number;
  emails: Record<string, number>;
  recentRequests: (HelpRequest & { requesterName: string; requesterEmail: string })[];
  recentMembers: User[];
  openReports: (Report & { reporterEmail: string })[];
  failedEmails: Pick<Email, "id" | "toEmail" | "template" | "subject" | "lastError" | "attempts" | "createdAt">[];
}

function toCounts(rows: { key: string; n: number }[]): Record<string, number> {
  return Object.fromEntries(rows.map((r) => [r.key, r.n]));
}

export async function getAdminOverview(actor: User): Promise<AdminOverview> {
  assertAdmin(actor);
  const db = await getDb();
  const n = sql<number>`count(*)`.mapWith(Number);

  const [members] = await db
    .select({
      total: n,
      verified: sql<number>`count(*) filter (where ${users.emailVerifiedAt} is not null)`.mapWith(Number),
      experts: sql<number>`count(*) filter (where ${users.emailVerifiedAt} is not null and ${users.canHelp} and ${users.status} = 'active')`.mapWith(Number),
      paused: sql<number>`count(*) filter (where ${users.status} = 'paused')`.mapWith(Number),
      suspended: sql<number>`count(*) filter (where ${users.status} = 'suspended')`.mapWith(Number),
    })
    .from(users);

  const requestCounts = await db.select({ key: helpRequests.status, n }).from(helpRequests).groupBy(helpRequests.status);
  const introCounts = await db.select({ key: intros.status, n }).from(intros).groupBy(intros.status);
  const emailCounts = await db.select({ key: emails.status, n }).from(emails).groupBy(emails.status);

  const answered = await db
    .select({ status: intros.status, sentAt: intros.sentAt, respondedAt: intros.respondedAt })
    .from(intros)
    .where(and(eq(intros.source, "engine"), inArray(intros.status, ["accepted", "scheduled", "completed", "cancelled", "declined", "expired"])));
  const accepted = answered.filter((a) => !["declined", "expired"].includes(a.status));
  const hours = accepted
    .filter((a) => a.sentAt && a.respondedAt)
    .map((a) => (a.respondedAt!.getTime() - a.sentAt!.getTime()) / 3_600_000)
    .sort((x, y) => x - y);

  const [rating] = await db
    .select({ count: n, avg: sql<number | null>`avg(${feedback.rating})`.mapWith(Number) })
    .from(feedback)
    .where(eq(feedback.happened, true));

  const recentRequests = await db
    .select({ request: helpRequests, requesterName: users.name, requesterEmail: users.email })
    .from(helpRequests)
    .innerJoin(users, eq(users.id, helpRequests.requesterId))
    .orderBy(desc(helpRequests.createdAt))
    .limit(25);

  const recentMembers = await db.select().from(users).orderBy(desc(users.createdAt)).limit(25);

  const openReports = await db
    .select({ report: reports, reporterEmail: users.email })
    .from(reports)
    .innerJoin(users, eq(users.id, reports.reporterId))
    .where(eq(reports.status, "open"))
    .orderBy(desc(reports.createdAt))
    .limit(25);

  const failedEmails = await db
    .select({
      id: emails.id,
      toEmail: emails.toEmail,
      template: emails.template,
      subject: emails.subject,
      lastError: emails.lastError,
      attempts: emails.attempts,
      createdAt: emails.createdAt,
    })
    .from(emails)
    .where(and(eq(emails.status, "failed"), isNotNull(emails.lastError)))
    .orderBy(desc(emails.createdAt))
    .limit(20);

  return {
    members,
    requests: toCounts(requestCounts),
    intros: toCounts(introCounts),
    acceptanceRate: answered.length > 0 ? accepted.length / answered.length : null,
    medianHoursToAccept: hours.length > 0 ? hours[Math.floor(hours.length / 2)] : null,
    averageRating: rating && rating.count > 0 ? rating.avg : null,
    ratings: rating?.count ?? 0,
    emails: toCounts(emailCounts),
    recentRequests: recentRequests.map((r) => ({ ...r.request, requesterName: r.requesterName, requesterEmail: r.requesterEmail })),
    recentMembers,
    openReports: openReports.map((r) => ({ ...r.report, reporterEmail: r.reporterEmail })),
    failedEmails,
  };
}

export async function setMemberStatus(actor: User, userId: string, status: "active" | "suspended"): Promise<void> {
  assertAdmin(actor);
  if (userId === actor.id) throw new DomainError("You can't change your own status.", "self");
  const db = await getDb();
  await db.update(users).set({ status }).where(eq(users.id, userId));
  if (status === "suspended") {
    await destroyAllSessions(userId);
    // Their open requests shouldn't keep reaching experts.
    await db
      .update(helpRequests)
      .set({ status: "flagged" })
      .where(and(eq(helpRequests.requesterId, userId), eq(helpRequests.status, "open")));
  }
  await logEvent(db, `admin.member_${status}`, { actorId: actor.id, subjectId: userId });
}

export async function setRequestFlag(actor: User, requestId: string, flagged: boolean): Promise<void> {
  assertAdmin(actor);
  const db = await getDb();
  if (flagged) {
    await db.update(helpRequests).set({ status: "flagged" }).where(eq(helpRequests.id, requestId));
    await db
      .update(intros)
      .set({ status: "withdrawn" })
      .where(and(eq(intros.requestId, requestId), eq(intros.status, "pending")));
  } else {
    await db
      .update(helpRequests)
      .set({ status: "open" })
      .where(and(eq(helpRequests.id, requestId), eq(helpRequests.status, "flagged")));
  }
  await logEvent(db, flagged ? "admin.request_flagged" : "admin.request_unflagged", { actorId: actor.id, subjectId: requestId });
}

export async function rematchRequest(actor: User, requestId: string): Promise<MatchingOutcome> {
  assertAdmin(actor);
  const db = await getDb();
  // An admin re-run gets a fresh set of rounds.
  await db.update(helpRequests).set({ matchRound: 0, exhaustedNotifiedAt: null }).where(eq(helpRequests.id, requestId));
  const outcome = await runMatching(requestId, { force: true });
  await logEvent(db, "admin.rematch", { actorId: actor.id, subjectId: requestId, data: { outcome: outcome.status } });
  return outcome;
}

export async function resolveReport(actor: User, reportId: string): Promise<void> {
  assertAdmin(actor);
  const db = await getDb();
  await db.update(reports).set({ status: "resolved" }).where(eq(reports.id, reportId));
}

export async function retryEmail(actor: User, emailId: string): Promise<void> {
  assertAdmin(actor);
  const db = await getDb();
  await db
    .update(emails)
    .set({ status: "queued", attempts: 0, sendAfter: new Date(), lastError: null })
    .where(and(eq(emails.id, emailId), eq(emails.status, "failed")));
}

/** Development outbox viewer. */
export async function listRecentEmails(limit = 60): Promise<Email[]> {
  const db = await getDb();
  return db.select().from(emails).orderBy(desc(emails.createdAt)).limit(limit);
}

export async function getEmail(id: string): Promise<Email | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = await getDb();
  const [row] = await db.select().from(emails).where(eq(emails.id, id)).limit(1);
  return row ?? null;
}
