/**
 * Password managers guess what a field is from its label, so app data such as
 * a term called "Name" gets identity suggestions. The `autocomplete` token is
 * the opt-in: a field that declares a real token (`email`, `given-name`,
 * `current-password`, ...) stays fillable, as do email, phone, and password
 * inputs that leave it unset; anything else is marked as app data
 * for 1Password, LastPass, Bitwarden, Dashlane, and browser autofill.
 */
export function autofillProps(autoComplete: string | undefined, type?: string) {
  if (autoComplete === undefined && type === "password") return {};
  // An email or phone input is identity data unless it says otherwise.
  const token =
    autoComplete ?? (type === "email" || type === "tel" ? type : undefined);
  if (token && token !== "off") return { autoComplete: token };
  return {
    autoComplete: "off",
    "data-1p-ignore": "true",
    "data-lpignore": "true",
    "data-bwignore": "true",
    "data-form-type": "other",
  };
}
