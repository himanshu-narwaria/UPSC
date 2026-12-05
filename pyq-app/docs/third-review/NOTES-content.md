# Stream `content`: notes for the merge (third review, 5 December 2026)

Everything here is about the "From the options" questions (`data/option-questions/`, the option scripts and spec
under `pipeline/`, `public/data/options-bank.*`). No file in `src/` was edited.

## Text for README.md

Replace the "Upkeep:" sentence in the `data/option-questions/<year>-gs.json` bullet of "Rebuilding the data" with:

```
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
    the UPSC question they were made from (102 of 570 in December 2026; harmless while a year's option questions
    stay locked until its mock is sat).
```

And add to the "Checks" paragraph: `node scripts/r3-content-check.mjs` (the corrected option content, the
answer-pattern check, the leak verdicts, the flag loop on a throwaway copy, and the rewritten questions in the
built app; needs `npm run build` first and the pipeline's Python).

In the feature list, the "From the options" bullet can end with: "A report you export from *Me* is read by
`pipeline/option_flags.py`, checked, and answered: fixed, or left with the reason."

## How to handle a student's flags (the steps)

Run from `pyq-app/pipeline` with the pipeline's Python.

1. The student opens **Me → Questions I flagged → Export flags** and sends the file
   `prelims-pyq-flags-<date>.json` (a full progress backup also works: its flags are read).
2. `python option_flags.py path/to/prelims-pyq-flags-2027-01-15.json`
   (several files may be given; `--round <name>` to name the round; `--dry-run` to see what it would write).
   It prints the plan files, e.g. `work/option-questions/revise/2026/flags-2027-01-15/polity-plan.json`.
   Flags on UPSC questions are counted and left alone (those are fixed in the UPSC data files). A flag on a
   question that has since been rewritten follows it to the new question.
3. Give each plan to a reviser agent with the spec section "Flags from students". It writes
   `revise/<year>/<round>/<group>.json`: corrected questions under `revised`, questions that are right under
   `unchanged` with a reason written for the student, hopeless ones under `drift`.
4. `python option_revise_accept.py <year> --round <round> --blind`, then a **different** agent as checker
   (spec: "Checking"), which writes `check/<year>/<round>/<group>-rev-verdicts.json`.
5. `python option_revise_accept.py <year> --round <round>`, then `python build_options.py --strict`, then
   `npm run build`.
6. `python option_flags.py --outcome <round>` writes `work/option-questions/flags/<round>-outcome.json` and
   prints, for each flag, what happened. Tell the student; they remove the flag in the app.

## For the person merging

- **17 questions have new ids** (their stem changed): the map is in
  `pipeline/work/option-questions/rejected/2026-revise-r3.json` and `2025-revise-r3.json` (`replaced`). Answers,
  notes, flags and revision dates a student has under the 17 old ids stay in their store but point at nothing.
  The pages I checked ignore them (`OptionsHome` filters by the bank, `validOptSession` drops them, and
  `scripts/r3-content-check.mjs` opens a saved set that names a replaced id). If stream `learning` added new
  counts over `dueOptIds` or option attempts (a badge, Today), they should count only ids that are in the bank.
- **`public/data/options-bank.js` / `.json` were rebuilt** by `build_options.py --strict`. If stream `phone`
  changed how these files are produced or named, run `build_options.py --strict` again after the merge; the data
  of record is `data/option-questions/*.json`.
- `build_options.py --strict` now also fails on a skewed answer pattern or an unreadable `asOf`. It passes on
  the merged data as long as no other stream edits option questions.
- The option scripts now run under `python -I` (they add their own folder to the import path).
  `option_revise_plan.py` no longer reshapes code questions when the year is already inside the spec's limit, and
  plans four-row how-many questions; `option_revise_accept.py` refuses to accept a named round twice.
- `scripts/r3-content-check.mjs` finds Python at `pipeline/.venv` (walking up from the current folder) or takes
  `PYTHON=<path>`.

### `src/` work this stream did not do (ask stream `learning` or do after the merge)

- **A flagged option question should open on a tap.** On Me, "Questions I flagged" links UPSC questions but an
  `op-` id is only shown with a badge. It should open that question in the options practice screen.
- **A flagged question should be set aside from revision** until it is answered, so the student is not drilled on
  a fact they believe is wrong (`dueOptIds` in `optionStore.ts`).
- **After a fix**, the app has no way to tell the student "your report on X was answered". The outcome file from
  `option_flags.py --outcome` has the text; a small "answered reports" list fed from the options bank (for
  example a `fixedFrom` field on a replaced question) would close the loop inside the app.
- **Leaks rely on the year lock.** 14 option questions give away their source question's answer outright and 88
  partly (`pipeline/work/option-questions/leak-report.json`). They were not rewritten, as agreed, because a year's
  option questions are to stay locked until its mock is sat. If that lock is ever removed or made optional, hide
  at least the 14 outright ones for unsat years.

### Known and left

- Statement-I/II answers in 2026: (a) is right in 14 of 28. The build prints a "watch" line; not rebalanced in
  this round (it was outside the review's finding). New 2026 Statement-I/II items should avoid (a).
- `option_sources.py` (run 5 December): 16 source links are dead and 28 unreachable out of 782; the facts were
  checked when written, but the links should be replaced in a later round
  (`pipeline/work/option-questions/sources-report.json`).
- Watch at the next check (dated December 2026, so `option_sources.py` will list them by June 2027):
  `op-2026-gs-046-3-2` (LVM3 moves to the C32 stage with flight M7), `op-2026-gs-062-3-1` (a Maharashtra
  amendment to BNSS s.173 awaits assent), `op-2025-gs-066-2-2` (worded around the Fifteenth Finance Commission;
  the explanation now adds the Sixteenth), `op-2026-gs-061-1-1` (Maitri Setu not yet open to traffic).
