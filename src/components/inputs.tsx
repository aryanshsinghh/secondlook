"use client";

import { useEffect, useId, useState, type KeyboardEvent } from "react";
import type { DomainOptions } from "@/lib/matching/options";
import { canonicalTimeZone } from "@/lib/time";

/* ------------------------------------------------------------------ */
/* Skills                                                              */
/* ------------------------------------------------------------------ */

export function TagInput({
  id,
  value,
  onChange,
  suggestions = [],
  max = 15,
  placeholder = "Type a skill and press Enter",
  invalid,
}: {
  id?: string;
  value: string[];
  onChange: (next: string[]) => void;
  suggestions?: string[];
  max?: number;
  placeholder?: string;
  invalid?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const full = value.length >= max;

  const add = (raw: string) => {
    const parts = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const seen = new Set(value.map((v) => v.toLowerCase()));
    const next = [...value];
    for (const part of parts) {
      if (next.length >= max) break;
      if (seen.has(part.toLowerCase())) continue;
      seen.add(part.toLowerCase());
      next.push(part.slice(0, 40));
    }
    onChange(next);
    setDraft("");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      add(draft);
    } else if (event.key === "Backspace" && draft === "" && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  };

  const remaining = suggestions.filter((s) => !value.some((v) => v.toLowerCase() === s.toLowerCase())).slice(0, 8);

  return (
    <div>
      <div
        className={`bg-surface focus-within:border-accent focus-within:ring-accent/15 mt-1.5 flex flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1.5 focus-within:ring-4 ${invalid ? "border-danger" : "border-line-strong"}`}
      >
        {value.map((tag) => (
          <span key={tag} className="chip chip-accent py-1">
            {tag}
            <button
              type="button"
              className="hover:text-danger -mr-1 rounded-full px-1 text-sm leading-none"
              aria-label={`Remove ${tag}`}
              onClick={() => onChange(value.filter((v) => v !== tag))}
            >
              ×
            </button>
          </span>
        ))}
        <input
          id={id}
          className="text-ink placeholder:text-faint min-w-36 flex-1 bg-transparent px-1 py-1 text-[15px] outline-none"
          value={draft}
          disabled={full}
          placeholder={full ? `Up to ${max}` : value.length === 0 ? placeholder : ""}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => add(draft)}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (text.includes(",")) {
              e.preventDefault();
              add(text);
            }
          }}
        />
      </div>
      {remaining.length > 0 && !full && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-faint text-xs">Suggestions:</span>
          {remaining.map((s) => (
            <button key={s} type="button" className="chip hover:border-accent-line hover:bg-accent-soft cursor-pointer" onClick={() => add(s)}>
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Fields of expertise                                                 */
/* ------------------------------------------------------------------ */

export function DomainSelect({
  id,
  value,
  onChange,
  options,
  invalid,
}: {
  id?: string;
  value: string;
  onChange: (slug: string) => void;
  options: DomainOptions;
  invalid?: boolean;
}) {
  return (
    <select id={id} className="input" value={value} aria-invalid={invalid || undefined} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose a field…</option>
      {options.groups.map((group) => (
        <optgroup key={group.label} label={group.label}>
          {group.domains.map((d) => (
            <option key={d.slug} value={d.slug}>
              {d.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/** Pick a few fields (requests can span up to three). */
export function DomainMultiPicker({
  value,
  onChange,
  options,
  max = 3,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  options: DomainOptions;
  max?: number;
}) {
  const id = useId();
  const all = options.groups.flatMap((g) => g.domains);
  const labelOf = (slug: string) => all.find((d) => d.slug === slug)?.label ?? slug;
  return (
    <div>
      {value.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {value.map((slug) => (
            <span key={slug} className="chip chip-accent py-1">
              {labelOf(slug)}
              <button
                type="button"
                className="hover:text-danger -mr-1 rounded-full px-1 text-sm leading-none"
                aria-label={`Remove ${labelOf(slug)}`}
                onClick={() => onChange(value.filter((v) => v !== slug))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {value.length < max && (
        <select
          id={id}
          aria-label="Add a field"
          className="input"
          value=""
          onChange={(e) => {
            if (e.target.value && !value.includes(e.target.value)) onChange([...value, e.target.value]);
          }}
        >
          <option value="">{value.length === 0 ? "Choose a field…" : "Add another field…"}</option>
          {options.groups.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.domains
                .filter((d) => !value.includes(d.slug))
                .map((d) => (
                  <option key={d.slug} value={d.slug}>
                    {d.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Time zones                                                          */
/* ------------------------------------------------------------------ */

function browserTimeZone(): string {
  try {
    return canonicalTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  } catch {
    return "UTC";
  }
}

/** Select of IANA zones. With `autoDetect`, an untouched field adopts the browser's zone on mount. */
export function TimezoneSelect({ id, value, onChange, autoDetect }: { id?: string; value: string; onChange: (tz: string) => void; autoDetect?: boolean }) {
  const [zones, setZones] = useState<string[]>([]);

  useEffect(() => {
    let list: string[] = [];
    try {
      list = [...new Set(["UTC", ...Intl.supportedValuesOf("timeZone").map(canonicalTimeZone)])].sort((a, b) =>
        a === "UTC" ? -1 : b === "UTC" ? 1 : a.localeCompare(b),
      );
    } catch {
      list = [];
    }
    // Browser capabilities are only known after mount; this cannot be derived during render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setZones(list);
    if (autoDetect) onChange(browserTimeZone());
    // Run once: detection must not fight a choice the person makes afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const options = zones.includes(value) || !value ? zones : [value, ...zones];
  return (
    <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.length === 0 && <option value={value}>{value}</option>}
      {options.map((zone) => (
        <option key={zone} value={zone}>
          {zone.replaceAll("_", " ")}
        </option>
      ))}
    </select>
  );
}

/* ------------------------------------------------------------------ */
/* Times                                                               */
/* ------------------------------------------------------------------ */

/**
 * Renders an instant in the viewer's own time zone. The server renders it in
 * the zone saved on their profile (`fallback`); the browser then corrects it,
 * which matters when someone is travelling.
 */
export function LocalTime({ iso, fallback, dateOnly }: { iso: string; fallback: string; dateOnly?: boolean }) {
  const [text, setText] = useState(fallback);
  useEffect(() => {
    const options: Intl.DateTimeFormatOptions = dateOnly
      ? { weekday: "short", month: "short", day: "numeric" }
      : { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" };
    // The browser's zone is only known after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText(new Intl.DateTimeFormat(undefined, options).format(new Date(iso)));
  }, [iso, dateOnly]);
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  );
}

/** datetime-local value ("2026-03-14T15:30") → ISO instant, read in the browser's zone. */
export function localInputToIso(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Up to three datetime-local inputs. Values are local wall-clock strings. */
export function SlotInputs({ value, onChange, error }: { value: string[]; onChange: (next: string[]) => void; error?: string }) {
  const [min, setMin] = useState<string | undefined>(undefined);
  const [zone, setZone] = useState("");
  const baseId = useId();

  useEffect(() => {
    const soon = new Date(Date.now() + 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    // "Now" and the browser's zone are only known after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMin(`${soon.getFullYear()}-${pad(soon.getMonth() + 1)}-${pad(soon.getDate())}T${pad(soon.getHours())}:${pad(soon.getMinutes())}`);
    setZone(browserTimeZone().replaceAll("_", " "));
  }, []);

  const set = (index: number, next: string) => {
    const copy = [...value];
    copy[index] = next;
    onChange(copy);
  };

  return (
    <div>
      <div className="grid gap-2 sm:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div key={index}>
            <label htmlFor={`${baseId}-${index}`} className="sr-only">
              Time option {index + 1}
            </label>
            <input
              id={`${baseId}-${index}`}
              type="datetime-local"
              className="input"
              min={min}
              step={900}
              value={value[index] ?? ""}
              aria-invalid={error && index === 0 ? true : undefined}
              onChange={(e) => set(index, e.target.value)}
            />
          </div>
        ))}
      </div>
      {error ? (
        <p className="field-error">{error}</p>
      ) : (
        <p className="hint">Offer one to three times{zone ? `, in your time zone (${zone})` : ""}. We convert them for the other person.</p>
      )}
    </div>
  );
}
