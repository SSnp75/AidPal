import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Behavioral tests for event cover storage access by the event creator (FEAT-001 account
// deletion). The schema runs on PGlite with the same small Supabase stub as
// schema-privacy-behavior.test.ts, plus row security on storage.objects as in Supabase.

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
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant select, insert, delete on storage.objects to anon, authenticated;
create or replace function storage.foldername(name text) returns text[]
  language sql immutable as $$ select string_to_array(name, '/') $$;
create schema if not exists cron;
create table if not exists cron.job (jobid bigint, jobname text);
create or replace function cron.schedule(text, text, text) returns bigint
  language sql as $$ select 1::bigint $$;
create or replace function cron.unschedule(bigint) returns boolean
  language sql as $$ select true $$;
`;

const CREATOR = "11111111-1111-4111-8111-111111111111";
const GROUP_OWNER = "22222222-2222-4222-8222-222222222222";
const STRANGER = "33333333-3333-4333-8333-333333333333";
const PRIVATE_GROUP = "aaaaaaaa-0000-4000-8000-000000000001";
const GROUP_EVENT = "eeeeeeee-0000-4000-8000-000000000021";
const COVER_PATH = `event/${GROUP_EVENT}/cover.jpg`;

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

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_STUB);
  // The schema seeds friend_of_places with country codes, so the countries table must hold
  // rows before the schema runs. Its DDL is taken from schema.sql, and its rows come from the
  // real seed file.
  const countriesDdl = SCHEMA_SQL.match(/create table if not exists public\.countries \([\s\S]*?\n\);/)?.[0];
  expect(countriesDdl).toBeTruthy();
  await db.exec(countriesDdl!);
  await db.exec(COUNTRIES_SEED_SQL);
  await db.exec(SCHEMA_SQL);
  // Supabase grants table reads to the API roles. Row security still decides which rows show.
  await db.exec("grant select on public.events, public.groups, public.group_members to authenticated");
  // Seed data is inserted as the database owner, so row security does not apply.
  await db.exec(`
    insert into auth.users (id, email) values
      ('${CREATOR}', 'creator@example.test'),
      ('${GROUP_OWNER}', 'owner@example.test'),
      ('${STRANGER}', 'stranger@example.test');
    insert into public.profiles (id, display_name, handle) values
      ('${CREATOR}', 'Creator', 'creator'),
      ('${GROUP_OWNER}', 'Owner', 'owner'),
      ('${STRANGER}', 'Stranger', 'stranger');
    insert into public.groups (id, name, owner_id, is_private) values
      ('${PRIVATE_GROUP}', 'Private group', '${GROUP_OWNER}', true);
    insert into public.group_members (group_id, user_id, role) values
      ('${PRIVATE_GROUP}', '${GROUP_OWNER}', 'owner'),
      ('${PRIVATE_GROUP}', '${CREATOR}', 'member');
    insert into public.events (id, creator_id, group_id, scope, title, cover_path) values
      ('${GROUP_EVENT}', '${CREATOR}', '${PRIVATE_GROUP}', 'group', 'Group cover event', '${COVER_PATH}');
    insert into storage.objects (bucket_id, name, owner) values
      ('event-covers', '${COVER_PATH}', '${CREATOR}');
  `);
  // The creator leaves the private group. The event then becomes unreadable to the creator.
  await db.exec(`
    delete from public.group_members where group_id = '${PRIVATE_GROUP}' and user_id = '${CREATOR}';
  `);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("event cover access after leaving a private group (behavior on a real Postgres engine)", () => {
  it("hides the group event from its creator once the creator has left the group", async () => {
    const result = await asUser("authenticated", CREATOR, "select id from public.events where id = $1", [GROUP_EVENT]);
    expect(result.rows).toEqual([]);
  });

  it("lets the creator see the cover object of their own group event", async () => {
    const result = await asUser(
      "authenticated",
      CREATOR,
      "select name from storage.objects where bucket_id = 'event-covers' and name = $1",
      [COVER_PATH]
    );
    expect(result.rows).toEqual([{ name: COVER_PATH }]);
  });

  it("lets the creator delete the cover object of their own group event", async () => {
    const result = await asUser(
      "authenticated",
      CREATOR,
      "delete from storage.objects where bucket_id = 'event-covers' and name = $1 returning name",
      [COVER_PATH]
    );
    expect(result.rows).toEqual([{ name: COVER_PATH }]);
    const remaining = await db.query<{ name: string }>(
      "select name from storage.objects where bucket_id = 'event-covers' and name = $1",
      [COVER_PATH]
    );
    expect(remaining.rows).toEqual([]);
  });

  it("does not let a user who is not the creator see or delete the cover object", async () => {
    await db.exec(`
      insert into storage.objects (bucket_id, name, owner) values ('event-covers', '${COVER_PATH}', '${CREATOR}');
    `);
    const seen = await asUser(
      "authenticated",
      STRANGER,
      "select name from storage.objects where bucket_id = 'event-covers' and name = $1",
      [COVER_PATH]
    );
    expect(seen.rows).toEqual([]);
    const deleted = await asUser(
      "authenticated",
      STRANGER,
      "delete from storage.objects where bucket_id = 'event-covers' and name = $1 returning name",
      [COVER_PATH]
    );
    expect(deleted.rows).toEqual([]);
    const remaining = await db.query<{ name: string }>(
      "select name from storage.objects where bucket_id = 'event-covers' and name = $1",
      [COVER_PATH]
    );
    expect(remaining.rows).toHaveLength(1);
  });
});
