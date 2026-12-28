"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { flushOutbox } from "@/lib/email/outbox";
import { SIGNED_OUT, failure, type FormState } from "@/lib/form-state";
import { rematchRequest, resolveReport, retryEmail, setMemberStatus, setRequestFlag } from "@/lib/services/admin";
import { isAdmin } from "@/lib/services/members";
import { runTick } from "@/lib/services/jobs";

/** One entry point for the moderation buttons; each service call re-checks that the actor is an admin. */
export async function adminAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await getCurrentUser();
    if (!actor) return SIGNED_OUT;
    if (!isAdmin(actor)) return { message: "Admins only." };

    const id = String(formData.get("id") ?? "");
    let message = "Done.";
    switch (String(formData.get("op") ?? "")) {
      case "suspend-member":
        await setMemberStatus(actor, id, "suspended");
        message = "Member suspended and signed out everywhere.";
        break;
      case "reinstate-member":
        await setMemberStatus(actor, id, "active");
        message = "Member reinstated.";
        break;
      case "flag-request":
        await setRequestFlag(actor, id, true);
        message = "Request hidden and pending introductions withdrawn.";
        break;
      case "unflag-request":
        await setRequestFlag(actor, id, false);
        message = "Request restored.";
        break;
      case "rematch-request": {
        const outcome = await rematchRequest(actor, id);
        message = outcome.status === "sent" ? `Asked ${outcome.introIds.length} more expert(s).` : `Matching finished: ${outcome.status.replace("_", " ")}.`;
        break;
      }
      case "resolve-report":
        await resolveReport(actor, id);
        message = "Report resolved.";
        break;
      case "retry-email":
        await retryEmail(actor, id);
        message = "Email queued again.";
        break;
      case "run-tick": {
        const summary = await runTick();
        message = `Tick ran in ${summary.durationMs} ms: ${summary.emails.sent} email(s) sent, ${summary.matchingRuns} matching run(s), ${summary.errors.length} error(s).`;
        break;
      }
      default:
        return { message: "Unknown action." };
    }
    after(flushOutbox);
    refresh();
    return { ok: true, message };
  } catch (error) {
    return failure(error, "admin");
  }
}
