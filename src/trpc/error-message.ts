import { isTRPCClientError } from "@trpc/client";
import type { AppRouter } from "./types";

export const GENERIC_ERROR_MESSAGE = "Something went wrong. Try again.";

/**
 * Turns a failed request into copy a user can act on.
 *
 * Server messages are shown as-is: the server writes them for users and
 * masks unexpected internal errors in `errorFormatter`. The exceptions are
 * errors whose server text is aimed at developers (validation details,
 * "not found" messages naming record ids) or that carry no text at all.
 */
export function getUserFacingErrorMessage(error: unknown): string {
  if (isTRPCClientError<AppRouter>(error)) {
    // No tRPC payload: the request never got an API response (offline, DNS,
    // or a proxy error page).
    if (!error.data) {
      return "Couldn't reach Neuron. Check your connection and try again.";
    }
    if (error.data.zodError) {
      return "Some details aren't valid. Check them and try again.";
    }
    if (error.data.code === "NOT_FOUND") {
      return "This item no longer exists. Refresh to see the latest.";
    }
    // A TRPCError thrown without a message reports its code as the message.
    if (!error.message || error.message === error.data.code) {
      return error.data.code === "FORBIDDEN"
        ? "You don't have permission to do that."
        : GENERIC_ERROR_MESSAGE;
    }
    return error.message;
  }
  // Client-side failures throw messages written for users (for example,
  // mapped Better Auth errors).
  if (error instanceof Error && error.message) return error.message;
  return GENERIC_ERROR_MESSAGE;
}
