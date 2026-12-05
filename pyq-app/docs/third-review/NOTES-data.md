# Notes from stream `data` (local data safety), third-review fixes, 5 December 2026

Two parts: text for the README, then what the person merging the six branches needs to know.

## 1. Text for README.md

### In "Using it", replace the two bullets about Import/Undo and several tabs with:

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

### In the "Checks" paragraph, extend the `npm test` entry and add the new script:

`npm test` (scoring, revision, streak, daily-set and analysis logic, and the store itself run as several
tabs over stand-ins for localStorage and IndexedDB: undo, merging, late mocks, CSAT fresh problems, tabs
in separate browser processes saving at the same instant, a browser with no IndexedDB, storage that is
full, mocks that run out of time away from their page, a device clock set forward or back);
`node scripts/r3-data-check.mjs` (third review, local data safety, in a real browser: Undo is withdrawn
after any later work and exact otherwise, mocks and timed tests that run out of time while the app is
closed or on another screen, three tabs answering at once, no IndexedDB, storage full and the warning on
Today, impossible revision dates);

### Under "What is in it" / the code map, if the README lists the files in `src/lib/`:

- `tabStore.ts`: one saved copy of progress kept safe across tabs (localStorage copy written at once,
  IndexedDB copy shortly after, both merged on load, other tabs' saves folded in and never lost). Both
  `store.ts` (UPSC progress) and `optionStore.ts` (From the options) are built on it.
- `kv.ts`: IndexedDB through idb-keyval, made safe for browsers that have no IndexedDB.
- `storageHealth.ts`: whether saving is working, for the warnings on Today and Me.

## 2. For the person merging

### Edits outside my lane (all small)

- `src/main.tsx` (stream `phone` owns its load-failure screen): one import and one call in the success
  path, `startMockClocks((mock) => mockQuestions(bank, mock))`, before the first render. Without this call
  nothing files expired mocks; keep it if `main.tsx` is rewritten.
- `src/pages/Home.tsx` (stream `learning`): one import and one line, `<StorageWarning />`, directly under
  the header. It renders nothing unless saving is failing. If Today is restructured, keep it near the top.
- `src/pages/Me.tsx` (shared): import, undo and reset handlers only. `actions.importProgress(data, how,
  options)` and `actions.resetAll()` now do both stores in one step and resolve to whether an undo copy
  could be kept; the texts say "nothing new" instead of "answer anything new", and say there is no Undo
  when the browser cannot keep one. The effect that re-checks the Undo offer now runs on every progress
  change, not only when the number of answers changes.
- `src/styles/r3-data.css`: `.storage-warning` only.

### API changes other streams may trip over

- `optActions.importFrom`, `optActions.reset`, `optActions.undoImport` and `optActions.forgetUndo` are
  gone. Imports, resets and Undo go through `actions.importProgress` / `actions.resetAll` /
  `actions.undoImport` in `store.ts`, which handle both stores and keep **one** undo record
  (`pyq-progress-before-import` in IndexedDB) holding both. The key `pyq-options-before-import` is no
  longer written or read; a leftover one is deleted when the app loads.
- `store.ts` and `optionStore.ts` no longer import `idb-keyval` directly: `store.ts` imports `del, get,
  set` from `./kv` (same signatures). `optionStore.ts` imports none.
- Both stores' saving code (`mutate`, `saveIdb`, `syncFromDisk`, the load and the listeners) moved into
  `src/lib/tabStore.ts`. In each store `mutate` and `saveIdb` still exist as local names, so the
  `clearDevice` functions are textually unchanged.
- `cleanProgress(data, report, today?)` and `cleanOptProgress(data, today?)` take today's day number as an
  optional last argument. Without it they behave as before, except that an impossible revision date
  (before 2020 or after about 2500) becomes a real day and a From the options step outside 0-4 is clamped.
- `StorageHealth` has a new field `idbFailed`. `useStorageHealth` is still exported from `store.ts`.

### Stream `sync`: three things that touch your fixes

1. **`clearDevice` must give the emptied copy a newer epoch** (or other tabs must be gone first). A tab that
   hears another tab's save now folds it in and, if it still holds more, saves the union **at once**. An
   empty copy with the same epoch therefore gets the other tab's full progress written straight back over
   it, where before that happened only on that tab's next change. With a newer epoch the other tabs take
   the empty copy and write nothing (this is how "Delete all my progress" already works across tabs, and
   it is tested: "a reset in one tab at the same moment as an answer in another stands").
2. **The undo copy**: `forgetUndoCopy()` is exported from `store.ts` for `clearDevice` to call. There is
   only that one record now; deleting `pyq-options-before-import` as well is harmless.
3. **Mocks and sync**: a device now files any running mock whose time is over, including one that arrived
   by sync from another device. So that the device the mock was sat on still wins: an automatic filing
   does not change the mock's "last changed" stamp, a mock in an imported file is filed before it is
   merged, and when two filed copies of one mock disagree about an answer, the answer log follows the copy
   of the mock that wins (`mergeProgress`). `adoptSynced` gets its copy already merged by `rows.ts`, so
   there the incoming mock cannot be filed first; if a pulled mock row can be "running and past its time",
   file it (or leave it out) before merging. What is not covered: an answer that was *cleared* on the
   first device after the second device's last sync can stay in the answer log from the second device's
   filing.
   `src/lib/cloud/account.ts` still imports `idb-keyval` directly; in a browser without IndexedDB those
   calls throw on the spot. Importing `get, set, del` from `../kv` instead makes them fail as ordinary
   rejected promises.

### Stream `learning`

- If you change `applyAnswer` in `store.ts` (a right "Fairly sure" answer in a mock), note that mocks are
  now also filed by `fileMock(..., byStudent: false)` from the store's own clock, through the same
  `applyAnswer`.
- A mock that was scored while the student was away now simply appears among the sat papers. Mocks or
  Today could say so once ("Your 2024 GS mock ran out of time on 4 Dec and has been scored: see the
  result"); I did not add that because both screens are yours. The running-mock notice on Mocks is now
  only ever shown for a mock whose time is really still running.
- `scripts/r3-data-check.mjs` practises From the options through its home page. If a year is locked until
  its mock is sat, the script notices that it cannot start and saves those answers the way a second tab
  would instead (it prints which it did).
- `cleanOptProgress` is mine, `dueOptIds` is yours: I did not touch `dueOptIds`.

### Behaviour worth knowing

- **Undo is decided by content, not by time.** The undo record holds a print (`workPrint` /
  `optWorkPrint`) of each store just after the import or reset; Undo is offered only while the current
  prints are identical. Settings are not part of the print. An undo record written by the previous version
  has no print and is discarded on first look (as the version before treated undated ones), so an Undo
  that was on offer when the app is updated is lost.
- **A wrong device clock.** Revision dates more than one ladder step past today are pulled back when the
  app loads, but only if most answers are dated before today; if most are dated after it, the clock has
  more likely been set back (a dead clock battery) and nothing is pulled. Answers dated in the future
  keep their dates: an answer's time is part of its identity when copies are merged (tabs, backups,
  sync), so changing it would duplicate answers. Until the real date passes them they still count as the
  "latest" answer to their questions and show on a future day in the calendar.
- **The stored text is cleaned in memory, not rewritten on load.** After loading, localStorage can still
  show an uncleaned value (for example a far-off revision date) until the next change is saved. Scripts
  that read localStorage straight after a reload see that; the app does not.
- **Tabs working through the same practice set** share the set's place (`pyq-session`), so a click in one
  tab can land on a question another tab has just answered and not be a new answer. That is about the
  session, not the saved progress: every answer any tab saved is kept (checked in section C of the
  script).
