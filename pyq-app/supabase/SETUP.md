# Recording every aspirant's progress: one-time setup

The app records progress in a Supabase project you own. Until the steps below are done the app works as before
(progress only on each device). About 20 minutes.

## 1. Create the project

1. Sign up at supabase.com and create a **New project**: name `prelims-pyq`, region **South Asia (Mumbai)**,
   a strong database password that you keep to yourself.
2. **Project Settings → API** (or **Connect**): copy the **Project URL** and the **anon / publishable** key.
   These two go into `src/lib/cloud/config.ts` (or send them to whoever builds the app). The anon key is meant to
   be public. Never put the **service_role / secret** key in the app or send it to anyone.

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
4. **Authentication → URL Configuration**: Site URL = your app's address, e.g.
   `https://upsc-prelims-pyq-fawn.vercel.app`.

## 3. Create the database

1. **SQL Editor → New query**: paste all of `supabase/schema.sql` → **Run**. (Safe to run again after updates.)
2. New query: paste all of `supabase/access-test.sql` → **Run**. It tries every access rule with four temporary
   people and removes them again. The output must end with **ALL ACCESS CHECKS PASSED**.
3. Make yourself the owner, **before** you first sign in (use your own email):

   ```sql
   insert into public.invites (email, role) values ('your-email@example.com', 'owner');
   ```

   If you already signed in, use this instead:

   ```sql
   update public.profiles set role = 'owner', approved = true where email = 'your-email@example.com';
   ```

## 4. Use it

- Rebuild and deploy the app with the URL and key in `src/lib/cloud/config.ts`.
- Sign in on **Me → Account and sync** with your email; agree to the notice; **Mentor dashboard** appears.
- **People → Invite by email**: add each aspirant's email (they are approved the moment they sign in) and
  each mentor's (as Mentor; only you can). People who sign in uninvited wait under **Waiting for approval**.
- Aspirants sign in on **Me** on each device. Their progress syncs by itself from then on.

Sign-in works on the website (and the installed app). It may also work in the double-clicked file on the
laptop; if it does not, use the website there too.

## What each person can see (enforced by the database, tested by access-test.sql)

| | own progress | other aspirants' progress | notes | approve / invite aspirants | roles, invite mentors |
|---|---|---|---|---|---|
| Aspirant | yes | no | own only | no | no |
| Mentor | yes | yes | no | yes | no |
| Owner | yes | yes | yes | yes | yes |

To remove a person completely: **Authentication → Users** → delete the user (their progress goes with them).
