import { z } from "zod";

const REQUIRED = "Please fill out this field.";

export const newPasswordSchema = z
  .string()
  .nonempty(REQUIRED)
  .min(8, "Password must be at least 8 characters long.");

export const confirmPasswordSchema = z.string().nonempty(REQUIRED);

/** The issue to report when `confirmPassword` differs from the new password. */
export const PASSWORDS_DIFFER_ERROR = {
  path: ["confirmPassword"],
  message: "Passwords don't match.",
};
