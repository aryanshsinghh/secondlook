import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminButton } from "@/components/account-forms";
import { Card, Container, PageHeader, PageSkeleton, RequestStatusChip, SectionTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { getConfig } from "@/lib/config";
import { getDbKind } from "@/lib/db";
import { getAdminOverview } from "@/lib/services/admin";
import { formatInTimeZone } from "@/lib/time";
import { connection } from "next/server";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default function AdminPage() {
  return (
    <Container className="py-10 sm:py-14">
      <Suspense fallback={<PageSkeleton rows={4} />}>
        <Admin />
      </Suspense>
    </Container>
  );
}

function Stat({ label, value, detail }: { label: string; value: string | number; detail?: string }) {
  return (
    <Card className="p-4! sm:p-5!">
      <p className="text-muted text-xs font-medium tracking-wide uppercase">{label}</p>
      <p className="display mt-1 text-3xl">{value}</p>
      {detail && <p className="text-muted mt-0.5 text-xs">{detail}</p>}
    </Card>
  );
}

async function Admin() {
  // Request-time only: nothing below may run during a prefetch.
  await connection();
  const admin = await requireAdmin("/admin");
  const overview = await getAdminOverview(admin);
  const config = getConfig();
  const databaseKind = await getDbKind();
  const sum = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0);
  const when = (date: Date) => formatInTimeZone(date, admin.timezone, { withZone: false });

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow="Admin"
        title="Network health"
        lede={`Database: ${databaseKind} · Email: ${config.email.provider} · LLM re-ranking: ${config.matching.llm.enabled ? config.matching.llm.model : "off"}`}
        actions={<AdminButton op="run-tick" label="Run scheduled jobs now" />}
      />

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Members" value={overview.members.verified} detail={`${overview.members.total - overview.members.verified} unconfirmed`} />
        <Stat label="Active experts" value={overview.members.experts} detail={`${overview.members.paused} paused`} />
        <Stat label="Requests" value={sum(overview.requests)} detail={`${overview.requests.open ?? 0} open · ${overview.requests.completed ?? 0} completed`} />
        <Stat label="Introductions" value={sum(overview.intros)} detail={`${overview.intros.pending ?? 0} awaiting reply`} />
        <Stat
          label="Acceptance rate"
          value={overview.acceptanceRate === null ? "–" : `${Math.round(overview.acceptanceRate * 100)}%`}
          detail="of answered or expired intros"
        />
        <Stat label="Time to yes" value={overview.medianHoursToAccept === null ? "–" : `${overview.medianHoursToAccept.toFixed(1)} h`} detail="median" />
        <Stat label="Average rating" value={overview.averageRating === null ? "–" : overview.averageRating.toFixed(2)} detail={`${overview.ratings} ratings`} />
        <Stat label="Emails" value={overview.emails.sent ?? 0} detail={`${overview.emails.queued ?? 0} queued · ${overview.emails.failed ?? 0} failed`} />
      </section>

      {overview.openReports.length > 0 && (
        <section>
          <SectionTitle>Open reports</SectionTitle>
          <ul className="space-y-3">
            {overview.openReports.map((report) => (
              <Card as="li" key={report.id} className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-ink leading-relaxed">{report.reason}</p>
                  <p className="text-muted mt-1 text-sm">
                    From {report.reporterEmail} · {when(report.createdAt)}
                    {report.requestId && (
                      <>
                        {" · "}
                        <Link href={`/requests/${report.requestId}`} className="link">
                          View request
                        </Link>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {report.requestId && <AdminButton op="flag-request" id={report.requestId} label="Hide request" tone="danger" />}
                  <AdminButton op="resolve-report" id={report.id} label="Resolve" />
                </div>
              </Card>
            ))}
          </ul>
        </section>
      )}

      {overview.failedEmails.length > 0 && (
        <section>
          <SectionTitle>Failed emails</SectionTitle>
          <ul className="space-y-3">
            {overview.failedEmails.map((email) => (
              <Card as="li" key={email.id} className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-ink font-medium">{email.subject}</p>
                  <p className="text-muted text-sm">
                    {email.toEmail} · {email.template} · {email.attempts} attempts
                  </p>
                  {email.lastError && <p className="text-danger mt-1 font-mono text-xs break-all">{email.lastError}</p>}
                </div>
                <AdminButton op="retry-email" id={email.id} label="Retry" />
              </Card>
            ))}
          </ul>
        </section>
      )}

      <section>
        <SectionTitle>Recent requests</SectionTitle>
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-muted border-line border-b text-xs tracking-wide uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Request</th>
                <th className="px-4 py-3 font-medium">From</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Rounds</th>
                <th className="px-4 py-3 font-medium">Posted</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {overview.recentRequests.map((request) => (
                <tr key={request.id}>
                  <td className="max-w-xs px-4 py-3">
                    <Link href={`/requests/${request.id}`} className="link line-clamp-2">
                      {request.title}
                    </Link>
                  </td>
                  <td className="text-muted px-4 py-3">{request.requesterName}</td>
                  <td className="px-4 py-3">
                    <RequestStatusChip status={request.status} />
                  </td>
                  <td className="text-muted px-4 py-3">{request.matchRound}</td>
                  <td className="text-muted px-4 py-3 whitespace-nowrap">{when(request.createdAt)}</td>
                </tr>
              ))}
              {overview.recentRequests.length === 0 && (
                <tr>
                  <td colSpan={5} className="text-muted px-4 py-6 text-center">
                    No requests yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <SectionTitle>Newest members</SectionTitle>
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-muted border-line border-b text-xs tracking-wide uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Member</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Joined</th>
                <th className="px-4 py-3 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {overview.recentMembers.map((member) => (
                <tr key={member.id}>
                  <td className="px-4 py-3">
                    <span className="text-ink font-medium">{member.name}</span>
                    <span className="text-muted block text-xs">{member.email}</span>
                  </td>
                  <td className="text-muted px-4 py-3">{member.canHelp ? "Expert" : "Asker"}</td>
                  <td className="px-4 py-3">
                    <span className={`chip ${member.status === "suspended" ? "chip-danger" : member.emailVerifiedAt ? "chip-accent" : ""}`}>
                      {member.status === "active" ? (member.emailVerifiedAt ? "Active" : "Unconfirmed") : member.status}
                    </span>
                  </td>
                  <td className="text-muted px-4 py-3 whitespace-nowrap">{when(member.createdAt)}</td>
                  <td className="px-4 py-3 text-right">
                    {member.id === admin.id ? null : member.status === "suspended" ? (
                      <AdminButton op="reinstate-member" id={member.id} label="Reinstate" />
                    ) : (
                      <AdminButton
                        op="suspend-member"
                        id={member.id}
                        label="Suspend"
                        tone="danger"
                        confirm={`Suspend ${member.name}? They'll be signed out and their open requests hidden.`}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
