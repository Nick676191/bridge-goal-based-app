-- PYN database: blocking, reporting and deleting your account.
-- Apple requires all three for apps where people post and message.
--
-- How to run it: in the Supabase dashboard, open SQL Editor, click "New
-- query", paste this whole file, and click Run. Run it once, after the
-- earlier files in this folder.
--
-- What it adds:
--   - blocks: who blocked whom. Blocking unfollows both ways, and blocked
--     people can't follow you, start a one-on-one chat with you, or send
--     messages in your one-on-one chat. The app also hides each person's
--     posts and activity from the other.
--   - reports: anyone can report a profile, goal, tip, update, reply or
--     message. Nobody can read reports through the app; you review them in
--     the dashboard (see "Reviewing reports" at the bottom).
--   - delete_my_account(): deletes the logged-in person's account and
--     everything they posted. (The app removes their photos and videos first.)


-- ─── Blocks ─────────────────────────────────────────────────────────────────

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on public.blocks (blocked_id);

alter table public.blocks enable row level security;

-- You see blocks you made, and blocks against you (so the app can hide
-- their content from you too). The app never shows who blocked you.
create policy "You see blocks that involve you"
  on public.blocks for select to authenticated
  using (blocker_id = (select auth.uid()) or blocked_id = (select auth.uid()));
create policy "You can block people"
  on public.blocks for insert to authenticated with check (blocker_id = (select auth.uid()));
create policy "You can unblock people"
  on public.blocks for delete to authenticated using (blocker_id = (select auth.uid()));

-- "Has either of these two people blocked the other?"
create function public.is_blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

-- Blocking someone unfollows in both directions.
create function public.unfollow_on_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.follows
  where (follower_id = new.blocker_id and followee_id = new.blocked_id)
     or (follower_id = new.blocked_id and followee_id = new.blocker_id);
  return new;
end;
$$;

create trigger unfollow_on_block after insert on public.blocks
  for each row execute function public.unfollow_on_block();

-- No following across a block.
drop policy "You can follow people" on public.follows;
create policy "You can follow people"
  on public.follows for insert to authenticated
  with check (follower_id = (select auth.uid()) and not public.is_blocked_between(follower_id, followee_id));

-- No messages in a one-on-one chat across a block. (Groups carry on; the
-- app hides a blocked person's messages there.)
create function public.direct_chat_blocked(conv uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversations c
    join public.conversation_members a on a.conversation_id = c.id
    join public.conversation_members b on b.conversation_id = c.id and b.user_id <> a.user_id
    where c.id = conv and not c.is_group and public.is_blocked_between(a.user_id, b.user_id)
  );
$$;

drop policy "Members can send messages as themselves" on public.messages;
create policy "Members can send messages as themselves"
  on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.is_member(conversation_id)
    and not public.direct_chat_blocked(conversation_id)
  );

-- Starting a one-on-one chat checks for a block first.
create or replace function public.open_direct_chat(other uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  key text;
  conv uuid;
begin
  if me is null then raise exception 'Not logged in'; end if;
  if other = me then raise exception 'You can''t message yourself'; end if;
  if not exists (select 1 from public.profiles where id = other) then raise exception 'That account doesn''t exist'; end if;
  if public.is_blocked_between(me, other) then raise exception 'You can''t message this account'; end if;
  key := least(me::text, other::text) || ':' || greatest(me::text, other::text);
  insert into public.conversations (is_group, direct_key, created_by)
  values (false, key, me)
  on conflict (direct_key) do nothing;
  select id into conv from public.conversations where direct_key = key;
  insert into public.conversation_members (conversation_id, user_id)
  values (conv, me), (conv, other)
  on conflict do nothing;
  return conv;
end;
$$;


-- ─── Reports ────────────────────────────────────────────────────────────────

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  target_kind text not null check (target_kind in ('profile', 'goal', 'tip', 'update', 'reply', 'message')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 1 and 60),
  details text check (details is null or char_length(details) <= 500),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  created_at timestamptz not null default now()
);
create index reports_open_idx on public.reports (created_at desc) where status = 'open';

alter table public.reports enable row level security;

-- People can file reports as themselves. There's no rule that lets anyone
-- read them through the app; only the dashboard (you) can.
create policy "You can report as yourself"
  on public.reports for insert to authenticated with check (reporter_id = (select auth.uid()));


-- ─── Deleting your account ──────────────────────────────────────────────────
-- Deletes your login; everything that belongs to it goes with it: profile,
-- goals, commits, encouragements, tips, updates, replies, stars, follows,
-- blocks, messages you sent, reactions and notifications. Reports you filed
-- stay, without your name. Chats other people are in stay, minus your messages.

create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then raise exception 'Not logged in'; end if;
  delete from auth.users where id = me;
end;
$$;


-- ─── Let the app reach these ────────────────────────────────────────────────

grant select, insert, delete on public.blocks to authenticated;
grant insert on public.reports to authenticated;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;


-- ─── Reviewing reports ──────────────────────────────────────────────────────
-- A ready-made list of open reports with the reported content next to them.
-- It lives in a separate "moderation" schema that the app can't reach.
-- To see it: SQL Editor, run   select * from moderation.open_reports;
-- (or Table Editor, switch the schema dropdown to "moderation").

create schema moderation;
revoke all on schema moderation from public;

create view moderation.open_reports as
select
  r.created_at as reported_at,
  r.target_kind as what,
  r.reason,
  r.details,
  reporter.username as reported_by,
  owner.username as posted_by,
  c.content,
  r.target_id,
  r.id as report_id
from public.reports r
left join public.profiles reporter on reporter.id = r.reporter_id
left join lateral (
  select x.author, x.content from (
    select g.author_id as author, g.subject || ': ' || g.body as content
      from public.goals g where r.target_kind = 'goal' and g.id = r.target_id
    union all
    select t.author_id, t.text from public.tips t where r.target_kind = 'tip' and t.id = r.target_id
    union all
    select u.author_id, u.text from public.updates u where r.target_kind = 'update' and u.id = r.target_id
    union all
    select rp.author_id, rp.text from public.replies rp where r.target_kind = 'reply' and rp.id = r.target_id
    union all
    select m.sender_id, coalesce(m.text, '(shared a goal)') from public.messages m
      where r.target_kind = 'message' and m.id = r.target_id
    union all
    select p.id, p.name || ': ' || p.bio from public.profiles p where r.target_kind = 'profile' and p.id = r.target_id
  ) x
  limit 1
) c on true
left join public.profiles owner on owner.id = c.author
where r.status = 'open'
order by r.created_at desc;
