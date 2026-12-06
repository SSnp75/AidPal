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

describe("profile handle block (FEAT-H1)", () => {
  it("has the labeled banner", () => {
    expect(sql).toContain("-- Profile handle (FEAT-H1). Incremental, idempotent.");
  });

  it("defines set_my_handle exactly once", () => {
    const count = sql.split("create or replace function public.set_my_handle(").length - 1;
    expect(count).toBe(1);
  });

  it("set_my_handle scopes the write to the caller", () => {
    const body = lastDefinition("set_my_handle");
    expect(body).toContain("auth.uid()");
    expect(body).toContain("22023");
    expect(body).toContain("where id = auth.uid()");
  });

  it("adds the unique index and the format check constraint", () => {
    expect(sql).toContain("profiles_handle_key");
    expect(sql).toContain("profiles_handle_format");
  });

  it("grants set_my_handle to authenticated only", () => {
    expect(sql).toContain("grant execute on function public.set_my_handle(text) to authenticated;");
  });
});
