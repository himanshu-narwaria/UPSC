# Prelims PYQ

A practice app for the UPSC Civil Services Prelims past papers from 2016 to 2026: GS Paper 1 and CSAT,
1,980 questions, transcribed from the official UPSC scans in `../UPSC-Prelims-PYQ/`.

## Using it

**On this laptop:** double-click **`Open Prelims PYQ.html`** in this folder. It opens in your
browser; no command and no server are needed. (Double-clicking `index.html` works too: it forwards
to the same place.)

**On your phone:** double-click **`Use on phone.bat`**, keep its window open, and on a phone that is
on the same Wi-Fi open the "Network" address it prints (for example `http://192.168.1.20:4173`).

**Recording everyone's progress** (optional): with a Supabase project set up as in `supabase/SETUP.md`,
aspirants sign in on *Me → Account and sync* with an emailed 6-digit code, agree to a short notice, and from
then on their progress syncs by itself and is the same on every device they sign in on. Mentors and the owner
get *Mentor dashboard*: every aspirant's progress, the whole group's weak topics, reported errors, and
people and invites. Aspirants see only their own; mentors see everyone's progress but not notes; only the
owner sees notes and changes roles (enforced in the database). Until it is set up nothing changes.

**On the hosted site** (if you have put it online): it can be installed like an app and works with no
connection. Open it once while connected, then choose "Add to Home screen" or "Install" in the browser's menu.
The app and every question are kept on the device; a scanned page is kept once you have opened it. *Me* shows
"Offline: ready" when this is set up. (The double-clicked file on the laptop is always offline anyway.)

**Your progress is stored in the browser, per address.** The laptop file, the phone address and
`localhost` each keep their own progress, as do different browsers. Pick one way of opening the app
on each device and stay with it. Clearing the browser's site data deletes it, so:

- *Me → Export progress* saves a backup file; Today reminds you if you haven't for a week.
- *Me → Import a backup* asks whether to **merge** the file into what is there (use this to combine
  phone and laptop: nothing on either side is lost) or **replace** it. Either can be undone, as can
  *Delete all my progress*, but only until you answer anything new or for a day, and it asks first:
  an Undo after that would throw away the work done since.
- Several tabs open at once are safe: each save first picks up what the other tabs saved.

**After changing code or data** the app must be rebuilt before the double-click version shows it
(needs Node.js, already installed on this machine):

```sh
npm install        # first time only
npm run build      # rebuilds dist/, which is what the two files above open (and what the hosted site serves)
```

`npm run dev` runs a live-reloading version at http://localhost:5173 for development.

## What is in it

- **Today**: a daily goal ring, day streak and exam countdown; one button starts **today's set**
  (revision that is due, then new questions from the topic where practice pays most). Revision comes
  first: all but 5 places at most, and when more than two days of it are waiting the set brings in only
  2 new questions and says how many days behind revision is, until it catches up. (Each new question
  costs about four or five revision answers over the following weeks; letting new questions run ahead
  left hundreds of mistakes waiting weeks in a 6-month simulation.) When nothing new is left, the whole
  set is revision. New questions: two thirds from the focus topic, one third mixed in from topics you
  have started. A topic counts as weak when your first-try accuracy there is well below your own
  average. In the **final 21 days** before the exam date there are no new questions: revision, then past
  mistakes not yet put right (confident ones first, newest papers first). Above the set, one line says
  where you stand (share tried, revision, when you last did CSAT, the next mock). Cards remind you when
  CSAT has been left for 4+ days (with a 12-minute CSAT block) and when the **next full mock** is due:
  papers kept for mocks first, oldest of them first, spread evenly to the exam (every 7–21 days; 14
  without an exam date). The GS/CSAT tab is remembered. **Continue**
  reopens the last set where you stopped, even after closing the tab; one-tap **My mistakes**.
- **Subjects**: each subject has its own colour and page. Topics are listed most-asked first, with a
  heat chip (how many times UPSC has asked it), a per-year mini chart, your right/wrong bar and a
  plain status (Not started, In progress, Needs work, Recovering, Strong: "Recovering" is a topic
  that needed work on first tries but whose questions are now mostly put right). Practice from a
  subject page ("All untried", a topic's "Practise") leaves out the papers kept for mocks, like
  today's set does. A GS question whose repeated concept sits mostly in another topic also counts
  for that topic (in "asked N times", the heat and topic practice; its own label stays for accuracy
  and mocks): the same idea was sometimes labelled differently in different years, and rare earths,
  for one, sat in three subjects.
- **Practice**: one question at a time. Pick an option, then lock it in as Sure, Fairly sure or Guess.
  **Recall mode** hides the options until you have thought of the answer; a question you are revising
  always asks for recall first (a setting on Me). Keyboard: A–D to pick, 1–3
  to lock, arrow keys to move, Space to show options in recall mode.
- **Judge each statement**: on 642 GS statement and pair questions you can mark each statement ✓ or ✗
  before choosing. Options your marks rule out are struck through, and a line says how many are left
  and whether guessing among them is worth it under negative marking. After the answer, each statement
  shows whether you judged it right. Works in mocks too.
- **Statement drill**: the 1,926 single statements from those questions as quick true/false cards
  (Today → Statement drill, or a subject page). Statements you got wrong come back first; each card
  shows the reason and links to its question. Papers kept for mocks are left out, and so is every
  statement whose question you have not answered before today: judging it first would give the
  question's answer away, and judging it straight after the explanation only tests short-term memory.
  A second mode, **How many are correct?**, puts three plain statements from different questions of
  one topic together the way UPSC's "how many of the above" questions do (that format defeats
  elimination: every statement must be judged). Nothing is saved from it.
- **What UPSC repeats**: UPSC rarely repeats a question word for word, but it keeps re-asking the same
  idea with a new angle. 518 such concepts (asked in 2 or more years) are grouped into 117 themes. Each
  shows the years, *what UPSC keeps testing*, *how they changed it*, your right/wrong on its questions,
  and a button to practise them oldest first. Shown on each subject page, on Trends ("Asked again and
  again"), on its own page (Trends → All repeated concepts), and under any answered question that
  belongs to one. Papers kept back for mocks stay out of concept practice.
- **From the options** (Today → From the options): new practice questions made from the options, statements and
  pairs UPSC printed in GS Paper 1, added one paper at a time from 2026 backwards. Each is AI-written, answered
  blind and fact-checked by a second AI (web-checked for anything time-sensitive), and labelled "not a UPSC
  question", with its sources and the UPSC question it came from. Kept fully apart: its answers live in their own
  store and never touch UPSC coverage, accuracy, streak, revision or mocks; backups include them. It has its own
  notes, "Report an error" flags (exported with the others from *Me*), "why did you miss it" tags, and its own
  1, 3, 7, 21, 60-day revision of wrong answers and guesses (*Due for revision* on its page).
- **Repeated concepts in your plan**: Today shows the repeated concept to do next (one with a wrong answer
  first, otherwise the most repeated one you have not finished), and *What UPSC repeats* can be narrowed to
  *Same fact re-asked*, *Not started* or *Needs work*.
- **Questions**: the full bank with filters (paper, year, subject, topic, format, your status) and
  text search. Search ignores formatting and punctuation (CO2 finds CO₂, "ecommerce" finds
  "e-commerce"), looks in passages and explanations too (matches in the question itself come first,
  and a result found only in its explanation says so), covers both papers when no subject is chosen,
  and treats a year typed in the box as a year ("2019 tiger").

Everyday use: once you answer, **Next** stays at the bottom of the screen and the verdict scrolls
into view; each screen opens at its top and names itself in the browser tab; pop-ups take keyboard
focus and close with Escape; starting a new set asks before leaving one half done; Me shows your
eight weakest topics (all on request) and has a jump to Backup; Repeats and each theme open a few
concepts at a time; subject pages list topics first; the tab bar scrolls at large text sizes; a first
visit gets a short "How this works"; and tables drop secondary columns on a phone.
- **Mocks**: any year's paper under exam conditions (2 hours, palette, mark for review), scored the
  UPSC way: GS 2 marks, CSAT 2.5 marks, one third deducted for a wrong answer. A rules screen comes
  before the timer starts. GS scores are compared with that year's General-category cut-off
  (`src/lib/cutoffs.ts`); CSAT with the 66-mark qualifying score. Each paper shows how much of it you
  have already practised, and the result scores the questions that were new to you separately. The
  newest years (3 unless changed on Me: none, 2, 3, 4 or 5) are kept out of today's set, quick sets,
  topic practice and timed tests until you sit them as mocks. The result also says what to aim for (cut-off + 10), what your score would have
  been had you left your guesses blank, your pace per question with the slowest ones (time is
  recorded per question), and marks by question format. The mock list keeps a table of every mock
  sat, against its cut-off and on new questions only. After every mock or test, a **fix set** takes you
  through the questions you got wrong or only guessed right.
- **Timed tests** (on the Mocks page): a 25-question GS mixed test in the subject shares of the last
  five papers, and CSAT comprehension (whole passages), maths and data, and reasoning tests of about
  20 questions, all at the exam's pace (72 s a GS question, 90 s a CSAT one), plus the 12-minute CSAT
  daily block (one passage and five maths or reasoning questions). They use untried questions first,
  outside the papers kept for mocks, and are measured against the recent GS cut-offs as a share of the
  marks, or CSAT's qualifying third. Sitting one does not use up a paper kept for mocks.
- **Revise**: wrong answers and lucky guesses come back after 1, 3, 7, 21 and 60 days until you get
  them right at each step; mistakes made while "Sure" come first, then the rest by how late each is
  relative to its gap (a fresh mistake a day late before a 3-week question a few days late); a right but "Fairly sure" answer
  gets one check a week later. "Everything I ever got wrong" sweeps every past mistake before the exam,
  confident mistakes first, then the newest papers.
  CSAT maths and reasoning questions come back as a fresh, unseen problem of the same type while one
  is left; solving it counts for the original (and takes it off "My mistakes"), and the fresh problem
  never becomes a second revision item.
- **Why you missed it**: after a wrong answer, one tap records the reason (didn't know, mixed it up,
  misread, overthought, calculation slip). Moving on without answering is recorded as a skip.
- **Accuracy** everywhere is right-first-time, so retrying after reading an explanation doesn't
  inflate it, and the guessing analysis on Me counts only first answers.
- **Trends**: year-by-subject, year-by-topic and year-by-format grids; click any number to open
  those questions.
- **Me**: 12-week activity calendar, daily goal and exam date (with how much is left at the pace you
  have actually kept, since revision takes its share of each day), whether your guesses pay off under
  negative marking, which question formats earn or lose marks for you, why you get things wrong and
  how often "Sure" is right, accuracy by topic, backup, how many years to keep for mocks,
  recall-first revision, flagged questions, theme.

Every question has **View original page**, which shows the scanned page it came from.

## How sure the answers are

Each answer carries a status, shown in the app whenever it is not an official final key:

| Status | Meaning |
|---|---|
| Official | UPSC's official final answer key (2016–2025) |
| UPSC provisional key | 2026 only: UPSC's provisional key; the final key comes after the final result |
| Dropped | UPSC cancelled the question; it carries no marks |
| Cross-checked / one source / unverified | used only where no official key could be found |

Where coaching keys or our own working disagreed with the official answer, the question has a note.
The explanations are AI-written study notes, not official solutions, and say so in the app.

2026 disputes (checked 21 November 2026): eight GS questions (7, 11, 45, 60, 62, 82, 86, 96, Series A)
are before the Central Administrative Tribunal, and a second group of 63 candidates has challenged 27
questions across both papers, including those eight; the 27 numbers were not published. Q10 (Rigvedic
well irrigation) matches a topic named in that challenge. No ruling had been reported after the
8 October hearing. Each of these questions says so in its note, and a 2026 mock result says so too.

In the 2016–2020 CSAT papers many comprehension passages are shown as images cropped from the scan
rather than as text (transcribing them was blocked as verbatim copying of published text);
everything else is text. Every figure and passage image opens full size on a tap, to zoom on a phone.

## Rebuilding the data

The source data lives in `data/`, one file per paper:

- `data/papers/<year>-<gs|csat>.json`: transcribed questions and passages
- `data/answers/…`: answers, status and sources
- `data/classification/…`: subject, topic and question format (lists in `data/taxonomy.json`)
- `data/explanations/…`: study notes
- `data/statements.json`: statement questions split into single statements, made by
  `pipeline/build_statements.py` from the answers and explanations (each statement's truth must agree
  between the two; questions where they don't are left out and listed in
  `pipeline/work/statements-report.json`). Fixes go in `data/statements-overrides.json`: an item's
  truth, a question's polarity when "not / cannot" is part of the fact rather than a "which is NOT
  correct" question (2017 GS Q35), or a reason; the format is at the top of `build_statements.py`.
  Each statement's reason comes from the explanation's line for that item; a second pass also reads
  lines with no plain verdict word ("**1. Gharial: protected.** ..."), and never uses one whose
  wording contradicts the key. About 60 of the 1,926 statements still have no reason. Match-the-pair
  questions keep their table's column headings (`columns`) so a single pair in the drill says what
  is matched with what.
- `data/concepts.json`: repeated concepts by theme, made by `pipeline/merge_concepts.py pipeline/work/concepts` from the per-subject
  groupings written to `pipeline/CONCEPTS-SPEC.md` (AI-grouped, then checked: real ids, 2+ years, a
  question in at most 2 concepts). Names in `data/concepts-drop.json` are left out.
- `data/option-questions/<year>-gs.json`: the accepted "From the options" questions, and `registry.json` (each
  option or statement used, where UPSC printed it, which questions came from it). Made by the steps in
  `pipeline/OPTION-QUESTIONS-SPEC.md`: `option_items.py <year>` (source items) → writer agents (drafts) →
  `option_blind.py <year>` → checker agents (blind answers, verdicts) → `option_accept.py <year>` →
  `build_options.py --strict`, which writes `public/data/options-bank.js` (separate from `bank.js`). Rejected
  questions and reasons: `pipeline/work/option-questions/rejected/`.
  Upkeep: `option_revise_plan.py <year>` → reviser agents → `option_revise_accept.py <year> --blind` → checker
  agents → `option_revise_accept.py <year>` repairs an accepted year (a revision replaces a question only if its
  checker agrees); `option_sources.py` opens every source link and lists dated facts older than six months, which
  should be web-checked again before each exam season.
- `supabase/schema.sql`: the database for recording progress (tables, access rules, sync functions);
  `supabase/access-test.sql` checks the access rules on the real database; `supabase/SETUP.md` has the steps.
  The app side is `src/lib/cloud/` (sync rules in `rows.ts` and `engine.ts`, unit-tested in `sync.test.ts`).
- `data/figures/`: figure and passage crops

After editing any of these, rebuild the bank the app loads, then the app:

```sh
pipeline/.venv/Scripts/python pipeline/build_bank.py --strict
pipeline/.venv/Scripts/python pipeline/build_statements.py   # reads the bank just built
pipeline/.venv/Scripts/python pipeline/build_bank.py --strict  # again, to take in the statements
npm run build
```

Checks: `validate.py` (questions), `check_answers.py`, `check_class.py`, `check_explain.py` in
`pipeline/`; `npm test` (scoring, revision, streak, daily-set and analysis logic, and the store itself
run as several tabs: undo, merging, late mocks, CSAT fresh problems); `node scripts/smoke.mjs` with
`npm run dev` running, or `node scripts/smoke.mjs http://localhost:4173/` with `npx vite preview`
(full browser walk-through); `node scripts/shots.mjs` (screenshots of every
screen with sample progress, for checking the design); `node scripts/open-check.mjs` (the built app
opens by double-click and from a plain file server); `node scripts/regress.mjs` (replays the failures
found in the November 2026 review: two tabs, damaged backups, stale sets, keyboard, hidden notes);
`node scripts/statements-check.mjs` (statement judging and the drill); `node scripts/insights-check.mjs`
(skips, reasons for mistakes, CSAT fresh-problem revision, mock timing and analysis);
`node scripts/fixes-check.mjs` (fixes from the second review, including content: pair headings,
zoomable passages, the 2026 notes; and skips after a reload, statement marks
in mock review, the drill count, Undo, revision coming first in today's set, mock papers kept out of
subject practice); `node scripts/plan-check.mjs` (the plan line and reminders on Today, timed tests and
the fix set, the "how many" drill, recall-first revision, the final weeks, the reserve setting);
`node scripts/friction-check.mjs` (on a phone: Next in reach, page lengths, titles, search, the
"leave this set?" question, pop-ups, tables, 200% text, contrast, the drill exit);
`node scripts/concepts-check.mjs` (the repeated-concepts screens); `node scripts/options-check.mjs` (From the
options: practice, separation from UPSC progress, backup round trip); `node scripts/offline-check.mjs` (the
hosted app opens with no connection; each bank ships once); `node scripts/cloud-check.mjs` (recording
progress end to end against an in-browser demo server: sign-in, consent, sync, sign-out and back, a second
person on one device, the owner's and a mentor's dashboard and what each may see). The instructions used to produce each data stage are in
`pipeline/*-SPEC.md`.

To fix a question someone flagged in the app: *Me → Export flags* gives the question ids; edit the
matching entry in `data/papers/`, `data/answers/` or `data/explanations/`, then rebuild.
