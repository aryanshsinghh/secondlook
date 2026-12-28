"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { joinAction, signInAction, verifyAction } from "@/app/actions/auth";
import { Field, FormMessage, SubmitButton, useScrollToError, useSubmit } from "@/components/form";
import {
  AvailabilityFields,
  EMPTY_PROFILE,
  ExpertiseEditor,
  IdentityFields,
  LinkFields,
  ParticipationFields,
  toProfilePayload,
  type ProfileValues,
} from "@/components/profile-fields";
import type { FormState } from "@/lib/form-state";
import type { DomainOptions } from "@/lib/matching/options";

function CheckYourEmail({ email, localOutbox, purpose }: { email: string; localOutbox: boolean; purpose: "join" | "signin" }) {
  return (
    <div className="card card-pad text-center" role="status">
      <div className="bg-accent-soft text-accent mx-auto flex size-12 items-center justify-center rounded-full text-xl">✉</div>
      <h2 className="display mt-4 text-2xl">Check your inbox</h2>
      <p className="text-muted mx-auto mt-2 max-w-md leading-relaxed">
        {purpose === "join" ? "We've sent a confirmation link to " : "If there's an account for "}
        <strong className="text-ink">{email}</strong>
        {purpose === "join" ? ". Click it to finish joining." : ", a sign-in link is on its way."} It can take a minute; check spam if it doesn&apos;t show up.
      </p>
      {localOutbox && (
        <p className="notice notice-warn mx-auto mt-5 max-w-md text-left">
          Running locally without an email provider: the message is in the{" "}
          <Link href="/dev/emails" className="link">
            development outbox
          </Link>
          .
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Join                                                                */
/* ------------------------------------------------------------------ */

export function JoinForm({ options }: { options: DomainOptions }) {
  const params = useSearchParams();
  const next = params.get("next") ?? undefined;
  const asking = params.get("intent") === "ask";

  const [values, setValues] = useState<ProfileValues>({ ...EMPTY_PROFILE, canHelp: !asking });
  const [email, setEmail] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const patch = (change: Partial<ProfileValues>) => setValues((current) => ({ ...current, ...change }));

  const { state, pending, submit } = useSubmit((payload: unknown) => joinAction(payload, next));
  useScrollToError(state);
  const errors = state.errors ?? {};

  if (state.ok) {
    return <CheckYourEmail email={String(state.data?.email ?? email)} localOutbox={state.data?.localOutbox === true} purpose="join" />;
  }

  return (
    <form
      noValidate
      className="space-y-10"
      onSubmit={(event) => {
        event.preventDefault();
        submit({ ...toProfilePayload(values), email, acceptTerms });
      }}
    >
      <FormMessage state={state} />

      <section className="space-y-5">
        <h2 className="display text-2xl">About you</h2>
        <Field label="Email" hint="We send a link to confirm it. No password to remember." error={errors.email}>
          {(props) => (
            <input {...props} className="input" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          )}
        </Field>
        <IdentityFields values={values} patch={patch} errors={errors} autoDetectTimezone />
      </section>

      <section className="space-y-5">
        <div>
          <h2 className="display text-2xl">How you&apos;d like to take part</h2>
          <p className="text-muted mt-1">Everyone can ask for help. Offering it is optional, and you can change this any time.</p>
        </div>
        <ParticipationFields values={values} patch={patch} />
      </section>

      {values.canHelp && (
        <>
          <section className="space-y-5">
            <div>
              <h2 className="display text-2xl">What you know</h2>
              <p className="text-muted mt-1">
                This is what we match on. The more concrete you are, the more often the requests we send you will be ones you can actually solve.
              </p>
            </div>
            <ExpertiseEditor values={values} patch={patch} errors={errors} options={options} />
          </section>

          <section className="space-y-5">
            <h2 className="display text-2xl">Your time</h2>
            <AvailabilityFields values={values} patch={patch} errors={errors} />
          </section>
        </>
      )}

      <section className="space-y-5">
        <div>
          <h2 className="display text-2xl">Where people can see your work</h2>
          <p className="text-muted mt-1">Optional, but it helps the other person trust who they&apos;re talking to.</p>
        </div>
        <LinkFields values={values} patch={patch} errors={errors} />
      </section>

      <section className="border-line space-y-4 border-t pt-6">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            className="accent-accent mt-1 size-4"
            checked={acceptTerms}
            aria-invalid={errors.acceptTerms ? true : undefined}
            onChange={(e) => setAcceptTerms(e.target.checked)}
          />
          <span className="text-body text-sm leading-relaxed">
            I&apos;ll treat people here with respect and I agree to the{" "}
            <Link href="/code-of-conduct" target="_blank" className="link">
              code of conduct
            </Link>
            ,{" "}
            <Link href="/terms" target="_blank" className="link">
              terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" target="_blank" className="link">
              privacy notice
            </Link>
            .
          </span>
        </label>
        {errors.acceptTerms && <p className="field-error">{errors.acceptTerms}</p>}
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" className="btn btn-primary btn-lg" disabled={pending} aria-busy={pending}>
            {pending ? "Joining…" : "Join the network"}
          </button>
          <p className="text-muted text-sm">
            Already a member?{" "}
            <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="link">
              Sign in
            </Link>
          </p>
        </div>
      </section>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Sign in                                                             */
/* ------------------------------------------------------------------ */

const LOGIN_ERRORS: Record<string, string> = {
  expired: "That link has expired or was already used. Enter your email and we'll send a fresh one.",
  unavailable: "We couldn't sign you in just now. Please try again.",
};

export function LoginForm() {
  const params = useSearchParams();
  const next = params.get("next") ?? "";
  const linkError = LOGIN_ERRORS[params.get("error") ?? ""];
  const [state, action] = useActionState<FormState, FormData>(signInAction, {});

  if (state.ok) {
    return <CheckYourEmail email={String(state.data?.email ?? "")} localOutbox={state.data?.localOutbox === true} purpose="signin" />;
  }

  return (
    <form action={action} className="card card-pad space-y-5">
      {linkError && !state.message && <p className="notice notice-warn">{linkError}</p>}
      <FormMessage state={state} />
      <input type="hidden" name="next" value={next} />
      <Field label="Email" hint="We'll email you a link that signs you in. It works once and expires in 20 minutes." error={state.errors?.email}>
        {(props) => <input {...props} name="email" className="input" type="email" autoComplete="email" inputMode="email" required />}
      </Field>
      <div className="flex flex-wrap items-center gap-4">
        <SubmitButton pendingLabel="Sending…">Email me a sign-in link</SubmitButton>
        <p className="text-muted text-sm">
          New here?{" "}
          <Link href={next ? `/join?next=${encodeURIComponent(next)}` : "/join"} className="link">
            Join the network
          </Link>
        </p>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Verify                                                              */
/* ------------------------------------------------------------------ */

/**
 * The emailed link lands here. The token is exchanged with a POST, never on
 * page load: mail scanners open links (some even run the page's JavaScript),
 * and a link that signed in on GET would be used up before the person saw it.
 * We submit on the first sign of a human (a pointer move, a key, a touch), so
 * for a real visitor it still feels automatic.
 */
export function VerifyForm() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!token) return;
    const events = ["pointermove", "pointerdown", "keydown", "touchstart"] as const;
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      formRef.current?.requestSubmit();
    };
    for (const name of events) window.addEventListener(name, go, { once: true, passive: true });
    return () => {
      for (const name of events) window.removeEventListener(name, go);
    };
  }, [token]);

  if (!token) {
    return (
      <div className="card card-pad text-center">
        <h1 className="display text-2xl">This link is incomplete</h1>
        <p className="text-muted mt-2">Copy the whole link from the email, or ask for a new one.</p>
        <Link href="/login" className="btn btn-primary mt-5">
          Send me a new link
        </Link>
      </div>
    );
  }

  return (
    <form ref={formRef} action={verifyAction} className="card card-pad text-center">
      <input type="hidden" name="token" value={token} />
      <h1 className="display text-2xl">You&apos;re almost in</h1>
      <p className="text-muted mt-2">Confirm it&apos;s you to finish signing in.</p>
      <div className="mt-5 flex justify-center">
        <SubmitButton className="btn btn-primary btn-lg" pendingLabel="Signing in…">
          Continue
        </SubmitButton>
      </div>
    </form>
  );
}
