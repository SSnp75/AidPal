import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Behavioral tests: load supabase/schema.sql into an in-process Postgres (PGlite) and check the
// rate_limit_check triggers on posts, comments, group_invites, and reports. Only a small stub of
// the Supabase auth and storage schemas is added, so the real trigger functions run as written.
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
const USER_C = "33333333-3333-4333-8333-333333333333";
const GROUP = "44444444-4444-4444-8444-444444444444";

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

// Runs one statement as the superuser with no session, so auth.uid() is null and RLS is bypassed.
async function asServiceRole(sql: string, params: unknown[] = []) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', '', false)");
  await db.query("select set_config('request.jwt.claims', '{}', false)");
  return db.query(sql, params);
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

function insertPost(userId: string, body: string) {
  return asUser(
    "authenticated",
    userId,
    "insert into public.posts (group_id, author_id, body) values ($1, $2, $3) returning id",
    [GROUP, userId, body]
  );
}

async function countEvents(actorId: string, action: string): Promise<number> {
  const result = await asServiceRole(
    "select count(*)::int as n from public.rate_limit_events where actor_id = $1 and action = $2",
    [actorId, action]
  );
  return (result.rows[0] as { n: number }).n;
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
  // Supabase grants table privileges to authenticated by default, and the RLS policies then decide
  // each row. The stub does not, so the grants the inserts need are added here.
  await db.exec(`
    grant select, insert on public.posts, public.comments, public.group_invites, public.reports to authenticated;
  `);
  await db.exec(`
    insert into auth.users (id, email) values
      ('${USER_A}', 'a@example.test'), ('${USER_B}', 'b@example.test'), ('${USER_C}', 'c@example.test');
    insert into public.profiles (id, display_name) values
      ('${USER_A}', 'Asha'), ('${USER_B}', 'Bina'), ('${USER_C}', 'Chandra');
    -- Existing accounts that the owner can invite. can_invite_account needs the email to exist.
    insert into auth.users (id, email)
      select gen_random_uuid(), 'invitee' || g || '@example.test' from generate_series(1, 31) g;
    insert into public.groups (id, name, owner_id, is_private)
      values ('${GROUP}', 'Rate limit group', '${USER_A}', false);
    insert into public.group_members (group_id, user_id, role) values
      ('${GROUP}', '${USER_A}', 'owner'), ('${GROUP}', '${USER_B}', 'member'), ('${GROUP}', '${USER_C}', 'member');
  `);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("rate limits (behavior on a real Postgres engine)", () => {
  it("lets a user insert 20 posts in an hour and raises 53400 on the 21st", async () => {
    for (let i = 1; i <= 20; i++) {
      await insertPost(USER_A, `post ${i}`);
    }
    expect(await countEvents(USER_A, "post_or_comment")).toBe(20);
    await expectSqlstate(insertPost(USER_A, "post 21"), "53400", "rate limit exceeded");
  });

  it("shares one 20-per-hour bucket between posts and comments", async () => {
    const posted = await insertPost(USER_B, "first post");
    const postId = (posted.rows[0] as { id: string }).id;
    for (let i = 1; i <= 9; i++) {
      await insertPost(USER_B, `post ${i + 1}`);
    }
    for (let i = 1; i <= 10; i++) {
      await asUser(
        "authenticated",
        USER_B,
        "insert into public.comments (post_id, author_id, body) values ($1, $2, $3)",
        [postId, USER_B, `comment ${i}`]
      );
    }
    expect(await countEvents(USER_B, "post_or_comment")).toBe(20);
    await expectSqlstate(insertPost(USER_B, "one too many"), "53400");
  });

  it("lets a user send 30 invites in a day and raises 53400 on the 31st", async () => {
    for (let i = 1; i <= 30; i++) {
      await asUser(
        "authenticated",
        USER_A,
        "insert into public.group_invites (group_id, invited_email, invited_by) values ($1, $2, $3)",
        [GROUP, `invitee${i}@example.test`, USER_A]
      );
    }
    await expectSqlstate(
      asUser(
        "authenticated",
        USER_A,
        "insert into public.group_invites (group_id, invited_email, invited_by) values ($1, $2, $3)",
        [GROUP, "invitee31@example.test", USER_A]
      ),
      "53400"
    );
  });

  it("lets a user file 10 reports in an hour and raises 53400 on the 11th", async () => {
    const created = await asServiceRole(
      "insert into public.posts (group_id, author_id, body) select $1, $2, 'report target ' || g from generate_series(1, 11) g returning id",
      [GROUP, USER_A]
    );
    const targetIds = (created.rows as { id: string }[]).map((r) => r.id);
    for (const targetId of targetIds.slice(0, 10)) {
      await asUser(
        "authenticated",
        USER_B,
        "insert into public.reports (reporter_id, target_type, target_id, reason) values ($1, 'post', $2, 'spam')",
        [USER_B, targetId]
      );
    }
    await expectSqlstate(
      asUser(
        "authenticated",
        USER_B,
        "insert into public.reports (reporter_id, target_type, target_id, reason) values ($1, 'post', $2, 'spam')",
        [USER_B, targetIds[10]]
      ),
      "53400"
    );
  });

  it("does not count or limit inserts when auth.uid() is null", async () => {
    const before = await countEvents(USER_A, "post_or_comment");
    // USER_A is already at the hourly limit, so a counted insert would raise 53400 here.
    await asServiceRole(
      "insert into public.posts (group_id, author_id, body) select $1, $2, 'no session ' || g from generate_series(1, 25) g",
      [GROUP, USER_A]
    );
    expect(await countEvents(USER_A, "post_or_comment")).toBe(before);
  });

  it("deletes a profile's rate_limit_events rows with the profile", async () => {
    await insertPost(USER_C, "a post by C");
    expect(await countEvents(USER_C, "post_or_comment")).toBe(1);
    await asServiceRole("delete from auth.users where id = $1", [USER_C]);
    expect(await countEvents(USER_C, "post_or_comment")).toBe(0);
  });
});
