"use client";

import type { DomainOptions } from "@/lib/matching/options";
import { Field, Toggle } from "@/components/form";
import { DomainSelect, TagInput, TimezoneSelect } from "@/components/inputs";

export interface ExpertiseValues {
  domain: string;
  title: string;
  skills: string[];
  years: string;
  description: string;
  proof: string;
}

export interface ProfileValues {
  name: string;
  timezone: string;
  headline: string;
  bio: string;
  linkedinUrl: string;
  githubUrl: string;
  websiteUrl: string;
  schedulingUrl: string;
  meetingUrl: string;
  canHelp: boolean;
  openToMentoring: boolean;
  listedInDirectory: boolean;
  weeklyCapacity: number;
  expertise: ExpertiseValues[];
}

export const EMPTY_EXPERTISE: ExpertiseValues = { domain: "", title: "", skills: [], years: "", description: "", proof: "" };

export const EMPTY_PROFILE: ProfileValues = {
  name: "",
  timezone: "UTC",
  headline: "",
  bio: "",
  linkedinUrl: "",
  githubUrl: "",
  websiteUrl: "",
  schedulingUrl: "",
  meetingUrl: "",
  canHelp: true,
  openToMentoring: false,
  listedInDirectory: false,
  weeklyCapacity: 2,
  expertise: [{ ...EMPTY_EXPERTISE }],
};

type Errors = Record<string, string>;
type Patch = (patch: Partial<ProfileValues>) => void;

export function IdentityFields({
  values,
  patch,
  errors,
  autoDetectTimezone,
}: {
  values: ProfileValues;
  patch: Patch;
  errors: Errors;
  autoDetectTimezone?: boolean;
}) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Your name" error={errors.name}>
        {(props) => <input {...props} className="input" autoComplete="name" value={values.name} onChange={(e) => patch({ name: e.target.value })} />}
      </Field>
      <Field label="Time zone" hint="So we can show call times correctly and favour people whose day overlaps yours." error={errors.timezone}>
        {(props) => <TimezoneSelect id={props.id} value={values.timezone} onChange={(timezone) => patch({ timezone })} autoDetect={autoDetectTimezone} />}
      </Field>
      <Field
        label="What you do, in a line"
        optional={!values.canHelp}
        hint="For example “Investment banking associate, M&A” or “Founder building a booking app”."
        error={errors.headline}
        className="sm:col-span-2"
      >
        {(props) => <input {...props} className="input" maxLength={140} value={values.headline} onChange={(e) => patch({ headline: e.target.value })} />}
      </Field>
    </div>
  );
}

export function ParticipationFields({ values, patch }: { values: ProfileValues; patch: Patch }) {
  return (
    <div className="grid gap-3">
      <Toggle
        checked={values.canHelp}
        onChange={(canHelp) => patch({ canHelp, expertise: canHelp && values.expertise.length === 0 ? [{ ...EMPTY_EXPERTISE }] : values.expertise })}
        label="I can help others"
        description="We'll email you when someone is stuck on something you know well. You choose how often, and you can always pass."
      />
      {values.canHelp && (
        <>
          <Toggle
            checked={values.openToMentoring}
            onChange={(openToMentoring) => patch({ openToMentoring })}
            label="I'm open to ongoing mentorship"
            description="Some people want a guide over weeks, not one call. Tick this to be considered for those."
          />
          <Toggle
            checked={values.listedInDirectory}
            onChange={(listedInDirectory) => patch({ listedInDirectory })}
            label="List me in the public expert directory"
            description="Shows your name, headline, fields and links. Never your email address."
          />
        </>
      )}
    </div>
  );
}

export function ExpertiseEditor({ values, patch, errors, options }: { values: ProfileValues; patch: Patch; errors: Errors; options: DomainOptions }) {
  const update = (index: number, change: Partial<ExpertiseValues>) => {
    patch({ expertise: values.expertise.map((entry, i) => (i === index ? { ...entry, ...change } : entry)) });
  };

  return (
    <div className="space-y-4">
      {errors.expertise && (
        <p role="alert" className="notice notice-danger">
          {errors.expertise}
        </p>
      )}
      {values.expertise.map((entry, index) => {
        const error = (field: string) => errors[`expertise.${index}.${field}`];
        return (
          <div key={index} role="group" aria-label={`Area of expertise ${index + 1}`} className="border-line bg-surface rounded-(--radius-card) border p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-ink text-sm font-semibold">Area {index + 1}</h3>
              {values.expertise.length > 1 && (
                <button
                  type="button"
                  className="text-muted hover:text-danger text-sm"
                  onClick={() => patch({ expertise: values.expertise.filter((_, i) => i !== index) })}
                >
                  Remove
                </button>
              )}
            </div>
            <div className="grid gap-5 sm:grid-cols-3">
              <Field label="Field" error={error("domain")} className="sm:col-span-2">
                {(props) => (
                  <DomainSelect
                    id={props.id}
                    value={entry.domain}
                    onChange={(domain) => update(index, { domain })}
                    options={options}
                    invalid={Boolean(error("domain"))}
                  />
                )}
              </Field>
              <Field label="Years doing it" error={error("years")}>
                {(props) => (
                  <input
                    {...props}
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={60}
                    value={entry.years}
                    onChange={(e) => update(index, { years: e.target.value })}
                  />
                )}
              </Field>
              <Field
                label="What can people come to you for?"
                hint="One line, the way you'd say it to a colleague: “LBO and three-statement models that survive diligence”."
                error={error("title")}
                className="sm:col-span-3"
              >
                {(props) => (
                  <input {...props} className="input" maxLength={140} value={entry.title} onChange={(e) => update(index, { title: e.target.value })} />
                )}
              </Field>
              <Field
                label="Skills and tools"
                hint="These drive matching more than anything else. Be specific."
                error={error("skills")}
                className="sm:col-span-3"
              >
                {(props) => (
                  <TagInput
                    id={props.id}
                    value={entry.skills}
                    onChange={(skills) => update(index, { skills })}
                    suggestions={options.suggestedSkills[entry.domain] ?? []}
                    invalid={Boolean(error("skills"))}
                  />
                )}
              </Field>
              <Field
                label="The kind of problem you're good at untangling"
                optional
                hint="A few sentences. We match the words here against what people say they're stuck on."
                error={error("description")}
                className="sm:col-span-3"
              >
                {(props) => (
                  <textarea
                    {...props}
                    className="input"
                    rows={3}
                    maxLength={1500}
                    value={entry.description}
                    onChange={(e) => update(index, { description: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Track record" optional hint="Where you've done this: roles, companies, projects." error={error("proof")} className="sm:col-span-3">
                {(props) => (
                  <input {...props} className="input" maxLength={600} value={entry.proof} onChange={(e) => update(index, { proof: e.target.value })} />
                )}
              </Field>
            </div>
          </div>
        );
      })}
      {values.expertise.length < 6 && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => patch({ expertise: [...values.expertise, { ...EMPTY_EXPERTISE }] })}>
          + Add another area
        </button>
      )}
    </div>
  );
}

export function AvailabilityFields({ values, patch, errors }: { values: ProfileValues; patch: Patch; errors: Errors }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Introductions per week, at most" hint="We never send more than this. Most people pick 1 or 2." error={errors.weeklyCapacity}>
        {(props) => (
          <select {...props} className="input" value={values.weeklyCapacity} onChange={(e) => patch({ weeklyCapacity: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5, 7, 10].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Booking link" optional hint="Calendly, Cal.com or similar. If you add one, saying yes takes a single click." error={errors.schedulingUrl}>
        {(props) => (
          <input
            {...props}
            className="input"
            inputMode="url"
            placeholder="cal.com/you/30min"
            value={values.schedulingUrl}
            onChange={(e) => patch({ schedulingUrl: e.target.value })}
          />
        )}
      </Field>
      <Field
        label="Your video room"
        optional
        hint="A standing Zoom or Meet link. Otherwise we create a private room for each call."
        error={errors.meetingUrl}
        className="sm:col-span-2"
      >
        {(props) => (
          <input
            {...props}
            className="input"
            inputMode="url"
            placeholder="meet.google.com/abc-defg-hij"
            value={values.meetingUrl}
            onChange={(e) => patch({ meetingUrl: e.target.value })}
          />
        )}
      </Field>
    </div>
  );
}

export function LinkFields({ values, patch, errors }: { values: ProfileValues; patch: Patch; errors: Errors }) {
  return (
    <div className="grid gap-5 sm:grid-cols-3">
      <Field label="LinkedIn" optional error={errors.linkedinUrl}>
        {(props) => (
          <input
            {...props}
            className="input"
            inputMode="url"
            placeholder="linkedin.com/in/you"
            value={values.linkedinUrl}
            onChange={(e) => patch({ linkedinUrl: e.target.value })}
          />
        )}
      </Field>
      <Field label="GitHub" optional error={errors.githubUrl}>
        {(props) => (
          <input
            {...props}
            className="input"
            inputMode="url"
            placeholder="github.com/you"
            value={values.githubUrl}
            onChange={(e) => patch({ githubUrl: e.target.value })}
          />
        )}
      </Field>
      <Field label="Website" optional error={errors.websiteUrl}>
        {(props) => (
          <input
            {...props}
            className="input"
            inputMode="url"
            placeholder="you.com"
            value={values.websiteUrl}
            onChange={(e) => patch({ websiteUrl: e.target.value })}
          />
        )}
      </Field>
    </div>
  );
}

/** Shape the form state into what the server schema expects. */
export function toProfilePayload(values: ProfileValues) {
  return {
    ...values,
    expertise: values.canHelp ? values.expertise.map((entry) => ({ ...entry, years: entry.years === "" ? 0 : Number(entry.years) })) : [],
  };
}
