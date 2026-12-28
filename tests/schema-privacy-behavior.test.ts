import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Behavioral tests: load supabase/schema.sql into an in-process Postgres (PGlite) and call
// the privacy RPCs. Only a small stub of the Supabase auth and storage schemas is added, so
// the real function bodies, grants, and column privileges run as written.
const SCHEMA_SQL = readFileSync(resolve(process.cwd(), "supabase/schema.sql"), "utf8");
const COUNTRIES_SEED_SQL = readFileSync(resolve(process.cwd(), "supabase/seeds/countries.sql"), "utf8");

const SUPABASE_STUB = `
create extension if not exists pgcrypto;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid default gen_random_uuid() primary key, bucket_id text, name text, owner uuid
);
create or replace function storage.foldername(name text) returns text[]
  language sql immutable as $$ select string_to_array(name, '/') $$;
create schema if not exists cron;
create table if not exists cron.job (jobid bigint, jobname text);
create or replace function cron.schedule(text, text, text) returns bigint
  language sql as $$ select 1::bigint $$;
create or replace function cron.unschedule(bigint) returns boolean
  language sql as $$ select true $$;
`;

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";

let db: PGlite;

function nearbyIds(rows: unknown[]): string[] {
  return (rows as { item_id: string }[]).map((r) => r.item_id);
}

// Runs one statement as the given Supabase role and user, then resets the role.
async function asUser(role: "anon" | "authenticated", userId: string | null, sql: string, params: unknown[] = []) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId ?? ""]);
  await db.query("select set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ sub: userId ?? undefined, role }),
  ]);
  await db.exec(`set role ${role}`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role");
  }
}

async function expectSqlstate(promise: Promise<unknown>, code: string, message?: string) {
  const error = await promise.then(
    () => null,
    (e: { code?: string; message?: string }) => e
  );
  expect(error, `expected SQLSTATE ${code}`).not.toBeNull();
  expect(error?.code).toBe(code);
  if (message) expect(error?.message).toContain(message);
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_STUB);
  // The schema seeds friend_of_places with country codes, so the countries table must hold
  // rows before the schema runs. Its DDL is taken from schema.sql, and its rows come from the
  // real seed file (supabase/seeds/countries.sql).
  const countriesDdl = SCHEMA_SQL.match(/create table if not exists public\.countries \([\s\S]*?\n\);/)?.[0];
  expect(countriesDdl).toBeTruthy();
  await db.exec(countriesDdl!);
  await db.exec(COUNTRIES_SEED_SQL);
  await db.exec(SCHEMA_SQL);
  await db.exec(`
    insert into auth.users (id, email) values ('${USER_A}', 'a@example.test'), ('${USER_B}', 'b@example.test');
    insert into public.profiles (id, display_name) values ('${USER_A}', 'Asha'), ('${USER_B}', 'Bina');
  `);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("set_my_privacy_settings (behavior on a real Postgres engine)", () => {
  it("accepts a good country, city, and interest list and stores it for the caller", async () => {
    await asUser("authenticated", USER_A, "select set_my_privacy_settings($1, $2, $3::text[])", [
      "np",
      "Kathmandu",
      ["health", "education", "health"],
    ]);
    const result = await asUser("authenticated", USER_A, "select * from get_my_privacy_settings()");
    expect(result.rows).toEqual([
      { location_country: "NP", location_city: "Kathmandu", interests: ["education", "health"] },
    ]);
  });

  it("accepts an empty selection, which clears all three values", async () => {
    await asUser("authenticated", USER_A, "select set_my_privacy_settings(null, null, '{}'::text[])");
    const result = await asUser("authenticated", USER_A, "select * from get_my_privacy_settings()");
    expect(result.rows).toEqual([{ location_country: null, location_city: null, interests: [] }]);
  });

  it("refuses a country code that is not in the countries table", async () => {
    await expectSqlstate(
      asUser("authenticated", USER_A, "select set_my_privacy_settings($1, null, '{}'::text[])", ["XX"]),
      "22023",
      "invalid country"
    );
  });

  it("refuses a malformed country code", async () => {
    await expectSqlstate(
      asUser("authenticated", USER_A, "select set_my_privacy_settings($1, null, '{}'::text[])", ["NPL"]),
      "22023",
      "invalid country"
    );
  });

  it("refuses a city longer than 100 characters", async () => {
    await expectSqlstate(
      asUser("authenticated", USER_A, "select set_my_privacy_settings($1, $2, '{}'::text[])", [
        "NP",
        "x".repeat(101),
      ]),
      "22023",
      "invalid city"
    );
  });

  it("refuses a city without a country", async () => {
    await expectSqlstate(
      asUser("authenticated", USER_A, "select set_my_privacy_settings(null, $1, '{}'::text[])", ["Kathmandu"]),
      "22023",
      "city needs country"
    );
  });

  it("refuses an interest slug that is not a group category", async () => {
    await expectSqlstate(
      asUser("authenticated", USER_A, "select set_my_privacy_settings($1, null, $2::text[])", ["NP", ["nope"]]),
      "22023",
      "invalid interest"
    );
  });

  it("refuses an interest slug with the wrong case", async () => {
    await expectSqlstate(
      asUser("authenticated", USER_A, "select set_my_privacy_settings($1, null, $2::text[])", ["NP", ["Health"]]),
      "22023",
      "invalid interest"
    );
  });

  it("leaves the stored values unchanged after a refused write", async () => {
    await asUser("authenticated", USER_A, "select set_my_privacy_settings($1, $2, $3::text[])", [
      "NP",
      "Kathmandu",
      ["health"],
    ]);
    await expectSqlstate(
      asUser("authenticated", USER_A, "select set_my_privacy_settings($1, null, $2::text[])", ["IN", ["nope"]]),
      "22023"
    );
    const result = await asUser("authenticated", USER_A, "select * from get_my_privacy_settings()");
    expect(result.rows).toEqual([
      { location_country: "NP", location_city: "Kathmandu", interests: ["health"] },
    ]);
  });

  it("refuses an anonymous caller", async () => {
    await expectSqlstate(
      asUser("anon", null, "select set_my_privacy_settings('NP', null, '{}'::text[])"),
      "42501"
    );
  });
});

describe("events_near_me matches on country or city (behavior)", () => {
  // Seeded as the postgres role, which bypasses RLS, so each row's visibility is set directly.
  const GROUP_COUNTRY_NP = "30000000-0000-4000-8000-000000000001";
  const GROUP_CITY_ONLY = "30000000-0000-4000-8000-000000000002";
  const GROUP_CITY_OTHER_COUNTRY = "30000000-0000-4000-8000-000000000003";
  const GROUP_CITY_ONLY_OTHER_CITY = "30000000-0000-4000-8000-000000000004";
  const EVENT_IN_CITY_ONLY = "40000000-0000-4000-8000-000000000001";

  beforeAll(async () => {
    await db.exec(`
      insert into public.groups (id, name, owner_id, city, country_code) values
        ('${GROUP_COUNTRY_NP}', 'Nepal group', '${USER_B}', 'Pokhara', 'NP'),
        ('${GROUP_CITY_ONLY}', 'Kathmandu group without country', '${USER_B}', 'Kathmandu', null),
        ('${GROUP_CITY_OTHER_COUNTRY}', 'Kathmandu in India', '${USER_B}', 'Kathmandu', 'IN'),
        ('${GROUP_CITY_ONLY_OTHER_CITY}', 'Lalitpur group without country', '${USER_B}', 'Lalitpur', null);
      insert into public.events (id, creator_id, group_id, scope, title) values
        ('${EVENT_IN_CITY_ONLY}', '${USER_B}', '${GROUP_CITY_ONLY}', 'group', 'Riverside clean-up');
    `);
    await asUser("authenticated", USER_A, "select set_my_privacy_settings('NP', 'Kathmandu', '{}'::text[])");
  });

  it("returns groups in the caller's country and groups with no country in the caller's city", async () => {
    const result = await asUser("authenticated", USER_A, "select item_type, item_id from events_near_me()");
    const ids = nearbyIds(result.rows);
    expect(ids).toContain(GROUP_COUNTRY_NP);
    expect(ids).toContain(GROUP_CITY_ONLY);
    expect(ids).toContain(EVENT_IN_CITY_ONLY);
  });

  it("does not return a group from another country because its city matches", async () => {
    const result = await asUser("authenticated", USER_A, "select item_id from events_near_me()");
    const ids = nearbyIds(result.rows);
    expect(ids).not.toContain(GROUP_CITY_OTHER_COUNTRY);
    expect(ids).not.toContain(GROUP_CITY_ONLY_OTHER_CITY);
  });

  it("returns nothing to a user with no country set", async () => {
    const result = await asUser("authenticated", USER_B, "select item_id from events_near_me()");
    expect(result.rows).toEqual([]);
  });
});

describe("privacy values are private to their owner (behavior)", () => {
  it("returns only the caller's own values to another user", async () => {
    const result = await asUser("authenticated", USER_B, "select * from get_my_privacy_settings()");
    expect(result.rows).toEqual([{ location_country: null, location_city: null, interests: [] }]);
  });

  it("refuses a direct select of the private columns on profiles", async () => {
    await expectSqlstate(
      asUser("authenticated", USER_B, "select location_city from public.profiles where id = $1", [USER_A]),
      "42501"
    );
  });
});
