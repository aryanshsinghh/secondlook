"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { flushOutbox } from "@/lib/email/outbox";
import { SIGNED_OUT, failure, type FormState } from "@/lib/form-state";
import { LIMITS, humanizeWait, rateLimit } from "@/lib/rate-limit";
import { runMatching } from "@/lib/services/matching";
import { closeRequest, createRequest, reportRequest } from "@/lib/services/requests";
import { fieldErrors, requestSchema } from "@/lib/validation";

export async function createRequestAction(input: unknown): Promise<FormState> {
  let requestId: string;
  try {
    const user = await getCurrentUser();
    if (!user) return SIGNED_OUT;

    const parsed = requestSchema.safeParse(input);
    if (!parsed.success) return { errors: fieldErrors(parsed.error), message: "Please check the highlighted fields." };

    const limit = await rateLimit(`request:${user.id}`, LIMITS.requestsPerUser.limit, LIMITS.requestsPerUser.windowSeconds);
    if (!limit.ok) return { message: `You've posted several requests today. You can post another in ${humanizeWait(limit.retryAfterSeconds)}.` };

    const request = await createRequest(user, parsed.data);
    requestId = request.id;

    // Matching (and the optional LLM re-rank) runs after the response, so posting feels instant.
    // If this process dies first, the cron tick picks the request up.
    after(async () => {
      try {
        await runMatching(request.id);
      } catch (error) {
        console.error("[matching] run after create failed:", error);
      }
      await flushOutbox();
    });
  } catch (error) {
    return failure(error, "createRequest");
  }
  redirect(`/requests/${requestId}?posted=1`);
}

export async function closeRequestAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  try {
    await closeRequest(String(formData.get("requestId") ?? ""), user);
    after(flushOutbox);
  } catch (error) {
    console.error("[action] closeRequest failed:", error);
  }
  refresh();
}

export async function reportRequestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await getCurrentUser();
    if (!user) return SIGNED_OUT;
    const reason = String(formData.get("reason") ?? "").trim();
    if (reason.length < 10) return { errors: { reason: "Tell us briefly what's wrong (at least 10 characters)." } };
    const limit = await rateLimit(`report:${user.id}`, LIMITS.reportsPerUser.limit, LIMITS.reportsPerUser.windowSeconds);
    if (!limit.ok) return { message: "You've sent several reports today. We'll review them first." };
    await reportRequest(String(formData.get("requestId") ?? ""), user, reason);
    return { ok: true, message: "Thanks. A moderator will take a look." };
  } catch (error) {
    return failure(error, "reportRequest");
  }
}
