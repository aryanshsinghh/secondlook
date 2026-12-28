"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { adminAction } from "@/app/actions/admin";
import { deleteAccountAction, updateEmailPrefsAction, updateProfileAction } from "@/app/actions/profile";
import { reportRequestAction } from "@/app/actions/requests";
import { Field, FormMessage, SubmitButton, useScrollToError, useSubmit } from "@/components/form";
import {
  AvailabilityFields,
  ExpertiseEditor,
  IdentityFields,
  LinkFields,
  ParticipationFields,
  toProfilePayload,
  type ProfileValues,
} from "@/components/profile-fields";
import type { FormState } from "@/lib/form-state";
import type { DomainOptions } from "@/lib/matching/options";

/* ------------------------------------------------------------------ */
/* Profile                                                             */
/* ------------------------------------------------------------------ */

export function ProfileForm({ initial, options }: { initial: ProfileValues; options: DomainOptions }) {
  const [values, setValues] = useState<ProfileValues>(initial);
  const patch = (change: Partial<ProfileValues>) => setValues((current) => ({ ...current, ...change }));
  const { state, pending, submit } = useSubmit(updateProfileAction);
  useScrollToError(state);
  const errors = state.errors ?? {};

  return (
    <form
      noValidate
      className="space-y-10"
      onSubmit={(event) => {
        event.preventDefault();
        submit(toProfilePayload(values));
      }}
    >
      <FormMessage state={state} />

      <section className="space-y-5">
        <h2 className="display text-2xl">About you</h2>
        <IdentityFields values={values} patch={patch} errors={errors} />
        <Field label="A little more about you" optional hint="Shown to people you're introduced to." error={errors.bio}>
          {(props) => <textarea {...props} className="input" rows={3} maxLength={1500} value={values.bio} onChange={(e) => patch({ bio: e.target.value })} />}
        </Field>
      </section>

      <section className="space-y-5">
        <h2 className="display text-2xl">How you take part</h2>
        <ParticipationFields values={values} patch={patch} />
      </section>

      {values.canHelp && (
        <>
          <section className="space-y-5">
            <h2 className="display text-2xl">What you know</h2>
            <ExpertiseEditor values={values} patch={patch} errors={errors} options={options} />
          </section>
          <section className="space-y-5">
            <h2 className="display text-2xl">Your time</h2>
            <AvailabilityFields values={values} patch={patch} errors={errors} />
          </section>
        </>
      )}

      <section className="space-y-5">
        <h2 className="display text-2xl">Links</h2>
        <LinkFields values={values} patch={patch} errors={errors} />
      </section>

      <div className="border-line flex items-center gap-4 border-t pt-6">
        <button type="submit" className="btn btn-primary btn-lg" disabled={pending} aria-busy={pending}>
          {pending ? "Saving…" : "Save profile"}
        </button>
        {state.ok && <span className="text-accent text-sm font-medium">Saved</span>}
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Email preferences                                                   */
/* ------------------------------------------------------------------ */

export function EmailPrefsForm({
  initial,
  link,
}: {
  initial: { intros: boolean; digest: boolean; reminders: boolean; all: boolean };
  link: { u?: string; k?: string };
}) {
  const [state, action] = useActionState<FormState, FormData>(updateEmailPrefsAction, {});
  const [all, setAll] = useState(initial.all);

  const rows = [
    {
      name: "intros",
      label: "Introductions",
      description: "When someone is stuck on something you know well. The reason this network exists.",
      checked: initial.intros,
    },
    { name: "digest", label: "Weekly digest", description: "Open requests that fit your expertise and haven't found anyone yet.", checked: initial.digest },
    { name: "reminders", label: "Reminders", description: "A nudge before a call, or when an introduction is waiting on you.", checked: initial.reminders },
  ];

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="u" value={link.u ?? ""} />
      <input type="hidden" name="k" value={link.k ?? ""} />
      <FormMessage state={state} />
      {/* Not `disabled`: disabled boxes aren't submitted, which would silently clear the saved choices. */}
      <fieldset className={`space-y-3 transition-opacity ${all ? "opacity-50" : ""}`}>
        <legend className="sr-only">Emails you receive</legend>
        {rows.map((row) => (
          <label key={row.name} className="border-line bg-surface flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3">
            <input type="checkbox" name={row.name} defaultChecked={row.checked} className="accent-accent mt-1 size-4" />
            <span>
              <span className="text-ink block text-sm font-medium">{row.label}</span>
              <span className="text-muted mt-0.5 block text-[13px] leading-snug">{row.description}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="flex cursor-pointer items-start gap-3 px-4">
        <input type="checkbox" name="all" checked={all} onChange={(e) => setAll(e.target.checked)} className="accent-accent mt-1 size-4" />
        <span>
          <span className="text-ink block text-sm font-medium">Unsubscribe from everything optional</span>
          <span className="text-muted mt-0.5 block text-[13px] leading-snug">
            You&apos;ll still get sign-in links and messages about calls you&apos;ve agreed to. Those can&apos;t be switched off.
          </span>
        </span>
      </label>
      <SubmitButton pendingLabel="Saving…">Save preferences</SubmitButton>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Account deletion, reports, admin                                    */
/* ------------------------------------------------------------------ */

export function DeleteAccountForm() {
  const [state, action] = useActionState<FormState, FormData>(deleteAccountAction, {});
  return (
    <details>
      <summary className="text-danger cursor-pointer list-none text-sm font-medium underline-offset-4 hover:underline">Delete my account</summary>
      <form action={action} className="border-danger/25 mt-3 space-y-3 rounded-xl border p-4">
        <FormMessage state={state} />
        <p className="text-body text-sm leading-relaxed">
          This permanently removes your profile, your requests and their files, your introductions and the feedback attached to them. It can&apos;t be undone.
        </p>
        <Field label="Type “delete” to confirm" error={state.errors?.confirm}>
          {(props) => <input {...props} name="confirm" className="input max-w-xs" autoComplete="off" />}
        </Field>
        <SubmitButton className="btn btn-danger" pendingLabel="Deleting…">
          Delete everything
        </SubmitButton>
      </form>
    </details>
  );
}

export function ReportForm({ requestId }: { requestId: string }) {
  const [state, action] = useActionState<FormState, FormData>(reportRequestAction, {});
  if (state.ok) return <p className="text-muted text-sm">{state.message}</p>;
  return (
    <details>
      <summary className="text-faint hover:text-danger cursor-pointer list-none text-sm underline-offset-4 hover:underline">Report this request</summary>
      <form action={action} className="border-line mt-3 space-y-3 rounded-xl border p-4">
        <input type="hidden" name="requestId" value={requestId} />
        <FormMessage state={state} />
        <Field label="What's wrong with it?" hint="Spam, a sales pitch, something abusive, or someone's private data." error={state.errors?.reason}>
          {(props) => <textarea {...props} name="reason" className="input" rows={3} maxLength={2000} />}
        </Field>
        <SubmitButton className="btn btn-secondary" pendingLabel="Sending…">
          Send report
        </SubmitButton>
      </form>
    </details>
  );
}

export function AdminButton({
  op,
  id = "",
  label,
  tone = "secondary",
  confirm,
}: {
  op: string;
  id?: string;
  label: string;
  tone?: "secondary" | "danger" | "primary";
  confirm?: string;
}) {
  const [state, action] = useActionState<FormState, FormData>(adminAction, {});
  return (
    <form
      action={action}
      className="inline-flex items-center gap-2"
      onSubmit={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="id" value={id} />
      <SubmitButton className={`btn btn-sm btn-${tone}`} pendingLabel="…">
        {label}
      </SubmitButton>
      {state.message && (
        <span role="status" className={`text-xs ${state.ok ? "text-accent" : "text-danger"}`}>
          {state.message}
        </span>
      )}
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Live status                                                         */
/* ------------------------------------------------------------------ */

/** Re-fetches the page a few times while background work (matching) finishes. */
export function AutoRefresh({ everyMs = 2500, times = 12 }: { everyMs?: number; times?: number }) {
  const router = useRouter();
  useEffect(() => {
    let count = 0;
    const timer = setInterval(() => {
      count += 1;
      router.refresh();
      if (count >= times) clearInterval(timer);
    }, everyMs);
    return () => clearInterval(timer);
  }, [router, everyMs, times]);
  return null;
}
