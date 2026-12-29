# Working on this project

A UPSC Civil Services Prelims study app (`pyq-app/`) built over every GS Paper 1 and CSAT question from 2016 to
2026 (1,980, transcribed from the official scans in `UPSC-Prelims-PYQ/`), with answers, explanations, repeated
concepts, AI-written "From the options" practice questions, mock papers for 2027-2029, and optional sign-in that
records every aspirant's progress for mentors. It is used daily by a study group. `pyq-app/README.md` is the full
reference: read the section you need before changing anything.

## Who you are working for

- The owner runs the study group. Write to them in plain, short English: what changed, what they will see, which
  file to double-click or which link to open. No jargon, no commands for them to run unless they ask.
- They decide; you recommend. Ask only when a choice is genuinely theirs (who sees data, what goes live);
  otherwise pick the sensible default and say so in one line.
- Say plainly what was checked and what was not. Never claim something works on a real phone, a real Supabase
  project or the live site unless you tried it there.

## Rules that are never broken

1. **A wrong fact is worse than no question.** Answer keys come from UPSC (official or provisional) and say so.
   Anything AI-written (explanations, option questions, mock papers) is labelled as such in the app, written by
   one agent and answered blind and fact-checked by a different one; a disagreement is never shipped. Do not
   promise "100% accurate" predictions: the measured backtest is the only claim mock papers may carry.
2. **The app must open by double-click** (`pyq-app/Open Prelims PYQ.html`, no server). Keep the build a classic
   IIFE script, data loaded by `<script>` tags, no `fetch` of local files, no `crossorigin`. After any code or
   data change: `npm run build` in `pyq-app`, then the checks below.
3. **A push to `main` puts the app live** (Vercel deploys every push). Commit and push only when asked, and ask
   again each time: approval for one push is not approval for the next. "Push to github" has meant: push the
   working branch and fast-forward `main`.
4. **The repository is public.** No secrets, no Supabase `service_role` key, no personal emails or local
   folder paths in committed files. The Supabase anon key may go in `src/lib/cloud/config.ts` (it is public by
   design; access is enforced by row-level security in `supabase/schema.sql`).
5. **"From the options" stays separate** from the UPSC questions: its own data file, store and screens; it never
   counts in UPSC coverage, accuracy, streak, revision or mocks.
6. **Never change `UPSC-Prelims-PYQ/`.** Change UPSC question data only through `pyq-app/data/` and the
   pipeline, then rebuild the bank.
7. **This machine is shared with other Claude sessions.** Never stop a process by name or CPU use: only ones
   started by this session. Do not use Git Bash `timeout`. Bare `python` is a Store stub: use
   `pyq-app/pipeline/.venv/Scripts/python`. Background `vite` servers outlive their task: stop them by the
   process listening on the port, and only if you started it.
8. **New dependencies:** pin an exact version released at least two weeks ago.

## Design

White background, Lexend for headings, Atkinson Hyperlegible Next for text (self-hosted), plain English, light
and dark themes, works at phone width with no sideways scroll. Colour means something (a hue per subject, three
heat levels for "how often asked", green and red only for right and wrong). When asked to make something more
engaging: cards and heat, active recall and instant feedback, visible progress, "continue where you stopped".
Every screen has one `<h1>`; see "Notes for changing the code" in the README (a11y helpers, `ScrollArea`,
`color-mix()` fallbacks in `src/styles/r3-*.css`).

## Where things are

- `pyq-app/src/`: the app (React + TypeScript + Vite). `lib/store.ts` and `lib/optionStore.ts` (progress, on
  `lib/tabStore.ts`), `lib/cloud/` (sign-in and sync), `pages/`, `components/`, `styles.css` and `styles/*.css`.
- `pyq-app/start/`: the website's start page (choose Prelims PYQ, Economy or Polity) and what puts the website together;
  `start/subjects/` holds built copies of Economy and Polity: never edit them, see "The website" in the README.
- `pyq-app/data/`: source data (papers, answers, classification, explanations, statements, concepts,
  option-questions). `public/data/bank.js` and `options-bank.js` are built from it.
- `pyq-app/pipeline/`: Python build steps and the `*-SPEC.md` rules each data stage follows.
- `pyq-app/supabase/`: database schema, access test, setup steps. `vercel.json`: hosting headers (strict CSP).
- `pyq-app/Mock papers/` and `public/mock-papers/`: the 2027-2029 mock papers.
- Root `*-PROMPT.md` files: the briefs that started each big piece of work.
- `pyq-app/docs/`: review notes (third review, UX review). Read them before changing store, sync, service
  worker, plan or UI code.

## Checking your work

Run from `pyq-app/`. Always: `npm run site` (it builds the app first), `npm test`, `node scripts/open-check.mjs`. Then what fits the change:

| You changed | Also run |
|---|---|
| any screen or style | `ux-check`, `r3-a11y-check`, `friction-check`, `r3-phone-check` |
| progress, store, backup | `regress`, `r3-data-check`, `smoke` (needs `npx vite preview --port 4173`) |
| sign-in, sync, mentor pages | `cloud-check`, `r3-sync-check` |
| From the options | `options-check`, `r3-content-check`, `r3-learning-check` |
| mock papers | `mock-build`, `mock-check` (and `--site`) |
| Quick solve cards or card screen | `pipeline/quick_check.py <year>-gs <year>-csat`, `quick-check` |
| service worker, loading | `offline-check`, `r3-phone-check` |
| start page, Economy or Polity | `node start/check.mjs` (and with the live address after a push) |

(`node scripts/<name>.mjs`.) Look at the screenshots the checks save before calling UI work done. Browser
scripts must answer the app's `window.confirm` prompts. `r3-data-check`'s three-tabs test can fail under load;
rerun it alone before treating it as a failure.

## Big data jobs with agents (option questions, mock papers, reviews)

Follow the stage's `pipeline/*-SPEC.md`. What experience added:
- One writer and one separate checker per subject group; the checker answers blind first, then checks facts.
  Make blind files only after the writer has finished. Save each writer's self-reported doubts to a file and
  point the checker at it after its blind pass.
- Give each agent its own working sub-folder (they overwrite each other in a shared one), and tell them to save
  every 10 or so items.
- State answer-pattern targets up front (shape and count of true statements, "None" sometimes right, the key
  not the longest option); writers drift to a guessable pattern otherwise.
- Many official sites (pib.gov.in and others) refuse the fetch tool: open them with curl and a browser
  User-Agent. The shared web-search quota runs out with six or more agents at once.
- Long CSAT passages trip the content filter: store them as image crops (see `EXTRACTION-SPEC.md`).
- Agents can stop on a usage limit: their saved files survive; resume or start a fresh agent from them.
- Before a large run, tell the owner roughly how many agents and how long.

## Open items (as of December 2026; check before relying on them)

- From the options: 2026 back to 2018 done (2023 back to 2018 also went through the critic stage); 2017 and 2016 to do.
  2020 (324 questions), 2019 (318) and 2018 (320) were pushed on 24 Dec 2026. All three had a second blind pass over
  every question a checker had been told about beforehand; samples: `pyq-app/docs/from-the-options/SAMPLES-<year>.md`.
  Text that later law or rules overtook: 16 texts corrected 24 Dec 2026 (`pyq-app/docs/corrections/2026-12-24.md`; tool
  `pipeline/explain_fix_batch.py <batch>`); what to watch next: `pyq-app/pipeline/work/option-questions/followups.md`.
  A year of about 285 questions used up a week's Fable limit with writers, critics and checkers all on Fable.
- Quick solve (the fastest sound route to the answer, for all 1,980 UPSC questions; brief `QUICK-SOLVE-PROMPT.md`,
  rules `pipeline/QUICK-SOLVE-SPEC.md`): 2026 back to 2023 done 10 Dec 2026 (179 + 180 + 177 + 178 cards, in
  the app, pushed and live 10 Dec 2026 as d83c07b). 2022 and 2021 done 10 Dec 2026 (176 + 178 cards), and 2020, 2019, 2018
  (178 + 179 + 178), and 2017, 2016 (179 + 180): every year done, 1,962 cards, all in the app, 2022 back to 2016
  pushed and live 10 Dec 2026 as 28ef0b0. 2018-csat-080's explanation was rewritten to the official key. The four 2027 mock papers also have cards (360, 10 Dec 2026, live as 90ea8a9;
  `data/mock-papers/quick-solve/`); 2028 and 2029 mocks have none. Owner review: `pyq-app/docs/quick-solve/PILOT-2025-SAMPLES.md` and `SAMPLES-<year>.md`.
  Writers on Opus (see the spec). The moves page and accuracy by move on Me come after three years. Errors found
  in existing explanations are listed in `pipeline/work/quick-solve/<year>/report.json` (`explanationErrors`),
  were fixed 18 Dec 2026 with every "(check this)" (61 explanations, Fable fixer + blind Fable checker;
  `pipeline/explain_fix.py`, work in `pipeline/work/explain-fix/`), pushed 18 Dec 2026. When UPSC's final 2026 key comes, redo any 2026 card whose answer changed (spec, "When a key
  changes").
  `scripts/smoke.mjs` expects a mock score in the result's big number, which the UX review replaced with "Too
  short to measure" for a 5-answer mock: the check is out of date, the scoring is right.
- Sign-in and recording progress: built and tested against a stand-in server; not yet connected to a real
  Supabase project (`vercel.json` still has the `YOUR-PROJECT.supabase.co` placeholder). Steps:
  `supabase/SETUP.md`.
- 2026 answers use UPSC's provisional key; replace with the final key once UPSC publishes it.
- Mock papers: refresh the 2027 paper's current-affairs questions around April 2027.
- Never tested on a real phone, Safari, Firefox or a screen reader: Chrome only.
