"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { resolveIntroActor, resolveRequestViewer } from "@/lib/auth/session";
import { flushOutbox } from "@/lib/email/outbox";
import { failure, type FormState } from "@/lib/form-state";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { acceptIntro, cancelIntro, completeIntro, confirmSlot, declineIntro, proposeSlots, submitFeedback, volunteerForRequest } from "@/lib/services/intros";
import { introUrl } from "@/lib/urls";
import { feedbackSchema, fieldErrors, respondSchema } from "@/lib/validation";

/**
 * Every action here re-derives who is acting from the session or from the
 * one-click capability in the email link. Nothing is trusted from the form
 * except the intro id and that capability.
 */

const NOT_YOURS: FormState = { message: "This link has expired or isn't yours. Sign in to continue." };

interface Link {
  introId: string;
  k?: string | null;
}

function linkFrom(formData: FormData): Link {
  return { introId: String(formData.get("introId") ?? ""), k: String(formData.get("k") ?? "") || null };
}

/** "I can help", with times or a booking link. */
export async function acceptIntroAction(link: Link, input: unknown): Promise<FormState> {
  try {
    const who = await resolveIntroActor(link.introId, link.k);
    if (!who || who.role !== "expert") return NOT_YOURS;
    const parsed = respondSchema.safeParse(input);
    if (!parsed.success) return { errors: fieldErrors(parsed.error), message: "Please check the highlighted fields." };
    await acceptIntro(link.introId, who.actor.id, parsed.data);
    after(flushOutbox);
    refresh();
    return { ok: true };
  } catch (error) {
    return failure(error, "acceptIntro");
  }
}

export async function declineIntroAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const link = linkFrom(formData);
    const who = await resolveIntroActor(link.introId, link.k);
    if (!who || who.role !== "expert") return NOT_YOURS;
    await declineIntro(link.introId, who.actor.id, String(formData.get("reason") ?? ""));
    after(flushOutbox);
    refresh();
    return { ok: true };
  } catch (error) {
    return failure(error, "declineIntro");
  }
}

/** A member offers to help with a request from the board or the digest. */
export async function volunteerAction(link: { requestId: string; u?: string | null; k?: string | null }, input: unknown): Promise<FormState> {
  let destination: string;
  try {
    const who = await resolveRequestViewer(link.requestId, { userId: link.u, capability: link.k });
    if (!who) return NOT_YOURS;
    const parsed = respondSchema.safeParse(input);
    if (!parsed.success) return { errors: fieldErrors(parsed.error), message: "Please check the highlighted fields." };
    const limit = await rateLimit(`volunteer:${who.viewer.id}`, LIMITS.volunteerPerUser.limit, LIMITS.volunteerPerUser.windowSeconds);
    if (!limit.ok) return { message: "You've offered to help a lot today. Thank you! Give the people you've offered to a chance to reply first." };

    const introId = await volunteerForRequest(link.requestId, who.viewer, parsed.data);
    after(flushOutbox);
    // Someone who arrived from an email link has no session, so carry a capability for the new intro.
    const url = new URL(introUrl(introId, who.viewer.id));
    destination = who.via === "session" ? url.pathname : `${url.pathname}${url.search}`;
  } catch (error) {
    return failure(error, "volunteer");
  }
  redirect(destination);
}

const slotsSchema = z.array(z.iso.datetime()).min(1, "Offer at least one time").max(3);

export async function proposeSlotsAction(link: Link, slots: unknown): Promise<FormState> {
  try {
    const who = await resolveIntroActor(link.introId, link.k);
    if (!who) return NOT_YOURS;
    const parsed = slotsSchema.safeParse(slots);
    if (!parsed.success) return { errors: { slots: parsed.error.issues[0]?.message ?? "Offer at least one time" } };
    await proposeSlots(link.introId, who.actor.id, parsed.data);
    after(flushOutbox);
    refresh();
    return { ok: true, message: "Sent. We've emailed them your times." };
  } catch (error) {
    return failure(error, "proposeSlots");
  }
}

export async function confirmSlotAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const link = linkFrom(formData);
    const who = await resolveIntroActor(link.introId, link.k);
    if (!who) return NOT_YOURS;
    const slot = String(formData.get("slot") ?? "");
    if (!slot) return { errors: { slot: "Pick one of the times." } };
    await confirmSlot(link.introId, who.actor.id, slot);
    after(flushOutbox);
    refresh();
    return { ok: true };
  } catch (error) {
    return failure(error, "confirmSlot");
  }
}

export async function cancelIntroAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const link = linkFrom(formData);
    const who = await resolveIntroActor(link.introId, link.k);
    if (!who) return NOT_YOURS;
    await cancelIntro(link.introId, who.actor.id, String(formData.get("reason") ?? ""));
    after(flushOutbox);
    refresh();
    return { ok: true };
  } catch (error) {
    return failure(error, "cancelIntro");
  }
}

/** "We've had our call" for introductions arranged through a booking link. */
export async function completeIntroAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const link = linkFrom(formData);
    const who = await resolveIntroActor(link.introId, link.k);
    if (!who) return NOT_YOURS;
    await completeIntro(link.introId, who.actor.id);
    after(flushOutbox);
    refresh();
    return { ok: true };
  } catch (error) {
    return failure(error, "completeIntro");
  }
}

export async function feedbackAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const link = linkFrom(formData);
    const who = await resolveIntroActor(link.introId, link.k);
    if (!who) return NOT_YOURS;
    const parsed = feedbackSchema.safeParse({
      rating: formData.get("rating") ?? 0,
      happened: formData.get("happened") !== "no",
      comment: String(formData.get("comment") ?? ""),
    });
    if (!parsed.success) return { errors: fieldErrors(parsed.error) };
    await submitFeedback(link.introId, who.actor.id, parsed.data);
    after(flushOutbox);
    refresh();
    return { ok: true, message: "Thank you. That helps us make better matches." };
  } catch (error) {
    return failure(error, "feedback");
  }
}
