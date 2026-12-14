-- PYN database: push notifications and update reminders.
--
-- How to run it: in the Supabase dashboard, open SQL Editor, click "New
-- query", paste this whole file, and click Run. Run it once, after the
-- earlier files in this folder.
--
-- How it works:
--   - Each phone that allows notifications registers a push token (from
--     Expo's push service) for the account logged in on it.
--   - When something lands in someone's Activity tab, or they get a message,
--     the database sends a push to their phones through Expo's push service
--     (https://exp.host), using the pg_net extension.
--   - Every hour, a scheduled job (pg_cron) sends update reminders: one at a
--     random time every 24 to 72 hours for people with an active goal (their
--     own or one they committed to), so never more than one a day, and only
--     between 9am and 8pm their time.
--   - Everyone can turn off message pushes, activity pushes or reminders,
--     and keep quiet hours (no activity pushes 10pm to 8am), in Settings.
-- A push that fails to send never stops the post or message itself.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;


-- ─── Phones and settings ────────────────────────────────────────────────────

create table public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[.+\]$'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;
create policy "You see your own phones"
  on public.push_tokens for select to authenticated using (user_id = (select auth.uid()));

create table public.notification_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  messages boolean not null default true, -- new messages, reactions, being added to a group
  activity boolean not null default true, -- encouragements, commits, tips, updates, replies, follows
  reminders boolean not null default true, -- reminders to post an update
  quiet_hours boolean not null default true, -- no activity pushes 10pm to 8am
  timezone text not null default 'America/Chicago', -- set from the phone
  next_reminder_at timestamptz,
  last_reminder_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.notification_settings enable row level security;
create policy "You see your own settings"
  on public.notification_settings for select to authenticated using (user_id = (select auth.uid()));
create policy "You can save your own settings"
  on public.notification_settings for insert to authenticated with check (user_id = (select auth.uid()));
create policy "You can change your own settings"
  on public.notification_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Everyone gets settings with the defaults (new accounts automatically).
insert into public.notification_settings (user_id) select id from public.profiles on conflict do nothing;

create function public.create_notification_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notification_settings (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger create_notification_settings after insert on public.profiles
  for each row execute function public.create_notification_settings();

-- The app calls this after the person allows notifications. A phone belongs
-- to whoever logged in on it most recently.
create function public.register_push_token(push_token text, device_platform text, device_timezone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  tz text := device_timezone;
begin
  if me is null then raise exception 'Not logged in'; end if;
  if tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then tz := null; end if;
  delete from public.push_tokens where token = push_token;
  insert into public.push_tokens (token, user_id, platform) values (push_token, me, device_platform);
  insert into public.notification_settings (user_id, timezone) values (me, coalesce(tz, 'America/Chicago'))
  on conflict (user_id) do update set timezone = coalesce(tz, public.notification_settings.timezone);
end;
$$;

-- Logging out stops pushes to that phone.
create function public.unregister_push_token(push_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens where token = push_token and user_id = (select auth.uid());
$$;


-- ─── Sending ────────────────────────────────────────────────────────────────

-- Sends one push to every phone of one person, if their settings allow it.
-- `category` is 'message', 'activity' or 'reminder'. `url` is the screen the
-- app opens when they tap it.
create function public.send_push(recipient uuid, title text, body text, url text, category text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.notification_settings;
  tokens text[];
  local_hour int;
  badge int;
begin
  select * into s from public.notification_settings where user_id = recipient;
  if category = 'message' and not coalesce(s.messages, true) then return; end if;
  if category = 'activity' and not coalesce(s.activity, true) then return; end if;
  if category = 'reminder' and not coalesce(s.reminders, true) then return; end if;
  if category = 'activity' and coalesce(s.quiet_hours, true) then
    local_hour := extract(hour from now() at time zone coalesce(s.timezone, 'America/Chicago'));
    if local_hour >= 22 or local_hour < 8 then return; end if;
  end if;

  select array_agg(token) into tokens from public.push_tokens where user_id = recipient;
  if tokens is null then return; end if;

  -- The number on the app icon: unread Activity items plus chats with
  -- unread messages.
  badge := (select count(*) from public.notifications n where n.recipient_id = recipient and not n.read)
         + (select count(*) from public.conversation_members cm
            where cm.user_id = recipient
              and exists (select 1 from public.messages m
                          where m.conversation_id = cm.conversation_id
                            and m.sender_id <> recipient and m.created_at > cm.last_read_at));

  begin
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := (
        select jsonb_agg(jsonb_build_object(
          'to', t, 'title', title, 'body', left(body, 178), 'sound', 'default',
          'badge', badge, 'data', jsonb_build_object('url', url)))
        from unnest(tokens) as t
      ),
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    );
  exception when others then
    null; -- a push that can't be sent must never block the action itself
  end;
end;
$$;

-- A new Activity item: push it.
create function public.push_on_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  who text;
  who_handle text;
  subject text;
  chat text;
  msg text;
  link text;
  category text := 'activity';
begin
  if new.kind = 'group_message' then return new; end if; -- the message itself is pushed below
  select p.name, p.username into who, who_handle from public.profiles p where p.id = new.actor_id;
  select g.subject into subject from public.goals g where g.id = new.goal_id;
  select coalesce(c.name, 'a group') into chat from public.conversations c where c.id = new.conversation_id;
  who := coalesce(who, 'Someone');
  link := case
    when new.conversation_id is not null then '/messages/' || new.conversation_id
    when new.goal_id is not null then '/goal/' || new.goal_id
    when new.kind = 'follow' and who_handle is not null then '/user/' || who_handle
    else '/notifications' end;
  msg := case new.kind
    when 'encourage' then who || ' encouraged your goal “' || subject || '”'
    when 'commit' then who || ' committed to your goal “' || subject || '”'
    when 'tip' then who || ' left a tip on “' || subject || '”'
    when 'update' then who || ' posted an update on “' || subject || '”'
    when 'reply' then who || ' replied to you on “' || subject || '”'
    when 'follow' then who || ' followed you'
    when 'achieved' then who || ' achieved “' || subject || '”. You committed to it!'
    when 'reaction' then who || ' reacted ' || coalesce(new.detail, '') || ' to your message'
    when 'group_added' then who || ' added you to ' || coalesce(chat, 'a group')
    when 'reminder' then 'How’s “' || subject || '” going? Post an update.'
    else null end;
  if msg is null then return new; end if;
  if new.kind in ('reaction', 'group_added') then category := 'message'; end if;
  if new.kind = 'reminder' then category := 'reminder'; end if;
  perform public.send_push(new.recipient_id, 'PYN', msg, link, category);
  return new;
end;
$$;

create trigger push_on_notification after insert on public.notifications
  for each row execute function public.push_on_notification();

-- A new message: push it to everyone else in the chat (not across a block).
create function public.push_on_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.conversations;
  sender_name text;
  goal_subject text;
  preview text;
  r record;
begin
  select * into c from public.conversations where id = new.conversation_id;
  select p.name into sender_name from public.profiles p where p.id = new.sender_id;
  select g.subject into goal_subject from public.goals g where g.id = new.goal_id;
  preview := coalesce(new.text, 'Shared a goal: “' || coalesce(goal_subject, 'a goal') || '”');
  if new.text is not null and new.goal_id is not null then
    preview := 'Shared “' || coalesce(goal_subject, 'a goal') || '”: ' || new.text;
  end if;
  for r in
    select cm.user_id from public.conversation_members cm
    where cm.conversation_id = new.conversation_id and cm.user_id <> new.sender_id
      and not public.is_blocked_between(cm.user_id, new.sender_id)
  loop
    if c.is_group then
      perform public.send_push(
        r.user_id,
        coalesce(c.name, (select string_agg(split_part(p.name, ' ', 1), ', ' order by p.name)
                          from public.conversation_members m join public.profiles p on p.id = m.user_id
                          where m.conversation_id = c.id and m.user_id <> r.user_id)),
        split_part(coalesce(sender_name, 'Someone'), ' ', 1) || ': ' || preview,
        '/messages/' || new.conversation_id,
        'message');
    else
      perform public.send_push(r.user_id, coalesce(sender_name, 'PYN'), preview, '/messages/' || new.conversation_id, 'message');
    end if;
  end loop;
  return new;
end;
$$;

create trigger push_on_message after insert on public.messages
  for each row execute function public.push_on_message();


-- ─── Update reminders (hourly) ──────────────────────────────────────────────

create function public.send_due_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  local_hour int;
  goal uuid;
begin
  for s in
    select * from public.notification_settings
    where reminders and (next_reminder_at is null or next_reminder_at <= now())
  loop
    -- First time: pick a random moment 24 to 72 hours out.
    if s.next_reminder_at is null then
      update public.notification_settings
      set next_reminder_at = now() + (24 + random() * 48) * interval '1 hour'
      where user_id = s.user_id;
      continue;
    end if;

    -- Only between 9am and 8pm their time; otherwise try again next hour.
    local_hour := extract(hour from now() at time zone s.timezone);
    if local_hour < 9 or local_hour >= 20 then continue; end if;

    -- The active goal (theirs or committed to) that's gone longest without
    -- an update from them.
    select g.id into goal
    from public.goals g
    where g.status = 'active'
      and (g.author_id = s.user_id
           or exists (select 1 from public.commitments c where c.goal_id = g.id and c.user_id = s.user_id))
    order by coalesce((select max(u.created_at) from public.updates u where u.goal_id = g.id and u.author_id = s.user_id),
                      g.created_at) asc
    limit 1;

    if goal is not null then
      insert into public.notifications (recipient_id, actor_id, kind, goal_id)
      values (s.user_id, null, 'reminder', goal); -- pushed by push_on_notification
    end if;

    update public.notification_settings
    set last_reminder_at = case when goal is not null then now() else last_reminder_at end,
        next_reminder_at = now() + (24 + random() * 48) * interval '1 hour'
    where user_id = s.user_id;
  end loop;
end;
$$;

-- Every hour at 7 minutes past.
select cron.schedule('pyn-update-reminders', '7 * * * *', 'select public.send_due_reminders()');


-- ─── Permissions ────────────────────────────────────────────────────────────

revoke execute on function public.send_push(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.send_due_reminders() from public, anon, authenticated;
revoke execute on function public.register_push_token(text, text, text) from public, anon;
revoke execute on function public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text, text, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;

grant select on public.push_tokens to authenticated;
grant select on public.notification_settings to authenticated;
grant insert (user_id, messages, activity, reminders, quiet_hours) on public.notification_settings to authenticated;
grant update (user_id, messages, activity, reminders, quiet_hours) on public.notification_settings to authenticated;
