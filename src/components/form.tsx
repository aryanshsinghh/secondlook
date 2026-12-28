"use client";

import { useEffect, useId, useState, useTransition, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/form-state";

/** Small form building blocks shared by every form in the app. */

export function Field({
  label,
  hint,
  error,
  optional,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  /** Receives the id / aria props to spread onto the control. */
  children: (props: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode;
  className?: string;
}) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
        {optional && <span className="text-faint ml-1.5 font-normal">optional</span>}
      </label>
      {children({ id, ...(error ? { "aria-invalid": true as const } : {}), "aria-describedby": describedBy })}
      {hint && !error && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  if (!state.message) return null;
  return (
    <div role={state.ok ? "status" : "alert"} className={`notice ${state.ok ? "notice-info" : "notice-danger"}`}>
      {state.message}
    </div>
  );
}

/** Submit button for `<form action>` forms; disables itself while the action runs. */
export function SubmitButton({ children, className = "btn btn-primary", pendingLabel }: { children: ReactNode; className?: string; pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending}>
      {pending ? (pendingLabel ?? "Working…") : children}
    </button>
  );
}

/** For forms whose values are structured (lists, nested objects): call the action with an object. */
export function useSubmit<T>(action: (values: T) => Promise<FormState>) {
  const [state, setState] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const submit = (values: T) => {
    startTransition(async () => {
      try {
        // A redirecting action navigates away and never yields a state.
        setState((await action(values)) ?? {});
      } catch {
        setState({ message: "We couldn't reach the server. Check your connection and try again." });
      }
    });
  };
  return { state, pending, submit, reset: () => setState({}) };
}

/** After a failed submit, bring the first problem into view. */
export function useScrollToError(state: FormState) {
  useEffect(() => {
    if (state.ok || (!state.message && !state.errors)) return;
    const target = document.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]');
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (target?.matches("input, textarea, select")) target.focus({ preventScroll: true });
  }, [state]);
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition-colors ${checked ? "border-accent-line bg-accent-soft" : "border-line bg-surface hover:bg-sunken"}`}
    >
      <input id={id} type="checkbox" className="accent-accent mt-1 size-4" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="text-ink block text-sm font-medium">{label}</span>
        {description && <span className="text-muted mt-0.5 block text-[13px] leading-snug">{description}</span>}
      </span>
    </label>
  );
}

export function RadioCards<T extends string>({
  name,
  value,
  onChange,
  options,
}: {
  name: string;
  value: T;
  onChange: (next: T) => void;
  options: { value: T; label: string; description: string }[];
}) {
  return (
    <div className="mt-1.5 grid gap-2 sm:grid-cols-3" role="radiogroup">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <label
            key={option.value}
            className={`has-[:focus-visible]:ring-accent cursor-pointer rounded-xl border px-4 py-3 transition-colors has-[:focus-visible]:ring-2 ${selected ? "border-accent bg-accent-soft" : "border-line bg-surface hover:bg-sunken"}`}
          >
            <input type="radio" name={name} className="sr-only" checked={selected} onChange={() => onChange(option.value)} />
            <span className="text-ink block text-sm font-medium">{option.label}</span>
            <span className="text-muted mt-0.5 block text-[13px] leading-snug">{option.description}</span>
          </label>
        );
      })}
    </div>
  );
}
