import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Container, DomainChips, EmptyState, KIND_LABEL, PageHeader, PageSkeleton } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { domainOptions } from "@/lib/matching/options";
import { isDomain } from "@/lib/matching/taxonomy";
import { truncate } from "@/lib/matching/text";
import { listBoard } from "@/lib/services/requests";
import { formatInTimeZone } from "@/lib/time";
import { connection } from "next/server";

export const metadata: Metadata = {
  title: "Open requests",
  description: "People in the network who are stuck on something right now. If one is in your lane, offer thirty minutes.",
};

type Search = Promise<Record<string, string | string[] | undefined>>;

export default function BoardPage({ searchParams }: { searchParams: Search }) {
  return (
    <Container className="py-10 sm:py-14">
      <PageHeader
        eyebrow="Members' board"
        title="Open requests"
        lede="People who are stuck right now and haven't found their expert yet. If one is in your lane, offer thirty minutes. Requests that fit your expertise come first."
        actions={
          <Link href="/requests/new" className="btn btn-primary">
            Ask for help
          </Link>
        }
      />
      <div className="mt-10">
        <Suspense fallback={<PageSkeleton rows={3} />}>
          <Board searchParams={searchParams} />
        </Suspense>
      </div>
    </Container>
  );
}

async function Board({ searchParams }: { searchParams: Search }) {
  // Request-time only: nothing below may run during a prefetch.
  await connection();
  const user = await requireUser("/requests");
  const { domain: rawDomain } = await searchParams;
  const domain = typeof rawDomain === "string" && isDomain(rawDomain) ? rawDomain : undefined;
  const items = await listBoard(user, { domain });
  const options = domainOptions();

  return (
    <div className="space-y-6">
      <form method="get" className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="domain" className="label">
            Field
          </label>
          <select id="domain" name="domain" defaultValue={domain ?? ""} className="input min-w-64">
            <option value="">All fields</option>
            {options.groups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.domains.map((d) => (
                  <option key={d.slug} value={d.slug}>
                    {d.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-secondary">
          Filter
        </button>
        {domain && (
          <Link href="/requests" className="btn btn-ghost">
            Clear
          </Link>
        )}
      </form>

      {items.length === 0 ? (
        <EmptyState
          title={domain ? "Nothing open in this field" : "No open requests right now"}
          action={
            <Link href="/requests/new" className="btn btn-primary">
              Post the first one
            </Link>
          }
        >
          Every request that comes in is matched straight away, so this board only shows the ones still looking. Check back, or ask for a second look at
          something of your own.
        </EmptyState>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {items.map(({ request, requesterFirstName, fit }) => (
            <li key={request.id}>
              <Link href={`/requests/${request.id}`} className="card card-pad hover:border-line-strong flex h-full flex-col gap-3 transition-colors">
                <div className="flex flex-wrap items-center gap-1.5">
                  {fit && (
                    <span className={`chip ${fit.score >= 0.6 ? "chip-accent" : "chip-info"}`}>
                      {fit.score >= 0.6 ? "Strong fit for you" : "Could be for you"}
                    </span>
                  )}
                  {request.urgency === "high" && <span className="chip chip-amber">This week</span>}
                  <span className="chip">{KIND_LABEL[request.kind]}</span>
                </div>
                <h2 className="text-ink text-lg leading-snug font-semibold">{request.title}</h2>
                <p className="text-body text-[15px] leading-relaxed">{truncate(request.problem, 220)}</p>
                {fit && <p className="text-accent-strong text-sm">{fit.reasons.headline}</p>}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
                  <DomainChips domains={request.domains} max={2} />
                  <span className="text-faint text-xs">
                    {requesterFirstName} · {formatInTimeZone(request.createdAt, user.timezone, { dateOnly: true })}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
