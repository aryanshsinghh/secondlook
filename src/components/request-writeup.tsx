import type { Attachment, HelpRequest } from "@/lib/db/schema";
import { DomainChips, KIND_LABEL, Prose, SkillChips } from "@/components/ui";
import { formatBytes } from "@/lib/storage";

/**
 * The requester's brief, as an expert reads it. `artifacts` is null for viewers
 * who may only see the write-up (members browsing the board).
 */
export function RequestWriteup({
  request,
  artifacts,
  fileQuery = "",
  own = false,
}: {
  request: HelpRequest;
  artifacts: { attachments: Attachment[] } | null;
  /** Appended to file links so one-click email visitors can download ("?intro=…&k=…"). */
  fileQuery?: string;
  /** The reader is the person who wrote it: say "you", not "they". */
  own?: boolean;
}) {
  const hasArtifacts = artifacts && (request.links.length > 0 || artifacts.attachments.length > 0);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-1.5">
        <DomainChips domains={request.domains} />
        <span className="chip">{KIND_LABEL[request.kind]}</span>
        {request.urgency === "high" && <span className="chip chip-amber">This week if possible</span>}
      </div>

      <Prose label={own ? "What you were trying to do" : "What they were trying to do"}>{request.goal}</Prose>
      <Prose label={`What ${request.aiTool || "the AI"} gave ${own ? "you" : "them"}`}>{request.aiOutputSummary}</Prose>
      <Prose label={own ? "Where you're stuck" : "Where they're stuck"}>{request.problem}</Prose>
      <Prose label="What good looks like">{request.desiredOutcome}</Prose>

      {request.skills.length > 0 && (
        <div>
          <h3 className="text-faint text-xs font-semibold tracking-[0.12em] uppercase">Skills involved</h3>
          <div className="mt-2">
            <SkillChips skills={request.skills} max={12} />
          </div>
        </div>
      )}

      {hasArtifacts && (
        <div>
          <h3 className="text-faint text-xs font-semibold tracking-[0.12em] uppercase">The work itself</h3>
          <ul className="mt-2 space-y-2">
            {request.links.map((link) => (
              <li key={link.url}>
                {/* User-supplied destination: no referrer, no opener, and tell crawlers not to follow. */}
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  className="border-line hover:bg-sunken flex items-center gap-3 rounded-lg border px-3 py-2 text-sm"
                >
                  <span aria-hidden className="text-accent">
                    ↗
                  </span>
                  <span className="min-w-0">
                    <span className="text-ink block font-medium">{link.label}</span>
                    <span className="text-muted block truncate">{link.url}</span>
                  </span>
                </a>
              </li>
            ))}
            {artifacts.attachments.map((file) => (
              <li key={file.id}>
                <a
                  href={`/api/files/${file.id}${fileQuery}`}
                  className="border-line hover:bg-sunken flex items-center gap-3 rounded-lg border px-3 py-2 text-sm"
                  download
                >
                  <span aria-hidden className="text-accent">
                    ↓
                  </span>
                  <span className="text-ink min-w-0 flex-1 truncate font-medium">{file.filename}</span>
                  <span className="text-faint shrink-0">{formatBytes(file.size)}</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="text-faint mt-2 text-xs">Shared by a member, not checked by us. Open files and links with the same care you would from any stranger.</p>
        </div>
      )}

      {!artifacts && (
        <p className="notice notice-info">
          Links and files are shared once you offer to help, so the person&apos;s work isn&apos;t visible to the whole network.
        </p>
      )}
    </div>
  );
}
