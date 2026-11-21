# Repeated-concept grouping: spec

Goal: a UPSC Prelims aspirant wants to see which **concepts UPSC keeps coming back to** across 2016–2026.
UPSC rarely repeats a question word for word: it changes the angle, flips "correct" to "not correct", swaps
the example, moves the fact into a pair or a statement, or asks the same idea through a different case.
Your job is to see through that and group questions that test the same underlying concept.

## Input

A JSONL file, one question per line: `id`, `year`, `subject`, `topic` (existing broad topic id), `topicName`,
`format`, `stem`, `options`, `answer` (key letter), `explanation` (first 600 chars of a study note),
and for CSAT comprehension `passage` (text or a note that it is an image).

Read **every** line. Do not sample.

## Output: three levels

- **Theme**: a recurring area inside the subject, e.g. "Parliamentary procedure", "Wetlands and Ramsar",
  "Monetary policy tools", "Bhakti saints". Typically 3–10 per subject group (more for big subjects).
- **Concept**: the specific idea tested repeatedly, inside a theme. It must be specific enough to revise
  from in one sitting. Good: "Which Bills lapse on prorogation vs dissolution of Lok Sabha",
  "What raises or lowers the money multiplier (CRR, SLR, banking habit)", "Sthanakvasi and other Jain sects".
  Too broad: "Parliament", "Banking", "Jainism". Too narrow (a single fact that only one question asks).
- A concept qualifies only if its questions come from **at least 2 different years**. Same-year-only
  clusters are dropped. A theme qualifies only if its concepts together span at least 2 years.
- A question may sit in **at most 2 concepts** (only when it genuinely tests both). Questions that repeat
  nothing are simply left out; that is expected and fine. Do not stretch a concept to swallow them.
- Themes may cross the existing `topic` boundaries if that is the honest grouping.

For CSAT: concepts are recurring **problem types and tricks** (e.g. "Clock-hand angles", "Remainders of
large powers", "Data sufficiency: parity of integers", "Letter-sequence completion", "Seating arrangement
around a circle", "Days of the week / calendar"), and for comprehension, recurring **question types**
(central idea, logical assumption, corollary, inference, author's attitude) crossed with recurring
**passage subjects** (climate change, agriculture and food security, governance, ethics). Make comprehension
concepts by passage subject where the passage text or the questions reveal it, and keep one theme for
question types.

## What to write for each concept

- `name`: short, specific (max ~70 chars).
- `core`: 1–2 sentences: the underlying fact/idea/method UPSC keeps testing, stated so a student can learn it.
- `twist`: 1–2 sentences: how UPSC varied it across years (angle flipped, new example, statement vs pair,
  different number), naming the years. This is the most valuable field; be concrete.
- `questions`: list of question ids, chronological.
- `strength`: "same-fact" (essentially the same fact re-asked), "same-concept" (same idea, different fact
  or case), or "same-method" (CSAT: same solving technique).

## Format

Write a single JSON file (UTF-8, valid JSON, no comments) at the output path you are given:

```json
{
  "group": "<group name>",
  "themes": [
    {
      "name": "Parliamentary procedure",
      "summary": "One sentence on why this theme keeps coming back.",
      "concepts": [
        {
          "name": "...", "core": "...", "twist": "...", "strength": "same-concept",
          "questions": ["2016-gs-001", "2022-gs-014"]
        }
      ]
    }
  ]
}
```

Sort themes by how many distinct questions they hold, most first; concepts inside a theme likewise.
Use only ids that exist in your input file. Before finishing, re-read your file and check: valid JSON, every
concept spans ≥2 years, no question in more than 2 concepts, no invented ids.

Write in plain English for a student; no hype words. Explanations in the input are AI study notes: use them
to understand a question, but the `core` must be correct on its own; if unsure of a fact, describe the concept
without asserting the uncertain detail.

Your final reply: just the number of themes, concepts and distinct questions grouped, plus any doubts (one
line each). Do not paste the JSON back.
