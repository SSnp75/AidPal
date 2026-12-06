import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const sql = readFileSync(resolve(process.cwd(), "supabase/schema.sql"), "utf8");

// Returns the text of the last "create or replace function public.<name>(" definition.
function lastDefinition(name: string): string {
  const start = sql.lastIndexOf(`create or replace function public.${name}(`);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = sql.indexOf("$$;", sql.indexOf("$$", start) + 2);
  return sql.slice(start, end);
}

describe("comment moderation and private-group suspension (FEAT-001)", () => {
  it("set_comment_status uses the owner-or-moderator rule", () => {
    const body = lastDefinition("set_comment_status");
    expect(body).toContain("can_moderate_group(v_group)");
    expect(body).not.toContain("can_moderate_content(v_group)");
  });

  it("guard_content_status lets contributors change post status only", () => {
    const body = lastDefinition("guard_content_status");
    expect(body).toContain("tg_table_name = 'posts' and public.can_moderate_content");
    expect(body).not.toContain("in ('posts','comments')");
  });

  it("can_read_comment visibility is unchanged", () => {
    expect(lastDefinition("can_read_comment")).toContain("can_moderate_content");
  });

  it("suspend_group_member refuses private groups", () => {
    const body = lastDefinition("suspend_group_member");
    expect(body).toContain("is_private");
    expect(body).toContain("private groups");
  });

  it("lift_group_member_suspension refuses private groups", () => {
    const body = lastDefinition("lift_group_member_suspension");
    expect(body).toContain("is_private");
    expect(body).toContain("private groups");
  });
});
