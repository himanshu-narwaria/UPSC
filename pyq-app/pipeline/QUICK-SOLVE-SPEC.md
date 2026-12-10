# Quick solve spec: the fastest sound route to the answer, for every UPSC question

The brief is `QUICK-SOLVE-PROMPT.md` in the folder above `pyq-app/`. This file is the working rules a writer and a
checker follow, and the steps that make a paper. All paths are relative to `pyq-app/`.

A Quick solve is a short card the aspirant sees **after** answering, above the explanation. The explanation teaches
the topic; the card teaches the **route**: what to look at first, what each step rules out, what to do when only
partly sure. It is labelled in the app "Quick solve. AI-written, checked by a second AI. Not an official method."

## The card

```json
{
  "kind": "route",
  "start": "Statement 3, Vijayawada: a long-established city airport.",
  "steps": ["Greenfield means built on a new site ...", "... (b), (c) and (d), which all include 3, go. Answer (a)."],
  "needs": "Greenfield means a fresh site. Vijayawada International is the upgraded Gannavaram airport.",
  "watch": "\"International\" in a name says nothing about whether the airport is new.",
  "unsure": "Sure only that Donyi Polo is new? Then (b) goes and three are left: a guess is worth +0.22 on average.",
  "moves": ["one-decides"],
  "judge": [{"label": "3", "truth": false, "left": ["a"]}]
}
```

| Field | Rule |
|---|---|
| `kind` | `route`, or `recall` when no reasoning gets there (then `moves` includes `recall` and `start` says "No shortcut: you know this or you leave it.") |
| `start` | One sentence: the statement, option, word or number that gives the most for the least. |
| `steps` | 1 to 4 lines. After each elimination name what goes or what is left. The **last step ends with "Answer (x)."**, x the key. |
| `needs` | The one or two facts the route stands on, in the form easiest to remember. |
| `watch` | Optional. The trap in this question: a swapped name, a changed word, "not", a unit, a year, the tempting wrong option. |
| `unsure` | Required on every GS card (optional on CSAT): what partial knowledge still buys. On **GS** (2 marks, a third off) a guess between two options is worth **+0.67** marks on average, among three **+0.22**, among four **nothing**. On **CSAT** (2.5 marks, 0.83 off) between two **+0.83**, among three **+0.28**, among four **nothing**. Say "attempt it" for two left; say "leave it" when nothing can be ruled out. The script fails the other paper's figure. |
| `moves` | One move from `data/solve-moves.json`, and at most one more. GS moves on GS, CSAT moves on CSAT; `one-decides` and `cut-twice` fit both. |
| `time` | CSAT maths, reasoning and data only (not comprehension): a fair target in seconds (10 to 240), or `"second-round"` for a question best left until the rest are done. Never on GS. |
| `judge` | Statement, pair and Statement-I/II questions (both papers): the judgements in the route's order. `label` as printed (`"3"`, `"II"`); `truth` = is the statement itself correct (a valid inference, for comprehension); `left` = the options still standing after this judgement. For Statement-I/II, a last `{"label": "because", "truth": ...}` when both are true and "II explains I" decides. |
| `basis` | Only when the card uses a fact that is not in the question, its explanation or its stored statement reasons: `[{"fact": "...", "source": "..."}]`. The checker must confirm it. |

**Length.** Aim for 50 to 90 words over all text fields (counted as `\w+` tokens, so "(a)" is one), never more than
110, and never more than the explanation (questions whose explanation is under 45 words may use 45). The card must
be quicker to read than the explanation or it has no point. Cut adjectives, not steps.

## How to find the route

- **GS code questions** (`statements-code`, `pairs-code`). Begin with the statement a prepared candidate is most
  likely to be sure of that also removes the most options; say which options go. Carry on until one is left. Name
  the statements that never had to be judged. When the surest statement and the most decisive one differ, give the
  route from the surest and say in `watch` or a step which one would have settled it alone. The input file gives,
  for each statement, how many options it removes (`cuts`), to help you look; you still judge sureness yourself.
- **"How many" questions** (`statements-how-many`, `pairs-how-many`). Every statement counts. Judge surest first;
  after each, say which counts are still possible. Name the statement that decides between the last two.
  `unsure` says what being sure of some of them buys.
- **Statement-I/II** (`statement-reason`). Judge each statement on its own first and say which options that leaves.
  Only when both are true, test "because" in one line: does II give the reason for I, or a true fact beside it?
  Three-statement variants (I, II, III): same idea, II and III each alone, then whether each explains I.
- **GS direct.** If the answer can be reasoned from a principle (much of economy, science, geography), give the
  chain in two or three links. If it is pure recall, say so plainly (`kind: recall`), give the fact in its most
  memorable form, and in `needs` or `watch` say what the tempting wrong option really is.
- **CSAT maths and data.** The shortest method as safe as the formal one: try the options, list the cases, unit
  digits, ratios, a convenient number, rounding when options are far apart. Working in four lines at most. Name the
  usual slip in `watch`, especially when a wrong option is exactly what that slip gives.
- **CSAT reasoning.** The table or diagram to draw and the order to use the clues. Data sufficiency: I alone,
  II alone, together; stop once it is settled.
- **CSAT comprehension.** A reading route: what to look for given the question type, which part of the passage
  settles it, why the tempting option fails (beyond the passage, too narrow, too broad, the opposite, true in life
  but not in the passage). Paraphrase; quote at most a few words. Never copy a passage out.

## Accuracy rules

1. **The key in the bank is the answer.** The card lands on it. If you believe the key is wrong, write no card for
   that question; put it in `none` with the reason.
2. **A route, not new facts.** Every fact must already be in the question, its explanation or its statement reasons.
   A memory aid or contrast that brings in an outside fact needs a `basis`, and the checker must confirm it from a
   reliable source. If it cannot be grounded, leave it out. No "(check this)" anywhere in a card.
3. **No hindsight.** A step may not lean on the answer. "3 is clearly wrong" must say what makes it wrong.
4. **Tricks carry their record.** `data/solve-rules.json` has the measured record of each rule of thumb (for
   example: a statement with "only" was false 71% of 45 times; "all of them" is the answer in 29% of code questions
   that offer it, where chance is 25%). A card may mention a rule only as a hint, with its figure, and never as the
   route. Where a popular trick fails on this very question, that is a good `watch`.
5. **Be honest when there is no shortcut.** Do not invent a clever route for a recall question.
6. **Errors found on the way.** If the explanation or a statement reason looks wrong, do not fix it: log it in
   `explanationErrors` (writer) or in your verdict (checker).
7. Time-sensitive facts "as of the exam year". Plain English, no headings, no "Great question". Never name a
   coaching institute or an answer key. Never say a trick "always works" or promise marks.
8. **Contested keys.** Only a question whose explanation has a `**Disputed:**` paragraph (or whose `answerNote`
   reports a real challenge, such as the 2026 tribunal case) is contested: follow the key, keep to the part of the
   route not in dispute, and say in `watch` that the answer is contested. A coaching key whose provisional answer
   differed is **not** a dispute: do not say "contested"; say plainly how the official key reads the point.
   Dropped questions get no card (the prep script leaves them out).

## Files and steps

```
python pipeline/quick_prep.py <year>            -> work/quick-solve/<year>/<group>/input.json  (writers read this)
   writer agents                                -> work/quick-solve/<year>/<group>/draft.json
python pipeline/quick_check.py --file <draft>   (writer runs it until it passes)
python pipeline/quick_prep.py <year> --blind    -> work/quick-solve/<year>/<group>/blind.json  (only after the writers finish)
   checker agents                               -> <group>/blind-answers.json, then <group>/verdicts.json
python pipeline/quick_accept.py <year>          -> data/quick-solve/<year>-gs.json, <year>-csat.json,
                                                   work/quick-solve/<year>/none.json, report.json
python pipeline/quick_check.py <year>-gs <year>-csat
python pipeline/build_bank.py --strict          (then build_statements.py and build_bank.py --strict, npm run build)
```

`work/quick-solve/` means `pipeline/work/quick-solve/`. Groups (in `quick_prep.py`): GS polity and history, GS
economy, GS environment and geography, GS science and current affairs; CSAT comprehension, CSAT maths and data,
CSAT reasoning. One writer and one separate checker per group, each in its own folder.

### Writer

Read this spec, `data/solve-moves.json`, `data/solve-rules.json` and the twelve examples in
`pipeline/quick-solve-samples.json` (look at each example's question in `public/data/bank.json` to see how the
card relates to it). Then work through your `input.json` one question at a time. Write `draft.json`:

```json
{"group": "gs-economy", "items": {"2025-gs-003": { card }}, "none": {"2025-gs-017": "why no card"},
 "doubts": {"2025-gs-009": "one line"}, "explanationErrors": {"2025-gs-040": "what looks wrong"}}
```

Every GS card needs an "If you are not sure" line (`unsure`).

Save every 10 questions. Run `pipeline/.venv/Scripts/python -X utf8 pipeline/quick_check.py --file <draft>` and fix
every failure before finishing. Do not use web search: everything you need is in the input file.

**Models (owner's choice, December 2026):** writers run on Opus, with the `unsure` sentence above in their brief.
Checkers run on Opus too; Fable for the checkers (never the writers) is an option the owner may choose for a
little extra polish at extra cost: ask, do not switch on your own.

### Checker

Two passes. **Pass 1, blind:** read only `blind.json` (questions without keys, explanations or truths). Do not open
`input.json`, `draft.json`, `public/data/bank.json` or `data/` until pass 1 is saved. For each question write your
answer and the route you would take in one or two lines, to `blind-answers.json`:
`{"2025-gs-003": {"answer": "c", "route": "..."}}`. Save every 10.

**Pass 2:** now read `input.json` (keys, explanations, statement truths) and `draft.json` (cards, doubts). For each
card check: every fact is right (web search only for a fact not in the explanation, and record the URL); each step
follows from the one before using only what the card names; the first step is one a prepared candidate would really
be sure of; the `unsure` figures match the options really left; and no shorter sound route exists. Write
`verdicts.json`:

```json
{"2025-gs-003": {"verdict": "accept"},
 "2025-gs-007": {"verdict": "fix", "card": { the corrected card }, "why": "what changed"},
 "2025-gs-011": {"verdict": "replace", "card": { your shorter route }, "why": "..."},
 "2025-gs-019": {"verdict": "reject", "why": "..."},
 "2025-gs-040": {"verdict": "accept", "explanationError": "what looks wrong in the existing explanation"}}
```

`fix` is for wording, order, a wrong "left" list, a figure in `unsure`, or removing a claim. A fix or replacement may
not bring in a fact that is not in the question, explanation or statement reasons unless you add a `basis` you
checked. Reject when the route is unsound, rests on hindsight, or a fact is wrong and cannot simply be removed.
Where your blind answer was wrong, look at why: that is usually the trap, and a good `watch` (fix the card to add
it). Run `quick_check.py --file` on a copy of your fixed cards if you change any. Every question in `draft.json`
`items` gets a verdict.

### Accepting

`quick_accept.py` ships a card only with an `accept`, `fix` or `replace` verdict, and only if `quick_check` passes on
the shipped version. Fixed and replaced cards are listed in `report.json` and read by the session running the stage
(a third reader) before the year goes in. Everything else goes to `none.json` with its reason. Errors found in
explanations are listed in `report.json` and fixed later in their own checked round, never silently.

## Mock papers (the 2027-2029 papers in `data/mock-papers/`)

The owner asked (December 2026) for cards on the 2027 mock papers too. Same card, same rules, same writer and checker
steps, with these differences:

- **Runs are mock sets**, not years: `mock-2027` is the first 2027 GS paper with the first 2027 CSAT paper;
  `mock-2027-2` is the second pair. `quick_prep.py mock-2027`, `quick_accept.py mock-2027`; work files in
  `work/quick-solve/<set>/`; accepted cards in `data/mock-papers/quick-solve/<mock>.json` (by question number);
  `quick_check.py mock-2027 mock-2027-csat`. Question ids are the paper's own (`mk-2027-gs-001`, `mk-2027b-csat-014`).
- **The key is the paper's own**, AI-written and checked blind by a second agent when the paper was made. If you
  believe it is wrong, write no card: put the question in `none` with the reason. That report matters more than a card.
- **What a card may rest on** (rule 2): the question, its explanation (with its **Also learn** line), its `facts`
  (claims already checked, with their sources) and, for CSAT, its `working` (the key verified by a program). Anything
  else needs a `basis` the checker confirms.
- **Statement truths** come from the explanation's own lines ("**1 is correct.**", "**Pair 2 is not correctly
  matched.**"): `quick_check.py` reads them when every statement is covered and holds the card's `judge` to them.
- No mock question is contested: there is no `**Disputed:**` paragraph and no answer note.
- The cards are shown in the paper's page (`scripts/mock-build.mjs`), above each explanation, only once the paper
  is finished or opened to read with answers: never while it is being sat. Then `node scripts/mock-build.mjs`,
  `npm run build`, `node scripts/mock-check.mjs` (and `--site`).

## When a key changes

2026 cards follow UPSC's provisional key. When the final key is published (or a tribunal ruling changes an answer),
every question whose answer changed loses its card: move it to `none.json` ("key changed"), then write and check a
new card through the same writer and checker steps. `quick_check.py` fails any card that no longer lands on the key,
so a rebuilt bank shows which ones.

## Lessons (add to this as years are done)

- The twelve samples: the first drafts of five were longer than their explanations. Most length comes from
  restating facts the explanation already gives; the card should point at them, not repeat them.
- **2025 pilot (10 December 2026)**: 7 writers and 7 checkers, about 50 minutes of agent time in all. 180 of 180
  questions got a card; 153 accepted as written, 27 fixed by the checker, 0 rejected; 4 reworded by the third reader.
  Checkers' blind answers matched the key on 169 of 180; the 11 misses were nearly all contested keys or loose
  comprehension readings, and each became a `watch`.
- GS writers drift long (77 to 109 words against the 50 to 90 aim); tell the next writers the aim again.
- Writers and checkers disagreed on "contested": rule 8 now says a coaching key's different provisional answer is
  not a dispute. State it in the writer and checker briefs.
- What checkers caught: a hint presented as proof (075), an `unsure` line that ruled out nothing (099, 019, 035),
  a contested row made to look obvious (003, 052), loose wording in a fact (042 catapult, 008 "leads"), a
  statement's geography wrong in the question itself (077, Anadyr and Nome are about 800 km apart).
- The script cannot replay the three-statement Statement-I/II form (8 in 2025): the checker must do those by hand.
- Errors found in existing explanations are in `report.json` (`explanationErrors`): fix them in their own round.
- **2026 (10 December 2026)**: 179 cards (one question dropped), all on the provisional key; 137 accepted as written,
  42 fixed by checkers, 0 rejected, none changed by the third reader. Blind answers matched on 171 of 179; the 8
  misses were tribunal-challenged keys or loose readings. Checkers mostly fixed: routes that judged the loosest
  statement before a surer one (gs 014, 018, csat 054), a `watch` that did not name the real trap, and trims.
- **2024 (10 December 2026)**: writers on Opus with the `unsure` sentence; every GS card came with one. 177 cards
  (3 questions dropped by UPSC), final key; 139 accepted as written, 38 fixed, 0 rejected, 2 third-reader edits.
  Blind answers matched on 166 of 177. Checkers mostly caught: a `watch` holding a check or a related fact instead
  of a trap, steps that leaned on "the key counts it" instead of a reason, an `unsure` figure that miscounted the
  options left, and an unverified date in a `basis`.
- **2023 (10 December 2026)**: 178 cards, final key; one question without a card on purpose (2023-gs-038: nothing
  settles which statements the official count treats as true, so any route would lean on the key). 138 accepted,
  40 fixed, 0 rejected, 1 third-reader edit. Blind answers matched on 169 of 178. Checkers caught outside "facts"
  that were wrong (Guinea "south of the Sahel", an award renamed "in 2023" that changed in 2024) and explanation
  lines still marked "(check this)": ask writers to flag every fact they bring in, and checkers to verify each one.
  A question can fit two rules (2023-csat-024): the card must say so and name the rule the key takes.
- 30 GS cards (23 from 2025, 7 from 2026) and 3 samples had no `unsure` line; one writer added them and a second
  agent checked them (29 accepted, 4 fixed), stored in `work/quick-solve/<year>/added-lines.json`. In a "NOT
  correct" question, write "sure (a) is a correct statement", never "(a) is right", which reads as the answer.
- In a "which are NOT correct" question, a `judge` truth still means "the statement itself is correct"
  (the script flips the options for the ask). One writer set truths the other way; say it in the writer brief.
- The script now replays four forms it misread in 2026: "All the three" (names every statement), letter labels
  (P, Q, R), match-the-list codes ("A-3, B-2, C-4, D-1": judge a pair such as `A-3`, truth true when it is a
  right match), how-many options given as bare numbers ("1", "2"), and the new "which conclusion is correct"
  form ("There are two correct statements, that include statement 2"), replayed over every true/false combination.
  2024 added letter-pair labels ("SP only", "Both SP and RQ"). Writers had turned match-list cards into
  `recall` cards to get past the script; they should be routes through two pairs.
- **2027 mock papers (10 December 2026)**: both sets at once, 14 writers then 14 checkers, about an hour in all.
  360 cards (200 GS, 160 CSAT); 191 accepted as written, 169 fixed (mostly trims toward 90 words, and `watch`
  lines that held a related fact instead of the trap), 0 rejected, 2 third-reader edits. Blind answers matched the
  paper's key on 360 of 360. Two explanation errors logged (`work/quick-solve/mock-2027/report.json`). The writer
  and checker briefs used are `work/quick-solve/CHECKER-BRIEF-MOCK.md` and the writer prompt in the spec's terms.
- Six CSAT cards (2023 and 2024) had shipped with the GS guess figure (+0.67 for two left); the CSAT figure is
  +0.83. Corrected by third-reader edits, and `quick_check.py` now fails the other paper's figure.
- **2022 and 2021 (10 December 2026)**, run together, a checker starting as each writer finished. 2022: 176 cards
  (2 questions dropped by UPSC; 2022-gs-060 Arthashastra disputed and 2022-gs-062 tea states, whose explanation
  still says "(check this)", have no card on purpose); 113 accepted, 63 fixed or replaced, 0 rejected, 1 third-reader edit
  (2022-gs-076: a meeting count the checker had only from a search summary). 2021: 178 cards (1 dropped; 2021-gs-078
  has no card, since nothing sound settles statement 1); 119 accepted, 59 fixed or replaced, 0 rejected. Blind answers matched on
  170 of 176 and 169 of 178, the misses again contested keys and loose readings.
- The script misread two 2022 forms, now fixed: a "NOT correct" ask that comes after the statements
  (2022-csat-008), and "How many pairs are NOT correctly matched?" (2022-gs-070), which counts the false ones.
- Give the writer's doubts to the checker only through `draft.json`, not in the launch prompt: one 2021 checker
  said the prompt's notes hinted at the official reading before its blind pass.
- **2020, 2019 and 2018 (10 December 2026)**, three years in one run, a checker starting as each writer finished.
  2020: 178 cards (2 dropped by UPSC); 136 accepted, 42 fixed. 2019: 179 cards; 125 accepted, 55 fixed or
  replaced. 2018: 178 cards; 138 accepted, 40 fixed or replaced, 1 rejected. Blind answers missed the key 9, 5
  and 4 times, again on contested keys and loose readings; each miss became the card's `watch`.
- No card, on purpose: 2019-gs-070 (nothing sound shows which Plan first made the financial sector integral),
  2018-gs-035 (India's role in GACSA: no source found), 2018-csat-080 (the old explanation argued against the
  official key; the explanation was rewritten to the key by one agent and checked by another, but a blind reader
  still chose the other answer, so no card yet).
- **2017 and 2016 (10 December 2026)**, which completes every year. 2017: 179 cards; 151 accepted, 28 fixed or
  replaced, 1 rejected (2017-csat-076, disputed: D is as unavoidable as E, so only the key picks (b)). 2016: 180
  cards; 141 accepted, 39 fixed or replaced. Blind answers missed the key 6 and 5 times. The 2016 sweater puzzle
  (2016-csat-054, 055) ships although a blind reader chose (d): its key needs the usual reading that "neither B
  nor Ribeiro" names two people and that a white sweater was worn, and the cards state that reading and why.
- `third-reader.json` can now hold `"withhold": {id: why}` as well as `"items"`: the question gets no card and the
  reason goes to `none.json` and the report (`withheldByThirdReader`).
- The script now reads two more negative asks: "which would it not do?" (2020-gs-057) and "which cannot be
  drawn/inferred?" (2019-csat-032). All accepted sets were rechecked after each change.
