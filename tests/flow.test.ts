import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { CAPABILITY_TTL, scopes, signCapability, verifyCapability } from "@/lib/auth/tokens";
import { getDb } from "@/lib/db";
import { calls, emails, helpRequests, intros, users, type HelpRequest, type User } from "@/lib/db/schema";
import { deliverQueuedEmails } from "@/lib/email/outbox";
import { rateLimit } from "@/lib/rate-limit";
import { consumeLoginToken, createSession, getUserBySessionToken, requestSignInLink } from "@/lib/services/auth";
import { acceptIntro, cancelIntro, confirmSlot, declineIntro, proposeSlots, submitFeedback, volunteerForRequest } from "@/lib/services/intros";
import { runTick } from "@/lib/services/jobs";
import { loadExpertPool, matchWaitingRequestsFor, runMatching, setRerankerForTests } from "@/lib/services/matching";
import { deleteMember, exportMemberData, registerMember, unsubscribeCategory } from "@/lib/services/members";
import { closeRequest, createRequest, getDownload, getRequestBundle, listBoard, saveUpload, viewerRole } from "@/lib/services/requests";
import { hoursFromNow } from "@/lib/time";
import { DomainError, requestSchema, respondSchema } from "@/lib/validation";
import { banker, designer, frontendDev, lboRequest, securityEngineer, securityRequest } from "./fixtures";
import { emailsTo, joinAndVerify, joinExpert, joinInput, reloadUser, resetWorld, sent, templatesTo } from "./helpers";

const T0 = new Date("2026-06-01T12:00:00Z");

function requestInput(fixture: typeof lboRequest, extra: Record<string, unknown> = {}) {
  return requestSchema.parse({
    title: fixture.title,
    goal: fixture.goal,
    aiTool: fixture.aiTool,
    aiOutputSummary: fixture.aiOutputSummary,
    problem: fixture.problem,
    desiredOutcome: fixture.desiredOutcome,
    domains: fixture.domains,
    skills: fixture.skills,
    ...extra,
  });
}

function slots(...hoursAhead: number[]) {
  return respondSchema.parse({
    mode: "slots",
    slots: hoursAhead.map((h) => hoursFromNow(h, T0).toISOString()),
    durationMinutes: 30,
    note: "Happy to take a look.",
  });
}

async function introsFor(request: HelpRequest) {
  const db = await getDb();
  return db.select().from(intros).where(eq(intros.requestId, request.id));
}

let requester: User;

beforeEach(async () => {
  await resetWorld();
  setRerankerForTests(undefined);
  requester = await joinAndVerify(joinInput({ name: "Sam Rivera", email: "sam@example.com", timezone: "America/Chicago" }));
});

describe("joining", () => {
  it("creates an unverified member, emails a link, and verifies on click", async () => {
    const result = await registerMember(joinInput({ name: "New Person", email: "New@Example.com" }));
    expect(result.outcome).toBe("created");
    const db = await getDb();
    const [user] = await db.select().from(users).where(eq(users.email, "new@example.com"));
    expect(user.emailVerifiedAt).toBeNull();

    const [mail] = await emailsTo("new@example.com");
    expect(mail.template).toBe("verify-email");
    const token = mail.text.match(/token=([\w-]+)/)![1];

    const consumed = await consumeLoginToken(token);
    expect(consumed?.firstVerification).toBe(true);
    expect((await reloadUser(user.id)).emailVerifiedAt).not.toBeNull();
    // Links work exactly once.
    expect(await consumeLoginToken(token)).toBeNull();
  });

  it("does not let the form overwrite or reveal an existing member", async () => {
    const result = await registerMember(joinInput({ name: "Imposter", email: "sam@example.com", headline: "hacked" }));
    expect(result.outcome).toBe("existing");
    const user = await reloadUser(requester.id);
    expect(user.name).toBe("Sam Rivera");
    expect(user.headline).toBe("");
    expect((await templatesTo("sam@example.com")).at(-1)).toBe("sign-in");
  });

  it("requires expertise from people who offer help", () => {
    expect(() => joinInput({ name: "No Skills", email: "x@example.com", canHelp: true })).toThrow();
  });

  it("signs in with a session cookie token and rejects garbage", async () => {
    const { token } = await createSession(requester.id, "vitest");
    expect((await getUserBySessionToken(token))?.id).toBe(requester.id);
    expect(await getUserBySessionToken("nope")).toBeNull();
    await requestSignInLink("nobody@example.com", "/dashboard");
    expect(await emailsTo("nobody@example.com")).toHaveLength(0);
  });
});

describe("the full loop", () => {
  it("matches, introduces, schedules, completes and collects feedback", async () => {
    const priya = await joinExpert(banker);
    await joinExpert(securityEngineer);
    await joinExpert(designer);

    // 1. Sam posts a request, with a file.
    const upload = await saveUpload(requester, { name: "lbo model v3.xlsx", type: "application/vnd.ms-excel", data: Buffer.from("fake") });
    const request = await createRequest(requester, requestInput(lboRequest, { attachmentIds: [upload.id], links: [{ label: "", url: "github.com/sam/lbo" }] }));

    // 2. The engine picks the banker and nobody irrelevant.
    const outcome = await runMatching(request.id, { now: T0 });
    expect(outcome.status).toBe("sent");
    const [intro] = await introsFor(request);
    expect((await introsFor(request)).map((i) => i.expertId)).toEqual([priya.id]);
    expect(intro.reasons?.bullets.join(" ")).toMatch(/lbo/i);

    const introMail = (await emailsTo("banker@example.com")).find((e) => e.template === "intro")!;
    expect(introMail.subject).toMatch(/Sam could use your financial modeling/);
    expect(introMail.text).toMatch(/why you/i);
    expect(introMail.text).toContain("balance sheet does not balance");
    expect(introMail.text).toContain("1 link and 1 file");
    // Privacy: the expert doesn't get the requester's surname or address before saying yes.
    expect(introMail.text).not.toContain("Rivera");
    expect(introMail.text).not.toContain("sam@example.com");
    expect(introMail.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(await templatesTo("sam@example.com")).toContain("request-matched");

    // Running again while an intro is in flight does nothing.
    expect((await runMatching(request.id, { force: true, now: T0 })).status).toBe("skipped");

    // 3. The expert can see files; a stranger cannot.
    const bundle = (await getRequestBundle(request.id))!;
    expect(viewerRole(bundle, priya)).toBe("expert");
    expect((await getDownload(upload.id, priya))?.attachment.filename).toBe("lbo model v3.xlsx");
    expect(await getDownload(upload.id, null)).toBeNull();

    // 4. Priya accepts and offers two times.
    await acceptIntro(intro.id, priya.id, slots(26, 50), T0);
    const acceptedMail = (await emailsTo("sam@example.com")).find((e) => e.template === "expert-accepted")!;
    expect(acceptedMail.subject).toMatch(/Priya can help/);
    expect(acceptedMail.text).toContain("Happy to take a look.");
    // The fit reasons are reworded for the requester: the expert is named, "you" is the reader.
    expect(acceptedMail.text).toMatch(/WHY THEY'RE A GOOD FIT[\s\S]*Priya/);
    expect(acceptedMail.text).not.toMatch(/\byour lane\b|\byou listed\b|\btheir write-up\b|\{expert\}/);
    expect((await getRequestBundle(request.id))!.request.status).toBe("matched");
    await expect(acceptIntro(intro.id, priya.id, slots(26), T0)).rejects.toThrow(DomainError);

    // 5. Sam can't confirm a time that wasn't offered; Priya can't confirm her own.
    const offered = hoursFromNow(26, T0).toISOString();
    await expect(confirmSlot(intro.id, requester.id, hoursFromNow(30, T0).toISOString(), T0)).rejects.toThrow(/no longer on offer/);
    await expect(confirmSlot(intro.id, priya.id, offered, T0)).rejects.toThrow(/other person picks/);
    const call = await confirmSlot(intro.id, requester.id, offered, T0);
    expect(call.meetingUrl).toMatch(/^https:\/\/meet\.jit\.si\/SecondLook-/);

    for (const address of ["sam@example.com", "banker@example.com"]) {
      const confirmation = (await emailsTo(address)).find((e) => e.template === "call-confirmed")!;
      expect(confirmation.attachments[0].filename).toBe("invite.ics");
      const ics = Buffer.from(confirmation.attachments[0].content, "base64").toString();
      expect(ics).toContain("BEGIN:VEVENT");
      expect(ics).toContain("DTSTART:20260602T140000Z");
    }
    // Contact details are exchanged only now.
    expect((await emailsTo("banker@example.com")).find((e) => e.template === "call-confirmed")!.text).toContain("sam@example.com");

    // 6. Cron: day-before reminder, then completion and feedback requests.
    const beforeCall = await runTick(hoursFromNow(6, T0));
    expect(beforeCall.callReminders).toBe(2);
    expect(beforeCall.errors).toEqual([]);
    const afterCall = await runTick(hoursFromNow(28, T0));
    expect(afterCall.completedCalls).toBe(1);
    expect(await templatesTo("sam@example.com")).toContain("feedback-request");
    expect(await templatesTo("banker@example.com")).toContain("feedback-request");
    expect((await getRequestBundle(request.id))!.request.status).toBe("completed");

    // 7. Feedback feeds the expert's reputation.
    await submitFeedback(intro.id, requester.id, { rating: 5, happened: true, comment: "Found the broken cash sweep in ten minutes." });
    expect(await templatesTo("banker@example.com")).toContain("feedback-received");
    const pool = await loadExpertPool(await getDb());
    const stats = pool.find((e) => e.id === priya.id)!.stats;
    expect(stats).toMatchObject({ ratingCount: 1, ratingSum: 5, introsAccepted: 1 });

    // Everything queued was actually delivered through the provider.
    await deliverQueuedEmails();
    const db = await getDb();
    const undelivered = await db.select().from(emails).where(eq(emails.status, "queued"));
    expect(undelivered).toHaveLength(0);
    expect(sent.length).toBeGreaterThan(8);
  });
});

describe("when the first choice says no", () => {
  it("moves to the next best expert on decline, and tells the requester when nobody is left", async () => {
    const sec = await joinExpert(securityEngineer);
    const fe = await joinExpert(frontendDev);
    const request = await createRequest(requester, requestInput(securityRequest));

    // Batch size 3 would ask both at once; make it one at a time for this test.
    process.env.MATCH_BATCH_SIZE = "1";
    const { setConfigForTests } = await import("@/lib/config");
    setConfigForTests(undefined);
    try {
      await runMatching(request.id, { now: T0 });
      let rows = await introsFor(request);
      expect(rows.map((i) => i.expertId)).toEqual([sec.id]);

      await declineIntro(rows[0].id, sec.id, "Travelling this week", T0);
      rows = await introsFor(request);
      expect(rows.find((i) => i.expertId === sec.id)?.status).toBe("declined");
      expect(rows.find((i) => i.expertId === fe.id)?.status).toBe("pending");

      await declineIntro(rows.find((i) => i.expertId === fe.id)!.id, fe.id, "", T0);
      expect(await templatesTo("sam@example.com")).toContain("request-searching");
      expect((await getRequestBundle(request.id))!.request.status).toBe("open");
    } finally {
      delete process.env.MATCH_BATCH_SIZE;
      setConfigForTests(undefined);
    }
  });

  it("expires unanswered intros, nudges once, and never emails an expert twice about one request", async () => {
    const sec = await joinExpert(securityEngineer);
    const request = await createRequest(requester, requestInput(securityRequest));
    await runMatching(request.id, { now: T0 });

    const nudge = await runTick(hoursFromNow(50, T0));
    expect(nudge.introReminders).toBe(1);
    expect((await runTick(hoursFromNow(60, T0))).introReminders).toBe(0);

    const expiry = await runTick(hoursFromNow(121, T0));
    expect(expiry.expiredIntros).toBe(1);
    const rows = await introsFor(request);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("expired");
    expect((await templatesTo("security@example.com")).filter((t) => t.startsWith("intro"))).toEqual(["intro", "intro-reminder"]);
    void sec;
  });

  it("re-opens the request when the expert cancels after accepting", async () => {
    const sec = await joinExpert(securityEngineer);
    const request = await createRequest(requester, requestInput(securityRequest));
    await runMatching(request.id, { now: T0 });
    const [intro] = await introsFor(request);
    await acceptIntro(intro.id, sec.id, slots(30), T0);
    await cancelIntro(intro.id, sec.id, "Something came up", T0);
    expect((await getRequestBundle(request.id))!.request.status).toBe("open");
    expect(await templatesTo("sam@example.com")).toContain("intro-cancelled");
  });
});

describe("scheduling", () => {
  it("lets the requester counter-propose and the expert confirm", async () => {
    const sec = await joinExpert(securityEngineer);
    const request = await createRequest(requester, requestInput(securityRequest));
    await runMatching(request.id, { now: T0 });
    const [intro] = await introsFor(request);
    await acceptIntro(intro.id, sec.id, slots(30), T0);

    const alternative = hoursFromNow(72, T0).toISOString();
    await proposeSlots(intro.id, requester.id, [alternative], T0);
    expect(await templatesTo("security@example.com")).toContain("slots-proposed");
    await expect(confirmSlot(intro.id, requester.id, alternative, T0)).rejects.toThrow();
    await confirmSlot(intro.id, sec.id, alternative, T0);

    const db = await getDb();
    const [call] = await db.select().from(calls).where(eq(calls.introId, intro.id));
    expect(call.startsAt.toISOString()).toBe(alternative);
  });

  it("supports a booking link instead of proposed times, with a follow-up a week later", async () => {
    const sec = await joinExpert(securityEngineer, { schedulingUrl: "https://cal.com/tomas/30min" });
    const request = await createRequest(requester, requestInput(securityRequest));
    await runMatching(request.id, { now: T0 });
    const [intro] = await introsFor(request);
    await acceptIntro(intro.id, sec.id, respondSchema.parse({ mode: "link", schedulingUrl: "" }), T0);

    const mail = (await emailsTo("sam@example.com")).find((e) => e.template === "expert-accepted")!;
    expect(mail.text).toContain("https://cal.com/tomas/30min");
    expect(mail.replyTo).toBe("security@example.com");

    const tick = await runTick(hoursFromNow(24 * 8, T0));
    expect(tick.followUps).toBe(1);
    expect(await templatesTo("sam@example.com")).toContain("feedback-request");
  });

  it("rejects times in the past", async () => {
    const sec = await joinExpert(securityEngineer);
    const request = await createRequest(requester, requestInput(securityRequest));
    await runMatching(request.id, { now: T0 });
    const [intro] = await introsFor(request);
    await expect(acceptIntro(intro.id, sec.id, slots(-2), T0)).rejects.toThrow(/half an hour/);
  });
});

describe("respecting experts", () => {
  it("honours weekly capacity", async () => {
    const sec = await joinExpert(securityEngineer, { weeklyCapacity: 1 });
    const first = await createRequest(requester, requestInput(securityRequest));
    const second = await createRequest(requester, requestInput(securityRequest, { title: "Second security question about my app" }));
    expect((await runMatching(first.id, { now: T0 })).status).toBe("sent");
    expect((await runMatching(second.id, { now: T0 })).status).toBe("no_candidates");
    expect((await templatesTo("security@example.com")).filter((t) => t === "intro")).toHaveLength(1);
    void sec;
  });

  it("suppresses intro emails after a one-click unsubscribe, and skips paused members entirely", async () => {
    const sec = await joinExpert(securityEngineer);
    await unsubscribeCategory(sec.id, "intros");
    const request = await createRequest(requester, requestInput(securityRequest));
    await runMatching(request.id, { now: T0 });
    const mail = (await emailsTo("security@example.com")).find((e) => e.template === "intro")!;
    expect(mail.status).toBe("suppressed");
    await deliverQueuedEmails();
    expect(sent.some((e) => e.to === "security@example.com" && /could use your/.test(e.subject))).toBe(false);

    const db = await getDb();
    await db.update(users).set({ status: "paused" }).where(eq(users.id, sec.id));
    expect((await loadExpertPool(db)).map((e) => e.id)).not.toContain(sec.id);
  });

  it("uses the LLM's verdict and wording when the re-ranker is enabled", async () => {
    const sec = await joinExpert(securityEngineer);
    const fe = await joinExpert(frontendDev);
    setRerankerForTests(async (_request, shortlist) => {
      const out = new Map();
      for (const c of shortlist) {
        out.set(c.expert.id, {
          fit: c.expert.id === fe.id ? 90 : 20,
          verdict: c.expert.id === fe.id ? "strong" : "not_a_fit",
          reasons: {
            headline: "You ship Next.js apps daily.",
            bullets: ["You know where App Router auth goes wrong."],
            helpWith: "Review their auth.",
            source: "llm",
          },
        });
      }
      return out;
    });
    const request = await createRequest(requester, requestInput(securityRequest));
    const { loadConfig, setConfigForTests } = await import("@/lib/config");
    const base = loadConfig();
    setConfigForTests({ matching: { ...base.matching, llm: { ...base.matching.llm, enabled: true } } });
    try {
      await runMatching(request.id, { now: T0 });
    } finally {
      setConfigForTests(undefined);
    }
    const rows = await introsFor(request);
    expect(rows.map((i) => i.expertId)).toEqual([fe.id]);
    expect(rows[0].reasons?.source).toBe("llm");
    expect(rows[0].scoreBreakdown?.llmFit).toBe(90);
    expect((await emailsTo("frontend@example.com")).find((e) => e.template === "intro")!.text).toContain("You know where App Router auth goes wrong.");
    void sec;
  });
});

describe("the members' board and digest", () => {
  it("lists open requests by fit and lets a member volunteer", async () => {
    const request = await createRequest(requester, requestInput(lboRequest));
    await runMatching(request.id, { now: T0 }); // nobody in the network yet
    expect(await templatesTo("sam@example.com")).toContain("request-searching");

    const priya = await joinExpert(banker);
    const board = await listBoard(priya);
    expect(board).toHaveLength(1);
    expect(board[0].fit?.score).toBeGreaterThan(0.6);
    expect(board[0].requesterFirstName).toBe("Sam");
    expect(await listBoard(requester)).toHaveLength(0);

    const introId = await volunteerForRequest(request.id, priya, slots(40), T0);
    expect((await getRequestBundle(request.id))!.request.status).toBe("matched");
    expect(await templatesTo("sam@example.com")).toContain("volunteer-offer");
    await expect(volunteerForRequest(request.id, await joinExpert(designer), slots(40), T0)).rejects.toThrow(/already helping/);
    await confirmSlot(introId, requester.id, hoursFromNow(40, T0).toISOString(), T0);
  });

  it("introduces a waiting request to the right expert the moment they join", async () => {
    const request = await createRequest(requester, requestInput(lboRequest));
    expect((await runMatching(request.id, { now: T0 })).status).toBe("no_candidates");
    const later = hoursFromNow(2, T0);

    // A designer joining doesn't help an LBO model, and must not burn a round.
    const mei = await joinExpert(designer);
    expect(await matchWaitingRequestsFor(mei.id, { now: later })).toBe(0);
    expect(await introsFor(request)).toHaveLength(0);

    const priya = await joinExpert(banker);
    expect(await matchWaitingRequestsFor(priya.id, { now: later })).toBe(1);
    const [intro] = await introsFor(request);
    expect(intro.expertId).toBe(priya.id);
    expect(await templatesTo("banker@example.com")).toContain("intro");
    // The requester, who was told we were still looking, now hears that someone has it.
    expect(await templatesTo("sam@example.com")).toContain("request-matched");

    // Running it again does nothing: the request has someone in flight.
    expect(await matchWaitingRequestsFor(priya.id, { now: hoursFromNow(3, T0) })).toBe(0);
    expect(await introsFor(request)).toHaveLength(1);
  });

  it("sends each expert a digest of requests that fit them, at most once per interval", async () => {
    const request = await createRequest(requester, requestInput(lboRequest));
    const db = await getDb();
    await db
      .update(helpRequests)
      .set({ createdAt: hoursFromNow(-48, T0), lastMatchedAt: T0, matchRound: 3 })
      .where(eq(helpRequests.id, request.id));
    await joinExpert(banker);
    await joinExpert(designer);

    const first = await runTick(T0);
    expect(first.digests).toBe(1);
    const digest = (await emailsTo("banker@example.com")).find((e) => e.template === "digest")!;
    expect(digest.subject).toMatch(/Someone could use your expertise/);
    expect(digest.text).toContain(`/requests/${request.id}`);
    expect(await templatesTo("designer@example.com")).not.toContain("digest");

    const second = await runTick(hoursFromNow(26, T0));
    expect(second.digests).toBe(0);
  });
});

describe("safety rails", () => {
  it("closes a request and releases everyone", async () => {
    const sec = await joinExpert(securityEngineer);
    const request = await createRequest(requester, requestInput(securityRequest));
    await runMatching(request.id, { now: T0 });
    await expect(closeRequest(request.id, sec)).rejects.toThrow(/Only the person/);
    await closeRequest(request.id, requester);
    const [intro] = await introsFor(request);
    expect(intro.status).toBe("withdrawn");
    await expect(acceptIntro(intro.id, sec.id, slots(30), T0)).rejects.toThrow(/Someone else picked this up|closed/);
  });

  it("issues capability tokens that are scoped, tamper-proof and expiring", () => {
    const token = signCapability(scopes.intro("intro-1", "user-1"), CAPABILITY_TTL.intro, T0);
    expect(verifyCapability(token, scopes.intro("intro-1", "user-1"), T0)).toBe(true);
    expect(verifyCapability(token, scopes.intro("intro-1", "user-2"), T0)).toBe(false);
    expect(verifyCapability(token, scopes.intro("intro-2", "user-1"), T0)).toBe(false);
    expect(verifyCapability(`${token}x`, scopes.intro("intro-1", "user-1"), T0)).toBe(false);
    expect(verifyCapability(token, scopes.intro("intro-1", "user-1"), hoursFromNow(24 * 60, T0))).toBe(false);
    expect(verifyCapability(undefined, "x")).toBe(false);
  });

  it("rate limits within a window and recovers after it", async () => {
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await rateLimit("test:key", 3, 60, T0)).ok);
    expect(results).toEqual([true, true, true, false]);
    expect((await rateLimit("test:key", 3, 60, hoursFromNow(1, T0))).ok).toBe(true);
  });

  it("rejects unsupported uploads", async () => {
    await expect(saveUpload(requester, { name: "run-me.exe", type: "application/octet-stream", data: Buffer.from("x") })).rejects.toThrow(/aren't supported/);
  });

  it("exports and deletes a member's data", async () => {
    const request = await createRequest(requester, requestInput(lboRequest));
    const data = await exportMemberData(requester.id);
    expect((data!.requests as unknown[]).length).toBe(1);
    await deleteMember(requester.id);
    expect(await getRequestBundle(request.id)).toBeNull();
    expect(await exportMemberData(requester.id)).toBeNull();
  });
});
