import { escapePostgrestLike } from "@/lib/validation";

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 100;
export const SEARCH_LIMIT = 20;

export type ParsedSearchQuery =
  | { ok: true; term: string }
  | { ok: false; error: string };

/**
 * Validate a raw `q` search parameter and return a term that is safe to put
 * between the `%` wildcards of an ilike pattern. `%` and `_` are escaped with
 * a backslash (the default LIKE escape character) so they match literally.
 */
export function parseSearchQuery(raw: unknown): ParsedSearchQuery {
  const tooShort = { ok: false as const, error: "Type at least 2 characters to search." };
  if (typeof raw !== "string") return tooShort;
  const trimmed = raw.trim();
  if (trimmed.length < SEARCH_MIN_LENGTH) return tooShort;
  if (trimmed.length > SEARCH_MAX_LENGTH) {
    return {
      ok: false,
      error: `Search is limited to ${SEARCH_MAX_LENGTH} characters.`,
    };
  }
  const term = escapePostgrestLike(trimmed).replace(/[%_]/g, (ch) => `\\${ch}`);
  if (term.replace(/\\/g, "").length < SEARCH_MIN_LENGTH) return tooShort;
  return { ok: true, term };
}
