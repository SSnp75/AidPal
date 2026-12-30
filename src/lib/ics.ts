// RFC 5545 iCalendar output for a single event. Pure: no I/O, no Supabase.

const CRLF = "\r\n";
const ONE_HOUR_MS = 60 * 60 * 1000;
const MAX_LINE_OCTETS = 75;

export type IcsEvent = {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string | null;
};

// 200 when the event can be expressed as a calendar entry, 404 otherwise.
export function eventIcsStatus(event: { starts_at: string | null } | null): 200 | 404 {
  return event && event.starts_at ? 200 : 404;
}

// Formats a Date as the UTC basic form, for example 20240131T093000Z.
function formatUtc(date: Date): string {
  return date.toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z";
}

// Escapes a TEXT value per RFC 5545 section 3.3.11.
function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

// Folds one content line so that no physical line exceeds 75 octets. Continuation
// lines start with a single space, which counts toward their 75 octets. Characters
// are never split, so a multi-byte character moves whole to the next line.
function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= MAX_LINE_OCTETS) return line;

  const pieces: string[] = [];
  let current = "";
  let currentOctets = 0;
  let limit = MAX_LINE_OCTETS;

  for (const char of line) {
    const octets = encoder.encode(char).length;
    if (currentOctets + octets > limit) {
      pieces.push(current);
      current = "";
      currentOctets = 0;
      limit = MAX_LINE_OCTETS - 1;
    }
    current += char;
    currentOctets += octets;
  }
  pieces.push(current);

  return pieces.join(CRLF + " ");
}

export function buildEventIcs(event: IcsEvent, siteUrl: string, now: Date): string {
  const start = new Date(event.starts_at);
  const end = event.ends_at
    ? new Date(event.ends_at)
    : new Date(start.getTime() + ONE_HOUR_MS);

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AidPal//Events//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${event.id}@aidpal`,
    `DTSTAMP:${formatUtc(now)}`,
    `DTSTART:${formatUtc(start)}`,
    `DTEND:${formatUtc(end)}`,
    `SUMMARY:${escapeText(event.title)}`,
  ];

  if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);

  lines.push(`URL:${siteUrl}/events/${event.id}`, "END:VEVENT", "END:VCALENDAR");

  return lines.map(foldLine).join(CRLF) + CRLF;
}
