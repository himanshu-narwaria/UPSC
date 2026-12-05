# Recording every aspirant's progress: one-time setup

The app records progress in a Supabase project you own. Until the steps below are done the app works as before
(progress only on each device). About 30 minutes.

**Not yet tried on a real Supabase project.** The database rules, the sync and the screens were tested against a
real Postgres running inside the tests, a pretend server in the browser, and a pretend Supabase that answers the
app's requests. What that cannot show is listed at the end. Go through "First run on the real project" below
before inviting anyone.

## 1. Create the project

1. Sign up at supabase.com and create a **New project**: name `prelims-pyq`, region **South Asia (Mumbai)**,
   a strong database password that you keep to yourself.
2. **Project Settings → API** (or **Connect**): copy the **Project URL** and the **anon / publishable** key.
   These two go into `src/lib/cloud/config.ts` (or send them to whoever builds the app). The anon key is meant to
   be public. Never put the **service_role / secret** key in the app or send it to anyone.
3. **Allow the app to reach your project.** The hosted app only connects to addresses listed in
   `vercel.json`. Open `vercel.json`, find the line that starts `"value": "default-src 'self'` and, in it,
   replace `https://YOUR-PROJECT.supabase.co` with your Project URL (the same one you put in
   `src/lib/cloud/config.ts`, for example `https://abcdefghijkl.supabase.co`). Leave everything else on
   that line as it is. If you skip this, sign-in and sync fail on the hosted site with a "Refused to
   connect" error in the browser console.

## 2. Email for sign-in codes

Supabase's own email only reaches the project's team members, about 2 an hour, so aspirants need your own sender.
A free [Brevo](https://www.brevo.com) account (300 emails a day) is enough:

1. In Brevo: **Senders** → add and verify your email address. **SMTP & API** → create an **SMTP key**.
2. In Supabase: **Authentication → Emails → SMTP settings** → enable custom SMTP:
   host `smtp-relay.brevo.com`, port `587`, username = your Brevo login, password = the SMTP key,
   sender email = the address you verified, sender name `Prelims PYQ`.
3. **Authentication → Emails → Templates**: in both **Magic link** and **Confirm signup**, set the subject to
   `Your Prelims PYQ sign-in code` and replace the body with the contents of `supabase/email-template.html`
   (it shows the 6-digit code, `{{ .Token }}`, instead of a link).
4. **Authentication → URL Configuration**: Site URL = your app's address.

### Stop the form being used to send email in bulk

Anyone who finds the app can type any address into "Email me a code", and each one costs one of your 300 emails
a day. Two settings keep that in check (menu names in Supabase move now and then; look under **Authentication**):

1. **Authentication → Rate Limits**: keep "emails sent per hour" low (30 is plenty for a small group).
2. A human check before each code (Cloudflare Turnstile, free):
   - In Cloudflare → **Turnstile** → add a widget for your app's domain. You get a **site key** and a **secret key**.
   - In Supabase → **Authentication → Attack Protection** → turn on **CAPTCHA protection**, choose
     **Turnstile**, paste the **secret key**.
   - In `src/lib/cloud/config.ts` set `turnstileSiteKey` to the **site key**.
   - In `vercel.json`, on the same `default-src 'self'` line as in step 1: after `script-src 'self'` add
     ` https://challenges.cloudflare.com`, and before `manifest-src` add
     `frame-src https://challenges.cloudflare.com; `. Without this the hosted site refuses to load the check
     and nobody can ask for a code. (This line has not been tried on the hosted site; test sign-in right
     after deploying, and take the two additions out again if the check does not appear.)
   - Rebuild and deploy.
   Do these together: once Supabase asks for the check, an app without the site key cannot sign anyone in.

## 3. Create the database

1. **SQL Editor → New query**: paste all of `supabase/schema.sql` → **Run**. (Safe to run again after updates.)
2. New query: paste all of `supabase/access-test.sql` → **Run**. It tries every access rule as seven temporary
   people and removes them again. The output must end with **ALL ACCESS CHECKS PASSED** (after about 100 lines
   starting `ok:`). If it stops with **ACCESS CHECK FAILED**, do not go on: the message says which rule is not
   in force. You can run it again at any time, also once people are using the app.
3. Make yourself the owner, **before** you first sign in (use your own email, in small letters):

   ```sql
   insert into public.invites (email, role) values ('your-email@example.com', 'owner');
   ```

   If you already signed in, use this instead:

   ```sql
   update public.profiles set role = 'owner', approved = true where email = 'your-email@example.com';
   ```

## 4. Say who is responsible for the data

In `src/lib/cloud/config.ts`, fill in `PRIVACY`: who runs the course (`responsible`), an email address for
questions about the data (`contact`), and how long records are kept (`keptFor`, for example
`until 3 months after the Prelims 2027 result`). Every aspirant reads these in the notice before anything is
recorded; India's data protection law (DPDP Act, 2023) expects them to be there. Also set `siteUrl` to the app's
address. If you write a date in `keptFor`, deleting the records on that date is your job (step 6): nothing
deletes them by itself.

## 5. Use it

- Rebuild and deploy the app with the values in `src/lib/cloud/config.ts`.
- Sign in on **Me → Account and sync** with your email; agree to the notice; **Mentor dashboard** appears.
- **People → Invite by email**: add each aspirant's email (they are approved the moment they sign in) and
  each mentor's (as Mentor; only you can).
- Aspirants sign in on **Me** on each device and agree to the notice. Their progress syncs by itself from then on.
- Someone who signs in **without an invite** waits under **People → Waiting for approval** once they have agreed
  to the notice. Until a mentor approves them **nothing of theirs is recorded on the server**: their progress
  stays on their own device, and the app tells them so. Approve only people you know.

Signing in works on the website (and the installed app), not in the double-clicked file: there the app only
says where the website is.

## 6. What each person can see and do (enforced by the database, tested by access-test.sql)

| | own progress | approved aspirants' progress | notes | approve aspirants, invite aspirants | roles, invite mentors |
|---|---|---|---|---|---|
| Aspirant | yes | no | own only | no | no |
| Mentor | yes | yes | no | yes | no |
| Owner | yes | yes | yes | yes | yes |

- Nothing is stored for a person until they have agreed to the notice **and** been approved.
- A mentor sees invites for aspirants only (not the mentors' and owner's addresses), cannot change anyone's
  name, dates or role, and cannot un-approve the owner.
- Nobody writes rows directly: every change goes through the database's own functions, which also refuse
  oversized requests (more than 5,000 records at once, a note over 20,000 characters, and so on).

**An aspirant can leave on their own**, on **Me → Account and sync → Delete my data or my account**:
- *Delete my data from the server* removes every record and switches recording off on all their devices until
  they agree again. Their name and email stay.
- *Delete my account* removes the sign-in account, name, email, invite and every record.

**You can remove someone**: **Authentication → Users** → delete the user (their records go with them). To take
someone out of the group without deleting anything, run
`update public.profiles set approved = false where email = '…';` in the SQL editor: mentors stop seeing their
records and nothing new is accepted.

## First run on the real project

Do these once, with two email addresses of your own, before inviting anyone:

1. `access-test.sql` ends with **ALL ACCESS CHECKS PASSED** (step 3).
2. Sign in as the owner on the website: the code arrives by email, the notice shows, and after agreeing the
   card says **Synced**.
3. Sign in with a second, uninvited address in another browser: the card says **waiting for a mentor to
   approve**. In Supabase → Table Editor, `attempts` has no rows for that person. Approve them on the People
   tab; their card then says **Synced** and rows appear.
4. As that second person: **Delete my data from the server**, then **Delete my account**. After the second, the
   user is gone from **Authentication → Users**.
5. Open the downloaded app (`Open Prelims PYQ.html`): Me shows no sign-in form, only where the website is.

## For whoever maintains the code

- Tests that need no Supabase project, from `pyq-app/`:
  - `npx vitest run` (sync rules against an in-memory server);
  - `npm install --no-save @electric-sql/pglite` then `npx vitest run --config supabase/tests/vitest.config.mjs`
    (the same sync scenarios, `schema.sql` and `access-test.sql`, in a real Postgres inside the test);
  - `node scripts/cloud-check.mjs` and `node scripts/r3-sync-check.mjs` (the screens, in Chrome).
- After changing the version of `@supabase/supabase-js`: `node scripts/r3-sync-vendor.mjs` (the app loads
  Supabase's code from `public/vendor/supabase.js` only when someone signs in; a unit test fails while that
  copy and the installed package differ).
- The hosted site's Content-Security-Policy (`vercel.json`) lets scripts come only from the site itself.
  Supabase's code is therefore a file of the app (`vendor/supabase.js`), never a CDN. The app talks to
  Supabase with ordinary https requests, which `connect-src` covers; if Realtime is ever used, add
  `wss://YOUR-PROJECT.supabase.co` there as well.
- The size limits live in two places that a unit test keeps equal: `src/lib/cloud/limits.ts` and `sync_push`
  in `schema.sql`.

## What has not been tested against the real service

- Supabase's sign-in itself: the emailed code, the session kept on the device and its renewal, sign-out.
- `access-test.sql` in Supabase's SQL editor (it passes in plain Postgres with a stand-in for Supabase's
  `auth` schema; the real `auth.users` table has more columns).
- `delete_my_account` deleting from the real `auth.users` (it needs the rights the `postgres` role normally
  has there).
- The human check with real Cloudflare and Supabase keys.
- Two devices syncing at the very same moment (the tests run one request at a time).
- How it behaves with many people and large histories.
