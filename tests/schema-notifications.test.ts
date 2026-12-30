import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Behavioral tests for the notification queue (FEAT-006). Loads supabase/schema.sql into an
// in-process Postgres (PGlite) and calls the queue functions and triggers. Only a small stub of the
// Supabase auth and storage schemas is added, so the real function bodies, grants, and triggers run.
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
const USER_B = "22222222-2222-4222-8222-222222222222"; // interested in the soon event, volunteers too
const USER_C = "33333333-3333-4333-8333-333333333333"; // volunteers for the soon event
const GROUP_ID = "aaaaaaaa-0000-4000-8000-000000000001";
const POST_ID = "aaaaaaaa-0000-4000-8000-000000000002";
const EVENT_SOON = "aaaaaaaa-0000-4000-8000-000000000003"; // starts in 2 hours
const EVENT_FAR = "aaaaaaaa-0000-4000-8000-000000000004"; // starts in 3 days
const CRON_SECRET = "test-cron-secret";

type QueueRow = {
  id: string;
  channel: string;
  kind: string;
  recipient_id: string | null;
  recipient_email: string | null;
  payload: Record<string, unknown>;
  dedupe_key: string;
  status: string;
  attempts: number;
  last_error: string | null;
  sent_at: string | null;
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

async function claimEmail(): Promise<QueueRow[]> {
  const result = await asUser("anon", null, "select * from public.claim_notifications($1, $2::text[], 50)", [
    CRON_SECRET,
    ["email"],
  ]);
  return result.rows as QueueRow[];
}

async function markNotification(id: string, ok: boolean, error: string | null): Promise<boolean> {
  const result = await asUser(
    "anon",
    null,
    "select public.mark_notification($1, $2::uuid, $3::boolean, $4::text) as ok",
    [CRON_SECRET, id, ok, error]
  );
  return (result.rows[0] as { ok: boolean }).ok;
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
    insert into auth.users (id, email) values
      ('${USER_A}', 'a@example.test'), ('${USER_B}', 'b@example.test'), ('${USER_C}', 'c@example.test');
    insert into public.profiles (id, display_name) values
      ('${USER_A}', 'Asha'), ('${USER_B}', 'Bina'), ('${USER_C}', 'Chandra');
    insert into public.groups (id, name, owner_id) values ('${GROUP_ID}', 'Walkers', '${USER_A}');
    insert into public.posts (id, group_id, author_id, body) values ('${POST_ID}', '${GROUP_ID}', '${USER_A}', 'Hello');
    insert into public.events (id, creator_id, scope, title, starts_at) values
      ('${EVENT_SOON}', '${USER_A}', 'individual', 'Soon', now() + interval '2 hours'),
      ('${EVENT_FAR}', '${USER_A}', 'individual', 'Far', now() + interval '3 days');
    insert into public.event_interests (event_id, user_id) values
      ('${EVENT_SOON}', '${USER_A}'), ('${EVENT_SOON}', '${USER_B}'), ('${EVENT_FAR}', '${USER_B}');
    insert into public.event_volunteers (event_id, user_id) values
      ('${EVENT_SOON}', '${USER_B}'), ('${EVENT_SOON}', '${USER_C}'), ('${EVENT_FAR}', '${USER_C}');
    insert into public.notification_dispatch_config (id, cron_secret_hash)
      values (1, encode(sha256(convert_to('${CRON_SECRET}', 'UTF8')), 'hex'));
  `);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("group invite notification", () => {
  it("queues one email row with the invite dedupe key", async () => {
    const invite = await db.query<{ id: string }>(
      `insert into public.group_invites (group_id, invited_email, invited_by)
       values ('${GROUP_ID}', 'invitee@example.test', '${USER_A}') returning id`
    );
    const inviteId = invite.rows[0].id;

    const rows = await queueRows("kind = 'invite'");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      channel: "email",
      kind: "invite",
      recipient_email: "invitee@example.test",
      recipient_id: null,
      status: "queued",
      dedupe_key: `invite:${inviteId}:email`,
    });
    expect(rows[0].payload).toEqual({ group_id: GROUP_ID, invite_id: inviteId });
  });

  it("does not add a second row when the same invite is inserted again", async () => {
    await expectSqlstate(
      db.query(
        `insert into public.group_invites (group_id, invited_email, invited_by)
         values ('${GROUP_ID}', 'invitee@example.test', '${USER_A}')`
      ),
      "23505"
    );
    expect(await queueRows("kind = 'invite'")).toHaveLength(1);
  });
});

describe("reply notification", () => {
  it("queues one reply row for the post author when another member comments", async () => {
    const comment = await db.query<{ id: string }>(
      `insert into public.comments (post_id, author_id, body)
       values ('${POST_ID}', '${USER_B}', 'Nice') returning id`
    );
    const rows = await queueRows("kind = 'reply' and channel = 'email'");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      channel: "email",
      recipient_id: USER_A,
      recipient_email: "a@example.test",
      dedupe_key: `reply:${comment.rows[0].id}:${USER_A}:email`,
    });
    expect(rows[0].payload).toEqual({
      group_id: GROUP_ID,
      post_id: POST_ID,
      comment_id: comment.rows[0].id,
    });
    expect(JSON.stringify(rows[0].payload)).not.toContain("Nice");
  });

  it("queues nothing when the post author comments on their own post", async () => {
    await db.query(
      `insert into public.comments (post_id, author_id, body) values ('${POST_ID}', '${USER_A}', 'Thanks')`
    );
    expect(await queueRows("kind = 'reply' and channel = 'email'")).toHaveLength(1);
  });
});

describe("refresh_notification_queue", () => {
  it("raises 42501 for a wrong secret and queues nothing", async () => {
    await expectSqlstate(
      asUser("anon", null, "select public.refresh_notification_queue($1)", ["wrong-secret"]),
      "42501",
      "bad dispatch secret"
    );
    await expectSqlstate(
      asUser("anon", null, "select public.refresh_notification_queue(null)"),
      "42501",
      "bad dispatch secret"
    );
    expect(await queueRows("kind = 'event_reminder'")).toHaveLength(0);
  });

  it("queues reminders for interested and volunteering users of events within 24 hours", async () => {
    const result = await asUser("anon", null, "select public.refresh_notification_queue($1) as queued", [CRON_SECRET]);
    expect((result.rows[0] as { queued: number }).queued).toBe(2);

    const rows = await queueRows("kind = 'event_reminder' and channel = 'email'");
    expect(rows.map((r) => r.recipient_id).sort()).toEqual([USER_B, USER_C].sort());
    for (const row of rows) {
      expect(row).toMatchObject({ channel: "email", status: "queued", payload: { event_id: EVENT_SOON } });
      expect(row.dedupe_key).toBe(`reminder:${EVENT_SOON}:${row.recipient_id}:email`);
    }
  });

  it("queues nothing on a second run", async () => {
    const result = await asUser("anon", null, "select public.refresh_notification_queue($1) as queued", [CRON_SECRET]);
    expect((result.rows[0] as { queued: number }).queued).toBe(0);
    expect(await queueRows("kind = 'event_reminder' and channel = 'email'")).toHaveLength(2);
  });
});

describe("claim_notifications and mark_notification", () => {
  let claimed: QueueRow[] = [];

  it("returns only queued rows for the requested channel and marks them sending", async () => {
    await db.query(
      `insert into public.notification_queue (channel, kind, dedupe_key) values ('push', 'invite', 'test:push:1')`
    );

    claimed = await claimEmail();
    expect(claimed).toHaveLength(4);
    expect(claimed.map((r) => r.kind).sort()).toEqual(["event_reminder", "event_reminder", "invite", "reply"]);
    for (const row of claimed) {
      expect(row).toMatchObject({ channel: "email", status: "sending", attempts: 1 });
    }

    const push = await queueRows("channel = 'push'");
    expect(push[0].status).toBe("queued");
    expect(await claimEmail()).toHaveLength(0);
  });

  it("raises 42501 for a wrong secret", async () => {
    await expectSqlstate(
      asUser("anon", null, "select * from public.claim_notifications($1, $2::text[], 50)", ["wrong-secret", ["email"]]),
      "42501",
      "bad dispatch secret"
    );
  });

  it("marks a successful send as sent with a sent_at time", async () => {
    const reply = claimed.find((r) => r.kind === "reply")!;
    expect(await markNotification(reply.id, true, null)).toBe(true);
    const [row] = await queueRows("id = $1", [reply.id]);
    expect(row.status).toBe("sent");
    expect(row.sent_at).not.toBeNull();
    expect(row.last_error).toBeNull();
  });

  it("retries a failed send until attempts reaches 3, then marks the row failed", async () => {
    const invite = claimed.find((r) => r.kind === "invite")!;

    expect(await markNotification(invite.id, false, "boom")).toBe(true);
    let [row] = await queueRows("id = $1", [invite.id]);
    expect(row).toMatchObject({ status: "queued", attempts: 1, last_error: "boom" });

    let again = await claimEmail();
    expect(again.map((r) => r.id)).toEqual([invite.id]);
    expect(again[0].attempts).toBe(2);
    expect(await markNotification(invite.id, false, "boom")).toBe(true);
    [row] = await queueRows("id = $1", [invite.id]);
    expect(row).toMatchObject({ status: "queued", attempts: 2 });

    again = await claimEmail();
    expect(again.map((r) => r.id)).toEqual([invite.id]);
    expect(again[0].attempts).toBe(3);
    expect(await markNotification(invite.id, false, "boom")).toBe(true);
    [row] = await queueRows("id = $1", [invite.id]);
    expect(row).toMatchObject({ status: "failed", attempts: 3, last_error: "boom" });

    expect((await claimEmail()).map((r) => r.id)).not.toContain(invite.id);
  });
});
