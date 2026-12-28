import type { Metadata } from "next";
import { Suspense } from "react";
import { JoinForm } from "@/components/auth-forms";
import { Container, PageHeader, PageSkeleton } from "@/components/ui";
import { domainOptions } from "@/lib/matching/options";

export const metadata: Metadata = {
  title: "Join the network",
  description:
    "Tell us what you know. We'll email you when someone is stuck on exactly that, and you can ask the network for help with anything outside your own expertise.",
};

export default function JoinPage() {
  const options = domainOptions();
  return (
    <Container narrow className="py-12 sm:py-16">
      <PageHeader
        eyebrow="Join"
        title="Tell us what you know"
        lede="It takes about three minutes. When someone is stuck on something you do for a living, we'll email you with their problem and why you're the right person. When you're the one who's stuck, the network is here for you."
      />
      <div className="mt-10">
        {/* The form reads ?next= and ?intent= from the URL, which is only known at request time. */}
        <Suspense fallback={<PageSkeleton rows={4} />}>
          <JoinForm options={options} />
        </Suspense>
      </div>
    </Container>
  );
}
