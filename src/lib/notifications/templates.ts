export interface NotificationRow {
  kind: string;
  payload: Record<string, unknown>;
  recipient_email: string | null;
}

// Returns the link a queued notification points to. Email and Web Push both use it.
export function notificationLink(row: Pick<NotificationRow, "kind" | "payload">, siteUrl: string): string {
  const base = siteUrl.replace(/\/+$/, "");
  switch (row.kind) {
    case "invite":
    case "reply":
      return `${base}/groups/${idOf(row.payload.group_id)}`;
    case "event_reminder":
      return `${base}/events/${idOf(row.payload.event_id)}`;
    default:
      throw new Error(`Unknown notification kind: ${row.kind}`);
  }
}

// Builds the subject and body for one queued notification. The text is fixed and holds only a link
// built from ids in the payload. No user-written text (post bodies, names, invite notes) is included.
export function renderNotification(
  row: NotificationRow,
  siteUrl: string
): { subject: string; text: string } {
  const link = notificationLink(row, siteUrl);
  switch (row.kind) {
    case "invite":
      return {
        subject: "You are invited to a group on AidPal",
        text: `You have an invitation to join a group on AidPal.\n\nOpen the group: ${link}\n`,
      };
    case "reply":
      return {
        subject: "Someone replied to your post on AidPal",
        text: `Someone replied to your post on AidPal.\n\nSee the reply: ${link}\n`,
      };
    case "event_reminder":
      return {
        subject: "An event you follow starts within 24 hours",
        text: `An event you are interested in or volunteering for starts within 24 hours.\n\nOpen the event: ${link}\n`,
      };
    default:
      throw new Error(`Unknown notification kind: ${row.kind}`);
  }
}

function idOf(value: unknown): string {
  if (typeof value !== "string" || value === "") {
    throw new Error("Notification payload is missing an id");
  }
  return encodeURIComponent(value);
}
