"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-xl px-5 py-24 text-center">
      <p className="eyebrow">Something broke</p>
      <h1 className="display mt-3 text-4xl">That didn&apos;t work</h1>
      <p className="text-muted mt-3 leading-relaxed">
        The problem is on our side, and nothing you entered was lost on the server. Try again; if it keeps happening, tell us the reference below.
      </p>
      {error.digest && <p className="text-faint mt-3 font-mono text-xs">Reference: {error.digest}</p>}
      <button type="button" className="btn btn-primary mt-6" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
