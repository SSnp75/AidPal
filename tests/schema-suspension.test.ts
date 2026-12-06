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

// Returns the text of the last "create policy <name>" definition.
function lastPolicy(name: string): string {
  const start = sql.lastIndexOf(`create policy ${name} `);
  expect(start).toBeGreaterThanOrEqual(0);
  return sql.slice(start, sql.indexOf(";", start));
}

describe("group member suspension block (FEAT-S1)", () => {
  it("has the labeled banner", () => {
    expect(sql).toContain("-- Group member suspension (FEAT-S1). Incremental, idempotent.");
  });

  it("suspend_group_member sets a 3-day end time", () => {
    expect(lastDefinition("suspend_group_member")).toContain("interval '3 days'");
  });

  it("posts_insert and comments_insert reject suspended members", () => {
    expect(lastPolicy("posts_insert")).toContain("is_group_member_suspended");
    expect(lastPolicy("comments_insert")).toContain("is_group_member_suspended");
  });

  it.each([
    "is_group_member_suspended",
    "my_group_suspension_until",
    "suspend_group_member",
    "lift_group_member_suspension",
  ])("defines %s exactly once", (name) => {
    const count = sql.split(`create or replace function public.${name}(`).length - 1;
    expect(count).toBe(1);
  });

  it("creates group_member_suspensions idempotently", () => {
    expect(sql).toContain("create table if not exists public.group_member_suspensions");
  });
});
