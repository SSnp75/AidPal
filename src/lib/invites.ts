/** Reply to an owner or moderator when an existing pending invite is recommended. */
export const RECOMMENDED_NOTICE =
  "Recommended. The invite will appear for the invitee once it is ready.";

/**
 * Names the inviter on a recommended invite: the @handle when set, else a generic label.
 * Display names are never shown on the invite card.
 */
export function inviterLabel(handle: string | null): string {
  if (handle) return `@${handle}`;
  return "a group member";
}
