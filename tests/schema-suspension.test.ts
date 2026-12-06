import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const sql = readFileSync(resolve(process.cwd(), "supabase/schema.sql"), "utf8");

// Returns the text of the last "create or replace function public.<name>(" definition.
function lastDefinition(name: string): string {
  const start = sql.lastIndexOf(`create or replace function public.${name}(`);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = sql.indexOf("$$;", sql.indexOf("$$", start) + 2);
  return sql.slice(start, end);
}

// Returns the text of the last "create policy <name>" definition.
function lastPolicy(name: string): string {
  const start = sql.lastIndexOf(`create policy ${name} `);
  expect(start).toBeGreaterThanOrEqual(0);
  return sql.slice(start, sql.indexOf(";", start));
}

describe("group member suspension block (FEAT-S1)", () => {
  it("has the labeled banner", () => {
    expect(sql).toContain("-- Group member suspension (FEAT-S1). Incremental, idempotent.");
  });

  it("suspend_group_member sets a 3-day end time", () => {
    expect(lastDefinition("suspend_group_member")).toContain("interval '3 days'");
  });

  it("posts_insert and comments_insert reject suspended members", () => {
    expect(lastPolicy("posts_insert")).toContain("is_group_member_suspended");
    expect(lastPolicy("comments_insert")).toContain("is_group_member_suspended");
  });

  it.each([
    "is_group_member_suspended",
    "my_group_suspension_until",
    "suspend_group_member",
    "lift_group_member_suspension",
  ])("defines %s exactly once", (name) => {
    const count = sql.split(`create or replace function public.${name}(`).length - 1;
    expect(count).toBe(1);
  });

  it("creates group_member_suspensions idempotently", () => {
    expect(sql).toContain("create table if not exists public.group_member_suspensions");
  });
});

describe("pending-lookup invites block (FEAT-I1)", () => {
  it("has the labeled banner", () => {
    expect(sql).toContain("-- Contributor invites: pending lookup (FEAT-I1). Incremental, idempotent.");
  });

  it("can_invite_account skips the account lookup for contributors", () => {
    expect(lastDefinition("can_invite_account")).toContain("not public.can_moderate_group(_group)");
  });

  it("run_invite_lookup keeps a 14-day clock and is idempotent", () => {
    const body = lastDefinition("run_invite_lookup");
    expect(body).toContain("interval '14 days'");
    expect(body).toContain("is distinct from");
  });

  it("defines set_group_invite_status once", () => {
    const count = sql.split("create or replace function public.set_group_invite_status(").length - 1;
    expect(count).toBe(1);
  });
});

describe("group creator record (FEAT-001)", () => {
  it("adds groups.created_by and a trigger that keeps it on update", () => {
    expect(sql).toContain("alter table public.groups add column if not exists created_by");
    const body = lastDefinition("set_group_created_by");
    expect(body).toContain("new.created_by := old.created_by;");
    expect(sql).toContain("create trigger groups_set_created_by");
  });

  it("backfills legacy created_by from the created_group activity, with the trigger dropped", () => {
    const drop = sql.indexOf("drop trigger if exists groups_set_created_by on public.groups;");
    const backfill = sql.indexOf("set created_by = a.user_id", drop);
    const create = sql.indexOf("create trigger groups_set_created_by", drop);
    expect(drop).toBeGreaterThanOrEqual(0);
    expect(backfill).toBeGreaterThan(drop);
    expect(create).toBeGreaterThan(backfill);
    expect(sql.slice(backfill, create)).toContain("verb = 'created_group'");
    expect(sql.slice(backfill, create)).toContain("g.created_by is null");
  });
});

describe("suspend_group_member error for non-members", () => {
  it("does not reveal membership with a distinct error", () => {
    expect(lastDefinition("suspend_group_member")).not.toContain("not a member");
  });
});

describe("invite lookup schedule (pg_cron)", () => {
  it("runs after the group creator block, so it is the last block", () => {
    const creator = sql.indexOf("-- Group creator record (FEAT-001, post moderation rule).");
    expect(creator).toBeGreaterThanOrEqual(0);
    expect(sql.indexOf("do $cron$")).toBeGreaterThan(creator);
  });

  it("is guarded by a pg_extension check and schedules the named job", () => {
    const start = sql.indexOf("do $cron$");
    expect(start).toBeGreaterThanOrEqual(0);
    const block = sql.slice(start);
    expect(block).toContain("pg_extension");
    expect(block).toContain("'aidpal-invite-lookup'");
    expect(block).toContain("'0 3 * * *'");
  });

  it("does not create the pg_cron extension", () => {
    expect(sql).not.toMatch(/create extension[^;]*pg_cron/i);
  });
});
