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
  it("keeps the threshold literal in contributor_threshold() only", () => {
    const sql = readFileSync(resolve(process.cwd(), "supabase/schema.sql"), "utf8");
    expect(sql.match(/>=\s*10\b/g)).toBeNull();
    expect(sql.match(/select 10;/g)).toHaveLength(1);
  });

  it("defines can_moderate_content once", () => {
    const sql = readFileSync(resolve(process.cwd(), "supabase/schema.sql"), "utf8");
    expect(sql.match(/create or replace function public\.can_moderate_content\(/g)).toHaveLength(1);
  });
  it("excludes groups the contributor created from the post moderation rule", () => {
    const sql = readFileSync(resolve(process.cwd(), "supabase/schema.sql"), "utf8");
    const start = sql.indexOf("create or replace function public.can_moderate_content(");
    const body = sql.slice(start, sql.indexOf("$$;", sql.indexOf("$$", start) + 2));
    expect(body).toContain("coalesce(g.created_by, g.owner_id) <> auth.uid()");
    expect(body).toContain("public.is_contributor(auth.uid())");
  });
});
