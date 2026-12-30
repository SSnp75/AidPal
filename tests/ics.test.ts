import { describe, it, expect } from "vitest";
import { buildEventIcs, eventIcsStatus, type IcsEvent } from "@/lib/ics";

const baseEvent: IcsEvent = {
  id: "11111111-2222-4333-8444-555555555555",
  title: "Food drive",
  description: null,
  location: null,
  starts_at: "2024-01-15T10:00:00Z",
  ends_at: "2024-01-15T12:30:00+00:00",
};
const siteUrl = "https://aidpal.example";
const now = new Date("2024-01-01T08:00:00Z");

// Joins folded continuation lines back onto their logical line (RFC 5545 3.1).
function unfold(text: string): string {
  return text.replace(/\r\n /g, "");
}

describe("buildEventIcs", () => {
  it("uses CRLF on every line and starts with BEGIN:VCALENDAR", () => {
    const ics = buildEventIcs(baseEvent, siteUrl, now);

    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    // Every LF must be preceded by CR.
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("writes the required properties in UTC basic format", () => {
    const ics = buildEventIcs(baseEvent, siteUrl, now);
    const lines = ics.split("\r\n");

    expect(lines).toContain("VERSION:2.0");
    expect(lines).toContain("PRODID:-//AidPal//Events//EN");
    expect(lines).toContain("CALSCALE:GREGORIAN");
    expect(lines).toContain(`UID:${baseEvent.id}@aidpal`);
    expect(lines).toContain("DTSTAMP:20240101T080000Z");
    expect(lines).toContain("DTSTART:20240115T100000Z");
    expect(lines).toContain("DTEND:20240115T123000Z");
    expect(lines).toContain("SUMMARY:Food drive");
    expect(lines).toContain(`URL:${siteUrl}/events/${baseEvent.id}`);
    expect(lines).toContain("END:VEVENT");
  });

  it("sets DTEND to starts_at plus one hour when ends_at is null", () => {
    const ics = buildEventIcs({ ...baseEvent, ends_at: null }, siteUrl, now);

    expect(ics.split("\r\n")).toContain("DTSTART:20240115T100000Z");
    expect(ics.split("\r\n")).toContain("DTEND:20240115T110000Z");
  });

  it("omits DESCRIPTION and LOCATION when they are absent", () => {
    const ics = buildEventIcs(baseEvent, siteUrl, now);

    expect(ics).not.toContain("DESCRIPTION:");
    expect(ics).not.toContain("LOCATION:");
  });

  it("includes DESCRIPTION and LOCATION when present", () => {
    const ics = buildEventIcs(
      { ...baseEvent, description: "Bring boxes", location: "Hall A" },
      siteUrl,
      now
    );
    const lines = ics.split("\r\n");

    expect(lines).toContain("DESCRIPTION:Bring boxes");
    expect(lines).toContain("LOCATION:Hall A");
  });

  it("escapes backslash, semicolon, comma, and newline in TEXT values", () => {
    const ics = buildEventIcs(
      {
        ...baseEvent,
        title: "Pack, sort; label \\ check",
        description: "first line\nsecond line\r\nthird",
      },
      siteUrl,
      now
    );
    const lines = ics.split("\r\n");

    expect(lines).toContain("SUMMARY:Pack\\, sort\\; label \\\\ check");
    expect(lines).toContain("DESCRIPTION:first line\\nsecond line\\nthird");
  });

  it("folds lines longer than 75 octets and never splits a multi-byte character", () => {
    const title = "é".repeat(60); // 120 UTF-8 octets
    const ics = buildEventIcs({ ...baseEvent, title }, siteUrl, now);
    const physical = ics.split("\r\n").slice(0, -1);

    for (const line of physical) {
      expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
    }

    const summaryIndex = physical.findIndex((line) => line.startsWith("SUMMARY:"));
    const continuation = physical[summaryIndex + 1];
    expect(continuation.startsWith(" ")).toBe(true);

    expect(unfold(ics).split("\r\n")).toContain(`SUMMARY:${title}`);
  });

  it("keeps short lines unfolded", () => {
    const ics = buildEventIcs(baseEvent, siteUrl, now);

    for (const line of ics.split("\r\n")) {
      expect(line.startsWith(" ")).toBe(false);
    }
  });
});

describe("eventIcsStatus", () => {
  it("returns 404 for a null event", () => {
    expect(eventIcsStatus(null)).toBe(404);
  });

  it("returns 404 when starts_at is null", () => {
    expect(eventIcsStatus({ starts_at: null })).toBe(404);
  });

  it("returns 200 when starts_at is set", () => {
    expect(eventIcsStatus({ starts_at: "2024-01-15T10:00:00Z" })).toBe(200);
  });
});
