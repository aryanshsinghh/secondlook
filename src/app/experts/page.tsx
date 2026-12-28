import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Avatar, Container, EmptyState, PageHeader, PageSkeleton, SkillChips } from "@/components/ui";
import { domainOptions } from "@/lib/matching/options";
import { domainLabel, isDomain } from "@/lib/matching/taxonomy";
import { listDirectory } from "@/lib/services/members";

export const metadata: Metadata = {
  title: "Experts",
  description: "Members who've chosen to be listed: what they know, and what you can come to them for.",
};

type Search = Promise<Record<string, string | string[] | undefined>>;

export default function ExpertsPage({ searchParams }: { searchParams: Search }) {
  return (
    <Container className="py-10 sm:py-14">
      <PageHeader
        eyebrow="The network"
        title="Experts"
        lede="Members who've chosen to be listed. You don't message people from here: post a request, and we'll bring it to whoever fits best, including members who prefer not to be listed."
        actions={
          <Link href="/join?intent=help" className="btn btn-primary">
            Offer your expertise
          </Link>
        }
      />
      <div className="mt-10">
        <Suspense fallback={<PageSkeleton rows={3} />}>
          <Directory searchParams={searchParams} />
        </Suspense>
      </div>
    </Container>
  );
}

async function Directory({ searchParams }: { searchParams: Search }) {
  const { domain: rawDomain } = await searchParams;
  // Public page, read from the database on every request rather than at build time.
  await connection();
  const domain = typeof rawDomain === "string" && isDomain(rawDomain) ? rawDomain : undefined;
  const people = await listDirectory({ domain });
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
          <Link href="/experts" className="btn btn-ghost">
            Clear
          </Link>
        )}
      </form>

      {people.length === 0 ? (
        <EmptyState
          title={domain ? `Nobody listed under ${domainLabel(domain)} yet` : "Nobody is listed yet"}
          action={
            <Link href="/join?intent=help" className="btn btn-primary">
              Be the first
            </Link>
          }
        >
          Being listed is optional, so this is only part of the network. Requests are matched against every member who has offered to help.
        </EmptyState>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {people.map((person) => (
            <li key={person.id} className="card card-pad flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <Avatar name={person.name} size={44} />
                <div className="min-w-0">
                  <p className="text-ink font-semibold">{person.name}</p>
                  {person.headline && <p className="text-muted text-sm leading-snug">{person.headline}</p>}
                </div>
              </div>
              <ul className="space-y-3">
                {person.expertise.slice(0, 3).map((entry) => (
                  <li key={`${entry.domain}-${entry.title}`}>
                    <p className="text-ink text-sm leading-snug font-medium">{entry.title}</p>
                    <p className="text-muted text-xs">
                      {domainLabel(entry.domain)}
                      {entry.years > 0 ? ` · ${entry.years} ${entry.years === 1 ? "year" : "years"}` : ""}
                    </p>
                    <div className="mt-1.5">
                      <SkillChips skills={entry.skills} max={5} />
                    </div>
                  </li>
                ))}
              </ul>
              <div className="border-line mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-3 text-sm">
                {person.openToMentoring && <span className="chip chip-accent">Open to mentoring</span>}
                {(
                  [
                    ["LinkedIn", person.linkedinUrl],
                    ["GitHub", person.githubUrl],
                    ["Website", person.websiteUrl],
                  ] as const
                )
                  .filter(([, url]) => url)
                  .map(([label, url]) => (
                    <a key={label} href={url ?? "#"} target="_blank" rel="noopener noreferrer nofollow ugc" className="link">
                      {label}
                    </a>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
