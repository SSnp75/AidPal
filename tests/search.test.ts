import { describe, it, expect } from "vitest";
import {
  parseSearchQuery,
  SEARCH_LIMIT,
  SEARCH_MAX_LENGTH,
  SEARCH_MIN_LENGTH,
} from "@/lib/search";

describe("parseSearchQuery", () => {
  it("exposes the documented limits", () => {
    expect(SEARCH_MIN_LENGTH).toBe(2);
    expect(SEARCH_MAX_LENGTH).toBe(100);
    expect(SEARCH_LIMIT).toBe(20);
  });

  it("rejects a single character", () => {
    expect(parseSearchQuery("a")).toEqual({
      ok: false,
      error: "Type at least 2 characters to search.",
    });
  });

  it("rejects empty and whitespace-only input", () => {
    expect(parseSearchQuery("").ok).toBe(false);
    expect(parseSearchQuery("   ").ok).toBe(false);
    expect(parseSearchQuery(undefined).ok).toBe(false);
  });

  it("trims surrounding whitespace", () => {
    expect(parseSearchQuery("  ab  ")).toEqual({ ok: true, term: "ab" });
  });

  it("escapes % and _ so they match literally", () => {
    expect(parseSearchQuery("100%_")).toEqual({ ok: true, term: "100\\%\\_" });
  });

  it("strips PostgREST filter characters", () => {
    expect(parseSearchQuery("a,b(c)")).toEqual({ ok: true, term: "a b c" });
  });

  it("rejects input that is only filter characters", () => {
    expect(parseSearchQuery("()").ok).toBe(false);
  });

  it("accepts exactly 100 characters and rejects 101", () => {
    expect(parseSearchQuery("a".repeat(100)).ok).toBe(true);
    expect(parseSearchQuery("a".repeat(101)).ok).toBe(false);
  });
});
