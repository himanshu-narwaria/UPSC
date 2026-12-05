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
