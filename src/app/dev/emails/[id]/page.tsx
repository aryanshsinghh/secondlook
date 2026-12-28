import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Container, PageSkeleton } from "@/components/ui";
import { getConfig } from "@/lib/config";
import { getEmail } from "@/lib/services/admin";

export const metadata: Metadata = { title: "Email", robots: { index: false } };

type Params = Promise<{ id: string }>;

export default function DevEmailPage({ params }: { params: Params }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Container className="py-10">
      <Suspense fallback={<PageSkeleton rows={2} />}>
        <EmailView params={params} />
      </Suspense>
    </Container>
  );
}

async function EmailView({ params }: { params: Params }) {
  const { id } = await params;
  await connection();
  const config = getConfig();
  if (config.isProduction || config.email.provider !== "console") notFound();
  const email = await getEmail(id);
  if (!email) notFound();

  return (
    <div className="space-y-5">
      <Link href="/dev/emails" className="text-muted hover:text-ink text-sm">
        ← Outbox
      </Link>
      <div>
        <h1 className="display text-3xl leading-tight">{email.subject}</h1>
        <p className="text-muted mt-2 text-sm">
          To {email.toEmail} · template <code className="font-mono">{email.template}</code> · {email.category} · {email.status}
          {email.replyTo ? ` · reply-to ${email.replyTo}` : ""}
          {email.attachments.length > 0 ? ` · ${email.attachments.map((a) => a.filename).join(", ")}` : ""}
        </p>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card overflow-hidden">
          <p className="border-line text-muted border-b px-4 py-2 text-xs font-medium tracking-wide uppercase">HTML</p>
          {/* Sandboxed without allow-scripts: rendered exactly as a mail client would, links open in a new tab. */}
          <iframe
            title="Email preview"
            srcDoc={withBlankTarget(email.html)}
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            className="h-[720px] w-full bg-white"
          />
        </div>
        <div className="card overflow-hidden">
          <p className="border-line text-muted border-b px-4 py-2 text-xs font-medium tracking-wide uppercase">Plain text</p>
          <pre className="text-body max-h-[720px] overflow-auto p-4 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap">
            {linkify(email.text)}
          </pre>
        </div>
      </div>
    </div>
  );
}

/** Make links in the preview open in a new tab instead of inside the sandboxed frame. */
function withBlankTarget(html: string): string {
  const base = '<base target="_blank">';
  return html.includes("<head>") ? html.replace("<head>", `<head>${base}`) : `${base}${html}`;
}

function linkify(text: string) {
  return text.split(/(https?:\/\/[^\s)]+)/g).map((part, index) =>
    /^https?:\/\//.test(part) ? (
      <a key={index} href={part} className="link">
        {part}
      </a>
    ) : (
      part
    ),
  );
}
