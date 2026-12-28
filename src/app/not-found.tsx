import Link from "next/link";
import { Container } from "@/components/ui";

export default function NotFound() {
  return (
    <Container className="max-w-xl py-24 text-center">
      <p className="eyebrow">404</p>
      <h1 className="display mt-3 text-4xl">We couldn&apos;t find that page</h1>
      <p className="text-muted mt-3 leading-relaxed">The link may be old, or it may belong to a conversation you aren&apos;t part of.</p>
      <div className="mt-6 flex justify-center gap-3">
        <Link href="/" className="btn btn-primary">
          Home
        </Link>
        <Link href="/dashboard" className="btn btn-secondary">
          Dashboard
        </Link>
      </div>
    </Container>
  );
}
