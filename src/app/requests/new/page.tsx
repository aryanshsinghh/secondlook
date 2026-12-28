import type { Metadata } from "next";
import { Suspense } from "react";
import { RequestForm } from "@/components/request-form";
import { Container, PageHeader, PageSkeleton } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { getConfig } from "@/lib/config";
import { domainOptions } from "@/lib/matching/options";
import { connection } from "next/server";

export const metadata: Metadata = {
  title: "Ask for a second look",
  description: "Describe what you built with AI and where you're stuck. We'll match you with someone who does it for a living.",
};

export default function NewRequestPage() {
  return (
    <Container narrow className="py-10 sm:py-14">
      <PageHeader
        eyebrow="Ask for help"
        title="What did you build, and where does it break?"
        lede="Write it the way you'd explain it to a colleague. The clearer the brief, the better the match and the more you'll get out of thirty minutes."
      />
      <div className="mt-10">
        <Suspense fallback={<PageSkeleton rows={4} />}>
          <NewRequest />
        </Suspense>
      </div>
    </Container>
  );
}

async function NewRequest() {
  // Request-time only: nothing below may run during a prefetch.
  await connection();
  await requireUser("/requests/new");
  return <RequestForm options={domainOptions()} maxUploadBytes={getConfig().storage.maxUploadBytes} />;
}
