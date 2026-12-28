import type { Metadata } from "next";
import { Container, PageHeader } from "@/components/ui";
import { APP_NAME } from "@/lib/config";

export const metadata: Metadata = { title: "Code of conduct" };

export default function CodeOfConductPage() {
  return (
    <Container narrow className="py-12 sm:py-16">
      <PageHeader
        eyebrow="Community"
        title="Code of conduct"
        lede={`${APP_NAME} works because people give their time freely. These are the rules that keep it worth giving.`}
      />
      <div className="prose-doc mt-8">
        <h2>If you&apos;re asking for help</h2>
        <ul>
          <li>
            <strong>Do the work first.</strong> Say what you tried, share what you built and name the exact problem. A good brief is how you respect
            someone&apos;s thirty minutes.
          </li>
          <li>
            <strong>Show up.</strong> If you book a call, be there on time. If you can&apos;t make it, cancel as early as you can.
          </li>
          <li>
            <strong>It&apos;s guidance, not free labour.</strong> An expert can tell you what&apos;s wrong and how to think about it. Don&apos;t expect them to
            do the job for you, and don&apos;t ask for ongoing unpaid work.
          </li>
          <li>
            <strong>Share only what&apos;s yours to share.</strong> No confidential employer data, no other people&apos;s personal information, no credentials
            or API keys.
          </li>
          <li>
            <strong>Say thank you, with specifics.</strong> Feedback is the only thing experts get back. It also helps the next person find them.
          </li>
        </ul>

        <h2>If you&apos;re helping</h2>
        <ul>
          <li>
            <strong>Be honest about your limits.</strong> If a request is outside what you really know, pass. A confident wrong answer is worse than no answer.
          </li>
          <li>
            <strong>Be kind about the gap.</strong> People come here precisely because they&apos;re out of their depth. Never make anyone feel small for it.
          </li>
          <li>
            <strong>No selling.</strong> Don&apos;t pitch your services, recruit, or collect leads. If someone asks to hire you afterwards, that&apos;s between
            the two of you.
          </li>
          <li>
            <strong>Keep it confidential.</strong> What someone shares to get help stays between you. Don&apos;t reuse their work or ideas.
          </li>
          <li>
            <strong>This isn&apos;t professional advice.</strong> A conversation here doesn&apos;t create a client relationship. For legal, medical, tax or
            regulated financial matters, say so and point people to someone they can formally engage.
          </li>
        </ul>

        <h2>For everyone</h2>
        <ul>
          <li>No harassment, discrimination, sexual advances or abusive language. Ever.</li>
          <li>No spam, scraping, automated sign-ups or requests written to advertise something.</li>
          <li>Be who you say you are. Don&apos;t invent credentials.</li>
        </ul>

        <h2>If something goes wrong</h2>
        <p>
          Every request has a “Report” link, and you can reply to any email from us. Moderators can hide requests and suspend accounts. We act on reports in
          good faith and tell you what we did.
        </p>
      </div>
    </Container>
  );
}
