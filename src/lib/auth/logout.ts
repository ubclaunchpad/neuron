"use client";

import { authClient } from "./client";

let isLoggingOut = false;

/**
 * True once a logout has started. The session is already gone by the time the
 * page reloads, so unsaved-changes prompts must not ask: cancelling would leave
 * a signed-out tab showing the previous user's data.
 */
export function isLoggingOutNow(): boolean {
  return isLoggingOut;
}

/**
 * Signs the user out and redirects to the login page.
 * Guarded to avoid repeated calls when multiple requests fail at once.
 */
export async function forceLogout() {
  if (typeof window === "undefined" || isLoggingOut) return;
  isLoggingOut = true;

  try {
    await authClient.signOut();
  } catch (error) {
    console.warn("Failed to sign out cleanly:", error);
  }

  window.location.replace("/auth/login");
}
