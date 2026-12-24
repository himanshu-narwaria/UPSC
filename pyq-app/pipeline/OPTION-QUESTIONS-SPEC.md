# Option questions: writing and checking spec

New practice questions made from the **options UPSC printed** in GS Paper 1, 2016–2026, newest year first.
They live in a separate section of the app, labelled "AI-written, not a UPSC question". A student will
revise from them with no answer key behind them, so **a wrong fact here does real harm**. When unsure, leave it out.

All paths are relative to `pyq-app/`.

## Why

Of four options UPSC prints, three are distractors, and UPSC keeps asking about its own distractors later
(Nagarhole NP: wrong option 2017, a statement in 2020; Certificate of Deposit: 2019 then 2020; PET: 2021 then
2022). These questions make the student learn everything UPSC printed, not only the keyed answer.

## Input (writer)

`pipeline/work/option-questions/items/<year>/<group>.json`: a list of UPSC questions, each with `qid`,
`subject`, `topic`, `stem`, `options`, `answer`, `explanation` (study note, may be cut short), and `items`:

- `key` like `2026-gs-020:c` or `2026-gs-014:2`, `label`, `text`
- `role`: `wrong-option`, `correct-option`, `true-statement`, `false-statement`, or `split`
  (`split` = a statement/pair question not yet split: split it yourself into its statements, pairs or
  list rows, decide each one's truth from the answer and note, and treat each as an item, key `<qid>:<label>`)
- `why`: the reason a statement is true/false (statement items)
- `covered`: the item was already used by a newer year; write nothing for it
- `duplicateInYear`: same text appeared earlier this year; write nothing unless it adds a new angle

Taxonomy (subject and topic ids): `data/taxonomy.json`. Existing UPSC questions, to avoid copying:
`public/data/bank.json`.

## What to write

**Per item: one question by default, two only when the item is rich and the second tests a clearly
different fact, none when the item is too vague, too trivial or impossible to ask fairly** (log those in
`skipped` with a reason). Every question has one `primary` item; it may also use other items of the same
or other UPSC questions as further statements or distractors (`alsoUses`). Across the file, an item is
primary for at most 2 questions.

- **wrong-option / false-statement** (best material): ask what the thing really is: where, who, what it
  does, which body or law, which period, which state, which river. The corrected truth behind a false
  statement is a good question.
- **correct-option / true-statement**: the UPSC question already tested this fact. Ask a **different**
  fact about the same thing. Never the same fact reworded.
- **Stay on the item.** The question must be about the thing the item names (the raga, the commission, the
  port, the species, the scheme), so that a student who studied that item is the one who gets it right. The
  item's subject must appear in the stem or be the answer. Do not slide to a neighbouring topic because it is
  easier to write (an item on spindle-whorls is not a licence for a general Harappan-crafts question that never
  mentions spinning). If the item is a judgement or a fragment with no nameable subject, skip it.
- **Never recreate a UPSC question.** Not the source question and not any other in the bank. If your idea is
  what some PYQ asked, choose another angle.
- The question must be answerable from standard preparation (NCERTs, Laxmikanth-level polity, standard
  geography/economy texts, official sites for schemes and organisations). No trivia nobody could study for.
- One unambiguous right answer. For "how many" and code questions, every statement must be clearly true
  or clearly false; no "partly true".

### Formats and how to write them

Use the app's format ids. Aim for this mix across your file (UPSC 2023–2026): about 25% `direct`,
40% `statements-code`, 18% `statements-how-many`, 10% `statement-reason`, 7% `pairs-code` / `pairs-how-many`.
Statement formats are the natural way to use several items in one question.

Keep UPSC's exact layout, in Markdown, with a blank line between parts:

- `direct`: one-line question; four options of the same kind and similar length.
- `statements-code`:
  `"With reference to X, consider the following statements:\n\n1. ...\n\n2. ...\n\n3. ...\n\nWhich of the statements given above is/are correct?"`
  options like `"1 only"`, `"1 and 2 only"`, `"2 and 3 only"`, `"1, 2 and 3"`. Or a list `"I. ...\n\nII. ..."`
  then `"Select the correct answer using the code given below."` (codes `"I and II only"` …).
- `statements-how-many`: statements or a list, then `"How many of the above statements are correct?"`
  (or "How many of the above are …?"); options exactly `"Only one"`, `"Only two"`, `"All three"`, `"None"`
  (with four items: `"Only one"`, `"Only two"`, `"Only three"`, `"All four"`).
- `statement-reason`:
  `"Consider the following statements:\n\n**Statement I:**  \n...\n\n**Statement II:**  \n...\n\nWhich one of the following is correct in respect of the above statements?"`
  options exactly:
  a `"Both Statement I and Statement II are correct and Statement II explains Statement I"`,
  b `"Both Statement I and Statement II are correct but Statement II does not explain Statement I"`,
  c `"Statement I is correct but Statement II is not correct"`,
  d `"Statement I is not correct but Statement II is correct"`.
- `pairs-how-many` / `pairs-code`: a Markdown table
  `"Consider the following pairs:\n\n|  | Column A | Column B |\n|---|---|---|\n| 1. | ... | ... |\n| 2. | ... | ... |\n| 3. | ... | ... |\n\nHow many of the pairs given above are correctly matched?"`

**Vary the shape, or the pattern becomes the answer.** The first batch (2026) had exactly two true statements
out of three in 89 of 101 code questions, and "None" was never the answer to a how-many question: a student
could score without knowing the facts. UPSC's own 2023-2026 code questions are spread across two, three and four
statements with one, two or all correct ("all" is right about 40% of the time). So, across your file:

- `statements-code`: about 25% two-statement questions (options exactly `"1 only"`, `"2 only"`,
  `"Both 1 and 2"`, `"Neither 1 nor 2"`), about 60% three-statement, about 15% four-statement. No single
  (statements, number correct) shape above 35% of your code questions. All statements correct in 25-40% of
  them; only one correct in 15-25%. In a two-statement question "Neither" may be the answer now and then.
- `statements-how-many` / `pairs-how-many`: "None" is the answer in about 15%, "Only one" in about 20%,
  all correct in about 20%; the rest in between.
- **Count each size on its own.** With three rows the answers are None / Only one / Only two / All three; with
  four rows they are Only one / Only two / Only three / All four. Before the December 2026 repair "Only three"
  was the answer in 28 of the 47 four-row questions while the three-row ones were even, so the tell hid inside
  an overall count that looked fine. Spread the answers about evenly within each size.
- A false statement must be false for a checkable reason (wrong body, place, date, direction, number), not
  by a vague twist.

Before finishing, count your shapes and fix the file if it breaks these limits.

`build_options.py --strict` enforces the floor (rules in `option_balance.py`; run it alone to see the table): for
how-many questions of each size, per year and for all years together, no answer may be right in more than 40%
of a set of 12 or more, and in a set of 20 or more every answer on offer must be right in at least 10%; no code
shape above 35% of a year's code questions; no answer letter above 35% of a year. Statement-I/II answers are
reported, with a warning above 45% (2026 stands at 14 of 28 on (a): keep new ones off (a)).

**Answer letters**: keep a, b, c, d about equally common across your file (count them before finishing). For
how-many questions vary which count is right; do not let "Only two" dominate.

**Distractors**: same category and similar length; the other options and statements of the same UPSC
question are often ideal. No give-away absolutes unless they are the point, no one option much longer.

### Explanation

In the style of `pipeline/EXPLAIN-SPEC.md`: 50–150 words; key idea first; every statement or pair in turn,
one short line each with **bold** verdict (`**1 is correct.**`); for direct questions why the answer is right
and why tempting wrong ones are wrong. End with one line naming the UPSC source, e.g.
`*Made from option (c) of UPSC 2026 GS Q20.*`

### Accuracy

- Only facts you are sure of. Do not invent article numbers, dates, figures, names.
- `facts`: every claim the answer depends on, each with a `basis`: a constitutional article, act and section,
  NCERT book and chapter, or an official URL. A claim you cannot ground: leave it out of the question.
- **Time-sensitive facts** (schemes, indices, rankings, office-holders, summits, organisations' members,
  places in the news, anything that changes): check on the web (WebSearch / WebFetch; if they are deferred,
  load them with ToolSearch) against an official or primary source, put the URL in `basis`, and set
  `asOf` ("November 2026"). Prefer asking stable facts about such items (founding, purpose, location, parent
  body) over volatile ones (latest rank, current count).
- If the source question's note looks doubtful, do not build on the doubtful part.
- Never a basis (learnt in 2021): Wikipedia, a search snippet, a page's AI-written summary (Britannica now
  shows "Quick Summary" and "Top Questions" blocks marked "AI can make mistakes": use only the signed article
  text; a Britannica page with no article is not a basis). Counts
  that differ between references (species in a family, caves at a site) stay out of statements and are hedged
  or left out of explanations.

## Output (writer)

`pipeline/work/option-questions/drafts/<year>/<group>.json`, rewritten **after every 10 or so questions**
(long runs can be cut off; saved work survives):

```json
{
  "year": 2026, "group": "economy",
  "questions": [
    {
      "id": "op-2026-gs-088-b-1",
      "primary": "2026-gs-088:b",
      "role": "wrong-option",
      "itemText": "Banking access, GDP contribution, and Financial literacy",
      "alsoUses": ["2026-gs-088:d"],
      "subject": "economy", "topic": "<topic id from taxonomy>", "format": "statements-code",
      "stem": "...", "options": {"a": "...", "b": "...", "c": "...", "d": "..."}, "answer": "c",
      "explanation": "...",
      "facts": [{"claim": "...", "basis": "RBI press release, https://..."}],
      "asOf": null
    }
  ],
  "skipped": [{"key": "2026-gs-020:a", "reason": "..."}],
  "splitItems": [{"key": "2026-gs-003:1", "text": "...", "role": "true-statement"}]
}
```

Id: `op-<source qid>-<item label>-<n>`, e.g. `op-2026-gs-014-2-1` for statement 2.
Valid JSON, UTF-8. Final reply: counts (items, questions, skipped), format mix, answer-letter counts, and any
doubts, one line each. Do not paste the questions back.

## Critic (a second agent, before the checker)

From 2023 on, a critic reviews each writer's draft before the checker sees it. Its job is quality, not a second
fact check (the checker does that, for the critic's lines too).

- **Scores.** Each question is scored 1 to 5 on `onItem` (about its item), `upscLike` (UPSC's wording and level,
  answerable from standard preparation), `distractors` (plausible, same kind, false for a checkable reason, the key
  not the longest), `answerClean` (one defensible answer, nothing overtaken since the source year) and `teaching`
  (the explanation teaches the corrected fact).
- **Verdict.** `keep` (all 4 or 5; nothing changed, no rewriting for taste); `improve` (only the fields replaced, in
  full, each new claim with a basis, web-checked and dated if time-sensitive; the id stays); `drop` (cannot be made
  good honestly). The critic also looks across the file for duplicates (inside it, in accepted years, in the
  bank), the answer pattern after its changes, and outright leaks with an honest other angle.
- **Files.** The critic writes `critic/<year>/<group>.json` (`{"reviews": [{"id", "scores", "verdict", "problems",
  "changes"}], "summary"}`). `python option_critic.py <year> [<group>]` keeps the writer's draft as
  `critic/<year>/<group>-writer.json`, writes the improved draft to `drafts/<year>/<group>.json` (a dropped question
  goes to `skipped`), writes `check/<year>/<group>-critic-changes.md` for the checker's pass 2, and prints the
  verdicts, the draft's average scores and the year's answer pattern. Rerunning starts again from the writer's
  draft. Then `option_blind.py` and the checker, as below.
- **After the checker (learnt in 2022).** A checker's fix may correct a word, a figure, a date, the explanation,
  sources or `asOf`, but not write a whole new statement or option: nobody else would check it. If a statement
  must be replaced, the checker rejects, or a second checker answers the fixed version blind before it goes in.
  A blind miss the checker then resolves in favour of the key goes to a second blind checker too: if that one also
  misses, the question misleads and stays rejected; if it agrees, record it in `check/<year>/overrides.json`.
- **Start the checker with the brief alone (learnt in 2020).** A launch prompt that names questions to weigh
  ("the key moved from a to c", "the 2022 notification") tells the checker something before its blind pass, and
  that answer is no longer blind. Launch with the brief only; when the blind answers are saved, send the writer's
  doubts, the critic's changes and any overlaps as a second message. If a prompt did name questions, each of them
  gets a fresh blind answer from another agent that sees only the stem and options (no web, no other file); a
  miss is a reject.
- **Across groups (learnt in 2021).** Groups are written apart, so two can test the same facts (Article 18 came up
  in polity and in current affairs). The last checker compares its group with the year's other drafts; where most
  statements repeat, keep the question that is closest to its item and reject the other in `overrides.json`.

## Revising an accepted year (a reviser agent)

Used to repair a year already accepted (first for 2026, whose shapes were too uniform).

Input `pipeline/work/option-questions/revise/<year>/<group>-plan.json`: the group's accepted questions in full,
each with a `todo`:

- `"keep"`: leave it, unless it breaks "Stay on the item" (then rewrite it about its item, or mark it `drift`).
- a target shape such as `"code 2 statements, 1 correct"`, `"code 3 statements, all correct"`,
  `"code 4 statements, 3 correct"`, `"how-many: None"`, `"how-many: Only one"`, `"how-many: All four"`: rewrite
  the question into that shape. Cheapest safe ways: drop a statement (no new fact needed); swap a false statement for a true one about
  the same item, or a true one for a false one (the corrected truth goes in the explanation); add a statement.
  Every new or changed claim needs a `facts` entry with a basis, web-checked if time-sensitive.
  Keep the question on its item, keep the wording UPSC-like, and rewrite options, answer and explanation to
  match. If the target shape cannot be reached honestly for this question, leave it and say why.

Keep the answer letters about equal across the questions you change. Output
`pipeline/work/option-questions/revise/<year>/<group>.json`, saved every 10 or so questions:

```json
{"year": 2026, "group": "economy",
 "revised": [ {the full question record with the same "id", changed fields rewritten} ],
 "unchanged": [{"id": "...", "why": "target shape not reachable honestly: ..."}],
 "drift": [{"id": "...", "why": "never touches its item; no fair rewrite"}]}
```

Revised questions are checked like new ones (blind pass, then fact pass). A revised question replaces the
accepted one only if its checker agrees; otherwise the accepted one stays.

**Same id or new id.** A revision that changes the stem, the options or the key gets a new id (the next free
number for its item): the student's earlier answers were to different text and must not count. A revision that
changes only the explanation, the sources or the "as of" date keeps its id, with the student's answers, notes
and flags. So fix a wrong line in an explanation without touching the stem.

**Rounds.** The first repair of 2026 used `revise/2026/` and `check/2026/` directly. Every later pass has a name
and its own sub-folders, so earlier passes stay as the record of what they did:

```
python option_revise_plan.py <year> --round r3          # revise/<year>/r3/<group>-plan.json
  (reviser) -> revise/<year>/r3/<group>.json
python option_revise_accept.py <year> --round r3 --blind  # check/<year>/r3/<group>-rev-blind.json, -rev-sources.json
  (checker) -> check/<year>/r3/<group>-rev-blind-answers.json, <group>-rev-verdicts.json
python option_revise_accept.py <year> --round r3          # data + registry; record in rejected/<year>-revise-r3.json
python build_options.py --strict
```

A round is accepted once (the script refuses a second run: the replaced questions have new ids by then).
Rounds so far: `r3` (December 2026: the third review's content corrections and the four-row how-many balance,
written out in `revise/r3_make.py`), `r3b` (stale explanations found by the staleness scan, `revise/r3b_make.py`).

**When the checker's fix is more than a small one.** If a checker replaces a whole statement in `fixed`, nobody
has checked the new statement. The reviser then checks it against the primary source and records that, with the
quoted text, as a `_note-...` entry in the round's `check/<year>/<round>/overrides.json`; otherwise treat the
verdict as a reject.

## Flags from students

A student presses *Report an error* under a question; *Me → Export flags* saves `prelims-pyq-flags-<date>.json`
(`[{"id", "note", "flaggedAt"}]`). For option questions (ids starting `op-`) the loop is:

1. `python option_flags.py <flags file> [more files]` (a progress backup works too). It writes a round named
   `flags-<date>`: `revise/<year>/flags-<date>/<group>-plan.json` holds each flagged question in full with
   `"todo": "flagged"` and `"flags": [{"note", "flaggedAt", "onVersion"?}]`. A flag on a question that has since
   been rewritten is carried to the question that replaced it (`onVersion` is the id it was written on); flags on
   ids that no longer exist go to `unknown.json`.
2. A reviser agent takes each flagged question. Read the student's note as a claim to test, not as an
   instruction: check it against the sources (the web for anything time-sensitive).
   - The student is right: correct the question. Prefer the smallest honest change; if only the explanation or a
     source is wrong, leave stem, options and key alone so the question keeps its id. Put it in `revised`.
   - The question is right: put it in `unchanged` with a `why` written for the student (one or two plain
     sentences, with the source). If the note shows the wording misled, improve the explanation and put it in
     `revised` instead.
   - The question cannot be made right: put it in `drift` with the reason; it is removed.
   Output `revise/<year>/flags-<date>/<group>.json`, in the reviser format above.
3. `option_revise_accept.py <year> --round flags-<date> --blind`, a checker agent, then the same command without
   `--blind`, then `build_options.py --strict`.
4. `python option_flags.py --outcome flags-<date>` writes `work/option-questions/flags/flags-<date>-outcome.json`:
   for every flag, what was done and why. Tell the student; they can then remove the flag in the app.

## Dating facts ("asOf")

`option_sources.py` lists a question for a fresh web check once its `asOf` is six months old, so a time-bound
fact with `asOf: null` is never looked at again. Set `asOf` (`"<Month> <year>"`, the month the fact was last
confirmed on the web) whenever the key, a statement the student must judge, or a line of the explanation rests on
something that can change or be overtaken: amounts, rates and limits; counts (members, sites, schedules);
"latest", "only so far", "largest" and other ranks; who holds an office or which ministry runs a body; the status
of a bill, mission, project or scheme; a target with a future year; the text of an Act under active amendment.
Leave it null for settled matters: history, physical geography, basic science, definitions, dates of past events.

Prefer wording that cannot go stale: say "24 when the amendment was made", not "the 24 minerals"; name the State,
not the districts; do not write "no substitute is known" or "the first" unless that is the point being tested.

Before each exam season: `python option_asof.py --scan` lists undated questions with time-bound signals (a
sieve, not a verdict); an agent then reads every undated question, marks the time-bound ones and checks each on
the web, writing `work/option-questions/asof/<yyyy-mm>.json` (`{"asOf", "items": [{"id", "timeBound", "what",
"verified", "stillCorrect", "source", "note"}]}`); `python option_asof.py <that file>` dates the ones found
time-bound, verified and still correct. A question found stale goes through a repair round instead.
`asof/2026-12.json` is the December 2026 scan.

## Checking (a different agent)

The checker works in two passes and must not look at answers or explanations in pass 1.

1. **Blind pass.** Read `pipeline/work/option-questions/check/<year>/<group>-blind.json` (stems and options
   only). Answer every question as a well-prepared candidate would, using the web for anything time-sensitive.
   Record `blindAnswer` and a one-line reason. Save this to `<group>-blind-answers.json` before pass 2.
2. **Fact pass.** Now read the full draft. For every question check: the key matches your blind answer (if
   not, work out who is right); every claim in stem, options and explanation is true and grounded; exactly one
   option is right; the format follows the spec; it does not copy a UPSC question; it stays on its item (see "Stay on the item":
   a question that never touches its item's subject is a `reject`); time-sensitive facts are
   dated and sourced (re-check them on the web).

Verdict per question, in `pipeline/work/option-questions/check/<year>/<group>-verdicts.json`:

```json
{"id": "...", "blindAnswer": "c", "verdict": "accept | fix | reject", "web": true,
 "problems": "what is wrong (empty if accept)",
 "fixed": {only for fix: the corrected fields, e.g. "explanation" or "options" or "stem"},
 "leak": "outright | partial | none", "why": "one line for the leak verdict (see Leak check)"}
```

In pass 2 also do the **leak check** (last section): does the stem reveal the source question's key? For a
revision, `<group>-rev-sources.json` has the source questions.

`fix` is for small, certain corrections (a wrong year in the explanation, a loose word, an option made
clearly false). A fix may not change which option is the answer unless the original key was plainly wrong and
the corrected key is certain; say so in `problems`. Anything doubtful is `reject`. `web: true` when a live
web check confirmed the time-sensitive facts.

Final reply: counts of accept / fix / reject, blind-answer agreement rate, and the main reasons for rejects.

## Leak check: does the question give away its source question's answer?

A student may meet an option question before sitting its source paper as a mock. If the option question states
the fact the UPSC question asked for, that UPSC question is spoiled. The checker records this for every question;
`option_leak.py <year>` writes `check/<year>/<group>-leak.json` (each question's stem and options beside its
source question, that question's key, and the truth of each of its statements) to audit a whole accepted year.

Read only the option question's **stem and options**, as the student sees them before answering (not the
explanation). Count only what they **assert as given**: the lead-in ("With reference to the Nature Restoration
Law of the European Union ..."), what a direct question presupposes ("Which Part of the Constitution deals with
its short title, commencement and repeals?" presupposes that such Articles exist), and column headings.
A numbered statement or a pair that the student has to judge true or false asserts nothing, and neither does a
wrong option.

- `outright`: after reading it, the student could mark the source question's key with no other knowledge. It
  states or presupposes the fact that is the source's answer, or settles enough of the source's statements or
  pairs that only the keyed option is left.
- `partial`: it settles one or more of the source's statements or pairs, or rules out one or two of its options,
  but more than one option is still possible.
- `none`: it leaves the source question as hard as before. Naming the source's topic is not a leak.

Verdict: `"leak": "outright" | "partial" | "none"` and a one-line `"why"` (empty for none), in the question's
verdict record, or for an audit in `check/<year>/<group>-leak-verdicts.json` as `[{"id", "leak", "why"}]`.
`option_leak.py --report` counts them (it follows a question to its new id when a round replaced it). A leak is
**recorded, not rejected**: the app marks a year whose paper is kept for a mock, warns the student, and hides the
source question until that mock is sat. A writer should still avoid an outright leak when another honest angle on
the item exists.

The December 2026 audit of all 570 questions: 102 flagged (14 outright, 88 partial); list in
`work/option-questions/leak-report.json`. The 2024 questions (added 6 December 2026) were judged by their checkers
instead: of the 274 accepted, 3 outright and 28 partial leaks were recorded (`leak` in each verdict). The 2023 questions
(added 9 December 2026, the first year through the critic): of the 260 accepted, 0 outright and 20 partial (one was
withdrawn on 24 December 2026, overtaken by the 107th Amendment). The 2022 questions (added 9 December 2026): of the 253 accepted,
0 outright and 14 partial (the checkers removed 3 outright leaks by trimming stems). The 2021 questions (added
22 December 2026): of the 285 accepted, 0 outright and 20 partial. The 2020 questions (added 24 December 2026): of
the 324 accepted, 3 outright and 30 partial. The 2019 questions (added 24 December 2026): of the 318 accepted, 3 outright
and 30 partial. The 2018 questions (built 24 December 2026): of the 320 accepted, 1 outright and 20 partial.
