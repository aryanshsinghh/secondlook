import { desc, eq } from "drizzle-orm";
import { getDb, connectInMemoryDbForTests } from "@/lib/db";
import { emails, users, type Email, type User } from "@/lib/db/schema";
import { setEmailProviderForTests, type OutgoingEmail } from "@/lib/email/providers";
import { consumeLoginToken } from "@/lib/services/auth";
import { onMemberVerified, registerMember } from "@/lib/services/members";
import { setStorageForTests } from "@/lib/storage";
import { joinSchema, type JoinInput } from "@/lib/validation";
import type { ExpertCandidate } from "@/lib/matching/score";

export const sent: OutgoingEmail[] = [];

/** Fresh in-memory Postgres, a capturing mail provider and in-memory file storage. */
export async function resetWorld(): Promise<void> {
  await connectInMemoryDbForTests();
  sent.length = 0;
  setEmailProviderForTests({
    name: "capture",
    async send(email) {
      sent.push(email);
      return { messageId: `test-${sent.length}` };
    },
  });
  const files = new Map<string, Buffer>();
  setStorageForTests({
    async put(key, data) {
      files.set(key, data);
    },
    async get(key) {
      return files.get(key) ?? null;
    },
    async delete(key) {
      files.delete(key);
    },
  });
}

type JoinOverrides = Partial<Record<Exclude<keyof JoinInput, "name" | "email">, unknown>>;

export function joinInput(overrides: JoinOverrides & { email: string; name: string }): JoinInput {
  return joinSchema.parse({
    timezone: "UTC",
    canHelp: false,
    expertise: [],
    acceptTerms: true,
    ...overrides,
  });
}

/** Run the real join flow: form → confirmation email → click the link. */
export async function joinAndVerify(input: JoinInput): Promise<User> {
  await registerMember(input);
  const db = await getDb();
  const [mail] = await db.select().from(emails).where(eq(emails.toEmail, input.email)).orderBy(desc(emails.createdAt)).limit(1);
  const token = mail.text.match(/\/auth\/verify\?token=([\w-]+)/)?.[1];
  if (!token) throw new Error("No verification link in email");
  const consumed = await consumeLoginToken(token);
  if (!consumed) throw new Error("Token was not accepted");
  if (consumed.firstVerification) await onMemberVerified(consumed.user);
  return consumed.user;
}

/** Turn a matching fixture into a real, verified member. */
export async function joinExpert(fixture: ExpertCandidate, overrides: JoinOverrides = {}): Promise<User> {
  return joinAndVerify(
    joinInput({
      name: fixture.name,
      email: `${fixture.id}@example.com`,
      headline: fixture.headline,
      bio: fixture.bio,
      timezone: fixture.timezone,
      canHelp: true,
      openToMentoring: fixture.openToMentoring,
      weeklyCapacity: fixture.weeklyCapacity,
      expertise: fixture.expertise,
      ...overrides,
    }),
  );
}

export async function emailsTo(address: string): Promise<Email[]> {
  const db = await getDb();
  return db.select().from(emails).where(eq(emails.toEmail, address)).orderBy(emails.createdAt);
}

export async function templatesTo(address: string): Promise<string[]> {
  return (await emailsTo(address)).map((e) => e.template);
}

export async function reloadUser(id: string): Promise<User> {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return user;
}
