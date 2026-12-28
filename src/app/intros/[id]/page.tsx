import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { LocalTime } from "@/components/inputs";
import {
  CancelForm,
  CompleteForm,
  DeclineForm,
  FeedbackForm,
  PickSlotForm,
  ProposeSlotsForm,
  RespondForm,
  type IntroLink,
  type SlotOption,
} from "@/components/intro-forms";
import { RequestWriteup } from "@/components/request-writeup";
import { Avatar, Card, Container, IntroStatusChip, Notice, PageSkeleton, SkillChips, Stars } from "@/components/ui";
import { getCurrentUser, resolveIntroActor, type IntroActor } from "@/lib/auth/session";
import { firstName } from "@/lib/email/templates";
import { reasonsForRequester } from "@/lib/matching/explain";
import { domainLabel } from "@/lib/matching/taxonomy";
import { getMemberProfile } from "@/lib/services/members";
import { listRequestAttachments } from "@/lib/services/requests";
import { formatInTimeZone, overlapHours } from "@/lib/time";
import { connection } from "next/server";

export const metadata: Metadata = { title: "Introduction", robots: { index: false } };

type Params = Promise<{ id: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);

export default function IntroPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <Container className="py-10 sm:py-14">
      <Suspense fallback={<PageSkeleton rows={3} />}>
        <IntroView params={params} searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

async function IntroView({ params, searchParams }: { params: Params; searchParams: Search }) {
  // Request-time only: nothing below may run during a prefetch.
  await connection();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const capability = one(query.k);

  const who = await resolveIntroActor(id, capability);
  if (!who) {
    // Don't reveal whether the intro exists to someone who isn't part of it.
    if (!(await getCurrentUser())) redirect(`/login?next=${encodeURIComponent(`/intros/${id}`)}`);
    notFound();
  }

  const { bundle, actor, role } = who;
  const { intro, request, requester, expert, call } = bundle;
  const link: IntroLink = { introId: intro.id, k: who.via === "capability" ? capability : null };
  const other = role === "expert" ? requester : expert;
  const connected = ["accepted", "scheduled", "completed"].includes(intro.status);
  // Before an expert says yes they only know the requester's first name.
  const otherName = role === "expert" && !connected ? firstName(other.name) : other.name;
  // The same rule as the request page: an expert keeps access while the introduction is live or completed.
  const showRequest = role === "requester" || ["pending", "accepted", "scheduled", "completed"].includes(intro.status);
  const attachments = showRequest ? await listRequestAttachments(request.id) : [];
  const fileQuery = link.k ? `?intro=${intro.id}&k=${encodeURIComponent(link.k)}` : "";

  return (
    <div className="space-y-8">
      <div>
        {who.via === "session" && (
          <Link href={role === "requester" ? `/requests/${request.id}` : "/dashboard"} className="text-muted hover:text-ink text-sm">
            ← {role === "requester" ? "Your request" : "Dashboard"}
          </Link>
        )}
        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <h1 className="display max-w-3xl text-3xl leading-tight sm:text-4xl">{request.title}</h1>
          <IntroStatusChip status={intro.status} />
        </div>
        <p className="text-muted mt-2 text-sm">{role === "expert" ? `${otherName} asked for a second look` : `Your introduction to ${otherName}`}</p>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Card className="border-accent-line">
            <StatePanel who={who} link={link} otherName={otherName} declineOpen={one(query.respond) === "decline"} />
          </Card>

          {showRequest ? (
            <Card>
              <RequestWriteup request={request} artifacts={{ attachments }} fileQuery={fileQuery} own={role === "requester"} />
            </Card>
          ) : null}
        </div>

        <aside className="space-y-6">
          {role === "expert" && intro.reasons && ["pending", "accepted", "scheduled"].includes(intro.status) && (
            <Card className="bg-accent-soft/60 border-accent-line">
              <p className="eyebrow">Why you</p>
              <p className="text-ink mt-2 leading-snug font-medium">{intro.reasons.headline}</p>
              <ul className="text-body mt-3 space-y-1.5 text-[15px] leading-relaxed">
                {intro.reasons.bullets.map((bullet) => (
                  <li key={bullet} className="flex gap-2">
                    <span className="text-accent" aria-hidden>
                      ●
                    </span>
                    {bullet}
                  </li>
                ))}
              </ul>
              {intro.reasons.helpWith && (
                <p className="text-body border-accent-line mt-4 border-t pt-3 text-[15px] leading-relaxed">
                  <span className="text-ink font-medium">Where you&apos;d make the difference: </span>
                  {intro.reasons.helpWith}
                </p>
              )}
            </Card>
          )}

          <PersonCard who={who} otherName={otherName} connected={connected} />

          {role === "requester" && connected && intro.reasons && intro.reasons.bullets.length > 0 && (
            <Card className="bg-accent-soft/60 border-accent-line">
              <p className="eyebrow">Why {firstName(expert.name)}</p>
              <ul className="text-body mt-3 space-y-1.5 text-[15px] leading-relaxed">
                {reasonsForRequester(intro.reasons, firstName(expert.name)).map((reason) => (
                  <li key={reason} className="flex gap-2">
                    <span className="text-accent" aria-hidden>
                      ●
                    </span>
                    {reason}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {intro.expertNote && role === "requester" && connected && (
            <Card>
              <p className="text-faint text-xs font-semibold tracking-[0.12em] uppercase">A note from {firstName(expert.name)}</p>
              <p className="text-body mt-2 leading-relaxed whitespace-pre-wrap">{intro.expertNote}</p>
            </Card>
          )}

          {who.via === "capability" && (
            <p className="text-faint text-xs leading-relaxed">
              You&apos;re viewing this through the link in your email, which works for this introduction only.{" "}
              <Link href={`/login?next=${encodeURIComponent(`/intros/${intro.id}`)}`} className="link">
                Sign in
              </Link>{" "}
              to see everything else. Viewing as {actor.email}.
            </p>
          )}
          {call === null && intro.status === "accepted" && role === "requester" && (
            <p className="text-faint text-xs leading-relaxed">Be on time and come with your file open. Thirty minutes goes quickly.</p>
          )}
        </aside>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* What happens next, for this person, in this state                   */
/* ------------------------------------------------------------------ */

function StatePanel({ who, link, otherName, declineOpen }: { who: IntroActor; link: IntroLink; otherName: string; declineOpen: boolean }) {
  const { bundle, actor, role } = who;
  const { intro, call, feedback, expert, requester } = bundle;
  const other = role === "expert" ? requester : expert;
  const first = firstName(otherName);
  const slots: SlotOption[] = intro.proposedSlots.map((iso) => ({ iso, label: formatInTimeZone(new Date(iso), actor.timezone) }));
  const myTurn = intro.slotsProposedBy !== role;

  switch (intro.status) {
    case "pending":
      if (role === "requester") {
        return (
          <Panel title={`We've asked ${first}`}>
            <p>We&apos;ll email you as soon as they reply. If they can&apos;t take it, we move on to the next best match.</p>
          </Panel>
        );
      }
      return (
        <Panel title={`Can you give ${first} thirty minutes?`}>
          {intro.expiresAt && (
            <p>
              We&apos;re holding this for you until{" "}
              <LocalTime iso={intro.expiresAt.toISOString()} fallback={formatInTimeZone(intro.expiresAt, actor.timezone, { dateOnly: true })} dateOnly />. No
              prep expected: read the brief below, and if it&apos;s in your lane, offer a time.
            </p>
          )}
          <div className="mt-5">
            <RespondForm target={{ type: "intro", link }} requesterName={first} savedSchedulingUrl={actor.schedulingUrl} />
          </div>
          <div className="mt-5">
            <DeclineForm link={link} defaultOpen={declineOpen} />
          </div>
        </Panel>
      );

    case "accepted":
      if (intro.schedulingMode === "link") {
        return role === "requester" ? (
          <Panel title={`${first} can help. Book a time`}>
            <p>{first} shared a booking page. Choose whatever slot suits you there.</p>
            {intro.schedulingUrl && (
              <a href={intro.schedulingUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-lg mt-4">
                Open {first}&apos;s booking page
              </a>
            )}
            <Followups>
              <CompleteForm link={link} />
              <CancelForm link={link} label="I don't need this any more" prompt={`We'll let ${first} know, with thanks.`} />
            </Followups>
          </Panel>
        ) : (
          <Panel title={`Thank you. ${first} has your booking link`}>
            <p>
              They&apos;ll pick a time on your booking page, and you&apos;ll get the invite from your own calendar tool. We&apos;ve given them your email so
              they can reach you.
            </p>
            <Followups>
              <CompleteForm link={link} />
              <CancelForm link={link} label="I can't do this after all" prompt={`We'll tell ${first} and look for someone else.`} />
            </Followups>
          </Panel>
        );
      }
      return myTurn ? (
        <Panel title={role === "requester" ? `${first} can help. Pick a time` : `${first} suggested these times`}>
          <p>Times are shown in your time zone. Booking sends you both a calendar invite and a video link.</p>
          <div className="mt-4">
            <PickSlotForm link={link} slots={slots} durationMinutes={intro.durationMinutes} />
          </div>
          <Followups>
            <ProposeSlotsForm link={link} />
            <CancelForm
              link={link}
              label={role === "requester" ? "I don't need this any more" : "I can't do this after all"}
              prompt={role === "requester" ? `We'll let ${first} know, with thanks.` : `We'll tell ${first} and look for someone else.`}
            />
          </Followups>
        </Panel>
      ) : (
        <Panel title={`Waiting for ${first} to pick a time`}>
          <p>You offered:</p>
          <ul className="text-ink mt-2 space-y-1 font-medium">
            {slots.map((slot) => (
              <li key={slot.iso}>
                <LocalTime iso={slot.iso} fallback={slot.label} />
              </li>
            ))}
          </ul>
          <p className="mt-3">We&apos;ll email you the moment it&apos;s booked.</p>
          <Followups>
            <ProposeSlotsForm link={link} summary="Offer different times" />
            <CancelForm
              link={link}
              label={role === "requester" ? "I don't need this any more" : "I can't do this after all"}
              prompt={role === "requester" ? `We'll let ${first} know, with thanks.` : `We'll tell ${first} and look for someone else.`}
            />
          </Followups>
        </Panel>
      );

    case "scheduled":
      if (!call) return <Panel title="Your call is booked">Details are on their way by email.</Panel>;
      return (
        <Panel title="Your call is booked">
          <p className="text-ink text-xl font-semibold">
            <LocalTime iso={call.startsAt.toISOString()} fallback={formatInTimeZone(call.startsAt, actor.timezone)} />
          </p>
          <p>
            {call.durationMinutes} minutes with {otherName} ·{" "}
            <a href={`mailto:${other.email}`} className="link">
              {other.email}
            </a>
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href={call.meetingUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
              Join the call
            </a>
            <a href={`/api/intros/${intro.id}/calendar${link.k ? `?k=${encodeURIComponent(link.k)}` : ""}`} className="btn btn-secondary">
              Add to calendar
            </a>
          </div>
          <Followups>
            <CancelForm
              link={link}
              label="Cancel this call"
              prompt={`${first} will be told straight away. If you just need a different time, cancel and they can offer new ones.`}
            />
          </Followups>
        </Panel>
      );

    case "completed": {
      const mine = feedback.find((f) => f.fromUserId === actor.id);
      const theirs = feedback.find((f) => f.toUserId === actor.id);
      return (
        <Panel title={mine ? "Thanks for the feedback" : `How did it go with ${first}?`}>
          {theirs && (
            <div className="border-line bg-paper mb-5 rounded-xl border px-4 py-3">
              <p className="text-sm">
                {first} said: <Stars rating={theirs.rating} />
              </p>
              {theirs.comment && <p className="text-ink mt-1.5 leading-relaxed whitespace-pre-wrap">“{theirs.comment}”</p>}
            </div>
          )}
          {mine ? (
            <p>
              You rated this <Stars rating={mine.rating} />.{" "}
              {role === "requester" ? "If you need another pair of eyes, post again any time." : "That's one more person unstuck because of you."}
            </p>
          ) : (
            <FeedbackForm link={link} otherName={first} role={role} />
          )}
        </Panel>
      );
    }

    case "declined":
      return (
        <Panel title={role === "expert" ? "You passed on this one" : `${first} couldn't take this one`}>
          <p>
            {role === "expert"
              ? "Thanks for telling us quickly. We've moved on to someone else, and it doesn't affect your future matches."
              : "We've moved on to the next best match."}
          </p>
        </Panel>
      );
    case "expired":
      return (
        <Panel title="This introduction has expired">
          <p>
            {role === "expert"
              ? "We didn't hear back in time, so we asked someone else. No harm done. You can still browse open requests."
              : `${first} didn't reply in time, so we asked someone else.`}
          </p>
          {role === "expert" && (
            <Link href="/requests" className="btn btn-secondary mt-4">
              See open requests
            </Link>
          )}
        </Panel>
      );
    case "withdrawn":
      return (
        <Panel title="No longer needed">
          <p>
            {role === "expert"
              ? "Someone else picked this up first, or the request was closed. Thank you for being available."
              : "This introduction was withdrawn."}
          </p>
        </Panel>
      );
    case "cancelled":
      return (
        <Panel title="This was cancelled">
          <p>{role === "requester" ? "Your request is open again, and we're looking for someone else." : "Nothing more to do here."}</p>
        </Panel>
      );
  }
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="display text-2xl leading-snug">{title}</h2>
      <div className="text-body mt-2 space-y-2 leading-relaxed">{children}</div>
    </div>
  );
}

function Followups({ children }: { children: ReactNode }) {
  return <div className="border-line mt-6 flex flex-col gap-3 border-t pt-4">{children}</div>;
}

/* ------------------------------------------------------------------ */
/* The other person                                                    */
/* ------------------------------------------------------------------ */

async function PersonCard({ who, otherName, connected }: { who: IntroActor; otherName: string; connected: boolean }) {
  const { bundle, actor, role } = who;
  const other = role === "expert" ? bundle.requester : bundle.expert;
  const overlap = overlapHours(actor.timezone, other.timezone);
  // The requester sees what the expert is good at; that is the whole point of the introduction.
  const expertise = role === "requester" ? ((await getMemberProfile(other.id))?.expertise ?? []) : [];
  const links =
    connected || role === "requester"
      ? (
          [
            ["LinkedIn", other.linkedinUrl],
            ["GitHub", other.githubUrl],
            ["Website", other.websiteUrl],
          ] as const
        ).filter(([, url]) => url)
      : [];

  return (
    <Card>
      <div className="flex items-center gap-3">
        <Avatar name={otherName} size={44} />
        <div className="min-w-0">
          <p className="text-ink font-semibold">{otherName}</p>
          {other.headline && <p className="text-muted text-sm leading-snug">{other.headline}</p>}
        </div>
      </div>
      {role === "requester" && other.bio && <p className="text-body mt-4 text-[15px] leading-relaxed whitespace-pre-wrap">{other.bio}</p>}

      {expertise.length > 0 && (
        <ul className="border-line mt-4 space-y-3 border-t pt-4">
          {expertise.map((entry) => (
            <li key={entry.id}>
              <p className="text-ink text-sm font-medium">{entry.title}</p>
              <p className="text-muted text-xs">
                {domainLabel(entry.domain)}
                {entry.years > 0 ? ` · ${entry.years} ${entry.years === 1 ? "year" : "years"}` : ""}
              </p>
              <div className="mt-1.5">
                <SkillChips skills={entry.skills} max={6} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="text-muted border-line mt-4 border-t pt-3 text-sm">
        {other.timezone.replaceAll("_", " ")}
        {overlap >= 1
          ? ` · your days overlap by about ${Math.round(overlap)} hours`
          : " · your working days barely overlap, so offer times at the edges of the day"}
      </p>

      {links.length > 0 && (
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {links.map(([label, url]) => (
            <a key={label} href={url ?? "#"} target="_blank" rel="noopener noreferrer nofollow ugc" className="link">
              {label}
            </a>
          ))}
        </p>
      )}

      {!connected && role === "expert" && bundle.intro.status === "pending" && (
        <Notice className="mt-4">Their full name and contact details are shared once you say yes.</Notice>
      )}
    </Card>
  );
}
