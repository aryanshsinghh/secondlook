"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { endSession, getCurrentUser, resolvePrefsUser } from "@/lib/auth/session";
import { flushOutbox } from "@/lib/email/outbox";
import { SIGNED_OUT, failure, type FormState } from "@/lib/form-state";
import { matchWaitingRequestsFor } from "@/lib/services/matching";
import { deleteMember, setPaused, updateEmailPrefs, updateProfile } from "@/lib/services/members";
import { fieldErrors, profileSchema } from "@/lib/validation";

export async function updateProfileAction(input: unknown): Promise<FormState> {
  try {
    const user = await getCurrentUser();
    if (!user) return SIGNED_OUT;
    const parsed = profileSchema.safeParse(input);
    if (!parsed.success) return { errors: fieldErrors(parsed.error), message: "Please check the highlighted fields." };
    await updateProfile(user.id, parsed.data);
    if (parsed.data.canHelp) {
      after(async () => {
        await matchWaitingRequestsFor(user.id).catch((error) => console.error("[action] rematch after profile change failed:", error));
        await flushOutbox();
      });
    }
    refresh();
    return { ok: true, message: "Profile saved." };
  } catch (error) {
    return failure(error, "updateProfile");
  }
}

/** "Pause introductions": stay a member, but stop being matched. */
export async function setPausedAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  await setPaused(user.id, formData.get("paused") === "1");
  refresh();
}

/** Works signed in, or from the preferences link at the bottom of any email. */
export async function updateEmailPrefsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await resolvePrefsUser({
      userId: String(formData.get("u") ?? "") || null,
      capability: String(formData.get("k") ?? "") || null,
    });
    if (!user) return { message: "This link has expired. Sign in to change your email preferences." };

    const unsubscribedAll = formData.get("all") === "on";
    await updateEmailPrefs(
      user.id,
      {
        intros: formData.get("intros") === "on",
        digest: formData.get("digest") === "on",
        reminders: formData.get("reminders") === "on",
      },
      unsubscribedAll,
    );
    refresh();
    return { ok: true, message: unsubscribedAll ? "Done. We'll only email you about sign-in and calls you've booked." : "Preferences saved." };
  } catch (error) {
    return failure(error, "updateEmailPrefs");
  }
}

export async function deleteAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  if (
    String(formData.get("confirm") ?? "")
      .trim()
      .toLowerCase() !== "delete"
  ) {
    return { errors: { confirm: "Type “delete” to confirm." } };
  }
  try {
    await deleteMember(user.id);
    await endSession();
  } catch (error) {
    return failure(error, "deleteAccount");
  }
  redirect("/?goodbye=1");
}
