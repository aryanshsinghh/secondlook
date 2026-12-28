import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyForm } from "@/components/auth-forms";
import { Container } from "@/components/ui";

export const metadata: Metadata = { title: "Signing in", robots: { index: false } };

export default function VerifyPage() {
  return (
    <Container className="max-w-md py-24">
      <Suspense fallback={<div className="skeleton h-48" />}>
        <VerifyForm />
      </Suspense>
    </Container>
  );
}
