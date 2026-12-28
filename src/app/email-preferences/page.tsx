import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmailPrefsForm } from "@/components/account-forms";
import { Container, Notice, PageHeader, PageSkeleton } from "@/components/ui";
import { resolvePrefsUser } from "@/lib/auth/session";
import { DEFAULT_EMAIL_PREFS } from "@/lib/db/schema";
import { connection } from "next/server";

export const metadata: Metadata = { title: "Email preferences", robots: { index: false } };

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);

const CATEGORY_LABEL: Record<string, string> = { intros: "Introductions", digest: "Weekly digest", reminders: "Reminders" };

export default function EmailPreferencesPage({ searchParams }: { searchParams: Search }) {
  return (
    <Container className="max-w-xl py-12 sm:py-16">
      <PageHeader
        eyebrow="Your inbox, your rules"
        title="Email preferences"
        lede="We only email when there's something for you to act on. Switch off whatever isn't useful."
      />
      <div className="mt-8">
        <Suspense fallback={<PageSkeleton rows={2} />}>
          <Preferences searchParams={searchParams} />
        </Suspense>
      </div>
    </Container>
  );
}

async function Preferences({ searchParams }: { searchParams: Search }) {
  // Request-time only: nothing below may run during a prefetch.
  await connection();
  const query = await searchParams;
  const link = { u: one(query.u), k: one(query.k) };
  const user = await resolvePrefsUser({ userId: link.u, capability: link.k });

  if (!user) {
    return (
      <div className="card card-pad text-center">
        <p className="text-ink font-medium">This link has expired</p>
        <p className="text-muted mt-1.5 text-sm">Sign in to change which emails you receive.</p>
        <Link href="/login?next=/email-preferences" className="btn btn-primary mt-4">
          Sign in
        </Link>
      </div>
    );
  }

  const prefs = { ...DEFAULT_EMAIL_PREFS, ...user.emailPrefs };
  const category = one(query.c);
  // Arriving from "stop these emails": pre-untick that category. Saving is still a deliberate click,
  // because link scanners open GET links and must never be able to unsubscribe someone.
  const preselected = category === "intros" || category === "digest" || category === "reminders" ? category : null;
  if (preselected) prefs[preselected] = false;

  return (
    <div className="space-y-5">
      {preselected && (
        <Notice tone="warn">
          We&apos;ve unticked <strong>{CATEGORY_LABEL[preselected]}</strong> for you. Press <strong>Save preferences</strong> to confirm.
        </Notice>
      )}
      <p className="text-muted text-sm">Preferences for {user.email}</p>
      <EmailPrefsForm key={preselected ?? "all"} initial={{ ...prefs, all: user.unsubscribedAll }} link={link} />
    </div>
  );
}
