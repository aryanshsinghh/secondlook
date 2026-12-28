import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { closeRequestAction } from "@/app/actions/requests";
import { AdminButton, AutoRefresh, ReportForm } from "@/components/account-forms";
import { SubmitButton } from "@/components/form";
import { LocalTime } from "@/components/inputs";
import { RespondForm } from "@/components/intro-forms";
import { RequestWriteup } from "@/components/request-writeup";
import { Avatar, Card, Container, IntroStatusChip, Notice, PageSkeleton, RequestStatusChip, SectionTitle } from "@/components/ui";
import { resolveRequestViewer } from "@/lib/auth/session";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { firstName } from "@/lib/email/templates";
import { explainPairing } from "@/lib/services/matching";
import { getRequestBundle, viewerRole, type RequestBundle } from "@/lib/services/requests";
import { formatInTimeZone } from "@/lib/time";
import { connection } from "next/server";

export const metadata: Metadata = { title: "Request", robots: { index: false } };

type Params = Promise<{ id: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);

export default function RequestPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <Container className="py-10 sm:py-14">
      <Suspense fallback={<PageSkeleton rows={3} />}>
        <RequestView params={params} searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

async function RequestView({ params, searchParams }: { params: Params; searchParams: Search }) {
  // Request-time only: nothing below may run during a prefetch.
  await connection();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const link = { u: one(query.u), k: one(query.k) };

  const bundle = await getRequestBundle(id);
  if (!bundle) notFound();

  const who = await resolveRequestViewer(id, { userId: link.u, capability: link.k });
  if (!who) redirect(`/login?next=${encodeURIComponent(`/requests/${id}`)}`);
  const { viewer } = who;
  const role = viewerRole(bundle, viewer);

  if (role === "expert") {
    const intro = bundle.intros.find((i) => i.expertId === viewer.id);
    if (intro) redirect(`/intros/${intro.id}`);
  }
  if (role === "owner" || role === "admin") {
    return <OwnerView bundle={bundle} viewer={viewer} isAdminView={role === "admin"} justPosted={one(query.posted) === "1"} />;
  }
  if (role === "member") {
    return <MemberView bundle={bundle} viewer={viewer} link={who.via === "capability" ? link : {}} />;
  }

  return (
    <div className="mx-auto max-w-xl py-10 text-center">
      <h1 className="display text-3xl">This one&apos;s taken care of</h1>
      <p className="text-muted mt-3 leading-relaxed">
        Someone is already helping with this request, or it&apos;s been closed. Thank you for looking. There are others who could use you.
      </p>
      <Link href="/requests" className="btn btn-primary mt-6">
        See open requests
      </Link>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The person who asked (and admins)                                   */
/* ------------------------------------------------------------------ */

function OwnerView({ bundle, viewer, isAdminView, justPosted }: { bundle: RequestBundle; viewer: User; isAdminView: boolean; justPosted: boolean }) {
  const { request, intros } = bundle;
  const { introTtlHours } = getConfig().matching;
  const active = intros.find((i) => ["accepted", "scheduled", "completed"].includes(i.status));
  const pending = intros.filter((i) => i.status === "pending");
  const matchingInFlight = request.status === "open" && request.lastMatchedAt === null;
  const closable = ["open", "matched", "scheduled"].includes(request.status);

  return (
    <div className="space-y-8">
      <div>
        <Link href="/dashboard" className="text-muted hover:text-ink text-sm">
          ← Dashboard
        </Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <h1 className="display max-w-3xl text-3xl leading-tight sm:text-4xl">{request.title}</h1>
          <RequestStatusChip status={request.status} />
        </div>
        <p className="text-muted mt-2 text-sm">
          {isAdminView ? `${bundle.requester.name} (${bundle.requester.email}) · ` : ""}Posted{" "}
          <LocalTime iso={request.createdAt.toISOString()} fallback={formatInTimeZone(request.createdAt, viewer.timezone, { dateOnly: true })} dateOnly />
        </p>
      </div>

      {/* Where things stand, in one sentence. */}
      {matchingInFlight ? (
        <Notice>
          <AutoRefresh />
          <strong>{justPosted ? "Posted. " : ""}Finding the right people…</strong> We&apos;re ranking the network against your request. This usually takes a few
          seconds.
        </Notice>
      ) : request.status === "open" && pending.length > 0 ? (
        <Notice>
          <strong>
            We&apos;ve asked {pending.length} {pending.length === 1 ? "expert" : "experts"}.
          </strong>{" "}
          The first to say yes gets in touch with times. They have {Math.round(introTtlHours / 24)} days to reply; if nobody can, we ask the next best matches
          automatically.
        </Notice>
      ) : request.status === "open" ? (
        <Notice tone="warn">
          <strong>We haven&apos;t found the right person yet.</strong>{" "}
          {request.visibility === "network"
            ? "Your request is on the members' board, and we check it against every new expert who joins."
            : "We check it against every new expert who joins. Listing it on the members' board would help more people see it."}
        </Notice>
      ) : active && request.status === "matched" ? (
        <Notice className="flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong>{active.expert.name} can help.</strong> Next step: agree a time.
          </span>
          <Link href={`/intros/${active.id}`} className="btn btn-primary btn-sm">
            Set up your call
          </Link>
        </Notice>
      ) : active && request.status === "scheduled" ? (
        <Notice className="flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong>Your call with {active.expert.name} is booked.</strong>
          </span>
          <Link href={`/intros/${active.id}`} className="btn btn-primary btn-sm">
            Call details
          </Link>
        </Notice>
      ) : active && request.status === "completed" ? (
        <Notice className="flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong>You spoke with {active.expert.name}.</strong> Tell us how it went. It&apos;s how good experts get found again.
          </span>
          <Link href={`/intros/${active.id}`} className="btn btn-primary btn-sm">
            Leave feedback
          </Link>
        </Notice>
      ) : request.status === "flagged" ? (
        <Notice tone="danger">This request is under review by a moderator and isn&apos;t being shown to experts.</Notice>
      ) : request.status === "closed" ? (
        <Notice tone="warn">You closed this request. Nobody new will be asked.</Notice>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <RequestWriteup request={request} artifacts={{ attachments: bundle.attachments }} own={request.requesterId === viewer.id} />
        </Card>

        <div className="space-y-6">
          <section>
            <SectionTitle>Who we asked</SectionTitle>
            {intros.length === 0 ? (
              <p className="text-muted text-sm leading-relaxed">Nobody yet. As soon as we find a fit, their name appears here.</p>
            ) : (
              <ul className="space-y-3">
                {intros.map((intro) => {
                  const reachable = ["accepted", "scheduled", "completed"].includes(intro.status);
                  return (
                    <li key={intro.id} className="card px-4 py-3">
                      <div className="flex items-start gap-3">
                        <Avatar name={intro.expert.name} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-ink font-medium">{intro.expert.name}</span>
                            <IntroStatusChip status={intro.status} />
                          </div>
                          {intro.expert.headline && <p className="text-muted text-sm">{intro.expert.headline}</p>}
                          {intro.source === "volunteer" && <p className="text-accent mt-1 text-xs font-medium">Offered to help from the members&apos; board</p>}
                          {isAdminView && intro.scoreBreakdown && (
                            <p className="text-faint mt-1 font-mono text-[11px]">
                              score {intro.score.toFixed(2)} · domain {intro.scoreBreakdown.domain.toFixed(2)} · skills {intro.scoreBreakdown.skills.toFixed(2)}{" "}
                              · text {intro.scoreBreakdown.text.toFixed(2)}
                              {intro.scoreBreakdown.llmFit !== undefined ? ` · llm ${intro.scoreBreakdown.llmFit}` : ""} · {intro.reasons?.source ?? "?"}
                            </p>
                          )}
                          {reachable && (
                            <Link href={`/intros/${intro.id}`} className="link mt-1.5 inline-block text-sm">
                              {intro.status === "accepted" ? "Set up your call" : intro.status === "scheduled" ? "Call details" : "Feedback"}
                            </Link>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {isAdminView && (
            <section>
              <SectionTitle>Moderation</SectionTitle>
              <div className="flex flex-wrap gap-2">
                <AdminButton op="rematch-request" id={request.id} label="Run matching again" />
                {request.status === "flagged" ? (
                  <AdminButton op="unflag-request" id={request.id} label="Restore" />
                ) : (
                  <AdminButton
                    op="flag-request"
                    id={request.id}
                    label="Hide request"
                    tone="danger"
                    confirm="Hide this request and withdraw pending introductions?"
                  />
                )}
              </div>
            </section>
          )}

          {closable && (
            <details>
              <summary className="text-muted hover:text-danger cursor-pointer list-none text-sm font-medium underline-offset-4 hover:underline">
                Close this request
              </summary>
              <form action={closeRequestAction} className="border-line mt-3 space-y-3 rounded-xl border p-4">
                <input type="hidden" name="requestId" value={request.id} />
                <p className="text-muted text-sm leading-relaxed">
                  Sorted it out, or changed your mind? Closing stops any more introductions and lets the people we asked know they&apos;re no longer needed.
                </p>
                <SubmitButton className="btn btn-danger" pendingLabel="Closing…">
                  Close request
                </SubmitButton>
              </form>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* A member deciding whether to offer help                             */
/* ------------------------------------------------------------------ */

async function MemberView({ bundle, viewer, link }: { bundle: RequestBundle; viewer: User; link: { u?: string; k?: string } }) {
  const { request, requester } = bundle;
  const pairing = await explainPairing(await getDb(), request, viewer.id);
  const name = firstName(requester.name);
  const relevant = Boolean(pairing.candidate);

  return (
    <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-6">
        <div>
          <Link href="/requests" className="text-muted hover:text-ink text-sm">
            ← Open requests
          </Link>
          <h1 className="display mt-3 text-3xl leading-tight sm:text-4xl">{request.title}</h1>
          <p className="text-muted mt-2 text-sm">
            {name} · posted{" "}
            <LocalTime iso={request.createdAt.toISOString()} fallback={formatInTimeZone(request.createdAt, viewer.timezone, { dateOnly: true })} dateOnly />
          </p>
        </div>
        <Card>
          <RequestWriteup request={request} artifacts={null} />
        </Card>
        <ReportForm requestId={request.id} />
      </div>

      <div className="space-y-6">
        {relevant && (
          <Card className="border-accent-line bg-accent-soft/60">
            <p className="eyebrow">Why this could be yours</p>
            <p className="text-ink mt-2 leading-snug font-medium">{pairing.reasons.headline}</p>
            <ul className="text-body mt-3 space-y-1.5 text-[15px] leading-relaxed">
              {pairing.reasons.bullets.map((bullet) => (
                <li key={bullet} className="flex gap-2">
                  <span className="text-accent" aria-hidden>
                    ●
                  </span>
                  {bullet}
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card>
          <h2 className="display text-2xl">Offer to help {name}</h2>
          <p className="text-muted mt-1.5 mb-5 text-sm leading-relaxed">
            Say yes and we&apos;ll introduce you straight away, share their links and files with you, and help the two of you find a time.
            {!relevant && " This is outside what's on your profile, which is fine if you know you can help."}
          </p>
          <RespondForm
            target={{ type: "volunteer", requestId: request.id, u: link.u, k: link.k }}
            requesterName={name}
            savedSchedulingUrl={viewer.schedulingUrl}
            submitLabel={`Offer to help ${name}`}
          />
        </Card>
      </div>
    </div>
  );
}
