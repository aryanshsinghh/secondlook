import type { Metadata } from "next";
import Link from "next/link";
import { Container, PageHeader } from "@/components/ui";
import { APP_NAME } from "@/lib/config";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <Container narrow className="py-12 sm:py-16">
      <PageHeader
        eyebrow="Privacy"
        title="What we keep, and who sees it"
        lede="Written to be read. If you run your own instance, replace this page with your own notice and contact details."
      />
      <div className="prose-doc mt-8">
        <h2>What you give us</h2>
        <ul>
          <li>
            <strong>Your profile:</strong> name, email, time zone, headline, links and, if you offer help, your fields, skills and track record.
          </li>
          <li>
            <strong>Your requests:</strong> the write-up, links and any files you attach.
          </li>
          <li>
            <strong>Activity:</strong> introductions, call times, and the feedback you give and receive.
          </li>
          <li>
            <strong>Technical records:</strong> a session cookie that keeps you signed in, and short-lived rate-limit counters keyed by IP address or account.
            No advertising or analytics trackers.
          </li>
        </ul>

        <h2>Who sees what</h2>
        <ul>
          <li>
            <strong>Experts we introduce you to</strong> see your first name, your write-up, and your links and files.
          </li>
          <li>
            <strong>Other members</strong> see only the write-up, and only if you chose to list the request on the members&apos; board. Never your links, files,
            surname or email.
          </li>
          <li>
            <strong>Your full name</strong> is shared with an expert once they agree to help. <strong>Your email address</strong> is shared with the other
            person once a call is booked, or when an expert shares a booking link so you can reach each other.
          </li>
          <li>
            <strong>The public directory</strong> lists only members who opted in: name, headline, fields, skills and links. Never email addresses.
          </li>
          <li>
            <strong>Moderators</strong> can see requests and accounts in order to handle reports.
          </li>
        </ul>

        <h2>Matching and AI</h2>
        <p>
          Matching is done by a scoring model that runs on this server. If the operator of this instance has enabled AI re-ranking, the text of a request and
          the professional details of the short-listed experts (fields, skills, descriptions) are sent to Anthropic&apos;s API to rank the shortlist and write
          the “why you” explanation. Names, email addresses, links and files are not sent. Anthropic may retain API inputs for a limited period under its own
          policies.
        </p>

        <h2>Email</h2>
        <p>
          We send sign-in links, introductions, scheduling messages, reminders and an optional weekly digest. Every optional email has a one-click unsubscribe,
          and you can manage each kind on the <Link href="/email-preferences">email preferences</Link> page.
        </p>

        <h2>Your controls</h2>
        <ul>
          <li>
            <strong>Export:</strong> download everything we hold about you from your <Link href="/profile">profile</Link>.
          </li>
          <li>
            <strong>Delete:</strong> delete your account from your profile. Your profile, requests, files, introductions and feedback are removed.
          </li>
          <li>
            <strong>Pause:</strong> stop being matched without leaving.
          </li>
        </ul>

        <h2>Retention</h2>
        <p>
          Sessions expire after 30 days. Sign-in links expire within a day and are stored only as hashes. Files attached to a form that was never submitted are
          deleted after a day. Everything else is kept until you delete it or your account.
        </p>

        <p className="text-muted mt-10 text-sm">
          This is {APP_NAME}&apos;s default notice for the open-source software. It is not legal advice; operators are responsible for their own compliance.
        </p>
      </div>
    </Container>
  );
}
