import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Container, EmptyState, PageHeader, PageSkeleton } from "@/components/ui";
import { getConfig } from "@/lib/config";
import { listRecentEmails } from "@/lib/services/admin";

export const metadata: Metadata = { title: "Development outbox", robots: { index: false } };

export default function DevEmailsPage() {
  // Decided at build time, so a production build answers with a real 404 and ships none of this page.
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Container className="py-10 sm:py-14">
      <PageHeader
        eyebrow="Development only"
        title="Outbox"
        lede="With EMAIL_PROVIDER=console nothing leaves your machine. Every email the app would have sent is listed here, newest first, including sign-in links."
      />
      <div className="mt-8">
        <Suspense fallback={<PageSkeleton rows={3} />}>
          <Outbox />
        </Suspense>
      </div>
    </Container>
  );
}

async function Outbox() {
  await connection();
  const config = getConfig();
  // Sign-in links live here, so this page must never exist on a real deployment.
  if (config.isProduction || config.email.provider !== "console") notFound();
  const emails = await listRecentEmails();

  if (emails.length === 0) {
    return <EmptyState title="No emails yet">Join, sign in or post a request and the messages will show up here.</EmptyState>;
  }
  return (
    <ul className="card divide-line divide-y">
      {emails.map((email) => (
        <li key={email.id}>
          <Link href={`/dev/emails/${email.id}`} className="hover:bg-sunken flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3.5">
            <span className="min-w-0">
              <span className="text-ink block truncate font-medium">{email.subject}</span>
              <span className="text-muted block text-sm">
                to {email.toEmail} · {email.template}
              </span>
            </span>
            <span className="flex items-center gap-3 text-sm">
              <span
                className={`chip ${email.status === "sent" ? "chip-accent" : email.status === "failed" ? "chip-danger" : email.status === "suppressed" ? "" : "chip-amber"}`}
              >
                {email.status}
              </span>
              <span className="text-faint">{email.createdAt.toISOString().slice(11, 19)} UTC</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
