/** Pure password-reset helpers. No network, no side effects. */

/** Same message for known and unknown emails, so the form does not reveal accounts. */
export const RESET_REQUEST_NOTICE =
  "If an account exists for that email, a reset link is on its way. Check your inbox and spam folder.";

/** Where the auth callback sends the user after verifying an email OTP. */
export function recoveryRedirectPath(type: string | null): "/reset-password" | "/auth/verified" {
  return type === "recovery" ? "/reset-password" : "/auth/verified";
}
