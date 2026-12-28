import { and, desc, eq, inArray, or } from "drizzle-orm";
import { getConfig } from "@/lib/config";
import { getDb, type DbOrTx } from "@/lib/db";
import {
  DEFAULT_EMAIL_PREFS,
  attachments,
  emails,
  expertise,
  feedback,
  helpRequests,
  intros,
  users,
  type EmailCategory,
  type EmailPrefs,
  type Expertise,
  type User,
} from "@/lib/db/schema";
import { queueEmail } from "@/lib/email/outbox";
import { welcomeEmail } from "@/lib/email/templates";
import { getStorage } from "@/lib/storage";
import type { ExpertiseInput, JoinInput, ProfileInput } from "@/lib/validation";
import { sendMagicLink } from "./auth";
import { logEvent } from "./events";

export interface MemberProfile {
  user: User;
  expertise: Expertise[];
}

export function isAdmin(user: Pick<User, "email" | "role">): boolean {
  return user.role === "admin" || getConfig().adminEmails.includes(user.email.toLowerCase());
}

async function replaceExpertise(db: DbOrTx, userId: string, entries: ExpertiseInput[]): Promise<void> {
  await db.delete(expertise).where(eq(expertise.userId, userId));
  if (entries.length === 0) return;
  await db.insert(expertise).values(
    entries.map((e) => ({
      userId,
      domain: e.domain,
      title: e.title,
      skills: e.skills,
      years: e.years,
      description: e.description,
      proof: e.proof,
    })),
  );
}

function profileColumns(input: ProfileInput | JoinInput) {
  return {
    name: input.name,
    timezone: input.timezone,
    headline: input.headline,
    bio: input.bio,
    linkedinUrl: input.linkedinUrl,
    githubUrl: input.githubUrl,
    websiteUrl: input.websiteUrl,
    schedulingUrl: input.schedulingUrl,
    meetingUrl: input.meetingUrl,
    canHelp: input.canHelp,
    openToMentoring: input.canHelp && input.openToMentoring,
    listedInDirectory: input.canHelp && input.listedInDirectory,
    weeklyCapacity: input.weeklyCapacity,
  };
}

/**
 * The join form. Creates the member (unverified) and emails a confirmation
 * link. If the address already belongs to a verified member we send a sign-in
 * link instead and change nothing, so the form can't be used to probe who is a
 * member or to overwrite someone's profile.
 */
export async function registerMember(input: JoinInput, redirectTo = "/dashboard"): Promise<{ outcome: "created" | "resent" | "existing" }> {
  const db = await getDb();
  const [existing] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);

  if (existing?.emailVerifiedAt) {
    if (existing.status !== "suspended") {
      await sendMagicLink(db, existing, { redirectTo, isNewAccount: false });
    }
    return { outcome: "existing" };
  }

  return db.transaction(async (tx) => {
    let user: User;
    if (existing) {
      // Unverified earlier attempt: take the newer answers.
      [user] = await tx.update(users).set(profileColumns(input)).where(eq(users.id, existing.id)).returning();
    } else {
      [user] = await tx
        .insert(users)
        .values({ email: input.email, ...profileColumns(input), acceptedTermsAt: new Date(), emailPrefs: DEFAULT_EMAIL_PREFS })
        .returning();
    }
    await replaceExpertise(tx, user.id, input.canHelp ? input.expertise : []);
    await sendMagicLink(tx, user, { redirectTo, isNewAccount: true });
    await logEvent(tx, "member.registered", { actorId: user.id, subjectId: user.id, data: { canHelp: input.canHelp } });
    return { outcome: existing ? ("resent" as const) : ("created" as const) };
  });
}

/** Runs once, the first time a member confirms their address. */
export async function onMemberVerified(user: User): Promise<void> {
  const db = await getDb();
  const rows = await db.select({ id: expertise.id }).from(expertise).where(eq(expertise.userId, user.id));
  await queueEmail(
    db,
    welcomeEmail({
      user: { id: user.id, name: user.name, email: user.email, timezone: user.timezone },
      canHelp: user.canHelp,
      expertiseCount: rows.length,
    }),
    { to: { email: user.email, userId: user.id }, dedupeKey: `welcome:${user.id}` },
  );
}

export async function getMemberProfile(userId: string): Promise<MemberProfile | null> {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return null;
  const rows = await db.select().from(expertise).where(eq(expertise.userId, userId)).orderBy(expertise.createdAt);
  return { user, expertise: rows };
}

export async function updateProfile(userId: string, input: ProfileInput): Promise<void> {
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(users).set(profileColumns(input)).where(eq(users.id, userId));
    await replaceExpertise(tx, userId, input.canHelp ? input.expertise : []);
    await logEvent(tx, "member.profile_updated", { actorId: userId, subjectId: userId });
  });
}

export async function setPaused(userId: string, paused: boolean): Promise<void> {
  const db = await getDb();
  await db
    .update(users)
    .set({ status: paused ? "paused" : "active" })
    .where(and(eq(users.id, userId), inArray(users.status, ["active", "paused"])));
}

export async function updateEmailPrefs(userId: string, prefs: EmailPrefs, unsubscribedAll: boolean): Promise<void> {
  const db = await getDb();
  await db.update(users).set({ emailPrefs: prefs, unsubscribedAll }).where(eq(users.id, userId));
  await logEvent(db, "member.email_prefs_updated", { actorId: userId, subjectId: userId, data: { ...prefs, unsubscribedAll } });
}

/** One-click unsubscribe from a single category (List-Unsubscribe-Post). */
export async function unsubscribeCategory(userId: string, category: EmailCategory): Promise<boolean> {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return false;
  const prefs = { ...DEFAULT_EMAIL_PREFS, ...user.emailPrefs };
  if (category === "intros" || category === "digest" || category === "reminders") prefs[category] = false;
  else return false;
  await updateEmailPrefs(userId, prefs, user.unsubscribedAll);
  return true;
}

/* ------------------------------------------------------------------ */
/* Directory                                                           */
/* ------------------------------------------------------------------ */

export interface DirectoryEntry {
  id: string;
  name: string;
  headline: string;
  timezone: string;
  openToMentoring: boolean;
  linkedinUrl: string | null;
  githubUrl: string | null;
  websiteUrl: string | null;
  expertise: Pick<Expertise, "domain" | "title" | "skills" | "years">[];
}

/** Members who opted in to being listed. Never exposes email addresses. */
export async function listDirectory(filter: { domain?: string } = {}, limit = 60): Promise<DirectoryEntry[]> {
  const db = await getDb();
  const people = await db
    .select()
    .from(users)
    .where(and(eq(users.status, "active"), eq(users.canHelp, true), eq(users.listedInDirectory, true)))
    .orderBy(desc(users.createdAt))
    .limit(500);
  const verified = people.filter((u) => u.emailVerifiedAt);
  if (verified.length === 0) return [];
  const rows = await db
    .select()
    .from(expertise)
    .where(
      inArray(
        expertise.userId,
        verified.map((u) => u.id),
      ),
    );
  const byUser = new Map<string, Expertise[]>();
  for (const row of rows) byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);

  const out: DirectoryEntry[] = [];
  for (const u of verified) {
    const mine = byUser.get(u.id) ?? [];
    if (mine.length === 0) continue;
    if (filter.domain && !mine.some((e) => e.domain === filter.domain)) continue;
    out.push({
      id: u.id,
      name: u.name,
      headline: u.headline,
      timezone: u.timezone,
      openToMentoring: u.openToMentoring,
      linkedinUrl: u.linkedinUrl,
      githubUrl: u.githubUrl,
      websiteUrl: u.websiteUrl,
      expertise: mine.map((e) => ({ domain: e.domain, title: e.title, skills: e.skills, years: e.years })),
    });
    if (out.length >= limit) break;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Data rights                                                         */
/* ------------------------------------------------------------------ */

/** Everything we hold about a member, as plain JSON. */
export async function exportMemberData(userId: string): Promise<Record<string, unknown> | null> {
  const db = await getDb();
  const profile = await getMemberProfile(userId);
  if (!profile) return null;
  const myRequests = await db.select().from(helpRequests).where(eq(helpRequests.requesterId, userId));
  const requestIds = myRequests.map((r) => r.id);
  const myIntros = await db
    .select()
    .from(intros)
    .where(requestIds.length ? or(eq(intros.expertId, userId), inArray(intros.requestId, requestIds)) : eq(intros.expertId, userId));
  const myFeedback = await db
    .select()
    .from(feedback)
    .where(or(eq(feedback.fromUserId, userId), eq(feedback.toUserId, userId)));
  const myFiles = await db
    .select({ id: attachments.id, filename: attachments.filename, size: attachments.size, createdAt: attachments.createdAt })
    .from(attachments)
    .where(eq(attachments.uploaderId, userId));
  const myEmails = await db
    .select({ template: emails.template, subject: emails.subject, status: emails.status, createdAt: emails.createdAt })
    .from(emails)
    .where(eq(emails.toUserId, userId));
  return {
    exportedAt: new Date().toISOString(),
    profile: profile.user,
    expertise: profile.expertise,
    requests: myRequests,
    intros: myIntros.map((i) => ({ ...i, scoreBreakdown: undefined })),
    feedback: myFeedback,
    files: myFiles,
    emailsSent: myEmails,
  };
}

/** Hard-delete a member and everything that hangs off them (cascades), including stored files. */
export async function deleteMember(userId: string): Promise<void> {
  const db = await getDb();
  const files = await db.select({ key: attachments.storageKey }).from(attachments).where(eq(attachments.uploaderId, userId));
  await db.delete(users).where(eq(users.id, userId));
  const storage = getStorage();
  for (const file of files) {
    await storage.delete(file.key).catch((error) => console.error("[storage] failed to delete", file.key, error));
  }
  await logEvent(db, "member.deleted", { subjectId: userId });
}
