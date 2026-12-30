import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Behavioral tests for content appeals (block G of supabase/schema.sql). Loads the whole schema into an
// in-process Postgres (PGlite) over the same small Supabase stub the privacy tests use, so the real
// function bodies, grants, RLS policies, and triggers run as written.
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

const AUTHOR = "11111111-1111-4111-8111-111111111111";
const REPORTER = "22222222-2222-4222-8222-222222222222"; // not a group member: the outsider
const MODERATOR = "33333333-3333-4333-8333-333333333333";
const ADMIN = "44444444-4444-4444-8444-444444444444";
const GROUP = "55555555-5555-4555-8555-555555555555";
const POST_REPORTED = "66666666-6666-4666-8666-666666666666";
const POST_UNREPORTED = "77777777-7777-4777-8777-777777777777";

let db: PGlite;
let appealId = "";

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
  // The schema seeds friend_of_places with country codes, so the countries table must hold rows before
  // the schema runs. Its DDL is taken from schema.sql, and its rows come from supabase/seeds/countries.sql.
  const countriesDdl = SCHEMA_SQL.match(/create table if not exists public\.countries \([\s\S]*?\n\);/)?.[0];
  expect(countriesDdl).toBeTruthy();
  await db.exec(countriesDdl!);
  await db.exec(COUNTRIES_SEED_SQL);
  await db.exec(SCHEMA_SQL);
  await db.exec(`
    insert into auth.users (id, email) values
      ('${AUTHOR}', 'author@example.test'), ('${REPORTER}', 'reporter@example.test'),
      ('${MODERATOR}', 'moderator@example.test'), ('${ADMIN}', 'admin@example.test');
    insert into public.profiles (id, display_name, is_admin) values
      ('${AUTHOR}', 'Asha', false), ('${REPORTER}', 'Bina', false),
      ('${MODERATOR}', 'Chandra', false), ('${ADMIN}', 'Dev', true);
    insert into public.groups (id, name, owner_id) values ('${GROUP}', 'River cleanup', '${AUTHOR}');
    insert into public.group_members (group_id, user_id, role) values ('${GROUP}', '${MODERATOR}', 'moderator');
    insert into public.posts (id, group_id, author_id, body) values
      ('${POST_REPORTED}', '${GROUP}', '${AUTHOR}', 'Bags by the river'),
      ('${POST_UNREPORTED}', '${GROUP}', '${AUTHOR}', 'Photos from Saturday');
  `);
  // A reader reports the post. The stub has no default table grants, so this setup row is written as the
  // database owner. Then a platform admin suspends the post, which resolves the report.
  await db.query(
    "insert into public.reports (reporter_id, target_type, target_id, reason) values ($1, 'post', $2, 'spam')",
    [REPORTER, POST_REPORTED]
  );
  await asUser("authenticated", ADMIN, "select public.admin_review_target('post', $1::uuid, 'suspend')", [
    POST_REPORTED,
  ]);
  // The second post is suspended with no report, so it cannot be appealed.
  await db.exec(`update public.posts set status = 'suspended' where id = '${POST_UNREPORTED}'`);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("content appeals (behavior on a real Postgres engine)", () => {
  it("lets the author appeal a suspended post once, and a second appeal raises 23505", async () => {
    const first = await asUser(
      "authenticated",
      AUTHOR,
      "select public.submit_appeal('post', $1::uuid, $2) as id",
      [POST_REPORTED, "The post was a notice about a cleanup, not spam."]
    );
    appealId = (first.rows[0] as { id: string }).id;
    expect(appealId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);

    await expectSqlstate(
      asUser("authenticated", AUTHOR, "select public.submit_appeal('post', $1::uuid, $2)", [
        POST_REPORTED,
        "Asking again.",
      ]),
      "23505"
    );
  });

  it("refuses an appeal for a suspended item with no resolved report (42501)", async () => {
    await expectSqlstate(
      asUser("authenticated", AUTHOR, "select public.submit_appeal('post', $1::uuid, $2)", [
        POST_UNREPORTED,
        "Please restore this.",
      ]),
      "42501",
      "cannot be appealed"
    );
  });

  it("refuses an appeal from a user who is not the author (42501)", async () => {
    await expectSqlstate(
      asUser("authenticated", REPORTER, "select public.submit_appeal('post', $1::uuid, $2)", [
        POST_REPORTED,
        "This is not mine.",
      ]),
      "42501",
      "cannot be appealed"
    );
  });

  it("refuses a decision from a user who is not a platform admin (42501)", async () => {
    await expectSqlstate(
      asUser("authenticated", AUTHOR, "select public.decide_appeal($1::uuid, 'accept')", [appealId]),
      "42501"
    );
  });

  it("lets a group moderator read the group's appeals and hides them from an outsider", async () => {
    const moderatorRows = await asUser(
      "authenticated",
      MODERATOR,
      "select id from public.content_appeals where id = $1::uuid",
      [appealId]
    );
    expect(moderatorRows.rows).toHaveLength(1);

    const outsiderRows = await asUser(
      "authenticated",
      REPORTER,
      "select id from public.content_appeals where id = $1::uuid",
      [appealId]
    );
    expect(outsiderRows.rows).toHaveLength(0);
  });

  it("decide_appeal('accept') restores the post and marks the appeal accepted", async () => {
    const decided = await asUser("authenticated", ADMIN, "select public.decide_appeal($1::uuid, 'accept') as ok", [
      appealId,
    ]);
    expect((decided.rows[0] as { ok: boolean }).ok).toBe(true);

    const post = await db.query<{ status: string }>("select status from public.posts where id = $1", [
      POST_REPORTED,
    ]);
    expect(post.rows[0].status).toBe("active");

    const appeal = await db.query<{ status: string }>("select status from public.content_appeals where id = $1", [
      appealId,
    ]);
    expect(appeal.rows[0].status).toBe("accepted");
  });
});
