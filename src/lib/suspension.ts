// Group member suspension rules for the UI. These mirror suspend_group_member and
// lift_group_member_suspension in supabase/schema.sql. The database makes the real
// decision; these checks only decide which buttons to show.

export const SUSPENSION_DAYS = 3;

// The viewer's authority in one group: the owner, a moderator (group_members role),
// a contributor acting under the database moderation rule, or none.
export type SuspensionActor = "owner" | "moderator" | "contributor" | null;

export type MemberRole = "owner" | "moderator" | "member";

// An owner may suspend any member except the owner. A moderator or contributor may
// suspend only role "member". Nobody suspends themselves.
export function canSuspendMember(
  actor: SuspensionActor,
  targetRole: MemberRole,
  isSelf: boolean
): boolean {
  if (isSelf || actor === null || targetRole === "owner") return false;
  if (actor === "owner") return true;
  return targetRole === "member";
}

// The person who imposed the suspension, or anyone with moderation authority in the group.
export function canLiftSuspension(actor: SuspensionActor, imposedByViewer: boolean): boolean {
  return imposedByViewer || actor !== null;
}

// UTC on both server and client, so server-rendered text matches the client.
const untilFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatSuspendedUntil(iso: string): string {
  return `${untilFormatter.format(new Date(iso))} UTC`;
}
