-- Prelims PYQ: database for recording every aspirant's progress.
-- Paste this whole file into Supabase → SQL Editor → New query → Run. It is safe to run again.
--
-- Who can see what (enforced here, by row-level security, not by the app):
--   aspirant  reads and writes only their own records
--   mentor    reads every aspirant's records except notes; approves new aspirants
--   owner     everything a mentor can, plus notes, roles and invites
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
  -- bumped when an aspirant resets or replaces their progress; older copies on other devices then give way
  epoch_upsc bigint not null default 0,
  epoch_options bigint not null default 0,
  last_sync_at timestamptz,
  created_at timestamptz not null default now()
);

-- emails let in ahead of sign-in; a matching sign-up is approved with this role
create table if not exists public.invites (
  email text primary key,
  role text not null default 'aspirant' check (role in ('aspirant', 'mentor', 'owner')),
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('mentor', 'owner'))
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'owner')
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

-- only the owner changes roles; only staff approve; nobody changes an email here
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email is distinct from old.email then raise exception 'email cannot be changed here'; end if;
  if new.role is distinct from old.role and not public.is_owner() then raise exception 'only the owner can change roles'; end if;
  if new.approved is distinct from old.approved and not public.is_staff() then raise exception 'only a mentor can approve'; end if;
  if old.id <> auth.uid() and (new.epoch_upsc is distinct from old.epoch_upsc or new.epoch_options is distinct from old.epoch_options
      or new.consented_at is distinct from old.consented_at or new.name is distinct from old.name) then
    raise exception 'only the aspirant can change this';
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

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (id = auth.uid() or public.is_staff());
drop policy if exists profiles_write on public.profiles;
create policy profiles_write on public.profiles for update using (id = auth.uid() or public.is_staff());

drop policy if exists invites_read on public.invites;
create policy invites_read on public.invites for select using (public.is_staff());
drop policy if exists invites_add on public.invites;
create policy invites_add on public.invites for insert with check (public.is_staff() and (role = 'aspirant' or public.is_owner()));
drop policy if exists invites_remove on public.invites;
create policy invites_remove on public.invites for delete using (public.is_staff() and (role = 'aspirant' or public.is_owner()));

do $$ declare t text; begin
  foreach t in array array['attempts', 'qstate', 'mocks', 'drill', 'meta', 'summaries'] loop
    execute format('drop policy if exists %I_read on public.%I', t, t);
    execute format('create policy %I_read on public.%I for select using (user_id = auth.uid() or public.is_staff())', t, t);
    execute format('drop policy if exists %I_own on public.%I', t, t);
    execute format('create policy %I_own on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t, t);
  end loop;
end $$;

drop policy if exists notes_read on public.notes;
create policy notes_read on public.notes for select using (user_id = auth.uid() or public.is_owner());
drop policy if exists notes_own on public.notes;
create policy notes_own on public.notes for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------- sync
-- Push changed records. Each kind keeps the newer copy (by its own timestamp), so pushing twice, or
-- pushing an older copy after a newer one, changes nothing. Refused if the device's copy belongs to an
-- older epoch (another device reset or replaced the progress since): the device must pull first.
create or replace function public.sync_push(p_source text, p_epoch bigint, p jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare me uuid := auth.uid(); cur bigint;
begin
  if me is null then raise exception 'not signed in'; end if;
  select case when p_source = 'upsc' then epoch_upsc else epoch_options end into cur from profiles where id = me;
  if cur is distinct from p_epoch then
    return jsonb_build_object('ok', false, 'reason', 'epoch', 'epoch', cur);
  end if;

  insert into attempts as a (user_id, source, qid, t, rec, wu)
  select me, p_source, x->>'qid', (x->>'t')::bigint, x, coalesce((x->>'wu')::bigint, 0)
  from jsonb_array_elements(coalesce(p->'attempts', '[]')) x
  on conflict (user_id, source, qid, t) do update set rec = excluded.rec, wu = excluded.wu where excluded.wu > a.wu;

  insert into qstate as s (user_id, source, qid, rec, u)
  select me, p_source, x->>'qid', x->'rec', coalesce((x->>'u')::bigint, 0)
  from jsonb_array_elements(coalesce(p->'qstate', '[]')) x
  on conflict (user_id, source, qid) do update set rec = excluded.rec, u = excluded.u where excluded.u >= s.u and excluded.rec <> s.rec;

  insert into notes as n (user_id, source, qid, note, u)
  select me, p_source, x->>'qid', coalesce(x->>'note', ''), coalesce((x->>'u')::bigint, 0)
  from jsonb_array_elements(coalesce(p->'notes', '[]')) x
  on conflict (user_id, source, qid) do update set note = excluded.note, u = excluded.u where excluded.u > n.u;

  if p_source = 'upsc' then
    insert into mocks as m (user_id, id, rec, u, deleted)
    select me, x->>'id', coalesce(x->'rec', '{}'), coalesce((x->>'u')::bigint, 0), coalesce((x->>'deleted')::boolean, false)
    from jsonb_array_elements(coalesce(p->'mocks', '[]')) x
    on conflict (user_id, id) do update set rec = excluded.rec, u = excluded.u, deleted = excluded.deleted
      where (excluded.deleted and not m.deleted) or (not m.deleted and excluded.u > m.u);
    -- answers given inside a deleted mock go with it
    delete from attempts where user_id = me and source = 'upsc' and rec->>'mockId' in (
      select x->>'id' from jsonb_array_elements(coalesce(p->'mocks', '[]')) x where coalesce((x->>'deleted')::boolean, false));

    insert into drill as d (user_id, sid, rec, t)
    select me, x->>'sid', x->'rec', coalesce((x->>'t')::bigint, 0)
    from jsonb_array_elements(coalesce(p->'drill', '[]')) x
    on conflict (user_id, sid) do update set rec = excluded.rec, t = excluded.t where excluded.t > d.t;
  end if;

  if p ? 'meta' then
    insert into meta as mt (user_id, source, rec, u)
    values (me, p_source, p->'meta'->'rec', coalesce((p->'meta'->>'u')::bigint, 0))
    on conflict (user_id, source) do update set rec = excluded.rec, u = excluded.u where excluded.u > mt.u;
  end if;

  if p ? 'summary' then
    insert into summaries (user_id, data, updated_at) values (me, p->'summary', now())
    on conflict (user_id) do update set data = excluded.data, updated_at = now();
  end if;

  update profiles set last_sync_at = now() where id = me;
  return jsonb_build_object('ok', true);
end $$;

-- Everything changed after `p_since` for one person (yourself by default; staff may read others, and
-- row-level security leaves notes out for mentors). `cursor` is what to pass as p_since next time.
create or replace function public.sync_pull(p_source text, p_since bigint default 0, p_user uuid default null) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare who uuid := coalesce(p_user, auth.uid()); out jsonb; ep bigint; top bigint;
begin
  if who is null then raise exception 'not signed in'; end if;
  select case when p_source = 'upsc' then epoch_upsc else epoch_options end into ep from profiles where id = who;
  if ep is null then raise exception 'no such person, or not allowed'; end if;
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
    'cursor', greatest(top, p_since),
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

-- An aspirant reset their progress or replaced it with a backup: clear their rows for that part of the
-- app and move to the new epoch, so other devices give way instead of bringing the old data back.
create or replace function public.sync_reset(p_source text, p_epoch bigint) returns void
language plpgsql security invoker set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  delete from attempts where user_id = me and source = p_source;
  delete from qstate where user_id = me and source = p_source;
  delete from notes where user_id = me and source = p_source;
  delete from meta where user_id = me and source = p_source;
  if p_source = 'upsc' then
    delete from mocks where user_id = me;
    delete from drill where user_id = me;
    update profiles set epoch_upsc = p_epoch where id = me;
  else
    update profiles set epoch_options = p_epoch where id = me;
  end if;
end $$;

-- "Delete my data from the server": every progress row and the digest. The sign-in account itself is
-- removed by the owner in Supabase → Authentication → Users.
create or replace function public.delete_my_data() returns void
language plpgsql security invoker set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  delete from attempts where user_id = me;
  delete from qstate where user_id = me;
  delete from notes where user_id = me;
  delete from mocks where user_id = me;
  delete from drill where user_id = me;
  delete from meta where user_id = me;
  delete from summaries where user_id = me;
  update profiles set consented_at = null, epoch_upsc = 0, epoch_options = 0 where id = me;
end $$;

grant usage on sequence public.sync_seq to authenticated;
grant select, insert, update, delete on public.profiles, public.invites, public.attempts, public.qstate, public.notes,
  public.mocks, public.drill, public.meta, public.summaries to authenticated;
grant execute on function public.sync_push(text, bigint, jsonb), public.sync_pull(text, bigint, uuid),
  public.sync_reset(text, bigint), public.delete_my_data(), public.is_staff(), public.is_owner() to authenticated;
revoke all on all tables in schema public from anon;
