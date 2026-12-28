import { z } from "zod";
import { REQUEST_KINDS } from "@/lib/db/schema";
import { isDomain, normalizeSkills } from "@/lib/matching/taxonomy";
import { safeTimeZone } from "@/lib/time";
import { cleanHttpUrl } from "@/lib/urls";

/**
 * Input schemas shared by server actions, services and tests. Everything that
 * crosses the trust boundary is parsed here.
 */

const text = (min: number, max: number, what: string) =>
  z
    .string({ error: `${what} is required` })
    .trim()
    .min(min, min <= 1 ? `${what} is required` : `${what} needs at least ${min} characters`)
    .max(max, `${what} can be at most ${max} characters`);

const optionalText = (max: number, what: string) => z.string().trim().max(max, `${what} can be at most ${max} characters`).optional().default("");

const optionalUrl = (what: string) =>
  z
    .string()
    .trim()
    .optional()
    .default("")
    .transform((value, ctx) => {
      if (!value) return null;
      const cleaned = cleanHttpUrl(value);
      if (!cleaned) {
        ctx.addIssue({ code: "custom", message: `${what} doesn't look like a web address` });
        return z.NEVER;
      }
      return cleaned;
    });

const email = z.string({ error: "Email is required" }).trim().toLowerCase().max(254, "That email is too long").pipe(z.email("Enter a valid email address"));

const timezone = z
  .string()
  .trim()
  .optional()
  .default("UTC")
  .transform((tz) => safeTimeZone(tz));

const domain = z.string().refine(isDomain, "Pick a field from the list");

const skills = (max: number) =>
  z
    .array(z.string())
    .optional()
    .default([])
    .transform((list) => normalizeSkills(list, max));

export const expertiseSchema = z.object({
  domain,
  title: text(3, 140, "A one-line summary"),
  skills: skills(15),
  years: z.coerce.number().int().min(0, "Years can't be negative").max(60, "That's a lot of years").default(0),
  description: optionalText(1500, "The description"),
  proof: optionalText(600, "Track record"),
});
export type ExpertiseInput = z.infer<typeof expertiseSchema>;

const profileFields = {
  name: text(2, 80, "Your name"),
  timezone,
  headline: optionalText(140, "Your headline"),
  bio: optionalText(1500, "Your bio"),
  linkedinUrl: optionalUrl("LinkedIn"),
  githubUrl: optionalUrl("GitHub"),
  websiteUrl: optionalUrl("Website"),
  schedulingUrl: optionalUrl("Booking link"),
  meetingUrl: optionalUrl("Meeting link"),
  canHelp: z.boolean().default(true),
  openToMentoring: z.boolean().default(false),
  listedInDirectory: z.boolean().default(false),
  weeklyCapacity: z.coerce.number().int().min(1).max(10).default(2),
  expertise: z.array(expertiseSchema).max(6, "List up to six areas").default([]),
};

function requireExpertiseWhenHelping<T extends { canHelp: boolean; expertise: unknown[] }>(value: T, ctx: z.RefinementCtx) {
  if (value.canHelp && value.expertise.length === 0) {
    ctx.addIssue({
      code: "custom",
      path: ["expertise"],
      message: "Add at least one thing people can come to you for, or switch off “I can help others”.",
    });
  }
}

export const joinSchema = z
  .object({
    ...profileFields,
    email,
    acceptTerms: z.literal(true, { error: "Please agree to the code of conduct to join" }),
  })
  .superRefine(requireExpertiseWhenHelping);
export type JoinInput = z.infer<typeof joinSchema>;

export const profileSchema = z.object(profileFields).superRefine(requireExpertiseWhenHelping);
export type ProfileInput = z.infer<typeof profileSchema>;

export const requestSchema = z.object({
  title: text(8, 140, "The title"),
  goal: text(20, 3000, "What you were trying to do"),
  aiTool: optionalText(60, "The AI tool"),
  aiOutputSummary: optionalText(3000, "What the AI gave you"),
  problem: text(20, 4000, "Where you're stuck"),
  desiredOutcome: optionalText(1500, "What good looks like"),
  domains: z.array(domain).max(3, "Pick up to three fields").default([]),
  skills: skills(10),
  kind: z.enum(REQUEST_KINDS).default("review"),
  urgency: z.enum(["low", "normal", "high"]).default("normal"),
  visibility: z.enum(["matched", "network"]).default("network"),
  links: z
    .array(
      z.object({
        label: optionalText(80, "Link label"),
        url: z.string().trim(),
      }),
    )
    .max(6, "Add up to six links")
    .default([])
    .transform((links, ctx) => {
      const out: { label: string; url: string }[] = [];
      for (const [i, l] of links.entries()) {
        if (!l.url) continue;
        const cleaned = cleanHttpUrl(l.url);
        if (!cleaned) {
          ctx.addIssue({ code: "custom", path: [i, "url"], message: "That link doesn't look like a web address" });
          return z.NEVER;
        }
        out.push({ label: l.label || new URL(cleaned).hostname.replace(/^www\./, ""), url: cleaned });
      }
      return out;
    }),
  attachmentIds: z.array(z.uuid()).max(5, "Attach up to five files").default([]),
});
export type RequestInput = z.infer<typeof requestSchema>;

export const respondSchema = z
  .object({
    mode: z.enum(["slots", "link"]),
    /** ISO instants (already converted from the expert's local time). */
    slots: z.array(z.iso.datetime()).max(3).default([]),
    schedulingUrl: optionalUrl("Booking link"),
    durationMinutes: z.coerce
      .number()
      .int()
      .refine((n) => [20, 30, 45, 60].includes(n), "Pick a duration")
      .default(30),
    note: optionalText(1000, "Your note"),
  })
  .superRefine((value, ctx) => {
    if (value.mode === "slots" && value.slots.length === 0) {
      ctx.addIssue({ code: "custom", path: ["slots"], message: "Offer at least one time" });
    }
    // In link mode an empty field falls back to the booking link saved on the expert's profile;
    // the service rejects the response if neither exists.
  });
export type RespondInput = z.infer<typeof respondSchema>;

export const feedbackSchema = z.object({
  rating: z.coerce.number().int().min(1, "Pick a rating").max(5),
  happened: z.boolean().default(true),
  comment: optionalText(1500, "Your comment"),
});
export type FeedbackInput = z.infer<typeof feedbackSchema>;

export const emailOnlySchema = z.object({ email });

/** First error message per field path ("expertise.0.title"). */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}

export class ValidationError extends Error {
  constructor(public readonly errors: Record<string, string>) {
    super(Object.values(errors)[0] ?? "Invalid input");
    this.name = "ValidationError";
  }
}

/** A rule the user broke that isn't about field format ("this request is closed"). */
export class DomainError extends Error {
  constructor(
    message: string,
    public readonly code: string = "invalid",
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export function parseOrThrow<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) throw new ValidationError(fieldErrors(result.error));
  return result.data;
}
