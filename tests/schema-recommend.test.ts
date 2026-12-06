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

describe("recommended invites block (FEAT-R1)", () => {
  it("has the labeled banner", () => {
    expect(sql).toContain("-- Recommended invites (FEAT-R1). Incremental, idempotent.");
  });

  it.each(["recommend_group_invite", "my_group_invite_cards"])(
    "defines %s exactly once",
    (name) => {
      const count = sql.split(`create or replace function public.${name}(`).length - 1;
      expect(count).toBe(1);
    }
  );

  it("recommend_group_invite requires owner or moderator and reads no account data", () => {
    const body = lastDefinition("recommend_group_invite");
    expect(body).toContain("can_moderate_group(_group)");
    expect(body).not.toContain("auth.users");
  });

  it("my_group_invite_cards returns only the caller's own ready invites", () => {
    const body = lastDefinition("my_group_invite_cards");
    expect(body).toContain("lower(auth.jwt() ->> 'email')");
    expect(body).toContain("i.status = 'ready'");
  });

  it("my_group_invite_cards exposes no invitee account fields", () => {
    const body = lastDefinition("my_group_invite_cards");
    expect(body).not.toContain("u.email");
    expect(body).not.toContain("auth.users");
  });

  it("my_group_invites keeps its original return shape", () => {
    expect(lastDefinition("my_group_invites")).toContain(
      "returns table (invite_id uuid, group_name text)"
    );
  });
});
