import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DeleteAccountForm, ProfileForm } from "@/components/account-forms";
import type { ProfileValues } from "@/components/profile-fields";
import { Container, PageHeader, PageSkeleton } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { domainOptions } from "@/lib/matching/options";
import { getMemberProfile } from "@/lib/services/members";
import { connection } from "next/server";

export const metadata: Metadata = { title: "Profile & expertise" };

export default function ProfilePage() {
  return (
    <Container narrow className="py-10 sm:py-14">
      <Suspense fallback={<PageSkeleton rows={4} />}>
        <Profile />
      </Suspense>
    </Container>
  );
}

async function Profile() {
  // Request-time only: nothing below may run during a prefetch.
  await connection();
  const user = await requireUser("/profile");
  const profile = await getMemberProfile(user.id);
  const initial: ProfileValues = {
    name: user.name,
    timezone: user.timezone,
    headline: user.headline,
    bio: user.bio,
    linkedinUrl: user.linkedinUrl ?? "",
    githubUrl: user.githubUrl ?? "",
    websiteUrl: user.websiteUrl ?? "",
    schedulingUrl: user.schedulingUrl ?? "",
    meetingUrl: user.meetingUrl ?? "",
    canHelp: user.canHelp,
    openToMentoring: user.openToMentoring,
    listedInDirectory: user.listedInDirectory,
    weeklyCapacity: user.weeklyCapacity,
    expertise: (profile?.expertise ?? []).map((entry) => ({
      domain: entry.domain,
      title: entry.title,
      skills: entry.skills,
      years: String(entry.years),
      description: entry.description,
      proof: entry.proof,
    })),
  };

  return (
    <div className="space-y-12">
      <PageHeader
        eyebrow="Your profile"
        title="Profile & expertise"
        lede="What you list here decides which requests reach you. Specific beats impressive: name the tools and the kinds of problem you can untangle."
      />
      <ProfileForm initial={initial} options={domainOptions()} />

      <section className="border-line space-y-4 border-t pt-8">
        <h2 className="display text-2xl">Your account</h2>
        <p className="text-muted text-sm">Signed in as {user.email}.</p>
        <ul className="space-y-3 text-sm">
          <li>
            <Link href="/email-preferences" className="link">
              Email preferences
            </Link>
            <span className="text-muted"> · choose which emails you get</span>
          </li>
          <li>
            <a href="/api/account/export" className="link" download>
              Download my data
            </a>
            <span className="text-muted"> · everything we hold about you, as JSON</span>
          </li>
          <li>
            <DeleteAccountForm />
          </li>
        </ul>
      </section>
    </div>
  );
}
