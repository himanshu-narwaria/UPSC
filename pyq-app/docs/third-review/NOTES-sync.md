NOTES from the "sync" stream of the third-review fixes (5 December 2026)
========================================================================
Text below is ready to paste into README.md. Nothing here has been deployed, and no real Supabase project
exists: everything was tested against a real Postgres inside the tests (PGlite), a pretend server in the
browser, and a pretend Supabase that answers the app's requests. What that leaves untested is listed in
`supabase/SETUP.md` ("What has not been tested against the real service") and at the end of this file.


FOR README.md: replace the section on sign-in / recording progress with this
============================================================================

### Signing in and recording progress (optional; off until set up)

The app can keep each aspirant's progress on a server (Supabase), so that it is the same on phone and laptop
and mentors can follow it. It is off until someone does the one-time setup in `supabase/SETUP.md`; until then
the app works as always, with progress only on the device.

How it behaves:

- **Sign in** on Me → Account and sync with an emailed 6-digit code. Signing in is offered on the website and
  the installed app, not in the double-clicked file (browsers share one storage between all local files, so
  a sign-in kept there could be read by any other downloaded page). The file only says where the website is.
- **Nothing is recorded before two things:** the person has read and agreed to the notice (what is recorded,
  who sees it, who is responsible, how long it is kept, how to withdraw, where to complain), and a mentor has
  approved them. Invited emails are approved the moment they sign in. Someone who signs in uninvited is told
  they are waiting; until approved their progress stays on their own device only. The database enforces
  both; the app cannot be talked round.
- **Progress is saved on the device first**, exactly as before, and sent about 15 seconds after each change,
  when the app is hidden, when the connection returns, and every few minutes.
- **Sign out** asks what should happen to the progress on the device. "Keep it here" is for your own device.
  "Remove it (shared device)" removes it only after checking that every record is on the server; otherwise
  nothing is removed, you stay signed in, and the app says how many records are missing and offers a backup.
  Removing also removes the Undo copy and any half-done set, and every other open tab starts afresh.
- **A second person on the same device** is told the device holds someone else's progress (and how much of
  it was never sent) before anything is mixed.
- **Delete my data from the server** removes every record and switches recording off on all the person's
  devices until they agree again; no device is emptied by it. **Delete my account** also removes the name,
  email, invite and sign-in account.
- **"Delete all my progress" while signed in** also clears the server copy and, at their next sync, the
  person's other devices (the confirmation says so). Done while signed out, it stays on that device: signing
  in again brings the server's copy back.
- **Mentors** see approved aspirants' answers, scores and reported errors, never notes; **the owner** also
  sees notes, changes roles and invites mentors. Mentors and the owner can use the app themselves; their own
  records are theirs alone.

For whoever maintains it:

- Rules live in `supabase/schema.sql` (every write goes through the functions at its end) and are checked by
  `supabase/access-test.sql`, which also runs inside the tests.
- `npx vitest run` covers the sync rules against an in-memory server. The same scenarios, the schema and the
  access test run in a real Postgres with:
  `npm install --no-save @electric-sql/pglite` then
  `npx vitest run --config supabase/tests/vitest.config.mjs`.
- `node scripts/cloud-check.mjs` (the whole story once) and `node scripts/r3-sync-check.mjs` (the situations
  the third review broke it with) drive Chrome. They build their own copies of the app with a pretend server
  in them (into `pipeline/work/tmp/r3-sync/`, ignored by git); `r3-sync-check` also looks at `dist/`, so run
  `npm run build` first. Neither needs dist to be served.
- The pretend ("demo") server is compiled only into a build made with `--mode demo`. The normal build does
  not contain it, and the `pyq-cloud-demo` flag does nothing there.
- Supabase's client code is not in the app's script. It is the file `public/vendor/supabase.js`, loaded the
  first time someone signs in (or when the app opens on a device that is signed in). After changing the
  version of `@supabase/supabase-js`, run `node scripts/r3-sync-vendor.mjs`; a unit test fails until you do.
- Server settings can be written in `src/lib/cloud/config.ts` or given as build variables
  (`VITE_PYQ_SUPABASE_URL`, `VITE_PYQ_SUPABASE_ANON_KEY`, `VITE_PYQ_TURNSTILE_SITE_KEY`, `VITE_PYQ_SITE_URL`).
  `PRIVACY` in the same file (who is responsible, contact, how long records are kept) is shown in the notice
  and must be filled in before anyone is invited.


WHAT CHANGED, FOR THE PERSON MERGING
====================================

This branch already contains `r3-data`, `r3-a11y` and `r3-phone` (merged one at a time; the only conflict
was two import lines in `src/pages/Me.tsx`). After that merge everything in "Verified" below was run again.

Decisions taken where the work order left a choice (each is the option that cannot lose or expose data):

1. Unapproved people: **not accepted at all** (rather than accepted and hidden). The server stores nothing
   for them; the app says so and will not let them "sign out and remove" the only copy.
2. After "delete my data", and after any fresh sign-in, a device **joins** its copy with the server's instead
   of one replacing the other. So a reset pressed while signed out is not sent on, and nothing is emptied.
3. Two devices that both reset between syncs are **joined** (before: the later clock won and the other
   device's work since its reset was discarded).
4. "Sign out and remove" with unsent records: **refused**; "remove anyway" appears only after a backup has
   been downloaded in that same panel, behind a second confirmation.
5. Mentors read **approved aspirants only**, not each other's or the owner's own practice.
6. Deleting an account keeps the device linked to that email: the same email signing up again takes the
   local progress along; anyone else gets the "another account" prompt.
7. A pull answer that is not a pull (empty body, older database) is an **error**, never "an empty server".

Edits outside my lane (all small):

- `src/pages/Me.tsx` (shared): one import and two lines, so the "Delete all my progress" confirmation says
  the server and other devices are cleared too when signed in.
- `public/vendor/supabase.js`: new file (218 kB, a copy of the installed package's browser build).
- `src/lib/store.ts`, `src/lib/optionStore.ts`: only `clearDevice` (now async, takes an optional check, gives
  the emptied copy a new epoch, removes the Undo copy through `forgetUndoCopy()`).
- No change to `package.json`: PGlite is deliberately not a dependency (install it with `--no-save` to run
  the database tests). Consider adding it as a devDependency so they run for everyone.

Things to know:

- `scripts/cloud-check.mjs` no longer opens `dist/index.html` by file:// (no sign-in is offered there). It and
  `r3-sync-check.mjs` share `scripts/r3-sync-lib.mjs`, which uses Today's "Start today's set" button, the
  `.mission`, `.q-card`, `.option`, `.conf-sure`, `.answer-panel` selectors and the "Delete all my progress"
  button. If the `learning` stream renames any of these, the two scripts need the same rename in that one file.
- With the human check (Turnstile) on, the Content-Security-Policy in `vercel.json` needs two additions
  (SETUP.md, step 2). That line has not been tried on a hosted site.
- Other open tabs now reload when someone signs in or out, removes progress, or gives or withdraws consent
  in one tab. Answers are saved before that; a note being typed in the other tab is lost.
- The database schema changed shape (new column `profiles.data_gen`, `sync_reset` returns the new epoch, new
  functions `give_consent`, `delete_my_account`, no direct writes). `schema.sql` upgrades an older copy when
  run again (tried on the baseline schema), but app and database must be updated together.

Known gaps, not fixed here:

- When another device of the same person resets, this device takes the server's copy and its own unsent
  answers go with no Undo copy (`adoptSynced('replace')` in store.ts, owned by `data`). That is the rule as
  designed; an Undo copy there would make it forgiving.
- The "another account" prompt counts unsent records from this device's memory. If that person deleted
  their server data from another device since, the count says 0; the prompt therefore always offers a backup.
- One approved person with a hand-made client can still store up to about 50 MB (the per-person cap).
- Nothing deletes records on a date by itself. If `PRIVACY.keptFor` names a
  date, deleting on that date is manual.


VERIFIED (in this worktree, after merging the three other streams)
==================================================================

- `npx tsc --noEmit`: clean. `npx vitest run`: all pass. `npm run build`: one classic script, 583 kB (the
  baseline was 818 kB with Supabase inside it).
- `npx vitest run --config supabase/tests/vitest.config.mjs` (PGlite): 25 pass. This runs `schema.sql` three
  times over itself, `access-test.sql` (about 100 checks, each asserting the error code and message), six
  deliberately opened holes that the access test must catch, and 12 sync scenarios against the real SQL
  functions (the same 12 run against the in-memory server in `npx vitest run`).
- `node scripts/cloud-check.mjs`, `node scripts/r3-sync-check.mjs`: all pass. So do `r3-data-check`,
  `regress`, `open-check`, `statements-check`, `insights-check`, `fixes-check`, `plan-check`,
  `friction-check`, `options-check`, `offline-check`, `concepts-check` (see the report for the rest).

NOT TESTED AGAINST A REAL SUPABASE PROJECT
==========================================

- The emailed code, the stored sign-in and its renewal, sign-out (the client library was driven against
  canned answers only; one case, offline with a sign-in older than an hour, was probed against the real
  library by a reviewer and is handled by removing the stored sign-in ourselves).
- `access-test.sql` in Supabase's SQL editor; `delete_my_account` on the real `auth.users`.
- The human check with real keys, and the policy line it needs in `vercel.json`.
- Two requests from one person at the same instant (a per-person lock is in the functions; PGlite has one
  connection, so it could only be checked that the lock is taken before any row is touched).
- Load: many people, large histories.

FOUND WHILE RE-RUNNING THE OTHER STREAMS' SUITES ON THE MERGED CODE (not mine to fix)
====================================================================================

- `node scripts/r3-phone-check.mjs`: 1 check fails after the merge, from two other streams meeting.
  `src/styles/r3-a11y.css` (lines 117-123) sets `.options-badge { color: color-mix(...) }` for the dark
  theme with no plain colour before it, which the phone stream's "older phones" check requires. One plain
  `color:` line before each of the two fixes it.
- The same suite's "index.html is written with the same line endings on every machine" failed on a fresh
  merge checkout on this Windows machine: git (core.autocrlf=true) wrote `index.html` with CRLF, and the
  build copies that into `dist/index.html`. Converting the working file to LF made the check pass (no
  change for git). A `.gitattributes` line (`index.html text eol=lf`) would make every checkout the same;
  the Content-Security-Policy hashes in `vercel.json` depend on those bytes.
- Everything else passed on the merged code: `r3-data-check`, `r3-a11y-check`, `regress`, `open-check`,
  `statements-check`, `insights-check`, `fixes-check`, `plan-check`, `friction-check`, `options-check`,
  `offline-check`, `concepts-check`, `smoke.mjs` (against `vite preview` on port 4273, since stopped).

ONE GUARD WITHOUT A FAILING-BEFORE TEST
=======================================

`account.ts` refuses to sync from a tab whose link to the account is no longer the stored one (a tab that
missed the news that the device was emptied and linked again). `r3-sync-check` block 3e sets that situation
up, but it also passes with the guard taken out: the other defences (the tab store re-reading storage, the
sign-in mark) already stop it there. The guard is kept as a second line; it is not proven by a test.
