import type { ReactNode } from "react";
import type { IntroStatus, RequestStatus } from "@/lib/db/schema";
import { domainLabel, skillLabel } from "@/lib/matching/taxonomy";

/** Server-safe presentational pieces. No hooks, no client JavaScript. */

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function Container({ children, className, narrow }: { children: ReactNode; className?: string; narrow?: boolean }) {
  return <div className={cx("mx-auto w-full px-5 sm:px-8", narrow ? "max-w-3xl" : "max-w-6xl", className)}>{children}</div>;
}

export function PageHeader({ eyebrow, title, lede, actions }: { eyebrow?: string; title: ReactNode; lede?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="display text-3xl leading-tight sm:text-4xl">{title}</h1>
        {lede && <p className="text-muted mt-3 text-[17px] leading-relaxed">{lede}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className, as: Tag = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" | "article" | "li" }) {
  return <Tag className={cx("card card-pad", className)}>{children}</Tag>;
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-4">
      <h2 className="text-ink text-[15px] font-semibold tracking-tight">{children}</h2>
      {aside && <div className="text-muted text-sm">{aside}</div>}
    </div>
  );
}

export function Notice({ tone = "info", children, className }: { tone?: "info" | "warn" | "danger"; children: ReactNode; className?: string }) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cx("notice", `notice-${tone}`, className)}>
      {children}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="border-line-strong rounded-(--radius-card) border border-dashed px-6 py-10 text-center">
      <p className="text-ink font-medium">{title}</p>
      {children && <p className="text-muted mx-auto mt-1.5 max-w-md text-sm leading-relaxed">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  return (
    <span
      aria-hidden
      className="bg-accent-soft text-accent-strong inline-flex shrink-0 items-center justify-center rounded-full font-semibold"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {initials || "?"}
    </span>
  );
}

export function DomainChips({ domains, max = 3 }: { domains: string[]; max?: number }) {
  if (domains.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {domains.slice(0, max).map((slug) => (
        <span key={slug} className="chip chip-accent">
          {domainLabel(slug)}
        </span>
      ))}
    </span>
  );
}

export function SkillChips({ skills, max = 8 }: { skills: string[]; max?: number }) {
  if (skills.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {skills.slice(0, max).map((skill) => (
        <span key={skill} className="chip">
          {skillLabel(skill, { capitalize: true })}
        </span>
      ))}
      {skills.length > max && <span className="text-muted self-center text-xs">+{skills.length - max}</span>}
    </span>
  );
}

const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: string }> = {
  open: { label: "Finding an expert", tone: "chip-amber" },
  matched: { label: "Expert found", tone: "chip-accent" },
  scheduled: { label: "Call booked", tone: "chip-accent" },
  completed: { label: "Done", tone: "" },
  closed: { label: "Closed", tone: "" },
  flagged: { label: "Under review", tone: "chip-danger" },
};

export function RequestStatusChip({ status }: { status: RequestStatus }) {
  const { label, tone } = REQUEST_STATUS[status];
  return <span className={cx("chip", tone)}>{label}</span>;
}

const INTRO_STATUS: Record<IntroStatus, { label: string; tone: string }> = {
  pending: { label: "Awaiting reply", tone: "chip-amber" },
  accepted: { label: "Said yes", tone: "chip-accent" },
  scheduled: { label: "Call booked", tone: "chip-accent" },
  completed: { label: "Call done", tone: "" },
  declined: { label: "Passed", tone: "" },
  expired: { label: "No reply", tone: "" },
  withdrawn: { label: "No longer needed", tone: "" },
  cancelled: { label: "Cancelled", tone: "chip-danger" },
};

export function IntroStatusChip({ status }: { status: IntroStatus }) {
  const { label, tone } = INTRO_STATUS[status];
  return <span className={cx("chip", tone)}>{label}</span>;
}

export const KIND_LABEL = { review: "Review", working_session: "Working session", mentorship: "Mentorship" } as const;

export function Stars({ rating }: { rating: number }) {
  return (
    <span aria-label={`${rating} out of 5`} className="text-amber tracking-tight">
      {"★".repeat(rating)}
      <span className="text-line-strong">{"★".repeat(5 - rating)}</span>
    </span>
  );
}

/** A labelled block of the requester's own words. Whitespace is preserved; nothing is rendered as HTML. */
export function Prose({ label, children }: { label: string; children: string }) {
  if (!children.trim()) return null;
  return (
    <div>
      <h3 className="text-faint text-xs font-semibold tracking-[0.12em] uppercase">{label}</h3>
      <p className="text-body mt-1.5 leading-relaxed break-words whitespace-pre-wrap">{children}</p>
    </div>
  );
}

export function PageSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-6">
      <div className="space-y-3">
        <div className="skeleton h-4 w-28" />
        <div className="skeleton h-9 w-2/3" />
        <div className="skeleton h-5 w-1/2" />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton h-28 w-full" />
      ))}
    </div>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <rect width="32" height="32" rx="9" fill="var(--color-accent)" />
      <circle cx="13" cy="16" r="6.5" fill="none" stroke="#fff" strokeWidth="2.2" opacity="0.55" />
      <circle cx="19" cy="16" r="6.5" fill="none" stroke="#fff" strokeWidth="2.2" />
      <circle cx="19" cy="16" r="2.1" fill="#fff" />
    </svg>
  );
}
