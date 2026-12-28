import { describe, it, expect } from "vitest";
import { RATE_LIMITS, RATE_LIMIT_SQLSTATE, rateLimitMessage } from "@/lib/rate-limit";

describe("rateLimitMessage", () => {
  it("returns the quick-retry message for SQLSTATE 53400", () => {
    expect(rateLimitMessage("53400")).toBe("You are doing that too quickly. Try again later.");
  });

  it("returns null for other codes and for no code", () => {
    expect(rateLimitMessage("23505")).toBeNull();
    expect(rateLimitMessage("42501")).toBeNull();
    expect(rateLimitMessage(undefined)).toBeNull();
  });
});

describe("rate limit constants", () => {
  it("uses the SQLSTATE that rate_limit_check raises", () => {
    expect(RATE_LIMIT_SQLSTATE).toBe("53400");
  });

  it("lists the three limits from the schema", () => {
    expect(RATE_LIMITS).toEqual({
      postOrComment: { limit: 20, window: "1 hour" },
      invite: { limit: 30, window: "1 day" },
      report: { limit: 10, window: "1 hour" },
    });
  });
});
