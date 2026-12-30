import { describe, it, expect } from "vitest";
import { validateAppealReason, appealActionFor } from "@/lib/appeals";

describe("validateAppealReason", () => {
  it("rejects an empty or whitespace-only reason", () => {
    expect(validateAppealReason("").ok).toBe(false);
    expect(validateAppealReason("   \n\t ").ok).toBe(false);
  });

  it("rejects a reason longer than 1000 characters", () => {
    expect(validateAppealReason("a".repeat(1001)).ok).toBe(false);
  });

  it("accepts 1000 characters and returns the trimmed value", () => {
    expect(validateAppealReason("  I was not spamming.  ")).toEqual({
      ok: true,
      value: "I was not spamming.",
    });
    expect(validateAppealReason("a".repeat(1000)).ok).toBe(true);
  });

  it("rejects non-string input", () => {
    expect(validateAppealReason(null).ok).toBe(false);
    expect(validateAppealReason(42).ok).toBe(false);
  });
});

describe("appealActionFor", () => {
  it("maps accept to restore and deny to suspend", () => {
    expect(appealActionFor("accept")).toBe("restore");
    expect(appealActionFor("deny")).toBe("suspend");
  });
});
