import { describe, it, expect } from "vitest";
import { RECOMMENDED_NOTICE, inviterLabel } from "@/lib/invites";

describe("RECOMMENDED_NOTICE", () => {
  it("says the invitee will see the invite once it is ready, without revealing account status", () => {
    expect(RECOMMENDED_NOTICE).toBe("Recommended. The invitee will see it once the invite is ready.");
  });
});

describe("inviterLabel", () => {
  it("prefers the @handle when set", () => {
    expect(inviterLabel("alice_01")).toBe("@alice_01");
  });

  it("falls back to a generic label when there is no handle", () => {
    expect(inviterLabel(null)).toBe("a group member");
  });

  it("treats an empty handle as not set", () => {
    expect(inviterLabel("")).toBe("a group member");
  });
});
