# Build a UPSC Prelims PYQ practice app from the scanned papers in this folder

I am preparing for the UPSC Civil Services Prelims. The folder `UPSC-Prelims-PYQ/` holds the official question papers for 2016 to 2026: GS Paper 1 and CSAT Paper 2 for each year, 22 PDFs, about 1,980 questions (100 per GS paper, 80 per CSAT paper). `UPSC-Prelims-PYQ/README.md` explains where they came from.

I want you to turn these papers into a clean question bank and build an app on top of it that I will use every day until the exam.

The app is only as good as the data under it. A practice app with a mistyped statement or a wrong answer teaches me wrong facts, which is worse than having no app. So most of the care belongs in stages 1 and 2 below. The app itself is the easier part.

## What is already known about the files

I checked these, so you do not need to rediscover them:

- 21 of the 22 PDFs are scanned images with no text layer. Only 2023 GS Paper 1 has one, and it is noisy (for example "Artoca7pus" for "Artocarpus", stray "~" characters), so use it only as a cross-check.
- The scans are clean. A page rendered about 1,300 px wide is easy to read.
- Every paper is bilingual. English and Hindi versions of the same questions sit on alternating pages. I only need the English version.
- Pages are two-column. Questions include numbered statements, "consider the following pairs" tables, and Statement-I / Statement-II items. CSAT has passages shared by several questions, plus figures and maths.
- The cover page prints the booklet series (the 2024 GS paper here is Series A). Question order differs between series A, B, C and D.
- Most papers are 48 pages. 2016 and 2017 GS are 40, and 2026 GS is 56. The 2016 GS pages are landscape, so they may hold two booklet pages per sheet.
- From 2019 onwards each PDF page is one full-page embedded image. In 2016 to 2018 each page is a stack of horizontal image strips, so render those pages instead of extracting images.
- This is Windows with Python 3.15 and Node. `pypdf` and Pillow are installed. Tesseract and `pdftoppm` are not. PyMuPDF has a wheel that pip can fetch for this Python, if you want it for rendering.
- There are no answer keys in the folder, and upsc.gov.in currently hosts none for these years.

## Stage 1: Extract the questions

Render the English pages to images and read them yourself, using your own vision. Classic OCR would struggle with the two-column layout and the pair tables, and the scans are clear enough to read directly.

Do one paper end to end first. 2024 GS Paper 1 is a good pilot. Settle the data format and the checks on it, then fan out with one subagent per paper, each writing one JSON file per paper. If the pilot shows a problem you cannot solve, stop and tell me. Otherwise carry on.

Each question needs:

- a stable id such as `2024-gs-017`, the year, the paper, the question number as printed, and the booklet series
- the question text exactly as printed, with statements, lists and tables kept as structure (Markdown is fine), and italics kept where they carry meaning, as in "not"
- options (a) to (d)
- for CSAT, a link to its shared passage and directions, stored once
- any figure, cropped from the page and saved as an image
- the source PDF and page number
- a `needsReview` flag for anything you could not read with confidence

Transcribe, do not tidy. Keep UPSC's wording even where it looks odd. One changed word in a statement can change the answer.

Then verify:

- Write a validation script and run it on every paper. It should check the question count (100 or 80), unbroken numbering, four non-empty options each, and that every passage and figure reference resolves.
- Have a fresh subagent compare a random sample of about ten questions per paper against the scans, word for word. If a paper shows errors, re-check that whole paper.

Keep the compressed English page images. The app should offer "view original page" on every question, so I can check a transcription against the scan.

## Stage 2: Answers and classification

**Answers.** This is the riskiest part. UPSC published official keys for most of these years after each exam cycle ended, and copies still circulate, as do coaching institute keys.

- Search the web, and prefer a copy of the official UPSC key where you can find one.
- Keys are specific to a booklet series. Match the series printed on each paper's cover, or match by question text. Never match by question number alone.
- Cross-check every paper's key against a second independent source.
- Record for each question where its answer came from and a status: `official`, `cross-checked` (two independent sources agree), `single-source`, or `unverified`.
- UPSC drops a few questions most years. Mark those `dropped` and leave them out of scoring.
- Where sources disagree or nothing can be found, work the question out yourself, mark it `unverified`, and say so in the app. Never fill an answer silently.

**Classification.** Define the taxonomy once, in one file, before classifying anything. Then classify every question in one consistent pass that picks from that fixed list, so the same topic never ends up under three names.

- GS subjects: History (Ancient, Medieval, Modern, Art and Culture), Polity and Governance, Geography (Physical, India, World), Economy, Environment and Ecology, Science and Technology, International Relations and Current Affairs. Add a topic level under each, for example Polity > Parliament.
- CSAT subjects: Reading Comprehension, Logical Reasoning, Basic Numeracy, Data Interpretation, Decision Making.
- Question format, separately from subject: direct single answer, multi-statement with answer codes, "how many of the above", pair matching, Statement-I / Statement-II.

## Stage 3: The app

Previous year questions do four jobs in preparation, and the app should be arranged around them:

1. **See what UPSC asks.** A trends view: a year by subject grid of question counts, topic weightage inside a subject, and how question formats have shifted over the years. Clicking any cell opens those questions.
2. **Practise a topic while studying it.** A question bank I can filter by paper, year, subject, topic, format and my own status (unattempted, correct, wrong, bookmarked), with text search. I build a practice set from any filter and answer one question at a time. The answer shows only after I commit.
3. **Sit a full paper under exam conditions.** A mock mode per year and paper, with a timer (2 hours), a question palette, mark for review, and no answers until I submit. Score it the way UPSC does. GS: 2 marks each, minus one third of that for a wrong answer. CSAT: 2.5 marks each, the same one-third penalty, qualifying at 33 percent (66 of 200). Blank answers score zero. Then show a breakdown by subject.
4. **Revise mistakes.** A revision queue that brings back wrong answers on a simple spaced schedule (for example after 1, 3, 7 and 21 days) until I get them right repeatedly.

Three smaller things that matter a lot for this exam:

- **Confidence marking.** Before the answer shows, I mark "sure", "fairly sure" or "guess". Report my accuracy and my net marks at each level. With negative marking, the main strategic question in Prelims is whether my guesses pay off, and this answers it with my own data. Questions I guessed correctly should also enter the revision queue.
- **Notes, bookmarks and flags on each question.** A flag means "I think this text or answer is wrong". Let me export the flags so they can be fixed in the data.
- **A home screen** showing how much of the bank I have covered, accuracy by subject, my weakest topics, and what is due for revision today.

Always show an answer's status next to it when it is not `official` or `cross-checked`.

Technical constraints:

- A static web app with no backend, no login and no network calls at run time. The question bank ships with the app as JSON.
- My progress lives in the browser. Browser storage can be wiped, and I will use both my phone and my laptop, so include export and import of all progress as one file.
- It must work well on a phone, where most revision happens, and on a laptop, where I will sit mocks. Add keyboard shortcuts for answering and moving on.
- Vite, React and TypeScript is my suggested stack. Use something else if you have a good reason.
- Keep the design calm and readable for long sessions, with light and dark themes. Good typography for question text matters more than decoration.
- Put the app in a new folder `pyq-app/` beside `UPSC-Prelims-PYQ/`. Do not change anything inside `UPSC-Prelims-PYQ/`.
- Do not deploy or publish anything. I will decide that later.

Do not build accounts, a server, leaderboards, streak gamification, an AI chat, or a current affairs feed.

## Stage 4: Explanations (last, only after everything above is verified)

Add a short explanation to each GS question: why the answer is right, and for statement questions, which statements are wrong and why. For CSAT numeracy and reasoning, show the working. Label these in the app as AI-written study notes, not official solutions. If you are unsure of a fact, say so in the note instead of asserting it.

## Before you call it done

- The validation script passes for all 22 papers.
- The scoring arithmetic has unit tests, including dropped questions and blank answers.
- You have run the app in a browser and gone through each flow yourself: filter and practise a set, sit and submit a short mock, see a wrong answer reappear in revision, reload and confirm progress survived, then export and re-import it.

Then give me a report with:

- questions extracted per paper
- how many answers fall under each status, per paper
- every question flagged `needsReview` or `unverified`
- anything you could not do
- how to start the app
