import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Behavioral tests for event map coordinates (FEAT-010). Loads supabase/schema.sql into PGlite
// over a small Supabase stub, then runs set_event_coordinates and the events RLS as each persona.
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
-- Supabase grants execute on new public functions to anon and authenticated by default. The
-- events_select policy calls helper functions, so anon needs the same default for RLS to run.
alter default privileges in schema public grant execute on functions to anon, authenticated;
`;

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const PUBLIC_EVENT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const GROUP_EVENT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const GROUP = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

let db: PGlite;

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
    insert into auth.users (id, email) values ('${OWNER}', 'owner@example.test'), ('${OTHER}', 'other@example.test');
    insert into public.profiles (id, display_name) values ('${OWNER}', 'Owner'), ('${OTHER}', 'Other');
    insert into public.groups (id, name, owner_id, is_private) values ('${GROUP}', 'Private club', '${OWNER}', true);
    insert into public.group_members (group_id, user_id, role) values ('${GROUP}', '${OWNER}', 'owner');
    insert into public.events (id, creator_id, scope, title) values
      ('${PUBLIC_EVENT}', '${OWNER}', 'public', 'Open meetup');
    insert into public.events (id, creator_id, group_id, scope, title) values
      ('${GROUP_EVENT}', '${OWNER}', '${GROUP}', 'group', 'Members dinner');
  `);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("set_event_coordinates (behavior on a real Postgres engine)", () => {
  it("refuses a caller who cannot manage the event with 42501", async () => {
    await expectSqlstate(
      asUser("authenticated", OTHER, "select set_event_coordinates($1, $2, $3)", [PUBLIC_EVENT, 27.7, 85.3]),
      "42501",
      "not an event manager"
    );
    const row = await db.query<{ latitude: string | null }>(
      "select latitude from public.events where id = $1",
      [PUBLIC_EVENT]
    );
    expect(row.rows[0].latitude).toBeNull();
  });

  it("stores coordinates for the event creator", async () => {
    const result = await asUser("authenticated", OWNER, "select set_event_coordinates($1, $2, $3) as ok", [
      PUBLIC_EVENT,
      27.7172,
      85.324,
    ]);
    expect(result.rows).toEqual([{ ok: true }]);
    const row = await db.query<{ latitude: string; longitude: string }>(
      "select latitude, longitude from public.events where id = $1",
      [PUBLIC_EVENT]
    );
    expect(Number(row.rows[0].latitude)).toBeCloseTo(27.7172, 4);
    expect(Number(row.rows[0].longitude)).toBeCloseTo(85.324, 3);
  });

  it("refuses latitude 91 with the check violation 23514", async () => {
    await expectSqlstate(
      asUser("authenticated", OWNER, "select set_event_coordinates($1, $2, $3)", [PUBLIC_EVENT, 91, 0]),
      "23514"
    );
  });

  it("refuses a function call for an anonymous caller", async () => {
    await expectSqlstate(
      asUser("anon", null, "select set_event_coordinates($1, $2, $3)", [PUBLIC_EVENT, 1, 1]),
      "42501"
    );
  });
});

describe("events coordinates visibility (RLS as anon)", () => {
  it("hides the coordinates of a group event in a private group from anonymous readers", async () => {
    await asUser("authenticated", OWNER, "select set_event_coordinates($1, $2, $3)", [GROUP_EVENT, 10.5, 20.5]);
    const anon = await asUser("anon", null, "select id, latitude, longitude from public.events where id = $1", [
      GROUP_EVENT,
    ]);
    expect(anon.rows).toEqual([]);
  });

  it("shows the coordinates of a public event to anonymous readers", async () => {
    const anon = await asUser("anon", null, "select id, latitude from public.events where id = $1", [PUBLIC_EVENT]);
    expect(anon.rows).toHaveLength(1);
  });
});
