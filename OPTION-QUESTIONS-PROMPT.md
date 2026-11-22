# Make new practice questions from the options in the UPSC papers, newest year first

I am preparing for UPSC Prelims with the app in `pyq-app/`. It holds all 1,980 questions from the 2016–2026 GS Paper 1 and CSAT papers, with answers, explanations, statement drills and repeated-concept groups. Read `pyq-app/README.md` first; it explains the data files, the build steps and the checks.

Now I want a **new, separate section of practice questions made from the options that appeared in those papers**. Work in reverse order: 2026 first, then 2025, and so on back to 2016. Keep this section apart from the UPSC questions everywhere: it must never be mixed into the UPSC question bank, mocks, revision, or my statistics.

## Why this is worth doing

Every UPSC question shows four options, and often a list of statements or pairs. Only one of those answers the question. The rest are things UPSC chose to put in front of candidates, and they often come back later as questions of their own. I checked this in the bank. Of 538 name-like wrong options in direct GS questions, about 1 in 5 appears again in a later GS paper. That is a rough text match, and common names such as countries inflate it a little, but the pattern is real:

- *Nagarhole National Park* was a wrong option in 2017 and a statement in a 2020 question.
- *Certificate of Deposit* was a wrong option in 2019 and came back in 2020.
- *Polyethylene terephthalate* was a wrong option in 2021 and the subject of a 2022 question.

Most PYQ practice studies only the right answer. This section makes me study the rest of what UPSC printed.

## What counts as an "option"

GS Paper 1 only. CSAT options are numbers or inferences from one passage, so they are not material for new questions. Leave CSAT out and say so in the app.

From each GS question, the source items are the pieces of knowledge printed in it:

- **Direct questions** (379 in the bank): each option (a) to (d) that names something, such as a place, person, text, body, scheme, term or species. Skip options that are only numbers or codes, and skip "None of the above".
- **Statement, pair and Statement-I/II questions**: here options (a) to (d) are codes such as "1 and 3 only", so the real options are the numbered statements, each row of a pairs table, and each entry of a match-the-list. `pyq-app/data/statements.json` already splits 642 of these questions into 1,926 single statements, each with its truth and a one-line reason. Start from it. Split the remaining statement questions the same way.

Here is roughly how much material each year gives before removing repeats:

| Year | Direct questions | Named options in them | Of which wrong | Statements/pairs already split |
|---|---|---|---|---|
| 2026 | 23 | 92 | 69 | 189 |
| 2025 | 17 | 67 | 50 | 144 |
| 2024 | 27 | 104 | 78 | 182 |
| 2023 | 28 | 112 | 85 | 160 |
| 2022 | 28 | 112 | 84 | 227 |
| 2021 | 41 | 164 | 123 | 182 |
| 2020 | 37 | 148 | 111 | 207 |
| 2019 | 49 | 196 | 147 | 157 |
| 2018 | 42 | 167 | 125 | 175 |
| 2017 | 43 | 168 | 126 | 153 |
| 2016 | 44 | 176 | 132 | 150 |

That is roughly 3,400 source items in all, and fewer once repeats are removed. Expect about 250 to 300 new questions for a recent year and fewer for older years, because many of their items will already have been covered.

## How to turn an item into a question

- **One new question per item by default.** Write two only when the item is rich and the second question tests a genuinely different fact. A national park, for example, could get one on its state and one on its river. Write none when the item is too vague to ask about fairly, and log it as skipped with a reason.
- **A wrong option or a false statement** is the best material. Ask what it really is: where it is, who made it, what it does, which body runs it, what law it comes under.
- **A correct option or a true statement** was already tested by the UPSC question. The new question must test a different fact about it, not the same one in new words.
- **Never recreate a UPSC question.** Before accepting a new question, compare it with all 1,980 questions in `pyq-app/public/data/bank.json` and with the other new questions. Reject it if it asks what a PYQ asked. A text-similarity check on the stem plus options is enough to flag candidates, and you then judge each flagged one.
- **Remove repeats across years.** Keep one registry of normalised items, mapping each item to the new questions made from it. Working back from 2026, an item already covered by a newer year gets no new question; just record that it was also an option in the older paper. The app can then show "also an option in 2019 Q12". This is why older years yield fewer questions.
- **Write like UPSC.** Use the formats of recent papers in roughly the mix of the 400 GS questions UPSC set in 2023–2026: 24% direct, 39% "consider the following statements" with answer codes, 18% "how many of the above", 11% Statement-I/II, and 9% pairs. The mix shifts from year to year (2023 leaned on "how many", 2026 went back to codes), and `classification` in the bank shows each year. Keep the four answer letters about equally common; 2023–2026 GS answers split a 99, b 99, c 108, d 89. Make wrong options plausible and from the same category. The other options and statements of the same UPSC question are often ideal distractors. Do not leave obvious tells such as one option much longer than the rest.
- **Subject and topic** come from `pyq-app/data/taxonomy.json`. The default is the source question's subject, but use the item's own subject when it differs, for example a river named in a history question.
- **Every question gets an explanation** in the style of `pyq-app/pipeline/EXPLAIN-SPEC.md`: 50 to 150 words, every statement or pair taken in turn, plain English, and "(check this)" or nothing at all for any fact you are not sure of.

## Accuracy comes first

There is no answer key for these questions, so an AI-written mistake would teach me a wrong fact with nothing to catch it. Build the checking in from the start:

1. **Writer and checker are different agents.** The checker sees the question without its answer, answers it, and checks every factual claim in the stem, the options and the explanation. A question is accepted only when the checker's answer matches and no claim is disputed. When the two disagree, fix the question and check it again, or drop it. Never ship a disagreement.
2. **Look things up for current affairs.** Schemes, indices, organisations, summits, places in the news, office-holders and anything else time-sensitive must be checked on the web against an official or primary source. Store the URL with the question and write the fact "as of <month year>". Most 2025 and 2026 options are like this.
3. **For static facts** (constitution, history, geography, science), cite the basis in the question record, such as "Article 85", "NCERT Class 11 Geography, ch. 4" or "Wildlife (Protection) Act, Schedule I". A claim you cannot ground gets left out.
4. **Store a status on every question.** `checked` means writer and checker agree and facts are sourced. `checked-web` means it also had a live web check. Nothing else ships. Keep rejected and dropped questions in a log file with the reason, not in the app.
5. **After 2026, stop.** Show me the numbers and about 15 accepted questions from different subjects, each with its explanation and source, and wait for my go-ahead before starting 2025. After that, finish one year at a time, newest first, and ship each year once it passes, so I can practise 2026 while 2025 is being made.

Work in small batches and save to disk often, every 20 or so questions. Earlier work on this project lost long subagent runs to an API content filter, and saving often limits the damage. One writer agent per year and subject group, with separate checker agents, is a sensible split.

## Data

Put the source data beside the existing pipeline data and do not touch the UPSC files:

- `pyq-app/data/option-questions/<year>-gs.json`: the accepted questions for that year
- `pyq-app/data/option-questions/registry.json`: each normalised item, where it appeared (paper, question, option or statement), and the new question ids made from it
- `pyq-app/pipeline/work/option-questions/`: rejected questions, skipped items and checker notes
- `pyq-app/pipeline/OPTION-QUESTIONS-SPEC.md`: the writing and checking rules you settle on, so a later session can continue
- a build step (a new script, or an addition to `build_bank.py`) that writes a **separate** file, `public/data/options-bank.js`, assigned to its own global (for example `window.__PYQ_OPTIONS__`)

Each question needs at least:

- `id`, with a prefix that can never collide with a UPSC id, for example `op-2026-gs-020-c-1`
- `source`: the UPSC question id, which item (option letter, or statement or pair label), the item's text, and its role: wrong option, correct option, true statement or false statement
- `alsoIn`: other papers where the same item appeared
- `year` (the source paper's year), `subject`, `topic`, `format`
- `stem`, `options`, `answer`, `explanation`
- `facts`: the claims the question depends on, each with its basis or URL
- `asOf`, for time-sensitive facts
- `status`, plus the checker's answer and notes

Write a validation script, in the spirit of `pipeline/validate.py`, that checks: four non-empty options; an answer in a to d; a source that resolves to a real UPSC question and item; a valid taxonomy entry; a status that may ship; no id clash with the UPSC bank; no near-duplicate of a PYQ or of another new question; and the answer-letter balance for each year.

## The app: a separate section

- **Its own place.** One tap from Today, with its own page. Years are listed newest first, each showing its count and my progress, and I can filter by subject. Do not add these questions to the Questions tab, Trends, Repeats, mocks, Today's set, the statement drill or the subject pages' counts.
- **Practice uses the same question and answer screens** (recall mode, confidence marking, statement judging, keyboard shortcuts), so it feels like the rest of the app.
- **Clear labelling on every question:** "Practice question made from the options of 2026 GS Q20. AI-written, not a UPSC question." Include a link to see the original UPSC question or its scanned page. Give the section a calm visual marker of its own, so I always know which kind of question I am looking at.
- **Separate progress.** Store answers under their own storage key, with the same safety as the main store: localStorage plus IndexedDB and handling of several open tabs. Never write these attempts into `pyq-progress-v1`. My coverage, accuracy, streak, daily goal, guessing analysis, revision queue and mock "new to you" figures must stay exactly as they are now. The section can have its own simple "my mistakes" list.
- **Backups include it.** *Export progress* must save this section's progress too, and *Import* (merge, replace, undo) must restore it. Older backup files that lack it must still import without error.
- **The double-click rule still holds.** The app is opened by double-clicking `pyq-app/Open Prelims PYQ.html`, with no server. The new data loads through a `<script>` tag like `data/bank.js`. No `fetch` of local files, no ES-module output, no `crossorigin` attributes. Load it only when the section is opened if that keeps startup fast; otherwise a deferred script tag is fine.
- **Same look as the rest of the app:** white background, Lexend for headings, Atkinson Hyperlegible Next for body text, plain English, works at phone width with no sideways scrolling, and light and dark themes.

## Before you call a year done

- The validation script passes for that year.
- `npm run build`, then `npm test`, `node scripts/open-check.mjs`, `node scripts/regress.mjs`, `node scripts/statements-check.mjs` and `node scripts/concepts-check.mjs` all pass. Also run `node scripts/smoke.mjs` against a preview server, as the README describes.
- A new browser check (for example `scripts/options-check.mjs`) does the following: opens the section from the double-clicked app, practises a few questions, confirms that the main app's counts, accuracy and revision queue did not change, exports, clears and imports progress, and checks the section's progress came back. It saves phone and laptop screenshots.
- You have looked at those screenshots yourself.

Then report for that year:

- source items found, questions accepted, items skipped and questions rejected, each with its main reasons
- accepted questions by subject and format, and the answer-letter spread
- how many questions rest on a live web check, and their "as of" dates
- anything you were unsure about
- which file I double-click to use it

## Do not

- Change anything in `UPSC-Prelims-PYQ/` or in the UPSC data files (`data/papers`, `data/answers`, `data/explanations`, `data/classification`, `data/statements.json`, `data/concepts.json`).
- Mix the new questions into any UPSC view, count or score.
- Ship a question the checker did not agree with, or a time-sensitive fact without a date and a source.
- Deploy or publish anything.
