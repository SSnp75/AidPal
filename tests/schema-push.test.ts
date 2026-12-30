import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Behavioral tests for Web Push (FEAT-011). Loads supabase/schema.sql into an in-process Postgres (PGlite)
// and checks push_subscriptions privacy, the push rows the queue gains, and the secret-checked push functions.
// Only a small stub of the Supabase auth and storage schemas is added, so the real function bodies, grants,
// and triggers run.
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

const USER_A = "11111111-1111-4111-8111-111111111111"; // group owner, post author, event creator
const USER_B = "22222222-2222-4222-8222-222222222222"; // commenter, invitee with an account, interested in the event
const GROUP_ID = "aaaaaaaa-0000-4000-8000-000000000001";
const POST_ID = "aaaaaaaa-0000-4000-8000-000000000002";
const EVENT_SOON = "aaaaaaaa-0000-4000-8000-000000000003"; // starts in 2 hours
const CRON_SECRET = "test-cron-secret";
const B_ENDPOINT = "https://push.example.test/b-device";

type QueueRow = {
  id: string;
  channel: string;
  kind: string;
  recipient_id: string | null;
  recipient_email: string | null;
  payload: Record<string, unknown>;
  dedupe_key: string;
  status: string;
};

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

async function queueRows(where: string, params: unknown[] = []): Promise<QueueRow[]> {
  const result = await db.query<QueueRow>(`select * from public.notification_queue where ${where} order by dedupe_key`, params);
  return result.rows;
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
    insert into public.groups (id, name, owner_id) values ('${GROUP_ID}', 'Walkers', '${USER_A}');
    insert into public.posts (id, group_id, author_id, body) values ('${POST_ID}', '${GROUP_ID}', '${USER_A}', 'Hello');
    insert into public.events (id, creator_id, scope, title, starts_at) values
      ('${EVENT_SOON}', '${USER_A}', 'individual', 'Soon', now() + interval '2 hours');
    insert into public.event_interests (event_id, user_id) values ('${EVENT_SOON}', '${USER_B}');
    insert into public.notification_dispatch_config (id, cron_secret_hash)
      values (1, encode(sha256(convert_to('${CRON_SECRET}', 'UTF8')), 'hex'));
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_key)
      values ('${USER_B}', '${B_ENDPOINT}', 'key-b', 'auth-b');
  `);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("push_subscriptions privacy", () => {
  const A_ENDPOINT = "https://push.example.test/a-device";

  it("lets the owner insert and read a row that other users cannot see or delete", async () => {
    await asUser(
      "authenticated",
      USER_A,
      "insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_key) values ($1, $2, 'k', 'a')",
      [USER_A, A_ENDPOINT]
    );
    const owner = await asUser("authenticated", USER_A, "select endpoint from public.push_subscriptions");
    expect(owner.rows).toEqual([{ endpoint: A_ENDPOINT }]);
    const other = await asUser("authenticated", USER_B, "select endpoint from public.push_subscriptions where endpoint = $1", [A_ENDPOINT]);
    expect(other.rows).toHaveLength(0);
    const otherDelete = await asUser(
      "authenticated",
      USER_B,
      "delete from public.push_subscriptions where endpoint = $1 returning id",
      [A_ENDPOINT]
    );
    expect(otherDelete.rows).toHaveLength(0);
    const stillThere = await asUser("authenticated", USER_A, "select endpoint from public.push_subscriptions where endpoint = $1", [A_ENDPOINT]);
    expect(stillThere.rows).toHaveLength(1);
  });

  it("refuses an insert that names another user", async () => {
    await expectSqlstate(
      asUser(
        "authenticated",
        USER_A,
        "insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_key) values ($1, $2, 'k', 'a')",
        [USER_B, "https://push.example.test/spoof"]
      ),
      "42501"
    );
  });

  it("lets the owner delete their own row", async () => {
    const deleted = await asUser(
      "authenticated",
      USER_A,
      "delete from public.push_subscriptions where endpoint = $1 returning id",
      [A_ENDPOINT]
    );
    expect(deleted.rows).toHaveLength(1);
  });

  it("gives anonymous readers no access to the table", async () => {
    await expectSqlstate(asUser("anon", null, "select * from public.push_subscriptions"), "42501");
  });
});

describe("push rows in the notification queue", () => {
  it("queues a push row for the post author when another member replies", async () => {
    const comment = await db.query<{ id: string }>(
      `insert into public.comments (post_id, author_id, body) values ('${POST_ID}', '${USER_B}', 'Nice') returning id`
    );
    const rows = await queueRows("kind = 'reply' and channel = 'push'");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      channel: "push",
      kind: "reply",
      recipient_id: USER_A,
      recipient_email: null,
      status: "queued",
      dedupe_key: `reply:${comment.rows[0].id}:${USER_A}:push`,
    });
    expect(rows[0].payload).toEqual({ group_id: GROUP_ID, post_id: POST_ID, comment_id: comment.rows[0].id });
    expect(JSON.stringify(rows[0].payload)).not.toContain("Nice");
  });

  it("queues a push row only for an invite whose email belongs to an account", async () => {
    const withAccount = await db.query<{ id: string }>(
      `insert into public.group_invites (group_id, invited_email, invited_by)
       values ('${GROUP_ID}', 'b@example.test', '${USER_A}') returning id`
    );
    await db.query(
      `insert into public.group_invites (group_id, invited_email, invited_by)
       values ('${GROUP_ID}', 'nobody@example.test', '${USER_A}')`
    );
    const rows = await queueRows("kind = 'invite' and channel = 'push'");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipient_id: USER_B,
      recipient_email: null,
      dedupe_key: `invite:${withAccount.rows[0].id}:push`,
    });
    expect(rows[0].payload).toEqual({ group_id: GROUP_ID, invite_id: withAccount.rows[0].id });
  });

  it("queues a push row for each interested user and returns only the email count", async () => {
    const result = await asUser("anon", null, "select public.refresh_notification_queue($1) as queued", [CRON_SECRET]);
    expect((result.rows[0] as { queued: number }).queued).toBe(1);
    const rows = await queueRows("kind = 'event_reminder' and channel = 'push'");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipient_id: USER_B,
      dedupe_key: `reminder:${EVENT_SOON}:${USER_B}:push`,
    });
  });
});

describe("secret-checked push functions", () => {
  it("returns the subscriptions of one recipient for the right secret", async () => {
    const result = await asUser(
      "anon",
      null,
      "select endpoint, p256dh, auth_key from public.push_subscriptions_for_recipient($1, $2::uuid)",
      [CRON_SECRET, USER_B]
    );
    expect(result.rows).toEqual([{ endpoint: B_ENDPOINT, p256dh: "key-b", auth_key: "auth-b" }]);
  });

  it("raises 42501 for a wrong secret when reading subscriptions", async () => {
    await expectSqlstate(
      asUser("anon", null, "select * from public.push_subscriptions_for_recipient($1, $2::uuid)", ["wrong-secret", USER_B]),
      "42501",
      "bad dispatch secret"
    );
  });

  it("raises 42501 for a wrong secret when marking a subscription gone, and deletes nothing", async () => {
    await expectSqlstate(
      asUser("anon", null, "select public.mark_push_gone($1, $2)", ["wrong-secret", B_ENDPOINT]),
      "42501",
      "bad dispatch secret"
    );
    const remaining = await db.query("select endpoint from public.push_subscriptions where endpoint = $1", [B_ENDPOINT]);
    expect(remaining.rows).toHaveLength(1);
  });

  it("deletes the subscription with that endpoint for the right secret and returns true", async () => {
    const result = await asUser("anon", null, "select public.mark_push_gone($1, $2) as ok", [CRON_SECRET, B_ENDPOINT]);
    expect((result.rows[0] as { ok: boolean }).ok).toBe(true);
    const remaining = await db.query("select endpoint from public.push_subscriptions where endpoint = $1", [B_ENDPOINT]);
    expect(remaining.rows).toHaveLength(0);
  });
});
