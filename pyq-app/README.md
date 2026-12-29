# Prelims PYQ

A practice app for the UPSC Civil Services Prelims past papers from 2016 to 2026: GS Paper 1 and CSAT,
1,980 questions, transcribed from the official UPSC scans in `../UPSC-Prelims-PYQ/`.

## Using it

**On this laptop:** double-click **`Open Prelims PYQ.html`** in this folder. It opens in your
browser; no command and no server are needed. (Double-clicking `index.html` works too: it forwards
to the same place.) **`Open UPSC Practice.html`** opens the website's start page instead, where you choose between
Prelims PYQ, Economy and Polity; your progress is the same either way.

**On your phone:** double-click **`Use on phone.bat`**, keep its window open, and on a phone that is
on the same Wi-Fi open the "Network" address it prints (for example `http://192.168.1.20:4173`). The
.bat rebuilds the app every time before serving it, and serves on port 4173 only: if that port is taken
it stops with a message rather than silently moving to another port. It prints two limits of this route,
which come from the address being plain http:

1. No offline use and no "installed" app: it works only while the window is open and the phone is on the
   same Wi-Fi.
2. The phone keeps answers under the laptop's address. If that address changes (another Wi-Fi, or the
   router hands out a new number) the phone opens an empty app; the answers are still stored under the old
   address. Export from the Me tab every few days; Import brings the answers back.

**Recording everyone's progress** (optional): with a Supabase project set up as in `supabase/SETUP.md`,
aspirants sign in on *Me → Account and sync* with an emailed 6-digit code and agree to a short notice; once
a mentor has approved them, their progress syncs by itself and is the same on every device they sign in on.
Mentors and the owner get *Mentor dashboard*: approved aspirants' progress, the whole group's weak topics,
reported errors, and people and invites. Until it is set up nothing changes. The rules (who is approved,
who sees what, signing out, deleting) are under "Signing in and recording progress" below.

**On the hosted site** (if you have put it online): it can be installed like an app and works with no
connection. Open it once while connected, then choose "Add to Home screen" or "Install" in the browser's menu.
The app and every question are kept on the device; a scanned page is kept once you have opened it. *Me* shows
"Offline: ready" when this is set up. From then on the app opens from the copy kept on the device, not from
the network, so it opens at once on a weak or hanging connection. A new version put online is downloaded in
the background while you use the old one, and is what opens the next time: an update reaches each device on
the second open after it, not the first. (The double-clicked file on the laptop is always offline anyway.)

**Your progress is stored in the browser, per address.** The laptop file, the phone address and
`localhost` each keep their own progress, as do different browsers. Pick one way of opening the app
on each device and stay with it. Clearing the browser's site data deletes it, so:

- *Me → Export progress* saves a backup file; Today reminds you if you haven't for a week.
- *Me → Import a backup* asks whether to **merge** the file into what is there (use this to combine
  phone and laptop: nothing on either side is lost) or **replace** it. Either can be undone, as can
  *Delete all my progress*, for a day and only as long as nothing new has been done since: no answer, note,
  bookmark, error report, drill judgement or mock, in the UPSC questions or in From the options, in any tab.
  An Undo after that would throw away the work done since, so the app withdraws the offer instead. Undo
  puts both back exactly as they were; a setting you changed in between (exam date, daily goal) is kept.
  In a browser with no IndexedDB (some private windows) there is no Undo, and the app says so before it
  deletes or imports anything.
- Several tabs open at once are safe, even when two of them save at the same instant: each tab is told
  what the others saved and saves again if its own work was written over, so no answer, note or mock
  answer is lost.
- A mock or timed test whose time runs out while the app is closed, or while you are on another screen,
  is scored anyway: as of the moment its time ran out, with the answers given by then. It is done when
  the app next opens, when its tab comes back into view, or a couple of seconds after the time is up.
- If the browser runs out of room for your progress, Today and *Me* say so. Answers are then still kept
  in the browser's second store (IndexedDB); if that fails too, the warning says plainly that new answers
  are not being saved. Either way: export a backup.
- On an iPhone or iPad, Safari clears the saved data of a site that has not been opened for 7 days unless
  the site was added to the Home Screen. In Safari there, the Me tab's backup section says so and asks you
  to add the app to the Home Screen. Devices that already run it from the Home Screen, and other devices,
  are not shown it.

**After changing code or data** the app must be rebuilt before the double-click version shows it
(needs Node.js, already installed on this machine; `Use on phone.bat` rebuilds by itself):

```sh
npm install        # first time only
npm run build      # rebuilds dist/, which is what `Open Prelims PYQ.html` opens
npm run site       # the same, and then site/: the whole website with its start page (what the hosted site serves)
```

`npm run dev` runs a live-reloading version at http://localhost:5173 for development.

### Signing in and recording progress (optional; off until set up)

The app can keep each aspirant's progress on a server (Supabase), so that it is the same on phone and laptop
and mentors can follow it. It is off until someone does the one-time setup in `supabase/SETUP.md`; until then
the app works as always, with progress only on the device. As of 5 December 2026 it had not been run against
a real Supabase project, only against a real Postgres inside the tests and pretend servers; what that leaves
untested is listed in `supabase/SETUP.md` ("What has not been tested against the real service").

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

## What is in it

- **Today**: a daily goal ring, day streak and exam countdown, then **one thing to do next** with its
  reason, and the button for **today's set** always on the first screen. The order: a mock whose clock is
  running; in the final 21 days the set itself; the five-day catch-up after a mock; revision when it is
  well behind; a mock or timed test that is due; CSAT when it has been left 4+ days; otherwise the set.
  The set is revision that is due, then new questions from the topic where practice pays most (two thirds
  from that topic, one third mixed from topics you have started). A topic counts as weak when your
  first-try accuracy there is well below your own average. Revision comes first: all but 5 places
  at most, and all but 2 once more than two days of it are waiting. When revision is behind, Today does
  not say "N days behind" (that read as a promise and came true one time in twenty in a simulation). It
  plays the queue forward at the pace you have kept and says one of three things: back on schedule in about
  N days; only just keeping pace; or will not catch up, with how many the set takes and how many fall due
  each day, and how many extra a day would clear it. A **Revise N more** button starts that extra round.
  Under the set, one line says where you stand for both papers (share tried, revision waiting, when you last
  did CSAT, the next GS and CSAT mock), and, with an exam date, how much of the paper you will have tried at
  this pace and the daily goal that would cover all of it. Cards that would pull against the priority (a new
  repeated concept, a mock "due" while revision is well behind) are put away until it changes. In the
  **final 21 days** there are no new questions: revision, and past mistakes not yet put right (mistakes made
  while "Sure" first, then the newest papers), which get a third of the set however much revision is due.
  The GS/CSAT tab is remembered. **Continue** reopens the last set where you stopped, even after closing
  the tab; one-tap **My mistakes**. A mock or timed test whose time ran out while you were away is scored
  anyway (see "Using it"); Today and Mocks say so once, with a link to the result.
- **Mocks in the plan**: papers kept for mocks first, oldest of them first; then any paper you have met
  less than a fifth of, newest first; when none is left, a timed test on untried questions instead (GS mixed
  test, or the CSAT test sat longest ago), because a mock on a paper you have largely practised measures
  memory. Every 7-21 days up to the exam (14 without an exam date). A mock that reaches its date while four
  or more days of revision are waiting is **held**, for two weeks at most, and Today says to catch up first.
  Before a mock the start screen says about how many of its questions will come back in revision; after it,
  the result and Today plan the catch-up over five days ("Day 2 of 5: today's set, then 9 more"). A right
  answer marked "Fairly sure" in a mock no longer joins the revision queue (in practice it still gets its
  one check a week later): a full paper added about 15 of those on top of its mistakes.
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
  always asks for recall first (a setting on Me). Keyboard: A–D to pick, 1–3 to lock, ← and → to change
  the question, Space to show options in recall mode (the rest is under "Keyboard, screen readers and
  small phones" below).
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
  pairs UPSC printed in GS Paper 1: 2,603 questions so far, from the 2018 (320), 2019 (318), 2020 (324), 2021 (285), 2022 (253), 2023 (259), 2024 (274), 2025 (304) and 2026 (266)
  papers. Each is AI-written, answered blind and fact-checked by a second AI (for 2018 to 2023, a critic AI also reviews each draft first)
  (web-checked for anything time-sensitive), and labelled "not a UPSC question", with its sources and the UPSC
  question it came from. **Every year can be practised.** From 5 to 6 December 2026 a year was locked until
  its GS paper had been sat as a mock; the owner asked for them all to be open. A year whose GS paper is still
  kept back for a mock is marked "Kept for a mock", with a note at the top. The UPSC question behind each of
  its option questions stays hidden until that mock is sat (or the paper is no longer kept: *Me → Practice →
  "Keep the newest" → none*). The cost is that practising a kept year first gives part of that year's mock away:
  some option questions reveal the UPSC answer, and the mock counts the questions met here as already seen. Kept apart from UPSC progress: its answers live in their own store and never touch
  UPSC coverage, accuracy, streak or revision; backups include them. The one link is to mocks: an option
  answer counts as having **seen** its source question, and the paper's card on Mocks and the mock's "new to
  you" score say how many were met that way. It has its own notes, "Report an error" flags (exported with the
  others from *Me*), "why did you miss it" tags, and its own 1, 3, 7, 21, 60-day revision of wrong answers and
  guesses. That revision comes ten a day, most urgent first (by how late each is relative to its gap), and
  shows on Today and on Revise as well as on its own page (*Due for revision*). A report you export from *Me*
  is read by `pipeline/option_flags.py`, checked, and answered: fixed, or left with the reason.
- **Quick solve** (every paper from 2016 to 2026: 1,962 of the 1,980 questions; the rest were dropped by UPSC or have no sound route): after you answer, a short card above the explanation
  gives the fastest sound route to the answer: what to judge first, what each step rules out, the facts it stands
  on, the trap, what partial knowledge still buys under negative marking, and the named solving move (23 of them,
  each with how it works and when it fails). CSAT maths, reasoning and data cards give a time target and, in
  practice, the time you took. Labelled "AI-written, checked by a second AI. Not an official method." A question
  without a card shows its explanation as before. Never shown before answering or in a running mock. Made by
  `pipeline/QUICK-SOLVE-SPEC.md`; the brief is `QUICK-SOLVE-PROMPT.md` in the folder above. The four 2027 mock
  papers have cards too (see "Mock papers for the coming exams").
- **Repeated concepts in your plan**: Today shows the repeated concept to do next (one with a wrong answer
  first, otherwise the most repeated one you have not finished), and *What UPSC repeats* can be narrowed to
  *Same fact re-asked*, *Not started* or *Needs work*. The set leaves out any question answered today or
  yesterday, and the card is put away while revision comes first.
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
  topic practice and timed tests until you sit them as mocks; their From the options questions can be
  practised, but are marked as kept and hide their UPSC questions until then. The result also says what to aim for (cut-off + 10), what your score would have
  been had you left your guesses blank, your pace per question with the slowest ones (time is
  recorded per question), and marks by question format. The mock list keeps a table of every mock
  sat, against its cut-off and on new questions only. After every mock or test, a **fix set** takes you
  through the questions you got wrong or only guessed right.
- **Timed tests** (on the Mocks page): a 25-question GS mixed test in the subject shares of the last
  five papers, and CSAT comprehension (whole passages), maths and data, and reasoning tests of about
  20 questions, all at the exam's pace (72 s a GS question, 90 s a CSAT one), plus the 12-minute CSAT
  daily block (one passage and five maths or reasoning questions). The block is the one test that brings
  back CSAT revision that is due, for about half of it (up to three of its five maths and reasoning
  questions, and on every other block the passage with the most due questions), so a student who only
  uses the GS tab still meets it, and still meets new CSAT questions. Otherwise the tests use untried
  questions first, outside the papers kept for mocks, and are measured against the recent GS cut-offs as
  a share of the marks, or CSAT's qualifying third. Sitting one does not use up a paper kept for mocks.
- **Revise**: wrong answers and lucky guesses come back after 1, 3, 7, 21 and 60 days until you get
  them right at each step; mistakes made while "Sure" come first, then the rest by how late each is
  relative to its gap (a fresh mistake a day late before a 3-week question a few days late); a right but
  "Fairly sure" answer in practice gets one check a week later (in a mock it does not: see "Mocks in the
  plan"). "Everything I ever got wrong" sweeps every past mistake before the exam,
  confident mistakes first, then the newest papers.
  CSAT maths and reasoning questions come back as a fresh, unseen problem of the same type while one
  is left; solving it counts for the original (and takes it off "My mistakes"), and the fresh problem
  never becomes a second revision item. From the options revision that is due shows here too.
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
  recall-first revision, keyboard shortcuts on or off, flagged questions, theme.

Every question has **View original page**, which shows the scanned page it came from.

### Keyboard, screen readers and small phones

- **Small phones**: every screen fits a 320 px wide phone with no sideways scrolling, including a mock in
  progress (which used to be cut off on 320 and 360 px phones). Under 350 px the mock's Previous button
  shows only its arrow.
- **Keyboard**: a "Skip to the main content" link is the first Tab stop on every screen. The four options are
  one group: Tab reaches the chosen option (or the first), and the arrow keys, Home and End move between
  options and choose, as with any radio buttons. With focus anywhere else, ← and → change the question as
  before. A–D pick an option, 1–3 lock it in, T / F answer in the statement drill, Enter goes on.
- **Turning the letter and number keys off**: *Me → Practice → "Keyboard shortcuts"* (on by default). Off, the
  keys A–D, 1–3, T and F do nothing and their hints are hidden; arrows, Enter and Space still work. For
  people who use a screen reader or voice typing. The choice is kept with the other settings in the
  progress (`settings.shortcuts`), so a backup carries it.
- **Screen readers**: every screen has one main heading. Changing screen, starting a set and moving to another
  question put focus on the heading of what is now on screen; answering puts focus on the verdict and also
  speaks it through a message area that is always in the page. In a mock, marking for review and the time
  left at 10, 5 and 1 minutes are spoken. The mock's list of questions names each state ("Question 4,
  answered, marked for review") and marks the current question.
- **Windows High Contrast** (forced colours): answered / marked / current questions, pressed ✓ and ✗, the
  chosen, correct and wrong options, progress rings and "Asked N×" chips each keep a mark that does not
  depend on colour (the system's highlight colour, a thick or dashed edge, an outline).
- **Contrast**: text in both themes is at least 4.5:1, including struck-out options, the Trends grids and the
  "not UPSC" badge in the dark theme.

## Mock papers for the coming exams (outside the app)

Eight AI-written mock papers. For GS Paper 1: **Mock for Prelims 2027**, a **Second mock for Prelims 2027**,
**2028** and **2029**, 100 questions each. For CSAT (GS Paper II) the same four: **Mock for Prelims 2027**, a
**Second mock for Prelims 2027**, **2028** and **2029**, 80 questions each. Each has a two-hour clock, UPSC marking, then the key, an explanation for every question and its sources, and
prints as a question paper or as a key. The four 2027 papers also give every question a **Quick solve** card above
its explanation, once the paper is finished or opened to read with answers (360 cards, December 2026; made like
the UPSC ones, `pipeline/QUICK-SOLVE-SPEC.md`, "Mock papers"). Answers are kept in the browser under the paper's own name and never
touch the app's progress, mocks, revision or statistics. Each paper exists twice:

- **In the app:** Mocks, GS or CSAT tab, "Mock papers for the coming exams" opens `mock-papers/<id>.html`
  (from `public/mock-papers/`), a page of its own with a link back to the app. Its script, styles and fonts
  are files beside it (`paper.js`, `paper.css`, `fonts/`), because the hosted site's Content-Security-Policy
  refuses inline code; `npm run build` stops if a paper there has any. On the hosted site the service worker
  keeps a paper once it has been opened, so it opens again offline. The app lists the papers from
  `src/data/mock-papers.json`, which the build script writes.
- **As single files:** `Mock papers/<label> - GS Paper 1.html` (or `- CSAT.html`), complete in itself (no server, no internet,
  no app beside it). Double-click to open, or send the file to someone.

**They do not predict UPSC's questions, and nothing can.** `pipeline/mock_pattern.py` forecasts each paper
from 2021 on using only the papers before it. Out of 100 questions it gets the subject right for 87, the topic
for 56 and the format for 77 (38 in 2023, when UPSC changed format). Only 2 to 5 questions a year re-ask a fact
from an earlier paper; 57 to 77 return to a concept asked before with a new fact; 20 to 38 are new ground. A
concept asked before comes back in about one paper in five, however often or recently it was asked. So the
papers are built on concepts: each of about 79 questions per paper sits on a different repeated concept (237
of the bank's 339 across the three) and asks a fact UPSC has not asked; the other 21 are new ground. In the
backtest the 300 likeliest concepts covered 54 to 68 of the next paper's questions. Every explanation ends
with **Also learn**: further unasked facts on the same concept.

The three papers read the record differently on purpose: 2027 takes the forecast subject split and the 2026
formats (answer codes, lists to match); 2028 leans to polity and modern history with formats midway; 2029
leans to environment and geography with the 2023-2025 formats ("how many are correct", Statement I / II).
**2028 and 2029 are early editions**: their new-ground questions rest on what was already scheduled in
December 2026 and must be replaced with that year's news before the exam.

How they are made (rules in `pipeline/MOCK-PAPERS-SPEC.md`; the request that started it in
`../MOCK-PAPERS-PROMPT.md`):

```sh
pipeline/.venv/Scripts/python pipeline/mock_pattern.py        # the pattern and backtest -> data/mock-papers/pattern.json
pipeline/.venv/Scripts/python pipeline/mock_papers.py plan    # slots for seven writers -> pipeline/work/mock-papers/plan/
#   research agents -> pipeline/work/mock-papers/hooks/   (what was in the news, with sources)
#   writer agents   -> pipeline/work/mock-papers/drafts/<group>.json
pipeline/.venv/Scripts/python pipeline/mock_papers.py blind <group>   # after that group's writer has finished
#   checker agents  -> pipeline/work/mock-papers/check/<group>-blind-answers.json, <group>-verdicts.json
pipeline/.venv/Scripts/python pipeline/mock_papers.py accept  # -> data/mock-papers/mock-<year>.json
node scripts/mock-build.mjs        # -> "Mock papers/*.html", public/mock-papers/, src/data/mock-papers.json
npm run build                      # copies the app's papers into dist/mock-papers/
node scripts/mock-check.mjs        # sits each single file in Chrome, phone and laptop
node scripts/mock-check.mjs --site # the same for the app's copies, served with vercel.json's headers
```

A question ships only if a second agent, on a different model from the writer, answered it blind with the
same key and then found every claim true (`status`: `checked`, or `checked-web` when confirmed on a live
page; `asOf` dates anything that can change). `accept` refuses a paper that is short of 100, has an answer
letter above 30%, a give-away answer pattern, or a near-copy of a UPSC or From-the-options question.
`mock_papers.py status` shows where each group stands; `accept --draft` builds what has passed so far.
`check/overrides.json` (`{"<slot>": {"exclude": "reason"}}`) keeps a question out. The first round
(6 December 2026): 342 written, 267 accepted as written, 68 corrected by the checker, 7 rejected (five for
re-asking a fact UPSC had asked, two for facts that may go stale); blind answers matched the key on all 342.

**The second 2027 paper** (`mock-2027-2`) is a second round of the same pipeline: add `--round r2` to `plan`,
`blind`, `status` and `accept` (work files in `pipeline/work/mock-papers/r2/`). Its plan leaves out every
concept of the first 2027 paper and the news hooks the first round used, so a student who sits both meets no
concept twice; a concept also in the 2028 or 2029 paper must ask a different fact. 114 written (6 December
2026): 84 accepted as written, 29 corrected, 1 rejected (a SEBI rule that has since changed) and 1 left out
on review (a statement a careful candidate could read either way); blind answers matched on 113 of 114. Two
how-many questions were turned into answer codes so that "Only three" did not answer 6 of 8, and were
answered blind again by a fresh checker (`check/recheck-*.json`).

**The CSAT papers** follow `pipeline/MOCK-CSAT-SPEC.md`: 2.5 marks a question, 0.83 off for a wrong answer,
and the result read against the qualifying 66.67. Every numeracy and reasoning key was solved twice or by
listing every case, and each explanation ends with **Method**, the reusable technique. A passage prints once,
before its questions. The cover line of each paper (its parts and the number of passages) is counted from the
accepted paper, not from the plan.

| Paper | `--paper` | Shape | What it holds |
|---|---|---|---|
| `mock-2027-csat` | (none) | the 2022-2026 average | 26 comprehension on 14 passages, 31 numeracy, 20 reasoning, 2 decision making, 1 data interpretation |
| `mock-2027-csat-2` | `27b` | the 2026 paper | 24 comprehension on 12 passages (19 as statements with an answer code), 31 numeracy, 19 reasoning, 5 communication and decision making, 1 data interpretation |
| `mock-2028-csat` | `28` | 2023 and 2025, number-heavy | 34 numeracy (16 number system), 26 comprehension on 16 passages, 18 reasoning, 2 communication |
| `mock-2029-csat` | `29` | 2024, reasoning-heavy | 24 reasoning (9 data sufficiency), 28 numeracy, 26 comprehension on 18 passages, 1 communication, 1 data interpretation |

```sh
pipeline/.venv/Scripts/python pipeline/mock_csat.py [--paper 27b|28|29] plan           # -> pipeline/work/mock-papers/<csat|csat-27b|csat-28|csat-29>/plan/
pipeline/.venv/Scripts/python pipeline/mock_csat.py [--paper ...] blind <group>  # after that group's writer has finished
pipeline/.venv/Scripts/python pipeline/mock_csat.py [--paper ...] accept         # -> data/mock-papers/<mock>.json
```

The three later papers are laid out in `pipeline/mock_csat_papers.py` (9 December 2026). Each slot names its
own kind of question (`angle`) and each passage its own theme, so no paper repeats another, and `accept` also
refuses a near-copy of a question or passage in another CSAT mock. 274 questions were written for them: 264
accepted as written, 5 corrected by the checker, 5 rejected (three assumption questions whose key a careful
candidate could argue with, one too close to a question in another of these papers, and one list to match
with two defensible pairings) and 1 left out on review; blind answers matched the key on all 274. A separate review of
every passage's facts then corrected four passages, and the eight questions on them were answered blind again
by a fresh checker (`check/<group>-recheck-*.json`).

**Powers and subscripts.** A paper may use `<sup>` and `<sub>` (7<sup>2027</sup>, CO<sub>2</sub>) and no
other HTML. `mock-build.mjs` once dropped every tag, so 7<sup>2027</sup> read as "72027" in five questions of
the first CSAT mock; it now keeps those two and stops the build, naming the paper, if any other tag appears.

In one comprehension writer's first draft the key was the longest option in 7 of its 8 direct questions, a tell UPSC's papers
do not have (the key is the longest option in 11% of their CSAT and 14% of their GS direct questions). The spec
now asks for options of even length, and `mock_csat.py accept` refuses a paper where the key is the longest in
more than 30% of direct questions; `mock_papers.py accept` reports the same figure (`keyLongest`).

**Each spring before the exam:** add the last real paper to the bank and re-run `mock_pattern.py`; research
the news since the last research date; replace that year's new-ground questions and any concept question the
last real paper overtook; re-check every dated fact older than six months; rebuild.

**After each exam:** with the real paper in the bank (and its questions added to `data/concepts.json`), run
`pipeline/mock_score.py <year>`. It counts how many real questions fell on a subject, topic and concept the
mock carried, and lists the closest pairs for judging whether a mock question or its explanation stated the
fact the real question asked. That measured number, and no other, is what the next papers may claim.

Not done: the bank starts at 2016, so a mock question can still echo a UPSC question from 2015 or earlier
(the checkers caught three by search and one was rejected); no person has read all 300 questions.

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

## Loading, offline use and hosting

### How the app loads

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
- The styles are a file of their own (`dist/assets/style-….css`) instead of being inside the app script.
  `dist/index.html` is still one classic app script plus `data/bank.js`, and still opens by double-click.

### Offline use

On the hosted site a service worker keeps the app and the question banks on the device. One build is one
cache: the build stamps `sw.js` with a version (a hash of every app and bank file) and the list of files, and
installing downloads that whole list. From then on the page, the app and the banks always come from that
one cache, never from the network, so they are always from the same build and the app opens at once on a
weak or hanging connection. After a new deploy the browser notices that `sw.js` changed, downloads the new
build in the background and switches to it; the app that is already open carries on, and the next time it
is opened it is the new build. So a deploy reaches each device on the second open after it, not the first.

Scanned pages and figures are kept as they are opened, in a cache named after a hash of the scans alone. It
survives app updates. When a scan is changed, the scans a device had kept are checked with the server one
by one: unchanged ones cost a short "not modified" answer, changed ones are downloaded again. The mock papers
(`mock-papers/`) are kept the same way, in the same cache, and are part of that hash. So are Economy and Polity, in a
cache of their own: each opens without a connection once it has been opened with one.

### The website: start page, Economy and Polity

The website opens with a page that asks what to study: Prelims PYQ, Economy or Polity. `npm run site` puts it together in
`site/` (`start/build.mjs`):

| Address | What it is | Where it comes from |
|---|---|---|
| `/` | the start page | `start/index.html`; its numbers are counted from the question banks |
| `/pyq.html` | this app; its other files stay at `/assets`, `/data`, `/pages` and so on, as before the start page | `dist/` |
| `/economy/`, `/polity/` | two apps of their own, with their own progress | `start/subjects/`, built files only |

- Links from before (`/#/revision`) are sent on to the same screen in `pyq.html`.
- The build writes `<meta name="start-page">` into each app's page; only then does the app show its way back.
- **To update Economy or Polity:** change them in their own folders (`Economy-PYQ` and `Polity-UPSC`, next to this repository;
  on GitHub both are in `himanshu-narwaria/Economy-PYQ`), run `npm run site` in `Economy-PYQ/economy-app`, then here
  `node start/copy-subjects.mjs` and `npm run site`. If the page's inline script changed, the build stops and prints the
  hash to add to `vercel.json`.
- **Check:** `node start/check.mjs` uses the finished website like a student, also with no connection. With an address after
  it, it checks the one online.

### Hosting on Vercel

`vercel.json` sets:

- the build: `npm run site`, served from `site/`.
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
library, an analytics script) will be refused unless that address is added to `script-src`. The Supabase
address in the policy is a placeholder until you put your own Project URL there (`supabase/SETUP.md`,
step 1), and switching on the human check (Turnstile) needs two more additions to the policy (step 2).
**Where it is live:** https://upsc-ochre-delta.vercel.app/ (Vercel project `upsc`, connected to the GitHub
repository). Every push to GitHub deploys: a push to `main` goes to that address within about a minute, and
other branches get preview addresses. So pushing to `main` is putting the app online. The Supabase address
in the policy is still the placeholder, so sign-in does not work there yet; everything else does. An
earlier project's address, upsc-prelims-pyq-fawn.vercel.app, is gone, and the address without "-fawn"
belongs to another party's site: send no one to either.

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
  Upkeep (all steps and file formats are in `pipeline/OPTION-QUESTIONS-SPEC.md`):
  - Repairing an accepted year: `option_revise_plan.py <year> --round <name>` → reviser agents →
    `option_revise_accept.py <year> --round <name> --blind` → checker agents →
    `option_revise_accept.py <year> --round <name>` → `build_options.py --strict`. A revision replaces a question
    only if its checker agrees. A question whose stem, options or key changed gets a new id (old answers to it
    stop counting); one whose explanation or sources alone changed keeps its id. Each round keeps its own
    folders; `r3` and `r3b` (December 2026) are written out in `pipeline/work/option-questions/revise/r3_make.py`
    and `r3b_make.py`.
  - Error reports from students: on Me, *Export flags*; then `option_flags.py <the exported file>` turns the flags
    on option questions into a repair round (`flags-<date>`), which goes through the same reviser → checker →
    accept steps; `option_flags.py --outcome flags-<date>` then lists what was done about each flag and why.
  - Answer patterns: `build_options.py --strict` fails if, among "how many" questions of any one size (3, 4 or 5
    rows), one answer is right in more than 40% of a year's set or of the whole bank (`option_balance.py` prints
    the table).
  - Facts that date: `option_sources.py` opens every source link and lists dated facts older than six months;
    `option_asof.py --scan` lists undated questions that look time-bound, and `option_asof.py <review file>` dates
    the ones a web check confirmed. Do both before each exam season.
  - Leaks: `option_leak.py <year>` and `option_leak.py --report` record which questions give away the answer of
    the UPSC question they were made from (102 of 570 in December 2026). These mattered less while a year was
    locked until its mock; with every year open, a student who practises a kept year first meets them.
- `data/quick-solve/<year>-<gs|csat>.json`: the checked Quick solve cards by question number (a mock paper's in
  `data/mock-papers/quick-solve/<mock>.json`, built into the paper by `scripts/mock-build.mjs`); `data/solve-moves.json`
  the fixed list of solving moves; `data/solve-rules.json` the measured record of each rule of thumb
  (`pipeline/quick_rules.py`). Made by the steps in `pipeline/QUICK-SOLVE-SPEC.md`: `quick_prep.py <year>` (writer
  inputs) → writer agents → `quick_prep.py <year> --blind <group>` → checker agents (blind answers, then verdicts)
  → `quick_accept.py <year>` → `quick_check.py <year>-gs <year>-csat` (replays every elimination through the answer
  codes) → `build_bank.py --strict`. The cards travel in `bank-more.js` with the explanations; their `judge` and
  `basis` stay in `data/`. Working files, verdicts and the report are in `pipeline/work/quick-solve/<year>/`.
- `supabase/schema.sql`: the database for recording progress (tables, access rules, sync functions);
  `supabase/access-test.sql` checks the access rules on the real database and also runs inside the database
  tests under `supabase/tests/`; `supabase/SETUP.md` has the steps.
  The app side is `src/lib/cloud/` (sync rules in `rows.ts` and `engine.ts`, unit-tested in `sync.test.ts`).
- `data/figures/`: figure and passage crops

After editing any of these, rebuild the bank the app loads, then the app:

```sh
pipeline/.venv/Scripts/python pipeline/build_bank.py --strict
pipeline/.venv/Scripts/python pipeline/build_statements.py   # reads the bank just built
pipeline/.venv/Scripts/python pipeline/build_bank.py --strict  # again, to take in the statements
npm run build
```

`pipeline/build_bank.py` writes `public/data/bank.json` (everything), `public/data/bank.js` (the first part)
and `public/data/bank-more.js` (the rest). Commit all three. `src/lib/bankMore.test.ts` fails if the two
scripts do not add up to `bank.json` exactly, so a stale pair cannot be shipped by accident.

Checks: `validate.py` (questions), `check_answers.py`, `check_class.py`, `check_explain.py` in
`pipeline/`; `npm test` (scoring, revision, streak, daily-set and analysis logic, the sync rules against an
in-memory server, and the store itself run as several tabs over stand-ins for localStorage and IndexedDB:
undo, merging, late mocks, CSAT fresh problems, tabs in separate browser processes saving at the same
instant, a browser with no IndexedDB, storage that is full, mocks that run out of time away from their
page, a device clock set forward or back); `node scripts/smoke.mjs` with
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
`node scripts/concepts-check.mjs` (the repeated-concepts screens); `node scripts/quick-check.mjs` (after
`npm run build`: the Quick solve card hidden until an answer is locked in, then above the explanation with its label,
moves and CSAT time; no empty card where there is none; none in a running mock; 320 px phone and dark theme; `node scripts/quick-check.mjs <outDir> <year>` checks one
year's cards); `node scripts/options-check.mjs` (From the
options: practice, separation from UPSC progress, backup round trip); `node scripts/offline-check.mjs` (after
`npm run build`: the hosted app opens with no connection; each bank ships once); `node scripts/cloud-check.mjs`
(recording progress end to end against an in-browser demo server: sign-in, consent, sync, sign-out and back, a
second person on one device, the owner's and a mentor's dashboard and what each may see).

Checks added with the third review (December 2026):
`node scripts/r3-data-check.mjs` (local data safety, in a real browser: Undo is withdrawn
after any later work and exact otherwise, mocks and timed tests that run out of time while the app is
closed or on another screen, three tabs answering at once, no IndexedDB, storage full and the warning on
Today, impossible revision dates);
`node scripts/r3-a11y-check.mjs` (after `npm run build`: small phones (every screen, every question of
two papers and the 120 widest questions, at 320 and 360 px), names and forced colours, focus and spoken
messages, the keyboard, contrast. `AXE=path/to/axe.min.js` adds an axe-core pass over the changed
screens (axe-core is not a dependency of the project; install it anywhere outside it);
`ONLY=small,names,reader,keys,contrast,axe` runs some sections; `DIST=other/dist` checks another build);
`node scripts/r3-phone-check.mjs` (after `npm run build`: the loading screen in both themes, the bank
arriving in two parts (answer panel, search, statement drill, concepts), the "could not load" screens, the
service worker on a slow and on a hanging connection, a new build taking over, kept scans being refreshed,
the app walked under the Content-Security-Policy, install details, colours without `color-mix()`, and the
text of "Use on phone.bat". It serves `dist/` itself on a free port and closes it; screenshots go to
`pipeline/work/tmp/r3-phone-check/`; `node scripts/r3-phone-check.mjs installed` runs only the sections
whose title contains that word);
`node scripts/r3-content-check.mjs` (the corrected option content, the answer-pattern check, the leak
verdicts, the flag loop on a throwaway copy, and the rewritten questions in the built app; needs
`npm run build` first and the pipeline's Python);
`node scripts/r3-learning-check.mjs` (From the options years kept for a mock: marked, open, source hidden; option answers counted
as seen, mocks held for revision and the catch-up after one, the revision outlook, CSAT and the options
queue on Today and Revise, Today's first screen, the final weeks); `node scripts/r3-learning-shots.mjs`
(phone screenshots of Today, Revise, From the options and Mocks for a new and a 3-month student);
`node scripts/ux-check.mjs` (the UX review's fixes, `docs/ux-review/UX-CRITIQUE-AND-PLAN.md`: all six tabs on a
320 px phone, the reading width on a laptop, the quiet Submit in a mock, 44 px touch targets and no text under
13 px on a phone; then Today's first screen, the Question bank's filter sheet, Trends as lines on a phone,
Revise's explanation, a long Statement-I/II question, a barely-sat mock and its Discard; then the type, corner
and colour tokens in every stylesheet, card edges only for subjects, empty states, Me in two parts and short
intros);
`npx vitest run --config scripts/r3-learning-sim/vitest.config.mjs` (the two 180-day simulations of the
daily plan, about a minute; results of the last run before and after these fixes are in
`scripts/r3-learning-sim/results/`);
`node scripts/r3-sync-check.mjs` (the situations the third review broke recording progress with: it builds
its own copies of the app with a pretend server in them and also looks at `dist/`, so run `npm run build`
first); and the database tests under `supabase/tests/`, `npm install --no-save @electric-sql/pglite` then
`npx vitest run --config supabase/tests/vitest.config.mjs` (the sync scenarios, the schema and the access
test in a real Postgres).

The instructions used to produce each data stage are in `pipeline/*-SPEC.md`.

To fix a question someone flagged in the app: *Me → Export flags* gives the question ids; edit the
matching entry in `data/papers/`, `data/answers/` or `data/explanations/`, then rebuild. Flags on
From the options questions go through `pipeline/option_flags.py` instead ("Error reports from students"
above); it counts the flags on UPSC questions and leaves them alone.

## Notes for changing the code

- `src/lib/tabStore.ts`: one saved copy of progress kept safe across tabs (localStorage copy written at once,
  IndexedDB copy shortly after, both merged on load, other tabs' saves folded in and never lost). Both
  `store.ts` (UPSC progress) and `optionStore.ts` (From the options) are built on it. `kv.ts` is IndexedDB
  through idb-keyval, made safe for browsers that have no IndexedDB; `storageHealth.ts` is whether saving is
  working, for the warnings on Today and Me.
- `src/lib/a11y.ts`: `announce(text)` speaks a short message (it fills the `#live-region` element that
  `App.tsx` always renders: do not give that element `role="status"`, several suites wait for
  `[role=status]` on the Me screen); `focusOn(elementOrSelector)` moves focus without scrolling;
  `useQuestionFocus` (called inside `QuestionBody`) handles focus for any one-question-at-a-time screen;
  `useFocusAfterRender` is for screens that change in place (the drills).
- A new screen needs one `<h1>`. `App.tsx` moves focus to it on every change of screen. A screen that
  really has no place for one goes on the `NO_HEADING` list in `App.tsx` (empty at present), which adds a
  hidden one.
- A table that can be wider than a phone goes in `<ScrollArea label="…">` (`src/components/ScrollArea.tsx`)
  instead of `<div className="table-wrap">`, so the keyboard can reach and scroll it.
- Key handlers call `shortcutBlocked(e)` first (`src/lib/keys.ts`); it also applies the "Keyboard
  shortcuts" setting and leaves arrow keys to a focused group of options.
- Older phones: browsers from before 2023 (iOS 16.1 and earlier) do not know the CSS function `color-mix()`.
  There the "Fairly sure" button was white text on no background, and subject rings, bars and edges vanished.
  `src/styles/r3-phone.css` gives a plain colour for each of the 18 places `color-mix()` was used, inside an
  `@supports not (color: color-mix(...))` block (`src/styles/r3-learning.css` ends with a block of the same
  kind for the ones added since). If you add a `color-mix()` anywhere, add its stand-in in such a block:
  `node scripts/r3-phone-check.mjs` fails until you do.
