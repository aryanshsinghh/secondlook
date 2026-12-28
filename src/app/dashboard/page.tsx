import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { setPausedAction } from "@/app/actions/profile";
import { SubmitButton } from "@/components/form";
import { LocalTime } from "@/components/inputs";
import {
  Card,
  Container,
  DomainChips,
  EmptyState,
  IntroStatusChip,
  KIND_LABEL,
  Notice,
  PageHeader,
  PageSkeleton,
  RequestStatusChip,
  SectionTitle,
} from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { firstName } from "@/lib/email/templates";
import { listFeedbackDue, listIntrosForExpert, listUpcomingCalls } from "@/lib/services/intros";
import { getMemberProfile } from "@/lib/services/members";
import { listBoard, listMyRequests } from "@/lib/services/requests";
import { formatInTimeZone } from "@/lib/time";
import { connection } from "next/server";

export const metadata: Metadata = { title: "Dashboard" };

type Search = Promise<Record<string, string | string[] | undefined>>;

export default function DashboardPage({ searchParams }: { searchParams: Search }) {
  return (
    <Container className="py-10 sm:py-14">
      <Suspense fallback={<PageSkeleton rows={4} />}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

interface Todo {
  key: string;
  href: string;
  title: string;
  detail: string;
  cta: string;
}

async function Dashboard({ searchParams }: { searchParams: Search }) {
  // Request-time only: nothing below may run during a prefetch.
  await connection();
  const user = await requireUser("/dashboard");
  const [{ welcome }, myRequests, helping, upcoming, feedbackDue, profile] = await Promise.all([
    searchParams,
    listMyRequests(user.id),
    listIntrosForExpert(user.id),
    listUpcomingCalls(user.id),
    listFeedbackDue(user.id),
    getMemberProfile(user.id),
  ]);
  const suggestions = user.canHelp && user.status === "active" ? (await listBoard(user)).filter((item) => item.fit).slice(0, 3) : [];
  const hasExpertise = (profile?.expertise.length ?? 0) > 0;

  const todos: Todo[] = [];
  for (const item of helping) {
    if (item.intro.status === "pending") {
      todos.push({
        key: `respond-${item.intro.id}`,
        href: `/intros/${item.intro.id}`,
        title: `${item.counterpartName} could use your help`,
        detail: item.request.title,
        cta: "Respond",
      });
    } else if (item.intro.status === "accepted" && item.intro.slotsProposedBy === "requester") {
      todos.push({
        key: `pick-${item.intro.id}`,
        href: `/intros/${item.intro.id}`,
        title: `${firstName(item.counterpartName)} suggested times`,
        detail: item.request.title,
        cta: "Pick a time",
      });
    }
  }
  for (const mine of myRequests) {
    for (const intro of mine.intros) {
      if (intro.status === "accepted") {
        todos.push({
          key: `schedule-${intro.id}`,
          href: `/intros/${intro.id}`,
          title: `${firstName(intro.expertName)} can help`,
          detail: mine.request.title,
          cta: "Set up your call",
        });
      }
    }
  }
  for (const due of feedbackDue) {
    todos.push({
      key: `feedback-${due.introId}`,
      href: `/intros/${due.introId}`,
      title: `How did it go with ${firstName(due.otherName)}?`,
      detail: due.title,
      cta: "Leave feedback",
    });
  }

  return (
    <div className="space-y-10">
      <PageHeader
        title={`Hello, ${firstName(user.name)}`}
        lede={user.canHelp ? "Your requests, and the people you're helping." : "Your requests, and where each one stands."}
        actions={
          <>
            <Link href="/requests/new" className="btn btn-primary">
              Ask for help
            </Link>
            <Link href="/requests" className="btn btn-secondary">
              Open requests
            </Link>
          </>
        }
      />

      {welcome && (
        <Notice>
          <strong>You&apos;re in.</strong>{" "}
          {user.canHelp
            ? "We'll email you when someone needs what you know. In the meantime, see if any open request is in your lane, or ask for a second look at something of your own."
            : "Post what you built and where you're stuck, and we'll find the person who can help."}
        </Notice>
      )}

      {user.status === "paused" && (
        <Notice tone="warn" className="flex flex-wrap items-center justify-between gap-3">
          <span>Introductions are paused. You won&apos;t be matched until you switch them back on.</span>
          <form action={setPausedAction}>
            <input type="hidden" name="paused" value="0" />
            <SubmitButton className="btn btn-secondary btn-sm" pendingLabel="Resuming…">
              Resume introductions
            </SubmitButton>
          </form>
        </Notice>
      )}

      {user.canHelp && !hasExpertise && (
        <Notice tone="warn">
          You&apos;ve offered to help, but we don&apos;t know what with yet.{" "}
          <Link href="/profile" className="link">
            Add your expertise
          </Link>{" "}
          so we can match you.
        </Notice>
      )}

      {todos.length > 0 && (
        <section>
          <SectionTitle>Waiting on you</SectionTitle>
          <ul className="grid gap-3">
            {todos.map((todo) => (
              <li key={todo.key}>
                <Link
                  href={todo.href}
                  className="card border-accent-line hover:bg-accent-soft/50 flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors"
                >
                  <span className="min-w-0">
                    <span className="text-ink block font-medium">{todo.title}</span>
                    <span className="text-muted block truncate text-sm">{todo.detail}</span>
                  </span>
                  <span className="btn btn-primary btn-sm">{todo.cta}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {upcoming.length > 0 && (
        <section>
          <SectionTitle>Upcoming calls</SectionTitle>
          <ul className="grid gap-3 sm:grid-cols-2">
            {upcoming.map(({ call, intro, request }) => (
              <Card as="li" key={call.id} className="flex flex-col gap-3">
                <div>
                  <p className="text-ink font-semibold">
                    <LocalTime iso={call.startsAt.toISOString()} fallback={formatInTimeZone(call.startsAt, user.timezone)} />
                  </p>
                  <p className="text-muted text-sm">
                    {call.durationMinutes} minutes · {request.title}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a href={call.meetingUrl} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
                    Join call
                  </a>
                  <Link href={`/intros/${intro.id}`} className="btn btn-secondary btn-sm">
                    Details
                  </Link>
                </div>
              </Card>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-10 lg:grid-cols-2">
        <section>
          <SectionTitle aside={myRequests.length > 0 ? `${myRequests.length} total` : undefined}>Your requests</SectionTitle>
          {myRequests.length === 0 ? (
            <EmptyState
              title="Nothing yet"
              action={
                <Link href="/requests/new" className="btn btn-primary">
                  Ask for a second look
                </Link>
              }
            >
              Built something with AI that you can&apos;t quite trust? Describe it and we&apos;ll find someone who can tell you what&apos;s wrong.
            </EmptyState>
          ) : (
            <ul className="grid gap-3">
              {myRequests.map(({ request, intros }) => {
                const active = intros.find((i) => ["accepted", "scheduled", "completed"].includes(i.status));
                const asked = intros.filter((i) => i.status === "pending").length;
                return (
                  <li key={request.id}>
                    <Link href={`/requests/${request.id}`} className="card hover:border-line-strong block px-5 py-4 transition-colors">
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-ink leading-snug font-medium">{request.title}</span>
                        <RequestStatusChip status={request.status} />
                      </div>
                      <p className="text-muted mt-1.5 text-sm">
                        {active
                          ? `With ${active.expertName}`
                          : request.status === "open"
                            ? asked > 0
                              ? `Waiting to hear from ${asked} ${asked === 1 ? "expert" : "experts"}`
                              : "Looking for the right person"
                            : `Posted ${formatInTimeZone(request.createdAt, user.timezone, { dateOnly: true })}`}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {user.canHelp && (
          <section>
            <SectionTitle>People you&apos;re helping</SectionTitle>
            {helping.length === 0 ? (
              <EmptyState title="No introductions yet">
                When a request fits your expertise we&apos;ll email you. You can also offer to help with anything on the{" "}
                <Link href="/requests" className="link">
                  open requests board
                </Link>
                .
              </EmptyState>
            ) : (
              <ul className="grid gap-3">
                {helping.slice(0, 12).map(({ intro, request, counterpartName }) => (
                  <li key={intro.id}>
                    <Link href={`/intros/${intro.id}`} className="card hover:border-line-strong block px-5 py-4 transition-colors">
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-ink leading-snug font-medium">{request.title}</span>
                        <IntroStatusChip status={intro.status} />
                      </div>
                      <p className="text-muted mt-1.5 text-sm">
                        {counterpartName} · {KIND_LABEL[request.kind]}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      {suggestions.length > 0 && (
        <section>
          <SectionTitle
            aside={
              <Link href="/requests" className="link">
                See all
              </Link>
            }
          >
            Open requests in your lane
          </SectionTitle>
          <ul className="grid gap-3 md:grid-cols-3">
            {suggestions.map(({ request, requesterFirstName, fit }) => (
              <li key={request.id}>
                <Link href={`/requests/${request.id}`} className="card hover:border-line-strong flex h-full flex-col gap-3 px-5 py-4 transition-colors">
                  <DomainChips domains={request.domains} max={2} />
                  <span className="text-ink leading-snug font-medium">{request.title}</span>
                  <span className="text-muted mt-auto text-sm">{fit?.reasons.headline ?? `${requesterFirstName} is looking for help`}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {user.canHelp && user.status === "active" && (
        <form action={setPausedAction} className="border-line text-muted flex flex-wrap items-center gap-3 border-t pt-6 text-sm">
          <input type="hidden" name="paused" value="1" />
          <span>Busy for a while?</span>
          <SubmitButton className="btn btn-secondary btn-sm" pendingLabel="Pausing…">
            Pause introductions
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
