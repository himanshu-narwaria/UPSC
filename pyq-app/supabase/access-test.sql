-- Checks who can see what, on the real database, without leaving anything behind.
-- Run AFTER schema.sql: Supabase → SQL Editor → New query → paste this file → Run.
-- It makes four temporary people inside a transaction, tries every access rule, and rolls everything back.
-- Success: the last line of output says "ALL ACCESS CHECKS PASSED". A failure stops with a message
-- saying which rule broke; nothing is saved either way.

begin;

-- four temporary people
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-00000000000a', 'test-aspirant-a@example.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-00000000000b', 'test-aspirant-b@example.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-00000000000c', 'test-mentor@example.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-00000000000d', 'test-owner@example.invalid', 'authenticated', 'authenticated');
update public.profiles set role = 'mentor', approved = true where id = '00000000-0000-4000-8000-00000000000c';
update public.profiles set role = 'owner', approved = true where id = '00000000-0000-4000-8000-00000000000d';

create function pg_temp.act_as(who uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', who::text, true);
  execute 'set local role authenticated';
end $$;

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'ACCESS CHECK FAILED: %', what; end if;
  raise notice 'ok: %', what;
end $$;

-- A records an answer, a revision step, a note and a digest
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
select pg_temp.check((public.sync_push('upsc', 0, '{
  "attempts": [{"qid": "2024-gs-001", "t": 1000, "choice": "a", "correct": true, "confidence": "sure", "mode": "practice"}],
  "qstate": [{"qid": "2024-gs-001", "rec": {"bookmarked": true}, "u": 1000}],
  "notes": [{"qid": "2024-gs-001", "note": "private note", "u": 1000}],
  "summary": {"attempted": 1}
}'::jsonb)->>'ok')::boolean, 'an aspirant can save their own progress');
select pg_temp.check(jsonb_array_length(public.sync_pull('upsc', 0)->'attempts') = 1, 'an aspirant reads back their own answers');
select pg_temp.check(jsonb_array_length(public.sync_pull('upsc', 0)->'notes') = 1, 'an aspirant reads their own notes');
select pg_temp.check((public.sync_push('upsc', 99, '{}'::jsonb)->>'reason') = 'epoch', 'a device with an outdated copy is told to pull first');
-- pushing an older copy changes nothing
select public.sync_push('upsc', 0, '{"qstate": [{"qid": "2024-gs-001", "rec": {}, "u": 500}]}'::jsonb);
select pg_temp.check((select rec ? 'bookmarked' from public.qstate where qid = '2024-gs-001'), 'an older copy does not overwrite a newer one');
do $$ begin
  begin
    update public.profiles set role = 'owner' where id = auth.uid();
    raise exception 'ACCESS CHECK FAILED: an aspirant made themself owner';
  exception when others then
    if sqlerrm like 'ACCESS CHECK FAILED%' then raise; end if;
    raise notice 'ok: an aspirant cannot change their own role';
  end;
end $$;
reset role;

-- B, another aspirant, sees nothing of A's
select pg_temp.act_as('00000000-0000-4000-8000-00000000000b');
select pg_temp.check((select count(*) from public.attempts where user_id = '00000000-0000-4000-8000-00000000000a') = 0, 'an aspirant cannot read another aspirant''s answers');
select pg_temp.check((select count(*) from public.profiles where id = '00000000-0000-4000-8000-00000000000a') = 0, 'an aspirant cannot see another aspirant''s profile');
select pg_temp.check((select count(*) from public.summaries) = 0, 'an aspirant cannot see the mentors'' digests');
do $$ begin
  begin
    perform public.sync_pull('upsc', 0, '00000000-0000-4000-8000-00000000000a');
    raise exception 'ACCESS CHECK FAILED: an aspirant pulled another aspirant''s progress';
  exception when others then
    if sqlerrm like 'ACCESS CHECK FAILED%' then raise; end if;
    raise notice 'ok: an aspirant cannot pull another aspirant''s progress';
  end;
end $$;
-- B cannot write into A's records either
do $$ begin
  begin
    insert into public.attempts (user_id, source, qid, t, rec) values ('00000000-0000-4000-8000-00000000000a', 'upsc', 'x', 1, '{}');
    raise exception 'ACCESS CHECK FAILED: an aspirant wrote into another aspirant''s records';
  exception when others then
    if sqlerrm like 'ACCESS CHECK FAILED%' then raise; end if;
    raise notice 'ok: an aspirant cannot write another aspirant''s records';
  end;
end $$;
reset role;

-- the mentor reads A's progress but not A's notes, can approve, cannot change roles
select pg_temp.act_as('00000000-0000-4000-8000-00000000000c');
select pg_temp.check(jsonb_array_length(public.sync_pull('upsc', 0, '00000000-0000-4000-8000-00000000000a')->'attempts') = 1, 'a mentor reads an aspirant''s answers');
select pg_temp.check(jsonb_array_length(public.sync_pull('upsc', 0, '00000000-0000-4000-8000-00000000000a')->'notes') = 0, 'a mentor cannot read an aspirant''s notes');
select pg_temp.check((select count(*) from public.summaries) = 1, 'a mentor sees the aspirants'' digests');
update public.profiles set approved = true where id = '00000000-0000-4000-8000-00000000000a';
select pg_temp.check((select approved from public.profiles where id = '00000000-0000-4000-8000-00000000000a'), 'a mentor can approve an aspirant');
do $$ begin
  begin
    update public.profiles set role = 'mentor' where id = '00000000-0000-4000-8000-00000000000b';
    raise exception 'ACCESS CHECK FAILED: a mentor changed a role';
  exception when others then
    if sqlerrm like 'ACCESS CHECK FAILED%' then raise; end if;
    raise notice 'ok: a mentor cannot change roles';
  end;
end $$;
do $$ begin
  begin
    insert into public.invites (email, role) values ('someone@example.invalid', 'mentor');
    raise exception 'ACCESS CHECK FAILED: a mentor invited a mentor';
  exception when others then
    if sqlerrm like 'ACCESS CHECK FAILED%' then raise; end if;
    raise notice 'ok: a mentor can invite aspirants only';
  end;
end $$;
reset role;

-- the owner reads notes and can change roles
select pg_temp.act_as('00000000-0000-4000-8000-00000000000d');
select pg_temp.check(jsonb_array_length(public.sync_pull('upsc', 0, '00000000-0000-4000-8000-00000000000a')->'notes') = 1, 'the owner reads an aspirant''s notes');
update public.profiles set role = 'mentor' where id = '00000000-0000-4000-8000-00000000000b';
select pg_temp.check((select role from public.profiles where id = '00000000-0000-4000-8000-00000000000b') = 'mentor', 'the owner can change roles');
reset role;

-- a reset clears the aspirant's rows and moves to a new epoch
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
select public.sync_reset('upsc', 5000);
select pg_temp.check(jsonb_array_length(public.sync_pull('upsc', 0)->'attempts') = 0 and (public.sync_pull('upsc', 0)->>'epoch')::bigint = 5000,
  'a reset clears the server copy and starts a new epoch');
reset role;

do $$ begin raise notice 'ALL ACCESS CHECKS PASSED'; end $$;
rollback;
