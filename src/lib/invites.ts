/** Reply to an owner or moderator when an existing pending invite is recommended. */
export const RECOMMENDED_NOTICE = "Recommended. The invitee will see it.";

/**
 * Names the inviter on a recommended invite: the @handle when set, else the display
 * name, else a generic label.
 */
export function inviterLabel(handle: string | null, name: string | null): string {
  if (handle) return `@${handle}`;
  if (name) return name;
  return "a group member";
}
