import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PROFILE_GRANTED_COLUMNS, PRIVACY_COLUMNS } from "@/lib/privacy-settings";
import { GROUP_CATEGORY_SLUGS } from "@/lib/validation";

const sql = readFileSync(resolve(process.cwd(), "supabase/schema.sql"), "utf8");

// Returns the text of the last "create or replace function public.<name>(" definition.
function lastDefinition(name: string): string {
  const start = sql.lastIndexOf(`create or replace function public.${name}(`);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = sql.indexOf("$$;", sql.indexOf("$$", start) + 2);
  return sql.slice(start, end);
}

function countOf(text: string): number {
  return sql.split(text).length - 1;
}

// These are SQL text checks. They confirm the schema source has the expected statements. They do
// not run the functions. Behavior (refused and accepted values) is tested in
// schema-privacy-behavior.test.ts on PGlite.
describe("private location and interests block (FEAT-L1), source text", () => {
  it("has the labeled banner", () => {
    expect(sql).toContain("-- Private location and interests (FEAT-L1). Incremental, idempotent.");
  });

  it("adds the three columns idempotently", () => {
    expect(sql).toContain(
      "alter table public.profiles add column if not exists location_country text references public.countries(code);"
    );
    expect(sql).toContain("alter table public.profiles add column if not exists location_city text;");
    expect(sql).toContain(
      "alter table public.profiles add column if not exists interests text[] not null default '{}';"
    );
  });

  it("defines the city and size constraints", () => {
    expect(sql).toContain("profiles_location_city_chk");
    expect(sql).toContain("char_length(location_city) between 1 and 100");
    expect(sql).toContain("profiles_interests_size_chk");
    expect(sql).toContain("check (cardinality(interests) <= 12)");
  });

  it("defines the guard trigger function and trigger", () => {
    expect(countOf("create or replace function public.guard_profile_privacy_settings(")).toBe(1);
    expect(sql).toContain("drop trigger if exists profiles_guard_privacy_settings on public.profiles;");
    expect(sql).toContain(
      "before insert or update of interests on public.profiles"
    );
    expect(lastDefinition("guard_profile_privacy_settings")).toContain("'22023'");
  });

  it("defines get_my_privacy_settings exactly once with the expected signature", () => {
    expect(countOf("create or replace function public.get_my_privacy_settings(")).toBe(1);
    expect(sql).toContain("create or replace function public.get_my_privacy_settings()");
    const body = lastDefinition("get_my_privacy_settings");
    expect(body).toContain("auth.uid()");
    expect(body).toContain("where p.id = auth.uid()");
    expect(body).toContain("'42501'");
  });

  it("defines set_my_privacy_settings exactly once with the expected signature", () => {
    expect(countOf("create or replace function public.set_my_privacy_settings(")).toBe(1);
    expect(sql).toContain(
      "create or replace function public.set_my_privacy_settings(_country text, _city text, _interests text[])"
    );
  });

  it("set_my_privacy_settings source contains each validation raise (text check only)", () => {
    const body = lastDefinition("set_my_privacy_settings");
    expect(body).toContain("'42501'");
    expect(body).toContain("'P0002'");
    for (const message of ["invalid country", "invalid city", "city needs country", "invalid interest"]) {
      expect(body).toContain(message);
    }
    expect(body.match(/'22023'/g)?.length).toBeGreaterThanOrEqual(4);
    expect(body).toContain("'^[A-Z]{2}$'");
  });

  it("set_my_privacy_settings writes only the caller's row", () => {
    const body = lastDefinition("set_my_privacy_settings");
    expect(body).toContain("where p.id = auth.uid()");
    expect(body).not.toMatch(/where\s+id\s*=\s*_/);
  });

  it("grants both privacy RPCs to authenticated and revokes them from anon", () => {
    expect(sql).toContain("revoke execute on function public.get_my_privacy_settings() from public, anon;");
    expect(sql).toContain("grant execute on function public.get_my_privacy_settings() to authenticated;");
    expect(sql).toContain(
      "revoke execute on function public.set_my_privacy_settings(text, text, text[]) from public, anon;"
    );
    expect(sql).toContain(
      "grant execute on function public.set_my_privacy_settings(text, text, text[]) to authenticated;"
    );
  });

  it("grants select on exactly the granted profile columns", () => {
    const match = sql.match(/grant select \(([^)]*)\) on public\.profiles to anon, authenticated;/);
    expect(match).not.toBeNull();
    const granted = match![1].split(",").map((c) => c.trim()).sort();
    expect(granted).toEqual([...PROFILE_GRANTED_COLUMNS].sort());
  });

  it("gives no grant on profiles that mentions a privacy column", () => {
    const grants = sql
      .split("\n")
      .filter((line) => /^\s*(grant|revoke)\b.*public\.profiles/.test(line));
    for (const line of grants) {
      for (const column of PRIVACY_COLUMNS) {
        expect(line).not.toContain(column);
      }
    }
  });

  it("keeps set_my_handle defined exactly once", () => {
    expect(countOf("create or replace function public.set_my_handle(")).toBe(1);
  });
});

describe("nearby events block (FEAT-L2)", () => {
  it("has the labeled banner", () => {
    expect(sql).toContain("-- Nearby events and groups (FEAT-L2). Incremental, idempotent.");
  });

  it("defines events_near_me exactly once", () => {
    expect(countOf("create or replace function public.events_near_me(")).toBe(1);
  });

  it("applies the group and event visibility checks and the group scope", () => {
    const body = lastDefinition("events_near_me");
    expect(body).toContain("public.can_read_group(g.id)");
    expect(body).toContain("public.can_read_event(e.id)");
    expect(body).toContain("auth.uid()");
    expect(body).toContain("e.scope = 'group'");
  });

  it("matches a city only for groups with a null country, in both branches", () => {
    const body = lastDefinition("events_near_me");
    const cityOnly = /\(g\.country_code is null and me\.city is not null\s+and lower\(btrim\(g\.city\)\) = lower\(btrim\(me\.city\)\)\)/g;
    expect(body.match(cityOnly)?.length).toBe(2);
    expect(body).toContain("(me.country is not null and g.country_code = me.country)");
  });
  it("grants events_near_me to authenticated and revokes it from anon", () => {
    expect(sql).toContain("revoke execute on function public.events_near_me() from public, anon;");
    expect(sql).toContain("grant execute on function public.events_near_me() to authenticated;");
  });

  it("seeds exactly the slugs in GROUP_CATEGORY_SLUGS", () => {
    const seed = sql.slice(
      sql.indexOf("insert into public.group_categories (slug, label) values"),
      sql.indexOf("on conflict (slug) do nothing", sql.indexOf("insert into public.group_categories (slug, label) values"))
    );
    const slugs = [...seed.matchAll(/\('([a-z-]+)',\s*'[^']*'\)/g)].map((m) => m[1]);
    expect([...slugs].sort()).toEqual([...GROUP_CATEGORY_SLUGS].sort());
  });
});
