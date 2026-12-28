import { z } from "zod";

/**
 * Central, validated runtime configuration.
 *
 * Everything is read lazily (on first `getConfig()` call) so that `next build`
 * and unit tests work without a full environment. See `.env.example` for docs.
 */

const truthy = new Set(["1", "true", "yes", "on"]);

const bool = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v.trim() === "" ? fallback : truthy.has(v.trim().toLowerCase())));

const int = (fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v.trim() === "") return fallback;
      const n = Number(v);
      if (!Number.isFinite(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message: `must be a number between ${min} and ${max}` });
        return z.NEVER;
      }
      return n;
    });

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === "" ? undefined : v.trim()));

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  APP_URL: optionalString,
  NEXT_PUBLIC_APP_NAME: optionalString,

  DATABASE_URL: optionalString,
  DATABASE_SSL: bool(false),
  PGLITE_DIR: optionalString,

  AUTH_SECRET: optionalString,

  EMAIL_PROVIDER: z.enum(["console", "resend", "smtp"]).optional(),
  EMAIL_FROM: optionalString,
  EMAIL_REPLY_TO: optionalString,
  RESEND_API_KEY: optionalString,
  SMTP_HOST: optionalString,
  SMTP_PORT: int(587, 1, 65535),
  SMTP_USER: optionalString,
  SMTP_PASS: optionalString,
  SMTP_SECURE: bool(false),

  MATCH_LLM: z.enum(["auto", "on", "off"]).default("auto"),
  ANTHROPIC_API_KEY: optionalString,
  ANTHROPIC_AUTH_TOKEN: optionalString,
  ANTHROPIC_MODEL: optionalString,
  MATCH_LLM_EFFORT: z.enum(["low", "medium", "high", "xhigh", "max"]).default("medium"),
  MATCH_LLM_CANDIDATES: int(8, 1, 20),

  MATCH_BATCH_SIZE: int(3, 1, 10),
  MATCH_MAX_ROUNDS: int(3, 1, 10),
  MATCH_MIN_SCORE: z
    .string()
    .optional()
    .transform((v) => (v ? Number(v) : 0.3)),
  INTRO_TTL_HOURS: int(120, 1),
  INTRO_REMINDER_HOURS: int(48, 1),
  DIGEST_INTERVAL_DAYS: int(7, 1),

  CRON_SECRET: optionalString,
  ADMIN_EMAILS: optionalString,

  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  UPLOAD_DIR: optionalString,
  MAX_UPLOAD_MB: int(10, 1, 100),
  S3_ENDPOINT: optionalString,
  S3_REGION: optionalString,
  S3_BUCKET: optionalString,
  S3_ACCESS_KEY_ID: optionalString,
  S3_SECRET_ACCESS_KEY: optionalString,

  MEETING_BASE_URL: optionalString,
});

export type EmailProviderName = "console" | "resend" | "smtp";

export interface AppConfig {
  env: "development" | "test" | "production";
  isProduction: boolean;
  appUrl: string;
  appName: string;
  database: { url?: string; ssl: boolean; pgliteDir: string };
  authSecret: string;
  email: {
    provider: EmailProviderName;
    from: string;
    replyTo?: string;
    resendApiKey?: string;
    smtp: { host?: string; port: number; user?: string; pass?: string; secure: boolean };
  };
  matching: {
    llm: { enabled: boolean; model: string; effort: "low" | "medium" | "high" | "xhigh" | "max"; candidates: number };
    batchSize: number;
    maxRounds: number;
    minScore: number;
    introTtlHours: number;
    introReminderHours: number;
    digestIntervalDays: number;
  };
  cronSecret?: string;
  adminEmails: string[];
  storage: {
    driver: "local" | "s3";
    uploadDir: string;
    maxUploadBytes: number;
    s3: { endpoint?: string; region: string; bucket?: string; accessKeyId?: string; secretAccessKey?: string };
  };
  meetingBaseUrl: string;
}

const DEV_SECRET = "dev-only-secret-change-me-in-production-0000000000";

let cached: AppConfig | undefined;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  const e = parsed.data;
  const isProduction = e.NODE_ENV === "production";

  if (isProduction && (!e.AUTH_SECRET || e.AUTH_SECRET.length < 32)) {
    throw new Error("AUTH_SECRET must be set to a random string of at least 32 characters in production.");
  }

  const provider: EmailProviderName = e.EMAIL_PROVIDER ?? (e.RESEND_API_KEY ? "resend" : e.SMTP_HOST ? "smtp" : "console");

  const llmEnabled = e.MATCH_LLM === "on" || (e.MATCH_LLM === "auto" && Boolean(e.ANTHROPIC_API_KEY || e.ANTHROPIC_AUTH_TOKEN));

  const appName = e.NEXT_PUBLIC_APP_NAME ?? "SecondLook";

  return {
    env: e.NODE_ENV,
    isProduction,
    appUrl: (e.APP_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
    appName,
    database: { url: e.DATABASE_URL, ssl: e.DATABASE_SSL, pgliteDir: e.PGLITE_DIR ?? ".data/pglite" },
    authSecret: e.AUTH_SECRET ?? DEV_SECRET,
    email: {
      provider,
      from: e.EMAIL_FROM ?? `${appName} <hello@localhost>`,
      replyTo: e.EMAIL_REPLY_TO,
      resendApiKey: e.RESEND_API_KEY,
      smtp: { host: e.SMTP_HOST, port: e.SMTP_PORT, user: e.SMTP_USER, pass: e.SMTP_PASS, secure: e.SMTP_SECURE },
    },
    matching: {
      llm: {
        enabled: llmEnabled,
        model: e.ANTHROPIC_MODEL ?? "claude-opus-5-6",
        effort: e.MATCH_LLM_EFFORT,
        candidates: e.MATCH_LLM_CANDIDATES,
      },
      batchSize: e.MATCH_BATCH_SIZE,
      maxRounds: e.MATCH_MAX_ROUNDS,
      minScore: Number.isFinite(e.MATCH_MIN_SCORE) ? e.MATCH_MIN_SCORE : 0.3,
      introTtlHours: e.INTRO_TTL_HOURS,
      introReminderHours: e.INTRO_REMINDER_HOURS,
      digestIntervalDays: e.DIGEST_INTERVAL_DAYS,
    },
    cronSecret: e.CRON_SECRET,
    adminEmails: (e.ADMIN_EMAILS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    storage: {
      driver: e.STORAGE_DRIVER,
      uploadDir: e.UPLOAD_DIR ?? ".data/uploads",
      maxUploadBytes: e.MAX_UPLOAD_MB * 1024 * 1024,
      s3: {
        endpoint: e.S3_ENDPOINT,
        region: e.S3_REGION ?? "auto",
        bucket: e.S3_BUCKET,
        accessKeyId: e.S3_ACCESS_KEY_ID,
        secretAccessKey: e.S3_SECRET_ACCESS_KEY,
      },
    },
    meetingBaseUrl: (e.MEETING_BASE_URL ?? "https://meet.jit.si").replace(/\/+$/, ""),
  };
}

export function getConfig(): AppConfig {
  if (!cached) cached = loadConfig();
  return cached;
}

/** Test helper: override config for the current process. */
export function setConfigForTests(overrides: Partial<AppConfig> | undefined): void {
  cached = overrides ? { ...loadConfig(), ...overrides } : undefined;
}

/** Safe to use in client and server components (inlined at build time). */
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "SecondLook";
