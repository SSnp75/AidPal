import { describe, it, expect } from "vitest";
import { isAuthorizedCron } from "@/lib/cron-auth";

describe("isAuthorizedCron", () => {
  it("accepts the configured secret as a bearer token", () => {
    expect(isAuthorizedCron("Bearer s3cret-value", "s3cret-value")).toBe(true);
  });

  it("rejects a missing authorization header", () => {
    expect(isAuthorizedCron(null, "s3cret-value")).toBe(false);
  });

  it("rejects every request when the configured secret is empty or unset", () => {
    expect(isAuthorizedCron("Bearer ", "")).toBe(false);
    expect(isAuthorizedCron("Bearer ", undefined)).toBe(false);
    expect(isAuthorizedCron("Bearer s3cret-value", undefined)).toBe(false);
  });

  it("rejects a wrong token", () => {
    expect(isAuthorizedCron("Bearer s3cret-valuE", "s3cret-value")).toBe(false);
    expect(isAuthorizedCron("Bearer s3cret", "s3cret-value")).toBe(false);
    expect(isAuthorizedCron("Bearer s3cret-value extra", "s3cret-value")).toBe(false);
  });

  it("requires the Bearer scheme", () => {
    expect(isAuthorizedCron("s3cret-value", "s3cret-value")).toBe(false);
  });
});
