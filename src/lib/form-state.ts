import { ZodError } from "zod";
import { DomainError, ValidationError, fieldErrors } from "@/lib/validation";

/** What every server action returns to its form. Plain data, safe to send to the client. */
export interface FormState {
  ok?: boolean;
  /** One sentence for the top of the form. */
  message?: string;
  /** Field path → message, e.g. { "expertise.0.title": "…" }. */
  errors?: Record<string, string>;
  /** Extra data for the success view. */
  data?: Record<string, string | boolean>;
}

export const EMPTY_STATE: FormState = {};

/** Convert anything thrown by a service into something we can show. Unknown errors are logged, not leaked. */
export function failure(error: unknown, context: string): FormState {
  if (error instanceof ZodError) {
    return { errors: fieldErrors(error), message: "Please check the highlighted fields." };
  }
  if (error instanceof ValidationError) {
    return { errors: error.errors, message: "Please check the highlighted fields." };
  }
  if (error instanceof DomainError) {
    return { message: error.message };
  }
  console.error(`[action] ${context} failed:`, error);
  return { message: "Something went wrong on our side. Please try again in a moment." };
}

export const SIGNED_OUT: FormState = { message: "Your session has ended. Sign in again to continue." };
