import { and, desc, eq, inArray, isNull, lt, ne } from "drizzle-orm";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import { attachments, helpRequests, intros, reports, users, type Attachment, type HelpRequest, type Intro, type User } from "@/lib/db/schema";
import { queueEmail } from "@/lib/email/outbox";
import { introCancelledEmail } from "@/lib/email/templates";
import { inferDomains } from "@/lib/matching/taxonomy";
import { ALLOWED_EXTENSIONS, extensionOf, getStorage, newStorageKey, sanitizeFilename } from "@/lib/storage";
import { DomainError, type RequestInput } from "@/lib/validation";
import { logEvent } from "./events";
import { fitsByExpert, toPerson, type RequestFit } from "./matching";
import { isAdmin } from "./members";

/* ------------------------------------------------------------------ */
/* Creating                                                            */
/* ------------------------------------------------------------------ */

export async function createRequest(user: User, input: RequestInput): Promise<HelpRequest> {
  if (!user.emailVerifiedAt) throw new DomainError("Confirm your email address before posting a request.", "unverified");
  if (user.status === "suspended") throw new DomainError("Your account can't post requests right now.", "suspended");

  const db = await getDb();
  const domains = input.domains.length > 0 ? input.domains : inferDomains([input.title, input.goal, input.problem].join(" "));

  return db.transaction(async (tx) => {
    const [request] = await tx
      .insert(helpRequests)
      .values({
        requesterId: user.id,
        title: input.title,
        goal: input.goal,
        aiTool: input.aiTool,
        aiOutputSummary: input.aiOutputSummary,
        problem: input.problem,
        desiredOutcome: input.desiredOutcome,
        domains,
        skills: input.skills,
        kind: input.kind,
        urgency: input.urgency,
        visibility: input.visibility,
        links: input.links,
      })
      .returning();

    if (input.attachmentIds.length > 0) {
      // Only files this member uploaded, and only ones not already attached elsewhere.
      await tx
        .update(attachments)
        .set({ requestId: request.id })
        .where(and(inArray(attachments.id, input.attachmentIds), eq(attachments.uploaderId, user.id), isNull(attachments.requestId)));
    }
    await logEvent(tx, "request.created", {
      actorId: user.id,
      subjectId: request.id,
      data: { domains, kind: input.kind, visibility: input.visibility, files: input.attachmentIds.length, links: input.links.length },
    });
    return request;
  });
}

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

export type ViewerRole = "owner" | "expert" | "member" | "admin";

export interface RequestBundle {
  request: HelpRequest;
  requester: User;
  attachments: Attachment[];
  intros: (Intro & { expert: Pick<User, "id" | "name" | "headline" | "timezone"> })[];
}

export async function getRequestBundle(requestId: string): Promise<RequestBundle | null> {
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) return null;
  const db = await getDb();
  const [request] = await db.select().from(helpRequests).where(eq(helpRequests.id, requestId)).limit(1);
  if (!request) return null;
  const [requester] = await db.select().from(users).where(eq(users.id, request.requesterId)).limit(1);
  if (!requester) return null;
  const files = await db.select().from(attachments).where(eq(attachments.requestId, requestId)).orderBy(attachments.createdAt);
  const introRows = await db
    .select({ intro: intros, expert: { id: users.id, name: users.name, headline: users.headline, timezone: users.timezone } })
    .from(intros)
    .innerJoin(users, eq(users.id, intros.expertId))
    .where(eq(intros.requestId, requestId))
    .orderBy(desc(intros.score));
  return { request, requester, attachments: files, intros: introRows.map((r) => ({ ...r.intro, expert: r.expert })) };
}

/** Statuses in which an introduced expert may still see the request and its files. */
const EXPERT_VISIBLE = new Set<Intro["status"]>(["pending", "accepted", "scheduled", "completed"]);

/**
 * What may this person see?
 * - owner / admin: everything.
 * - expert: someone we introduced (or who volunteered): the full write-up, links and files.
 * - member: any verified member, for requests the owner listed on the board:
 *   the write-up only. Links and files stay hidden until they offer to help.
 */
export function viewerRole(bundle: RequestBundle, viewer: User | null): ViewerRole | null {
  if (!viewer) return null;
  if (viewer.id === bundle.request.requesterId) return "owner";
  if (isAdmin(viewer)) return "admin";
  if (bundle.intros.some((i) => i.expertId === viewer.id && EXPERT_VISIBLE.has(i.status))) return "expert";
  if (bundle.request.visibility === "network" && bundle.request.status === "open" && viewer.emailVerifiedAt && viewer.status !== "suspended") {
    return "member";
  }
  return null;
}

export function canSeeArtifacts(role: ViewerRole | null): boolean {
  return role === "owner" || role === "expert" || role === "admin";
}

export interface MyRequest {
  request: HelpRequest;
  intros: { id: string; status: Intro["status"]; expertName: string; expertHeadline: string }[];
}

export async function listMyRequests(userId: string): Promise<MyRequest[]> {
  const db = await getDb();
  const mine = await db.select().from(helpRequests).where(eq(helpRequests.requesterId, userId)).orderBy(desc(helpRequests.createdAt)).limit(100);
  if (mine.length === 0) return [];
  const rows = await db
    .select({ id: intros.id, requestId: intros.requestId, status: intros.status, expertName: users.name, expertHeadline: users.headline })
    .from(intros)
    .innerJoin(users, eq(users.id, intros.expertId))
    .where(
      inArray(
        intros.requestId,
        mine.map((r) => r.id),
      ),
    );
  return mine.map((request) => ({ request, intros: rows.filter((r) => r.requestId === request.id) }));
}

export interface BoardItem {
  request: HelpRequest;
  requesterFirstName: string;
  fit: RequestFit | null;
}

/** Open requests listed for the network, with how well each fits the viewer. */
export async function listBoard(viewer: User, filter: { domain?: string } = {}): Promise<BoardItem[]> {
  const db = await getDb();
  const rows = await db
    .select({ request: helpRequests, requesterName: users.name })
    .from(helpRequests)
    .innerJoin(users, eq(users.id, helpRequests.requesterId))
    .where(and(eq(helpRequests.status, "open"), eq(helpRequests.visibility, "network"), ne(helpRequests.requesterId, viewer.id), ne(users.status, "suspended")))
    .orderBy(desc(helpRequests.createdAt))
    .limit(150);
  const filtered = filter.domain ? rows.filter((r) => r.request.domains.includes(filter.domain!)) : rows;
  const fits = await fitsByExpert(
    db,
    filtered.map((r) => r.request),
    { onlyExpertId: viewer.id },
  );
  const mine = new Map((fits.get(viewer.id) ?? []).map((f) => [f.request.id, f]));
  return filtered
    .map((r) => ({
      request: r.request,
      requesterFirstName: r.requesterName.trim().split(/\s+/)[0] ?? "A member",
      fit: mine.get(r.request.id) ?? null,
    }))
    .sort((a, b) => (b.fit?.score ?? 0) - (a.fit?.score ?? 0) || b.request.createdAt.getTime() - a.request.createdAt.getTime());
}

/* ------------------------------------------------------------------ */
/* Closing                                                             */
/* ------------------------------------------------------------------ */

/** The owner (or an admin) withdraws a request. In-flight intros are released politely. */
export async function closeRequest(requestId: string, actor: User): Promise<void> {
  const db = await getDb();
  const bundle = await getRequestBundle(requestId);
  if (!bundle) throw new DomainError("That request doesn't exist.", "not_found");
  if (bundle.request.requesterId !== actor.id && !isAdmin(actor)) throw new DomainError("Only the person who posted this can close it.", "forbidden");
  if (bundle.request.status === "closed") return;

  await db.transaction(async (tx) => {
    await tx.update(helpRequests).set({ status: "closed", closedAt: new Date() }).where(eq(helpRequests.id, requestId));
    await tx
      .update(intros)
      .set({ status: "withdrawn" })
      .where(and(eq(intros.requestId, requestId), eq(intros.status, "pending")));
    const committed = bundle.intros.filter((i) => i.status === "accepted" || i.status === "scheduled");
    if (committed.length > 0) {
      await tx
        .update(intros)
        .set({ status: "cancelled" })
        .where(
          inArray(
            intros.id,
            committed.map((i) => i.id),
          ),
        );
      const experts = await tx
        .select()
        .from(users)
        .where(
          inArray(
            users.id,
            committed.map((i) => i.expertId),
          ),
        );
      for (const expert of experts) {
        await queueEmail(
          tx,
          introCancelledEmail({
            to: toPerson(expert),
            byName: bundle.requester.name,
            request: { id: requestId, title: bundle.request.title },
            reason: "They've closed the request.",
            toRole: "expert",
          }),
          { to: { email: expert.email, userId: expert.id }, dedupeKey: `request-closed:${requestId}:${expert.id}` },
        );
      }
    }
    await logEvent(tx, "request.closed", { actorId: actor.id, subjectId: requestId });
  });
}

/* ------------------------------------------------------------------ */
/* Attachments                                                         */
/* ------------------------------------------------------------------ */

export async function saveUpload(user: User, file: { name: string; type: string; data: Buffer }): Promise<Attachment> {
  const { maxUploadBytes } = getConfig().storage;
  const filename = sanitizeFilename(file.name);
  const ext = extensionOf(filename);
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new DomainError(`.${ext || "?"} files aren't supported. Share a link to it instead.`, "file_type");
  }
  if (file.data.byteLength === 0) throw new DomainError("That file is empty.", "file_empty");
  if (file.data.byteLength > maxUploadBytes) {
    throw new DomainError(`Files can be up to ${Math.round(maxUploadBytes / 1024 / 1024)} MB. Share a link for anything bigger.`, "file_size");
  }
  const key = newStorageKey(filename);
  const contentType = /^[\w.+-]+\/[\w.+-]+$/.test(file.type) ? file.type : "application/octet-stream";
  await getStorage().put(key, file.data, contentType);
  const db = await getDb();
  const [row] = await db.insert(attachments).values({ uploaderId: user.id, filename, contentType, size: file.data.byteLength, storageKey: key }).returning();
  return row;
}

/** Files attached to a request. Callers decide who may see them (see `canSeeArtifacts`). */
export async function listRequestAttachments(requestId: string): Promise<Attachment[]> {
  const db = await getDb();
  return db.select().from(attachments).where(eq(attachments.requestId, requestId)).orderBy(attachments.createdAt);
}

/** Returns the file only if this viewer is allowed to see the request's artifacts. */
export async function getDownload(attachmentId: string, viewer: User | null): Promise<{ attachment: Attachment; data: Buffer } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(attachmentId)) return null;
  const db = await getDb();
  const [attachment] = await db.select().from(attachments).where(eq(attachments.id, attachmentId)).limit(1);
  if (!attachment) return null;

  let allowed = false;
  if (viewer && attachment.uploaderId === viewer.id) allowed = true;
  else if (attachment.requestId) {
    const bundle = await getRequestBundle(attachment.requestId);
    allowed = bundle ? canSeeArtifacts(viewerRole(bundle, viewer)) : false;
  }
  if (!allowed) return null;

  const data = await getStorage().get(attachment.storageKey);
  return data ? { attachment, data } : null;
}

/** Files uploaded to a form that was never submitted. */
export async function pruneOrphanUploads(olderThan: Date): Promise<number> {
  const db = await getDb();
  const orphans = await db
    .select()
    .from(attachments)
    .where(and(isNull(attachments.requestId), lt(attachments.createdAt, olderThan)))
    .limit(200);
  const storage = getStorage();
  for (const orphan of orphans) {
    await storage.delete(orphan.storageKey).catch(() => undefined);
    await db.delete(attachments).where(eq(attachments.id, orphan.id));
  }
  return orphans.length;
}

/* ------------------------------------------------------------------ */
/* Reports                                                             */
/* ------------------------------------------------------------------ */

export async function reportRequest(requestId: string, reporter: User, reason: string): Promise<void> {
  const db = await getDb();
  const [request] = await db.select().from(helpRequests).where(eq(helpRequests.id, requestId)).limit(1);
  if (!request) throw new DomainError("That request doesn't exist.", "not_found");
  await db.insert(reports).values({ reporterId: reporter.id, requestId, targetUserId: request.requesterId, reason: reason.trim().slice(0, 2000) });
  await logEvent(db, "report.created", { actorId: reporter.id, subjectId: requestId });
}
