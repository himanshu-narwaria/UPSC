# CSAT mock paper: writing and checking spec

Full mocks of GS Paper II (CSAT), 80 questions each: one for Prelims 2027 (7 December 2026), then a second for
2027 and one each for 2028 and 2029 (9 December 2026; see "The later papers"). Every question and passage is
AI-written and shown as "AI-written mock, not a UPSC question". Students sit a paper for two hours and learn from
the worked solutions, with no official key behind them, so **a wrong key here does real harm**: a student who
solved it right is told they were wrong. When a question can be read two ways, it is not used.

All paths are relative to the `pyq-app/` folder of this repository. Steps:

```
python pipeline/mock_csat.py plan          # work/mock-papers/csat/plan/<group>.json, one per writer
  (writer)  -> work/mock-papers/csat/drafts/<group>.json
python pipeline/mock_csat.py blind <group> # check/<group>-blind.json, after that group's writer has finished
  (checker) -> check/<group>-blind-answers.json, check/<group>-verdicts.json
python pipeline/mock_csat.py accept        # data/mock-papers/mock-2027-csat.json, with every check
node scripts/mock-build.mjs                # the paper a student opens
```

For a later paper add `--paper 27b`, `--paper 28` or `--paper 29` to each `mock_csat.py` command. Its files are
in `pipeline/work/mock-papers/csat-27b/` (or `csat-28/`, `csat-29/`) in place of `csat/`, and its slots begin
`cs27b-`, `cs28-` or `cs29-`. Below, `<work>` stands for that folder.

## What the paper is

CSAT is qualifying: 80 questions, 2.5 marks each, a third of that (0.83) off for a wrong answer, 200 marks, and
a candidate must score 33% (66.67 marks) or the GS paper is not even marked. So the mock's job is to show a
student where they stand against that line and to teach the methods. It is not about predicting content.

Measured from the 2022-2026 papers in `public/data/bank.json` (`paper == "csat"`):

| Part | Questions a year | This mock |
|---|---|---|
| Reading comprehension | 23-29, on 11-25 passages of 90-160 words (median about 100); one to three questions a passage, two most often since 2024 | 26 on 13 passages |
| Basic numeracy | 28-34; number system alone 9-20 | 31 |
| Reasoning | 18-25; data sufficiency 5-10, series and coding 2-9 | 20 |
| Decision making / communication | 0 until 2026, then 6 (lists to match) | 2 |
| Data interpretation | 0-1 | 1 |

Answer keys were spread over a-d (each 15-33% a year). Formats: mostly `direct`; `statements-code` (about 20-30%
of a paper, chiefly "I only / II only / Both / Neither" assumption questions and statement checks); 2026 added
`pairs-code` (lists to match).

## The later papers

A student may sit all four papers, so each later paper follows a different shape UPSC has set, and none repeats
another. The shapes are in `pipeline/mock_csat_papers.py`:

| Paper | Shape | Comprehension | Numeracy | Reasoning | Decision making | Data |
|---|---|---|---|---|---|---|
| `27b` Second mock for Prelims 2027 | the 2026 paper | 24 on 12 passages, mostly statements with a code | 31 (algebra, speed and ratios strong) | 19, six as statements with a code | 5 | 1 |
| `28` Mock for Prelims 2028 | 2023 and 2025: number-heavy | 26 on 14 passages: central idea, assumptions | 34, number system 16 | 18, series and coding 6 | 2 | 0 |
| `29` Mock for Prelims 2029 | 2024: reasoning-heavy | 26 on 16 passages, six with one question | 28 | 24, data sufficiency 9 | 1 | 1 |

- **Nothing twice.** No passage theme of an earlier CSAT mock is used again. Every numeracy and reasoning slot
  carries an `angle`, the kind of question to set, chosen so that the papers differ; keep to it, with your own
  setting and numbers. If an angle cannot give a sound question at the slot's difficulty, set another question of
  the same topic and say so in `notes`. Before writing, read the stems of your subject in
  `data/mock-papers/mock-2027-csat.json` and set nothing that is one of them with the numbers changed.
- A slot's `format`, when it has one, is the format to use; `ask` says how a comprehension question is put.
- The plan's `passageWords` gives the length of that paper's passages in place of the 90-160 words below.

## Input (writer)

`pipeline/work/mock-papers/csat/plan/<group>.json`: your slots. A slot is one question with `subject`, `topic`
(ids from `data/taxonomy.json`), a target `difficulty`, and for comprehension the passage it belongs to
(`passage` slot with a `theme` and the question topics to ask on it). `spare: true` slots are extras, used only if
another of yours is rejected. Read twenty UPSC CSAT questions of your topics from 2022-2026 in
`public/data/bank.json` first (passages are in `bank["passages"]` by `passageId`), with a short script.

## What to write

### Reading comprehension

- Write each passage yourself: 90-160 words of plain, exact, argumentative prose on the slot's theme, as UPSC
  does (economy, environment, governance, society, science and technology, ethics, education, agriculture,
  health). A passage argues something: it has a claim, reasons and often a qualification. Never copy or
  paraphrase a published text, a UPSC passage or a coaching passage.
- The answer must rest **on the passage alone**, never on outside knowledge; a candidate who knows nothing of
  the subject must be able to get it right by reading closely.
- Question types and UPSC's wording (keep these lead-ins exactly):
  - `central-idea`: "Which one of the following statements best reflects the central idea of the passage?"
    (or "the most logical and rational inference", "the critical message conveyed by the author"). The right
    option sums up the whole passage; the wrong ones are too narrow (one detail), too extreme ("completely",
    "only", "always"), true in the world but not argued here, or the opposite.
  - `assumption`: "With reference to the above passage, the following assumptions have been made:\n\nI. ...\n\nII. ...\n\nWhich of the above assumptions is/are valid?"
    options exactly `"I only"`, `"II only"`, `"Both I and II"`, `"Neither I nor II"` (format `statements-code`).
    An assumption is what the author must take for granted for the argument to hold, unstated. A restatement
    of the passage is not an assumption. Spread the answers: "Neither" and "Both" must each be right sometimes.
  - `inference`: "Which one of the following is the most logical/rational inference that can be made from the
    passage?" or "On the basis of the above passage, the following assumptions/inferences..." Only one option
    follows; the others go beyond the text.
  - `statement-check`: "Which of the following statements is/are correct on the basis of the passage?" with
    two or three statements and a code.
  - `inference-code` (a slot with topic `inference` and format `statements-code`), as 2024 and 2026 ask it:
    "Which of the following statements best reflects/reflect the most logical and rational inference/inferences
    that can be made from the passage?" or "Which of the following conclusions are valid?", then two to four
    numbered statements and "Select the answer using the code given below." With two statements the options are
    exactly `"1 only"`, `"2 only"`, `"Both 1 and 2"`, `"Neither 1 nor 2"`; with three or four, codes such as
    `"1 and 2 only"`, `"2 only"`, `"1, 2 and 3"`.
- **A code must not give the answer away.** With three or four statements, no statement may be in all four
  options or in none, and the number of valid statements must vary from question to question (one, two, three;
  all of them sometimes). With two statements, each of the four answers must be right sometimes across your
  questions. A statement is valid or not for a reason a candidate can point to in the passage; a statement that
  is "probably" meant is not used.
- **The key must not stand out by length.** In the first draft the key was the longest option in 7 of 8 direct
  questions, up to twice the others. Keep all four options of a direct question within about 25% of each other in
  word count, and the key the longest in no more than a quarter of them: make the distractors as specific and
  qualified as the key, never pad them. `mock_csat.py accept` reports how often the key is the longest.
- Each passage carries its UPSC directions: "Read the following passage and answer the item(s) that follow.
  Your answers to these items should be based on the passage only."

### Basic numeracy and reasoning

- Class X level mathematics, as the syllabus says, but set as UPSC sets it: short stems, real reasoning, few
  long calculations. Number system (divisibility, remainders, digits, LCM/HCF, unit digits, factors), counting
  and probability, algebra, ratios, percentages, speed and work, averages, sequences, geometry; data sufficiency
  with UPSC's fixed options; series and coding; arrangements; clocks and calendars; directions; blood
  relations; syllogisms ("Statements / Conclusions"); sets.
- **The key must be provably right, and the only right option.** Solve every question two ways, or check it by
  listing cases or by a short program (Python is at `pipeline/.venv/Scripts/python -I`). Record the check in
  `working`. Never leave a question whose answer depends on an unstated assumption (are the numbers distinct?
  positive? integers? does "between" include the ends? does the week start on Sunday?): state it in the stem.
- Data sufficiency: use UPSC's options exactly as in the 2026 paper (`2026-csat-001`): (a) one of the
  statements alone, not the other; (b) either alone; (c) both together, not either alone; (d) not even both.
  Older papers use the phrasing "Statement 1 alone is sufficient..." with four options; either is fine, use
  one consistently within a question.
- No figures: the paper is text only. A visual question must be fully stated in words or a small Markdown table.
- A slot with format `statements-code` is set as 2026 sets it: the facts, then "Which of the following
  statements is/are correct?" (or "is/are possible?", "is/are always correct?"), two statements I and II with
  the options exactly `"I only"`, `"II only"`, `"Both I and II"`, `"Neither I nor II"`, or three statements with
  codes such as `"I and II only"` and `"All the three"`, and "Select the answer using the code given below."
  Check every statement by program. The answers must be spread as for comprehension codes.
- Wrong options must be the answers of real mistakes (a missed case, an off-by-one, a wrong base for a
  percentage), not random numbers.

### Decision making and data interpretation

- Decision making as in 2026: "Match List I with List II" on communication or administrative situations
  (layout in `pipeline/MOCK-PAPERS-SPEC.md`, Formats). The match must follow from ordinary professional
  practice, not from opinion; if a reasonable official could pair two rows either way, do not use it.
- Decision making as statements (2026-csat-074, 076, 077): a situation or a tool of official communication,
  three or four numbered actions or statements, and a code. Use it only where a standard textbook of business
  communication or office procedure settles every statement; a statement that rests on judgement or taste is
  not used. Say in `working` which accepted rule or definition settles each one.
- Data interpretation: one small Markdown table and a question needing two or three steps.

### Difficulty and balance

- Aim for about 25 easy, 40 medium, 15 hard in the 80. Hard means several steps or a trap a careful reader
  avoids, never a missing condition. Set `difficulty` honestly.
- Answer letters: a, b, c, d each 20-30% of your questions. Count before you finish.

## Explanation

Plain English, 50-180 words. Comprehension: say what the passage argues, then each option in turn with a **bold**
verdict and the line of the passage that settles it. Numeracy and reasoning: the method first, then the
working in short steps, then why the tempting wrong option is wrong. End with one line starting
`**Method:**` that names the reusable technique in one sentence (for example "unit digits repeat in cycles of
4: reduce the power mod 4").

## Output (writer)

`pipeline/work/mock-papers/csat/drafts/<group>.json`, rewritten after every 8 or so questions:

```json
{
  "group": "numeracy",
  "passages": [{"id": "cs27-compA-p01", "theme": "...", "text": "..."}],
  "questions": [
    {
      "slot": "cs27-numeracy-03",
      "passage": null,
      "subject": "numeracy", "topic": "number-system", "format": "direct", "difficulty": "medium",
      "stem": "...", "options": {"a": "...", "b": "...", "c": "...", "d": "..."}, "answer": "b",
      "explanation": "...",
      "working": "How the key was checked: the second method, or the cases listed, or the program and its output."
    }
  ],
  "notes": ["anything you were unsure of, naming the slot"]
}
```

`passages` only for comprehension writers; a comprehension question's `passage` is its passage id (the passage
slot id from the plan). For a later paper the file is `<work>/drafts/<group>.json`, and the writer also saves its
doubts, one line a slot, as `<work>/check/<group>-writer-doubts.md` for the checker's second pass. Formats are the app's ids. Valid JSON, UTF-8. Final reply: questions per topic,
answer-letter counts, difficulty counts, and doubts, one line each. Do not paste the questions back.

## Checking (a different agent)

Two passes. In pass 1 you must not open the drafts.

1. **Blind pass.** Read `check/<group>-blind.json` (passages, stems and options; no keys). Sit it as a careful
   candidate, then go further than a candidate: for every numeracy and reasoning question, solve it fully and
   confirm your answer by a second method or a short program that lists every case. Record
   `[{"slot", "blindAnswer", "sure": "high|medium|low", "reason"}]` in `check/<group>-blind-answers.json`,
   rewritten every 10 questions, and finish it before pass 2.
2. **Fact pass.** Read `drafts/<group>.json`. For each question: the key against your blind answer (where they
   differ, settle it by working, not by the draft's explanation); exactly one option right under every fair
   reading; no hidden condition; for comprehension, the answer follows from the passage alone and no wrong
   option is defensible from it; the explanation and `working` are correct; the passage is original prose;
   format and lead-ins as in this spec; `difficulty` fair.

`check/<group>-verdicts.json`: `[{"slot", "blindAnswer", "verdict": "accept|fix|reject", "problems", "fixed": {...}, "difficulty"}]`.
`fix` is for small, certain corrections (a slip in the explanation, a missing condition added to the stem that
does not change the key, a clumsy word). A fix may change the key only when the draft's key was plainly wrong
and yours is proved. A passage fix goes in `fixed` as `"passageText"`. Anything arguable is `reject`.

Final reply: accept / fix / reject counts, how often your blind answer matched the key, and each reject with
its reason.

**A question changed after its check** (for example options rewritten so the key no longer stands out) goes to a
fresh checker who has not seen it: `check/<group>-recheck-blind.json` holds only those questions, and the new
checker writes `<group>-recheck-blind-answers.json` and `<group>-recheck-verdicts.json`, which replace the first
verdicts for those slots.

## Acceptance

`mock_csat.py accept` takes a question only with verdict `accept` or `fix` and a blind answer equal to the
final key. A passage ships only with the questions on it that passed; a passage left with none is dropped and a
spare passage takes its place. The paper must have exactly 80 questions, the planned count per part, no answer
letter above 30%, and no near-copy of a UPSC question or of a question or passage in another CSAT mock. Spares
stand in for rejected questions of the same writer.
