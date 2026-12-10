# Add a "Quick solve" to every UPSC question: the fastest sound way to reach the answer in the exam

I am preparing for UPSC Prelims with the app in `pyq-app/`. It holds all 1,980 questions from the 2016–2026 GS Paper 1 and CSAT papers, each with its answer and an AI-written explanation. Read `CLAUDE.md` first, then the parts of `pyq-app/README.md` you need; they explain the data files, the build steps and the checks.

The explanations tell me why the answer is right. They do not tell me how to get there in the exam hall, where I have about 72 seconds for a GS question and 90 for a CSAT one, know only part of what is printed, and lose a third of the marks for a wrong answer. I want every question to carry a **Quick solve**: the fastest route to the answer that is still sound, written so that I learn the method and can use it on a question I have not seen.

Do all 1,980, one question at a time. Each question gets a route worked out for that question. A template with the blanks filled in is worth nothing to me.

## Why this is worth doing

I measured this in the bank before asking:

- **Most code questions do not need every statement.** Of the 570 GS questions that ask for a code such as "1 and 3 only", 553 have their statements stored with a truth each, and 412 of those have three or more statements. In 382 of the 412 the answer is fixed without judging every statement, and in 139 a single statement fixes it. The explanations go through the statements in printed order, so they do not show which one to look at first.
- **"How many of the above" needs a different habit.** 105 GS questions are of this kind, and they were nearly half of the 2023 paper. Codes cannot be played off against each other there, but one statement I am sure of still removes an option.
- **The well-known tricks have faded.** By a rough word match on 1,670 statements: one containing "all" was false 17 times out of 20 in 2016–2020 and 14 out of 29 in 2021–2026. For "only" it was 20 of 26, then 12 of 19. About 4 in 10 of all statements are false. "All of them" is the right option in 113 of the 386 code questions that offer it (29%, where chance is 25%). So a quick solve must stand on knowledge and logic, and a trick may appear only with its measured record.
- **In CSAT the route decides the time.** 575 maths, reasoning and data questions take under a minute or several, depending on the method. The explanations give the working. They were not asked to say how long a question should take, or when to leave it for a second round.

## What a quick solve is

A short card I see after I have answered, above the explanation. In this order:

1. **Start with**: the statement, option or word that gives the most for the least.
2. **Steps**: one to four numbered lines that end at the answer. After each elimination, name the options still standing.
3. **You need to know**: the one or two facts the route stands on.
4. **Watch for**, only when the question has one: the trap. A swapped name, a changed word, "not", a unit, a year.
5. **If you are not sure**: what partial knowledge still buys. Which options can go, and whether marking an answer is then worth it. Use the figures the app already shows: a guess between two options gains 0.67 marks on average, among three 0.22, among four nothing.
6. **Move**: the name of the method, from one fixed list (below), so I can practise the same method on other questions.
7. CSAT maths, reasoning and data questions also carry a **time**: a fair target in seconds, or "second round" for a question best left until the rest are done.

About 40 to 80 words, and never longer than the question's explanation. It does not repeat the explanation: the explanation teaches the topic, the quick solve teaches the route.

It is not a shorter explanation, not a list of tricks, and not a place for new facts.

## What to write for each kind of question

- **GS code questions** (535 statement, 35 pair). Begin with the statement a prepared candidate is most likely to be sure of that also removes the most options, and say which options go. Carry on until one is left. Name the statements that never had to be judged. When the surest statement and the most decisive one are different, say so, and give the route from the surest.
- **GS "how many" questions** (72 statement, 33 pair). Every statement counts. Give the order to judge them in, surest first. Name the one statement that decides between the last two options. Say what being sure of one true statement, or of one false one, removes.
- **Statement-I / Statement-II** (46). Judge each statement on its own first, and say which options that leaves. Only when both are true, test in one line whether II is the reason for I.
- **GS direct questions** (379). Two cases. Where the answer can be reasoned from a basic principle, as in much of economy, science and geography, give the chain in two or three links. Where it is pure recall, say so plainly: "No shortcut: you know this or you leave it." Then give the fact in the form that is easiest to remember, and say what each wrong option really is, because each one is the answer to some other question.
- **CSAT maths and data** (324 and 17). The shortest method that is as safe as the formal one: try the options, small cases, unit digits, ratios in place of values, a convenient number such as 100, rough values when the options are far apart. Working in four lines at most. Name the usual slip.
- **CSAT reasoning** (234). The table or diagram to draw, and the order to use the clues in. For data sufficiency (42): test each statement alone, then together, and stop once it is settled; the value itself is not needed.
- **CSAT comprehension** (299). The route is a reading habit: what to look for given the kind of question (assumption, inference, central idea, statement check), which part of the passage settles it, and why the tempting option fails (goes beyond the passage, too narrow, too broad, the opposite, true in life but not in the passage). Paraphrase, and quote a few words at most. Many 2016–2020 passages are stored as images: read the image, and never copy a passage out.
- **Dropped questions** (10) get no quick solve. A question whose answer is contested (151 questions carry a note, 33 explanations have a "Disputed" paragraph) follows the key in the bank, keeps to the part of the route that is not in dispute, and says the answer is contested.

## The list of moves

Settle one list in the pilot and keep it in `pyq-app/data/solve-moves.json`, the way `data/taxonomy.json` fixed the subjects: an id, a plain name, one line on how to do it, one line on when it fails. Every quick solve names one main move and at most one more. Keep the list to about 20 to 25, and add a move only when ten or more questions need it.

A starting list, to be corrected by what the questions really need:

- GS: one statement decides it; cut twice through the codes; judge every statement; anchor on the pair you know; each statement alone, then "because"; reason from the principle; place it on the map; put it in time order; sort the options by family; read the question word; pure recall.
- CSAT: try the options; small cases; unit digit and remainders; ratios, not values; take 100; round off; one equation; draw it; each statement alone, then together; find the pattern; stay inside the passage; the widest option the whole passage supports; second round.

## Accuracy comes first

A quick solve I trust and that is wrong costs me marks in the exam itself. Build the checking in from the start:

1. **The answer in the bank is the answer.** A quick solve never changes it and must land on it. If the writer believes the key is wrong, it writes no quick solve for that question and logs why.
2. **A route, not new facts.** Every fact a quick solve uses must already be in the question, its explanation or its stored statement reasons. A memory aid or a contrast that brings in a fact from outside needs the checker to confirm it from a reliable source, and the basis is stored with it. A fact that cannot be grounded is left out. No "(check this)" in a quick solve.
3. **Writer and checker are different agents.** The checker first sees only the question: no key, no card. It answers, and writes the route it would take. Then it sees the card, the key, the explanation and the writer's saved doubts, and checks that every fact is right, that each step follows from the one before using only what the card names, that the first step is one a prepared candidate would really be sure of, and that no shorter sound route exists (its own, if shorter and sound, replaces the writer's). A quick solve ships only when the checker agrees that every step is sound and lands on the key. When they disagree, fix it and check again, or ship no quick solve for that question. Never ship a disagreement. Where the checker's own first answer was wrong, keep that: it usually shows where the trap is.
4. **What a script can decide, a script decides.** Write `pipeline/quick_check.py`. For a question with stored statement truths it replays the route through the answer codes (`statements.implies` in the bank): every judgement must match the stored truth, the options said to be left must be exactly the ones left, and the last one standing must be the key. For every question: the answer named is the key; the length is in range; the moves are on the list; a CSAT time is sensible; no "(check this)", no coaching names, no "always works"; and each question has either a checked quick solve or a logged reason for having none.
5. **Tricks carry their record.** Write `pipeline/quick_rules.py` to measure each rule of thumb on the bank (all years, and the last five) and save the figures. A quick solve may mention a rule only as "a hint, not a proof", only with its figure, and never as the route. Where a popular trick fails on this very question, saying so is a good "Watch for".
6. **No hindsight.** A step may not lean on the answer. "Statement 3 is clearly wrong" has to say what makes it wrong.
7. **Be honest when there is no shortcut.** Do not invent a clever route. Count these in the report.
8. **Mistakes found on the way.** If a writer or checker finds an error in an existing explanation or statement reason, do not fix it silently. Log it, show me the list, and fix it in its own checked round.
9. Time-sensitive facts are "as of the exam year". Plain English. No coaching institutes or other answer keys.

## One by one, in this order

1. **Before any agent runs**, write twelve quick solves yourself, at least one of every kind above, including a pure-recall one. Use them to settle `pipeline/QUICK-SOLVE-SPEC.md`, the list of moves and `quick_check.py`.
2. **Pilot: the 2025 GS and CSAT papers** (the newest with UPSC's final key). One writer and one separate checker per subject group, each in its own working folder, saving every ten questions. The pilot includes the card on the answer screen, so I can use it.
3. **Stop.** Show me the numbers, the list of moves, and about 15 quick solves of different kinds with their questions, three of them "no shortcut". Tell me how long it took and how many agents. Wait for my go-ahead.
4. **Then one year at a time, newest first**: 2026, 2024, 2023 and back to 2016, GS and CSAT of a year together. Each year goes into the app once it passes, so I can use it while the next is made. Before each run, tell me roughly how many agents and how long.
5. **After the first three years**, build the moves page and the figures on Me (below).

## Data

Put the new data beside the existing pipeline data:

- `pyq-app/data/quick-solve/<year>-<gs|csat>.json`: the checked quick solves for that paper, by question number
- `pyq-app/data/solve-moves.json`: the list of moves
- `pyq-app/data/solve-rules.json`: the measured record of each rule of thumb
- `pyq-app/pipeline/QUICK-SOLVE-SPEC.md`: the writing and checking rules you settle on, so a later session can continue
- `pyq-app/pipeline/work/quick-solve/<year>/<group>/`: drafts, the checker's own answers and verdicts, writers' doubts, rejected routes with reasons, and errors found in explanations
- `pipeline/build_bank.py` adds the quick solves to the second download (`bank-more.js`, the reading that is needed only after an answer), and `src/lib/bankMore.test.ts` still passes. Tell me the size of that file before and after.

Each quick solve needs at least: whether it is a route or pure recall; `start`, `steps`, `needs`, and where they apply `watch` and `unsure`; its moves; for CSAT a time or "second round"; for statement and pair questions the judgements in order, in a form `quick_check.py` can replay; the basis of any fact that is not in the explanation; and a status. Only `checked` ships.

## The app

- **The card** sits above the explanation wherever an answered UPSC question is shown: practice, revision, the question bank, mock review, the fix set. Never before the answer is locked in, and never during a mock.
- **The label**, on every card: "Quick solve. AI-written, checked by a second AI. Not an official method."
- **A question with no quick solve** shows its explanation as now, with no empty card.
- **The move** on the card opens that move's page.
- **Solving moves page**: each move with how to do it, when it fails, how many questions use it, my right and wrong on them, and "Practise this move" (untried first; papers kept for mocks left out, as in other practice). These are UPSC questions, so their answers count in my progress as usual. No new store.
- **Me**: my accuracy by move, beside accuracy by format.
- **CSAT**: where the app has my time on a question, show it against the target.
- "From the options" and the 2027–2029 mock papers are not part of this.
- The double-click rule, the look, phone width, both themes and one `<h1>` per screen hold as everywhere else.

## Before you call a paper done

- `quick_check.py` passes for that paper.
- The bank is rebuilt (`build_bank.py --strict`, `build_statements.py`, `build_bank.py --strict`), then `npm run build`, `npm test` and `node scripts/open-check.mjs` pass, and so do the checks `CLAUDE.md` lists for a changed screen, changed bank data and loading.
- A new browser check (for example `scripts/quick-check.mjs`) confirms: the card appears after answering and not before; it does not appear in a running mock; a question without one shows no empty card; the moves page counts match the data; papers kept for mocks stay out of move practice; nothing scrolls sideways at 320 px; both themes. It saves phone and laptop screenshots.
- You have looked at those screenshots yourself.

Then report for that paper:

- quick solves written, accepted, "no shortcut", and none (with the main reasons)
- accepted quick solves by move, and the average length
- how many routes the checker shortened, and how many of its own first answers were wrong
- errors found in existing explanations
- anything you were unsure about
- which file I double-click to see it

## Do not

- Change anything in `UPSC-Prelims-PYQ/`, or in `data/papers`, `data/answers` or `data/classification`.
- Edit an existing explanation without logging it and showing me.
- Ship a quick solve the checker did not agree with, or one that reaches the answer by a trick alone.
- Say that a trick "always works", or that a quick solve will raise my marks by any amount.
- Touch "From the options" or the mock papers.
- Commit, push or deploy anything unless I ask.
