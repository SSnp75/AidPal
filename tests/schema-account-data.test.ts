import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Behavioral tests for the account export and deletion functions (FEAT-001). The schema runs
// on PGlite with the same small Supabase stub as schema-privacy-behavior.test.ts.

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
const GROUP_A = "aaaaaaaa-0000-4000-8000-000000000001";
const GROUP_B = "bbbbbbbb-0000-4000-8000-000000000002";
const POST_A = "aaaaaaaa-0000-4000-8000-000000000011";
const POST_B = "bbbbbbbb-0000-4000-8000-000000000012";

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

async function expectSqlstate(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => null,
    (e: { code?: string }) => e
  );
  expect(error, `expected SQLSTATE ${code}`).not.toBeNull();
  expect(error?.code).toBe(code);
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

  // Seed data is inserted as the database owner, so row security does not apply.
  await db.exec(`
    insert into auth.users (id, email) values
      ('${USER_A}', 'a@example.test'), ('${USER_B}', 'b@example.test');
    insert into public.profiles (id, display_name, handle, location_country, location_city, interests)
      values ('${USER_A}', 'Asha', 'asha', 'NP', 'Kathmandu', '{health}'),
             ('${USER_B}', 'Bina', 'bina', 'IN', 'Pune', '{education}');
    insert into public.groups (id, name, owner_id) values
      ('${GROUP_A}', 'A group', '${USER_A}'), ('${GROUP_B}', 'B group', '${USER_B}');
    insert into public.group_members (group_id, user_id, role) values
      ('${GROUP_A}', '${USER_A}', 'owner'), ('${GROUP_B}', '${USER_B}', 'owner');
    insert into public.posts (id, group_id, author_id, body) values
      ('${POST_A}', '${GROUP_A}', '${USER_A}', 'A post'),
      ('${POST_B}', '${GROUP_B}', '${USER_B}', 'B post');
    insert into public.comments (post_id, author_id, body) values
      ('${POST_B}', '${USER_A}', 'A comment'),
      ('${POST_A}', '${USER_B}', 'B comment');
    insert into public.reactions (post_id, user_id, type) values
      ('${POST_B}', '${USER_A}', 'like'),
      ('${POST_A}', '${USER_B}', 'love');
    insert into public.media (post_id, storage_path, mime_type, uploader_id) values
      ('${POST_A}', 'a-user/photo.jpg', 'image/jpeg', '${USER_A}'),
      ('${POST_B}', 'b-user/photo.jpg', 'image/jpeg', '${USER_B}');
    insert into public.events (creator_id, scope, title, cover_path) values
      ('${USER_A}', 'individual', 'A cover event', 'a-user/cover.jpg'),
      ('${USER_B}', 'individual', 'B cover event', 'b-user/cover.jpg');
    insert into public.events (creator_id, scope, title, cover_url) values
      ('${USER_A}', 'individual', 'A hosted cover', 'https://example.test/storage/v1/object/public/media/a-user/hosted.jpg'),
      ('${USER_A}', 'individual', 'A external cover', 'https://example.test/other.jpg');
    insert into public.group_invites (group_id, invited_email, invited_by) values
      ('${GROUP_B}', 'a@example.test', '${USER_B}'),
      ('${GROUP_B}', 'someone@example.test', '${USER_B}');
  `);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("export_my_data (behavior on a real Postgres engine)", () => {
  it("returns only the caller's posts, comments, and reactions", async () => {
    const result = await asUser("authenticated", USER_A, "select export_my_data() as data");
    const data = (result.rows[0] as { data: Record<string, unknown[]> }).data;

    expect(data.posts.map((p) => (p as { body: string }).body)).toEqual(["A post"]);
    expect(data.comments.map((c) => (c as { body: string }).body)).toEqual(["A comment"]);
    expect(data.reactions).toHaveLength(1);
    expect(data.reactions[0]).toMatchObject({ post_id: POST_B, type: "like" });
    expect(JSON.stringify(data)).not.toContain("B post");
    expect(JSON.stringify(data)).not.toContain("B comment");
  });

  it("returns the caller's own profile and only the caller's group memberships", async () => {
    const result = await asUser("authenticated", USER_A, "select export_my_data() as data");
    const data = (result.rows[0] as { data: {
      profile: { id: string; handle: string; location_country: string; interests: string[] };
      groups: { group_id: string }[];
    } }).data;

    expect(data.profile).toMatchObject({
      id: USER_A,
      handle: "asha",
      location_country: "NP",
      location_city: "Kathmandu",
      interests: ["health"],
    });
    expect(data.groups.map((g) => g.group_id)).toEqual([GROUP_A]);
  });

  it("returns invitations sent by the caller or addressed to the caller's email", async () => {
    const result = await asUser("authenticated", USER_A, "select export_my_data() as data");
    const data = (result.rows[0] as { data: { invitations: { invited_email: string }[] } }).data;

    expect(data.invitations.map((i) => i.invited_email)).toEqual(["a@example.test"]);
  });

  it("raises 42501 when the caller is signed out", async () => {
    await expectSqlstate(asUser("anon", null, "select export_my_data()"), "42501");
    await expectSqlstate(asUser("authenticated", null, "select export_my_data()"), "42501");
  });
});

describe("my_storage_paths (behavior on a real Postgres engine)", () => {
  it("returns only the caller's upload and cover paths", async () => {
    const result = await asUser("authenticated", USER_A, "select bucket, path from my_storage_paths() order by path");
    expect(result.rows).toEqual([
      { bucket: "event-covers", path: "a-user/cover.jpg" },
      { bucket: "media", path: "a-user/hosted.jpg" },
      { bucket: "media", path: "a-user/photo.jpg" },
    ]);
  });

  it("raises 42501 when the caller is signed out", async () => {
    await expectSqlstate(asUser("anon", null, "select * from my_storage_paths()"), "42501");
    await expectSqlstate(asUser("authenticated", null, "select * from my_storage_paths()"), "42501");
  });
});

describe("delete_my_account (behavior on a real Postgres engine)", () => {
  it("raises 42501 when the caller is signed out", async () => {
    await expectSqlstate(asUser("anon", null, "select delete_my_account()"), "42501");
    await expectSqlstate(asUser("authenticated", null, "select delete_my_account()"), "42501");
  });

  it("deletes only the caller's auth user, and the profile goes with it by cascade", async () => {
    const result = await asUser("authenticated", USER_A, "select delete_my_account() as deleted");
    expect(result.rows[0]).toEqual({ deleted: true });

    const users = await db.query<{ id: string }>("select id from auth.users order by id");
    expect(users.rows.map((u) => u.id)).toEqual([USER_B]);

    const profiles = await db.query<{ id: string }>("select id from public.profiles order by id");
    expect(profiles.rows.map((p) => p.id)).toEqual([USER_B]);
  });

  it("removes the caller's owned group and its content, and keeps the other user's group", async () => {
    const groups = await db.query<{ id: string }>("select id from public.groups order by id");
    expect(groups.rows.map((g) => g.id)).toEqual([GROUP_B]);

    const posts = await db.query<{ id: string }>("select id from public.posts order by id");
    expect(posts.rows.map((p) => p.id)).toEqual([POST_B]);
  });
});
