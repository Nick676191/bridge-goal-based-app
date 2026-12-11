-- PYN database: group chats and emoji reactions on messages.
--
-- How to run it: in the Supabase dashboard, open SQL Editor, click "New
-- query", paste this whole file, and click Run. Run it once, after the three
-- earlier files in this folder.
--
-- What changes:
--   - Every chat is now a "conversation" with a list of members. A one-on-one
--     chat is a conversation with two members; a group has three or more and
--     can have a name.
--   - Messages you've already sent move into their one-on-one conversation
--     automatically, so nothing is lost.
--   - "Read" is now tracked per person per conversation (the last time each
--     member opened it), which also works for groups ("Seen by ...").
--   - Anyone in a conversation can react to a message with one emoji. Picking
--     a different emoji replaces yours.
-- Only members can see a conversation, its messages and its reactions.


-- ─── Conversations and their members ────────────────────────────────────────

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  is_group boolean not null default false,
  name text check (name is null or char_length(name) between 1 and 50), -- groups only
  created_by uuid references public.profiles (id) on delete set null,
  -- One-on-one chats only: both account ids in a fixed order, so the same two
  -- people always share a single conversation.
  direct_key text unique,
  created_at timestamptz not null default now(),
  check (is_group = (direct_key is null))
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(), -- when they last opened it
  primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on public.conversation_members (user_id);

-- "Am I in this conversation?" Used by the access rules below. It runs with
-- the database's own permissions so the rules don't loop back on themselves.
create function public.is_member(conv uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members m
    where m.conversation_id = conv and m.user_id = (select auth.uid())
  );
$$;

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;

create policy "Members can see their conversations"
  on public.conversations for select to authenticated using (public.is_member(id));
create policy "Members can rename a group"
  on public.conversations for update to authenticated
  using (is_group and public.is_member(id)) with check (is_group and public.is_member(id));

create policy "Members can see who else is in the conversation"
  on public.conversation_members for select to authenticated using (public.is_member(conversation_id));
create policy "You can mark a conversation read"
  on public.conversation_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "You can leave a group"
  on public.conversation_members for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.conversations c where c.id = conversation_id and c.is_group)
  );


-- ─── Move existing messages into conversations ──────────────────────────────

alter table public.messages add column conversation_id uuid references public.conversations (id) on delete cascade;

-- One conversation for every pair of people who have messaged.
insert into public.conversations (is_group, direct_key, created_at)
select false, pair, min(created_at)
from (
  select least(sender_id::text, recipient_id::text) || ':' || greatest(sender_id::text, recipient_id::text) as pair, created_at
  from public.messages
) p
group by pair;

-- Both people become members.
insert into public.conversation_members (conversation_id, user_id, joined_at)
select c.id, split_part(c.direct_key, ':', 1)::uuid, c.created_at from public.conversations c where c.direct_key is not null
union
select c.id, split_part(c.direct_key, ':', 2)::uuid, c.created_at from public.conversations c where c.direct_key is not null;

update public.messages m
set conversation_id = c.id
from public.conversations c
where c.direct_key = least(m.sender_id::text, m.recipient_id::text) || ':' || greatest(m.sender_id::text, m.recipient_id::text);

-- Keep what each person had already read: up to their newest message that was
-- read or that they sent themselves.
update public.conversation_members cm
set last_read_at = coalesce(
  (
    select max(m.created_at) from public.messages m
    where m.conversation_id = cm.conversation_id
      and (m.sender_id = cm.user_id or (m.recipient_id = cm.user_id and m.read))
  ),
  cm.joined_at - interval '1 second'
);

-- The old one-on-one columns and rules give way to conversations.
drop policy "You see messages you sent or received" on public.messages;
drop policy "You can send messages as yourself" on public.messages;
drop policy "You can mark messages to you as read" on public.messages;
alter table public.messages drop column recipient_id;
alter table public.messages drop column read;
alter table public.messages alter column conversation_id set not null;
create index messages_conversation_idx on public.messages (conversation_id, created_at);

create policy "Members can read the conversation's messages"
  on public.messages for select to authenticated using (public.is_member(conversation_id));
create policy "Members can send messages as themselves"
  on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.is_member(conversation_id));


-- ─── Reactions ──────────────────────────────────────────────────────────────

create table public.message_reactions (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- One emoji (some are several characters joined, like flags or families).
  -- No letters, digits or spaces, so it can't be used to send text.
  emoji text not null check (char_length(emoji) between 1 and 16 and emoji !~ '[A-Za-z0-9[:space:]]'),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id) -- one reaction per person per message
);

alter table public.message_reactions enable row level security;

-- True when you're in the conversation that holds this message.
create function public.can_see_message(msg uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.messages m
    join public.conversation_members cm on cm.conversation_id = m.conversation_id
    where m.id = msg and cm.user_id = (select auth.uid())
  );
$$;

create policy "Members can see reactions"
  on public.message_reactions for select to authenticated using (public.can_see_message(message_id));
create policy "Members can react as themselves"
  on public.message_reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_see_message(message_id));
create policy "You can change your reaction"
  on public.message_reactions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "You can remove your reaction"
  on public.message_reactions for delete to authenticated using (user_id = (select auth.uid()));


-- ─── Starting chats ─────────────────────────────────────────────────────────
-- Adding other people to a conversation can't be done with plain inserts
-- (you can only write your own rows), so these functions do it, after
-- checking the request makes sense.

-- Opens your one-on-one chat with someone, creating it the first time.
create function public.open_direct_chat(other uuid)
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

-- Starts a group with you and at least two other people (up to 31).
create function public.create_group_chat(group_name text, member_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  others uuid[];
  conv uuid;
begin
  if me is null then raise exception 'Not logged in'; end if;
  select coalesce(array_agg(distinct p.id), '{}') into others
  from public.profiles p where p.id = any (member_ids) and p.id <> me;
  if cardinality(others) < 2 then raise exception 'A group needs at least two other people'; end if;
  if cardinality(others) > 31 then raise exception 'A group can have at most 32 people'; end if;
  insert into public.conversations (is_group, name, created_by)
  values (true, nullif(trim(group_name), ''), me)
  returning id into conv;
  insert into public.conversation_members (conversation_id, user_id)
  select conv, u from unnest(others || me) as u;
  return conv;
end;
$$;

-- Adds people to a group you're in.
create function public.add_group_members(conv uuid, member_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_member(conv) then raise exception 'You''re not in this group'; end if;
  if not exists (select 1 from public.conversations where id = conv and is_group) then
    raise exception 'People can only be added to groups';
  end if;
  insert into public.conversation_members (conversation_id, user_id)
  select conv, p.id from public.profiles p where p.id = any (member_ids)
  on conflict do nothing;
  if (select count(*) from public.conversation_members where conversation_id = conv) > 32 then
    raise exception 'A group can have at most 32 people';
  end if;
end;
$$;

revoke execute on function public.open_direct_chat(uuid) from public, anon;
revoke execute on function public.create_group_chat(text, uuid[]) from public, anon;
revoke execute on function public.add_group_members(uuid, uuid[]) from public, anon;
grant execute on function public.open_direct_chat(uuid) to authenticated;
grant execute on function public.create_group_chat(text, uuid[]) to authenticated;
grant execute on function public.add_group_members(uuid, uuid[]) to authenticated;


-- ─── Let the app reach the new tables ───────────────────────────────────────

grant select on public.conversations to authenticated;
grant update (name) on public.conversations to authenticated; -- only the group name
grant select, delete on public.conversation_members to authenticated;
grant update (last_read_at) on public.conversation_members to authenticated; -- only "read up to"
grant select, insert, update, delete on public.message_reactions to authenticated;
