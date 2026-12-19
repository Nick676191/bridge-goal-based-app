-- PYN database: deleting your own posts.
--
-- How to run it: in the Supabase dashboard, open SQL Editor, click "New
-- query", paste this whole file, and click Run. Run it once, after the
-- earlier files in this folder.
--
-- The database already lets you delete your own goals, tips, updates and
-- replies (and only your own). This file fixes three things around that:
--
--   1. A goal someone shared in a message with no note couldn't be deleted,
--      because a message had to have text or a goal. Now the message stays
--      and the app shows "This goal was deleted" in the chat.
--   2. Stars on a deleted tip, update or reply are cleaned up with it.
--   3. Reports keep a copy of what was reported and who posted it, so you
--      can still review a report after the person deletes the post.


-- ─── 1. Messages that shared a goal that's since been deleted ───────────────
-- Remove the old "text or goal" rule from the table (Postgres named it for
-- us, so look it up by what it checks) and check new messages instead.

do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.messages'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%text IS NOT NULL%goal_id IS NOT NULL%'
  loop
    execute format('alter table public.messages drop constraint %I', c.conname);
  end loop;
end $$;

create or replace function public.message_needs_content()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.text is null and new.goal_id is null then
    raise exception 'A message needs text or a goal.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists message_needs_content on public.messages;
create trigger message_needs_content
  before insert on public.messages
  for each row execute function public.message_needs_content();


-- ─── 2. Stars go with the post ──────────────────────────────────────────────
-- Stars point at a tip, update or reply without a link the database can
-- follow, so remove them here. (Deleting a tip or update also deletes its
-- replies, and this runs for each of those too.)

create or replace function public.delete_stars_for_post()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.stars where item_kind = tg_argv[0] and item_id = old.id;
  return old;
end;
$$;
revoke execute on function public.delete_stars_for_post() from public, anon, authenticated;

drop trigger if exists delete_stars on public.tips;
create trigger delete_stars after delete on public.tips
  for each row execute function public.delete_stars_for_post('tip');
drop trigger if exists delete_stars on public.updates;
create trigger delete_stars after delete on public.updates
  for each row execute function public.delete_stars_for_post('update');
drop trigger if exists delete_stars on public.replies;
create trigger delete_stars after delete on public.replies
  for each row execute function public.delete_stars_for_post('reply');


-- ─── 3. Reports keep a copy ─────────────────────────────────────────────────

alter table public.reports
  add column if not exists posted_by uuid references public.profiles (id) on delete set null,
  add column if not exists content text;

-- Fills in who posted it and what it said, when the report is made.
create or replace function public.report_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select x.author, x.content into new.posted_by, new.content from (
    select g.author_id as author, g.subject || ': ' || coalesce(g.body, '') as content
      from public.goals g where new.target_kind = 'goal' and g.id = new.target_id
    union all
    select t.author_id, t.text from public.tips t where new.target_kind = 'tip' and t.id = new.target_id
    union all
    select u.author_id, u.text from public.updates u where new.target_kind = 'update' and u.id = new.target_id
    union all
    select rp.author_id, rp.text from public.replies rp where new.target_kind = 'reply' and rp.id = new.target_id
    union all
    select m.sender_id, coalesce(m.text, '(shared a goal)') from public.messages m
      where new.target_kind = 'message' and m.id = new.target_id
    union all
    select p.id, p.name || ': ' || coalesce(p.bio, '') from public.profiles p
      where new.target_kind = 'profile' and p.id = new.target_id
  ) x
  limit 1;
  return new;
end;
$$;
revoke execute on function public.report_snapshot() from public, anon, authenticated;

drop trigger if exists report_snapshot on public.reports;
create trigger report_snapshot
  before insert on public.reports
  for each row execute function public.report_snapshot();

-- The review list now shows the copy, and "(deleted)" next to anything the
-- person has since removed.
create or replace view moderation.open_reports as
select
  r.created_at as reported_at,
  r.target_kind as what,
  r.reason,
  r.details,
  reporter.username as reported_by,
  owner.username as posted_by,
  case when r.content is null then null
       when still_there.id is null then '(deleted) ' || r.content
       else r.content end as content,
  r.target_id,
  r.id as report_id
from public.reports r
left join public.profiles reporter on reporter.id = r.reporter_id
left join public.profiles owner on owner.id = r.posted_by
left join lateral (
  select g.id from public.goals g where r.target_kind = 'goal' and g.id = r.target_id
  union all select t.id from public.tips t where r.target_kind = 'tip' and t.id = r.target_id
  union all select u.id from public.updates u where r.target_kind = 'update' and u.id = r.target_id
  union all select rp.id from public.replies rp where r.target_kind = 'reply' and rp.id = r.target_id
  union all select m.id from public.messages m where r.target_kind = 'message' and m.id = r.target_id
  union all select p.id from public.profiles p where r.target_kind = 'profile' and p.id = r.target_id
  limit 1
) still_there on true
where r.status = 'open'
order by r.created_at desc;

-- Reports made before this file have no copy yet; fill them in from what's
-- still there.
update public.reports r set (posted_by, content) = (
  select x.author, x.content from (
  select g.author_id as author, g.subject || ': ' || coalesce(g.body, '') as content
    from public.goals g where r.target_kind = 'goal' and g.id = r.target_id
  union all select t.author_id, t.text from public.tips t where r.target_kind = 'tip' and t.id = r.target_id
  union all select u.author_id, u.text from public.updates u where r.target_kind = 'update' and u.id = r.target_id
  union all select rp.author_id, rp.text from public.replies rp where r.target_kind = 'reply' and rp.id = r.target_id
  union all select m.sender_id, coalesce(m.text, '(shared a goal)') from public.messages m
    where r.target_kind = 'message' and m.id = r.target_id
  union all select p.id, p.name || ': ' || coalesce(p.bio, '') from public.profiles p
    where r.target_kind = 'profile' and p.id = r.target_id
  ) x
  limit 1
)
where r.content is null;
