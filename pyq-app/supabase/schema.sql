-- Prelims PYQ: database for recording every aspirant's progress.
-- Paste this whole file into Supabase → SQL Editor → New query → Run. It is safe to run again.
--
-- Who can see what (enforced here, not by the app):
--   aspirant  reads only their own records
--   mentor    reads the records of approved aspirants, except notes; approves new aspirants
--   owner     everything a mentor can, plus notes, roles and invites for mentors
--   (mentors and the owner may use the app themselves; their own records are theirs alone, like anyone's)
-- Nobody writes progress rows directly. Everything goes through the functions at the end of this file
-- (sync_push, sync_reset, delete_my_data, ...), which check three things before storing anything:
--   the person has agreed to the privacy notice (consent), a mentor has approved them, and the sizes are sane.
-- Each aspirant's progress is stored as rows per answer, per question, per mock, so a phone and a laptop
-- can sync only what changed. `seq` is a running number bumped on every insert or update; a device asks
-- for "everything after the last seq I saw".

create sequence if not exists public.sync_seq;

-- ---------------------------------------------------------------- people
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text,
  role text not null default 'aspirant' check (role in ('aspirant', 'mentor', 'owner')),
  approved boolean not null default false,
  consented_at timestamptz,
  -- A new number each time the aspirant resets or replaces their progress; copies on other devices then
  -- give way. The server picks the number (sync_reset), so a device with a wrong clock cannot confuse it.
  epoch_upsc bigint not null default 0,
  epoch_options bigint not null default 0,
  -- counts "Delete my data from the server": a device that last synced before a deletion sends everything
  -- again once the person agrees again, instead of only what changed since
  data_gen bigint not null default 0,
  last_sync_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists data_gen bigint not null default 0;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_name_len' and conrelid = 'public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_name_len check (name is null or char_length(name) <= 80);
  end if;
end $$;

-- emails let in ahead of sign-in; a matching sign-up is approved with this role
create table if not exists public.invites (
  email text primary key,
  role text not null default 'aspirant' check (role in ('aspirant', 'mentor', 'owner')),
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'invites_email_plain' and conrelid = 'public.invites'::regclass) then
    alter table public.invites add constraint invites_email_plain check (email = lower(btrim(email)) and char_length(email) between 3 and 254);
  end if;
end $$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('mentor', 'owner'))
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'owner')
$$;

-- whether a person's records may be shown to mentors: an approved aspirant's, nobody else's
create or replace function public.is_approved(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = p_user and approved and role = 'aspirant')
$$;

-- every new sign-in gets a profile; invited emails are approved straight away
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv public.invites;
begin
  select * into inv from public.invites where email = lower(new.email);
  insert into public.profiles (id, email, role, approved)
  values (new.id, lower(new.email), coalesce(inv.role, 'aspirant'), inv.email is not null)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- What a signed-in person may change on a profile through the API:
--   their own name; a mentor may approve an aspirant; the owner may approve anyone and change other
--   people's roles. Nothing else (email, dates, consent, epochs) changes here: consent goes through
--   give_consent(), the rest through the sync functions.
-- The SQL editor, the service key and this file's own functions are trusted and pass straight through
-- (that is what lets SETUP.md's "make yourself the owner" statement work).
create or replace function public.guard_profile() returns trigger
language plpgsql set search_path = public as $$
declare me uuid := auth.uid();
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if new.id is distinct from old.id or new.email is distinct from old.email or new.created_at is distinct from old.created_at
      or new.last_sync_at is distinct from old.last_sync_at or new.consented_at is distinct from old.consented_at
      or new.epoch_upsc is distinct from old.epoch_upsc or new.epoch_options is distinct from old.epoch_options
      or new.data_gen is distinct from old.data_gen then
    raise exception 'this cannot be changed here' using errcode = '42501';
  end if;
  if new.role is distinct from old.role then
    if not public.is_owner() then raise exception 'only the owner can change roles' using errcode = '42501'; end if;
    if old.id = me then raise exception 'the owner cannot change their own role here' using errcode = '42501'; end if;
  end if;
  if new.approved is distinct from old.approved
      and not (public.is_owner() or (public.is_staff() and old.role = 'aspirant' and old.id <> me)) then
    raise exception 'only a mentor can approve an aspirant' using errcode = '42501';
  end if;
  if new.name is distinct from old.name and old.id <> me then
    raise exception 'only the person can change their name' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles for each row execute function public.guard_profile();

-- ---------------------------------------------------------------- progress (one row per record)
create table if not exists public.attempts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  source text not null check (source in ('upsc', 'options')),
  qid text not null,
  t bigint not null,
  rec jsonb not null,
  wu bigint not null default 0,
  seq bigint not null default nextval('public.sync_seq'),
  primary key (user_id, source, qid, t)
);
create index if not exists attempts_seq on public.attempts (user_id, source, seq);

-- per-question state (revision step, bookmark, flag), without notes
create table if not exists public.qstate (
  user_id uuid not null references public.profiles (id) on delete cascade,
  source text not null check (source in ('upsc', 'options')),
  qid text not null,
  rec jsonb not null,
  u bigint not null default 0,
  seq bigint not null default nextval('public.sync_seq'),
  primary key (user_id, source, qid)
);
create index if not exists qstate_seq on public.qstate (user_id, source, seq);

-- notes are kept apart so that only the aspirant and the owner can read them
create table if not exists public.notes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  source text not null check (source in ('upsc', 'options')),
  qid text not null,
  note text not null default '',
  u bigint not null default 0,
  seq bigint not null default nextval('public.sync_seq'),
  primary key (user_id, source, qid)
);
create index if not exists notes_seq on public.notes (user_id, source, seq);

create table if not exists public.mocks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  id text not null,
  rec jsonb not null,
  u bigint not null default 0,
  deleted boolean not null default false,
  seq bigint not null default nextval('public.sync_seq'),
  primary key (user_id, id)
);
create index if not exists mocks_seq on public.mocks (user_id, seq);

-- statement drill: one row per statement judged
create table if not exists public.drill (
  user_id uuid not null references public.profiles (id) on delete cascade,
  sid text not null,
  rec jsonb not null,
  t bigint not null default 0,
  seq bigint not null default nextval('public.sync_seq'),
  primary key (user_id, sid)
);
create index if not exists drill_seq on public.drill (user_id, seq);

-- settings (goal, exam date, ...) per source
create table if not exists public.meta (
  user_id uuid not null references public.profiles (id) on delete cascade,
  source text not null check (source in ('upsc', 'options')),
  rec jsonb not null,
  u bigint not null default 0,
  seq bigint not null default nextval('public.sync_seq'),
  primary key (user_id, source)
);

-- a small digest per aspirant for the mentors' list, written by the aspirant's app on each sync
create table if not exists public.summaries (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create or replace function public.bump_seq() returns trigger language plpgsql as $$
begin new.seq := nextval('public.sync_seq'); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['attempts', 'qstate', 'notes', 'mocks', 'drill', 'meta'] loop
    execute format('drop trigger if exists %I_bump on public.%I', t, t);
    execute format('create trigger %I_bump before update on public.%I for each row execute function public.bump_seq()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- row-level security
alter table public.profiles enable row level security;
alter table public.invites enable row level security;
alter table public.attempts enable row level security;
alter table public.qstate enable row level security;
alter table public.notes enable row level security;
alter table public.mocks enable row level security;
alter table public.drill enable row level security;
alter table public.meta enable row level security;
alter table public.summaries enable row level security;

-- Staff see the profiles of the group, and of people waiting to be approved once they have signed in and
-- agreed to the notice. (Anyone can ask for a sign-in code for any address; an address that never signed in
-- stays out of the mentors' sight.)
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select
  using (id = (select auth.uid()) or ((select public.is_staff()) and (approved or consented_at is not null or role <> 'aspirant')));
-- staff may change only the profiles they may see (an update with no condition would otherwise reach the rest)
drop policy if exists profiles_write on public.profiles;
create policy profiles_write on public.profiles for update
  using (id = (select auth.uid()) or ((select public.is_staff()) and (approved or consented_at is not null or role <> 'aspirant')))
  with check (id = (select auth.uid()) or (select public.is_staff()));

-- a mentor sees and manages invites for aspirants only; invites for mentors and owners are the owner's
drop policy if exists invites_read on public.invites;
create policy invites_read on public.invites for select
  using ((select public.is_owner()) or ((select public.is_staff()) and role = 'aspirant'));
drop policy if exists invites_add on public.invites;
create policy invites_add on public.invites for insert
  with check ((select public.is_owner()) or ((select public.is_staff()) and role = 'aspirant'));
drop policy if exists invites_change on public.invites;
create policy invites_change on public.invites for update
  using ((select public.is_owner()) or ((select public.is_staff()) and role = 'aspirant'))
  with check ((select public.is_owner()) or ((select public.is_staff()) and role = 'aspirant'));
drop policy if exists invites_remove on public.invites;
create policy invites_remove on public.invites for delete
  using ((select public.is_owner()) or ((select public.is_staff()) and role = 'aspirant'));

-- progress: read your own; staff read approved people's. No write policies: writes go through the functions.
do $$ declare t text; begin
  foreach t in array array['attempts', 'qstate', 'mocks', 'drill', 'meta', 'summaries'] loop
    execute format('drop policy if exists %I_read on public.%I', t, t);
    execute format('create policy %I_read on public.%I for select using (user_id = (select auth.uid()) or ((select public.is_staff()) and public.is_approved(user_id)))', t, t);
    execute format('drop policy if exists %I_own on public.%I', t, t);
  end loop;
end $$;

drop policy if exists notes_read on public.notes;
create policy notes_read on public.notes for select
  using (user_id = (select auth.uid()) or ((select public.is_owner()) and public.is_approved(user_id)));
drop policy if exists notes_own on public.notes;

-- ---------------------------------------------------------------- sync
-- true if any row is larger than p_max bytes, or its id (p_key) is missing or longer than 80 characters
create or replace function public.sync_oversize(p_rows jsonb, p_key text, p_max int) returns boolean
language sql immutable as $$
  select exists (
    select 1 from jsonb_array_elements(p_rows) x
    where octet_length(x::text) > p_max or x->>p_key is null or char_length(x->>p_key) > 80)
$$;

-- Push changed records. Each kind keeps the newer copy (by its own timestamp), so pushing twice, or
-- pushing an older copy after a newer one, changes nothing.
-- Refused, with a reason the app understands and nothing stored, when:
--   'consent'   the person has not agreed to the notice (or deleted their data since): the app stops syncing
--   'approval'  no mentor has approved them yet: their progress stays on their device
--   'epoch'     the device's copy belongs to an older epoch (another device reset or replaced the progress)
create or replace function public.sync_push(p_source text, p_epoch bigint, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  prof public.profiles;
  cur bigint;
  a jsonb; q jsonb; n jsonb; m jsonb; d jsonb;
begin
  if me is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if p_source is null or p_source not in ('upsc', 'options') then raise exception 'unknown source' using errcode = '22023'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'malformed request' using errcode = '22023'; end if;
  -- one writer per person at a time: rows then get their seq in the order they are committed, so a
  -- device's "everything after seq N" can never skip a row that was committed late
  perform pg_advisory_xact_lock(hashtextextended('pyq-sync:' || me::text, 0));
  select * into prof from profiles where id = me;
  if not found then raise exception 'no profile for this account' using errcode = '28000'; end if;
  if prof.consented_at is null then return jsonb_build_object('ok', false, 'reason', 'consent'); end if;
  if not prof.approved then return jsonb_build_object('ok', false, 'reason', 'approval'); end if;
  cur := case when p_source = 'upsc' then prof.epoch_upsc else prof.epoch_options end;
  if cur is distinct from p_epoch then
    return jsonb_build_object('ok', false, 'reason', 'epoch', 'epoch', cur);
  end if;

  a := coalesce(p->'attempts', '[]'); q := coalesce(p->'qstate', '[]'); n := coalesce(p->'notes', '[]');
  m := coalesce(p->'mocks', '[]'); d := coalesce(p->'drill', '[]');
  if jsonb_typeof(a) <> 'array' or jsonb_typeof(q) <> 'array' or jsonb_typeof(n) <> 'array' or jsonb_typeof(m) <> 'array'
      or jsonb_typeof(d) <> 'array' then
    raise exception 'malformed request' using errcode = '22023';
  end if;
  -- sizes: the app sends at most 1,500 records at a time and holds back anything near these limits
  if jsonb_array_length(a) + jsonb_array_length(q) + jsonb_array_length(n) + jsonb_array_length(m) + jsonb_array_length(d) > 5000 then
    raise exception 'too many records in one request' using errcode = '54000';
  end if;
  if public.sync_oversize(a, 'qid', 2000) or public.sync_oversize(q, 'qid', 30000) or public.sync_oversize(n, 'qid', 130000)
      or public.sync_oversize(m, 'id', 150000) or public.sync_oversize(d, 'sid', 1000)
      or exists (select 1 from jsonb_array_elements(n) x where char_length(x->>'note') > 20000)
      or octet_length(coalesce(p->'meta', '{}')::text) > 8000
      or octet_length(coalesce(p->'summary', '{}')::text) > 400000 then
    raise exception 'a record is too large' using errcode = '54000';
  end if;
  if (p ? 'summary' and jsonb_typeof(p->'summary') <> 'object') or (p ? 'meta' and jsonb_typeof(p->'meta'->'rec') is distinct from 'object') then
    raise exception 'malformed request' using errcode = '22023';
  end if;

  insert into attempts as att (user_id, source, qid, t, rec, wu)
  select me, p_source, x->>'qid', (x->>'t')::bigint, x, coalesce((x->>'wu')::bigint, 0)
  from jsonb_array_elements(a) x
  on conflict (user_id, source, qid, t) do update set rec = excluded.rec, wu = excluded.wu where excluded.wu > att.wu;

  insert into qstate as s (user_id, source, qid, rec, u)
  select me, p_source, x->>'qid', x->'rec', coalesce((x->>'u')::bigint, 0)
  from jsonb_array_elements(q) x
  on conflict (user_id, source, qid) do update set rec = excluded.rec, u = excluded.u where excluded.u >= s.u and excluded.rec <> s.rec;

  insert into notes as nt (user_id, source, qid, note, u)
  select me, p_source, x->>'qid', coalesce(x->>'note', ''), coalesce((x->>'u')::bigint, 0)
  from jsonb_array_elements(n) x
  on conflict (user_id, source, qid) do update set note = excluded.note, u = excluded.u where excluded.u > nt.u;

  if p_source = 'upsc' then
    insert into mocks as mk (user_id, id, rec, u, deleted)
    select me, x->>'id', coalesce(x->'rec', '{}'), coalesce((x->>'u')::bigint, 0), coalesce((x->>'deleted')::boolean, false)
    from jsonb_array_elements(m) x
    on conflict (user_id, id) do update set rec = excluded.rec, u = excluded.u, deleted = excluded.deleted
      where (excluded.deleted and not mk.deleted) or (not mk.deleted and excluded.u > mk.u);
    -- answers given inside a deleted mock go with it
    delete from attempts where user_id = me and source = 'upsc' and rec->>'mockId' in (
      select x->>'id' from jsonb_array_elements(m) x where coalesce((x->>'deleted')::boolean, false));

    insert into drill as dr (user_id, sid, rec, t)
    select me, x->>'sid', x->'rec', coalesce((x->>'t')::bigint, 0)
    from jsonb_array_elements(d) x
    on conflict (user_id, sid) do update set rec = excluded.rec, t = excluded.t where excluded.t > dr.t;
  end if;

  if p ? 'meta' then
    insert into meta as mt (user_id, source, rec, u)
    values (me, p_source, p->'meta'->'rec', coalesce((p->'meta'->>'u')::bigint, 0))
    on conflict (user_id, source) do update set rec = excluded.rec, u = excluded.u where excluded.u > mt.u;
  end if;

  -- One person cannot fill the database. The counts are far more than years of daily use; the total size
  -- (about 50 MB, where a heavy year of real use is a few MB) is what stops a hand-made client that sends
  -- many records of the largest size allowed.
  if (jsonb_array_length(a) > 0 and (select count(*) from attempts where user_id = me) > 200000)
      or (jsonb_array_length(q) > 0 and (select count(*) from qstate where user_id = me) > 10000)
      or (jsonb_array_length(n) > 0 and (select count(*) from notes where user_id = me) > 10000)
      or (jsonb_array_length(m) > 0 and (select count(*) from mocks where user_id = me) > 2000)
      or (jsonb_array_length(d) > 0 and (select count(*) from drill where user_id = me) > 100000) then
    raise exception 'this account holds too many records' using errcode = '54000';
  end if;
  if jsonb_array_length(a) + jsonb_array_length(q) + jsonb_array_length(n) + jsonb_array_length(m) + jsonb_array_length(d) > 0
      and coalesce((select sum(pg_column_size(rec)) from attempts where user_id = me), 0)
        + coalesce((select sum(pg_column_size(rec)) from qstate where user_id = me), 0)
        + coalesce((select sum(octet_length(note)) from notes where user_id = me), 0)
        + coalesce((select sum(pg_column_size(rec)) from mocks where user_id = me), 0)
        + coalesce((select sum(pg_column_size(rec)) from drill where user_id = me), 0) > 50000000 then
    raise exception 'this account holds too much' using errcode = '54000';
  end if;

  if p ? 'summary' then
    insert into summaries (user_id, data, updated_at) values (me, p->'summary', now())
    on conflict (user_id) do update set data = excluded.data, updated_at = now();
  end if;

  update profiles set last_sync_at = now() where id = me;
  return jsonb_build_object('ok', true);
end $$;

-- Everything changed after `p_since` for one person (yourself by default; staff may read approved
-- aspirants, and row-level security leaves notes out for mentors). `cursor` is what to pass as p_since next
-- time. `consent` and `approved` tell the person's own app whether it may send anything; `gen` counts their
-- "delete my data from the server".
create or replace function public.sync_pull(p_source text, p_since bigint default 0, p_user uuid default null) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare who uuid := coalesce(p_user, auth.uid()); out jsonb; prof public.profiles; ep bigint; top bigint;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if p_source is null or p_source not in ('upsc', 'options') then raise exception 'unknown source' using errcode = '22023'; end if;
  select * into prof from profiles where id = who;
  if not found or (who <> auth.uid() and not (prof.approved and prof.role = 'aspirant')) then
    raise exception 'no such person, or not allowed' using errcode = '42501';
  end if;
  ep := case when p_source = 'upsc' then prof.epoch_upsc else prof.epoch_options end;
  select greatest(
    coalesce((select max(seq) from attempts where user_id = who and source = p_source), 0),
    coalesce((select max(seq) from qstate where user_id = who and source = p_source), 0),
    coalesce((select max(seq) from notes where user_id = who and source = p_source), 0),
    coalesce((select max(seq) from meta where user_id = who and source = p_source), 0),
    case when p_source = 'upsc' then coalesce((select max(seq) from mocks where user_id = who), 0) else 0 end,
    case when p_source = 'upsc' then coalesce((select max(seq) from drill where user_id = who), 0) else 0 end
  ) into top;
  out := jsonb_build_object(
    'epoch', ep,
    'gen', prof.data_gen,
    'consent', prof.consented_at is not null,
    'approved', prof.approved,
    'cursor', greatest(top, coalesce(p_since, 0)),
    'attempts', coalesce((select jsonb_agg(rec) from attempts where user_id = who and source = p_source and seq > p_since), '[]'),
    'qstate', coalesce((select jsonb_agg(jsonb_build_object('qid', qid, 'rec', rec, 'u', u)) from qstate
                        where user_id = who and source = p_source and seq > p_since), '[]'),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('qid', qid, 'note', note, 'u', u)) from notes
                       where user_id = who and source = p_source and seq > p_since), '[]'),
    'meta', (select jsonb_build_object('rec', rec, 'u', u) from meta where user_id = who and source = p_source and seq > p_since)
  );
  if p_source = 'upsc' then
    out := out || jsonb_build_object(
      'mocks', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'rec', rec, 'u', u, 'deleted', deleted)) from mocks
                         where user_id = who and seq > p_since), '[]'),
      'drill', coalesce((select jsonb_agg(jsonb_build_object('sid', sid, 'rec', rec, 't', t)) from drill
                         where user_id = who and seq > p_since), '[]'));
  end if;
  return out;
end $$;

-- An aspirant reset their progress or replaced it with a backup: clear their rows for that part of the app
-- and move to a new epoch, so other devices give way instead of bringing the old data back.
-- `p_expect` is the epoch the device last agreed with. If another device has moved the epoch since, nothing
-- is cleared and the answer is { ok: false, reason: 'epoch' }: the app then joins the two copies instead.
-- The new epoch is chosen here (later than the old one, whatever any device's clock says) and returned.
drop function if exists public.sync_reset(text, bigint);
create function public.sync_reset(p_source text, p_expect bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); prof public.profiles; cur bigint; nxt bigint;
begin
  if me is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if p_source is null or p_source not in ('upsc', 'options') then raise exception 'unknown source' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('pyq-sync:' || me::text, 0));
  select * into prof from profiles where id = me;
  if not found then raise exception 'no profile for this account' using errcode = '28000'; end if;
  if prof.consented_at is null then return jsonb_build_object('ok', false, 'reason', 'consent'); end if;
  if not prof.approved then return jsonb_build_object('ok', false, 'reason', 'approval'); end if;
  cur := case when p_source = 'upsc' then prof.epoch_upsc else prof.epoch_options end;
  if cur is distinct from p_expect then
    return jsonb_build_object('ok', false, 'reason', 'epoch', 'epoch', cur);
  end if;
  nxt := greatest(cur + 1, (extract(epoch from clock_timestamp()) * 1000)::bigint);
  delete from attempts where user_id = me and source = p_source;
  delete from qstate where user_id = me and source = p_source;
  delete from notes where user_id = me and source = p_source;
  delete from meta where user_id = me and source = p_source;
  if p_source = 'upsc' then
    delete from mocks where user_id = me;
    delete from drill where user_id = me;
    update profiles set epoch_upsc = nxt where id = me;
  else
    update profiles set epoch_options = nxt where id = me;
  end if;
  return jsonb_build_object('ok', true, 'epoch', nxt);
end $$;

-- "I agree: record my progress". The time is the server's, and the name is what mentors see.
create or replace function public.give_consent(p_name text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in' using errcode = '28000'; end if;
  update profiles
  set consented_at = coalesce(consented_at, now()),
      name = coalesce(nullif(left(btrim(coalesce(p_name, '')), 80), ''), name)
  where id = me;
  if not found then raise exception 'no profile for this account' using errcode = '28000'; end if;
end $$;

-- "Delete my data from the server": every progress row and the digest, and the consent with them, so
-- nothing more is accepted from any of the person's devices until they agree again. Both epochs move on, so
-- a request already on its way from another device is refused rather than half-applied.
create or replace function public.delete_my_data() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); now_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if me is null then raise exception 'not signed in' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtextextended('pyq-sync:' || me::text, 0));
  delete from attempts where user_id = me;
  delete from qstate where user_id = me;
  delete from notes where user_id = me;
  delete from mocks where user_id = me;
  delete from drill where user_id = me;
  delete from meta where user_id = me;
  delete from summaries where user_id = me;
  update profiles
  set consented_at = null, last_sync_at = null, data_gen = data_gen + 1,
      epoch_upsc = greatest(epoch_upsc + 1, now_ms), epoch_options = greatest(epoch_options + 1, now_ms)
  where id = me;
end $$;

-- "Delete my account": the sign-in account, the profile (name, email), any invite for that email and, with
-- them, every record. The owner's own account is removed in Supabase → Authentication → Users instead, so
-- the course is never left without an owner by one tap.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); prof public.profiles;
begin
  if me is null then raise exception 'not signed in' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtextextended('pyq-sync:' || me::text, 0));
  select * into prof from profiles where id = me;
  if prof.role = 'owner' then
    raise exception 'the owner''s account is removed in Supabase, not here' using errcode = '42501';
  end if;
  if prof.email is not null then delete from invites where email = prof.email; end if;
  delete from profiles where id = me;
  delete from auth.users where id = me;
end $$;

-- ---------------------------------------------------------------- who may call what
-- Signed-out visitors (the public "anon" key alone) get nothing at all.
revoke all on public.profiles, public.invites, public.attempts, public.qstate, public.notes, public.mocks, public.drill,
  public.meta, public.summaries from anon, authenticated;
revoke all on sequence public.sync_seq from anon, authenticated;
grant select on public.profiles, public.invites, public.attempts, public.qstate, public.notes, public.mocks, public.drill,
  public.meta, public.summaries to authenticated;
grant update (name, role, approved) on public.profiles to authenticated;
grant insert, update, delete on public.invites to authenticated;

revoke execute on function public.sync_push(text, bigint, jsonb), public.sync_pull(text, bigint, uuid),
  public.sync_reset(text, bigint), public.give_consent(text), public.delete_my_data(), public.delete_my_account(),
  public.sync_oversize(jsonb, text, int), public.is_staff(), public.is_owner(), public.is_approved(uuid)
  from public, anon, authenticated;
grant execute on function public.sync_push(text, bigint, jsonb), public.sync_pull(text, bigint, uuid),
  public.sync_reset(text, bigint), public.give_consent(text), public.delete_my_data(), public.delete_my_account(),
  public.is_staff(), public.is_owner(), public.is_approved(uuid) to authenticated;
