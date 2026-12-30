-- AidPal thin-slice schema
-- Run in the Supabase dashboard SQL editor (role postgres).
-- Idempotent: safe to re-run.

create extension if not exists pgcrypto;

-- ═══════════════════════════════════════════════
-- Tables
-- ═══════════════════════════════════════════════

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  avatar_url   text check (avatar_url is null or char_length(avatar_url) <= 2048),
  bio          text check (bio is null or char_length(bio) <= 500),
  is_admin     boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 100),
  description text check (description is null or char_length(description) <= 1000),
  is_private  boolean not null default false,
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  status      text not null default 'active' check (status in ('active','suspended')),
  created_at  timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id   uuid not null references public.groups(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  role       text not null default 'member' check (role in ('owner','moderator','member')),
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists public.posts (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups(id) on delete cascade,
  author_id  uuid not null references public.profiles(id) on delete cascade,
  body       text check (body is null or char_length(body) <= 2000),
  status     text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now()
);

create table if not exists public.media (
  id           uuid primary key default gen_random_uuid(),
  post_id      uuid not null references public.posts(id) on delete cascade,
  storage_path text not null,
  mime_type    text not null check (mime_type in ('image/jpeg','image/png','image/webp','image/gif')),
  uploader_id  uuid not null references public.profiles(id) on delete cascade,
  created_at   timestamptz not null default now()
);

create table if not exists public.comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts(id) on delete cascade,
  author_id  uuid not null references public.profiles(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 1000),
  status     text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now()
);

create table if not exists public.reactions (
  post_id    uuid not null references public.posts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  type       text not null check (type in ('like','love','dislike')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.bookmarks (
  post_id    uuid not null references public.posts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.activities (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  verb        text not null check (verb in (
    'created_post','commented','reacted','joined_group','created_group','bookmarked',
    'sent_friend_request','accepted_friend','created_event','volunteered_for_event'
  )),
  target_type text,
  target_id   uuid,
  group_id    uuid references public.groups(id) on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists public.friendships (
  user_low     uuid not null references public.profiles(id) on delete cascade,
  user_high    uuid not null references public.profiles(id) on delete cascade,
  requester_id uuid not null references public.profiles(id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending','accepted')),
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  primary key (user_low, user_high),
  constraint friendships_canonical_order check (user_low < user_high),
  constraint friendships_requester_is_party check (requester_id in (user_low, user_high))
);

-- ── events ──
create table if not exists public.events (
  id          uuid primary key default gen_random_uuid(),
  creator_id  uuid not null references public.profiles(id) on delete cascade,
  group_id    uuid references public.groups(id) on delete cascade,
  scope       text not null check (scope in ('individual','group','public')),
  title       text not null check (char_length(title) between 1 and 120),
  description text check (description is null or char_length(description) <= 2000),
  location    text check (location is null or char_length(location) <= 200),
  starts_at   timestamptz,
  ends_at     timestamptz,
  created_at  timestamptz not null default now(),
  constraint events_scope_group_chk check (
    (scope = 'group'                 and group_id is not null) or
    (scope in ('individual','public') and group_id is null)
  )
);

-- ── event_tasks ──
create table if not exists public.event_tasks (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  status      text not null default 'todo' check (status in ('todo','in_progress','done')),
  assignee_id uuid references public.profiles(id) on delete set null,
  created_by  uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now()
);

-- ── event_volunteers ──
create table if not exists public.event_volunteers (
  event_id   uuid not null references public.events(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  role       text check (role is null or char_length(role) <= 100),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- ── event_interests ──
-- Per-user "Interested" flag on events, independent of volunteering.
-- Structurally identical to event_volunteers minus the role column.
create table if not exists public.event_interests (
  event_id   uuid not null references public.events(id)   on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- ── messaging: conversations / conversation_members / messages ──
-- Two conversation kinds: 'dm' (two accepted friends, membership materialized
-- in conversation_members) and 'group' (one implicit thread per group, access
-- derived from is_group_member — no member rows materialized).
create table if not exists public.conversations (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('dm','group')),
  group_id   uuid references public.groups(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint conversations_kind_group_chk check (
    (kind = 'group' and group_id is not null) or
    (kind = 'dm'    and group_id is null)
  )
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id         uuid not null references public.profiles(id)      on delete cascade,
  created_at      timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id       uuid not null references public.profiles(id)      on delete cascade,
  body            text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at      timestamptz not null default now()
);

create index if not exists bookmarks_user_created_idx on public.bookmarks (user_id, created_at desc);
create index if not exists activities_user_created_idx on public.activities (user_id, created_at desc);
create index if not exists friendships_user_high_idx on public.friendships (user_high);
create index if not exists friendships_status_idx    on public.friendships (status);
create index if not exists events_group_id_idx       on public.events (group_id);
create index if not exists events_creator_id_idx     on public.events (creator_id);
create index if not exists events_starts_at_idx      on public.events (starts_at);
create index if not exists event_tasks_event_id_idx  on public.event_tasks (event_id);
create index if not exists event_volunteers_user_idx on public.event_volunteers (user_id);
create index if not exists event_interests_user_idx  on public.event_interests (user_id);
-- messaging: one group conversation per group; thread read by (conversation, time).
create unique index if not exists conversations_group_uq
  on public.conversations (group_id) where kind = 'group';
create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at);

-- ═══════════════════════════════════════════════
-- RLS: Enable on all tables
-- ═══════════════════════════════════════════════

alter table public.profiles      enable row level security;
alter table public.groups        enable row level security;
alter table public.group_members enable row level security;
alter table public.posts         enable row level security;
alter table public.media         enable row level security;
alter table public.comments      enable row level security;
alter table public.reactions     enable row level security;
alter table public.bookmarks     enable row level security;
alter table public.activities    enable row level security;
alter table public.friendships   enable row level security;
alter table public.events           enable row level security;
alter table public.event_tasks      enable row level security;
alter table public.event_volunteers enable row level security;
alter table public.event_interests  enable row level security;
alter table public.conversations        enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages             enable row level security;

-- ═══════════════════════════════════════════════
-- Helper functions (SECURITY DEFINER)
-- ═══════════════════════════════════════════════

create or replace function public.is_group_member(gid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from group_members gm
    where gm.group_id = gid and gm.user_id = auth.uid()
  );
$$;

-- can_moderate_group: owner of the group OR a 'moderator' member. Single
-- source of truth for the "owner OR moderator" predicate used by the suspend
-- RPCs and the status-aware visibility helpers below. SECURITY DEFINER so its
-- base-table reads bypass RLS and never re-enter a policy (keeps the graph
-- acyclic). The owner branch is checked independently so the owner is covered
-- even if their group_members row were ever missing.
create or replace function public.can_moderate_group(_group uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from groups g
    where g.id = _group and g.owner_id = auth.uid()
  )
  or exists (
    select 1 from group_members gm
    where gm.group_id = _group
      and gm.user_id = auth.uid()
      and gm.role = 'moderator'
  );
$$;

create or replace function public.can_read_group(gid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from groups g
    where g.id = gid
      and (g.is_private = false or public.is_group_member(g.id))
      and (g.status = 'active' or public.can_moderate_group(g.id))
  );
$$;

create or replace function public.can_read_post(pid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from posts p
    where p.id = pid
      and public.can_read_group(p.group_id)
      and (p.status = 'active' or public.can_moderate_group(p.group_id))
  );
$$;

-- can_read_comment: comment visibility that folds in post/group suspension
-- (via can_read_post) and adds comment-level suspension. SECURITY DEFINER →
-- its read of comments/posts bypasses RLS, so comments_select (which points
-- here) never re-enters itself. The DAG is comment → post → group → membership.
create or replace function public.can_read_comment(cid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from comments c
    join posts p on p.id = c.post_id
    where c.id = cid
      and public.can_read_post(c.post_id)
      and (c.status = 'active' or public.can_moderate_group(p.group_id))
  );
$$;

-- ── Moderation RPCs (SECURITY DEFINER, underscore params) ──
-- All return true after a passing authorization check (success == authorized
-- and the statement ran, NOT == a row changed — these are idempotent). They
-- raise '42501' when unauthorized, '22023' on a bad status, 'P0002' when the
-- target does not exist. DELETE group is owner-only; status setters are
-- owner/moderator (can_moderate_group); DELETE post/comment is author-or-owner
-- (can_moderate_group is deliberately NOT used there — moderators cannot delete).

create or replace function public.delete_group(_group uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from groups g
                 where g.id = _group and g.owner_id = auth.uid()) then
    raise exception 'not group owner' using errcode = '42501';
  end if;
  delete from groups where id = _group;
  return true;
end;
$$;

-- leave_group: a member removes their own membership. The owner may NOT leave
-- their own group (raise '42501'). No RLS change is needed — gm_delete already
-- permits `user_id = auth.uid()`; the owner-guard lives here. Idempotent:
-- deleting zero rows (already not a member) is treated as success.
create or replace function public.leave_group(_group uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from groups g
             where g.id = _group and g.owner_id = auth.uid()) then
    raise exception 'owner cannot leave own group' using errcode = '42501';
  end if;
  delete from group_members
  where group_id = _group and user_id = auth.uid();
  return true;
end;
$$;

-- transfer_group_ownership: the current owner hands ownership to another
-- EXISTING member. Atomic: updates groups.owner_id, promotes the target's
-- group_members row to 'owner', and demotes the old owner's row to 'member',
-- all in one statement sequence (single transaction). Guards: caller must be
-- the current owner (42501); target must be a current member other than the
-- caller (P0002 / 22023). After this the old owner is a plain member and may
-- use leave_group.
create or replace function public.transfer_group_ownership(_group uuid, _new_owner uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from groups g
                 where g.id = _group and g.owner_id = auth.uid()) then
    raise exception 'only the owner can transfer ownership' using errcode = '42501';
  end if;
  if _new_owner = auth.uid() then
    raise exception 'cannot transfer to yourself' using errcode = '22023';
  end if;
  if not exists (select 1 from group_members gm
                 where gm.group_id = _group and gm.user_id = _new_owner) then
    raise exception 'new owner must be a member' using errcode = 'P0002';
  end if;

  update groups set owner_id = _new_owner where id = _group;
  update group_members set role = 'owner'
    where group_id = _group and user_id = _new_owner;
  update group_members set role = 'member'
    where group_id = _group and user_id = auth.uid();
  return true;
end;
$$;

create or replace function public.set_group_status(_group uuid, _status text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if _status not in ('active','suspended') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  if not public.can_moderate_group(_group) then
    raise exception 'not a group moderator' using errcode = '42501';
  end if;
  update groups set status = _status where id = _group;
  return true;
end;
$$;

create or replace function public.delete_post(_post uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_author uuid;
  v_group  uuid;
begin
  select p.author_id, p.group_id into v_author, v_group
  from posts p where p.id = _post;
  if v_group is null then
    raise exception 'post not found' using errcode = 'P0002';
  end if;
  if not (
       v_author = auth.uid()
    or exists (select 1 from groups g
               where g.id = v_group and g.owner_id = auth.uid())
  ) then
    raise exception 'not allowed to delete post' using errcode = '42501';
  end if;
  delete from posts where id = _post;
  return true;
end;
$$;

create or replace function public.set_post_status(_post uuid, _status text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group uuid;
begin
  if _status not in ('active','suspended') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  select p.group_id into v_group from posts p where p.id = _post;
  if v_group is null then
    raise exception 'post not found' using errcode = 'P0002';
  end if;
  if not public.can_moderate_group(v_group) then
    raise exception 'not a group moderator' using errcode = '42501';
  end if;
  update posts set status = _status where id = _post;
  return true;
end;
$$;

create or replace function public.delete_comment(_comment uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_author uuid;
  v_group  uuid;
begin
  select c.author_id, p.group_id into v_author, v_group
  from comments c join posts p on p.id = c.post_id
  where c.id = _comment;
  if v_group is null then
    raise exception 'comment not found' using errcode = 'P0002';
  end if;
  if not (
       v_author = auth.uid()
    or exists (select 1 from groups g
               where g.id = v_group and g.owner_id = auth.uid())
  ) then
    raise exception 'not allowed to delete comment' using errcode = '42501';
  end if;
  delete from comments where id = _comment;
  return true;
end;
$$;

create or replace function public.set_comment_status(_comment uuid, _status text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group uuid;
begin
  if _status not in ('active','suspended') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  select p.group_id into v_group
  from comments c join posts p on p.id = c.post_id
  where c.id = _comment;
  if v_group is null then
    raise exception 'comment not found' using errcode = 'P0002';
  end if;
  if not public.can_moderate_group(v_group) then
    raise exception 'not a group moderator' using errcode = '42501';
  end if;
  update comments set status = _status where id = _comment;
  return true;
end;
$$;

create or replace function public.can_write_post_media(pid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from posts p
    join group_members gm on gm.group_id = p.group_id
    where p.id = pid and gm.user_id = auth.uid()
  );
$$;

-- ── Event authorization helpers ──
-- RLS RECURSION / ACYCLIC POLICY GRAPH (NFR-3, AC-8):
--   events SELECT policy            → can_read_event(id)
--   event_tasks SELECT policy       → can_read_event(event_id)
--   event_volunteers SELECT policy  → can_read_event(event_id)
--   can_read_event body             → reads base events / event_tasks /
--                                      event_volunteers / groups / group_members
-- Because can_read_event and can_manage_event are SECURITY DEFINER, their
-- bodies run as the function owner with RLS BYPASSED, so the subselects on
-- event_tasks / event_volunteers do NOT re-enter those tables' SELECT policies.
-- No policy therefore transitively invokes itself → the graph is acyclic and
-- Postgres never raises "infinite recursion detected in policy". The nested
-- can_read_group call (group branch) is itself security definer and references
-- no event table, so it introduces no new cycle. This mirrors how can_read_post
-- selects from posts despite posts having its own SELECT policy.
--
-- Four-persona manual verification (run once in the Supabase SQL editor, NOT
-- executed here) — for each scope individual/group/public, confirm the read
-- matrix for creator / assignee / volunteer / outsider and that no call raises
-- "infinite recursion detected in policy" (see design.md §2.3/§2.4):
--   select can_read_event(:eid);   -- as each persona
--   select can_manage_event(:eid); -- as each persona
create or replace function public.can_read_event(eid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from events e
    where e.id = eid
      and (
        -- public: any authenticated caller
        (e.scope = 'public' and auth.uid() is not null)
        -- group: delegate entirely to the group's own visibility rule
        or (e.scope = 'group' and public.can_read_group(e.group_id))
        -- individual: creator, OR assignee on one of its tasks, OR a volunteer
        or (
          e.scope = 'individual' and (
            e.creator_id = auth.uid()
            or exists (
              select 1 from event_tasks t
              where t.event_id = e.id and t.assignee_id = auth.uid()
            )
            or exists (
              select 1 from event_volunteers v
              where v.event_id = e.id and v.user_id = auth.uid()
            )
          )
        )
      )
  );
$$;

create or replace function public.can_manage_event(eid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from events e
    where e.id = eid
      and (
        e.creator_id = auth.uid()
        or (
          e.scope = 'group' and exists (
            select 1 from group_members gm
            where gm.group_id = e.group_id
              and gm.user_id = auth.uid()
              and gm.role = 'owner'
          )
        )
      )
  );
$$;

-- least() / greatest() on uuid is well-defined (uuid has a total btree order).
-- Pure, immutable, no table access → does NOT need security definer.
create or replace function public.friend_pair(a uuid, b uuid)
returns table (user_low uuid, user_high uuid)
language sql
immutable
set search_path = public
as $$
  select least(a, b), greatest(a, b);
$$;

create or replace function public.are_friends(a uuid, b uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from friendships f
    where f.user_low = least(a, b)
      and f.user_high = greatest(a, b)
      and f.status = 'accepted'
  );
$$;

-- RLS RECURSION / ACYCLIC POLICY GRAPH (messaging; NFR-2, AC-7):
--   conversations SELECT policy         → can_access_conversation(id)
--   conversation_members SELECT policy  → can_access_conversation(conversation_id)
--   messages SELECT policy              → can_access_conversation(conversation_id)
--   messages INSERT policy              → can_access_conversation(conversation_id)
--   can_access_conversation body        → reads base conversations /
--                                          conversation_members, then calls
--                                          is_group_member / are_friends
-- Because can_access_conversation (and the nested is_group_member / are_friends)
-- are SECURITY DEFINER, their bodies run as the function owner with RLS BYPASSED,
-- so the subselects on conversations / conversation_members do NOT re-enter those
-- tables' SELECT policies. No policy therefore transitively invokes itself → the
-- graph is acyclic and Postgres never raises "infinite recursion detected in
-- policy". is_group_member reads group_members and are_friends reads friendships —
-- neither touches a messaging table, so they add no new edge back into messaging
-- policies. This mirrors how can_read_event reads events/event_tasks despite those
-- tables having their own SELECT policies.
--
-- DM "exactly two members" invariant (load-bearing): the DM self-join below is
-- correct only because a DM conversation_members set always holds exactly two
-- rows. start_or_get_dm is the sole writer (inserts both rows in one statement)
-- and no RLS policy permits a client insert/update/delete on conversation_members,
-- so no client can add a third member or delete one. The `other` member is thus
-- the unique user_id <> auth.uid() row.
--
-- Four-persona manual verification (run once in the Supabase SQL editor, NOT
-- executed here) — for a DM and a group conversation, confirm each persona's
-- expected boolean and that no call raises "infinite recursion detected in
-- policy" (design.md §2.4):
--   select can_access_conversation(:cid);  -- as each persona
create or replace function public.can_access_conversation(cid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from conversations c
    where c.id = cid
      and (
        -- group chat: current user is a member of the group
        (c.kind = 'group' and public.is_group_member(c.group_id))
        -- DM: current user is one of the two members AND the pair is still
        -- accepted-friends. are_friends() is the FR-9/FR-10 gate: unfriending
        -- removes read access to the retained history (A-4 intended behavior).
        or (c.kind = 'dm' and exists (
              select 1
              from conversation_members me
              join conversation_members other
                on other.conversation_id = me.conversation_id
               and other.user_id <> me.user_id
              where me.conversation_id = c.id
                and me.user_id = auth.uid()
                and public.are_friends(me.user_id, other.user_id)
           ))
      )
  );
$$;

-- ═══════════════════════════════════════════════
-- create_group RPC (atomic group + owner member)
-- ═══════════════════════════════════════════════

create or replace function public.create_group(
  _name text,
  _description text default null,
  _is_private boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  insert into groups (name, description, is_private, owner_id)
  values (_name, _description, _is_private, auth.uid())
  returning id into new_id;

  insert into group_members (group_id, user_id, role)
  values (new_id, auth.uid(), 'owner');

  return new_id;
end;
$$;

-- ═══════════════════════════════════════════════
-- create_event RPC (server-side creator_id = auth.uid())
-- ═══════════════════════════════════════════════
-- Mirrors create_group: a SECURITY DEFINER insert so creator_id is stamped
-- from auth.uid() server-side. This is the write path used by the
-- createEvent server action (NOT a direct client insert, which the events
-- RLS with-check rejected). For scope='group' it requires the caller to be a
-- member of _group_id; for individual/public it forces group_id to null so
-- the events_scope_group_chk constraint is satisfied.
create or replace function public.create_event(
  _scope text,
  _title text,
  _description text default null,
  _location text default null,
  _starts_at timestamptz default null,
  _ends_at timestamptz default null,
  _group_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
  gid uuid;
begin
  if _scope = 'group' then
    if _group_id is null or not public.is_group_member(_group_id) then
      raise exception 'not a member of group %', _group_id
        using errcode = '42501';
    end if;
    gid := _group_id;
  else
    gid := null;
  end if;

  insert into events (
    creator_id, group_id, scope, title, description, location,
    starts_at, ends_at
  )
  values (
    auth.uid(), gid, _scope, _title, _description, _location,
    _starts_at, _ends_at
  )
  returning id into new_id;

  return new_id;
end;
$$;

-- ═══════════════════════════════════════════════
-- messaging RPCs (SECURITY DEFINER; conversation creation)
-- ═══════════════════════════════════════════════

-- start_or_get_dm — create or return the DM conversation between the caller and
-- _friend, only if they are accepted friends; materializes exactly two member
-- rows on first creation (sole writer of conversation_members — see the DM
-- invariant note on can_access_conversation).
create or replace function public.start_or_get_dm(_friend uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me  uuid := auth.uid();
  cid uuid;
begin
  if me is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if _friend is null or _friend = me then
    raise exception 'invalid friend' using errcode = '22023';
  end if;
  if not public.are_friends(me, _friend) then
    raise exception 'not friends' using errcode = '42501';
  end if;

  select c.id into cid
  from conversations c
  where c.kind = 'dm'
    and exists (select 1 from conversation_members m
                 where m.conversation_id = c.id and m.user_id = me)
    and exists (select 1 from conversation_members m
                 where m.conversation_id = c.id and m.user_id = _friend)
  limit 1;
  if cid is not null then
    return cid;
  end if;

  insert into conversations (kind, group_id) values ('dm', null)
  returning id into cid;
  insert into conversation_members (conversation_id, user_id)
  values (cid, me), (cid, _friend);
  return cid;
end;
$$;

-- get_or_create_group_conversation — return the group's single chat conversation,
-- creating it on first use, only if the caller is a member. Race-safe via the
-- conversations_group_uq partial unique index.
-- INVARIANT: keep this block TEXTUALLY IDENTICAL to the §10.2 migration copy —
-- the literal kind='group' insert and `on conflict (group_id) where kind = 'group'`
-- must match the partial-index predicate, else inference raises 42P10 at runtime.
create or replace function public.get_or_create_group_conversation(_group uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me  uuid := auth.uid();
  cid uuid;
begin
  if me is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if _group is null or not public.is_group_member(_group) then
    raise exception 'not a group member' using errcode = '42501';
  end if;

  select id into cid from conversations
  where kind = 'group' and group_id = _group
  limit 1;
  if cid is not null then
    return cid;
  end if;

  insert into conversations (kind, group_id) values ('group', _group)
  on conflict (group_id) where kind = 'group' do nothing
  returning id into cid;
  if cid is null then
    select id into cid from conversations
    where kind = 'group' and group_id = _group
    limit 1;
  end if;
  return cid;
end;
$$;

-- ═══════════════════════════════════════════════
-- RLS Policies
-- ═══════════════════════════════════════════════

-- ── profiles ──
drop policy if exists profiles_select   on public.profiles;
drop policy if exists profiles_insert   on public.profiles;
drop policy if exists profiles_update   on public.profiles;

create policy profiles_select on public.profiles
  for select to anon, authenticated using (true);

-- A new profile row cannot start as an admin. Admin status changes only through
-- the is_admin trigger (an existing admin or the SQL editor).
create policy profiles_insert on public.profiles
  for insert to authenticated with check (id = auth.uid() and is_admin = false);

create policy profiles_update on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- ── groups ──
drop policy if exists groups_select on public.groups;
drop policy if exists groups_insert on public.groups;
drop policy if exists groups_update on public.groups;
drop policy if exists groups_delete on public.groups;

create policy groups_select on public.groups
  for select to anon, authenticated using (public.can_read_group(id));

create policy groups_insert on public.groups
  for insert to authenticated with check (owner_id = auth.uid());

create policy groups_update on public.groups
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy groups_delete on public.groups
  for delete to authenticated using (owner_id = auth.uid());

-- ── group_members ──
drop policy if exists gm_select on public.group_members;
drop policy if exists gm_insert on public.group_members;
drop policy if exists gm_delete on public.group_members;

create policy gm_select on public.group_members
  for select to anon, authenticated
  using ( public.can_read_group(group_id) );

create policy gm_insert on public.group_members
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and role = 'member'
    and (select g.is_private = false from groups g where g.id = group_id)
  );

create policy gm_delete on public.group_members
  for delete to authenticated using (user_id = auth.uid());

-- ── posts ──
drop policy if exists posts_select on public.posts;
drop policy if exists posts_insert on public.posts;
drop policy if exists posts_update on public.posts;
drop policy if exists posts_delete on public.posts;

create policy posts_select on public.posts
  for select to anon, authenticated
  using (public.can_read_group(group_id)
         and (status = 'active' or public.can_moderate_group(group_id)));

create policy posts_insert on public.posts
  for insert to authenticated
  with check (author_id = auth.uid() and public.is_group_member(group_id));

create policy posts_update on public.posts
  for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());

create policy posts_delete on public.posts
  for delete to authenticated using (author_id = auth.uid());

-- ── media ──
drop policy if exists media_select on public.media;
drop policy if exists media_insert on public.media;
drop policy if exists media_delete on public.media;

create policy media_select on public.media
  for select to anon, authenticated using (public.can_read_post(post_id));

create policy media_insert on public.media
  for insert to authenticated
  with check (uploader_id = auth.uid() and public.can_write_post_media(post_id));

create policy media_delete on public.media
  for delete to authenticated using (uploader_id = auth.uid());

-- ── comments ──
drop policy if exists comments_select on public.comments;
drop policy if exists comments_insert on public.comments;
drop policy if exists comments_update on public.comments;
drop policy if exists comments_delete on public.comments;

create policy comments_select on public.comments
  for select to anon, authenticated using (public.can_read_comment(id));

create policy comments_insert on public.comments
  for insert to authenticated
  with check (author_id = auth.uid() and public.can_read_post(post_id));

create policy comments_update on public.comments
  for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());

create policy comments_delete on public.comments
  for delete to authenticated using (author_id = auth.uid());

-- ── reactions ──
-- One row per (post, user); `type` is the enforced reaction kind.
-- Mirrors the former likes_* policies, plus an UPDATE policy because
-- switching reaction type mutates the existing row.
drop policy if exists reactions_select on public.reactions;
drop policy if exists reactions_insert on public.reactions;
drop policy if exists reactions_update on public.reactions;
drop policy if exists reactions_delete on public.reactions;

create policy reactions_select on public.reactions
  for select to anon, authenticated using (public.can_read_post(post_id));

create policy reactions_insert on public.reactions
  for insert to authenticated
  with check (user_id = auth.uid() and public.can_read_post(post_id));

create policy reactions_update on public.reactions
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.can_read_post(post_id));

create policy reactions_delete on public.reactions
  for delete to authenticated using (user_id = auth.uid());

-- ── bookmarks ──
-- Self-scoped; INSERT additionally gated by can_read_post so a viewer can
-- only bookmark a post they are allowed to see. No anon grants.
drop policy if exists bookmarks_select on public.bookmarks;
drop policy if exists bookmarks_insert on public.bookmarks;
drop policy if exists bookmarks_delete on public.bookmarks;

create policy bookmarks_select on public.bookmarks
  for select to authenticated using (user_id = auth.uid());

create policy bookmarks_insert on public.bookmarks
  for insert to authenticated
  with check (user_id = auth.uid() and public.can_read_post(post_id));

create policy bookmarks_delete on public.bookmarks
  for delete to authenticated using (user_id = auth.uid());

-- ── activities ──
-- Append-only self activity log: SELECT + INSERT only (no UPDATE/DELETE).
-- No anon grants.
drop policy if exists activities_select on public.activities;
drop policy if exists activities_insert on public.activities;

create policy activities_select on public.activities
  for select to authenticated using (user_id = auth.uid());

create policy activities_insert on public.activities
  for insert to authenticated with check (user_id = auth.uid());

-- ── friendships ──
-- One row per unordered pair (user_low < user_high); either party may read
-- or delete; only the requester may insert a pending row; only the addressee
-- (the non-requester party) may transition pending → accepted.
drop policy if exists friendships_select on public.friendships;
drop policy if exists friendships_insert on public.friendships;
drop policy if exists friendships_update on public.friendships;
drop policy if exists friendships_delete on public.friendships;

create policy friendships_select on public.friendships
  for select to authenticated
  using (auth.uid() in (user_low, user_high));

create policy friendships_insert on public.friendships
  for insert to authenticated
  with check (
    requester_id = auth.uid()
    and auth.uid() in (user_low, user_high)
    and user_low < user_high
    and status = 'pending'
  );

create policy friendships_update on public.friendships
  for update to authenticated
  using (
    auth.uid() in (user_low, user_high)
    and auth.uid() <> requester_id
    and status = 'pending'
  )
  with check (
    auth.uid() in (user_low, user_high)
    and auth.uid() <> requester_id
    and status = 'accepted'
  );

create policy friendships_delete on public.friendships
  for delete to authenticated
  using (auth.uid() in (user_low, user_high));

-- ── events ──
-- Every SELECT routes through can_read_event; management through
-- can_manage_event. No direct events/groups/profiles subselect; no anon grant.
drop policy if exists events_select on public.events;
drop policy if exists events_insert on public.events;
drop policy if exists events_update on public.events;
drop policy if exists events_delete on public.events;

create policy events_select on public.events
  for select to authenticated using (public.can_read_event(id));

create policy events_insert on public.events
  for insert to authenticated
  with check (
    creator_id = auth.uid()
    and (
      (scope in ('individual','public') and group_id is null)
      or (scope = 'group' and group_id is not null and public.is_group_member(group_id))
    )
  );

create policy events_update on public.events
  for update to authenticated
  using (public.can_manage_event(id))
  with check (public.can_manage_event(id));

create policy events_delete on public.events
  for delete to authenticated using (public.can_manage_event(id));

-- ── event_tasks ──
drop policy if exists event_tasks_select on public.event_tasks;
drop policy if exists event_tasks_insert on public.event_tasks;
drop policy if exists event_tasks_update on public.event_tasks;
drop policy if exists event_tasks_delete on public.event_tasks;

create policy event_tasks_select on public.event_tasks
  for select to authenticated using (public.can_read_event(event_id));

create policy event_tasks_insert on public.event_tasks
  for insert to authenticated
  with check (created_by = auth.uid() and public.can_manage_event(event_id));

create policy event_tasks_update on public.event_tasks
  for update to authenticated
  using (public.can_manage_event(event_id))
  with check (public.can_manage_event(event_id));

create policy event_tasks_delete on public.event_tasks
  for delete to authenticated using (public.can_manage_event(event_id));

-- ── event_volunteers ──
-- Insert is self-only + can_read_event (gate the volunteer to a readable
-- event); delete is self-only (a user may always withdraw their own row).
-- No UPDATE policy — volunteering is insert-or-delete only (like bookmarks).
drop policy if exists event_volunteers_select on public.event_volunteers;
drop policy if exists event_volunteers_insert on public.event_volunteers;
drop policy if exists event_volunteers_delete on public.event_volunteers;

create policy event_volunteers_select on public.event_volunteers
  for select to authenticated using (public.can_read_event(event_id));

create policy event_volunteers_insert on public.event_volunteers
  for insert to authenticated
  with check (user_id = auth.uid() and public.can_read_event(event_id));

create policy event_volunteers_delete on public.event_volunteers
  for delete to authenticated using (user_id = auth.uid());

-- ── event_interests ──
-- Routed solely through can_read_event (no direct events/groups subselect).
-- Insert is self-only + can_read_event (gate the interest to a readable
-- event); delete is self-only (a user may always withdraw their own row).
-- No UPDATE policy; no anon grant — insert-or-delete only (like event_volunteers).
drop policy if exists event_interests_select on public.event_interests;
drop policy if exists event_interests_insert on public.event_interests;
drop policy if exists event_interests_delete on public.event_interests;

create policy event_interests_select on public.event_interests
  for select to authenticated using (public.can_read_event(event_id));

create policy event_interests_insert on public.event_interests
  for insert to authenticated
  with check (user_id = auth.uid() and public.can_read_event(event_id));

create policy event_interests_delete on public.event_interests
  for delete to authenticated using (user_id = auth.uid());

-- ── messaging ──
-- All SELECTs (and the message INSERT) route through can_access_conversation —
-- no direct subselect against profiles/groups/friendships/group_members here
-- (FR-12, AC-7). No INSERT/UPDATE/DELETE policies on conversations or
-- conversation_members: those rows are created only by the SECURITY DEFINER
-- RPCs above. messages are immutable (no update/delete policy). No anon grants.
drop policy if exists conversations_select on public.conversations;
create policy conversations_select on public.conversations
  for select to authenticated using (public.can_access_conversation(id));

drop policy if exists conversation_members_select on public.conversation_members;
create policy conversation_members_select on public.conversation_members
  for select to authenticated using (public.can_access_conversation(conversation_id));

drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages
  for select to authenticated using (public.can_access_conversation(conversation_id));

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.can_access_conversation(conversation_id)
  );

-- ═══════════════════════════════════════════════
-- Storage: media bucket + policies
-- ═══════════════════════════════════════════════

insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do nothing;

drop policy if exists media_objects_select on storage.objects;
drop policy if exists media_objects_insert on storage.objects;
drop policy if exists media_objects_update on storage.objects;
drop policy if exists media_objects_delete on storage.objects;

create policy media_objects_select on storage.objects
  for select to anon, authenticated using (bucket_id = 'media');

create policy media_objects_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'media');

create policy media_objects_update on storage.objects
  for update to authenticated using (bucket_id = 'media' and owner = auth.uid());

create policy media_objects_delete on storage.objects
  for delete to authenticated using (bucket_id = 'media' and owner = auth.uid());

-- ============================================================
-- ONE-TIME MIGRATION: likes → reactions
-- Run ONCE in the Supabase SQL editor against a live DB that
-- still has public.likes. Safe to run on a populated database.
-- This is NOT part of the re-runnable canonical schema above —
-- a fresh DB built from the schema never creates a likes table,
-- so this block only matters for upgrading an existing live DB.
-- Both the backfill and the drop are guarded by to_regclass so a
-- re-run after likes is already gone is a true no-op.
-- ============================================================

-- 1. Create reactions (no-op if the schema above already created it).
create table if not exists public.reactions (
  post_id    uuid not null references public.posts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  type       text not null check (type in ('like','love','dislike')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

alter table public.reactions enable row level security;

-- 2. RLS policies (drop-then-create = safe to re-run).
drop policy if exists reactions_select on public.reactions;
drop policy if exists reactions_insert on public.reactions;
drop policy if exists reactions_update on public.reactions;
drop policy if exists reactions_delete on public.reactions;

create policy reactions_select on public.reactions
  for select to anon, authenticated using (public.can_read_post(post_id));
create policy reactions_insert on public.reactions
  for insert to authenticated
  with check (user_id = auth.uid() and public.can_read_post(post_id));
create policy reactions_update on public.reactions
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.can_read_post(post_id));
create policy reactions_delete on public.reactions
  for delete to authenticated using (user_id = auth.uid());

-- 3. Backfill: copy every existing like as type='like'.
--    on conflict do nothing makes a second run a no-op (no dupes, no error).
--    Guarded by to_regclass so re-running AFTER likes is dropped is harmless.
do $$
begin
  if to_regclass('public.likes') is not null then
    insert into public.reactions (post_id, user_id, type, created_at)
    select l.post_id, l.user_id, 'like', l.created_at
    from public.likes l
    on conflict (post_id, user_id) do nothing;
  end if;
end $$;

-- 4. Drop old likes policies, then the table (idempotent).
--    Guarded by to_regclass so this whole step is a no-op once likes is gone.
--    NOTE: `drop policy if exists ... on public.likes` does NOT self-guard —
--    IF EXISTS only suppresses "policy not found", not "relation not found".
--    If the likes table is already dropped, those statements raise
--    `ERROR: relation "public.likes" does not exist`, so the table-existence
--    guard below is what makes step 4 safe to re-run.
do $$
begin
  if to_regclass('public.likes') is not null then
    drop policy if exists likes_select on public.likes;
    drop policy if exists likes_insert on public.likes;
    drop policy if exists likes_delete on public.likes;
    drop table public.likes;
  end if;
end $$;

-- ============================================================
-- INCREMENTAL MIGRATION: add bookmarks + activities
-- Run ONCE in the Supabase SQL editor — touches no existing data;
-- safe to re-run. References only pre-existing objects
-- (posts, profiles, groups, can_read_post). Byte-identical in
-- effect to the canonical statements above.
-- ============================================================

-- 1. Tables (no-op if already present).
create table if not exists public.bookmarks (
  post_id    uuid not null references public.posts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.activities (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  verb        text not null check (verb in ('created_post','commented','reacted','joined_group','created_group','bookmarked')),
  target_type text,
  target_id   uuid,
  group_id    uuid references public.groups(id) on delete set null,
  created_at  timestamptz not null default now()
);

-- 2. Indexes (no-op if already present).
create index if not exists bookmarks_user_created_idx on public.bookmarks (user_id, created_at desc);
create index if not exists activities_user_created_idx on public.activities (user_id, created_at desc);

-- 3. Enable RLS.
alter table public.bookmarks  enable row level security;
alter table public.activities enable row level security;

-- 4. Policies (drop-then-create = safe to re-run).
drop policy if exists bookmarks_select on public.bookmarks;
drop policy if exists bookmarks_insert on public.bookmarks;
drop policy if exists bookmarks_delete on public.bookmarks;

create policy bookmarks_select on public.bookmarks
  for select to authenticated using (user_id = auth.uid());
create policy bookmarks_insert on public.bookmarks
  for insert to authenticated
  with check (user_id = auth.uid() and public.can_read_post(post_id));
create policy bookmarks_delete on public.bookmarks
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists activities_select on public.activities;
drop policy if exists activities_insert on public.activities;

create policy activities_select on public.activities
  for select to authenticated using (user_id = auth.uid());
create policy activities_insert on public.activities
  for insert to authenticated with check (user_id = auth.uid());

-- ============================================================
-- INCREMENTAL MIGRATION: add friendships + verb extension
-- Run ONCE in the Supabase SQL editor. Touches no existing data;
-- safe to re-run. References only pre-existing objects (profiles,
-- activities) plus the new friendships table it creates.
-- ============================================================

-- 1. Table (no-op if present).
create table if not exists public.friendships (
  user_low     uuid not null references public.profiles(id) on delete cascade,
  user_high    uuid not null references public.profiles(id) on delete cascade,
  requester_id uuid not null references public.profiles(id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending','accepted')),
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  primary key (user_low, user_high),
  constraint friendships_canonical_order check (user_low < user_high),
  constraint friendships_requester_is_party check (requester_id in (user_low, user_high))
);

-- 2. Indexes (no-op if present).
create index if not exists friendships_user_high_idx on public.friendships (user_high);
create index if not exists friendships_status_idx    on public.friendships (status);

-- 3. Enable RLS.
alter table public.friendships enable row level security;

-- 4. Helpers (create or replace = safe to re-run).
create or replace function public.friend_pair(a uuid, b uuid)
returns table (user_low uuid, user_high uuid)
language sql
immutable
set search_path = public
as $$
  select least(a, b), greatest(a, b);
$$;

create or replace function public.are_friends(a uuid, b uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from friendships f
    where f.user_low = least(a, b)
      and f.user_high = greatest(a, b)
      and f.status = 'accepted'
  );
$$;

-- 5. Policies (drop-then-create = safe to re-run).
drop policy if exists friendships_select on public.friendships;
drop policy if exists friendships_insert on public.friendships;
drop policy if exists friendships_update on public.friendships;
drop policy if exists friendships_delete on public.friendships;

create policy friendships_select on public.friendships
  for select to authenticated
  using (auth.uid() in (user_low, user_high));

create policy friendships_insert on public.friendships
  for insert to authenticated
  with check (
    requester_id = auth.uid()
    and auth.uid() in (user_low, user_high)
    and user_low < user_high
    and status = 'pending'
  );

create policy friendships_update on public.friendships
  for update to authenticated
  using (
    auth.uid() in (user_low, user_high)
    and auth.uid() <> requester_id
    and status = 'pending'
  )
  with check (
    auth.uid() in (user_low, user_high)
    and auth.uid() <> requester_id
    and status = 'accepted'
  );

create policy friendships_delete on public.friendships
  for delete to authenticated
  using (auth.uid() in (user_low, user_high));

-- 6. activities.verb CHECK extension — guarded drop + add
--    (a CHECK is not create-if-not-exists). Idempotent: dropping a
--    missing constraint is tolerated via IF EXISTS; the add re-creates
--    the full 8-verb list. The constraint name "activities_verb_check"
--    is Postgres's default for an inline column CHECK. VERIFY the actual
--    name against the live DB before running and substitute if it differs:
--      select conname from pg_constraint
--      where conrelid = 'public.activities'::regclass and contype = 'c';
--    A wrong name makes the drop a silent no-op and the add fails on duplicate.
alter table public.activities drop constraint if exists activities_verb_check;
alter table public.activities add constraint activities_verb_check
  check (verb in (
    'created_post','commented','reacted','joined_group','created_group','bookmarked',
    'sent_friend_request','accepted_friend','created_event','volunteered_for_event'
  ));

-- ============================================================
-- INCREMENTAL MIGRATION: add events + event_tasks + event_volunteers
-- Run ONCE in the Supabase SQL editor. Touches no existing data;
-- safe to re-run. References only pre-existing objects (profiles,
-- groups, group_members, activities, can_read_group, is_group_member)
-- plus the new objects it creates.
-- ============================================================

-- 1. Tables (no-op if already present).
create table if not exists public.events (
  id          uuid primary key default gen_random_uuid(),
  creator_id  uuid not null references public.profiles(id) on delete cascade,
  group_id    uuid references public.groups(id) on delete cascade,
  scope       text not null check (scope in ('individual','group','public')),
  title       text not null check (char_length(title) between 1 and 120),
  description text check (description is null or char_length(description) <= 2000),
  location    text check (location is null or char_length(location) <= 200),
  starts_at   timestamptz,
  ends_at     timestamptz,
  created_at  timestamptz not null default now(),
  constraint events_scope_group_chk check (
    (scope = 'group'                 and group_id is not null) or
    (scope in ('individual','public') and group_id is null)
  )
);

create table if not exists public.event_tasks (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  status      text not null default 'todo' check (status in ('todo','in_progress','done')),
  assignee_id uuid references public.profiles(id) on delete set null,
  created_by  uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now()
);

create table if not exists public.event_volunteers (
  event_id   uuid not null references public.events(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  role       text check (role is null or char_length(role) <= 100),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- 2. Indexes (no-op if already present).
create index if not exists events_group_id_idx       on public.events (group_id);
create index if not exists events_creator_id_idx     on public.events (creator_id);
create index if not exists events_starts_at_idx      on public.events (starts_at);
create index if not exists event_tasks_event_id_idx  on public.event_tasks (event_id);
create index if not exists event_volunteers_user_idx on public.event_volunteers (user_id);

-- 3. Enable RLS.
alter table public.events           enable row level security;
alter table public.event_tasks      enable row level security;
alter table public.event_volunteers enable row level security;

-- 4. Helpers (create or replace = safe to re-run). Both SECURITY DEFINER so
--    their bodies read base tables with RLS bypassed → the event_tasks /
--    event_volunteers SELECT policies (which call can_read_event) are never
--    re-entered, so no "infinite recursion detected in policy" (design.md §2.3).
create or replace function public.can_read_event(eid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from events e
    where e.id = eid
      and (
        (e.scope = 'public' and auth.uid() is not null)
        or (e.scope = 'group' and public.can_read_group(e.group_id))
        or (
          e.scope = 'individual' and (
            e.creator_id = auth.uid()
            or exists (
              select 1 from event_tasks t
              where t.event_id = e.id and t.assignee_id = auth.uid()
            )
            or exists (
              select 1 from event_volunteers v
              where v.event_id = e.id and v.user_id = auth.uid()
            )
          )
        )
      )
  );
$$;

create or replace function public.can_manage_event(eid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from events e
    where e.id = eid
      and (
        e.creator_id = auth.uid()
        or (
          e.scope = 'group' and exists (
            select 1 from group_members gm
            where gm.group_id = e.group_id
              and gm.user_id = auth.uid()
              and gm.role = 'owner'
          )
        )
      )
  );
$$;

-- 5. Policies (drop-then-create = safe to re-run). Every SELECT routes through
--    can_read_event; management through can_manage_event. No direct
--    events/groups/profiles subselect in any policy; no anon grant.
drop policy if exists events_select on public.events;
drop policy if exists events_insert on public.events;
drop policy if exists events_update on public.events;
drop policy if exists events_delete on public.events;

create policy events_select on public.events
  for select to authenticated using (public.can_read_event(id));

create policy events_insert on public.events
  for insert to authenticated
  with check (
    creator_id = auth.uid()
    and (
      (scope in ('individual','public') and group_id is null)
      or (scope = 'group' and group_id is not null and public.is_group_member(group_id))
    )
  );

create policy events_update on public.events
  for update to authenticated
  using (public.can_manage_event(id))
  with check (public.can_manage_event(id));

create policy events_delete on public.events
  for delete to authenticated using (public.can_manage_event(id));

drop policy if exists event_tasks_select on public.event_tasks;
drop policy if exists event_tasks_insert on public.event_tasks;
drop policy if exists event_tasks_update on public.event_tasks;
drop policy if exists event_tasks_delete on public.event_tasks;

create policy event_tasks_select on public.event_tasks
  for select to authenticated using (public.can_read_event(event_id));

create policy event_tasks_insert on public.event_tasks
  for insert to authenticated
  with check (created_by = auth.uid() and public.can_manage_event(event_id));

create policy event_tasks_update on public.event_tasks
  for update to authenticated
  using (public.can_manage_event(event_id))
  with check (public.can_manage_event(event_id));

create policy event_tasks_delete on public.event_tasks
  for delete to authenticated using (public.can_manage_event(event_id));

drop policy if exists event_volunteers_select on public.event_volunteers;
drop policy if exists event_volunteers_insert on public.event_volunteers;
drop policy if exists event_volunteers_delete on public.event_volunteers;

create policy event_volunteers_select on public.event_volunteers
  for select to authenticated using (public.can_read_event(event_id));

create policy event_volunteers_insert on public.event_volunteers
  for insert to authenticated
  with check (user_id = auth.uid() and public.can_read_event(event_id));

create policy event_volunteers_delete on public.event_volunteers
  for delete to authenticated using (user_id = auth.uid());

-- 6. activities.verb CHECK extension — guarded drop + add (a CHECK is NOT
--    create-if-not-exists). The ADD list is the UNION of the current live verbs
--    and the two new ones (10 verbs total); it must NOT drop any live verb or the
--    ADD fails (23514) against existing rows. Run this AFTER the friendships+verb
--    migration; it is still safe before it (this list supersedes that one — it
--    installs the full 10-verb constraint in one step).
--
--    The constraint name "activities_verb_check" is Postgres's default for the
--    inline column CHECK. VERIFY the actual name against the live DB before
--    running and substitute if it differs — a WRONG name makes the drop a silent
--    no-op and the add then fails on duplicate:
--      select conname from pg_constraint
--      where conrelid = 'public.activities'::regclass and contype = 'c';
alter table public.activities drop constraint if exists activities_verb_check;
alter table public.activities add constraint activities_verb_check
  check (verb in (
    'created_post','commented','reacted','joined_group','created_group','bookmarked',
    'sent_friend_request','accepted_friend','created_event','volunteered_for_event'
  ));

-- ============================================================
-- INCREMENTAL MIGRATION: add create_event + event_interests
-- Run ONCE in the Supabase SQL editor. Touches no existing data;
-- safe to re-run (create-or-replace function; create-if-not-exists
-- table; drop/create policies). References only pre-existing objects
-- (events, profiles, groups, is_group_member, can_read_event) plus the
-- table it creates.
--
-- 1) create_event — SECURITY DEFINER insert that stamps creator_id =
--    auth.uid() server-side. This is the createEvent write path (the
--    direct client insert was rejected by the events RLS with-check,
--    which is what made newly created events "go missing"). For
--    scope='group' it requires group membership; otherwise group_id is
--    forced null to satisfy events_scope_group_chk.
-- 2) event_interests — per-user "Interested" flag. No activities.verb
--    change (interest is intentionally NOT logged). Its write path is a
--    DIRECT self-scoped insert/delete (no RPC); the self-scoped insert
--    policy below is satisfiable by the caller's own JWT.
-- ============================================================

create or replace function public.create_event(
  _scope text,
  _title text,
  _description text default null,
  _location text default null,
  _starts_at timestamptz default null,
  _ends_at timestamptz default null,
  _group_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
  gid uuid;
begin
  if _scope = 'group' then
    if _group_id is null or not public.is_group_member(_group_id) then
      raise exception 'not a member of group %', _group_id
        using errcode = '42501';
    end if;
    gid := _group_id;
  else
    gid := null;
  end if;

  insert into events (
    creator_id, group_id, scope, title, description, location,
    starts_at, ends_at
  )
  values (
    auth.uid(), gid, _scope, _title, _description, _location,
    _starts_at, _ends_at
  )
  returning id into new_id;

  return new_id;
end;
$$;

create table if not exists public.event_interests (
  event_id   uuid not null references public.events(id)   on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists event_interests_user_idx on public.event_interests (user_id);

alter table public.event_interests enable row level security;

drop policy if exists event_interests_select on public.event_interests;
drop policy if exists event_interests_insert on public.event_interests;
drop policy if exists event_interests_delete on public.event_interests;

create policy event_interests_select on public.event_interests
  for select to authenticated using (public.can_read_event(event_id));
create policy event_interests_insert on public.event_interests
  for insert to authenticated
  with check (user_id = auth.uid() and public.can_read_event(event_id));
create policy event_interests_delete on public.event_interests
  for delete to authenticated using (user_id = auth.uid());

-- ============================================================
-- INCREMENTAL MIGRATION: messaging (DM + group chat)
-- Paste VERBATIM into the Supabase SQL editor (role postgres)
-- against an existing live DB. Idempotent: safe to re-run.
-- Mirrors the objects added to the canonical schema above.
-- Re-run no-op basis: tables/indexes use `if not exists`;
-- `alter table ... enable row level security` is a no-op when RLS
-- is already enabled; the helper and both RPCs are `create or
-- replace`; and each of the four policies is `drop policy if
-- exists ... ; create policy ...` with an IDENTICAL definition,
-- so re-running the whole block changes nothing — a true no-op.
-- ============================================================

-- 1. Tables
create table if not exists public.conversations (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('dm','group')),
  group_id   uuid references public.groups(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint conversations_kind_group_chk check (
    (kind = 'group' and group_id is not null) or
    (kind = 'dm'    and group_id is null)
  )
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id         uuid not null references public.profiles(id)      on delete cascade,
  created_at      timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id       uuid not null references public.profiles(id)      on delete cascade,
  body            text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at      timestamptz not null default now()
);

-- 2. Indexes
create unique index if not exists conversations_group_uq
  on public.conversations (group_id) where kind = 'group';
create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at);

-- 3. RLS enable
alter table public.conversations        enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages             enable row level security;

-- 4. Authorization helper (SECURITY DEFINER; RLS-bypassed body → acyclic, see schema comment)
create or replace function public.can_access_conversation(cid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from conversations c
    where c.id = cid
      and (
        (c.kind = 'group' and public.is_group_member(c.group_id))
        or (c.kind = 'dm' and exists (
              select 1
              from conversation_members me
              join conversation_members other
                on other.conversation_id = me.conversation_id
               and other.user_id <> me.user_id
              where me.conversation_id = c.id
                and me.user_id = auth.uid()
                and public.are_friends(me.user_id, other.user_id)
           ))
      )
  );
$$;

-- 5. RPCs
create or replace function public.start_or_get_dm(_friend uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me  uuid := auth.uid();
  cid uuid;
begin
  if me is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if _friend is null or _friend = me then
    raise exception 'invalid friend' using errcode = '22023';
  end if;
  if not public.are_friends(me, _friend) then
    raise exception 'not friends' using errcode = '42501';
  end if;

  select c.id into cid
  from conversations c
  where c.kind = 'dm'
    and exists (select 1 from conversation_members m
                 where m.conversation_id = c.id and m.user_id = me)
    and exists (select 1 from conversation_members m
                 where m.conversation_id = c.id and m.user_id = _friend)
  limit 1;
  if cid is not null then
    return cid;
  end if;

  insert into conversations (kind, group_id) values ('dm', null)
  returning id into cid;
  insert into conversation_members (conversation_id, user_id)
  values (cid, me), (cid, _friend);
  return cid;
end;
$$;

create or replace function public.get_or_create_group_conversation(_group uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me  uuid := auth.uid();
  cid uuid;
begin
  if me is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if _group is null or not public.is_group_member(_group) then
    raise exception 'not a group member' using errcode = '42501';
  end if;

  select id into cid from conversations
  where kind = 'group' and group_id = _group
  limit 1;
  if cid is not null then
    return cid;
  end if;

  insert into conversations (kind, group_id) values ('group', _group)
  on conflict (group_id) where kind = 'group' do nothing
  returning id into cid;
  if cid is null then
    select id into cid from conversations
    where kind = 'group' and group_id = _group
    limit 1;
  end if;
  return cid;
end;
$$;

-- 6. Policies (drop-then-create; SELECT/INSERT routed through can_access_conversation)
drop policy if exists conversations_select on public.conversations;
create policy conversations_select on public.conversations
  for select to authenticated using (public.can_access_conversation(id));

drop policy if exists conversation_members_select on public.conversation_members;
create policy conversation_members_select on public.conversation_members
  for select to authenticated using (public.can_access_conversation(conversation_id));

drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages
  for select to authenticated using (public.can_access_conversation(conversation_id));

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.can_access_conversation(conversation_id)
  );
-- No UPDATE/DELETE policies on any messaging table (messages immutable;
-- conversations/members written only by the SECURITY DEFINER RPCs above).
-- No anon grants.

-- ============================================================
-- GROUP ORGANIZATION: countries, categories, tags, group columns
-- Idempotent. Run after the country seed (supabase/seeds/countries.sql).
-- ============================================================

create table if not exists public.countries (
  code text primary key check (char_length(code) = 2 and code = upper(code)),
  name text not null,
  flag text
);

create table if not exists public.group_categories (
  slug  text primary key,
  label text not null
);

create table if not exists public.group_tags (
  group_id uuid not null references public.groups(id) on delete cascade,
  tag      text not null check (char_length(tag) between 1 and 30),
  primary key (group_id, tag)
);

alter table public.groups add column if not exists country_code  text references public.countries(code);
alter table public.groups add column if not exists city          text check (city is null or char_length(city) <= 100);
alter table public.groups add column if not exists category_slug text references public.group_categories(slug);
alter table public.groups add column if not exists scope         text not null default 'local'
  check (scope in ('local','national','global','group'));
-- Optional precise location: a free-text query passed straight to Google Maps/
-- Earth search URLs. Accepts a Plus Code (e.g. 'FW72+C6 Lumle, Nepal'), a
-- 'lat,lng' pair, or a place/address string. No parsing or geocoding.
alter table public.groups add column if not exists location_query text
  check (location_query is null or char_length(location_query) <= 200);

create index if not exists groups_country_code_idx on public.groups (country_code);
create index if not exists groups_category_slug_idx on public.groups (category_slug);
create index if not exists groups_scope_idx on public.groups (scope);
create index if not exists group_tags_tag_idx on public.group_tags (tag);

-- Category seed (fixed list; 'community' is the backfill default).
insert into public.group_categories (slug, label) values
  ('environment','Environment'),
  ('education','Education'),
  ('health','Health'),
  ('animals','Animals'),
  ('disaster-relief','Disaster Relief'),
  ('food-hunger','Food & Hunger'),
  ('homelessness','Homelessness'),
  ('arts-culture','Arts & Culture'),
  ('sports','Sports'),
  ('infrastructure','Infrastructure'),
  ('travel','Travel'),
  ('community','Community')
on conflict (slug) do nothing;

-- Country seed: run supabase/seeds/countries.sql (249 ISO 3166-1 rows).

-- Backfill existing groups (idempotent via the where-guard).
update public.groups
   set category_slug = coalesce(category_slug, 'community'),
       scope         = coalesce(scope, 'local')
 where category_slug is null;

-- Extend create_group RPC: set the 4 new columns + insert normalized tags
-- atomically, stamping owner_id = auth.uid(). Backward compatible (all new
-- params defaulted). Mirrors create_event's defaulted-param evolution.
create or replace function public.create_group(
  _name text,
  _description text default null,
  _is_private boolean default false,
  _country_code text default null,
  _city text default null,
  _category_slug text default null,
  _scope text default 'local',
  _tags text[] default '{}',
  _location_query text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
  t text;
begin
  insert into groups (name, description, is_private, owner_id,
                      country_code, city, category_slug, scope, location_query)
  values (_name, _description, _is_private, auth.uid(),
          _country_code, _city, _category_slug, coalesce(_scope, 'local'),
          _location_query)
  returning id into new_id;

  insert into group_members (group_id, user_id, role)
  values (new_id, auth.uid(), 'owner');

  if _tags is not null then
    foreach t in array _tags loop
      if t is not null and char_length(t) between 1 and 30 then
        insert into group_tags (group_id, tag) values (new_id, t)
        on conflict (group_id, tag) do nothing;
      end if;
    end loop;
  end if;

  return new_id;
end;
$$;

-- RLS: reference tables are public-read, SQL-seeded only (no client writes).
alter table public.countries        enable row level security;
alter table public.group_categories enable row level security;
alter table public.group_tags       enable row level security;

drop policy if exists countries_select on public.countries;
create policy countries_select on public.countries
  for select to anon, authenticated using (true);

drop policy if exists group_categories_select on public.group_categories;
create policy group_categories_select on public.group_categories
  for select to anon, authenticated using (true);

-- group_tags: SELECT routes through can_read_group (SECURITY DEFINER, bypasses
-- RLS → never re-enters group_tags' own policy; acyclic). Tag writes happen
-- only inside the create_group SECURITY DEFINER RPC — NO client write policy.
drop policy if exists group_tags_select on public.group_tags;
create policy group_tags_select on public.group_tags
  for select to anon, authenticated using (public.can_read_group(group_id));

-- ============================================================
-- GROUP RELATIONS: link a group to other existing groups (mutual)
-- Idempotent. relations_open controls who may add relations:
--   true  = any member of the group may add (default)
--   false = only the group owner may add
-- ============================================================

alter table public.groups add column if not exists relations_open boolean not null default true;

-- Canonical unordered pair (group_low < group_high) → one row per pair,
-- so a relation is inherently mutual and can't be duplicated/reciprocated.
create table if not exists public.group_relations (
  group_low  uuid not null references public.groups(id) on delete cascade,
  group_high uuid not null references public.groups(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_low, group_high),
  constraint group_relations_order check (group_low < group_high)
);

create index if not exists group_relations_high_idx on public.group_relations (group_high);

alter table public.group_relations enable row level security;

-- SECURITY DEFINER helper: may the current user add a relation involving gid?
-- Owner always; members only when the group's relations_open is true.
create or replace function public.can_relate_group(gid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from groups g
    where g.id = gid
      and (
        g.owner_id = auth.uid()
        or (g.relations_open and public.is_group_member(g.id))
      )
  );
$$;

-- RLS: a relation is readable if BOTH groups are readable to the viewer.
-- Writing requires the user can read both groups AND can_relate at least one
-- of them (the group they are relating from). created_by must be the user.
drop policy if exists group_relations_select on public.group_relations;
drop policy if exists group_relations_insert on public.group_relations;
drop policy if exists group_relations_delete on public.group_relations;

create policy group_relations_select on public.group_relations
  for select to anon, authenticated
  using (public.can_read_group(group_low) and public.can_read_group(group_high));

create policy group_relations_insert on public.group_relations
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.can_read_group(group_low)
    and public.can_read_group(group_high)
    and (public.can_relate_group(group_low) or public.can_relate_group(group_high))
  );

create policy group_relations_delete on public.group_relations
  for delete to authenticated
  using (
    public.can_relate_group(group_low) or public.can_relate_group(group_high)
  );

-- ============================================================
-- MODERATOR ROLE + member tag editing
-- Idempotent. Adds 'moderator' to group_members.role, an owner-only
-- promote/demote RPC, and member-gated add/remove tag RPCs.
-- ============================================================

-- 1. Extend the role CHECK to allow 'moderator' (guarded drop + add).
--    Constraint name is Postgres's default for the inline column CHECK.
alter table public.group_members drop constraint if exists group_members_role_check;
alter table public.group_members add constraint group_members_role_check
  check (role in ('owner','moderator','member'));

-- 2. Owner-only promote/demote: set a member's role to 'moderator' or 'member'.
--    Cannot change the owner's own row; target must be an existing member.
create or replace function public.set_group_member_role(
  _group uuid, _user uuid, _role text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  is_owner boolean;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if _role not in ('moderator','member') then
    raise exception 'invalid role' using errcode = '22023';
  end if;

  select exists (
    select 1 from groups g where g.id = _group and g.owner_id = auth.uid()
  ) into is_owner;
  if not is_owner then
    raise exception 'only the owner can change roles' using errcode = '42501';
  end if;

  -- Never change the owner's own membership row.
  update group_members
     set role = _role
   where group_id = _group
     and user_id = _user
     and role <> 'owner';

  return found;
end;
$$;

-- 3. Member-gated tag editing: any member of the group may add/remove tags.
create or replace function public.add_group_tag(_group uuid, _tag text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  t text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not public.is_group_member(_group) then
    raise exception 'must be a group member' using errcode = '42501';
  end if;
  t := _tag;
  if t is null or char_length(t) < 1 or char_length(t) > 30 then
    raise exception 'invalid tag' using errcode = '22023';
  end if;
  insert into group_tags (group_id, tag) values (_group, t)
  on conflict (group_id, tag) do nothing;
  return true;
end;
$$;

create or replace function public.remove_group_tag(_group uuid, _tag text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not public.is_group_member(_group) then
    raise exception 'must be a group member' using errcode = '42501';
  end if;
  delete from group_tags where group_id = _group and tag = _tag;
  return true;
end;
$$;

-- ============================================================
-- MIGRATION: group & content moderation (status + RPCs + RLS)
-- Idempotent / re-runnable. Run ONCE in the Supabase SQL editor.
-- References only pre-existing objects plus what it creates.
-- Run order matters: columns → role-CHECK prerequisite → can_moderate_group
-- → visibility helpers → RPCs → policy repoints.
-- ============================================================

-- 1. status columns (default 'active' → existing rows become active).
alter table public.groups   add column if not exists status text not null default 'active'
  check (status in ('active','suspended'));
alter table public.posts    add column if not exists status text not null default 'active'
  check (status in ('active','suspended'));
alter table public.comments add column if not exists status text not null default 'active'
  check (status in ('active','suspended'));

-- 1a. Prerequisite: ensure 'moderator' is a legal group_members.role.
--     Idempotent; makes the feature correct whether or not the earlier
--     "MODERATOR ROLE" migration already ran. Without this, a from-canonical
--     build (role CHECK = ('owner','member')) silently degrades moderation to
--     owner-only because no moderator can ever be assigned.
alter table public.group_members drop constraint if exists group_members_role_check;
alter table public.group_members add constraint group_members_role_check
  check (role in ('owner','moderator','member'));

-- 2. moderation helper (owner OR moderator). Depends on step 1a.
create or replace function public.can_moderate_group(_group uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from groups g
                 where g.id = _group and g.owner_id = auth.uid())
      or exists (select 1 from group_members gm
                 where gm.group_id = _group and gm.user_id = auth.uid()
                   and gm.role = 'moderator');
$$;

-- 3. visibility helpers (status-aware; SECURITY DEFINER → acyclic).
create or replace function public.can_read_group(gid uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from groups g
    where g.id = gid
      and (g.is_private = false or public.is_group_member(g.id))
      and (g.status = 'active' or public.can_moderate_group(g.id)));
$$;

create or replace function public.can_read_post(pid uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from posts p
    where p.id = pid
      and public.can_read_group(p.group_id)
      and (p.status = 'active' or public.can_moderate_group(p.group_id)));
$$;

create or replace function public.can_read_comment(cid uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from comments c
    join posts p on p.id = c.post_id
    where c.id = cid
      and public.can_read_post(c.post_id)
      and (c.status = 'active' or public.can_moderate_group(p.group_id)));
$$;

-- 4. privileged RPCs.
create or replace function public.delete_group(_group uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from groups g where g.id = _group and g.owner_id = auth.uid()) then
    raise exception 'not group owner' using errcode = '42501';
  end if;
  delete from groups where id = _group;
  return true;
end; $$;

create or replace function public.set_group_status(_group uuid, _status text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if _status not in ('active','suspended') then
    raise exception 'invalid status' using errcode = '22023'; end if;
  if not public.can_moderate_group(_group) then
    raise exception 'not a group moderator' using errcode = '42501'; end if;
  update groups set status = _status where id = _group;
  return true;
end; $$;

create or replace function public.delete_post(_post uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_group uuid;
begin
  select p.author_id, p.group_id into v_author, v_group from posts p where p.id = _post;
  if v_group is null then raise exception 'post not found' using errcode = 'P0002'; end if;
  if not (v_author = auth.uid()
          or exists (select 1 from groups g where g.id = v_group and g.owner_id = auth.uid())) then
    raise exception 'not allowed to delete post' using errcode = '42501'; end if;
  delete from posts where id = _post;
  return true;
end; $$;

create or replace function public.set_post_status(_post uuid, _status text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_group uuid;
begin
  if _status not in ('active','suspended') then
    raise exception 'invalid status' using errcode = '22023'; end if;
  select p.group_id into v_group from posts p where p.id = _post;
  if v_group is null then raise exception 'post not found' using errcode = 'P0002'; end if;
  if not public.can_moderate_group(v_group) then
    raise exception 'not a group moderator' using errcode = '42501'; end if;
  update posts set status = _status where id = _post;
  return true;
end; $$;

create or replace function public.delete_comment(_comment uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_group uuid;
begin
  select c.author_id, p.group_id into v_author, v_group
  from comments c join posts p on p.id = c.post_id where c.id = _comment;
  if v_group is null then raise exception 'comment not found' using errcode = 'P0002'; end if;
  if not (v_author = auth.uid()
          or exists (select 1 from groups g where g.id = v_group and g.owner_id = auth.uid())) then
    raise exception 'not allowed to delete comment' using errcode = '42501'; end if;
  delete from comments where id = _comment;
  return true;
end; $$;

create or replace function public.set_comment_status(_comment uuid, _status text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_group uuid;
begin
  if _status not in ('active','suspended') then
    raise exception 'invalid status' using errcode = '22023'; end if;
  select p.group_id into v_group from comments c join posts p on p.id = c.post_id
  where c.id = _comment;
  if v_group is null then raise exception 'comment not found' using errcode = 'P0002'; end if;
  if not public.can_moderate_group(v_group) then
    raise exception 'not a group moderator' using errcode = '42501'; end if;
  update comments set status = _status where id = _comment;
  return true;
end; $$;

-- 5. policy repoints (posts gains inline status conjunct; comments → can_read_comment).
drop policy if exists posts_select on public.posts;
create policy posts_select on public.posts
  for select to anon, authenticated
  using (public.can_read_group(group_id)
         and (status = 'active' or public.can_moderate_group(group_id)));

drop policy if exists comments_select on public.comments;
create policy comments_select on public.comments
  for select to anon, authenticated using (public.can_read_comment(id));

-- (groups_select needs no re-create: its policy text is unchanged — only
--  can_read_group's body changed, which create or replace function updates.
--  Same for media/reactions/bookmarks, which route through can_read_post.)

-- 5.1 Manual verification (run once, four personas: owner, moderator, member,
--      outsider). Confirm no call raises "infinite recursion detected in
--      policy" and the read matrix holds for active vs. suspended rows.
--   select can_read_group(:gid);     -- as each persona
--   select can_read_post(:pid);      -- as each persona
--   select can_read_comment(:cid);   -- as each persona
--   select can_moderate_group(:gid); -- true only for owner/moderator
-- Expected: suspended group/post/comment → true only for owner & moderator;
-- active → normal visibility rules.

-- ─────────────────────────────────────────────────────────────────────────
-- Incremental migration: leave_group RPC (engagement → group affinity).
-- Re-runnable: `create or replace function` is inherently idempotent and no
-- RLS/table change is required — gm_delete already allows a user to delete
-- their own membership row, and the owner-guard lives inside this function.
create or replace function public.leave_group(_group uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from groups g
             where g.id = _group and g.owner_id = auth.uid()) then
    raise exception 'owner cannot leave own group' using errcode = '42501';
  end if;
  delete from group_members
  where group_id = _group and user_id = auth.uid();
  return true;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Incremental migration: edit_post RPC (owner/moderator edit of post body).
-- Idempotent: `add column if not exists` + `create or replace function`.
-- edited_at records the last edit time (null = never edited → "(edited)" hidden).
alter table public.posts add column if not exists edited_at timestamptz;

-- edit_post: owner or moderator of the post's group may replace the body.
-- (The post author is NOT granted edit here — matches the requested matrix.)
-- Body validated 0..2000 chars; empty/whitespace becomes null only if there is
-- media, but this RPC does not know about media, so it requires non-empty text.
create or replace function public.edit_post(_post uuid, _body text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group uuid;
  v_body  text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select p.group_id into v_group from posts p where p.id = _post;
  if v_group is null then
    raise exception 'post not found' using errcode = 'P0002';
  end if;
  if not public.can_moderate_group(v_group) then
    raise exception 'not a group moderator' using errcode = '42501';
  end if;
  v_body := nullif(btrim(coalesce(_body, '')), '');
  if v_body is null then
    raise exception 'empty body' using errcode = '22023';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'body too long' using errcode = '22023';
  end if;
  update posts set body = v_body, edited_at = now() where id = _post;
  return true;
end;
$$;

-- ═══════════════════════════════════════════════════════════════════════
-- FEAT-001: invite-only membership for private groups, status-checked joins.
-- Idempotent: safe to re-run. Apply in the Supabase SQL editor.
-- ═══════════════════════════════════════════════════════════════════════

-- group_invites: an owner or moderator invites an existing account by email.
create table if not exists public.group_invites (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid not null references public.groups(id) on delete cascade,
  invited_email text not null
    check (char_length(invited_email) between 3 and 320 and invited_email = lower(invited_email)),
  invited_by    uuid not null references public.profiles(id) on delete cascade,
  created_at    timestamptz default now(),
  unique (group_id, invited_email)
);

alter table public.group_invites enable row level security;

-- can_invite_account: the caller moderates the group AND the email belongs to
-- an existing account (D3). Gated on can_moderate_group so the account lookup
-- cannot be used to probe arbitrary emails.
create or replace function public.can_invite_account(_group uuid, _email text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.can_moderate_group(_group)
    and exists (
      select 1 from auth.users u where lower(u.email) = lower(_email)
    );
$$;

drop policy if exists group_invites_select on public.group_invites;
drop policy if exists group_invites_insert on public.group_invites;
drop policy if exists group_invites_delete on public.group_invites;

create policy group_invites_select on public.group_invites
  for select to authenticated
  using (
    public.can_moderate_group(group_id)
    or lower(invited_email) = lower(auth.jwt() ->> 'email')
  );

create policy group_invites_insert on public.group_invites
  for insert to authenticated
  with check (
    invited_by = auth.uid()
    and public.can_invite_account(group_id, invited_email)
  );

-- Moderators revoke an invite; the invitee declines by deleting it.
create policy group_invites_delete on public.group_invites
  for delete to authenticated
  using (
    public.can_moderate_group(group_id)
    or lower(invited_email) = lower(auth.jwt() ->> 'email')
  );

-- accept_group_invite: the invitee joins the group. SECURITY DEFINER because a
-- private group does not allow a direct gm_insert. The invite must match the
-- caller's JWT email, and the group must be active.
create or replace function public.accept_group_invite(_invite uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group  uuid;
  v_status text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select i.group_id into v_group
    from group_invites i
    where i.id = _invite
      and lower(i.invited_email) = lower(auth.jwt() ->> 'email');
  if v_group is null then
    raise exception 'invite not found' using errcode = 'P0002';
  end if;
  select g.status into v_status from groups g where g.id = v_group;
  if v_status is distinct from 'active' then
    raise exception 'group not active' using errcode = '42501';
  end if;
  insert into group_members (group_id, user_id, role)
    values (v_group, auth.uid(), 'member')
    on conflict do nothing;
  delete from group_invites where id = _invite;
  return true;
end;
$$;

-- my_group_invites: the caller's pending invites with the group name. groups RLS hides
-- a private group from non-members, so the name comes through this definer function.
-- The invite matches the caller's JWT email, as accept_group_invite does. The name is
-- null for a suspended group, so the list shows "a group" there, as before.
create or replace function public.my_group_invites()
returns table (invite_id uuid, group_name text)
language sql
security definer
set search_path = public
stable
as $$
  select i.id, case when g.status = 'active' then g.name end
  from group_invites i
  join groups g on g.id = i.group_id
  where auth.uid() is not null
    and lower(i.invited_email) = lower(auth.jwt() ->> 'email');
$$;

revoke execute on function public.my_group_invites() from public, anon;
grant execute on function public.my_group_invites() to authenticated;

-- gm_insert: joins also require an active group (suspended groups refuse
-- non-member joins through the API). Private groups stay invite-only.
drop policy if exists gm_insert on public.group_members;

create policy gm_insert on public.group_members
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and role = 'member'
    and (select g.is_private = false and g.status = 'active' from groups g where g.id = group_id)
  );

-- ============================================================
-- FEAT-002: group videos (MP4, WebM), per-viewer post views.
-- ============================================================

-- media.mime_type: add the two video types next to the four image types.
alter table public.media drop constraint if exists media_mime_type_check;
alter table public.media add constraint media_mime_type_check
  check (mime_type in ('image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'));

-- Media bucket: 25 MB per object (26214400 bytes). Confirm the project-wide upload limit allows it.
update storage.buckets set file_size_limit = 26214400 where id = 'media';

-- post_views: one row per signed-in viewer per post. Counted by query, not stored on posts.
create table if not exists public.post_views (
  post_id    uuid not null references public.posts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (post_id, user_id)
);
alter table public.post_views enable row level security;

drop policy if exists post_views_select on public.post_views;
-- Viewers read only their own rows. Counts come from post_view_counts below.
create policy post_views_select on public.post_views
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists post_views_insert on public.post_views;
create policy post_views_insert on public.post_views
  for insert to authenticated
  with check (user_id = auth.uid() and public.can_read_post(post_id));

-- post_view_counts: view count per post, summed in SQL so the API row cap does not
-- apply. Counts only posts the caller can read, and returns no viewer IDs.
create or replace function public.post_view_counts(_post_ids uuid[])
returns table (post_id uuid, views bigint)
language sql
security definer
set search_path = public
stable
as $$
  select v.post_id, count(*)::bigint
  from post_views v
  where v.post_id = any(_post_ids)
    and auth.uid() is not null
    and public.can_read_post(v.post_id)
  group by v.post_id;
$$;

revoke execute on function public.post_view_counts(uuid[]) from public, anon;
grant execute on function public.post_view_counts(uuid[]) to authenticated;

-- ============================================================
-- FEAT-003: public events for anonymous visitors, event cover, volunteer hours.
-- ============================================================

-- can_read_event: a public event is readable without sign-in (auth.uid() is
-- null for anon, so the public branch no longer requires it). The group and
-- individual branches are unchanged. Same signature; replaces the final
-- definition in place. FEAT-005 keeps the public branch.
create or replace function public.can_read_event(eid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from events e
    where e.id = eid
      and (
        e.scope = 'public'
        or (e.scope = 'group' and public.can_read_group(e.group_id))
        or (
          e.scope = 'individual' and (
            e.creator_id = auth.uid()
            or exists (
              select 1 from event_tasks t
              where t.event_id = e.id and t.assignee_id = auth.uid()
            )
            or exists (
              select 1 from event_volunteers v
              where v.event_id = e.id and v.user_id = auth.uid()
            )
          )
        )
      )
  );
$$;

-- events_select: anonymous visitors may read public events through the
-- same can_read_event gate.
drop policy if exists events_select on public.events;
create policy events_select on public.events
  for select to anon, authenticated using (public.can_read_event(id));

-- Make the anon read grant explicit (Supabase usually grants it by default).
grant select on public.events to anon;

-- One cover image per event, stored as a public media URL. Set at creation.
alter table public.events add column if not exists cover_url text
  check (cover_url is null or char_length(cover_url) <= 2048);

-- cover_path: the cover of a group or individual event. The image is in the private
-- event-covers bucket and is shown through short-lived signed URLs. Public events use cover_url.
alter table public.events add column if not exists cover_path text
  check (cover_path is null or char_length(cover_path) <= 512);

-- Private cover bucket. Not public, so objects are readable only through signed URLs
-- that a user who can read the event creates. Covers are JPEG, PNG, WebP, or GIF, max 5 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-covers', 'event-covers', false, 5242880,
        array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Object path is event/{eventId}/{file}; foldername(name)[2] is the event id.
drop policy if exists event_covers_select on storage.objects;
drop policy if exists event_covers_insert on storage.objects;
create policy event_covers_select on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'event-covers'
    and exists (
      select 1 from public.events e
      where e.id::text = (storage.foldername(name))[2]
        and e.scope <> 'public'
        and public.can_read_event(e.id)
    )
  );
create policy event_covers_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'event-covers'
    and exists (
      select 1 from public.events e
      where e.id::text = (storage.foldername(name))[2]
        and e.creator_id = auth.uid()
        and e.scope <> 'public'
    )
  );

-- A cover cannot be replaced once set (D7). The app sets it once, right after create.
create or replace function public.guard_event_cover_write_once()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (old.cover_url is not null and new.cover_url is distinct from old.cover_url)
     or (old.cover_path is not null and new.cover_path is distinct from old.cover_path) then
    raise exception 'event cover cannot be replaced' using errcode = '42501';
  end if;
  return new;
end; $$;

drop trigger if exists events_cover_write_once on public.events;
create trigger events_cover_write_once
  before update of cover_url, cover_path on public.events
  for each row execute function public.guard_event_cover_write_once();

-- Volunteer time pledge in whole hours. The app allows 1, 2, 3, 4, 6, 8.
alter table public.event_volunteers add column if not exists pledged_hours integer not null default 1
  check (pledged_hours between 1 and 24);

-- Volunteers change their own row (re-submitting updates the hours).
drop policy if exists event_volunteers_update on public.event_volunteers;
create policy event_volunteers_update on public.event_volunteers
  for update to authenticated
  using (user_id = auth.uid() and public.can_read_event(event_id))
  with check (user_id = auth.uid() and public.can_read_event(event_id));

-- FEAT-004: "Friend of" places (countries and cities) and user pledges.
-- Run supabase/seeds/countries.sql before this section so the country rows fill.
-- ============================================================
create table if not exists public.friend_of_places (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('country', 'city')),
  name text not null check (char_length(name) between 1 and 100),
  country_code text not null references public.countries(code),
  unique (kind, name, country_code)
);

-- One pledge per user per place. Rows cascade with the user or the place.
create table if not exists public.friend_of_pledges (
  user_id uuid not null references public.profiles(id) on delete cascade,
  place_id uuid not null references public.friend_of_places(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (user_id, place_id)
);

create index if not exists friend_of_pledges_place_id_idx
  on public.friend_of_pledges (place_id);

alter table public.friend_of_places enable row level security;
alter table public.friend_of_pledges enable row level security;

-- Places are read-only for everyone. Only the seeds below write them.
drop policy if exists friend_of_places_select on public.friend_of_places;
create policy friend_of_places_select on public.friend_of_places
  for select to anon, authenticated using (true);

-- Reads and writes are self only. Pledge counts come from friend_of_place_counts,
-- so other users' user_id values are not exposed.
drop policy if exists friend_of_pledges_select on public.friend_of_pledges;
create policy friend_of_pledges_select on public.friend_of_pledges
  for select to authenticated using (user_id = auth.uid());

-- friend_of_place_counts: pledge count per place, for the places passed in. Returns
-- counts only, no user IDs. Signed-in callers only.
create or replace function public.friend_of_place_counts(_place_ids uuid[])
returns table (place_id uuid, friends bigint)
language sql
security definer
set search_path = public
stable
as $$
  select p.place_id, count(*)::bigint
  from friend_of_pledges p
  where p.place_id = any(_place_ids)
    and auth.uid() is not null
  group by p.place_id;
$$;

revoke execute on function public.friend_of_place_counts(uuid[]) from public, anon;
grant execute on function public.friend_of_place_counts(uuid[]) to authenticated;

drop policy if exists friend_of_pledges_insert on public.friend_of_pledges;
create policy friend_of_pledges_insert on public.friend_of_pledges
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists friend_of_pledges_delete on public.friend_of_pledges;
create policy friend_of_pledges_delete on public.friend_of_pledges
  for delete to authenticated using (user_id = auth.uid());

-- Country places: one row per country in public.countries (249 after the seed).
insert into public.friend_of_places (kind, name, country_code)
select 'country', name, code from public.countries
on conflict do nothing;

-- City places: 20 seeded cities. Every country code must exist in countries.
insert into public.friend_of_places (kind, name, country_code) values
  ('city', 'London', 'GB'),
  ('city', 'Paris', 'FR'),
  ('city', 'Berlin', 'DE'),
  ('city', 'Istanbul', 'TR'),
  ('city', 'Cairo', 'EG'),
  ('city', 'Lagos', 'NG'),
  ('city', 'Nairobi', 'KE'),
  ('city', 'Johannesburg', 'ZA'),
  ('city', 'Mumbai', 'IN'),
  ('city', 'New York', 'US'),
  ('city', 'Toronto', 'CA'),
  ('city', 'Mexico City', 'MX'),
  ('city', 'São Paulo', 'BR'),
  ('city', 'Buenos Aires', 'AR'),
  ('city', 'Lima', 'PE'),
  ('city', 'Tokyo', 'JP'),
  ('city', 'Seoul', 'KR'),
  ('city', 'Sydney', 'AU'),
  ('city', 'Jakarta', 'ID'),
  ('city', 'Manila', 'PH')
on conflict do nothing;

-- ============================================================
-- FEAT-005: content reports, platform admin review, status guard triggers.
-- Admin bootstrap (run by the owner in the SQL editor; this file does not grant admin):
--   update public.profiles set is_admin = true where id = '<your-user-uuid>';
-- ============================================================

-- Platform admin flag. Only an existing admin can change it from the app; the SQL
-- editor (auth.uid() is null) can set it. See guard_profile_is_admin below.
alter table public.profiles add column if not exists is_admin boolean not null default false;

create or replace function public.is_platform_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce((select p.is_admin from profiles p where p.id = auth.uid()), false);
$$;

create or replace function public.guard_profile_is_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and new.is_admin is distinct from old.is_admin
     and not public.is_platform_admin() then
    raise exception 'only a platform admin can change is_admin' using errcode = '42501';
  end if;
  return new;
end; $$;

drop trigger if exists profiles_guard_is_admin on public.profiles;
create trigger profiles_guard_is_admin
  before update of is_admin on public.profiles
  for each row execute function public.guard_profile_is_admin();

-- Suspended events are hidden from everyone except the creator and platform admins.
alter table public.events add column if not exists status text not null default 'active'
  check (status in ('active','suspended'));

-- can_read_event: same signature, replaced in place. Keeps the FEAT-003 public branch
-- (no sign-in needed) and adds the status gate: active, or creator, or platform admin.
create or replace function public.can_read_event(eid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from events e
    where e.id = eid
      and (e.status = 'active' or e.creator_id = auth.uid() or public.is_platform_admin())
      and (
        e.scope = 'public'
        or (e.scope = 'group' and public.can_read_group(e.group_id))
        or (
          e.scope = 'individual' and (
            e.creator_id = auth.uid()
            or exists (
              select 1 from event_tasks t
              where t.event_id = e.id and t.assignee_id = auth.uid()
            )
            or exists (
              select 1 from event_volunteers v
              where v.event_id = e.id and v.user_id = auth.uid()
            )
          )
        )
      )
  );
$$;

-- Status guard. Only platform admins and the owner or moderators of the target's group
-- may change status. Authors (and any other signed-in user) are blocked. Events with no
-- group (individual and public) are changeable by platform admins only.
-- SQL editor and service role (auth.uid() is null) are not restricted.
create or replace function public.guard_content_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group uuid;
begin
  if auth.uid() is null or new.status is not distinct from old.status then
    return new;
  end if;
  if public.is_platform_admin() then
    return new;
  end if;
  if tg_table_name = 'posts' then
    v_group := new.group_id;
  elsif tg_table_name = 'comments' then
    select p.group_id into v_group from posts p where p.id = new.post_id;
  elsif tg_table_name = 'groups' then
    v_group := new.id;
  elsif tg_table_name = 'events' then
    v_group := new.group_id;
  end if;
  if v_group is not null and public.can_moderate_group(v_group) then
    return new;
  end if;
  raise exception 'only a group moderator or platform admin can change status' using errcode = '42501';
end; $$;

drop trigger if exists posts_guard_status on public.posts;
create trigger posts_guard_status
  before update of status on public.posts
  for each row execute function public.guard_content_status();

drop trigger if exists comments_guard_status on public.comments;
create trigger comments_guard_status
  before update of status on public.comments
  for each row execute function public.guard_content_status();

drop trigger if exists groups_guard_status on public.groups;
create trigger groups_guard_status
  before update of status on public.groups
  for each row execute function public.guard_content_status();

drop trigger if exists events_guard_status on public.events;
create trigger events_guard_status
  before update of status on public.events
  for each row execute function public.guard_content_status();

-- Reports. A user reports a post (including its photo or video), a comment, or an event.
-- One report per user per item. Platform admins review them through admin_review_target.
create table if not exists public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post','comment','event')),
  target_id   uuid not null,
  reason      text not null check (reason in ('spam','harassment','hate','violence','unsafe','other')),
  details     text check (details is null or char_length(details) <= 500),
  status      text not null default 'open' check (status in ('open','resolved','dismissed')),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  unique (reporter_id, target_type, target_id)
);

create index if not exists reports_status_created_idx on public.reports (status, created_at);

alter table public.reports enable row level security;

drop policy if exists reports_insert on public.reports;
create policy reports_insert on public.reports
  for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and status = 'open'
    and case target_type
          when 'post' then public.can_read_post(target_id)
          when 'comment' then public.can_read_comment(target_id)
          when 'event' then public.can_read_event(target_id)
          else false
        end
  );

drop policy if exists reports_select on public.reports;
create policy reports_select on public.reports
  for select to authenticated
  using (reporter_id = auth.uid() or public.is_platform_admin());

drop policy if exists reports_update on public.reports;
create policy reports_update on public.reports
  for update to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

-- ============================================================
-- FEAT-005 review: platform admins read the text of reported posts, comments, and
-- events. Each policy adds an admin branch that applies only to open reports. The
-- rest of each policy is unchanged. Later definitions override the earlier ones above.
-- ============================================================
create or replace function public.has_open_report(_type text, _id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from reports r
    where r.target_type = _type and r.target_id = _id and r.status = 'open'
  );
$$;

revoke execute on function public.has_open_report(text, uuid) from public, anon;
grant execute on function public.has_open_report(text, uuid) to authenticated;

drop policy if exists posts_select on public.posts;
create policy posts_select on public.posts
  for select to anon, authenticated
  using (
    (public.can_read_group(group_id)
      and (status = 'active' or public.can_moderate_group(group_id)))
    or (public.is_platform_admin() and public.has_open_report('post', id))
  );

drop policy if exists comments_select on public.comments;
create policy comments_select on public.comments
  for select to anon, authenticated
  using (
    public.can_read_comment(id)
    or (public.is_platform_admin() and public.has_open_report('comment', id))
  );

drop policy if exists events_select on public.events;
create policy events_select on public.events
  for select to anon, authenticated
  using (
    public.can_read_event(id)
    or (public.is_platform_admin() and public.has_open_report('event', id))
  );

-- Admin review of one target. suspend sets status to 'suspended' and resolves open
-- reports; restore sets 'active' and dismisses open reports; dismiss only dismisses
-- open reports. Runs as definer so it can change status on any row.
create or replace function public.admin_review_target(_target_type text, _target_id uuid, _action text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_rows integer;
begin
  if not public.is_platform_admin() then
    raise exception 'not a platform admin' using errcode = '42501';
  end if;
  if _target_type not in ('post','comment','event') then
    raise exception 'invalid target type' using errcode = '22023';
  end if;
  if _action not in ('suspend','restore','dismiss') then
    raise exception 'invalid action' using errcode = '22023';
  end if;

  if _action in ('suspend','restore') then
    v_status := case when _action = 'suspend' then 'suspended' else 'active' end;
    if _target_type = 'post' then
      update posts set status = v_status where id = _target_id;
    elsif _target_type = 'comment' then
      update comments set status = v_status where id = _target_id;
    else
      update events set status = v_status where id = _target_id;
    end if;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      raise exception 'target not found' using errcode = 'P0002';
    end if;
  end if;

  update reports
     set status = case when _action = 'suspend' then 'resolved' else 'dismissed' end,
         resolved_by = auth.uid(),
         resolved_at = now()
   where target_type = _target_type
     and target_id = _target_id
     and status = 'open';

  return true;
end; $$;

-- ============================================================
-- Contributor moderation (incremental, idempotent). Apply after the sections above.
-- A contributor is a user who owns 10 or more groups (groups.owner_id). The count is
-- checked live, so existing users qualify as soon as this runs. No backfill.
-- In every group that is NOT private, a contributor may suspend and restore posts and edit
-- posts (comments need an owner or moderator). Private groups, group status, and event status are unchanged.
-- Owners and moderators keep their existing powers (can_moderate_group is not widened).
-- ============================================================

-- Contributor threshold, is_contributor(), and can_moderate_content (FEAT-001). Defined here, before
-- can_read_post and the policies below, because SQL function bodies are checked at create time and
-- those bodies call can_moderate_content. Each function is defined once in this file.
-- contributor_threshold() holds the one literal threshold (CONTRIBUTOR_THRESHOLD).

create or replace function public.contributor_threshold()
returns integer
language sql
immutable
set search_path = public
as $$
  select 10; -- CONTRIBUTOR_THRESHOLD
$$;

-- is_contributor(uuid) is true when the user owns at least that many groups.
create or replace function public.is_contributor(_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select _user is not null
    and (select count(*) from groups g where g.owner_id = _user) >= public.contributor_threshold();
$$;

-- can_moderate_content: owners and moderators of any group, and a contributor in a non-private group
-- that the contributor did not create. The creator is groups.created_by (added in the creator block at
-- the end of this file). Legacy groups with no created_by fall back to owner_id.
-- Plpgsql, not sql: a sql body is checked at create time, and groups.created_by is added later in this file.
create or replace function public.can_moderate_content(_group uuid)
returns boolean
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if public.can_moderate_group(_group) then
    return true;
  end if;
  return exists (
           select 1 from groups g
           where g.id = _group
             and g.is_private = false
             and coalesce(g.created_by, g.owner_id) <> auth.uid()
         )
     and public.is_contributor(auth.uid());
end;
$$;

-- Visibility of suspended posts and comments follows the same rule, so a contributor who
-- suspends content in a non-private group can still see it and restore it.
create or replace function public.can_read_post(pid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from posts p
    where p.id = pid
      and public.can_read_group(p.group_id)
      and (p.status = 'active' or public.can_moderate_content(p.group_id))
  );
$$;

create or replace function public.can_read_comment(cid uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from comments c
    join posts p on p.id = c.post_id
    where c.id = cid
      and public.can_read_post(c.post_id)
      and (c.status = 'active' or public.can_moderate_content(p.group_id)));
$$;

drop policy if exists posts_select on public.posts;
create policy posts_select on public.posts
  for select to anon, authenticated
  using (
    (public.can_read_group(group_id)
      and (status = 'active' or public.can_moderate_content(group_id)))
    or (public.is_platform_admin() and public.has_open_report('post', id))
  );

-- RPCs: same bodies as above, with the content permission check.
create or replace function public.set_post_status(_post uuid, _status text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_group uuid;
begin
  if _status not in ('active','suspended') then
    raise exception 'invalid status' using errcode = '22023'; end if;
  select p.group_id into v_group from posts p where p.id = _post;
  if v_group is null then raise exception 'post not found' using errcode = 'P0002'; end if;
  if not public.can_moderate_content(v_group) then
    raise exception 'not a group moderator' using errcode = '42501'; end if;
  update posts set status = _status where id = _post;
  return true;
end; $$;

create or replace function public.set_comment_status(_comment uuid, _status text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_group uuid;
begin
  if _status not in ('active','suspended') then
    raise exception 'invalid status' using errcode = '22023'; end if;
  select p.group_id into v_group from comments c join posts p on p.id = c.post_id
  where c.id = _comment;
  if v_group is null then raise exception 'comment not found' using errcode = 'P0002'; end if;
  if not public.can_moderate_group(v_group) then
    raise exception 'not a group moderator' using errcode = '42501'; end if;
  update comments set status = _status where id = _comment;
  return true;
end; $$;

create or replace function public.edit_post(_post uuid, _body text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group uuid;
  v_body  text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select p.group_id into v_group from posts p where p.id = _post;
  if v_group is null then
    raise exception 'post not found' using errcode = 'P0002';
  end if;
  if not public.can_moderate_content(v_group) then
    raise exception 'not a group moderator' using errcode = '42501';
  end if;
  v_body := nullif(btrim(coalesce(_body, '')), '');
  if v_body is null then
    raise exception 'empty body' using errcode = '22023';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'body too long' using errcode = '22023';
  end if;
  update posts set body = v_body, edited_at = now() where id = _post;
  return true;
end;
$$;

-- Status guard: posts accept a contributor in a non-private group. Comments, groups, and
-- events keep the owner-or-moderator rule (can_moderate_group).
create or replace function public.guard_content_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group uuid;
begin
  if auth.uid() is null or new.status is not distinct from old.status then
    return new;
  end if;
  if public.is_platform_admin() then
    return new;
  end if;
  if tg_table_name = 'posts' then
    v_group := new.group_id;
  elsif tg_table_name = 'comments' then
    select p.group_id into v_group from posts p where p.id = new.post_id;
  elsif tg_table_name = 'groups' then
    v_group := new.id;
  elsif tg_table_name = 'events' then
    v_group := new.group_id;
  end if;
  if v_group is not null and (
       (tg_table_name = 'posts' and public.can_moderate_content(v_group))
       or public.can_moderate_group(v_group)
     ) then
    return new;
  end if;
  raise exception 'only a group moderator or platform admin can change status' using errcode = '42501';
end; $$;

-- ============================================================
-- Contributor flag and threshold (FEAT-001). Incremental, idempotent. Apply after the sections above.
-- A contributor is a user who owns at least contributor_threshold() groups (groups.owner_id).
-- contributor_threshold() holds the one literal threshold (CONTRIBUTOR_THRESHOLD).
-- contributor_author_ids(uuid[]) returns only the ids that are contributors.
-- ============================================================

-- contributor_threshold(), is_contributor(uuid), and can_moderate_content(uuid) are defined in the
-- Contributor moderation block above, so can_read_post and the policies there can call them.

create or replace function public.contributor_author_ids(_user_ids uuid[])
returns table (user_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select u.id from unnest(_user_ids) as u(id) where public.is_contributor(u.id);
$$;

revoke execute on function public.contributor_author_ids(uuid[]) from public;
grant execute on function public.contributor_author_ids(uuid[]) to anon, authenticated;

-- Nested private groups (FEAT-004).
-- A contributor who is a member of a private top-level group may create a
-- private child group inside it. Depth is one level. groups.parent_group_id
-- uses on delete set null so deleting a parent leaves the child as a standalone
-- private group with its own members. The guard trigger enforces the create
-- rule and blocks any other change to parent_group_id, and blocks a child from
-- becoming public. Membership in a child is separate from membership in its parent.
alter table public.groups add column if not exists parent_group_id uuid references public.groups(id) on delete set null;
create index if not exists groups_parent_group_id_idx on public.groups (parent_group_id);

create or replace function public.guard_group_parent()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  parent_row groups%rowtype;
begin
  if tg_op = 'INSERT' and new.parent_group_id is not null then
    select * into parent_row from groups where id = new.parent_group_id;
    if not found
       or not parent_row.is_private
       or parent_row.parent_group_id is not null
       or not public.is_group_member(parent_row.id)
       or not public.is_contributor(auth.uid())
       or not new.is_private then
      raise exception 'not allowed to create a subgroup here' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'UPDATE' and new.parent_group_id is distinct from old.parent_group_id then
    -- Only the foreign key set-null after the parent row is gone may change it.
    if not (
      new.parent_group_id is null
      and old.parent_group_id is not null
      and not exists (select 1 from groups g where g.id = old.parent_group_id)
    ) then
      raise exception 'subgroup parent cannot change' using errcode = '42501';
    end if;
  end if;

  if new.parent_group_id is not null and not new.is_private then
    raise exception 'a subgroup must stay private' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists groups_guard_parent on public.groups;
create trigger groups_guard_parent
  before insert or update on public.groups
  for each row execute function public.guard_group_parent();

create or replace function public.create_private_subgroup(
  _parent uuid,
  _name text,
  _description text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  insert into groups (name, description, is_private, owner_id, parent_group_id)
  values (_name, _description, true, auth.uid(), _parent)
  returning id into new_id;

  insert into group_members (group_id, user_id, role)
  values (new_id, auth.uid(), 'owner');

  return new_id;
end;
$$;

revoke execute on function public.create_private_subgroup(uuid, text, text) from public, anon;
grant execute on function public.create_private_subgroup(uuid, text, text) to authenticated;

-- ============================================================
-- Group member suspension (FEAT-S1). Incremental, idempotent. Apply after the sections above.
-- An owner, a moderator, or a contributor (in a non-private group) may suspend a group
-- member for 3 days. The suspension applies to that group only. It blocks posting and
-- commenting there. It does not block login or reading, does not touch other groups, and
-- does not hide the member's existing content. Writes go only through the RPCs below.
-- ============================================================

create table if not exists public.group_member_suspensions (
  id              uuid primary key default gen_random_uuid(),
  group_id        uuid not null references public.groups(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  suspended_by    uuid references public.profiles(id) on delete set null,
  suspended_until timestamptz not null,
  created_at      timestamptz not null default now(),
  lifted_at       timestamptz
);

-- At most one active (not lifted) suspension per member and group.
create unique index if not exists group_member_suspensions_active_uq
  on public.group_member_suspensions (group_id, user_id) where lifted_at is null;

alter table public.group_member_suspensions enable row level security;
revoke all on public.group_member_suspensions from anon, authenticated;
grant select on public.group_member_suspensions to authenticated;

-- Read: the suspended user sees their own row. Group members and anyone who can moderate
-- the group (owner, moderator, or contributor in a non-private group) see the group's rows.
drop policy if exists group_member_suspensions_select on public.group_member_suspensions;
create policy group_member_suspensions_select on public.group_member_suspensions
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_group_member(group_id)
    or public.can_moderate_content(group_id)
  );

-- is_group_member_suspended: the caller has an active suspension in this group.
-- Expired rows (suspended_until in the past) have no effect.
create or replace function public.is_group_member_suspended(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from group_member_suspensions s
    where s.group_id = gid
      and s.user_id = auth.uid()
      and s.lifted_at is null
      and s.suspended_until > now()
  );
$$;

revoke execute on function public.is_group_member_suspended(uuid) from public, anon;
grant execute on function public.is_group_member_suspended(uuid) to authenticated;

-- my_group_suspension_until: the caller's active suspension end in this group, or null.
-- The app calls it before a post or comment, to show the date in the error message.
create or replace function public.my_group_suspension_until(_group uuid)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select s.suspended_until
  from group_member_suspensions s
  where s.group_id = _group
    and s.user_id = auth.uid()
    and s.lifted_at is null
    and s.suspended_until > now()
  limit 1;
$$;

revoke execute on function public.my_group_suspension_until(uuid) from public, anon;
grant execute on function public.my_group_suspension_until(uuid) to authenticated;

-- suspend_group_member: suspend _user in _group for 3 days. Returns the end time.
-- Rules, checked in order:
--   0. Private group: refused for everyone.
--   owner: may suspend any member other than the owner.
--   moderator: may suspend members (role 'member') only.
--   contributor (can_moderate_content): may suspend members (role 'member') only.
-- Nobody suspends themselves. The owner cannot be suspended. A re-suspension resets the
-- 3-day timer and records the new imposer.
create or replace function public.suspend_group_member(_group uuid, _user uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_role  text;
  v_until timestamptz;
  v_private boolean;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select g.owner_id, g.is_private into v_owner, v_private from groups g where g.id = _group;
  if not found then
    raise exception 'group not found' using errcode = 'P0002';
  end if;
  if _user = auth.uid() then
    raise exception 'cannot suspend yourself' using errcode = '42501';
  end if;
  select gm.role into v_role from group_members gm
    where gm.group_id = _group and gm.user_id = _user;
  -- A non-member gets the same 42501 as an unauthorized caller, so the reply does not reveal membership.
  if v_role is null then
    raise exception 'not allowed to suspend' using errcode = '42501';
  end if;
  if _user = v_owner or v_role = 'owner' then
    raise exception 'the group owner cannot be suspended' using errcode = '42501';
  end if;
  if v_owner = auth.uid() then
    null;
  elsif exists (
    select 1 from group_members gm
    where gm.group_id = _group and gm.user_id = auth.uid() and gm.role = 'moderator'
  ) then
    if v_role <> 'member' then
      raise exception 'not allowed to suspend' using errcode = '42501';
    end if;
  elsif public.can_moderate_content(_group) then
    if v_role <> 'member' then
      raise exception 'not allowed to suspend' using errcode = '42501';
    end if;
  else
    raise exception 'not allowed to suspend' using errcode = '42501';
  end if;
  -- Checked after the caller's role, so a non-member gets 'not allowed' and learns nothing about the group.
  if v_private then
    raise exception 'member suspension is not available in private groups' using errcode = '42501';
  end if;
  insert into group_member_suspensions (group_id, user_id, suspended_by, suspended_until, created_at)
  values (_group, _user, auth.uid(), now() + interval '3 days', now())
  on conflict (group_id, user_id) where lifted_at is null
  do update set suspended_by = excluded.suspended_by,
                suspended_until = excluded.suspended_until,
                created_at = excluded.created_at
  returning suspended_until into v_until;
  return v_until;
end;
$$;

revoke execute on function public.suspend_group_member(uuid, uuid) from public, anon;
grant execute on function public.suspend_group_member(uuid, uuid) to authenticated;

-- lift_group_member_suspension: end an active suspension early. Allowed for the person who
-- imposed it, and for anyone who can moderate the group (owner, moderator, or contributor in
-- a non-private group). Returns true when no active suspension exists (idempotent).
create or replace function public.lift_group_member_suspension(_group uuid, _user uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not (
    public.can_moderate_content(_group)
    or exists (
      select 1 from group_member_suspensions s
      where s.group_id = _group
        and s.user_id = _user
        and s.lifted_at is null
        and s.suspended_by = auth.uid()
    )
  ) then
    raise exception 'not allowed to lift' using errcode = '42501';
  end if;
  -- Checked after the caller's rights, so a non-member gets 'not allowed to lift'.
  if exists (select 1 from groups g where g.id = _group and g.is_private) then
    raise exception 'member suspension is not available in private groups' using errcode = '42501';
  end if;
  update group_member_suspensions set lifted_at = now()
    where group_id = _group and user_id = _user and lifted_at is null;
  return true;
end;
$$;

revoke execute on function public.lift_group_member_suspension(uuid, uuid) from public, anon;
grant execute on function public.lift_group_member_suspension(uuid, uuid) to authenticated;

-- Enforcement: a suspended member cannot create posts or comments in the group. The
-- policies below are the existing definitions with one added condition each.
drop policy if exists posts_insert on public.posts;
create policy posts_insert on public.posts
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.is_group_member(group_id)
    and not public.is_group_member_suspended(group_id)
  );

drop policy if exists comments_insert on public.comments;
create policy comments_insert on public.comments
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.can_read_post(post_id)
    and not public.is_group_member_suspended(
      (select p.group_id from public.posts p where p.id = post_id)
    )
  );

-- ============================================================
-- Contributor invites: pending lookup (FEAT-I1). Incremental, idempotent. Apply after the sections above.
-- Owners and moderators of a group still check the account when they invite. A contributor
-- who is not an owner or moderator of the group, and who belongs to a private group, invites
-- without any account check. Such an invite is stored as 'pending_lookup'. The job
-- run_invite_lookup (scheduled in the pg_cron block at the end of this file) marks it 'ready'
-- when an account exists, or 'no_account' when none exists. The invitee sees only 'ready'
-- invites. A 'no_account' invite is deleted after 14 days.
-- The server sets status in a trigger. Clients cannot choose it.
-- ============================================================

alter table public.group_invites
  add column if not exists status text not null default 'ready'
    check (status in ('pending_lookup', 'ready', 'no_account'));

alter table public.group_invites
  add column if not exists no_account_since timestamptz;

-- can_invite_account: same parameter list as before.
-- Owners and moderators: the account must exist now (unchanged behavior).
-- Contributors who are not owner or moderator: no account lookup, so the answer never
-- reveals whether an email has an account. They need membership in a private group.
create or replace function public.can_invite_account(_group uuid, _email text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select (
    public.can_moderate_group(_group)
    and exists (
      select 1 from auth.users u where lower(u.email) = lower(_email)
    )
  )
  or (
    public.is_contributor(auth.uid())
    and not public.can_moderate_group(_group)
    and public.is_group_member(_group)
    and exists (
      select 1 from groups g where g.id = _group and g.is_private = true
    )
  );
$$;

-- The invitee sees an invite only once it is 'ready'. Moderators see every invite.
drop policy if exists group_invites_select on public.group_invites;
create policy group_invites_select on public.group_invites
  for select to authenticated
  using (
    public.can_moderate_group(group_id)
    or (
      lower(invited_email) = lower(auth.jwt() ->> 'email')
      and status = 'ready'
    )
  );

-- my_group_invites: same columns as before. Lists only 'ready' invites for the caller.
create or replace function public.my_group_invites()
returns table (invite_id uuid, group_name text)
language sql
security definer
set search_path = public
stable
as $$
  select i.id, case when g.status = 'active' then g.name end
  from group_invites i
  join groups g on g.id = i.group_id
  where auth.uid() is not null
    and lower(i.invited_email) = lower(auth.jwt() ->> 'email')
    and i.status = 'ready';
$$;

revoke execute on function public.my_group_invites() from public, anon;
grant execute on function public.my_group_invites() to authenticated;

-- set_group_invite_status: the server decides the status on insert.
-- Owners and moderators: 'ready' (the account check already passed in can_invite_account).
-- Everyone else: 'pending_lookup'.
create or replace function public.set_group_invite_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.status := case
    when public.can_moderate_group(new.group_id) then 'ready'
    else 'pending_lookup'
  end;
  new.no_account_since := null;
  return new;
end;
$$;

drop trigger if exists group_invites_set_status on public.group_invites;
create trigger group_invites_set_status
  before insert on public.group_invites
  for each row execute function public.set_group_invite_status();

-- run_invite_lookup: checks invites that are 'pending_lookup' or 'no_account'.
-- An account now exists: 'ready'. No account: 'no_account' (the 14-day clock starts at
-- no_account_since). A 'no_account' invite whose clock ran out is deleted.
-- Rows that already have the right status are not touched, so a second run changes nothing.
-- Returns the number of rows whose status changed. Called only by pg_cron (role postgres).
create or replace function public.run_invite_lookup()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated integer;
begin
  with checked as (
    select i.id,
           exists (
             select 1 from auth.users u where lower(u.email) = i.invited_email
           ) as has_account
    from group_invites i
    where i.status in ('pending_lookup', 'no_account')
  )
  update group_invites i
     set status = case when c.has_account then 'ready' else 'no_account' end,
         no_account_since = case
           when c.has_account then null
           else coalesce(i.no_account_since, now())
         end
    from checked c
   where c.id = i.id
     and i.status is distinct from (case when c.has_account then 'ready' else 'no_account' end);
  get diagnostics v_updated = row_count;

  delete from group_invites
   where status = 'no_account'
     and no_account_since < now() - interval '14 days';

  return v_updated;
end;
$$;

revoke execute on function public.run_invite_lookup() from public, anon, authenticated;

-- ============================================================
-- Group creator record (FEAT-001, post moderation rule). Incremental, idempotent.
-- groups.created_by is the user who created the group. can_moderate_content (defined above) uses it so a
-- contributor's post-moderation rule skips groups they created, even after they transfer ownership.
-- The trigger sets created_by on insert to auth.uid(), falling back to owner_id when there is no session.
-- On update the stored value is kept, so the owner cannot change it through groups_update.
-- Groups created before this block are backfilled from their 'created_group' activity row (the creator's
-- user_id, earliest row per group). Groups with no such row keep created_by null, and can_moderate_content
-- falls back to owner_id for them. The backfill runs while the trigger is dropped, because the update
-- trigger would otherwise keep the old null value.
-- ============================================================
alter table public.groups add column if not exists created_by uuid references public.profiles(id) on delete set null;

create or replace function public.set_group_created_by()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.owner_id);
  else
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;

drop trigger if exists groups_set_created_by on public.groups;

-- Backfill legacy rows. Only null values are filled, so a re-run changes nothing.
update public.groups g
   set created_by = a.user_id
  from (
         select distinct on (target_id) target_id, user_id
           from public.activities
          where verb = 'created_group' and target_id is not null
          order by target_id, created_at
       ) a
 where g.id = a.target_id
   and g.created_by is null;

create trigger groups_set_created_by
  before insert or update on public.groups
  for each row execute function public.set_group_created_by();

-- ============================================================
-- Invite lookup schedule (pg_cron). Apply last, after run_invite_lookup (block C) exists.
-- Before this block: enable pg_cron in the Supabase Dashboard under Database > Extensions.
-- This block does not create the extension. If pg_cron is not enabled, the block raises a
-- NOTICE and the rest of the file still applies. After enabling pg_cron, re-run this block.
-- The job 'aidpal-invite-lookup' runs at 03:00 UTC every day (cron '0 3 * * *').
-- Unscheduling the old job before scheduling keeps one job per name across re-runs.
-- ============================================================
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $j$select cron.unschedule(jobid) from cron.job where jobname = 'aidpal-invite-lookup'$j$;
    execute format(
      'select cron.schedule(%L, %L, %L)',
      'aidpal-invite-lookup',
      '0 3 * * *',
      'select public.run_invite_lookup();'
    );
  else
    raise notice 'pg_cron is not enabled. Enable it in Supabase Database > Extensions, then re-run this block.';
  end if;
end
$cron$;

-- ============================================================
-- Profile handle (FEAT-H1). Incremental, idempotent.
-- Apply after the sections above. Re-running this block changes nothing.
-- ============================================================
alter table public.profiles add column if not exists handle text;

do $h$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_handle_format') then
    alter table public.profiles
      add constraint profiles_handle_format
      check (handle is null or handle ~ '^[a-z][a-z0-9_]{2,19}$');
  end if;
end
$h$;

create unique index if not exists profiles_handle_key on public.profiles (handle);

-- The only app write path for a handle. Scoped to the caller through auth.uid().
create or replace function public.set_my_handle(_handle text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_handle text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  v_handle := lower(btrim(coalesce(_handle, '')));
  if v_handle !~ '^[a-z][a-z0-9_]{2,19}$' then
    raise exception 'invalid handle' using errcode = '22023';
  end if;
  update public.profiles
     set handle = v_handle,
         updated_at = now()
   where id = auth.uid();
  if not found then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;
  return v_handle;
end;
$$;

revoke execute on function public.set_my_handle(text) from public, anon;
grant execute on function public.set_my_handle(text) to authenticated;
-- ============================================================
-- Recommended invites (FEAT-R1). Incremental, idempotent.
-- Apply after the sections above. Re-running this block changes nothing.
-- ============================================================
alter table public.group_invites add column if not exists invite_recommended boolean not null default false;
alter table public.group_invites add column if not exists recommended_at timestamptz;
-- An owner or moderator recommends an existing pending invite. Returns only a boolean and
-- reads no account data, so the reply never shows whether the email has an account.
create or replace function public.recommend_group_invite(_group uuid, _email text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.can_moderate_group(_group) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.group_invites
     set invite_recommended = true,
         recommended_at = now()
   where group_id = _group
     and invited_email = lower(btrim(coalesce(_email, '')));
  return found;
end;
$$;
-- my_group_invite_cards: the caller's own ready invites, with the inviter's handle only. No
-- invitee fields, no auth.users, no email.
-- Drop first: create or replace cannot change a returns table shape (error 42P13).
drop function if exists public.my_group_invite_cards();
create or replace function public.my_group_invite_cards()
returns table (invite_id uuid, group_name text, invite_recommended boolean, recommended_at timestamptz, inviter_handle text)
language sql
security definer
set search_path = public
stable
as $$
  select i.id,
         case when g.status = 'active' then g.name end,
         i.invite_recommended,
         i.recommended_at,
         p.handle
  from group_invites i
  join groups g on g.id = i.group_id
  left join profiles p on p.id = i.invited_by
  where auth.uid() is not null
    and lower(i.invited_email) = lower(auth.jwt() ->> 'email')
    and i.status = 'ready'
  order by i.invite_recommended desc, i.created_at desc;
$$;
revoke execute on function public.recommend_group_invite(uuid, text) from public, anon;
grant execute on function public.recommend_group_invite(uuid, text) to authenticated;
revoke execute on function public.my_group_invite_cards() from public, anon;
grant execute on function public.my_group_invite_cards() to authenticated;
-- ============================================================
-- Profile column privileges (review fix for FEAT-H1). Incremental, idempotent.
-- Apply after the sections above. Re-running this block changes nothing.
-- profiles_update lets the owner update any column. These grants limit the authenticated role
-- to the columns the app writes, so profiles.handle changes only through set_my_handle
-- (security definer, which runs outside these grants).
-- ============================================================
revoke insert, update on public.profiles from authenticated;
grant insert (id, display_name, avatar_url, bio, updated_at) on public.profiles to authenticated;
grant update (id, display_name, avatar_url, bio, updated_at) on public.profiles to authenticated;

-- ============================================================
-- Video play tracking (FEAT-V1). Incremental, idempotent.
-- Apply after the sections above. Re-running this block changes nothing.
-- Plays are stored in AidPal's own database. user_id is set only for a signed-in viewer.
-- ============================================================
create table if not exists public.video_plays (
  id         uuid primary key default gen_random_uuid(),
  provider   text not null check (provider in ('youtube','vimeo')),
  video_id   text not null,
  post_id    uuid null references public.posts(id) on delete cascade,
  comment_id uuid null references public.comments(id) on delete cascade,
  user_id    uuid null references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.video_plays enable row level security;
revoke all on public.video_plays from public, anon, authenticated;
grant insert, select on public.video_plays to authenticated;
-- Signed-in users may insert only rows with their own user id, or with no user id.
drop policy if exists video_plays_insert on public.video_plays;
create policy video_plays_insert on public.video_plays
  for insert to authenticated
  with check (user_id is null or user_id = auth.uid());
-- Only platform admins can read individual rows. No update or delete policy exists, so both are denied.
drop policy if exists video_plays_admin_select on public.video_plays;
create policy video_plays_admin_select on public.video_plays
  for select to authenticated
  using (public.is_platform_admin());
-- record_video_play: stores one play. Checks the provider and the id format, and that the caller
-- can read the post or comment. user_id is auth.uid(), so anonymous plays have a null user_id.
-- Security definer, because anonymous callers have no insert policy.
create or replace function public.record_video_play(_provider text, _video_id text, _post_id uuid, _comment_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if _provider is null or _provider not in ('youtube','vimeo') then
    raise exception 'invalid provider' using errcode = '22023';
  end if;
  if _video_id is null
     or (_provider = 'youtube' and _video_id !~ '^[A-Za-z0-9_-]{11}$')
     or (_provider = 'vimeo' and _video_id !~ '^[0-9]{1,20}$') then
    raise exception 'invalid video id' using errcode = '22023';
  end if;
  if _post_id is null and _comment_id is null then
    raise exception 'post or comment required' using errcode = '22023';
  end if;
  if _post_id is not null and not public.can_read_post(_post_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if _comment_id is not null and not public.can_read_comment(_comment_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.video_plays (provider, video_id, post_id, comment_id, user_id)
  values (_provider, _video_id, _post_id, _comment_id, auth.uid());
end;
$$;
revoke execute on function public.record_video_play(text, text, uuid, uuid) from public;
grant execute on function public.record_video_play(text, text, uuid, uuid) to anon, authenticated;

-- ============================================================
-- Private location and interests (FEAT-L1). Incremental, idempotent.
-- Apply after the sections above. Re-running this block changes nothing.
-- Location is a country code and a city. Exact coordinates are never stored.
-- Interests are category slugs the user picked. Only the owner can read or write them,
-- through get_my_privacy_settings and set_my_privacy_settings (security definer).
-- ============================================================
alter table public.profiles add column if not exists location_country text references public.countries(code);
alter table public.profiles add column if not exists location_city text;
alter table public.profiles add column if not exists interests text[] not null default '{}';

do $l$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_location_city_chk') then
    alter table public.profiles
      add constraint profiles_location_city_chk
      check (location_city is null or (location_country is not null and char_length(location_city) between 1 and 100));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_interests_size_chk') then
    alter table public.profiles
      add constraint profiles_interests_size_chk
      check (cardinality(interests) <= 12);
  end if;
end
$l$;

-- Rejects any interest that is null or is not a group_categories slug. This covers every writer,
-- including the SQL editor and the service role. A CHECK constraint cannot hold a subquery.
create or replace function public.guard_profile_privacy_settings()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (
    select 1
      from unnest(new.interests) as s
     where s is null
        or not exists (select 1 from public.group_categories gc where gc.slug = s)
  ) then
    raise exception 'invalid interest' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_privacy_settings on public.profiles;
create trigger profiles_guard_privacy_settings
  before insert or update of interests on public.profiles
  for each row execute function public.guard_profile_privacy_settings();

-- Returns the caller's own values only. Scoped to the caller through auth.uid().
create or replace function public.get_my_privacy_settings()
returns table (location_country text, location_city text, interests text[])
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  return query
    select p.location_country, p.location_city, p.interests
      from public.profiles p
     where p.id = auth.uid();
end;
$$;

-- The only app write path for location and interests. Writes the caller's row only.
create or replace function public.set_my_privacy_settings(_country text, _city text, _interests text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_country   text;
  v_city      text;
  v_interests text[];
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  v_country := nullif(btrim(upper(coalesce(_country, ''))), '');
  if v_country is not null
     and (v_country !~ '^[A-Z]{2}$'
          or not exists (select 1 from public.countries c where c.code = v_country)) then
    raise exception 'invalid country' using errcode = '22023';
  end if;

  v_city := nullif(btrim(coalesce(_city, '')), '');
  if v_city is not null and char_length(v_city) > 100 then
    raise exception 'invalid city' using errcode = '22023';
  end if;
  if v_city is not null and v_country is null then
    raise exception 'city needs country' using errcode = '22023';
  end if;

  if exists (
    select 1
      from unnest(coalesce(_interests, '{}')) as s
     where s is null
        or not exists (select 1 from public.group_categories gc where gc.slug = s)
  ) then
    raise exception 'invalid interest' using errcode = '22023';
  end if;
  v_interests := array(
    select distinct s from unnest(coalesce(_interests, '{}')) as s order by s
  );

  update public.profiles p
     set location_country = v_country,
         location_city = v_city,
         interests = v_interests,
         updated_at = now()
   where p.id = auth.uid();
  if not found then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.get_my_privacy_settings() from public, anon;
grant execute on function public.get_my_privacy_settings() to authenticated;
revoke execute on function public.set_my_privacy_settings(text, text, text[]) from public, anon;
grant execute on function public.set_my_privacy_settings(text, text, text[]) to authenticated;

-- Column privileges. anon and authenticated may read only the eight columns below. The new
-- columns (location_country, location_city, interests) have no grant for anon or authenticated,
-- so they are neither readable nor writable there. The privacy RPCs are the only path.
-- profiles_select (row policy) is unchanged.
revoke select on public.profiles from anon, authenticated;
grant select (id, display_name, avatar_url, bio, is_admin, created_at, updated_at, handle) on public.profiles to anon, authenticated;

-- ============================================================
-- Nearby events and groups (FEAT-L2). Incremental, idempotent.
-- Apply after the sections above. Re-running this block changes nothing.
-- Matches on the caller's country only. Returns group rows and group events, so each row is
-- a group or event the caller can already read. Never returns a profile row or the caller's
-- location. Individual and public events have no location, so they are never returned.
-- This function is security definer, so it bypasses RLS on groups and events. The
-- can_read_group and can_read_event checks below are therefore required.
-- ============================================================
create or replace function public.events_near_me()
returns table (item_type text, item_id uuid, title text, group_id uuid, starts_at timestamptz, city text, country_code text)
language sql
security definer
stable
set search_path = public
as $$
  with me as (
    select p.location_country as country, p.location_city as city
      from public.profiles p
     where p.id = auth.uid()
  ),
  found as (
    select 'group'::text as item_type, g.id as item_id, g.name as title, g.id as group_id,
           null::timestamptz as starts_at, g.city as g_city, g.country_code as g_country
      from public.groups g
      cross join me
     where (
             (me.country is not null and g.country_code = me.country)
          or (g.country_code is null and me.city is not null
              and lower(btrim(g.city)) = lower(btrim(me.city)))
           )
       and public.can_read_group(g.id)
    union all
    select 'event'::text, e.id, e.title, e.group_id, e.starts_at, g.city, g.country_code
      from public.events e
      join public.groups g on g.id = e.group_id
      cross join me
     where e.scope = 'group'
       and (
             (me.country is not null and g.country_code = me.country)
          or (g.country_code is null and me.city is not null
              and lower(btrim(g.city)) = lower(btrim(me.city)))
           )
       and public.can_read_event(e.id)
  )
  select f.item_type, f.item_id, f.title, f.group_id, f.starts_at,
         f.g_city as city, f.g_country as country_code
    from found f
    cross join me
   order by (lower(btrim(f.g_city)) = lower(btrim(me.city))) desc nulls last,
            f.starts_at nulls last, f.title
   limit 50;
$$;

revoke execute on function public.events_near_me() from public, anon;
grant execute on function public.events_near_me() to authenticated;

-- ============================================================
-- Account data export and deletion (FEAT-001). Incremental, idempotent.
-- Apply after the sections above. Re-running this block changes nothing.
-- All three functions act only on auth.uid(). They are security definer, so they bypass RLS,
-- and every query filters on the caller's id. Each one raises 42501 when the caller is signed out.
-- ============================================================
create or replace function public.export_my_data()
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select lower(u.email) into v_email from auth.users u where u.id = v_uid;
  return jsonb_build_object(
    'profile', (select to_jsonb(pr) from public.profiles pr where pr.id = v_uid),
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
               'group_id', gm.group_id, 'name', g.name, 'role', gm.role, 'created_at', gm.created_at)
             order by gm.created_at)
        from public.group_members gm
        join public.groups g on g.id = gm.group_id
       where gm.user_id = v_uid
    ), '[]'::jsonb),
    'posts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', po.id, 'group_id', po.group_id, 'body', po.body,
               'status', po.status, 'created_at', po.created_at)
             order by po.created_at)
        from public.posts po
       where po.author_id = v_uid
    ), '[]'::jsonb),
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'post_id', c.post_id, 'body', c.body,
               'status', c.status, 'created_at', c.created_at)
             order by c.created_at)
        from public.comments c
       where c.author_id = v_uid
    ), '[]'::jsonb),
    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_id', r.post_id, 'type', r.type, 'created_at', r.created_at)
             order by r.created_at)
        from public.reactions r
       where r.user_id = v_uid
    ), '[]'::jsonb),
    'invitations', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'group_id', i.group_id, 'invited_email', i.invited_email,
               'invited_by', i.invited_by, 'created_at', i.created_at)
             order by i.created_at)
        from public.group_invites i
       where i.invited_by = v_uid
          or i.invited_email = v_email
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.my_storage_paths()
returns table (bucket text, path text)
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return query
    select 'media'::text, m.storage_path
      from public.media m
     where m.uploader_id = auth.uid()
    union all
    select 'event-covers'::text, e.cover_path
      from public.events e
     where e.creator_id = auth.uid()
       and e.cover_path is not null
    union all
    select 'media'::text, substring(e.cover_url from '/storage/v1/object/public/media/(.*)$')
      from public.events e
     where e.creator_id = auth.uid()
       and e.cover_url ~ '/storage/v1/object/public/media/.+$';
end;
$$;

create or replace function public.delete_my_account()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- The delete cascades to profiles, and through the existing foreign keys to every row the
  -- caller owns, including groups the caller owns.
  delete from auth.users where id = v_uid;
  return found;
end;
$$;

revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
revoke execute on function public.my_storage_paths() from public, anon;
grant execute on function public.my_storage_paths() to authenticated;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
-- ============================================================
-- Rate limits (FEAT-002). Incremental, idempotent. Apply after the sections above. Re-running this block changes nothing.
-- Limits, counted per user over a rolling window:
--   posts and comments share one bucket: 20 per hour
--   group invites: 30 per day
--   reports: 10 per hour
-- Rows are not counted when auth.uid() is null (SQL editor and service role).
-- Rows are kept in rate_limit_events and deleted with the profile. No pruning job yet.
create table if not exists public.rate_limit_events (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid not null references public.profiles(id) on delete cascade,
  action     text not null check (action in ('post_or_comment','invite','report')),
  created_at timestamptz not null default now()
);
create index if not exists rate_limit_events_actor_action_idx
  on public.rate_limit_events (actor_id, action, created_at desc);
alter table public.rate_limit_events enable row level security;

-- rate_limit_check: counts the caller's events of one action inside the window. At the limit it
-- raises SQLSTATE 53400. Otherwise it records this event and returns true.
create or replace function public.rate_limit_check(_action text, _limit integer, _window interval)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    return true;
  end if;
  select count(*) into v_count
    from public.rate_limit_events e
   where e.actor_id = v_uid
     and e.action = _action
     and e.created_at > now() - _window;
  if v_count >= _limit then
    raise exception 'rate limit exceeded' using errcode = '53400';
  end if;
  insert into public.rate_limit_events (actor_id, action) values (v_uid, _action);
  return true;
end;
$$;

-- guard_rate_limit: BEFORE INSERT trigger function. Maps the table to its bucket.
create or replace function public.guard_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name in ('posts', 'comments') then
    perform public.rate_limit_check('post_or_comment', 20, interval '1 hour');
  elsif tg_table_name = 'group_invites' then
    perform public.rate_limit_check('invite', 30, interval '1 day');
  elsif tg_table_name = 'reports' then
    perform public.rate_limit_check('report', 10, interval '1 hour');
  end if;
  return new;
end;
$$;

drop trigger if exists posts_rate_limit on public.posts;
create trigger posts_rate_limit
  before insert on public.posts
  for each row execute function public.guard_rate_limit();

drop trigger if exists comments_rate_limit on public.comments;
create trigger comments_rate_limit
  before insert on public.comments
  for each row execute function public.guard_rate_limit();

drop trigger if exists group_invites_rate_limit on public.group_invites;
create trigger group_invites_rate_limit
  before insert on public.group_invites
  for each row execute function public.guard_rate_limit();

drop trigger if exists reports_rate_limit on public.reports;
create trigger reports_rate_limit
  before insert on public.reports
  for each row execute function public.guard_rate_limit();

-- Both functions are SECURITY DEFINER and run as their owner. No client role needs EXECUTE on them.
revoke execute on function public.rate_limit_check(text, integer, interval) from public, anon, authenticated;
revoke execute on function public.guard_rate_limit() from public, anon, authenticated;

-- Event cover delete policy (phase-1 gate fix for FEAT-001). Incremental, idempotent. Apply after the sections above. Re-running this block changes nothing.
-- Event creators can read and delete their event's cover files (account deletion removes them),
-- including after they lose read access to a group-scope event. The check runs as definer
-- because events_select hides such an event from its creator, and a policy subquery would miss it.
create or replace function public.is_event_creator(_event_id text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from events e
    where e.id::text = _event_id
      and e.creator_id = auth.uid()
  );
$$;
revoke execute on function public.is_event_creator(text) from public, anon;
grant execute on function public.is_event_creator(text) to authenticated;
drop policy if exists event_covers_owner_select on storage.objects;
create policy event_covers_owner_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'event-covers'
    and public.is_event_creator((storage.foldername(name))[2])
  );
drop policy if exists event_covers_delete on storage.objects;
create policy event_covers_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'event-covers'
    and public.is_event_creator((storage.foldername(name))[2])
  );
-- ==============================
-- Notification queue and dispatch (FEAT-006). Incremental, idempotent. Apply after the sections above. Re-running this block changes nothing.
-- Every notification is queued, even when email is off. The database sends nothing.
-- POST /api/notifications/dispatch claims queued rows and sends them through the email adapter, which is on only when RESEND_API_KEY and EMAIL_FROM are set.
-- Rows hold ids and addresses only. No message body is stored.
-- The dispatch secret is never stored. notification_dispatch_config keeps its SHA-256 hash, and every dispatch function checks the secret against it.
-- ==============================
create table if not exists public.notification_queue (
  id              uuid primary key default gen_random_uuid(),
  channel         text not null check (channel in ('email','push')),
  kind            text not null check (kind in ('invite','reply','event_reminder')),
  recipient_id    uuid references public.profiles(id) on delete cascade,
  recipient_email text,
  payload         jsonb not null default '{}'::jsonb,
  dedupe_key      text not null unique,
  status          text not null default 'queued' check (status in ('queued','sending','sent','failed')),
  attempts        integer not null default 0,
  last_error      text,
  locked_at       timestamptz,
  created_at      timestamptz not null default now(),
  sent_at         timestamptz
);
create index if not exists notification_queue_status_channel_created_idx on public.notification_queue (status, channel, created_at);
alter table public.notification_queue enable row level security;
revoke all on public.notification_queue from public, anon, authenticated;
create table if not exists public.notification_dispatch_config (
  id               integer primary key check (id = 1),
  cron_secret_hash text not null
);
alter table public.notification_dispatch_config enable row level security;
revoke all on public.notification_dispatch_config from public, anon, authenticated;
-- notify_on_invite: queues one email for each new group invite. The dedupe key makes a repeated queue insert a no-op.
create or replace function public.notify_on_invite()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notification_queue (channel, kind, recipient_email, payload, dedupe_key)
  values (
    'email',
    'invite',
    new.invited_email,
    jsonb_build_object('group_id', new.group_id, 'invite_id', new.id),
    'invite:' || new.id || ':email'
  )
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;
-- notify_on_reply: queues one reply email for the post author when someone else comments on an active comment.
-- The payload carries group_id so the email can link to the group page that shows the post.
create or replace function public.notify_on_reply()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_post_author uuid;
  v_group_id    uuid;
begin
  if new.status <> 'active' then
    return new;
  end if;
  select p.author_id, p.group_id into v_post_author, v_group_id
  from public.posts p
  where p.id = new.post_id;
  if v_post_author is null or v_post_author = new.author_id then
    return new;
  end if;
  insert into public.notification_queue (channel, kind, recipient_id, recipient_email, payload, dedupe_key)
  values (
    'email',
    'reply',
    v_post_author,
    (select u.email from auth.users u where u.id = v_post_author),
    jsonb_build_object('group_id', v_group_id, 'post_id', new.post_id, 'comment_id', new.id),
    'reply:' || new.id || ':' || v_post_author || ':email'
  )
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;
revoke execute on function public.notify_on_invite() from public, anon, authenticated;
revoke execute on function public.notify_on_reply() from public, anon, authenticated;
drop trigger if exists group_invites_notify on public.group_invites;
create trigger group_invites_notify
  after insert on public.group_invites
  for each row execute function public.notify_on_invite();
drop trigger if exists comments_notify on public.comments;
create trigger comments_notify
  after insert on public.comments
  for each row execute function public.notify_on_reply();
-- enqueue_due_reminders: queues one reminder per recipient for active events that start within the window.
-- Recipients are users who marked interest or volunteer, not the creator. Returns the number of rows inserted.
create or replace function public.enqueue_due_reminders(_window interval default interval '24 hours')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  with recipients as (
    select ei.event_id, ei.user_id from public.event_interests ei
    union
    select ev.event_id, ev.user_id from public.event_volunteers ev
  )
  insert into public.notification_queue (channel, kind, recipient_id, recipient_email, payload, dedupe_key)
  select
    'email',
    'event_reminder',
    r.user_id,
    (select u.email from auth.users u where u.id = r.user_id),
    jsonb_build_object('event_id', e.id, 'starts_at', e.starts_at),
    'reminder:' || e.id || ':' || r.user_id || ':email'
  from recipients r
  join public.events e on e.id = r.event_id
  where e.status = 'active'
    and e.starts_at > now()
    and e.starts_at <= now() + _window
    and r.user_id <> e.creator_id
  on conflict (dedupe_key) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.enqueue_due_reminders(interval) from public, anon, authenticated;
-- assert_dispatch_secret: raises 42501 unless the secret hashes to the stored value. A missing config row or a null secret fails.
create or replace function public.assert_dispatch_secret(_secret text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
begin
  select c.cron_secret_hash into v_hash
  from public.notification_dispatch_config c
  where c.id = 1;
  if _secret is null or v_hash is null
     or encode(sha256(convert_to(_secret, 'UTF8')), 'hex') <> v_hash then
    raise exception 'bad dispatch secret' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function public.assert_dispatch_secret(text) from public, anon, authenticated;
-- refresh_notification_queue: checks the secret, then queues due reminders. Returns the number of rows inserted.
create or replace function public.refresh_notification_queue(_secret text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_dispatch_secret(_secret);
  return public.enqueue_due_reminders();
end;
$$;
revoke execute on function public.refresh_notification_queue(text) from public;
grant execute on function public.refresh_notification_queue(text) to anon, authenticated;
-- claim_notifications: checks the secret, then marks up to _limit due rows as 'sending' and returns them.
-- A row is due when it is queued, or when an earlier claim has been 'sending' for over 10 minutes.
-- Rows stop being claimed after 3 attempts.
create or replace function public.claim_notifications(_secret text, _channels text[], _limit integer default 50)
returns setof public.notification_queue
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_dispatch_secret(_secret);
  return query
    with picked as (
      select q.id
      from public.notification_queue q
      where q.channel = any(_channels)
        and q.attempts < 3
        and (
          q.status = 'queued'
          or (q.status = 'sending' and q.locked_at < now() - interval '10 minutes')
        )
      order by q.created_at
      limit _limit
      for update skip locked
    )
    update public.notification_queue n
    set status = 'sending', attempts = n.attempts + 1, locked_at = now()
    from picked
    where n.id = picked.id
    returning n.*;
end;
$$;
revoke execute on function public.claim_notifications(text, text[], integer) from public;
grant execute on function public.claim_notifications(text, text[], integer) to anon, authenticated;
-- mark_notification: records one send. On success the row is 'sent'. On failure the row is retried
-- ('queued') until attempts reaches 3, then it is 'failed'. Returns false when no row has that id.
create or replace function public.mark_notification(_secret text, _id uuid, _ok boolean, _error text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  perform public.assert_dispatch_secret(_secret);
  update public.notification_queue q
  set status = case
        when _ok then 'sent'
        when q.attempts >= 3 then 'failed'
        else 'queued'
      end,
      sent_at = case when _ok then now() else q.sent_at end,
      last_error = case when _ok then null else _error end
  where q.id = _id;
  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;
revoke execute on function public.mark_notification(text, uuid, boolean, text) from public;
grant execute on function public.mark_notification(text, uuid, boolean, text) to anon, authenticated;
-- ============================================================
-- Organizer counts (FEAT-008). Incremental, idempotent. Apply after the sections above. Re-running this block changes nothing.
-- Both functions are security definer and compute counts only after their own permission check, so
-- a viewer who is not an organizer never gets a count. Each one raises 42501 when the check fails.

create or replace function public.group_organizer_counts(_group uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if not public.can_moderate_group(_group) then
    raise exception 'not a group moderator' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'members', (select count(*) from group_members gm where gm.group_id = _group),
    'moderators', (select count(*) from group_members gm
                    where gm.group_id = _group and gm.role in ('moderator','owner'))
  );
end;
$$;
revoke execute on function public.group_organizer_counts(uuid) from public, anon;
grant execute on function public.group_organizer_counts(uuid) to authenticated;

create or replace function public.event_rsvp_counts(_event uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_scope text;
  v_group uuid;
begin
  select e.scope, e.group_id into v_scope, v_group
    from events e where e.id = _event;
  if not (
    public.can_manage_event(_event)
    or (v_scope = 'group' and public.can_moderate_group(v_group))
  ) then
    raise exception 'not an event organizer' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'interested', (select count(*) from event_interests ei where ei.event_id = _event),
    'volunteers', (select count(*) from event_volunteers ev where ev.event_id = _event)
  );
end;
$$;
revoke execute on function public.event_rsvp_counts(uuid) from public, anon;
grant execute on function public.event_rsvp_counts(uuid) to authenticated;
-- Event coordinates for the map (FEAT-010). Incremental, idempotent. Apply after the sections above. Re-running this block changes nothing.
-- Organizers set optional coordinates through set_event_coordinates. Free-text location is not geocoded.
alter table public.events add column if not exists latitude numeric(9,6);
alter table public.events add column if not exists longitude numeric(9,6);
alter table public.events drop constraint if exists events_coordinates_range;
alter table public.events add constraint events_coordinates_range check (
  (latitude is null and longitude is null) or
  (latitude is not null and longitude is not null
   and latitude between -90 and 90 and longitude between -180 and 180)
);
-- set_event_coordinates: raises 42501 unless the caller can manage the event (creator or group owner),
-- then stores the pair. Passing nulls clears the location. Raises P0002 if the event is missing.
create or replace function public.set_event_coordinates(_event uuid, _latitude numeric, _longitude numeric)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.can_manage_event(_event) then
    raise exception 'not an event manager' using errcode = '42501';
  end if;
  update public.events
     set latitude = _latitude, longitude = _longitude
   where id = _event;
  if not found then
    raise exception 'event not found' using errcode = 'P0002';
  end if;
  return true;
end;
$$;
revoke execute on function public.set_event_coordinates(uuid, numeric, numeric) from public, anon;
grant execute on function public.set_event_coordinates(uuid, numeric, numeric) to authenticated;-- Event read policy split (FEAT-010 fix). Incremental, idempotent. Apply after the sections above. Re-running this block changes nothing.
-- events_select had an admin OR-branch that called has_open_report. has_open_report is revoked from anon, so
-- every anonymous read of events raised 42501 instead of returning public rows. The admin branch now lives in
-- its own policy for authenticated only. Signed-in behaviour is unchanged.
drop policy if exists events_select on public.events;
create policy events_select on public.events
  for select to anon, authenticated
  using (public.can_read_event(id));
drop policy if exists events_admin_review_select on public.events;
create policy events_admin_review_select on public.events
  for select to authenticated
  using (public.is_platform_admin() and public.has_open_report('event', id));
-- Web Push subscriptions (FEAT-011). Incremental, idempotent. Apply after the sections above. Re-running this block changes nothing.
-- A subscription belongs to one account. Its owner can read, add, and delete it. The dispatch route reads and
-- deletes subscriptions only through the secret-checked functions below. Push rows in notification_queue hold ids only.
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth_key   text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public, anon, authenticated;
grant select, insert, delete on public.push_subscriptions to authenticated;
drop policy if exists push_subscriptions_select on public.push_subscriptions;
drop policy if exists push_subscriptions_insert on public.push_subscriptions;
drop policy if exists push_subscriptions_delete on public.push_subscriptions;
create policy push_subscriptions_select on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());
create policy push_subscriptions_insert on public.push_subscriptions
  for insert to authenticated with check (user_id = auth.uid());
create policy push_subscriptions_delete on public.push_subscriptions
  for delete to authenticated using (user_id = auth.uid());
-- notify_on_invite: the email row is unchanged from the FEAT-006 block. A push row is queued only when the
-- invited email belongs to an account with a profile, because notification_queue.recipient_id references profiles.
-- group_invites.invited_email is stored lowercase.
create or replace function public.notify_on_invite()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recipient uuid;
begin
  insert into public.notification_queue (channel, kind, recipient_email, payload, dedupe_key)
  values (
    'email',
    'invite',
    new.invited_email,
    jsonb_build_object('group_id', new.group_id, 'invite_id', new.id),
    'invite:' || new.id || ':email'
  )
  on conflict (dedupe_key) do nothing;
  select u.id into v_recipient
  from auth.users u
  join public.profiles p on p.id = u.id
  where lower(u.email) = new.invited_email;
  if v_recipient is not null then
    insert into public.notification_queue (channel, kind, recipient_id, payload, dedupe_key)
    values (
      'push',
      'invite',
      v_recipient,
      jsonb_build_object('group_id', new.group_id, 'invite_id', new.id),
      'invite:' || new.id || ':push'
    )
    on conflict (dedupe_key) do nothing;
  end if;
  return new;
end;
$$;
-- notify_on_reply: the email row is unchanged from the FEAT-006 block. The post author also gets a push row.
create or replace function public.notify_on_reply()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_post_author uuid;
  v_group_id    uuid;
begin
  if new.status <> 'active' then
    return new;
  end if;
  select p.author_id, p.group_id into v_post_author, v_group_id
  from public.posts p
  where p.id = new.post_id;
  if v_post_author is null or v_post_author = new.author_id then
    return new;
  end if;
  insert into public.notification_queue (channel, kind, recipient_id, recipient_email, payload, dedupe_key)
  values (
    'email',
    'reply',
    v_post_author,
    (select u.email from auth.users u where u.id = v_post_author),
    jsonb_build_object('group_id', v_group_id, 'post_id', new.post_id, 'comment_id', new.id),
    'reply:' || new.id || ':' || v_post_author || ':email'
  )
  on conflict (dedupe_key) do nothing;
  insert into public.notification_queue (channel, kind, recipient_id, payload, dedupe_key)
  values (
    'push',
    'reply',
    v_post_author,
    jsonb_build_object('group_id', v_group_id, 'post_id', new.post_id, 'comment_id', new.id),
    'reply:' || new.id || ':' || v_post_author || ':push'
  )
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;
-- enqueue_due_reminders: the email rows are unchanged from the FEAT-006 block. Each recipient also gets a push row.
-- Returns the number of email rows inserted. Push rows are queued in the same call but not counted.
create or replace function public.enqueue_due_reminders(_window interval default interval '24 hours')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  with recipients as (
    select ei.event_id, ei.user_id from public.event_interests ei
    union
    select ev.event_id, ev.user_id from public.event_volunteers ev
  )
  insert into public.notification_queue (channel, kind, recipient_id, recipient_email, payload, dedupe_key)
  select
    'email',
    'event_reminder',
    r.user_id,
    (select u.email from auth.users u where u.id = r.user_id),
    jsonb_build_object('event_id', e.id, 'starts_at', e.starts_at),
    'reminder:' || e.id || ':' || r.user_id || ':email'
  from recipients r
  join public.events e on e.id = r.event_id
  where e.status = 'active'
    and e.starts_at > now()
    and e.starts_at <= now() + _window
    and r.user_id <> e.creator_id
  on conflict (dedupe_key) do nothing;
  get diagnostics v_count = row_count;
  with recipients as (
    select ei.event_id, ei.user_id from public.event_interests ei
    union
    select ev.event_id, ev.user_id from public.event_volunteers ev
  )
  insert into public.notification_queue (channel, kind, recipient_id, payload, dedupe_key)
  select
    'push',
    'event_reminder',
    r.user_id,
    jsonb_build_object('event_id', e.id, 'starts_at', e.starts_at),
    'reminder:' || e.id || ':' || r.user_id || ':push'
  from recipients r
  join public.events e on e.id = r.event_id
  where e.status = 'active'
    and e.starts_at > now()
    and e.starts_at <= now() + _window
    and r.user_id <> e.creator_id
  on conflict (dedupe_key) do nothing;
  return v_count;
end;
$$;
revoke execute on function public.enqueue_due_reminders(interval) from public, anon, authenticated;
-- push_subscriptions_for_recipient: checks the dispatch secret, then returns the subscriptions of one recipient.
create or replace function public.push_subscriptions_for_recipient(_secret text, _recipient uuid)
returns table (endpoint text, p256dh text, auth_key text)
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_dispatch_secret(_secret);
  return query
    select s.endpoint, s.p256dh, s.auth_key
    from public.push_subscriptions s
    where s.user_id = _recipient;
end;
$$;
revoke execute on function public.push_subscriptions_for_recipient(text, uuid) from public;
grant execute on function public.push_subscriptions_for_recipient(text, uuid) to anon, authenticated;
-- mark_push_gone: checks the dispatch secret, then deletes the subscription with that endpoint. Returns true.
create or replace function public.mark_push_gone(_secret text, _endpoint text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_dispatch_secret(_secret);
  delete from public.push_subscriptions s
  where s.endpoint = _endpoint;
  return true;
end;
$$;
revoke execute on function public.mark_push_gone(text, text) from public;
grant execute on function public.mark_push_gone(text, text) to anon, authenticated;
-- Content appeals (FEAT-012). Incremental, idempotent. Apply after the sections above. Re-running this block changes nothing.
-- The author of a suspended post, comment, or event can appeal once per item. The item needs a resolved report,
-- which admin_review_target('suspend') creates. Group moderators read appeals for their group. Platform admins
-- decide each appeal through decide_appeal, which calls admin_review_target ('restore' on accept, 'suspend' on deny).
create table if not exists public.content_appeals (
  id           uuid primary key default gen_random_uuid(),
  appellant_id uuid not null references public.profiles(id) on delete cascade,
  target_type  text not null check (target_type in ('post','comment','event')),
  target_id    uuid not null,
  group_id     uuid references public.groups(id) on delete cascade,
  reason       text not null check (char_length(btrim(reason)) between 1 and 1000),
  status       text not null default 'open' check (status in ('open','accepted','denied')),
  created_at   timestamptz not null default now(),
  decided_at   timestamptz,
  decided_by   uuid references public.profiles(id) on delete set null,
  unique (appellant_id, target_type, target_id)
);
alter table public.content_appeals enable row level security;
revoke all on public.content_appeals from public, anon, authenticated;
grant select on public.content_appeals to authenticated;
drop policy if exists content_appeals_select on public.content_appeals;
create policy content_appeals_select on public.content_appeals
  for select to authenticated
  using (
    appellant_id = auth.uid()
    or public.is_platform_admin()
    or (group_id is not null and public.can_moderate_group(group_id))
  );
-- The caller's own suspended posts, comments, and events that have a resolved report. label is the first
-- 80 characters of the caller's own text. appeal_status is the status of the caller's appeal, or null.
create or replace function public.my_appealable_items()
returns table (target_type text, target_id uuid, label text, appeal_status text)
language sql
security definer
stable
set search_path = public
as $$
  with mine as (
    select 'post'::text as item_type, p.id as item_id, left(coalesce(p.body, ''), 80) as item_label, p.status as item_status
      from public.posts p
     where p.author_id = auth.uid()
    union all
    select 'comment'::text, c.id, left(coalesce(c.body, ''), 80), c.status
      from public.comments c
     where c.author_id = auth.uid()
    union all
    select 'event'::text, e.id, left(coalesce(e.title, ''), 80), e.status
      from public.events e
     where e.creator_id = auth.uid()
  )
  select m.item_type, m.item_id, m.item_label, a.status
    from mine m
    left join public.content_appeals a
      on a.target_type = m.item_type
     and a.target_id = m.item_id
     and a.appellant_id = auth.uid()
   where m.item_status = 'suspended'
     and exists (
       select 1 from public.reports r
        where r.target_type = m.item_type
          and r.target_id = m.item_id
          and r.status = 'resolved'
     )
   order by m.item_type, m.item_id;
$$;
-- Files an appeal for the caller's own suspended item that has a resolved report. Returns the appeal id.
-- A second appeal for the same item fails with 23505 from the unique constraint.
create or replace function public.submit_appeal(_target_type text, _target_id uuid, _reason text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me     uuid := auth.uid();
  v_reason text := btrim(_reason);
  v_owner  uuid;
  v_group  uuid;
  v_status text;
  v_id     uuid;
begin
  if v_me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if v_reason is null or char_length(v_reason) not between 1 and 1000 then
    raise exception 'invalid reason' using errcode = '22023';
  end if;
  if _target_type = 'post' then
    select p.author_id, p.group_id, p.status into v_owner, v_group, v_status
      from public.posts p where p.id = _target_id;
  elsif _target_type = 'comment' then
    select c.author_id, p.group_id, c.status into v_owner, v_group, v_status
      from public.comments c join public.posts p on p.id = c.post_id
     where c.id = _target_id;
  elsif _target_type = 'event' then
    select e.creator_id, e.group_id, e.status into v_owner, v_group, v_status
      from public.events e where e.id = _target_id;
  else
    raise exception 'invalid target type' using errcode = '22023';
  end if;
  if v_owner is distinct from v_me or v_status is distinct from 'suspended' then
    raise exception 'this item cannot be appealed' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.reports r
     where r.target_type = _target_type
       and r.target_id = _target_id
       and r.status = 'resolved'
  ) then
    raise exception 'this item cannot be appealed' using errcode = '42501';
  end if;
  insert into public.content_appeals (appellant_id, target_type, target_id, group_id, reason)
  values (v_me, _target_type, _target_id, v_group, v_reason)
  returning id into v_id;
  return v_id;
end;
$$;
-- Platform admins only. accept restores the item and sets the appeal to 'accepted'. deny keeps the item
-- suspended ('suspend' is a no-op on status) and sets the appeal to 'denied'. Only an open appeal can be decided.
create or replace function public.decide_appeal(_appeal uuid, _decision text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_appeal public.content_appeals%rowtype;
begin
  if not public.is_platform_admin() then
    raise exception 'not a platform admin' using errcode = '42501';
  end if;
  if _decision not in ('accept','deny') then
    raise exception 'invalid decision' using errcode = '22023';
  end if;
  select a.* into v_appeal from public.content_appeals a where a.id = _appeal for update;
  if not found then
    raise exception 'appeal not found' using errcode = 'P0002';
  end if;
  if v_appeal.status <> 'open' then
    raise exception 'appeal is not open' using errcode = '22023';
  end if;
  perform public.admin_review_target(
    v_appeal.target_type,
    v_appeal.target_id,
    case when _decision = 'accept' then 'restore' else 'suspend' end
  );
  update public.content_appeals
     set status = case when _decision = 'accept' then 'accepted' else 'denied' end,
         decided_at = now(),
         decided_by = auth.uid()
   where id = _appeal;
  return true;
end;
$$;
revoke execute on function public.my_appealable_items() from public, anon;
grant execute on function public.my_appealable_items() to authenticated;
revoke execute on function public.submit_appeal(text, uuid, text) from public, anon;
grant execute on function public.submit_appeal(text, uuid, text) to authenticated;
revoke execute on function public.decide_appeal(uuid, text) from public, anon;
grant execute on function public.decide_appeal(uuid, text) to authenticated;
