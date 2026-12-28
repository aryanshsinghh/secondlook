import Link from "next/link";
import { Suspense } from "react";
import { signOutAction } from "@/app/actions/auth";
import { Avatar, Container, Logo } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth/session";
import { APP_NAME } from "@/lib/config";
import { isAdmin } from "@/lib/services/members";

const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL || "";

export function SiteHeader() {
  return (
    <header className="border-line bg-paper/85 sticky top-0 z-30 border-b backdrop-blur">
      <Container className="flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5" aria-label={`${APP_NAME} home`}>
            <Logo />
            <span className="display text-[22px] leading-none">{APP_NAME}</span>
          </Link>
          <nav aria-label="Main" className="text-body hidden items-center gap-6 text-sm md:flex">
            <Link href="/#how-it-works" className="hover:text-ink">
              How it works
            </Link>
            <Link href="/requests" className="hover:text-ink">
              Open requests
            </Link>
            <Link href="/experts" className="hover:text-ink">
              Experts
            </Link>
          </nav>
        </div>
        {/* The session is read at request time, so it streams in without holding up the page. */}
        <Suspense fallback={<div className="h-9 w-44" aria-hidden />}>
          <UserNav />
        </Suspense>
      </Container>
    </header>
  );
}

async function UserNav() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <Link href="/login" className="btn btn-ghost btn-sm">
          Sign in
        </Link>
        <Link href="/join" className="btn btn-primary btn-sm">
          Join
        </Link>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Link href="/requests/new" className="btn btn-primary btn-sm hidden sm:inline-flex">
        Ask for help
      </Link>
      <Link href="/dashboard" className="btn btn-ghost btn-sm">
        Dashboard
      </Link>
      <details className="relative">
        <summary className="flex cursor-pointer list-none items-center rounded-full" aria-label="Account menu">
          <Avatar name={user.name} size={34} />
        </summary>
        <div className="card absolute right-0 mt-2 w-56 overflow-hidden p-1.5 text-sm shadow-(--shadow-card)">
          <div className="border-line mb-1 border-b px-3 py-2">
            <p className="text-ink truncate font-medium">{user.name}</p>
            <p className="text-muted truncate text-xs">{user.email}</p>
          </div>
          <MenuLink href="/requests/new">Ask for help</MenuLink>
          <MenuLink href="/requests">Open requests</MenuLink>
          <MenuLink href="/profile">Profile &amp; expertise</MenuLink>
          <MenuLink href="/email-preferences">Email preferences</MenuLink>
          {isAdmin(user) && <MenuLink href="/admin">Admin</MenuLink>}
          <form action={signOutAction}>
            <button type="submit" className="text-body hover:bg-sunken w-full rounded-lg px-3 py-2 text-left">
              Sign out
            </button>
          </form>
        </div>
      </details>
    </div>
  );
}

function MenuLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-body hover:bg-sunken block rounded-lg px-3 py-2">
      {children}
    </Link>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-line mt-24 border-t">
      <Container className="flex flex-col gap-8 py-10 sm:flex-row sm:justify-between">
        <div className="max-w-sm">
          <div className="flex items-center gap-2.5">
            <Logo size={24} />
            <span className="display text-xl leading-none">{APP_NAME}</span>
          </div>
          <p className="text-muted mt-3 text-sm leading-relaxed">
            A peer-to-peer network for the gap between what AI can draft and what an expert can judge. Free to use and open source.
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-12 gap-y-2 text-sm sm:grid-cols-3">
          <FooterLink href="/requests/new">Ask for help</FooterLink>
          <FooterLink href="/join?intent=help">Offer expertise</FooterLink>
          <FooterLink href="/requests">Open requests</FooterLink>
          <FooterLink href="/experts">Experts</FooterLink>
          <FooterLink href="/code-of-conduct">Code of conduct</FooterLink>
          <FooterLink href="/privacy">Privacy</FooterLink>
          <FooterLink href="/terms">Terms</FooterLink>
          {REPO_URL && <FooterLink href={REPO_URL}>Source code</FooterLink>}
        </nav>
      </Container>
    </footer>
  );
}

function FooterLink({ href, children }: { href: string; children: React.ReactNode }) {
  const external = href.startsWith("http");
  return external ? (
    <a href={href} className="text-muted hover:text-ink" rel="noreferrer">
      {children}
    </a>
  ) : (
    <Link href={href} className="text-muted hover:text-ink">
      {children}
    </Link>
  );
}
