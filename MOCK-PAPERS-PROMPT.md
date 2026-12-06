# Make mock papers for the coming Prelims that are as close to the real paper as the evidence allows

I run a UPSC Prelims study group that uses the app in `pyq-app/`. It holds every GS Paper 1 and CSAT question
from 2016 to 2026 (1,980 questions) with answers, explanations, topic labels and repeated-concept groups. Read
`pyq-app/README.md` first.

I want full mock papers for GS Paper 1 of the coming exams (2027, then 2028 and 2029) that come as close to
the real paper as anything can. I would like them to predict the paper. Hold me to the truth about that instead:
tell me what can be predicted and how well, build to that, and never claim more than you measured.

## Start from what the papers themselves show

Do not start from what coaching institutes say UPSC asks. Count it. `pyq-app/pipeline/mock_pattern.py` reads
the bank and prints the pattern and a backtest: it forecasts each paper from 2021 on using only the papers
before it, then counts how many of that paper's 100 questions the forecast placed correctly. Run it, read all
of its output, and re-run it whenever a new paper has been added to the bank. In December 2026 it said:

| What you try to predict | Right, out of 100 questions (2021-2026) |
|---|---|
| The subject of each question | 87 |
| The topic (77 topics) | 56 |
| The format | 77 on average; 38 in 2023, 72 in 2026 |
| A concept asked before, with the **same fact** asked again | 2 to 5 |
| A concept asked before, with **a new fact** | 57 to 77 (76 in 2026) |
| Nothing like it in any earlier paper | 20 to 38 (22 in 2026) |

Four things follow, and the papers must be built on them:

1. **The question cannot be predicted; the concept can.** Only one question in 1,100 was ever repeated. But
   three quarters of every paper returns to one of about 340 concepts and asks something new about it. So a
   mock question should sit on such a concept and ask the fact UPSC has *not* asked yet: the neighbouring
   provision, the option it printed but never asked about, the same idea through a new case, the exception.
2. **No concept is "due".** A concept asked before comes back in about one paper in five, whether it was asked
   once or five times, last year or six years ago. The script measures this; do not invent cycles. Because the
   chances are flat, coverage is what counts: in the backtest the 100 likeliest concepts covered 18 to 30 of the
   next paper's questions, and 300 covered 54 to 68. So the mocks must never share a concept.
3. **About a quarter of every paper is new ground**, most of it the static background of something that was in
   the news in the 18 months before the exam. The 2026 paper asked about events as late as February 2026. This
   part can only be written close to the exam.
4. **The format changes without warning.** 2023 replaced answer codes with "how many are correct" and
   Statement I / II; 2026 went back to codes and added lists to match. A student must be ready for both, so the
   papers should differ in format on purpose.

## What to build

Full papers of 100 questions, labelled for the exam year. For each paper:

- **Subjects:** the split the backtest forecasts, or a deliberate lean inside the range UPSC has used when
  several papers are made together. Say which.
- **Concept questions (about 75):** each on a different repeated concept, likeliest first, spread over topics
  as the forecast spreads them, and no concept used by another of my mock papers.
- **New-ground questions (about 25):** on what was in the news from 18 months before the exam up to the day
  you write. First research that window properly, by subject, from official and primary sources, and keep the
  list (`pipeline/work/mock-papers/hooks/`): what happened, the static facts behind it, the sources. Then
  write on the static facts, the way UPSC does, not on the headline.
- **Formats and shapes:** by count, from the script. Match how many statements a question has, how often all
  of them are true, how often "None" is the answer, and how the answer letters fall. A paper with a pattern in
  its answers teaches the pattern, not the subject.
- **Difficulty:** the qualifying score has been 75 to 98 out of 200 since 2018. A mock most of the group scores
  130 in is not a mock. Hard should mean that it needs reasoning or elimination, never that it is obscure.
- **Every explanation** ends with "Also learn": two or three more facts on the same concept that UPSC has not
  asked. Since the real paper will ask a new fact about the concept, this line is where most of the value is.

`pyq-app/pipeline/MOCK-PAPERS-SPEC.md` has the working rules for writers and checkers, and
`pyq-app/pipeline/mock_papers.py plan` lays out the slots. Improve both when you find a better way; keep
them the single place the rules live.

## Accuracy comes before everything else

There is no answer key for these questions. A confident wrong fact will be learnt by forty people and nobody
will catch it. So:

1. **Writer and checker are different agents**, and where possible different models. The checker first answers
   every question blind, from the stem and options alone, then checks every claim against sources. A question
   ships only when the checker's blind answer equals the key and no claim is disputed. Disagreements are
   fixed and re-checked, or dropped. Write spares so that dropping is cheap.
2. **Look up anything that can change or that is recent**: members, counts, rates, limits, lists, who runs
   what, the status of a Bill or mission. Use an official or primary source, store the URL, and date the fact
   ("as of December 2026"). The model's memory of the last two years is not a source.
3. **Static facts need a basis too**: the Article, the Act and section, the NCERT chapter, the standard text.
4. **Nothing may rest on an event that has not happened.** A paper for a later year asks what is true today
   about the thing that is scheduled.
5. **Never recreate a UPSC question**, and never copy a question from a coaching institute, a test series or
   a website. The script must compare every new question with the whole bank and with the "From the options"
   questions, and refuse near-copies.

## The three papers, and what each can honestly be today

- **2027**: the full method. Its news window is open until about March 2027, so in April 2027 run the
  refresh below.
- **2028 and 2029**: the concept questions are as good now as they will ever be. The new-ground questions
  can rest only on what is already scheduled (a census, a mission, a summit host, a deadline) and on static
  ground the bank has never asked. Label these two papers as early editions, in the paper itself.

**The yearly refresh (each March or April before the exam):** add the latest real paper to the bank and re-run
`mock_pattern.py`; research the news since the last research date; replace that year's new-ground questions
and any concept question the latest real paper has overtaken; re-check every dated fact older than six
months; rebuild. Keep the replaced questions in the work folder, not in the paper.

## Then measure it against the real paper

This is the part that makes next year's papers better and keeps the claim honest. After each exam, once the
paper is in the bank, run `pyq-app/pipeline/mock_score.py <year>` and report plainly: how many of the 100 real
questions fell on a subject, a topic and a concept the mock carried, and how many asked a fact that a mock
question or its "Also learn" line had stated. Put the number at the top of the next year's papers. If it is
low, say so and say what you will change.

## Where things go

- `pyq-app/data/mock-papers/pattern.json`: the measured pattern (made by the script, never by hand)
- `pyq-app/data/mock-papers/<mock>.json`: the accepted questions of each paper, with `status`, `facts`,
  sources and `asOf`
- `pyq-app/pipeline/work/mock-papers/`: plan, news research, drafts, blind answers, verdicts, rejects
- `pyq-app/Mock papers/`: the papers a student opens by double-click. One file per paper, complete in
  itself (no server, no internet): the paper with a two-hour clock, UPSC marking (2 marks, one third off for a
  wrong answer), then the key and explanations. It must print cleanly as a question paper and as a key. White
  background, Lexend for headings, Atkinson Hyperlegible Next for text, plain English.
- Every paper says on its first page: AI-written mock, not a UPSC paper, not a prediction of the questions; how
  it was built; what it measured against the last real paper; the date its facts were checked.

Keep these questions out of the UPSC question bank, the app's mocks, revision and statistics unless I ask for
them to be added.

## Before you call a paper done

- `mock_papers.py accept` passes: 100 questions; the planned subject and format counts; shape and
  answer-letter limits; every question checked; no near-copy of a PYQ; every changeable fact dated and sourced.
- You have opened the built paper yourself, sat ten questions in it, finished it, and looked at the print view.
- Report: questions written, accepted, fixed and rejected, with the main reasons for rejects; how often the
  checkers' blind answers matched; how many questions rest on a live web check; subjects, formats and answer
  letters per paper; everything you were unsure of; and which file I open.

## Do not

- Tell me or the students that these papers predict the questions, or put a percentage on them that the
  backtest or a real paper did not give you.
- Ship a question the checker did not agree with, or a changeable fact without a date and a source.
- Change anything in `UPSC-Prelims-PYQ/` or the UPSC data files.
- Deploy or publish anything.
