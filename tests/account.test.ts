import { describe, it, expect } from "vitest";
import { isDeleteConfirmation, buildExportFileName, exportStatus } from "@/lib/account";

describe("isDeleteConfirmation", () => {
  it("accepts DELETE with surrounding spaces", () => {
    expect(isDeleteConfirmation("DELETE")).toBe(true);
    expect(isDeleteConfirmation("  DELETE  ")).toBe(true);
  });

  it("rejects other casing, empty text, and non-strings", () => {
    expect(isDeleteConfirmation("delete")).toBe(false);
    expect(isDeleteConfirmation("")).toBe(false);
    expect(isDeleteConfirmation("   ")).toBe(false);
    expect(isDeleteConfirmation("DELETE me")).toBe(false);
    expect(isDeleteConfirmation(null)).toBe(false);
    expect(isDeleteConfirmation(undefined)).toBe(false);
    expect(isDeleteConfirmation(["DELETE"])).toBe(false);
    expect(isDeleteConfirmation(1)).toBe(false);
  });
});

describe("buildExportFileName", () => {
  it("uses the UTC date", () => {
    expect(buildExportFileName(new Date("2025-03-09T23:30:00Z"))).toBe("aidpal-data-2025-03-09.json");
    expect(buildExportFileName(new Date("2025-12-31T00:00:00Z"))).toBe("aidpal-data-2025-12-31.json");
  });
});

describe("exportStatus", () => {
  it("returns 401 for a missing or empty user id", () => {
    expect(exportStatus(null)).toBe(401);
    expect(exportStatus("")).toBe(401);
  });

  it("returns 200 for a signed-in user id", () => {
    expect(exportStatus("11111111-1111-4111-8111-111111111111")).toBe(200);
  });
});
