import type { Metadata } from "next";
import Link from "next/link";
import { Container, PageHeader } from "@/components/ui";
import { APP_NAME } from "@/lib/config";

export const metadata: Metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <Container narrow className="py-12 sm:py-16">
      <PageHeader
        eyebrow="Terms"
        title="Terms of use"
        lede="Short on purpose. If you run your own instance, replace this page with terms that fit your organisation and jurisdiction."
      />
      <div className="prose-doc mt-8">
        <h2>What this is</h2>
        <p>
          {APP_NAME} introduces people who are stuck on something to people who know that field, so they can talk. It is free. Nobody is paid for introductions,
          and we don&apos;t take part in the conversations.
        </p>

        <h2>What it isn&apos;t</h2>
        <p>
          Conversations here are informal, peer-to-peer guidance given in good faith. They are <strong>not professional advice</strong> and do not create a
          lawyer–client, adviser–client, doctor–patient or any other professional relationship. Don&apos;t rely on them for decisions with legal, financial,
          medical or safety consequences without engaging a qualified professional. We don&apos;t verify members&apos; credentials.
        </p>

        <h2>Your part</h2>
        <ul>
          <li>
            Follow the <Link href="/code-of-conduct">code of conduct</Link>.
          </li>
          <li>Only share material you have the right to share. You keep ownership of everything you post.</li>
          <li>
            By posting a request you allow us to show it to the people described in the <Link href="/privacy">privacy notice</Link>, for the purpose of finding
            you help.
          </li>
          <li>Don&apos;t use the service to send spam, to scrape other members&apos; details, or to distribute malware.</li>
        </ul>

        <h2>Our part</h2>
        <ul>
          <li>We run the service with care, but it is provided “as is”, without warranties, and may be unavailable at times.</li>
          <li>We may hide content or suspend accounts that break the code of conduct.</li>
          <li>To the extent the law allows, we aren&apos;t liable for what members say or do, or for losses arising from acting on a conversation.</li>
        </ul>

        <h2>Leaving</h2>
        <p>You can delete your account at any time from your profile, which removes your data as described in the privacy notice.</p>
      </div>
    </Container>
  );
}
