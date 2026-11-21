# Extraction spec: scanned UPSC Prelims paper to JSON

You are transcribing one UPSC Civil Services Prelims question paper from page images into JSON.
The result feeds a study app. A mistyped word in a statement can change the correct answer, so
accuracy of the text matters more than anything else here. Transcribe; do not tidy, correct or paraphrase.

All paths below are relative to `c:\Users\ROG\Himanshu Design\websites\Shreshtha\UPSC\pyq-app\`.
Run every script from inside the `pipeline/` folder with `.venv/Scripts/python <script> ...`.

Several papers are being transcribed at the same time by other agents. Keep every temporary file
you create inside `pipeline/work/zoom/<key>/` or `pipeline/work/tmp/<key>/` (your own paper key).
Do not write helper scripts or images to any shared temp or scratchpad folder: another agent's
files there can silently replace yours, and you would then read a crop of the wrong paper.

## Input

Page images for paper `<key>` (for example `2024-gs`) are at `pipeline/work/pages/<key>/pNN.jpg`,
where NN is the PDF page number starting at 01. Read them with the Read tool.

- Every paper is bilingual. The same questions appear in English and in Hindi, normally on
  alternating pages. Only the English version is wanted.
- The cover prints the test booklet series (A, B, C or D) and a booklet code such as `KSPC-P-GSPO`.
- GS Paper 1 has 100 questions. CSAT Paper 2 has 80.
- Pages are two-column: read the left column top to bottom, then the right column. A question can
  continue from the left column to the right, or onto the next English page.
- The last pages are rough-work space and the English instructions. Skip them.

## How to work

1. Read the first few pages and the last few to find the series, the booklet code and which pages
   are English question pages.
2. Go through the English pages in order, a few pages at a time. Write out the questions from each
   batch of pages straight after reading them, into a part file (see Output). Do not read the whole
   paper and then write from memory.
3. Small print needs a closer look. For superscripts, diacritics, digits, italics, chemical
   formulae and unfamiliar proper names, get an enlarged crop rendered from the PDF:
   `.venv/Scripts/python zoom.py <key> <page> <left> <top> <right> <bottom>` (box as fractions of
   the page, for example `0 0 0.5 0.5` for the top-left quarter). It prints the path of a PNG in
   `work/zoom/<key>/`; Read that file.
   If any word, digit or symbol is unclear, read the page again. If it is still unclear, give your
   best reading, set `needsReview: true` and say exactly what was unclear in `reviewNote`.
   The matching Hindi page can settle a doubtful number or name; use it if you can read it.
4. Merge and validate (see Checks). Fix everything the validator reports.
5. Proofread: pick 8 questions spread across the paper, reopen their pages, and compare your JSON
   with the scan word by word. If you find any error, proofread that whole page and its neighbours.

## Output

Write part files to `pipeline/work/parts/<key>/`:

- `meta.json`
  ```json
  {"key": "2024-gs", "year": 2024, "paper": "gs", "series": "A",
   "bookletCode": "KSPC-P-GSPO", "englishPages": [3, 5, 7]}
  ```
  `englishPages` lists every PDF page that holds English questions.
- `part-01.json`, `part-02.json`, ... each of the form
  ```json
  {"passages": [ ... ], "questions": [ ... ]}
  ```

Then run `.venv/Scripts/python merge_parts.py <key>`, which writes
`data/papers/<key>.json`.

### Question object

```json
{
  "id": "2024-gs-003",
  "number": 3,
  "page": 3,
  "passageId": null,
  "stem": "Consider the following:\n\n1. Pyroclastic debris\n2. Ash and dust\n3. Nitrogen compounds\n4. Sulphur compounds\n\nHow many of the above are products of volcanic eruptions?",
  "options": {"a": "Only one", "b": "Only two", "c": "Only three", "d": "All four"},
  "figures": [],
  "needsReview": false,
  "reviewNote": ""
}
```

- `id` is `<key>-NNN` with the number zero-padded to three digits.
- `number` is the question number printed in this booklet.
- `page` is the PDF page where the question starts.
- `stem` is everything between the question number and option (a), in Markdown.
- `options` holds the text of (a) to (d) without the "(a)" labels.

### Passage object (any block shared by several questions)

CSAT comprehension passages, and blocks such as "Directions for the following 3 (three) items:
Consider the given information and answer the three items that follow", are stored once:

```json
{
  "id": "2024-csat-p01",
  "page": 3,
  "directions": "Directions for the following 4 (four) items:\n\nRead the following two passages and answer the items that follow the passages. Your answers to these items should be based on the passages only.",
  "label": "Passage—1",
  "text": "According to the Food and Agriculture Organization, ..."
}
```

- `id` is `<key>-pNN`, numbered in order of appearance.
- `directions` is the directions paragraph that governs this block. Repeat it on each passage it
  covers. Use `""` if there is none.
- `label` is the printed heading ("Passage—1"), or `""`.
- `text` is the passage or shared information in Markdown. Keep paragraph breaks.
- Every question that depends on the block gets its `passageId`. Other questions have `null`.
- A directions line that covers independent questions with no shared text ("Directions for the
  following 5 items: ...") still becomes a passage object with empty `text`, linked to those
  questions, only if the directions are needed to answer. Otherwise leave it out.

### Text rules

- Keep UPSC's exact wording, spelling, capitalisation, punctuation and diacritics. Use the printed
  curly quotation marks and apostrophes (“ ” ‘ ’), for example “Côte d’Ivoire”, and the printed
  dashes (– —). Options that complete a sentence start lowercase and may end with a full stop:
  keep them that way. Do not fix grammar or factual slips. If something looks like a
  misprint in the paper itself, keep it and mention it in `reviewNote` without setting `needsReview`.
- Join lines that the narrow column broke. Remove a hyphen only where it exists purely because of a
  line break. Remove the extra space UPSC prints before `?`, `:` and `;`.
- Numbered statements or list items go one per line as a Markdown list: `1. text`.
  Keep the original numbering style where it is not 1, 2, 3 (for example `I.`, `II.`, or `A.`, `B.`):
  write those as plain lines such as `I. text`, each separated by a blank line.
- Statement-I / Statement-II items: `**Statement-I:**` on its own line, the statement on the next
  line, a blank line, then `**Statement-II:**` and so on. (The build step turns the single newline
  after the heading into a line break.)
- "Consider the following pairs" and any other tabular matter becomes a Markdown table with the
  printed column headings, written plain even if printed italic. If the row numbers are printed,
  make them the first column under an empty heading cell: `|  | Port | Well known as |`, with rows
  such as `| 1. | Kamarajar Port | ... |`.
- Match List-I with List-II questions: one table with the two lists side by side, labels kept
  (A, B, C, D and 1, 2, 3, 4). If the options are a grid of codes, write each option as it reads,
  for example `A-2, B-3, C-1, D-4`.
- Keep bold or italic emphasis where it carries meaning, such as *not*, **incorrect**; bold-italic
  is `***not***`. Scientific names, titles of works and Latin phrases printed in italics stay italic.
- An unnumbered lead-in sentence before a list stays as its own paragraph.
- Maths: use Unicode (× ÷ − ≤ ≥ ≠ √ π ° ½ ² ³) and `<sup>`/`<sub>` tags. Write fractions as `a/b`,
  with brackets where needed to keep the meaning: `(x + 1)/(y − 2)`. No LaTeX.
- Do not include the question number, the option labels, page footers, booklet codes or "P.T.O.".
- Options are often printed in a 2×2 grid: (a) and (b) on one row, (c) and (d) on the next.
- A word hyphenated only because of a line break takes its normal dictionary form ("schoolchildren",
  "non-negative"). This does not need `needsReview`.

### Extra rules for CSAT (maths, reasoning, comprehension)

- Enlarge every question that has numbers, symbols, superscripts, sequences or blanks with `zoom.py`
  before transcribing it. A wrong digit makes the question unanswerable.
- Decimal point: UPSC prints a raised dot (3·5). Write a normal full stop (3.5).
- Exponents and subscripts: always `<sup>` and `<sub>` (x<sup>2</sup>, 10<sup>−3</sup>), not ² ³.
- Variables printed in italics (x, y, k, P) are written plain.
- Write `<` and `>` as themselves with a space on each side (`p < q`). Other symbols as Unicode:
  ≤ ≥ ≠ ≯ ≮ ≈ ∠ △ ∥ ⊥ … and so on.
- A literal asterisk used as a symbol or operator is written `∗` (U+2217), and a literal underscore
  used as a blank is written `\_`, so that Markdown does not read them as emphasis.
- ₹ is written with no space before the amount (₹500).
- Lines printed centred or displayed on their own (a series, an equation, a letter pattern) go in
  their own paragraph.
- Labelled parts such as "Question:", "Statement-1:", "Conclusion-I:", "Main Statement:" follow the
  Statement-I form: `**Question:**` on its own line, then the text on the next line. Use a plain
  hyphen in these labels and wherever options repeat them ("Only Conclusion-I follows").
- Shared information that sits inside one question (a sentence before "Question:") stays in that
  question's stem as its own paragraph. Only material shared by two or more questions becomes a
  passage object.
- Bold words inside directions ("**two passages**") may be written plain.
- A misprint or doubt inside a passage is recorded in the `reviewNote` of the first question linked
  to that passage.

### Figures

When a question, an option or a passage contains a diagram, chart, map or picture that cannot be
written as text or a table:

1. Add an entry to `figures` on the question (or on the passage, which may also carry `figures`):
   ```json
   {"file": "2024-csat-q023-1.png", "page": 12, "bbox": [0.08, 0.31, 0.47, 0.52]}
   ```
   `bbox` is `[left, top, right, bottom]` as fractions of the page image's width and height.
   File names: `<key>-qNNN-<n>.png` for questions, `<key>-pNN-<n>.png` for passages.
2. Place it in the text where it belongs with `![figure](2024-csat-q023-1.png)`. If the four options
   are pictures, each option's text is just such an image reference (crop each separately), or, if
   they cannot be separated cleanly, crop them together into the stem and write the options as
   `Figure (a)` and so on.
3. After merging, run `.venv/Scripts/python crop.py <key>` and Read each cropped file in
   `data/figures/` to check it shows the whole figure and nothing else important is cut off.
   Adjust the bbox and rerun until it is right. A little margin is fine.

Data tables go in as Markdown tables, not figures, unless they are too complex to represent.

## Checks

Run `.venv/Scripts/python validate.py <key>`. It must print `OK`.
It checks the question count, unbroken numbering, four non-empty options, passage and figure
references, and flags suspicious characters.

## Report back

Reply with a short report, nothing else:

- series and booklet code, and the list of English pages
- questions and passages extracted, figures cropped
- every question you set `needsReview` on, with the reason
- any suspected misprints in the paper itself
- what the proofread found
- anything in this spec that did not fit the paper, and what you did instead

## Image passages (only when your task says "use image passages")

For some older CSAT papers, transcribing the long comprehension passages fails, so the app shows each
passage as a crop of the scanned page instead. When your task says so:

- Do **not** transcribe the passage text. Transcribe the passage's `directions` and `label` as usual.
- Set `text` to one image reference per crop, each on its own line, for example
  `![Passage 1](2017-csat-p01-1.png)` and, if the passage continues in the next column or on the
  next page, `![Passage 1, continued](2017-csat-p01-2.png)`.
- Add a matching entry to the passage's `figures` for each crop, with `page` and `bbox` as for any
  figure. Crop exactly the passage text: from its first line to its last line, the full column width,
  without the heading "Passage—1" (it is in `label`), and without the questions that follow.
- Everything else is transcribed normally: every question stem and every option, even when an option
  quotes a sentence from the passage.
- After `crop.py`, Read every passage crop and check that no line is cut off at the top or bottom and
  that no question text is included. Adjust the bbox and re-crop until it is right.
