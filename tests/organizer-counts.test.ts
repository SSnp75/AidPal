import { describe, it, expect } from "vitest";
import { formatCountsLine } from "@/lib/organizer-counts";

describe("formatCountsLine", () => {
  it("joins entries with a middle dot in key order", () => {
    expect(formatCountsLine("", { members: 4, moderators: 1 })).toBe("Members: 4 · Moderators: 1");
  });

  it("keeps the order of the keys it is given", () => {
    expect(formatCountsLine("", { moderators: 1, members: 4 })).toBe("Moderators: 1 · Members: 4");
  });

  it("gives the same output on every call for the same input", () => {
    const counts = { members: 0, moderators: 0 };
    expect(formatCountsLine("", counts)).toBe(formatCountsLine("", counts));
    expect(formatCountsLine("", counts)).toBe("Members: 0 · Moderators: 0");
  });

  it("uses the given separator", () => {
    expect(formatCountsLine("", { interested: 2, volunteers: 0 }, ", ")).toBe(
      "Interested: 2, Volunteers: 0"
    );
  });

  it("places a non-empty label before the entries", () => {
    expect(formatCountsLine("Group", { members: 3 })).toBe("Group: Members: 3");
  });
});
