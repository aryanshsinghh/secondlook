import { relations, sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, real, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/* ------------------------------------------------------------------ */
/* Shared JSON column shapes                                           */
/* ------------------------------------------------------------------ */

export interface EmailPrefs {
  /** "Someone could use your expertise" intro emails. */
  intros: boolean;
  /** Periodic digest of open requests that fit you. */
  digest: boolean;
  /** Call reminders and follow-ups. */
  reminders: boolean;
}

export const DEFAULT_EMAIL_PREFS: EmailPrefs = { intros: true, digest: true, reminders: true };

export interface RequestLink {
  label: string;
  url: string;
}

export interface ScoreBreakdown {
  domain: number;
  skills: number;
  text: number;
  seniority: number;
  reputation: number;
  responsiveness: number;
  /** Multiplier applied for load, timezone overlap, etc. */
  adjustment: number;
  heuristic: number;
  llmFit?: number;
  final: number;
  matchedSkills: string[];
  matchedDomains: string[];
}

export interface FitReasons {
  /** One-line summary, written to the expert ("You've built…"). */
  headline: string;
  /** 2–4 concrete reasons, written to the expert ("You know…"). */
  bullets: string[];
  /**
   * The same reasons in the same order, written to the requester about the
   * expert. `{expert}` stands for the expert's first name and is filled in when
   * shown (see reasonsForRequester). Absent on rows written before this existed.
   */
  forRequester?: string[];
  /** What specifically the requester needs from this expert. */
  helpWith: string;
  source: "llm" | "heuristic";
  /** Domain slug of the expert's own expertise that best explains the match. */
  area?: string;
}

export interface EmailAttachment {
  filename: string;
  contentType: string;
  /** base64 */
  content: string;
}

const createdAt = () => timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/* ------------------------------------------------------------------ */
/* People                                                              */
/* ------------------------------------------------------------------ */

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    headline: text("headline").notNull().default(""),
    bio: text("bio").notNull().default(""),
    timezone: text("timezone").notNull().default("UTC"),
    linkedinUrl: text("linkedin_url"),
    githubUrl: text("github_url"),
    websiteUrl: text("website_url"),
    /** Calendly / Cal.com style booking page. Optional. */
    schedulingUrl: text("scheduling_url"),
    /** Personal meeting room (Zoom/Meet). Optional – a Jitsi room is generated otherwise. */
    meetingUrl: text("meeting_url"),

    canHelp: boolean("can_help").notNull().default(true),
    openToMentoring: boolean("open_to_mentoring").notNull().default(false),
    listedInDirectory: boolean("listed_in_directory").notNull().default(false),
    /** Max new intros we will send this person per rolling 7 days. */
    weeklyCapacity: integer("weekly_capacity").notNull().default(2),

    status: text("status", { enum: ["active", "paused", "suspended"] })
      .notNull()
      .default("active"),
    role: text("role", { enum: ["member", "admin"] })
      .notNull()
      .default("member"),

    emailVerifiedAt: ts("email_verified_at"),
    emailPrefs: jsonb("email_prefs").$type<EmailPrefs>().notNull().default(DEFAULT_EMAIL_PREFS),
    unsubscribedAll: boolean("unsubscribed_all").notNull().default(false),
    lastDigestAt: ts("last_digest_at"),
    acceptedTermsAt: ts("accepted_terms_at"),

    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email_unique").on(t.email), index("users_status_idx").on(t.status, t.canHelp)],
);

export const expertise = pgTable(
  "expertise",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Taxonomy slug, see src/lib/matching/taxonomy.ts */
    domain: text("domain").notNull(),
    /** Free-text: "LBO & M&A models for mid-market PE deals" */
    title: text("title").notNull(),
    /** Normalised skill tags. */
    skills: text("skills")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    years: integer("years").notNull().default(0),
    /** What exactly people can come to you for. */
    description: text("description").notNull().default(""),
    /** Where you've done this (employers, shipped work, credentials). */
    proof: text("proof").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("expertise_user_idx").on(t.userId), index("expertise_domain_idx").on(t.domain)],
);

/* ------------------------------------------------------------------ */
/* Help requests                                                       */
/* ------------------------------------------------------------------ */

export const REQUEST_KINDS = ["review", "working_session", "mentorship"] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];

export const REQUEST_STATUSES = ["open", "matched", "scheduled", "completed", "closed", "flagged"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const helpRequests = pgTable(
  "help_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requesterId: uuid("requester_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    /** "I was trying to…" */
    goal: text("goal").notNull(),
    /** Claude, ChatGPT, Cursor, … */
    aiTool: text("ai_tool").notNull().default(""),
    /** "The AI gave me…" */
    aiOutputSummary: text("ai_output_summary").notNull().default(""),
    /** "This is where I'm stuck…" */
    problem: text("problem").notNull(),
    /** "A good outcome would be…" */
    desiredOutcome: text("desired_outcome").notNull().default(""),
    domains: text("domains")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    skills: text("skills")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    kind: text("kind", { enum: REQUEST_KINDS }).notNull().default("review"),
    urgency: text("urgency", { enum: ["low", "normal", "high"] })
      .notNull()
      .default("normal"),
    /** `matched`: only experts we introduce see it. `network`: also listed on the members-only board. */
    visibility: text("visibility", { enum: ["matched", "network"] })
      .notNull()
      .default("network"),
    links: jsonb("links").$type<RequestLink[]>().notNull().default([]),
    status: text("status", { enum: REQUEST_STATUSES }).notNull().default("open"),
    /** How many batches of intros have been sent. */
    matchRound: integer("match_round").notNull().default(0),
    lastMatchedAt: ts("last_matched_at"),
    /** Set once we've told the requester we ran out of candidates. */
    exhaustedNotifiedAt: ts("exhausted_notified_at"),
    closedAt: ts("closed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("help_requests_requester_idx").on(t.requesterId), index("help_requests_status_idx").on(t.status, t.createdAt)],
);

export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Null until the request form is submitted. Orphans are garbage-collected. */
    requestId: uuid("request_id").references(() => helpRequests.id, { onDelete: "cascade" }),
    uploaderId: uuid("uploader_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    storageKey: text("storage_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("attachments_request_idx").on(t.requestId)],
);

/* ------------------------------------------------------------------ */
/* Intros (a request ↔ expert match) and calls                         */
/* ------------------------------------------------------------------ */

export const INTRO_STATUSES = [
  "pending", // emailed to the expert, awaiting a response
  "accepted", // expert said yes; waiting for a time to be agreed
  "scheduled", // a call is on the calendar
  "completed", // the call happened
  "declined", // expert said no
  "expired", // expert did not respond in time
  "withdrawn", // request was filled or closed first
  "cancelled", // either side cancelled after accepting
] as const;
export type IntroStatus = (typeof INTRO_STATUSES)[number];

/** Statuses that count as "someone is handling this request". */
export const ACTIVE_INTRO_STATUSES: IntroStatus[] = ["pending", "accepted", "scheduled"];

export const intros = pgTable(
  "intros",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => helpRequests.id, { onDelete: "cascade" }),
    expertId: uuid("expert_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    source: text("source", { enum: ["engine", "volunteer"] })
      .notNull()
      .default("engine"),
    status: text("status", { enum: INTRO_STATUSES }).notNull().default("pending"),
    round: integer("round").notNull().default(1),
    score: real("score").notNull().default(0),
    scoreBreakdown: jsonb("score_breakdown").$type<ScoreBreakdown>(),
    reasons: jsonb("reasons").$type<FitReasons>(),

    expertNote: text("expert_note").notNull().default(""),
    declineReason: text("decline_reason").notNull().default(""),

    /** How the two agree on a time. */
    schedulingMode: text("scheduling_mode", { enum: ["slots", "link"] }),
    schedulingUrl: text("scheduling_url"),
    /** ISO-8601 UTC instants. */
    proposedSlots: jsonb("proposed_slots").$type<string[]>().notNull().default([]),
    slotsProposedBy: text("slots_proposed_by", { enum: ["expert", "requester"] }),
    durationMinutes: integer("duration_minutes").notNull().default(30),

    sentAt: ts("sent_at"),
    remindedAt: ts("reminded_at"),
    respondedAt: ts("responded_at"),
    expiresAt: ts("expires_at"),
    /** For link-mode intros: when we nudged for feedback. */
    followUpSentAt: ts("follow_up_sent_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("intros_request_expert_unique").on(t.requestId, t.expertId),
    index("intros_expert_idx").on(t.expertId, t.status),
    index("intros_status_idx").on(t.status, t.expiresAt),
  ],
);

export const calls = pgTable(
  "calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    introId: uuid("intro_id")
      .notNull()
      .references(() => intros.id, { onDelete: "cascade" }),
    startsAt: ts("starts_at").notNull(),
    durationMinutes: integer("duration_minutes").notNull().default(30),
    meetingUrl: text("meeting_url").notNull(),
    status: text("status", { enum: ["confirmed", "completed", "cancelled"] })
      .notNull()
      .default("confirmed"),
    dayReminderSentAt: ts("day_reminder_sent_at"),
    hourReminderSentAt: ts("hour_reminder_sent_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("calls_intro_unique").on(t.introId), index("calls_starts_idx").on(t.status, t.startsAt)],
);

export const feedback = pgTable(
  "feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    introId: uuid("intro_id")
      .notNull()
      .references(() => intros.id, { onDelete: "cascade" }),
    fromUserId: uuid("from_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toUserId: uuid("to_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** 1–5 */
    rating: integer("rating").notNull(),
    /** Did the conversation actually happen? */
    happened: boolean("happened").notNull().default(true),
    comment: text("comment").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("feedback_intro_from_unique").on(t.introId, t.fromUserId), index("feedback_to_idx").on(t.toUserId)],
);

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

export const loginTokens = pgTable(
  "login_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    redirectTo: text("redirect_to").notNull().default("/dashboard"),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("login_tokens_hash_unique").on(t.tokenHash)],
);

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: ts("expires_at").notNull(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    userAgent: text("user_agent").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("auth_sessions_hash_unique").on(t.tokenHash), index("auth_sessions_user_idx").on(t.userId)],
);

/* ------------------------------------------------------------------ */
/* Infrastructure                                                      */
/* ------------------------------------------------------------------ */

export const EMAIL_CATEGORIES = ["auth", "intros", "digest", "reminders", "transactional"] as const;
export type EmailCategory = (typeof EMAIL_CATEGORIES)[number];

/** Transactional outbox: every email is written here first, then delivered. */
export const emails = pgTable(
  "emails",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    toEmail: text("to_email").notNull(),
    toUserId: uuid("to_user_id").references(() => users.id, { onDelete: "set null" }),
    template: text("template").notNull(),
    category: text("category", { enum: EMAIL_CATEGORIES }).notNull().default("transactional"),
    subject: text("subject").notNull(),
    html: text("html").notNull(),
    text: text("text").notNull(),
    replyTo: text("reply_to"),
    headers: jsonb("headers").$type<Record<string, string>>().notNull().default({}),
    attachments: jsonb("attachments").$type<EmailAttachment[]>().notNull().default([]),
    status: text("status", { enum: ["queued", "sending", "sent", "failed", "suppressed"] })
      .notNull()
      .default("queued"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    providerMessageId: text("provider_message_id"),
    /** Prevents duplicate sends of the same logical email. */
    dedupeKey: text("dedupe_key"),
    sendAfter: ts("send_after").notNull().defaultNow(),
    sentAt: ts("sent_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("emails_dedupe_unique").on(t.dedupeKey), index("emails_status_idx").on(t.status, t.sendAfter)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: ts("window_start").notNull(),
  count: integer("count").notNull().default(0),
});

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetUserId: uuid("target_user_id").references(() => users.id, { onDelete: "cascade" }),
    requestId: uuid("request_id").references(() => helpRequests.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    status: text("status", { enum: ["open", "resolved"] })
      .notNull()
      .default("open"),
    createdAt: createdAt(),
  },
  (t) => [index("reports_status_idx").on(t.status, t.createdAt)],
);

/** Append-only product/audit log. */
export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: text("type").notNull(),
    actorId: uuid("actor_id"),
    subjectId: uuid("subject_id"),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("events_type_idx").on(t.type, t.createdAt)],
);

/* ------------------------------------------------------------------ */
/* Relations                                                           */
/* ------------------------------------------------------------------ */

export const usersRelations = relations(users, ({ many }) => ({
  expertise: many(expertise),
  requests: many(helpRequests),
  intros: many(intros),
}));

export const expertiseRelations = relations(expertise, ({ one }) => ({
  user: one(users, { fields: [expertise.userId], references: [users.id] }),
}));

export const helpRequestsRelations = relations(helpRequests, ({ one, many }) => ({
  requester: one(users, { fields: [helpRequests.requesterId], references: [users.id] }),
  intros: many(intros),
  attachments: many(attachments),
}));

export const attachmentsRelations = relations(attachments, ({ one }) => ({
  request: one(helpRequests, { fields: [attachments.requestId], references: [helpRequests.id] }),
}));

export const introsRelations = relations(intros, ({ one, many }) => ({
  request: one(helpRequests, { fields: [intros.requestId], references: [helpRequests.id] }),
  expert: one(users, { fields: [intros.expertId], references: [users.id] }),
  call: one(calls, { fields: [intros.id], references: [calls.introId] }),
  feedback: many(feedback),
}));

export const callsRelations = relations(calls, ({ one }) => ({
  intro: one(intros, { fields: [calls.introId], references: [intros.id] }),
}));

export const feedbackRelations = relations(feedback, ({ one }) => ({
  intro: one(intros, { fields: [feedback.introId], references: [intros.id] }),
  from: one(users, { fields: [feedback.fromUserId], references: [users.id] }),
}));

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Expertise = typeof expertise.$inferSelect;
export type HelpRequest = typeof helpRequests.$inferSelect;
export type Attachment = typeof attachments.$inferSelect;
export type Intro = typeof intros.$inferSelect;
export type Call = typeof calls.$inferSelect;
export type Feedback = typeof feedback.$inferSelect;
export type Email = typeof emails.$inferSelect;
export type Report = typeof reports.$inferSelect;
