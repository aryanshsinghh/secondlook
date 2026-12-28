"use client";

import { useActionState, useState } from "react";
import {
  acceptIntroAction,
  cancelIntroAction,
  completeIntroAction,
  confirmSlotAction,
  declineIntroAction,
  feedbackAction,
  proposeSlotsAction,
  volunteerAction,
} from "@/app/actions/intros";
import { Field, FormMessage, SubmitButton, useSubmit } from "@/components/form";
import { LocalTime, SlotInputs, localInputToIso } from "@/components/inputs";
import type { FormState } from "@/lib/form-state";

/** Identifies the intro and carries the one-click capability from the email link, if any. */
export interface IntroLink {
  introId: string;
  k?: string | null;
}

function Hidden({ link }: { link: IntroLink }) {
  return (
    <>
      <input type="hidden" name="introId" value={link.introId} />
      <input type="hidden" name="k" value={link.k ?? ""} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* "I can help"                                                        */
/* ------------------------------------------------------------------ */

type RespondTarget = { type: "intro"; link: IntroLink } | { type: "volunteer"; requestId: string; u?: string | null; k?: string | null };

export function RespondForm({
  target,
  requesterName,
  savedSchedulingUrl,
  submitLabel = "I can help",
}: {
  target: RespondTarget;
  requesterName: string;
  savedSchedulingUrl: string | null;
  submitLabel?: string;
}) {
  const [mode, setMode] = useState<"slots" | "link">(savedSchedulingUrl ? "link" : "slots");
  const [slots, setSlots] = useState<string[]>([]);
  const [schedulingUrl, setSchedulingUrl] = useState(savedSchedulingUrl ?? "");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [note, setNote] = useState("");
  const [slotError, setSlotError] = useState<string | undefined>();

  const { state, pending, submit } = useSubmit((input: unknown) =>
    target.type === "intro" ? acceptIntroAction(target.link, input) : volunteerAction({ requestId: target.requestId, u: target.u, k: target.k }, input),
  );
  const errors = state.errors ?? {};

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        setSlotError(undefined);
        const iso = slots.map(localInputToIso).filter((s): s is string => Boolean(s));
        if (mode === "slots" && iso.length === 0) {
          setSlotError("Offer at least one time, or switch to your booking link.");
          return;
        }
        submit({ mode, slots: mode === "slots" ? iso : [], schedulingUrl: mode === "link" ? schedulingUrl : "", durationMinutes, note });
      }}
    >
      <FormMessage state={state} />

      <div>
        <span className="label">How should {requesterName} book time with you?</span>
        <div className="border-line-strong bg-sunken mt-1.5 inline-flex rounded-full border p-0.5 text-sm" role="tablist">
          {(
            [
              ["slots", "I'll offer times"],
              ["link", "Use my booking link"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              className={`rounded-full px-3.5 py-1.5 font-medium transition-colors ${mode === value ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
              onClick={() => setMode(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode === "slots" ? (
        <SlotInputs value={slots} onChange={setSlots} error={slotError ?? errors.slots} />
      ) : (
        <Field label="Booking link" hint="Calendly, Cal.com, SavvyCal… They'll pick a time there." error={errors.schedulingUrl}>
          {(props) => (
            <input
              {...props}
              className="input"
              inputMode="url"
              placeholder="cal.com/you/30min"
              value={schedulingUrl}
              onChange={(e) => setSchedulingUrl(e.target.value)}
            />
          )}
        </Field>
      )}

      <div className="grid gap-5 sm:grid-cols-3">
        {mode === "slots" && (
          <Field label="Length" error={errors.durationMinutes}>
            {(props) => (
              <select {...props} className="input" value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))}>
                {[20, 30, 45, 60].map((n) => (
                  <option key={n} value={n}>
                    {n} minutes
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field
          label={`A note for ${requesterName}`}
          optional
          hint="A first thought, or what to have ready."
          error={errors.note}
          className={mode === "slots" ? "sm:col-span-2" : "sm:col-span-3"}
        >
          {(props) => <textarea {...props} className="input min-h-0" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </div>

      <button type="submit" className="btn btn-primary btn-lg" disabled={pending} aria-busy={pending}>
        {pending ? "Sending…" : submitLabel}
      </button>
    </form>
  );
}

export function DeclineForm({ link, defaultOpen }: { link: IntroLink; defaultOpen?: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(declineIntroAction, {});
  return (
    <details className="group" open={defaultOpen}>
      <summary className="text-muted hover:text-ink cursor-pointer list-none text-sm font-medium underline-offset-4 hover:underline">Not this time</summary>
      <form action={action} className="border-line mt-3 space-y-3 rounded-xl border p-4">
        <Hidden link={link} />
        <FormMessage state={state} />
        <p className="text-muted text-sm">No problem. Passing lets us ask someone else right away, and it never counts against you.</p>
        <Field label="Anything we should know?" optional>
          {(props) => (
            <select {...props} name="reason" className="input" defaultValue="">
              <option value="">Prefer not to say</option>
              <option value="No time right now">No time right now</option>
              <option value="Not my area">Not really my area</option>
              <option value="Request is unclear">The request is unclear</option>
              <option value="Something else">Something else</option>
            </select>
          )}
        </Field>
        <SubmitButton className="btn btn-secondary" pendingLabel="Passing…">
          Pass on this one
        </SubmitButton>
      </form>
    </details>
  );
}

/* ------------------------------------------------------------------ */
/* Agreeing on a time                                                  */
/* ------------------------------------------------------------------ */

export interface SlotOption {
  iso: string;
  /** Rendered on the server in the viewer's saved time zone. */
  label: string;
}

export function PickSlotForm({ link, slots, durationMinutes }: { link: IntroLink; slots: SlotOption[]; durationMinutes: number }) {
  const [state, action] = useActionState<FormState, FormData>(confirmSlotAction, {});
  const [selected, setSelected] = useState(slots[0]?.iso ?? "");
  return (
    <form action={action} className="space-y-4">
      <Hidden link={link} />
      <FormMessage state={state} />
      <div role="radiogroup" aria-label="Offered times" className="grid gap-2">
        {slots.map((slot) => (
          <label
            key={slot.iso}
            className={`has-[:focus-visible]:ring-accent flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 transition-colors has-[:focus-visible]:ring-2 ${selected === slot.iso ? "border-accent bg-accent-soft" : "border-line bg-surface hover:bg-sunken"}`}
          >
            <input
              type="radio"
              name="slot"
              value={slot.iso}
              className="accent-accent size-4"
              checked={selected === slot.iso}
              onChange={() => setSelected(slot.iso)}
            />
            <span className="text-ink font-medium">
              <LocalTime iso={slot.iso} fallback={slot.label} />
            </span>
            <span className="text-muted ml-auto text-sm">{durationMinutes} min</span>
          </label>
        ))}
      </div>
      {state.errors?.slot && <p className="field-error">{state.errors.slot}</p>}
      <SubmitButton className="btn btn-primary btn-lg" pendingLabel="Booking…">
        Book this time
      </SubmitButton>
    </form>
  );
}

export function ProposeSlotsForm({ link, summary = "None of these work? Suggest other times" }: { link: IntroLink; summary?: string }) {
  const [slots, setSlots] = useState<string[]>([]);
  const [localError, setLocalError] = useState<string | undefined>();
  const { state, pending, submit } = useSubmit((iso: string[]) => proposeSlotsAction(link, iso));

  return (
    <details className="group">
      <summary className="text-muted hover:text-ink cursor-pointer list-none text-sm font-medium underline-offset-4 hover:underline">{summary}</summary>
      <form
        noValidate
        className="border-line mt-3 space-y-3 rounded-xl border p-4"
        onSubmit={(event) => {
          event.preventDefault();
          const iso = slots.map(localInputToIso).filter((s): s is string => Boolean(s));
          if (iso.length === 0) {
            setLocalError("Offer at least one time.");
            return;
          }
          setLocalError(undefined);
          submit(iso);
        }}
      >
        <FormMessage state={state} />
        <SlotInputs value={slots} onChange={setSlots} error={localError ?? state.errors?.slots} />
        <button type="submit" className="btn btn-secondary" disabled={pending} aria-busy={pending}>
          {pending ? "Sending…" : "Send these times"}
        </button>
      </form>
    </details>
  );
}

export function CancelForm({ link, label = "Cancel", prompt }: { link: IntroLink; label?: string; prompt: string }) {
  const [state, action] = useActionState<FormState, FormData>(cancelIntroAction, {});
  return (
    <details className="group">
      <summary className="text-muted hover:text-danger cursor-pointer list-none text-sm font-medium underline-offset-4 hover:underline">{label}</summary>
      <form action={action} className="border-line mt-3 space-y-3 rounded-xl border p-4">
        <Hidden link={link} />
        <FormMessage state={state} />
        <p className="text-muted text-sm">{prompt}</p>
        <Field label="A short reason" optional hint="We pass this on, so they aren't left guessing.">
          {(props) => <input {...props} name="reason" className="input" maxLength={300} />}
        </Field>
        <SubmitButton className="btn btn-danger" pendingLabel="Cancelling…">
          Yes, cancel
        </SubmitButton>
      </form>
    </details>
  );
}

export function CompleteForm({ link }: { link: IntroLink }) {
  const [state, action] = useActionState<FormState, FormData>(completeIntroAction, {});
  return (
    <form action={action} className="space-y-2">
      <Hidden link={link} />
      <FormMessage state={state} />
      <SubmitButton className="btn btn-secondary" pendingLabel="Saving…">
        We&apos;ve had our call
      </SubmitButton>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Feedback                                                            */
/* ------------------------------------------------------------------ */

export function FeedbackForm({ link, otherName, role }: { link: IntroLink; otherName: string; role: "expert" | "requester" }) {
  const [state, action] = useActionState<FormState, FormData>(feedbackAction, {});
  const [rating, setRating] = useState(0);
  const [happened, setHappened] = useState(true);

  if (state.ok) return <p className="notice notice-info">{state.message}</p>;

  return (
    <form action={action} className="space-y-5">
      <Hidden link={link} />
      <FormMessage state={state} />
      <input type="hidden" name="happened" value={happened ? "yes" : "no"} />

      <div>
        <span className="label">Did the call happen?</span>
        <div className="mt-1.5 flex gap-2">
          {(
            [
              [true, "Yes"],
              [false, "No, it didn't"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={label}
              type="button"
              aria-pressed={happened === value}
              className={`btn btn-sm ${happened === value ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setHappened(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="label" id="rating-label">
          {happened ? (role === "requester" ? `How helpful was ${otherName}?` : `How was working with ${otherName}?`) : "How was the experience overall?"}
        </span>
        <input type="hidden" name="rating" value={rating} />
        <div className="mt-1.5 flex gap-1" role="radiogroup" aria-labelledby="rating-label">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} out of 5`}
              className={`size-10 rounded-lg text-2xl leading-none transition-colors ${n <= rating ? "text-amber" : "text-line-strong hover:text-amber/60"}`}
              onClick={() => setRating(n)}
            >
              ★
            </button>
          ))}
        </div>
        {state.errors?.rating && <p className="field-error">{state.errors.rating}</p>}
      </div>

      <Field
        label={role === "requester" ? "What did you get out of it?" : "Anything to add?"}
        optional
        hint={role === "requester" ? `We share this with ${otherName}. A specific thank-you means a lot.` : `We share this with ${otherName}.`}
        error={state.errors?.comment}
      >
        {(props) => <textarea {...props} name="comment" className="input" rows={3} maxLength={1500} />}
      </Field>

      <SubmitButton pendingLabel="Sending…">Send feedback</SubmitButton>
    </form>
  );
}
