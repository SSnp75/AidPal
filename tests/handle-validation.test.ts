import { describe, it, expect } from "vitest";
import { validateHandle, normalizeHandle, HANDLE_PATTERN } from "@/lib/validation";

const HANDLE_ERROR =
  "Handle must be 3-20 characters: letters, numbers, or underscores, starting with a letter.";

describe("validateHandle", () => {
  it("rejects a 2-character handle", () => {
    expect(validateHandle("ab")).toEqual({ ok: false, error: HANDLE_ERROR });
  });

  it("accepts a 3-character handle", () => {
    expect(validateHandle("abc")).toEqual({ ok: true });
  });

  it("accepts a 20-character handle", () => {
    expect(validateHandle("a" + "b".repeat(19))).toEqual({ ok: true });
  });

  it("rejects a 21-character handle", () => {
    expect(validateHandle("a" + "b".repeat(20))).toEqual({ ok: false, error: HANDLE_ERROR });
  });

  it("rejects a leading digit", () => {
    expect(validateHandle("1abc")).toEqual({ ok: false, error: HANDLE_ERROR });
  });

  it("rejects a leading underscore", () => {
    expect(validateHandle("_abc")).toEqual({ ok: false, error: HANDLE_ERROR });
  });

  it("rejects a hyphen", () => {
    expect(validateHandle("ab-cd")).toEqual({ ok: false, error: HANDLE_ERROR });
  });

  it("rejects a space inside the handle", () => {
    expect(validateHandle("ab cd")).toEqual({ ok: false, error: HANDLE_ERROR });
  });

  it("rejects a non-string", () => {
    expect(validateHandle(undefined)).toEqual({ ok: false, error: HANDLE_ERROR });
    expect(validateHandle(null)).toEqual({ ok: false, error: HANDLE_ERROR });
    expect(validateHandle(123)).toEqual({ ok: false, error: HANDLE_ERROR });
  });

  it("accepts uppercase input, which normalizes to lowercase", () => {
    expect(validateHandle("Alice_01")).toEqual({ ok: true });
    expect(normalizeHandle("  Alice_01  ")).toBe("alice_01");
  });

  it("trims surrounding whitespace before checking the length", () => {
    expect(validateHandle("  abc  ")).toEqual({ ok: true });
  });
});

describe("HANDLE_PATTERN", () => {
  it("matches only lowercase, letter-first, 3-20 characters", () => {
    expect(HANDLE_PATTERN.test("abc")).toBe(true);
    expect(HANDLE_PATTERN.test("Abc")).toBe(false);
    expect(HANDLE_PATTERN.test("ab")).toBe(false);
  });
});
