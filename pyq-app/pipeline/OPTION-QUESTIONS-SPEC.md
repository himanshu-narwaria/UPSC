# Option questions: writing and checking spec

New practice questions made from the **options UPSC printed** in GS Paper 1, 2016–2026, newest year first.
They live in a separate section of the app, labelled "AI-written, not a UPSC question". A student will
revise from them with no answer key behind them, so **a wrong fact here does real harm**. When unsure, leave it out.

All paths are relative to `c:\Users\ROG\Himanshu Design\websites\Shreshtha\UPSC\pyq-app\`.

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
- A false statement must be false for a checkable reason (wrong body, place, date, direction, number), not
  by a vague twist.

Before finishing, count your shapes and fix the file if it breaks these limits.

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

## Revising an accepted year (a reviser agent)

Used to repair a year already accepted (first for 2026, whose shapes were too uniform).

Input `pipeline/work/option-questions/revise/<year>/<group>-plan.json`: the group's accepted questions in full,
each with a `todo`:

- `"keep"`: leave it, unless it breaks "Stay on the item" (then rewrite it about its item, or mark it `drift`).
- a target shape such as `"code 2 statements, 1 correct"`, `"code 3 statements, all correct"`,
  `"code 4 statements, 3 correct"`, `"how-many: None"`, `"how-many: Only one"`: rewrite the question into that
  shape. Cheapest safe ways: drop a statement (no new fact needed); swap a false statement for a true one about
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
 "fixed": {only for fix: the corrected fields, e.g. "explanation" or "options" or "stem"}}
```

`fix` is for small, certain corrections (a wrong year in the explanation, a loose word, an option made
clearly false). A fix may not change which option is the answer unless the original key was plainly wrong and
the corrected key is certain; say so in `problems`. Anything doubtful is `reject`. `web: true` when a live
web check confirmed the time-sensitive facts.

Final reply: counts of accept / fix / reject, blind-answer agreement rate, and the main reasons for rejects.
