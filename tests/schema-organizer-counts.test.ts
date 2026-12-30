import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Behavioral tests for group_organizer_counts and event_rsvp_counts (FEAT-008). The whole
// supabase/schema.sql runs in an in-process Postgres (PGlite) over a small auth and storage stub,
// so the real function bodies, grants, and permission checks run as written.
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

const OWNER = "11111111-1111-4111-8111-111111111111";
const MODERATOR = "22222222-2222-4222-8222-222222222222";
const MEMBER = "33333333-3333-4333-8333-333333333333";
const OUTSIDER = "44444444-4444-4444-8444-444444444444";

const GROUP = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const GROUP_EVENT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SOLO_EVENT = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const MODERATOR_GROUP_EVENT = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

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
  // Fixtures run as the superuser, so they bypass RLS. The tests below go through the RPCs.
  await db.exec(`
    insert into auth.users (id, email) values
      ('${OWNER}', 'owner@example.test'), ('${MODERATOR}', 'mod@example.test'),
      ('${MEMBER}', 'member@example.test'), ('${OUTSIDER}', 'outsider@example.test');
    insert into public.profiles (id, display_name) values
      ('${OWNER}', 'Owner'), ('${MODERATOR}', 'Moderator'), ('${MEMBER}', 'Member'), ('${OUTSIDER}', 'Outsider');
    insert into public.groups (id, name, owner_id) values ('${GROUP}', 'Hikers', '${OWNER}');
    insert into public.group_members (group_id, user_id, role) values
      ('${GROUP}', '${OWNER}', 'owner'), ('${GROUP}', '${MODERATOR}', 'moderator'), ('${GROUP}', '${MEMBER}', 'member');
    insert into public.events (id, creator_id, group_id, scope, title) values
      ('${GROUP_EVENT}', '${OWNER}', '${GROUP}', 'group', 'Trail clean-up'),
      ('${SOLO_EVENT}', '${MEMBER}', null, 'individual', 'Bake sale'),
      ('${MODERATOR_GROUP_EVENT}', '${MODERATOR}', '${GROUP}', 'group', 'Park picnic');
    insert into public.event_interests (event_id, user_id) values
      ('${GROUP_EVENT}', '${OWNER}'), ('${GROUP_EVENT}', '${MEMBER}'), ('${GROUP_EVENT}', '${OUTSIDER}'),
      ('${MODERATOR_GROUP_EVENT}', '${MEMBER}');
    insert into public.event_volunteers (event_id, user_id) values
      ('${GROUP_EVENT}', '${MODERATOR}'), ('${MODERATOR_GROUP_EVENT}', '${OWNER}');
  `);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("group_organizer_counts", () => {
  it("returns member and moderator counts to the owner", async () => {
    const result = await asUser("authenticated", OWNER, "select public.group_organizer_counts($1) as counts", [GROUP]);
    expect(result.rows).toEqual([{ counts: { members: 3, moderators: 2 } }]);
  });

  it("returns the same counts to a moderator", async () => {
    const result = await asUser("authenticated", MODERATOR, "select public.group_organizer_counts($1) as counts", [GROUP]);
    expect(result.rows).toEqual([{ counts: { members: 3, moderators: 2 } }]);
  });

  it("raises 42501 for an ordinary member", async () => {
    await expectSqlstate(
      asUser("authenticated", MEMBER, "select public.group_organizer_counts($1)", [GROUP]),
      "42501",
      "not a group moderator"
    );
  });

  it("raises 42501 for an outsider", async () => {
    await expectSqlstate(
      asUser("authenticated", OUTSIDER, "select public.group_organizer_counts($1)", [GROUP]),
      "42501",
      "not a group moderator"
    );
  });

  it("raises 42501 for a signed-out caller", async () => {
    await expectSqlstate(
      asUser("anon", null, "select public.group_organizer_counts($1)", [GROUP]),
      "42501"
    );
  });
});

describe("event_rsvp_counts", () => {
  it("returns interested and volunteer counts to the creator of a group event", async () => {
    const result = await asUser("authenticated", OWNER, "select public.event_rsvp_counts($1) as counts", [GROUP_EVENT]);
    expect(result.rows).toEqual([{ counts: { interested: 3, volunteers: 1 } }]);
  });

  it("returns the same counts to a group moderator for a group event", async () => {
    const result = await asUser("authenticated", MODERATOR, "select public.event_rsvp_counts($1) as counts", [GROUP_EVENT]);
    expect(result.rows).toEqual([{ counts: { interested: 3, volunteers: 1 } }]);
  });

  it("returns counts to the group owner for a group event the owner did not create", async () => {
    // OWNER is not the creator (MODERATOR is), so this passes through can_manage_event's
    // group-owner branch rather than its creator branch.
    const result = await asUser("authenticated", OWNER, "select public.event_rsvp_counts($1) as counts", [
      MODERATOR_GROUP_EVENT,
    ]);
    expect(result.rows).toEqual([{ counts: { interested: 1, volunteers: 1 } }]);
  });
  it("raises 42501 for an ordinary group member on a group event", async () => {
    await expectSqlstate(
      asUser("authenticated", MEMBER, "select public.event_rsvp_counts($1)", [GROUP_EVENT]),
      "42501",
      "not an event organizer"
    );
  });

  it("raises 42501 for an outsider on a group event", async () => {
    await expectSqlstate(
      asUser("authenticated", OUTSIDER, "select public.event_rsvp_counts($1)", [GROUP_EVENT]),
      "42501",
      "not an event organizer"
    );
  });

  it("returns counts to the creator of an individual event", async () => {
    const result = await asUser("authenticated", MEMBER, "select public.event_rsvp_counts($1) as counts", [SOLO_EVENT]);
    expect(result.rows).toEqual([{ counts: { interested: 0, volunteers: 0 } }]);
  });

  it("raises 42501 for the group owner on an individual event, which the owner does not manage", async () => {
    await expectSqlstate(
      asUser("authenticated", OWNER, "select public.event_rsvp_counts($1)", [SOLO_EVENT]),
      "42501",
      "not an event organizer"
    );
  });

  it("raises 42501 for a signed-out caller", async () => {
    await expectSqlstate(
      asUser("anon", null, "select public.event_rsvp_counts($1)", [GROUP_EVENT]),
      "42501"
    );
  });
});
