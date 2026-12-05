-- Checks who can see and change what, on the real database, without leaving anything behind.
-- Run AFTER schema.sql: Supabase → SQL Editor → New query → paste this file → Run.
-- It makes seven temporary people inside a transaction, tries every access rule as each of them, and rolls
-- everything back. Success: the last line of output says "ALL ACCESS CHECKS PASSED". A failure stops with a
-- message starting "ACCESS CHECK FAILED" that says which rule broke; nothing is saved either way.
-- It can be run again at any time, also once real people use the project: it only counts its own test rows.
-- Every "cannot" below must be refused for the stated reason (error code and message), not just fail somehow.

begin;

-- ---------------------------------------------------------------- the cast
-- A, B  invited aspirants      C  invited mentor      D  invited owner
-- E     signed up uninvited (a stranger, waiting for approval)
-- F     signed up uninvited, then made owner the way SETUP.md says ("if you already signed in")
-- G     an address someone asked a sign-in code for, who never signed in
insert into public.invites (email, role) values
  ('test-aspirant-a@example.invalid', 'aspirant'),
  ('test-aspirant-b@example.invalid', 'aspirant'),
  ('test-mentor@example.invalid', 'mentor'),
  ('test-owner@example.invalid', 'owner');
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-00000000000a', 'test-aspirant-a@example.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-00000000000b', 'test-aspirant-b@example.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-00000000000c', 'test-mentor@example.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-00000000000d', 'test-owner@example.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-00000000000e', 'test-stranger@example.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-00000000000f', 'test-owner-2@example.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000000010', 'test-never-signed-in@example.invalid', 'authenticated', 'authenticated');

create function pg_temp.act_as(who uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', who::text, true);
  execute 'set local role authenticated';
end $$;

-- a visitor who has not signed in: the app's public key alone
create function pg_temp.act_signed_out() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'ACCESS CHECK FAILED: %', what; end if;
  raise notice 'ok: %', what;
end $$;

-- the statement must be refused with this error code and a message containing this text
create function pg_temp.refused(stmt text, want_state text, want_msg text, what text) returns void language plpgsql as $$
declare st text; msg text;
begin
  begin
    execute stmt;
  exception when others then
    get stacked diagnostics st = returned_sqlstate, msg = message_text;
    if st = want_state and position(lower(want_msg) in lower(msg)) > 0 then
      raise notice 'ok: %', what;
      return;
    end if;
    raise exception 'ACCESS CHECK FAILED: % (refused, but with % "%" instead of % "%")', what, st, msg, want_state, want_msg;
  end;
  raise exception 'ACCESS CHECK FAILED: % (it was allowed)', what;
end $$;

-- the statement must run and change exactly this many rows (0: row-level security hid them all)
create function pg_temp.changes(stmt text, want bigint, what text) returns void language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  if n <> want then raise exception 'ACCESS CHECK FAILED: % (changed % rows, expected %)', what, n, want; end if;
  raise notice 'ok: %', what;
end $$;

-- ---------------------------------------------------------------- setting up, as the SQL editor
select pg_temp.check((select count(*) from public.profiles where email like 'test-%@example.invalid' and approved) = 4
  and (select role from public.profiles where id = '00000000-0000-4000-8000-00000000000c') = 'mentor'
  and (select role from public.profiles where id = '00000000-0000-4000-8000-00000000000d') = 'owner',
  'invited people are approved with their role the moment they sign up');
select pg_temp.check((select not approved and role = 'aspirant' from public.profiles where id = '00000000-0000-4000-8000-00000000000e'),
  'an uninvited sign-up is an aspirant waiting for approval');
-- SETUP.md step 3, second form, exactly as written there
update public.profiles set role = 'owner', approved = true where email = 'test-owner-2@example.invalid';
select pg_temp.check((select role = 'owner' and approved from public.profiles where id = '00000000-0000-4000-8000-00000000000f'),
  'the SQL editor can make someone who already signed in the owner');

-- ---------------------------------------------------------------- signed out
select pg_temp.act_signed_out();
select pg_temp.refused($$select count(*) from public.profiles$$, '42501', 'permission denied for table profiles', 'a signed-out visitor cannot read profiles');
select pg_temp.refused($$select count(*) from public.attempts$$, '42501', 'permission denied for table attempts', 'a signed-out visitor cannot read answers');
select pg_temp.refused($$select count(*) from public.invites$$, '42501', 'permission denied for table invites', 'a signed-out visitor cannot read invites');
select pg_temp.refused($$select public.sync_pull('upsc', 0, '00000000-0000-4000-8000-00000000000a')$$, '42501', 'permission denied for function sync_pull',
  'a signed-out visitor cannot pull anyone''s progress');
select pg_temp.refused($$select public.sync_push('upsc', 0, '{}'::jsonb)$$, '42501', 'permission denied for function sync_push', 'a signed-out visitor cannot push');
select pg_temp.refused($$select public.delete_my_data()$$, '42501', 'permission denied for function delete_my_data', 'a signed-out visitor cannot call the deletion functions');
select pg_temp.refused($$select nextval('public.sync_seq')$$, '42501', 'permission denied for sequence sync_seq', 'a signed-out visitor cannot advance the running number');
select pg_temp.refused($$insert into public.attempts (user_id, source, qid, t, rec) values ('00000000-0000-4000-8000-00000000000a', 'upsc', 'x', 1, '{}')$$,
  '42501', 'permission denied for table attempts', 'a signed-out visitor cannot write');
reset role;

-- ---------------------------------------------------------------- A, an approved aspirant
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
-- nothing is recorded before the privacy notice is accepted
select pg_temp.check(public.sync_push('upsc', 0, '{"attempts": [{"qid": "2024-gs-001", "t": 1000}], "summary": {"v": 1}}'::jsonb)
  = '{"ok": false, "reason": "consent"}'::jsonb, 'a push before agreeing to the notice is refused with reason "consent"');
select pg_temp.check((select count(*) from public.attempts) = 0 and (select count(*) from public.summaries) = 0, 'and stores nothing');
select pg_temp.refused($$update public.profiles set consented_at = now() where id = auth.uid()$$, '42501', 'permission denied for table profiles',
  'consent cannot be written straight into the profile');
select public.give_consent('Asha');
select pg_temp.check((select consented_at is not null and name = 'Asha' from public.profiles where id = auth.uid()), 'agreeing records the time and the name');
select pg_temp.check((public.sync_push('upsc', 0, '{
  "attempts": [{"qid": "2024-gs-001", "t": 1000, "choice": "a", "correct": true, "confidence": "sure", "mode": "practice"}],
  "qstate": [{"qid": "2024-gs-001", "rec": {"bookmarked": true}, "u": 1000}],
  "notes": [{"qid": "2024-gs-001", "note": "private note", "u": 1000}],
  "summary": {"v": 1, "at": 1}
}'::jsonb)->>'ok')::boolean, 'an approved aspirant who agreed can save their progress');
select pg_temp.check(jsonb_array_length(public.sync_pull('upsc', 0)->'attempts') = 1, 'an aspirant reads back their own answers');
select pg_temp.check(jsonb_array_length(public.sync_pull('upsc', 0)->'notes') = 1, 'an aspirant reads their own notes');
select pg_temp.check((public.sync_pull('upsc', 0)->>'consent')::boolean and (public.sync_pull('upsc', 0)->>'approved')::boolean,
  'a pull tells the app that consent and approval are in place');
select pg_temp.check((public.sync_push('upsc', 99, '{}'::jsonb)->>'reason') = 'epoch', 'a device with an outdated copy is told to pull first');
-- pushing an older copy changes nothing
select public.sync_push('upsc', 0, '{"qstate": [{"qid": "2024-gs-001", "rec": {}, "u": 500}]}'::jsonb);
select pg_temp.check((select rec ? 'bookmarked' from public.qstate where qid = '2024-gs-001'), 'an older copy does not overwrite a newer one');
-- sizes
select pg_temp.refused($$select public.sync_push('upsc', 0, jsonb_build_object('attempts', jsonb_build_array(jsonb_build_object('qid', 'big', 't', 2, 'pad', repeat('x', 1000000)))))$$,
  '54000', 'too large', 'a 1 MB answer row is refused');
select pg_temp.refused($$select public.sync_push('upsc', 0, jsonb_build_object('notes', jsonb_build_array(jsonb_build_object('qid', 'n', 'note', repeat('x', 20001), 'u', 1))))$$,
  '54000', 'too large', 'a note over 20,000 characters is refused');
select pg_temp.refused($$select public.sync_push('upsc', 0, jsonb_build_object('summary', jsonb_build_object('pad', repeat('x', 500000))))$$,
  '54000', 'too large', 'an oversized digest is refused');
select pg_temp.refused($$select public.sync_push('upsc', 0, jsonb_build_object('drill', (select jsonb_agg(jsonb_build_object('sid', 's' || i, 'rec', '{}'::jsonb, 't', 1)) from generate_series(1, 5001) i)))$$,
  '54000', 'too many records', 'more than 5,000 records in one request are refused');
select pg_temp.refused($$select public.sync_push('upsc', 0, '{"attempts": [{"qid": "has-no-time"}]}'::jsonb)$$, '23502', 'null value',
  'a malformed answer row is refused');
select pg_temp.check((select count(*) from public.attempts) = 1, 'and none of the refused requests stored anything');
-- no way round the functions
select pg_temp.refused($$insert into public.attempts (user_id, source, qid, t, rec) values (auth.uid(), 'upsc', 'x', 1, '{}')$$, '42501', 'permission denied for table attempts',
  'an aspirant cannot write answer rows directly, even their own');
select pg_temp.refused($$insert into public.summaries (user_id, data) values (auth.uid(), '{"flags": "x"}')$$, '42501', 'permission denied for table summaries',
  'an aspirant cannot write a digest directly');
select pg_temp.refused($$update public.summaries set data = '{}' where user_id = auth.uid()$$, '42501', 'permission denied for table summaries',
  'an aspirant cannot change a digest directly');
select pg_temp.refused($$delete from public.attempts where user_id = auth.uid()$$, '42501', 'permission denied for table attempts', 'an aspirant cannot delete rows directly');
select pg_temp.refused($$update public.profiles set role = 'owner' where id = auth.uid()$$, '42501', 'only the owner can change roles',
  'an aspirant cannot change their own role');
select pg_temp.refused($$update public.profiles set approved = false where id = auth.uid()$$, '42501', 'only a mentor can approve',
  'an aspirant cannot change their own approval');
select pg_temp.refused($$update public.profiles set last_sync_at = null, created_at = '2000-01-01' where id = auth.uid()$$, '42501', 'permission denied for table profiles',
  'an aspirant cannot change their own dates');
select pg_temp.refused($$update public.profiles set epoch_upsc = 7 where id = auth.uid()$$, '42501', 'permission denied for table profiles', 'an aspirant cannot set an epoch directly');
select pg_temp.refused($$update public.profiles set name = repeat('x', 81) where id = auth.uid()$$, '23514', 'profiles_name_len', 'a name longer than 80 characters is refused');
select pg_temp.refused($$insert into public.profiles (id, email, role, approved) values ('00000000-0000-4000-8000-0000000000aa', 'x@example.invalid', 'owner', true)$$,
  '42501', 'permission denied for table profiles', 'nobody can insert a profile');
select pg_temp.check((select count(*) from public.invites) = 0, 'an aspirant cannot read invites');
select pg_temp.refused($$insert into public.invites (email, role) values ('friend@example.invalid', 'aspirant')$$, '42501', 'row-level security',
  'an aspirant cannot invite anyone');
reset role;

-- ---------------------------------------------------------------- E, signed up uninvited: not approved
select pg_temp.act_as('00000000-0000-4000-8000-00000000000e');
select public.give_consent('Stranger');
select pg_temp.check(public.sync_push('upsc', 0, '{"attempts": [{"qid": "x", "t": 1}], "summary": {"v": 1, "flags": [{"qid": "2024-gs-001", "text": "fake", "t": 1}]}}'::jsonb)
  = '{"ok": false, "reason": "approval"}'::jsonb, 'a push from someone not yet approved is refused with reason "approval"');
select pg_temp.check(public.sync_reset('upsc', 0) = '{"ok": false, "reason": "approval"}'::jsonb, 'and so is a reset');
select pg_temp.check((select count(*) from public.attempts) = 0 and (select count(*) from public.summaries) = 0, 'and nothing of theirs is stored');
select pg_temp.check((public.sync_pull('upsc', 0)->>'approved')::boolean = false, 'a pull tells their app they are waiting for approval');
select pg_temp.refused($$update public.profiles set approved = true where id = auth.uid()$$, '42501', 'only a mentor can approve',
  'someone waiting cannot approve themself');
select pg_temp.refused($$insert into public.summaries (user_id, data) values (auth.uid(), '{"flags": "not-an-array"}')$$, '42501', 'permission denied for table summaries',
  'someone waiting cannot write a digest directly');
reset role;

-- ---------------------------------------------------------------- B, another aspirant, sees nothing of A's
select pg_temp.act_as('00000000-0000-4000-8000-00000000000b');
select pg_temp.check((select count(*) from public.attempts where user_id = '00000000-0000-4000-8000-00000000000a') = 0, 'an aspirant cannot read another aspirant''s answers');
select pg_temp.check((select count(*) from public.notes) = 0, 'an aspirant cannot read another aspirant''s notes');
select pg_temp.check((select count(*) from public.profiles where id <> auth.uid()) = 0, 'an aspirant cannot see anyone else''s profile');
select pg_temp.check((select count(*) from public.summaries) = 0, 'an aspirant cannot see the mentors'' digests');
select pg_temp.refused($$select public.sync_pull('upsc', 0, '00000000-0000-4000-8000-00000000000a')$$, '42501', 'no such person',
  'an aspirant cannot pull another aspirant''s progress');
select pg_temp.refused($$insert into public.attempts (user_id, source, qid, t, rec) values ('00000000-0000-4000-8000-00000000000a', 'upsc', 'x', 1, '{}')$$,
  '42501', 'permission denied for table attempts', 'an aspirant cannot write another aspirant''s records');
select pg_temp.changes($$update public.profiles set name = 'Changed by B' where id = '00000000-0000-4000-8000-00000000000a'$$, 0,
  'an aspirant cannot change another aspirant''s profile');
select public.give_consent('Bala');
select pg_temp.check((public.sync_push('upsc', 0, '{"attempts": [{"qid": "2024-gs-002", "t": 2000}], "summary": {"v": 1, "at": 2}}'::jsonb)->>'ok')::boolean, 'B saves their own progress');
reset role;

-- ---------------------------------------------------------------- C, the mentor
select pg_temp.act_as('00000000-0000-4000-8000-00000000000c');
select pg_temp.check(jsonb_array_length(public.sync_pull('upsc', 0, '00000000-0000-4000-8000-00000000000a')->'attempts') = 1, 'a mentor reads an approved aspirant''s answers');
select pg_temp.check(jsonb_array_length(public.sync_pull('upsc', 0, '00000000-0000-4000-8000-00000000000a')->'notes') = 0, 'a mentor cannot read an aspirant''s notes');
select pg_temp.check((select count(*) from public.notes) = 0, 'not even by reading the notes table directly');
select pg_temp.check((select count(*) from public.summaries where user_id in ('00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b')) = 2,
  'a mentor sees the approved aspirants'' digests');
select pg_temp.check((select count(*) from public.profiles where id = '00000000-0000-4000-8000-00000000000e') = 1, 'a mentor sees who is waiting for approval');
select pg_temp.check((select count(*) from public.profiles where id = '00000000-0000-4000-8000-000000000010') = 0,
  'a mentor does not see an address that never signed in');
select pg_temp.refused($$select public.sync_pull('upsc', 0, '00000000-0000-4000-8000-00000000000e')$$, '42501', 'no such person',
  'a mentor cannot pull the progress of someone not approved');
select pg_temp.refused($$update public.profiles set role = 'mentor' where id = '00000000-0000-4000-8000-00000000000b'$$, '42501', 'only the owner can change roles',
  'a mentor cannot change roles');
select pg_temp.refused($$update public.profiles set role = 'owner' where id = auth.uid()$$, '42501', 'only the owner can change roles',
  'a mentor cannot make themself owner');
select pg_temp.refused($$update public.profiles set approved = false where id = '00000000-0000-4000-8000-00000000000d'$$, '42501', 'only a mentor can approve an aspirant',
  'a mentor cannot un-approve the owner');
select pg_temp.refused($$update public.profiles set name = 'Renamed' where id = '00000000-0000-4000-8000-00000000000a'$$, '42501', 'only the person can change their name',
  'a mentor cannot rename an aspirant');
select pg_temp.refused($$update public.profiles set created_at = '2000-01-01', last_sync_at = null where id = '00000000-0000-4000-8000-00000000000a'$$, '42501', 'permission denied for table profiles',
  'a mentor cannot change an aspirant''s dates');
select pg_temp.refused($$update public.profiles set consented_at = now() where id = '00000000-0000-4000-8000-000000000010'$$, '42501', 'permission denied for table profiles',
  'a mentor cannot record consent for someone else');
select pg_temp.refused($$delete from public.attempts where user_id = '00000000-0000-4000-8000-00000000000a'$$, '42501', 'permission denied for table attempts',
  'a mentor cannot delete an aspirant''s answers');
select pg_temp.refused($$update public.summaries set data = '{}' where user_id = '00000000-0000-4000-8000-00000000000a'$$, '42501', 'permission denied for table summaries',
  'a mentor cannot change an aspirant''s digest');
select pg_temp.check((select count(*) from public.invites where role <> 'aspirant') = 0
  and (select count(*) from public.invites where email like 'test-%@example.invalid') = 2,
  'a mentor sees invites for aspirants only, not the mentors'' and owner''s addresses');
select pg_temp.changes($$insert into public.invites (email, role) values ('new-aspirant@example.invalid', 'aspirant')$$, 1, 'a mentor can invite an aspirant');
select pg_temp.refused($$insert into public.invites (email, role) values ('someone@example.invalid', 'mentor')$$, '42501', 'row-level security',
  'a mentor cannot invite a mentor');
select pg_temp.refused($$insert into public.invites (email, role) values ('test-owner@example.invalid', 'aspirant') on conflict (email) do update set role = excluded.role$$,
  '42501', 'row-level security', 'a mentor cannot overwrite the owner''s invite');
select pg_temp.changes($$delete from public.invites where email = 'test-owner@example.invalid'$$, 0, 'a mentor cannot remove the owner''s invite');
select pg_temp.changes($$update public.profiles set approved = true where id = '00000000-0000-4000-8000-00000000000e'$$, 1, 'a mentor can approve someone who is waiting');
-- an update with no condition reaches only the profiles a mentor may see
update public.profiles set approved = true;
reset role;
select pg_temp.check((select not approved from public.profiles where id = '00000000-0000-4000-8000-000000000010'),
  'a mentor cannot approve an address that never signed in, not even with a blanket update');

-- once approved, the stranger's progress is accepted
select pg_temp.act_as('00000000-0000-4000-8000-00000000000e');
select pg_temp.check((public.sync_push('upsc', 0, '{"attempts": [{"qid": "x", "t": 1}]}'::jsonb)->>'ok')::boolean, 'after approval, their progress is accepted');
reset role;

-- ---------------------------------------------------------------- D, the owner
select pg_temp.act_as('00000000-0000-4000-8000-00000000000d');
select pg_temp.check(jsonb_array_length(public.sync_pull('upsc', 0, '00000000-0000-4000-8000-00000000000a')->'notes') = 1, 'the owner reads an aspirant''s notes');
select pg_temp.check((select count(*) from public.invites where role <> 'aspirant' and email like 'test-%@example.invalid') = 2, 'the owner sees every invite');
select pg_temp.changes($$update public.profiles set role = 'mentor' where id = '00000000-0000-4000-8000-00000000000b'$$, 1, 'the owner can change someone''s role');
select pg_temp.changes($$update public.profiles set role = 'aspirant' where id = '00000000-0000-4000-8000-00000000000b'$$, 1, 'and change it back');
select pg_temp.refused($$update public.profiles set role = 'aspirant' where id = auth.uid()$$, '42501', 'own role', 'the owner cannot drop their own role by accident');
select pg_temp.changes($$insert into public.invites (email, role) values ('new-mentor@example.invalid', 'mentor')$$, 1, 'the owner can invite a mentor');
select pg_temp.refused($$select public.delete_my_account()$$, '42501', 'owner', 'the owner''s account cannot be deleted from the app');
-- the owner uses the app too: those records are the owner's alone
select public.give_consent('Owner');
select pg_temp.check((public.sync_push('upsc', 0, '{"attempts": [{"qid": "2024-gs-050", "t": 5000}], "summary": {"v": 1, "at": 5}}'::jsonb)->>'ok')::boolean, 'the owner can record their own progress');
-- taking someone out of the group hides their records from mentors and stops new ones
select pg_temp.changes($$update public.profiles set approved = false where id = '00000000-0000-4000-8000-00000000000b'$$, 1, 'the owner can un-approve an aspirant');
reset role;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000c');
select pg_temp.check((select count(*) from public.attempts where user_id = '00000000-0000-4000-8000-00000000000d') = 0
  and (select count(*) from public.summaries where user_id = '00000000-0000-4000-8000-00000000000d') = 0,
  'a mentor does not see the owner''s own records');
select pg_temp.refused($$select public.sync_pull('upsc', 0, '00000000-0000-4000-8000-00000000000d')$$, '42501', 'no such person', 'and cannot pull them');
select pg_temp.check((select count(*) from public.summaries where user_id = '00000000-0000-4000-8000-00000000000b') = 0
  and (select count(*) from public.attempts where user_id = '00000000-0000-4000-8000-00000000000b') = 0,
  'a mentor no longer sees the records of someone who was un-approved');
reset role;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000b');
select pg_temp.check((public.sync_push('upsc', 0, '{"attempts": [{"qid": "2024-gs-003", "t": 3000}]}'::jsonb)->>'reason') = 'approval', 'their new answers are no longer accepted');
select pg_temp.check(jsonb_array_length(public.sync_pull('upsc', 0)->'attempts') = 1, 'but they can still read back their own');
reset role;
update public.profiles set approved = true where id = '00000000-0000-4000-8000-00000000000b';

-- ---------------------------------------------------------------- a reset
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
select pg_temp.check((public.sync_reset('upsc', 41)->>'reason') = 'epoch' and jsonb_array_length(public.sync_pull('upsc', 0)->'attempts') = 1,
  'a reset from a device that has not seen the latest epoch clears nothing');
select pg_temp.check((public.sync_reset('upsc', 0)->>'epoch')::bigint > 0, 'a reset is given a new epoch by the server');
select pg_temp.check(jsonb_array_length(public.sync_pull('upsc', 0)->'attempts') = 0
  and (public.sync_pull('upsc', 0)->>'epoch')::bigint = (select epoch_upsc from public.profiles where id = auth.uid())
  and (select count(*) from public.notes) = 0, 'and clears the server copy');
select pg_temp.check((public.sync_push('upsc', 0, '{"attempts": [{"qid": "2024-gs-001", "t": 1000}]}'::jsonb)->>'reason') = 'epoch',
  'a device still on the old epoch cannot bring the old answers back');
select pg_temp.check((public.sync_push('upsc', (public.sync_pull('upsc', 0)->>'epoch')::bigint,
  '{"attempts": [{"qid": "2024-gs-009", "t": 9000}], "notes": [{"qid": "2024-gs-009", "note": "after the reset", "u": 9000}], "summary": {"v": 1, "at": 3}}'::jsonb)->>'ok')::boolean,
  'a push on the new epoch is accepted');
reset role;

-- ---------------------------------------------------------------- the deletion paths
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
select public.delete_my_data();
select pg_temp.check((select count(*) from public.attempts) + (select count(*) from public.qstate) + (select count(*) from public.notes)
  + (select count(*) from public.mocks) + (select count(*) from public.drill) + (select count(*) from public.meta) + (select count(*) from public.summaries) = 0,
  '"delete my data" removes every row and the digest');
select pg_temp.check((select consented_at is null and data_gen = 1 and last_sync_at is null from public.profiles where id = auth.uid())
  and (public.sync_pull('upsc', 0)->>'consent')::boolean = false and (public.sync_pull('upsc', 0)->>'gen')::bigint = 1,
  'and withdraws the consent, which every device learns from its next pull');
select pg_temp.check(public.sync_push('upsc', (public.sync_pull('upsc', 0)->>'epoch')::bigint, '{"attempts": [{"qid": "y", "t": 5}], "summary": {"v": 1}}'::jsonb)
  = '{"ok": false, "reason": "consent"}'::jsonb and (select count(*) from public.attempts) + (select count(*) from public.summaries) = 0,
  'after "delete my data" nothing more is accepted, from any device, until the person agrees again');
select pg_temp.check((public.sync_reset('upsc', (public.sync_pull('upsc', 0)->>'epoch')::bigint)->>'reason') = 'consent', 'not a reset either');
select public.give_consent(null);
select pg_temp.check((public.sync_push('upsc', (public.sync_pull('upsc', 0)->>'epoch')::bigint, '{"attempts": [{"qid": "y", "t": 5}]}'::jsonb)->>'ok')::boolean
  and (select name from public.profiles where id = auth.uid()) = 'Asha', 'agreeing again lets progress through, and keeps the name');
reset role;
select pg_temp.check((select count(*) from public.attempts where user_id = '00000000-0000-4000-8000-00000000000b') = 1, 'deleting your data leaves other people''s alone');

select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
select public.delete_my_account();
reset role;
select pg_temp.check(not exists (select 1 from auth.users where id = '00000000-0000-4000-8000-00000000000a')
  and not exists (select 1 from public.profiles where id = '00000000-0000-4000-8000-00000000000a')
  and not exists (select 1 from public.invites where email = 'test-aspirant-a@example.invalid')
  and not exists (select 1 from public.attempts where user_id = '00000000-0000-4000-8000-00000000000a'),
  '"delete my account" removes the sign-in account, the profile, the invite and every record');
select pg_temp.check((select count(*) from public.profiles where email like 'test-%@example.invalid') = 6, 'and nobody else''s account');

do $$ begin raise notice 'ALL ACCESS CHECKS PASSED'; end $$;
rollback;
