"use client";

import { useRef, useState } from "react";
import { createRequestAction } from "@/app/actions/requests";
import { Field, FormMessage, RadioCards, useScrollToError, useSubmit } from "@/components/form";
import { DomainMultiPicker, TagInput } from "@/components/inputs";
import type { DomainOptions } from "@/lib/matching/options";

interface UploadedFile {
  id: string;
  filename: string;
  size: number;
}

interface LinkValue {
  label: string;
  url: string;
}

interface RequestValues {
  title: string;
  goal: string;
  aiTool: string;
  aiOutputSummary: string;
  problem: string;
  desiredOutcome: string;
  domains: string[];
  skills: string[];
  kind: "review" | "working_session" | "mentorship";
  urgency: "low" | "normal" | "high";
  visibility: "matched" | "network";
  links: LinkValue[];
}

const INITIAL: RequestValues = {
  title: "",
  goal: "",
  aiTool: "",
  aiOutputSummary: "",
  problem: "",
  desiredOutcome: "",
  domains: [],
  skills: [],
  kind: "review",
  urgency: "normal",
  visibility: "network",
  links: [{ label: "", url: "" }],
};

const AI_TOOLS = ["Claude", "Claude Code", "ChatGPT", "Gemini", "Cursor", "GitHub Copilot", "v0", "Lovable", "Replit", "Perplexity"];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function FileUploader({
  files,
  onChange,
  maxBytes,
  maxFiles = 5,
  error,
}: {
  files: UploadedFile[];
  onChange: (next: UploadedFile[]) => void;
  maxBytes: number;
  maxFiles?: number;
  error?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const upload = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setProblem(null);
    setBusy(true);
    let current = files;
    for (const file of Array.from(list)) {
      if (current.length >= maxFiles) {
        setProblem(`You can attach up to ${maxFiles} files.`);
        break;
      }
      if (file.size > maxBytes) {
        setProblem(`${file.name} is larger than ${formatBytes(maxBytes)}. Share a link to it instead.`);
        continue;
      }
      try {
        const body = new FormData();
        body.append("file", file);
        const response = await fetch("/api/uploads", { method: "POST", body });
        const json = (await response.json().catch(() => ({}))) as { id?: string; filename?: string; size?: number; error?: string };
        if (!response.ok || !json.id) {
          setProblem(json.error ?? `We couldn't upload ${file.name}.`);
          continue;
        }
        current = [...current, { id: json.id, filename: json.filename ?? file.name, size: json.size ?? file.size }];
        onChange(current);
      } catch {
        setProblem(`We couldn't upload ${file.name}. Check your connection and try again.`);
      }
    }
    setBusy(false);
    if (input.current) input.current.value = "";
  };

  return (
    <div>
      <span className="label">Files</span>
      {files.length > 0 && (
        <ul className="mt-1.5 space-y-1.5">
          {files.map((file) => (
            <li key={file.id} className="border-line bg-surface flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
              <span className="text-ink truncate">{file.filename}</span>
              <span className="flex shrink-0 items-center gap-3">
                <span className="text-faint">{formatBytes(file.size)}</span>
                <button type="button" className="text-muted hover:text-danger" onClick={() => onChange(files.filter((f) => f.id !== file.id))}>
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {files.length < maxFiles && (
        <div
          className="border-line-strong bg-surface hover:bg-sunken mt-1.5 rounded-lg border border-dashed px-4 py-5 text-center transition-colors"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void upload(e.dataTransfer.files);
          }}
        >
          <input ref={input} type="file" multiple className="sr-only" id="request-files" onChange={(e) => void upload(e.target.files)} />
          <label htmlFor="request-files" className="link cursor-pointer text-sm">
            {busy ? "Uploading…" : "Choose files"}
          </label>
          <span className="text-muted text-sm"> or drop them here</span>
          <p className="text-faint mt-1 text-xs">
            The spreadsheet, PDF, deck or export. Up to {maxFiles} files, {formatBytes(maxBytes)} each.
          </p>
        </div>
      )}
      {(problem || error) && (
        <p role="alert" className="field-error">
          {problem ?? error}
        </p>
      )}
    </div>
  );
}

export function RequestForm({ options, maxUploadBytes }: { options: DomainOptions; maxUploadBytes: number }) {
  const [values, setValues] = useState<RequestValues>(INITIAL);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const patch = (change: Partial<RequestValues>) => setValues((current) => ({ ...current, ...change }));
  const { state, pending, submit } = useSubmit(createRequestAction);
  useScrollToError(state);
  const errors = state.errors ?? {};

  const setLink = (index: number, change: Partial<LinkValue>) => patch({ links: values.links.map((l, i) => (i === index ? { ...l, ...change } : l)) });
  const suggestions = values.domains.flatMap((slug) => options.suggestedSkills[slug] ?? []);

  return (
    <form
      noValidate
      className="space-y-10"
      onSubmit={(event) => {
        event.preventDefault();
        submit({ ...values, links: values.links.filter((l) => l.url.trim()), attachmentIds: files.map((f) => f.id) });
      }}
    >
      <FormMessage state={state} />

      <section className="space-y-5">
        <StepHeading step={1} title="What you were trying to do" />
        <Field label="Give it a title" hint="A sentence an expert would recognise: “LBO model for a small acquisition doesn't balance”." error={errors.title}>
          {(props) => <input {...props} className="input" maxLength={140} value={values.title} onChange={(e) => patch({ title: e.target.value })} />}
        </Field>
        <Field label="The goal" hint="What is this for, and who is it for? The context an expert would ask about first." error={errors.goal}>
          {(props) => <textarea {...props} className="input" rows={4} maxLength={3000} value={values.goal} onChange={(e) => patch({ goal: e.target.value })} />}
        </Field>
      </section>

      <section className="space-y-5">
        <StepHeading step={2} title="What the AI gave you" />
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Which tool?" optional error={errors.aiTool}>
            {(props) => (
              <>
                <input
                  {...props}
                  className="input"
                  list="ai-tools"
                  maxLength={60}
                  placeholder="Claude"
                  value={values.aiTool}
                  onChange={(e) => patch({ aiTool: e.target.value })}
                />
                <datalist id="ai-tools">
                  {AI_TOOLS.map((tool) => (
                    <option key={tool} value={tool} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <Field
            label="What did it produce?"
            optional
            hint="Describe the output: “a workbook with three statements, a debt schedule and an IRR tab”."
            error={errors.aiOutputSummary}
            className="sm:col-span-2"
          >
            {(props) => (
              <textarea
                {...props}
                className="input"
                rows={3}
                maxLength={3000}
                value={values.aiOutputSummary}
                onChange={(e) => patch({ aiOutputSummary: e.target.value })}
              />
            )}
          </Field>
        </div>

        <div>
          <span className="label">Links</span>
          <div className="mt-1.5 space-y-2">
            {values.links.map((link, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
                <input
                  className="input mt-0"
                  aria-label={`Link ${index + 1} label`}
                  placeholder="Repository"
                  maxLength={80}
                  value={link.label}
                  onChange={(e) => setLink(index, { label: e.target.value })}
                />
                <input
                  className="input mt-0"
                  aria-label={`Link ${index + 1} address`}
                  aria-invalid={errors[`links.${index}.url`] ? true : undefined}
                  inputMode="url"
                  placeholder="github.com/you/project"
                  value={link.url}
                  onChange={(e) => setLink(index, { url: e.target.value })}
                />
                {values.links.length > 1 && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => patch({ links: values.links.filter((_, i) => i !== index) })}>
                    Remove
                  </button>
                )}
                {errors[`links.${index}.url`] && <p className="field-error mt-0 sm:col-span-3">{errors[`links.${index}.url`]}</p>}
              </div>
            ))}
          </div>
          {values.links.length < 6 && (
            <button type="button" className="text-accent mt-2 text-sm font-medium" onClick={() => patch({ links: [...values.links, { label: "", url: "" }] })}>
              + Add another link
            </button>
          )}
          <p className="hint">The repo, the shared doc, the deployed site, the conversation. Make sure it&apos;s viewable by someone outside your account.</p>
        </div>

        <FileUploader files={files} onChange={setFiles} maxBytes={maxUploadBytes} error={errors.attachmentIds} />

        <p className="notice notice-info">
          <strong>Who sees this:</strong> the experts we introduce see your write-up, links and files, and your first name. Your full name and email are shared
          only once someone agrees to help and a call is set up. Take out passwords, API keys and anything confidential before you share.
        </p>
      </section>

      <section className="space-y-5">
        <StepHeading step={3} title="Where you're stuck" />
        <Field
          label="The problem"
          hint="What's wrong, what you've tried, and what you can't judge on your own. This is the part experts read most closely."
          error={errors.problem}
        >
          {(props) => (
            <textarea {...props} className="input" rows={5} maxLength={4000} value={values.problem} onChange={(e) => patch({ problem: e.target.value })} />
          )}
        </Field>
        <Field label="What would good look like?" optional hint="“A model I can show a lender.” “Confident it's safe to launch.”" error={errors.desiredOutcome}>
          {(props) => (
            <textarea
              {...props}
              className="input"
              rows={2}
              maxLength={1500}
              value={values.desiredOutcome}
              onChange={(e) => patch({ desiredOutcome: e.target.value })}
            />
          )}
        </Field>
      </section>

      <section className="space-y-5">
        <StepHeading step={4} title="Who should look at it" />
        <div>
          <span className="label">
            Field <span className="text-faint ml-1.5 font-normal">optional, up to three</span>
          </span>
          <DomainMultiPicker value={values.domains} onChange={(domains) => patch({ domains })} options={options} />
          {errors.domains ? (
            <p className="field-error">{errors.domains}</p>
          ) : (
            <p className="hint">Not sure what kind of expert you need? Leave it empty and we&apos;ll work it out from what you wrote.</p>
          )}
        </div>
        <Field label="Specific skills or tools involved" optional error={errors.skills}>
          {(props) => (
            <TagInput
              id={props.id}
              value={values.skills}
              onChange={(skills) => patch({ skills })}
              suggestions={suggestions}
              max={10}
              placeholder="Excel, Next.js, Figma…"
            />
          )}
        </Field>
        <div>
          <span className="label">What kind of help?</span>
          <RadioCards
            name="kind"
            value={values.kind}
            onChange={(kind) => patch({ kind })}
            options={[
              { value: "review", label: "A second look", description: "30 minutes with someone who can tell me what's wrong." },
              { value: "working_session", label: "A working session", description: "Sit with me and fix it together." },
              { value: "mentorship", label: "Ongoing guidance", description: "I want to get good at this, not just unblock it." },
            ]}
          />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="How soon?" error={errors.urgency}>
            {(props) => (
              <select {...props} className="input" value={values.urgency} onChange={(e) => patch({ urgency: e.target.value as RequestValues["urgency"] })}>
                <option value="high">This week if possible</option>
                <option value="normal">In the next couple of weeks</option>
                <option value="low">No rush</option>
              </select>
            )}
          </Field>
          <Field
            label="Who can offer to help?"
            hint={
              values.visibility === "network"
                ? "Members browsing the board see your write-up only, never links or files."
                : "Only people we pick will ever see it."
            }
            error={errors.visibility}
          >
            {(props) => (
              <select
                {...props}
                className="input"
                value={values.visibility}
                onChange={(e) => patch({ visibility: e.target.value as RequestValues["visibility"] })}
              >
                <option value="network">Experts we match, plus members browsing open requests</option>
                <option value="matched">Only the experts we match</option>
              </select>
            )}
          </Field>
        </div>
      </section>

      <div className="border-line flex flex-wrap items-center gap-4 border-t pt-6">
        <button type="submit" className="btn btn-primary btn-lg" disabled={pending} aria-busy={pending}>
          {pending ? "Posting…" : "Find me an expert"}
        </button>
        <p className="text-muted text-sm">We&apos;ll email the best-fit people straight away and tell you who we asked.</p>
      </div>
    </form>
  );
}

function StepHeading({ step, title }: { step: number; title: string }) {
  return (
    <h2 className="flex items-center gap-3">
      <span className="bg-accent flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white">{step}</span>
      <span className="display text-2xl">{title}</span>
    </h2>
  );
}
