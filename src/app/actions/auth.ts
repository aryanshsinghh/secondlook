"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { clientIp, endSession, startSession } from "@/lib/auth/session";
import { getConfig } from "@/lib/config";
import { flushOutbox } from "@/lib/email/outbox";
import { failure, type FormState } from "@/lib/form-state";
import { LIMITS, humanizeWait, rateLimit } from "@/lib/rate-limit";
import { consumeLoginToken, requestSignInLink } from "@/lib/services/auth";
import { matchWaitingRequestsFor } from "@/lib/services/matching";
import { onMemberVerified, registerMember } from "@/lib/services/members";
import { safeRedirectPath } from "@/lib/urls";
import { emailOnlySchema, fieldErrors, joinSchema } from "@/lib/validation";

/** True when emails are only written to the local outbox, so the UI can point developers at /dev/emails. */
function localOutbox(): boolean {
  const config = getConfig();
  return config.email.provider === "console" && !config.isProduction;
}

export async function joinAction(input: unknown, next?: string): Promise<FormState> {
  try {
    const limit = await rateLimit(`join:${await clientIp()}`, LIMITS.joinPerIp.limit, LIMITS.joinPerIp.windowSeconds);
    if (!limit.ok) return { message: `Too many sign-ups from this network. Try again in ${humanizeWait(limit.retryAfterSeconds)}.` };

    const parsed = joinSchema.safeParse(input);
    if (!parsed.success) return { errors: fieldErrors(parsed.error), message: "Please check the highlighted fields." };

    await registerMember(parsed.data, safeRedirectPath(next));
    after(flushOutbox);
    // Same answer whether or not the address was already registered.
    return { ok: true, data: { email: parsed.data.email, localOutbox: localOutbox() } };
  } catch (error) {
    return failure(error, "join");
  }
}

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const parsed = emailOnlySchema.safeParse({ email: formData.get("email") });
    if (!parsed.success) return { errors: fieldErrors(parsed.error) };
    const { email } = parsed.data;

    const perIp = await rateLimit(`signin-ip:${await clientIp()}`, LIMITS.signInPerIp.limit, LIMITS.signInPerIp.windowSeconds);
    const perEmail = await rateLimit(`signin:${email}`, LIMITS.signInPerEmail.limit, LIMITS.signInPerEmail.windowSeconds);
    if (!perIp.ok || !perEmail.ok) {
      const wait = Math.max(perIp.ok ? 0 : perIp.retryAfterSeconds, perEmail.ok ? 0 : perEmail.retryAfterSeconds);
      return { message: `That's a lot of sign-in links. Try again in ${humanizeWait(wait)}.` };
    }

    await requestSignInLink(email, safeRedirectPath(String(formData.get("next") ?? "")));
    after(flushOutbox);
    // Deliberately the same whether or not an account exists.
    return { ok: true, data: { email, localOutbox: localOutbox() } };
  } catch (error) {
    return failure(error, "signIn");
  }
}

/**
 * Exchanges the emailed token for a session. This is a POST on purpose: mail
 * scanners follow GET links, and a GET that consumed the token would burn it
 * before the person ever clicked.
 */
export async function verifyAction(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "");
  let destination = "/login?error=expired";
  try {
    const consumed = await consumeLoginToken(token);
    if (consumed) {
      await startSession(consumed.user.id);
      if (consumed.firstVerification) {
        await onMemberVerified(consumed.user);
        const { id, canHelp } = consumed.user;
        after(async () => {
          // A new expert may be exactly who a waiting request needs: don't make it wait for the next retry.
          if (canHelp) await matchWaitingRequestsFor(id).catch((error) => console.error("[action] rematch after join failed:", error));
          await flushOutbox();
        });
      }
      destination = consumed.firstVerification && consumed.redirectTo === "/dashboard" ? "/dashboard?welcome=1" : consumed.redirectTo;
    }
  } catch (error) {
    console.error("[action] verify failed:", error);
    destination = "/login?error=unavailable";
  }
  redirect(destination);
}

export async function signOutAction(): Promise<void> {
  await endSession();
  redirect("/");
}
