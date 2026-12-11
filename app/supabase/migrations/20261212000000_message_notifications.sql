-- PYN database: Activity notifications for messages.
--
-- How to run it: in the Supabase dashboard, open SQL Editor, click "New
-- query", paste this whole file, and click Run. Run it once, after the
-- earlier files in this folder (it needs the group chats file).
--
-- Adds three kinds of notification, created by the database itself like the
-- others (so nobody can fake one):
--   - reaction:      someone reacted to your message (says which emoji)
--   - group_added:   someone added you to a group, or started one with you
--   - group_message: someone sent a message in a group you're in
-- To keep the Activity tab from filling up in a busy chat, group messages
-- and reactions collapse: while one is still unread, a newer one updates it
-- instead of adding another row. Opening the conversation marks its
-- notifications read.

-- Where the notification points, and a short detail (the reaction's emoji).
alter table public.notifications
  add column conversation_id uuid references public.conversations (id) on delete cascade,
  add column detail text check (detail is null or char_length(detail) <= 16);

-- Allow the new kinds.
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (
  kind in ('encourage', 'commit', 'tip', 'update', 'reply', 'follow', 'achieved', 'reminder',
           'reaction', 'group_added', 'group_message')
);

create index notifications_conversation_idx on public.notifications (recipient_id, conversation_id) where not read;


-- ─── Someone reacted to your message ────────────────────────────────────────

create function public.notify_on_reaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sender uuid;
  conv uuid;
begin
  -- A changed reaction only counts if the emoji is different.
  if tg_op = 'UPDATE' and new.emoji = old.emoji then return new; end if;
  select m.sender_id, m.conversation_id into sender, conv from public.messages m where m.id = new.message_id;
  if sender is null or sender = new.user_id then return new; end if;

  -- Same person, same conversation, still unread: update that one instead.
  update public.notifications
  set detail = new.emoji, created_at = now()
  where recipient_id = sender and actor_id = new.user_id and kind = 'reaction'
    and conversation_id = conv and not read;
  if not found then
    insert into public.notifications (recipient_id, actor_id, kind, conversation_id, detail)
    values (sender, new.user_id, 'reaction', conv, new.emoji);
  end if;
  return new;
end;
$$;

create trigger notify_on_reaction after insert or update of emoji on public.message_reactions
  for each row execute function public.notify_on_reaction();


-- ─── Someone added you to a group ───────────────────────────────────────────
-- Runs when a member row is added. The person who did it is whoever is
-- logged in (the group's creator, or a member adding people).

create function public.notify_on_group_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  adder uuid := (select auth.uid());
begin
  if adder is null or new.user_id = adder then return new; end if;
  if not exists (select 1 from public.conversations c where c.id = new.conversation_id and c.is_group) then
    return new; -- one-on-one chats don't need a notice
  end if;
  insert into public.notifications (recipient_id, actor_id, kind, conversation_id)
  values (new.user_id, adder, 'group_added', new.conversation_id);
  return new;
end;
$$;

create trigger notify_on_group_added after insert on public.conversation_members
  for each row execute function public.notify_on_group_added();


-- ─── Someone sent a message in your group ───────────────────────────────────

create function public.notify_on_group_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.conversations c where c.id = new.conversation_id and c.is_group) then
    return new;
  end if;

  -- Members with an unread notice for this group: bump it to this message.
  update public.notifications n
  set actor_id = new.sender_id, created_at = now()
  where n.conversation_id = new.conversation_id and n.kind = 'group_message' and not n.read
    and n.recipient_id <> new.sender_id;

  -- Everyone else in the group (not the sender) gets a new one.
  insert into public.notifications (recipient_id, actor_id, kind, conversation_id)
  select cm.user_id, new.sender_id, 'group_message', new.conversation_id
  from public.conversation_members cm
  where cm.conversation_id = new.conversation_id
    and cm.user_id <> new.sender_id
    and not exists (
      select 1 from public.notifications n
      where n.recipient_id = cm.user_id and n.conversation_id = new.conversation_id
        and n.kind = 'group_message' and not n.read
    );
  return new;
end;
$$;

create trigger notify_on_group_message after insert on public.messages
  for each row execute function public.notify_on_group_message();
