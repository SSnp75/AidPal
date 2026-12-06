import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CONTRIBUTOR_THRESHOLD } from "@/lib/contributor";

describe("contributor threshold", () => {
  it("matches public.contributor_threshold() in supabase/schema.sql", () => {
    const sql = readFileSync(resolve(process.cwd(), "supabase/schema.sql"), "utf8");
    const match = sql.match(/function public\.contributor_threshold\(\)[\s\S]*?select\s+(\d+)/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBe(CONTRIBUTOR_THRESHOLD);
  });
});
