Notes from the "phone" stream (third-review fixes, 5 December 2026): loading, offline use and hosting.
Text below is ready to paste into README.md and supabase/SETUP.md. Nothing here has been deployed.


FOR README.md
=============

How the app loads (new section, or fold into "Opening the app")
---------------------------------------------------------------

- `index.html` carries its own loading screen (app name, "Loading the question bank…", light and dark), so
  something shows the moment the page arrives. If a file fails to download the same screen says so, with
  wording for where the app is running (hosted site, the laptop's Wi-Fi address, or a folder) and a
  "Try again" button. The few rules and the small script for this are inline in `index.html`.
- The question bank comes in two scripts. `data/bank.js` (2.0 MB, about 390 KB compressed) has everything
  needed to choose, show and mark questions and is loaded before the app. `data/bank-more.js` (2.0 MB, about
  720 KB compressed) has the reading that only matters after answering: explanations, the reason for each
  statement, each repeated concept's two notes and each theme's summary. The app fetches it as soon as its
  first screen is up and puts the text onto the same question objects (`src/lib/bankMore.ts`). Until it
  arrives, the places that show that text say "Loading explanations…" (`src/components/MorePending.tsx`); if it
  cannot be fetched the app retries three times by itself, then offers "Try again".
- `public/data/bank.json` is still the whole bank in one file. Tests and the pipeline scripts read it; the
  build does not ship it.
- The styles are now a file of their own (`dist/assets/style-….css`) instead of being inside the app script.
  `dist/index.html` is still one classic app script plus `data/bank.js`, and still opens by double-click.

Rebuilding the data (replace the sentence about what build_bank.py writes)
-------------------------------------------------------------------------

`pipeline/build_bank.py` writes `public/data/bank.json` (everything), `public/data/bank.js` (the first part)
and `public/data/bank-more.js` (the rest). Commit all three. `src/lib/bankMore.test.ts` fails if the two
scripts do not add up to `bank.json` exactly, so a stale pair cannot be shipped by accident.

Offline use (replace the paragraph on the service worker)
---------------------------------------------------------

On the hosted site a service worker keeps the app and the question banks on the device. One build is one
cache: the build stamps `sw.js` with a version (a hash of every app and bank file) and the list of files, and
installing downloads that whole list. From then on the page, the app and the banks always come from that
one cache, never from the network, so they are always from the same build and the app opens at once on a
weak or hanging connection. After a new deploy the browser notices that `sw.js` changed, downloads the new
build in the background and switches to it; the app that is already open carries on, and the next time it
is opened it is the new build. So a deploy reaches each device on the second open after it, not the first.

Scanned pages and figures are kept as they are opened, in a cache named after a hash of the scans alone. It
survives app updates. When a scan is changed, the scans a device had kept are checked with the server one
by one: unchanged ones cost a short "not modified" answer, changed ones are downloaded again.

Checks: `node scripts/offline-check.mjs` and `node scripts/r3-phone-check.mjs` (after `npm run build`).

Hosting on Vercel (new section)
-------------------------------

`vercel.json` sets:
- caching: `/assets/*` (hashed names) for a year, immutable; `/data/*` and `sw.js` checked with the server
  on every use; `/pages/*` and `/figures/*` for a day, then refreshed in the background for up to a week.
- security headers on every response: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
  `X-Frame-Options: DENY`, and a Content-Security-Policy (only this site's own scripts, styles, images and
  fonts; no framing by other sites; connections only to this site and the Supabase project).

The policy allows the one inline `<script>` and `<style>` of `index.html` by their sha256 hashes. If you
edit either of them, `npm run build` stops and prints the new value: paste it over the old one in the
`Content-Security-Policy` line of `vercel.json` and build again. (Vercel runs the same build, so a mismatch
stops the deploy instead of putting up a site whose loading screen is broken.)
`node scripts/r3-phone-check.mjs` serves `dist/` with exactly these headers and walks the app under them.

The policy only allows scripts from the site itself. Anything loaded from another address (a CDN copy of a
library, an analytics script) will be refused unless that address is added to `script-src`.

Using the app on a phone from the laptop ("Use on phone.bat")
------------------------------------------------------------

The .bat now rebuilds the app every time before serving it, and serves on port 4173 only (it stops with a
message if that port is taken, rather than silently moving to another port). It prints two limits of this
route, which come from the address being plain http:
1. No offline use and no "installed" app: it works only while the window is open and the phone is on the
   same Wi-Fi.
2. The phone keeps answers under the laptop's address. If that address changes (another Wi-Fi, or the
   router hands out a new number) the phone opens an empty app; the answers are still stored under the old
   address. Export from the Me tab every few days; Import brings the answers back.

iPhone and iPad
---------------

Safari clears the saved data of a site that has not been opened for 7 days unless the site was added to the
Home Screen. On an iPhone or iPad in Safari, the Me tab's backup section now says so and asks to add the app
to the Home Screen. Devices that already run it from the Home Screen, and other devices, are not shown it.

Older phones
------------

Browsers from before 2023 (iOS 16.1 and earlier) do not know the CSS function `color-mix()`. There the
"Fairly sure" button was white text on no background, and subject rings, bars and edges vanished.
`src/styles/r3-phone.css` now gives a plain colour for each of the 18 places `color-mix()` is used, inside an
`@supports not (color: color-mix(...))` block. If you add a `color-mix()` anywhere, add its stand-in there:
`node scripts/r3-phone-check.mjs` fails until you do.

Scripts (add to the list)
-------------------------

`node scripts/r3-phone-check.mjs` (after `npm run build`): the loading screen in both themes, the bank
arriving in two parts (answer panel, search, statement drill, concepts), the "could not load" screens, the
service worker on a slow and on a hanging connection, a new build taking over, kept scans being refreshed,
the app walked under the Content-Security-Policy, install details, colours without `color-mix()`, and the
text of "Use on phone.bat". It serves `dist/` itself on a free port and closes it. Screenshots go to
`pipeline/work/tmp/r3-phone-check/`. `node scripts/r3-phone-check.mjs installed` runs only the sections
whose title contains that word.


FOR supabase/SETUP.md (that file belongs to the "sync" stream)
==============================================================

Add as a step after the one that fills in `src/lib/cloud/config.ts`:

    **Allow the app to reach your project.** The hosted app only connects to addresses listed in
    `vercel.json`. Open `vercel.json`, find the line that starts `"value": "default-src 'self'` and, in it,
    replace `https://YOUR-PROJECT.supabase.co` with your Project URL (the same one you put in
    `src/lib/cloud/config.ts`, for example `https://abcdefghijkl.supabase.co`). Leave everything else on
    that line as it is. If you skip this, sign-in and sync fail on the hosted site with a "Refused to
    connect" error in the browser console, while still working when the app is opened from the folder.

Notes for whoever wires this up:
- The app talks to Supabase with ordinary https requests (sign-in and the data API), which `connect-src`
  covers. If Realtime is ever used, add `wss://YOUR-PROJECT.supabase.co` to `connect-src` as well.
- `script-src` is `'self'` plus one hash: supabase-js must be served from this site (bundled, or as a file
  under `/assets`), not from a CDN.
- While `YOUR-PROJECT` is still in the policy the placeholder is harmless: nothing connects to it.


EDITS OUTSIDE MY LANE (all small; listed so the merge is easy to check)
=======================================================================

- `src/types.ts`: one optional field on `Bank` (`lean?: boolean`).
- `src/components/AnswerPanel.tsx` (a11y): one import and one line, `{!q.explanation && <MorePending />}`.
- `src/pages/Drill.tsx` (a11y): one import and one line under the statement's reason.
- `src/components/CountDrill.tsx` (a11y): one import and one line under the list of statements.
- `src/components/Concepts.tsx` (no owner): the two notes of a concept moved into a small `ConceptNotes`
  component that shows `MorePending` while they are on their way.
- `src/pages/Bank.tsx` (no owner): the search re-runs when explanations arrive (one hook, one dependency)
  and shows the "loading explanations" line above the results while a search is typed.
- `src/lib/filters.ts` (no owner): the search-text cache remembers which explanation it was made from, so
  an entry made before explanations arrived is rebuilt (three small changes in `textMatch`).
- `src/pages/Me.tsx` (shared): `bootTheme(t)` at the end of `chooseTheme` (browser bar colour follows the
  theme), and the iPhone advice paragraph in "Back up my progress".
- `scripts/offline-check.mjs`: `.css` added to its table of file types (the build now has a stylesheet file).
- `src/styles.css`: not touched.


THINGS THE PERSON MERGING SHOULD KNOW
=====================================

- `public/data/bank.js` is now the first part only, `public/data/bank-more.js` is new, and `bank.json` has a
  new `builtAt` (its content is otherwise identical to the baseline). If another branch changed bank data,
  do not hand-merge these one-line files: take either side, then run
  `pipeline/.venv/Scripts/python -I pipeline/build_bank.py --strict --no-pages` and commit the three files.
- If the merged `index.html` differs at all in its inline `<style>` or `<script>`, `npm run build` will stop
  and print the hashes to paste into `vercel.json`.
- `main.tsx` no longer draws a "Loading…" line or the failure message with React; both are the static
  screen in `index.html`, reached through `src/lib/boot.ts`. Other streams' additions to `main.tsx` (extra
  style imports and so on) merge above the `Root` component.
- `setUpOffline()` no longer adds the manifest and apple-touch-icon links (they are in `index.html`); it now
  only registers the service worker, after the explanations have arrived.
- The "sync" stream is making supabase-js load only when configured. If it does that with a script from
  another site, the Content-Security-Policy will refuse it (see above).
- Not checked on Vercel itself (nothing was deployed): whether Vercel also puts the `/assets/*` caching header
  on a "not found" answer. If it does, a browser that once asked for an asset that did not exist remembers
  that for a year. In normal use this cannot happen (a page only asks for the assets of its own build, and
  an installed app takes them from its kept copy), but after rolling a deployment back it is worth one look
  at the site in a private window.
- `pipeline/work/tmp/analysis-3/quality/` in this worktree (not committed, the folder is ignored) holds the
  reviewer's timing scripts as run for the before/after numbers: ports changed, `.css` added to the test
  server's file types, a column for when explanations arrive, and robust.mjs taught that a new build shows
  on the second open.
