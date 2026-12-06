import { describe, it, expect } from "vitest";
import {
  SUSPENSION_DAYS,
  canSuspendMember,
  canLiftSuspension,
  formatSuspendedUntil,
} from "@/lib/suspension";

describe("suspension rules", () => {
  it("uses a 3-day suspension", () => {
    expect(SUSPENSION_DAYS).toBe(3);
  });

  it("lets an owner suspend a moderator and a member, but not the owner or self", () => {
    expect(canSuspendMember("owner", "moderator", false)).toBe(true);
    expect(canSuspendMember("owner", "member", false)).toBe(true);
    expect(canSuspendMember("owner", "owner", false)).toBe(false);
    expect(canSuspendMember("owner", "member", true)).toBe(false);
  });

  it("lets a moderator or contributor suspend a member only", () => {
    expect(canSuspendMember("moderator", "member", false)).toBe(true);
    expect(canSuspendMember("moderator", "moderator", false)).toBe(false);
    expect(canSuspendMember("moderator", "owner", false)).toBe(false);
    expect(canSuspendMember("contributor", "member", false)).toBe(true);
    expect(canSuspendMember("contributor", "moderator", false)).toBe(false);
    expect(canSuspendMember("contributor", "owner", false)).toBe(false);
  });

  it("never lets a viewer with no authority suspend", () => {
    expect(canSuspendMember(null, "member", false)).toBe(false);
  });

  it("lets the imposer lift a suspension even without group authority", () => {
    expect(canLiftSuspension(null, true)).toBe(true);
    expect(canLiftSuspension(null, false)).toBe(false);
    expect(canLiftSuspension("contributor", false)).toBe(true);
  });

  it("formats the end time in UTC with a stable date", () => {
    const label = formatSuspendedUntil("2026-06-12T03:00:00Z");
    expect(label).toContain("12 Jun 2026");
    expect(label.endsWith("UTC")).toBe(true);
  });
});
