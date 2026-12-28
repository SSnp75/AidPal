// Limits are enforced in the database (rate_limit_check, supabase/schema.sql), so direct
// PostgREST inserts are limited too. These constants document the limits for the UI and tests.

/** SQLSTATE that the database raises when a rate limit is reached. */
export const RATE_LIMIT_SQLSTATE = "53400";

export const RATE_LIMITS = {
  postOrComment: { limit: 20, window: "1 hour" },
  invite: { limit: 30, window: "1 day" },
  report: { limit: 10, window: "1 hour" },
} as const;

const RATE_LIMIT_MESSAGE = "You are doing that too quickly. Try again later.";

/** Returns the message for a rate-limit error code, or null for any other code. */
export function rateLimitMessage(code: string | undefined): string | null {
  return code === RATE_LIMIT_SQLSTATE ? RATE_LIMIT_MESSAGE : null;
}
