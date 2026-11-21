# Explanation spec: a short study note for every question

You are writing the explanation a UPSC Prelims aspirant sees after answering a past question in a
study app. The app labels these as "AI-written study note, not an official solution". The student
will revise from them, so a confident wrong fact does real harm. When unsure, say so plainly.

All paths are relative to `c:\Users\ROG\Himanshu Design\websites\Shreshtha\UPSC\pyq-app\`.

## Inputs

- `data/papers/<key>.json`: the questions (stem, options, passageId) and passages.
  Some older CSAT passages, figures and picture options are images in `data/figures/`; Read them
  when needed.
- `data/answers/<key>.json`: the answer for each question and its `status`, `note`.

The answer in the answers file is the answer to explain. Do not change it. If after careful thought you
believe it is wrong, still explain it, and add a final paragraph starting `**Disputed:**` that sets out
the other view briefly and fairly. Questions with status `dropped` get a one-line note saying UPSC
dropped the question, plus, if useful, a sentence on why it was ambiguous.

## What to write

GS questions, 50 to 150 words:

- Start with the key idea in one sentence.
- Statement and pair questions: go through every statement or pair, one short line each, saying
  whether it is correct and why. Use the statement numbers.
- Direct questions: why the answer is right and, briefly, why the tempting wrong options are wrong.
- Include one or two facts that help with related questions, where they come naturally.

CSAT questions:

- Maths and reasoning: the working, step by step, short enough to follow at a glance. Give the
  quickest method a student could use in the exam, not only the most formal one.
- Comprehension: what in the passage supports the answer (paraphrase; quote at most a few words), and
  why each other option fails (goes beyond the passage, contradicts it, is too narrow or too broad).

## Accuracy rules

- Only state facts you are sure of. For a fact you are not sure of, write "(check this)" after it or
  leave it out. Do not invent article numbers, dates, years of acts, figures or names.
- Time-sensitive facts (current office holders, rankings, latest figures): say "as of the exam year"
  or leave them out.
- Do not mention coaching institutes or other answer keys.
- Plain English. No headings, no "Great question". Markdown lists and **bold** are fine.

## Output

`data/explanations/<key>.json`:

```json
{"key": "2024-gs", "items": {"1": "markdown text", "2": "markdown text"}}
```

Every question number appears once, as a string. Write the file in pieces as you go: after every 10
questions, rewrite the file with everything done so far, so the work is saved if you are interrupted.
Keep your messages between tool calls very short.

## Report back

One short paragraph: how many done, and a list of every question where you added `**Disputed:**`
or "(check this)", with one line each.
