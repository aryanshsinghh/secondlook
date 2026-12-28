import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth-forms";
import { Container, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <Container className="max-w-xl py-16">
      <PageHeader eyebrow="Welcome back" title="Sign in" lede="No passwords here. Enter your email and we'll send you a link." />
      <div className="mt-8">
        <Suspense fallback={<div className="skeleton h-56" />}>
          <LoginForm />
        </Suspense>
      </div>
    </Container>
  );
}
