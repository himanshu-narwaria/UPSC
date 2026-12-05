Notes from the "learning" stream of the third-review fixes (5 December 2026)
============================================================================

Plain text for the README, then notes for whoever merges.


FOR THE README
--------------

Replace the "Today" bullet under "What is in it" with:

- **Today**: a daily goal ring, day streak and exam countdown, then **one thing to do next** with its
  reason, and the button for **today's set** always on the first screen. The order: a mock whose clock is
  running; in the final 21 days the set itself; the five-day catch-up after a mock; revision when it is
  well behind; a mock or timed test that is due; CSAT when it has been left 4+ days; otherwise the set.
  The set is revision that is due, then new questions from the topic where practice pays most (two thirds
  from that topic, one third mixed from topics you have started). Revision comes first: all but 5 places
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
  The GS/CSAT tab is remembered. **Continue** reopens the last set where you stopped.
- **Mocks in the plan**: papers kept for mocks first, oldest of them first; then any paper you have met
  less than a fifth of, newest first; when none is left, a timed test on untried questions instead (GS mixed
  test, or the CSAT test sat longest ago), because a mock on a paper you have largely practised measures
  memory. Every 7-21 days up to the exam (14 without an exam date). A mock that reaches its date while four
  or more days of revision are waiting is **held**, for two weeks at most, and Today says to catch up first.
  Before a mock the start screen says about how many of its questions will come back in revision; after it,
  the result and Today plan the catch-up over five days ("Day 2 of 5: today's set, then 9 more"). A right
  answer marked "Fairly sure" in a mock no longer joins the revision queue (in practice it still gets its
  one check a week later): a full paper added about 15 of those on top of its mistakes.

In the "From the options" bullet, replace "added one paper at a time from 2026 backwards" and add:

  A year's questions stay **locked until you have sat that year's GS paper as a mock** (or stopped keeping
  it back: Me > Practice > "Keep the newest" > none). Each one is built from an option of a real question
  and shows that question with UPSC's answer afterwards, so doing them first gave the 2025 and 2026 mocks
  away. Questions answered before the lock keep their revision, with the UPSC question hidden until the mock
  is sat. An option answer counts as having **seen** its source question: the paper's card on Mocks and the
  mock's "new to you" score say how many were met that way. Its revision comes ten a day, most urgent first
  (by how late each is relative to its gap), and shows on Today and on Revise as well as on its own page.

In the "Timed tests" bullet, after the CSAT daily block: "The block is the one test that brings back CSAT
revision that is due, for about half of it (up to three of its five maths and reasoning questions, and on
every other block the passage with the most due questions), so a student who only uses the GS tab still
meets it, and still meets new CSAT questions."

In the "Repeated concepts in your plan" bullet add: "The set leaves out any question answered today or
yesterday, and the card is put away while revision comes first."

In "Checks" add: `node scripts/r3-learning-check.mjs` (the lock on From the options, option answers counted
as seen, mocks held for revision and the catch-up after one, the revision outlook, CSAT and the options
queue on Today and Revise, Today's first screen, the final weeks); `node scripts/r3-learning-shots.mjs`
(phone screenshots of Today, Revise, From the options and Mocks for a new and a 3-month student);
`npx vitest run --config scripts/r3-learning-sim/vitest.config.mjs` (the two 180-day simulations of the
daily plan, about a minute; results of the last run before and after these fixes are in
`scripts/r3-learning-sim/results/`).

Also for the README, under Today: "A mock or timed test whose time ran out while you were away is scored
on your next visit; Today and Mocks say so once, with a link to the result."


FOR WHOEVER MERGES
------------------

This branch already contains r3-data, r3-a11y and r3-phone (merged in that order after my own commit).
Conflicts resolved: `optionStore.ts` (imports: the data stream's version; my `dueOptIds` is intact),
`Home.tsx` (my layout, with the data stream's `<StorageWarning />` directly under the header) and `Me.tsx`
(imports only, a clash between the data/a11y and phone streams, none of it mine).

Edits outside my lane, all small:

- `src/lib/store.ts` (data): three lines in `applyAnswer`. A right "Fairly sure" answer in a mock, to a
  question not already in the queue, is passed to `nextSrs` with no confidence, so it is not queued. The
  attempt still records "fair". The data stream's own filing of expired mocks goes through the same function.
- `src/lib/optionStore.ts` (data): `dueOptIds` only (mine by the work order).
- `src/App.tsx` (a11y): `NO_HEADING` is now empty, as NOTES-a11y.md asked: `OptionPractice.tsx` has its own
  `h1` in each of its states, the question heading and no `role="status"` on the verdict.
- `scripts/plan-check.mjs` (1 check), `scripts/fixes-check.mjs` (1 check), `scripts/options-check.mjs`
  (4 lines): each reworded or re-seeded only where the new behaviour made it fail (a due mock is now
  Today's headline, not a card; "about 6 days behind" is gone; From the options is locked for a new student,
  so that script first sets "Keep the newest" to none).
- `vite.config.ts` (phone): three lines in `closeBundle`. On a checkout with Windows line endings
  (`git ls-files --eol index.html` shows `w/crlf`, which is what a fresh checkout on this machine gives)
  the built `dist/index.html` kept one CRLF, where Vite takes out the dev script after the plugin's own
  clean-up, and `r3-phone-check` failed on "the same line endings on every machine". The built page is now
  rewritten with LF before the service worker is stamped. The phone worktree did not show it only because
  its own copy of `index.html` had LF.
- `src/styles/r3-learning.css` ends with an `@supports not (color: color-mix(...))` block, as
  `r3-phone-check` requires for every `color-mix()`: stand-ins for my four, and for the a11y stream's two
  dark-theme `.options-badge` colours, which had none (an a11y/phone overlap that only shows when merged).
- New files, no owner: `src/lib/optionPlan.ts` (the lock, option answers as "seen", the daily share),
  `src/lib/mockNotice.ts`, `src/lib/r3-learning.test.ts`, `scripts/r3-learning-*.mjs`,
  `scripts/r3-learning-sim/`.
- Not touched: `concepts.ts` (the 2-day rule is `restedConcept` in `today.ts`, which wraps `nextConcept`),
  `types.ts`, `progressData.ts`, `Me.tsx`.

Things to know:

- `nextMock` returns more fields (`test`, `held`, `heldFor`, `behind`, `overdue`, `backlog`) and takes the
  option progress as an optional last argument. `dueIn` is null while a mock is held.
- `seenBefore` and `freshScore` take the option progress as an optional last argument. Without it they
  behave as before (the mentor screens call neither).
- `buildSection` takes `today` as an optional last argument (the CSAT block needs it).
- The option-question ids must keep the form `op-<UPSC question id>-<item>-<n>`: the lock and the "seen"
  count read the source question and year from the id, so that Today and Mocks need not load the 1.2 MB
  option bank. `r3-learning.test.ts` fails if any id in `public/data/options-bank.json` breaks the form
  (stream `content`: please keep it).
- A student who had already answered option questions of a year that is now locked keeps them: they show
  as "answered before", stay in that section's revision (UPSC question hidden), and the mock on that paper
  counts their source questions as seen.
- From the options is empty for a new student until the 2025 mock is sat (about day 55 to 70 in the
  simulations for a student who follows the plan). That is the price of not spoiling the mocks; the page
  says what opens it and how to open everything at once.
- A mock or test whose time ran out while the student was away (the data stream now scores it on the
  next visit) gets a one-time notice on Today and Mocks with a link to its result (`mockNotice.ts`).
- `localStorage` gains one small key, `pyq-mock-results-seen` (ids of mock results opened on this device,
  for the "ran out of time" notice). It is not in backups or sync: on a new device the notice can show
  once more for a mock of the last 14 days.


THE 180-DAY SIMULATIONS, BEFORE AND AFTER
-----------------------------------------

Same personas, seeds and recall models as the reviewers' (scripts/r3-learning-sim/, results/). The
personas do what the app tells them, as before. Numbers are for day 179 unless said.

Reviewer's default student (goal 20, GS tab only, 85% of days), sim3 "D1":
                                             before     after
  GS questions waiting in revision             840        446
  median days a GS revision was late            11          5
  full GS mocks sat                             11          4  (+1 GS mixed test; held on 51 study days)
  option questions answered while their
    paper was still kept for a mock        310 of 570   0 of 570
  repeated-concept answers within a day
    of the last answer                     21 of 65     0 of 51
  CSAT questions waiting / revised           173 / 0    56 / 153
  CSAT tried (outside kept papers)             39%        16%   (the block now gives half to revision)
  GS tried (outside kept papers)              100%        70%   (old papers are no longer sat as "mocks")
  minutes per study day                         54         48
  what the plan said about revision     "N days behind": true 4 of 87 times (5%)
                                        now: "back on schedule in about N days" true 9 of 9;
                                             "will not catch up" true 103 of 103
  the same student pressing "Revise N more" on 7 days in 10 (new persona C1): 48 waiting, 70 minutes a day

Critic's scenarios (five seeds each), GS waiting at day 179, before -> after:
  A reviewer's persona, mocks           810 -> 425     F fair persona, confidence in mocks   612 -> 159
  C fair recall, mocks                  759 -> 287     H fair + 20 extra after each mock      46 -> 22
  E FAIR PERSONA                        365 -> 83      L harsh recall, fair mock behaviour   545 -> 341
  M fair, no fix set                    294 -> 47      B, D, G, K (no mocks): unchanged (44, 12, 8, 10)
  new: N fair persona pressing "Revise N more" 7 days in 10: 16.   O reviewer's persona doing the same: 98.
  "N days behind" came true on its day 10 of 497 times for the fair persona (E); the new statements:
  "back on schedule in about N days" 24 of 34, "will not catch up in the next two weeks" 468 of 480.
  Across all fifteen scenarios the first is true 1,422 of 1,529 times (93%).

What the numbers do not show: a student at goal 20 with harsh recall who only ever does the set is still
400 to 450 behind at the exam after four mocks. The app now says so every day, with the numbers and the
button, instead of promising a date; it does not make the arithmetic work at 20 answers a day.
