import { describe, it, expect } from "vitest";
import { RECOMMENDED_NOTICE, inviterLabel } from "@/lib/invites";

describe("RECOMMENDED_NOTICE", () => {
  it("tells the owner or moderator the invitee will see the invite", () => {
    expect(RECOMMENDED_NOTICE).toBe("Recommended. The invitee will see it.");
  });
});

describe("inviterLabel", () => {
  it("prefers the @handle when set", () => {
    expect(inviterLabel("alice_01", "Alice Smith")).toBe("@alice_01");
  });

  it("falls back to the display name when there is no handle", () => {
    expect(inviterLabel(null, "Alice Smith")).toBe("Alice Smith");
  });

  it("uses a generic label when neither is set", () => {
    expect(inviterLabel(null, null)).toBe("a group member");
  });

  it("treats an empty handle as not set", () => {
    expect(inviterLabel("", "Alice Smith")).toBe("Alice Smith");
  });
});
