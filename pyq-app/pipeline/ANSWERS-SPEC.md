# Answer-key spec: find and verify the answers for one paper

You are adding the correct answer to every question of one UPSC Civil Services Prelims paper, for a
study app. A wrong answer in a study app teaches the student a wrong fact and costs them marks, so
being honest about how sure each answer is matters as much as finding it.

All paths are relative to `c:\Users\ROG\Himanshu Design\websites\Shreshtha\UPSC\pyq-app\`.

## Input

`data/papers/<key>.json` holds the transcribed paper: `series` (the test booklet series, usually A),
and `questions`, each with `number`, `stem` and `options` a to d. Read it first.

## The one trap that matters most

UPSC prints four booklet series (A, B, C, D) with the same questions in a different order, and the
options can also be reordered between series. An answer key for Series B is useless for a Series A
booklet if you match by question number. So:

- Find out which series every key you use is for.
- Match every answer by **question content**, never by number alone. For each key, spot-check at least
  five questions spread across the paper: the key's question N must be the same question as our N,
  and the key's answer letter must point at the same option text as in our booklet. If a source
  shows question text (many coaching keys do), compare against it. If a key is for another series,
  you may still use it, but only by mapping each question through its text, and you must say so.
- If you cannot establish the series or the mapping of a source, do not use that source.

## Sources, in order of preference

1. The official UPSC answer key. UPSC published final keys for Prelims after each exam cycle ended
   (for many years as PDFs on upsc.gov.in; the 2026 site rebuild removed the archive). Copies of these
   official PDFs are still hosted elsewhere (for example on news sites, coaching sites, or the Internet
   Archive at web.archive.org). An official key also tells you which questions UPSC **dropped**.
2. Answer keys published by established coaching institutes and education news sites soon after the
   exam (for example Vision IAS, ForumIAS, Drishti IAS, InsightsIAS, Vajiram & Ravi, ClearIAS, Jagran
   Josh, Testbook, Adda247). These are unofficial and do sometimes disagree with each other and with
   the official key.

Use the WebSearch tool (load it via ToolSearch with query `select:WebSearch` if it is deferred) and
the `web-fetch` agent type, or WebFetch if you have it, to read pages. Pages that need a sign-in or
that refuse automated fetches: skip them and try another source. Do not send any personal details
anywhere. PDFs: if a fetched PDF is saved to disk, you may read it with the Read tool.

## Status of each answer

Give every question exactly one status:

- `official`: from an official UPSC key whose series/mapping you verified.
- `provisional`: from an official UPSC *provisional* key (issued soon after the exam, before
  the final key). Use `official` only for a final key.
- `cross-checked`: no official key, but two independent unofficial keys agree (two pages from the same
  institute, or one site copying another, count as one source).
- `single-source`: only one usable key was found.
- `unverified`: no key found, or the keys disagree and none is official. Work the question out yourself,
  give your best answer, and say in `note` what the disagreement was.
- `dropped`: the official key marks the question as dropped/cancelled. `answer` is `null`.

Where an official key exists, it wins even if coaching keys disagree; mention notable disagreement in
`note`. Where you have doubts about an official answer (they are occasionally contested), still use it
and add a short `note`.

For CSAT maths and reasoning questions you can check the key yourself by solving. If your own working
contradicts a single unofficial key, mark it `unverified` and explain in `note`.

## Output

Write `data/answers/<key>.json`:

```json
{
  "key": "2024-gs",
  "series": "A",
  "sources": [
    {"name": "UPSC official answer key, Series A", "url": "https://...", "kind": "official"},
    {"name": "Vision IAS answer key, Series A", "url": "https://...", "kind": "coaching"}
  ],
  "answers": {
    "1": {"answer": "d", "status": "official", "note": ""},
    "2": {"answer": "a", "status": "cross-checked", "note": "Vision and Drishti agree."},
    "57": {"answer": null, "status": "dropped", "note": "Dropped in the official key."}
  },
  "summary": "One or two sentences: which sources, which series, how matched."
}
```

- Every question number of the paper appears once as a key, as a string.
- `answer` is one of `a`, `b`, `c`, `d`, or `null` only for `dropped`.
- If the official key accepts more than one option for a question, put the first in `answer` and the
  others in `"alt": ["d"]`, and say so in `note`.
- `kind` is `official`, `coaching` or `other`.
- Keep `note` empty unless there is something a student should know.

Then run from the `pipeline/` folder: `.venv/Scripts/python check_answers.py <key>`. It must print `OK`.

## Report back

A short report: sources used (with series and how you confirmed the mapping), counts per status,
the list of `unverified` and `dropped` questions with one line each, and anything odd.
