import { isTRPCClientError } from "@trpc/client";
import type { AppRouter } from "./types";

import {
  CONNECTION_ERROR_MESSAGE,
  GENERIC_ERROR_MESSAGE,
} from "@/lib/error-messages";

export { GENERIC_ERROR_MESSAGE } from "@/lib/error-messages";

/** The record is gone or no longer visible to this user, so retrying won't help. */
export function isUnavailable(code?: string) {
  return code === "NOT_FOUND" || code === "FORBIDDEN" || code === "BAD_REQUEST";
}

/** The action was refused because what's on screen no longer matches the server. */
export function isOutdated(code?: string) {
  return isUnavailable(code) || code === "CONFLICT";
}

/**
 * Turns a failed request into copy a user can act on.
 *
 * Server messages are shown as-is: the server writes them for users and
 * masks internal errors in `errorFormatter`. The exceptions are
 * errors whose server text is aimed at developers (validation details,
 * "not found" messages naming record ids) or that carry no text at all.
 */
export function getUserFacingErrorMessage(error: unknown): string {
  if (isTRPCClientError<AppRouter>(error)) {
    // No tRPC payload: the request never got an API response (offline, DNS,
    // or a proxy error page).
    if (!error.data) {
      return CONNECTION_ERROR_MESSAGE;
    }
    if (error.data.code === "BAD_REQUEST" && error.data.zodError) {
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
  // Fetch rejects with a TypeError in browsers. Other TypeErrors can be
  // programming failures, so do not expose their messages or blame connectivity.
  if (error instanceof TypeError) {
    return /^(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?)$/i.test(
      error.message,
    )
      ? CONNECTION_ERROR_MESSAGE
      : GENERIC_ERROR_MESSAGE;
  }
  // Client-side failures throw messages written for users (for example,
  // mapped Better Auth errors).
  if (error instanceof Error && error.message) return error.message;
  return GENERIC_ERROR_MESSAGE;
}
