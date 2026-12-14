-- PYN database: a filter for offensive words.
--
-- How to run it: in the Supabase dashboard, open SQL Editor, click "New
-- query", paste this whole file, and click Run. Run it once, after the
-- earlier files in this folder.
--
-- The database checks every goal, tip, update, reply, message, group name
-- and profile (username, name, bio) before saving it, so the filter can't be
-- skipped. If something matches, nothing is saved and the app says "Some
-- words in this aren't allowed on PYN."
--
-- The list lives in the blocked_terms table. Edit it any time in Table
-- Editor (add a row to block a word, delete one to allow it); the app
-- doesn't need an update. Terms are lowercase letters and spaces. Each one
-- matches as a whole word, so "class" doesn't trip on "ass", plus common
-- endings (s, es, ed, ing, er, ers), and common letter swaps like 0 for o,
-- 1 for i, 3 for e, 4 or @ for a, 5 or $ for s, 7 for t.
--
-- Starting list: slurs, sexual terms, and telling someone to hurt
-- themselves. Everyday swearing (like "this workout was hell") is allowed;
-- add words to the table if you want it stricter.

create table public.blocked_terms (
  term text primary key check (term ~ '^[a-z]+( [a-z]+)*$'),
  created_at timestamptz not null default now()
);

-- Nobody can read or change the list through the app; only the dashboard.
alter table public.blocked_terms enable row level security;

insert into public.blocked_terms (term) values
  -- slurs
  ('nigger'), ('nigga'), ('sandnigger'), ('chink'), ('gook'), ('spic'), ('wetback'), ('beaner'),
  ('kike'), ('raghead'), ('towelhead'), ('paki'), ('faggot'), ('fag'), ('dyke'), ('tranny'),
  ('retard'), ('retarded'),
  -- sexual
  ('cunt'), ('cocksucker'), ('blowjob'), ('handjob'), ('jizz'), ('porn'), ('porno'), ('nudes'),
  ('dildo'), ('whore'), ('slut'), ('rape'), ('rapist'), ('molest'), ('pedo'), ('pedophile'),
  -- telling someone to hurt themselves
  ('kys'), ('kill yourself'), ('kill urself'), ('kill your self'), ('hang yourself'),
  ('neck yourself'), ('go die');

-- Returns the first listed term found in the text, or null if it's clean.
create function public.find_blocked_term(t text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select b.term
  from public.blocked_terms b
  where translate(lower(t), '013457@$!', 'oieastasi')
        ~ ('\m' || replace(b.term, ' ', '\s+') || '(s|es|ed|ing|er|ers)?\M')
  limit 1;
$$;

-- For the sign-up screen: is this username, name or bio OK? (Sign-up checks
-- before creating the account, so it can say what to change.)
create function public.is_text_allowed(candidate text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.find_blocked_term(coalesce(candidate, '')) is null;
$$;
grant execute on function public.is_text_allowed(text) to anon, authenticated;
revoke execute on function public.find_blocked_term(text) from public, anon, authenticated;

-- The check itself. Each trigger below names the columns to look at.
create function public.check_words()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  col text;
  val text;
begin
  foreach col in array tg_argv loop
    val := to_jsonb(new) ->> col;
    if val is not null and public.find_blocked_term(val) is not null then
      raise exception using
        errcode = 'P0001',
        message = 'Some words in this aren’t allowed on PYN. Edit them and try again.';
    end if;
  end loop;
  return new;
end;
$$;

create trigger check_words before insert or update of username, name, bio on public.profiles
  for each row execute function public.check_words('username', 'name', 'bio');
create trigger check_words before insert or update of subject, body, categories on public.goals
  for each row execute function public.check_words('subject', 'body', 'categories');
create trigger check_words before insert or update of text on public.tips
  for each row execute function public.check_words('text');
create trigger check_words before insert or update of text on public.updates
  for each row execute function public.check_words('text');
create trigger check_words before insert or update of text on public.replies
  for each row execute function public.check_words('text');
create trigger check_words before insert or update of text on public.messages
  for each row execute function public.check_words('text');
create trigger check_words before insert or update of name on public.conversations
  for each row execute function public.check_words('name');
