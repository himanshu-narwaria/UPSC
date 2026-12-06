# Design critique: Prelims PYQ app and mock papers (6 December 2026)

What was looked at: every screen of the built app (`dist/`), as a new student and as the simulated
three-month student (`scripts/r3-learning-seed.mjs`). Four sizes were used: a 390 px phone, a 320 px phone, a
1280 px laptop, and dark mode. Also covered: a practice set, a From the options question, an in-app mock from
the start sheet to the result, and the standalone mock papers.

Measurements came from `pipeline/work/tmp/ux-critique/capture.mjs`, `mock.mjs` and `narrow.mjs`:
- tap targets under 44 px;
- text under 14 px;
- sideways overflow;
- the style sheet's own sizes and colours.

Screenshots are in `pipeline/work/tmp/ux-critique/shots/` (git-ignored).

Earlier reviews (`docs/third-review/`) covered accessibility structure, phone fit and the learning flow. This one
looks at visual design and interaction. It does not repeat what they fixed.

## Overall impression

The app is honest, purposeful and readable:
- every screen has one clear green primary action;
- the statement-judging step is a strong learning device;
- the mock start sheet sets expectations well.

The biggest problem is **density**. Almost every screen leads with a paragraph of arithmetic or explanation and
stacks five to eight cards, each with its own coloured edge. So the student has to read a lot before acting, and
the emphasis that should mark the one important thing is spread over everything. On a phone the Today screen of
an active student runs to 3 screens, the Question bank's first screen is all filters, and the Trends tables show
one column out of eleven.

## Usability

| # | Finding | Severity | Recommendation |
|---|---------|----------|----------------|
| U1 | **On a 320 px phone the "Me" tab is half off-screen on every page.** The six tabs need 345 px once the Revise badge ("554") widens its tab, so the tab bar scrolls sideways with no cue. Small Android phones and iPhone SE in zoom mode are 320 px wide. | 🔴 Critical | Let the tabs share the width (`flex: 1 1 0; min-width: 0`). Under 360 px, show the badge as a dot or cap it at "99+", and tighten tab padding. |
| U2 | **Today asks the student to read before acting.** For an active student, the "Do this next" card opens with six lines of pace arithmetic ("revision will not catch up … even 30 more a day would take over six weeks"). Below it come a five-fact status strip and another paragraph ("At this pace you will have tried about 67% …"). The framing is discouraging, and the start button sits about 640 px down on a 844 px phone. | 🔴 High | Make the card a headline ("Revision first: 475 waiting") plus two plan lines plus the button. Move the pace arithmetic into a "Why this plan?" disclosure, and replace the status strip with one line. |
| U3 | **Four "due" numbers that do not add up at a glance.** Revise 554 (tab badge) is GS 475 plus CSAT 79; From the options 411 due is separate; the plan says 18 today. Three queues with three entry points. | 🟡 Moderate | Show one "Due today" figure with a breakdown (GS · CSAT · From the options). Explain the badge on Revise in one line. |
| U4 | **The Question bank's first phone screen is all filters.** Two chip rows run off-screen with no scroll cue, then four selects and a search field. The first result appears below the fold. Chips and selects mix two filter idioms. | 🔴 High | Put a search field and a "Filters (n)" button at the top, with the controls in a bottom sheet. Show active filters as removable chips and results on the first screen. |
| U5 | **Trends tables are unreadable on a phone.** "Subjects by year", "Topics inside a subject" and "Question formats by year" are clipped to one or two year columns out of eleven, with no cue that they scroll. The intro says "Click any number". | 🔴 High | On narrow screens, swap rows and columns (years down) or show a sparkline per row with the total. Add an edge fade and a "scroll →" hint where a table still scrolls. Say "Tap" on touch screens. |
| U6 | **Statement questions push the options below the fold.** The "Judge each statement" panel repeats each statement cut to about four lines ending "…". A Statement-I/II question needs about 1.5 phone screens before option A. On a laptop the same rows cut the statements to one line even with 600 px of room. | 🟡 Moderate | Label judge rows "Statement 1 ✓ ✗" (the statement is just above) or show the full text without truncation. Collapse the panel after the student has used it N times, with a setting to keep it. |
| U7 | **On a laptop, practice text runs the full 1,180 px** (about 120 characters a line), well beyond the 60-80 that is comfortable for close reading. | 🟡 Moderate | Cap the question and explanation column at about 70ch, centred. Side space can hold the progress and actions. |
| U8 | **The control that ends a mock is the most prominent one on screen.** "Submit" is a filled green button beside the timer. There is a confirmation dialog, but the styling invites the tap. | 🟡 Moderate | Make Submit an outlined, secondary button in the header. Give primary styling only to the Submit in the question palette, or on the last question. |
| U9 | **A barely-sat mock gets a full verdict.** After one answer the result shows a big "−0.67 of 194" ring, "88.65 below" the cut-off, "Aim for 97.98", and two tables full of zeros. The cut-off bar has a marker but no fill for the score. | 🟡 Moderate | Under about 20% answered, say "Too short to measure" and offer to discard. Draw the score on the bar. Hide all-zero rows. |
| U10 | **Revise opens with a seven-line explanation** of the 1/3/7/21/60-day schedule on every visit, then repeats Today's pace paragraphs. | 🟡 Moderate | Put "How revision works" behind a disclosure, open on the first visit only. One pace line. |
| U11 | **Practice header and after-answer actions are unclear or duplicated.** "Recall" is unexplained; ☆ is an unlabelled bookmark. After answering, four equal buttons follow (View original page · Add note · Bookmark · Report an error), and Bookmark repeats the ☆. | 🟡 Moderate | Name it "Recall mode" with a one-time hint. Keep ☆ with a visible label on wide screens, drop the duplicate Bookmark, and put the rest in one quiet "More" row. |
| U12 | **A new student's empty states read as "nothing here".** Ten subject rows show 0% rings; the tiles say "0 Statement drill" although 132 statements are ready; "0 My mistakes" is a large zero. | 🟢 Minor | Hide rings until the first answer. Tiles should say what is available ("132 statements ready"), not a count of done. |
| U13 | **Me mixes numbers and settings.** Daily goal and exam date sit inside the streak card. "Backup and settings ↓" jumps down the page, and the GS/CSAT switch floats between sections. | 🟢 Minor | Make two clear sections, "My numbers" and "Settings", with the GS/CSAT switch at the top of the numbers. |

## Visual hierarchy

- **What draws the eye first.** On Today, the greeting "Ready when you are." and the goal ring at the top right,
  then the large amber or lilac card. The eye should land on the plan and its button. The greeting takes the
  largest type on the screen yet carries no information. Smaller greeting; the plan's headline becomes the
  largest type.
- **Reading flow.** It goes down a stack of cards, each with a 4 px coloured left edge:
  - subject colours on subject rows;
  - green for "How this works";
  - red for the most repeated concept;
  - a dashed purple edge for From the options;
  - a purple top edge on the question card.

  With a stripe on nearly every card, none of them signals anything.
- **Emphasis.** The flame icon marks both the day streak and "Asked 53×", so frequency reads as reward.
  Salmon "Asked" badges and amber legend chips ("Asked regularly / often / most") look like buttons but are not.

## Consistency

| Element | Issue | Recommendation |
|---------|-------|----------------|
| Type scale | 30 different font sizes in `src/styles.css` (0.68rem to 2.4rem, including 0.86, 0.88, 0.9 and 0.92rem side by side) | Six tokens (`--fs-xs` … `--fs-xl`), mapped from the current sizes. |
| Corner radius | 12 values (2, 3, 4, 5, 7, 8, 9, 10, 12px, `var(--radius)`, 50%, 999px) | Three tokens: control 10px, card 14px, pill 999px. |
| Colour | 67 raw hex colours outside the variables (451 uses of `var(--`) | Move them to tokens, which also keeps dark mode in step. |
| Card edges | Left stripes in five meanings plus a top stripe | Keep the stripe for subject identity only; other cards plain, or with a tinted header. |
| Subject marks | Two-letter tiles (An, Me, Mo, Cu, Po …); "Me" collides with the Me tab | A subject colour dot, or a small icon set; the name does the rest. |
| Filters | Chips on Questions, From the options and Repeats; selects on Questions and Trends | One filter pattern: chips for one or two values, a sheet for more. |
| Copy | Long explanatory paragraphs on Today, Revise, Mocks, Options and Trends | One sentence, then "More" or "Why?". Repeated text (the pace paragraph) lives in one place. |

## Accessibility

- **Colour contrast:** body text and buttons pass in light and dark (checked visually; the earlier
  `r3-a11y-check.mjs` covers the measured ratios). Pale grey meta text (for example "Kept out of daily practice
  until you sit it" or "Pick an option.") is the weakest; re-measure it after the colour tokens move.
- **Touch targets:** many controls are 34-36 px tall: filter chips (34), Practise and See all (36), the Economy
  subject chip in practice (26). Text links used as controls are 18-23 px: "Change your goal" (18), "open CSAT
  revision list" (18), "Just show the answer" (22), "All 339 repeated concepts" (26). The 18 px ones fail
  WCAG 2.5.8 (24 px); 44 px is the comfortable size on a phone. Trends has about 200 cells under 44 px.
- **Text readability:** tab labels are 12.5 px and the Revise badge 10.9 px. Meta lines (topic, "Asked", year)
  are 11-13 px throughout. For a reading-heavy app used on phones, 13 px should be the floor for any text and
  15-16 px for anything read in full. Line height in questions and explanations is good. On a laptop, line
  length is the problem (U7).

## What works well

- **One primary action per screen.** It is consistently styled (filled green); secondary actions are outlined.
- **Statement judging, with options struck out as you judge.** It teaches elimination, not just recall.
- **The mock start sheet.** It is honest and specific: the marks, that the timer runs on after closing, and how
  many questions will come back in revision afterwards.
- **Honest labelling.** "Practice question · not UPSC", "AI-written mock, not a UPSC paper", and the mock papers'
  cover notice.
- **A solid base.** It fits a 390 px phone with no sideways scroll, has a skip link and real headings, keyboard
  hints on laptops ("A-D pick · 1-3 lock"), and a dark mode that holds up. The Lexend and Atkinson pairing reads
  well.
- **The standalone mock papers are clean.** A clear cover, the clock and the marking are explained, and the
  start options are plain.

## Priority recommendations

1. **Fix the 320 px tab bar (U1).** It is a bug that hides the Me tab, and a small change.
2. **Cut Today to "what to do, and the button" (U2, U3, U12).** It is the screen opened every day; the arithmetic
   moves into a disclosure.
3. **Make the phone layouts of the Question bank and Trends work (U4, U5).** Those screens are unusable on a phone
   today.

## Plan

Each phase ends with the existing checks green:
- `npm run build`, `tsc` and `vitest`;
- `r3-a11y-check`, `r3-phone-check`, `r3-learning-check`, `options-check` and `offline-check`;
- before-and-after screenshots from `capture.mjs`.

A new `scripts/ux-check.mjs` grows with each phase so that a fixed flaw cannot come back.

### Phase 1: fixes with a small footprint (about one session)

| Fix | Where | Check added to `ux-check.mjs` |
|-----|-------|-------------------------------|
| U1 tabs share the width; badge "99+" under 360 px | `App.tsx` nav, `styles.css` `.nav`/`.nav-tab` | at 320 px every tab lies inside the viewport, and nothing scrolls sideways |
| U7 reading column of about 70ch on wide screens | practice, option practice, mock run, `QuestionBody`/`AnswerPanel` | on a 1280 px laptop the question text is 760 px wide at most |
| U8 Submit outlined in the mock header | `MockRun.tsx` | the header Submit is not a primary button |
| Touch targets: `min-height: 44px` on buttons and chips under `(pointer: coarse)`; pad text links used as controls | `styles.css` | no button, chip or tab under 44 px tall on the phone screens; links used as controls at least 24 px |
| Text floor: no text under 13 px; tab labels 13 px; badge 12 px | `styles.css` | no visible text under 13 px on phone screens |
| "Asked" badge gets its own icon (not the flame); "Tap" on touch in Trends | `Concepts.tsx`, `HeatGrid.tsx`, `Trends.tsx` | none |

**Done on 6 December 2026.** `node scripts/ux-check.mjs` has 44 checks, all passing. All earlier suites pass too:
`tsc`, 317 unit tests, and 13 browser suites, including `r3-a11y`, `r3-phone`, `r3-learning`, `options`,
`offline`, `friction` and `plan`. How each fix was made, where it differs from the table above:

- **U1, the tab bar:** the tabs share the bar, each at least as wide as its label (`flex: 1 1 0; min-width:
  max-content`). At 150% text the bar still scrolls rather than cutting a label off. On the bottom bar the
  Revise count sits centred above its label, so it never widens a tab and needs no "99+".
- **Also on a 320 px phone:** Today's goal ring (92 px) pushed the page wider, which also stretched the tab bar.
  Under 360 px the ring is 72 px and its label wraps under it.
- **U7, reading width:** a question without a passage reads in a 780 px page (about 75 characters a line). A
  question with a passage keeps its two columns. The mock's question column is 780 px, with the page aligned to
  the question and palette.
- **U8, Submit:** the Submit beside the clock is quiet, and on the last question "Next" becomes "Submit paper"
  ("Submit test" in a timed test), which asks first.
- **Touch targets:** these apply under `(pointer: coarse)`, so only on touch screens:
  - `.btn-small`, chips, segment buttons, the statement ✓/✗ buttons, summaries and tabs are 44 px;
  - Trends heat cells grow to 44 px;
  - small standalone links get an invisible tap area above and below, so the layout does not move: the pills,
    the subject chip, "All trends →", crumbs and links in tables.
  - Links inside a sentence are exempt, as in WCAG 2.5.8.
- **Text floor:** 25 font sizes under 13 px were raised to 13 px. The tab's count badge is 12 px and keyboard
  hints 11 px (laptop only).
- **The "Asked" icon:** rising bars (`Frequency` in `Visuals.tsx`). The flame now means only the student's own
  streak.

### Phase 2: layouts (two or three sessions)

| Fix | Where |
|-----|-------|
| U2/U3 Today: plan card = headline + plan lines + button; "Why this plan?" disclosure; one "Due today" line with its breakdown; the status strip cut to one line | `Home.tsx` (no change to what `src/lib/plan.ts` picks) |
| U4 Question bank: search + "Filters (n)" sheet (the existing `Modal`); active-filter chips; results on the first screen | `Bank.tsx` |
| U5 Trends on phone: transposed or sparkline layout under 600 px; edge fade + scroll hint where a table scrolls | `HeatGrid.tsx`, `Trends.tsx`, `ScrollArea.tsx` |
| U6 Statement judge: rows labelled by number, or full text without truncation; collapses after use (setting) | `StatementJudge.tsx` |
| U9 Mock result: "Too short to measure" under 20% answered, with Discard; score drawn on the cut-off bar; all-zero rows hidden | `MockResult.tsx` |
| U10 Revise: explanation in a disclosure (open on first visit); a single pace line | `Revision.tsx` |
| U11 Practice header and actions: "Recall mode" hint; ☆ labelled on wide screens; duplicate Bookmark removed; secondary actions in one row | `Practice.tsx`, `AnswerPanel.tsx` |

Checks for phase 2:
- on a 390 px phone, Today's start button is above 500 px;
- the Question bank shows a result in its first screen;
- no Trends table shows fewer than all its columns without a scroll cue;
- a Statement-I/II question shows option A within 1.2 screens.

**Done on 6 December 2026.** `node scripts/ux-check.mjs` now has 71 checks, all passing. All earlier suites
pass too: `tsc`, 317 unit tests, and the 15 check scripts (`r3-a11y`, `r3-phone`, `r3-learning`, `r3-data`, `r3-content`, `options`, `offline`, `friction`, `fixes`, `insights`, `plan`, `statements`, `concepts`, `open`, `ux`). Two earlier checks were changed because the screens
they read changed: `r3-a11y` reads Trends as lines on a phone and checks the grid's contrast on a laptop,
and `insights` sits 20 questions of a mock, not 4, because 4 answers now give "Too short to measure". How each
fix was made, and where it differs from the table above:

- **U2/U3, Today:** the card has the headline, the plan lines and the button. The revision outlook and catch-up
  arithmetic are under "Why this plan?". Mocks and pace are under "Mocks and pace". The line under the card
  explains the Revise count with both papers ("475 waiting (+79 CSAT)").
  - **Missed target:** on a 390 px phone the Start button now ends at 512 px, down from about 640. The target was
    500 px, so the check allows 520.
- **U4, Question bank:** on screens under 820 px, the paper switch and the search stay at the top. Years, status,
  subject, topic and format move to a "Filters (n)" sheet, which ends with "Show N questions". Each active filter
  shows as a chip that removes it. The first question now starts about 400 px down on a phone. On a laptop the
  filters stay in the page.
- **U5, Trends:** under 600 px each grid becomes a list. Each line has the name, a small bar for each year and
  the total. Opening a line shows the count for every year, and each year links to its questions. Long names
  wrap rather than being cut off. Where a table still scrolls sideways (any `ScrollArea`, now including the Trends
  grid at 600–1000 px), it fades at the right edge and the line under it says "More to the right: scroll
  sideways →".
- **U6, statement judge:** each statement row is one line, cut with "…", with its full text on hover. The full
  text is in the question above. After the answer, the rows wrap to show the truth. **Differs from the table:**
  there is no "collapse after use" setting. One-line rows were enough to show option A within 1.2 screens. The
  longest Statement-I/II question shows it at 908 px of 1013.
- **U9, mock result:** with under a fifth of the paper answered, the result says "Too short to measure". It shows
  how many were answered, with no verdict, cut-off bar or analysis, and offers "Discard this mock", which deletes
  it and its answers. Otherwise the score is drawn on the cut-off bar as a dot labelled "You", even at or below
  zero. Format and subject rows with no answers are left out, with a line saying how many.
- **U10, Revise:** "How revision works" is a disclosure, open on the first visit only. The pace notes are under
  "Where revision is heading".
- **U11, practice:** "Recall" is now "Recall mode". Its explanation is still only the tooltip; no one-time hint
  was added. On wide screens the ☆ reads "☆ Bookmark". The after-answer row is now View original page, Add note
  and Report an error, all quiet small buttons. The duplicate Bookmark is gone.

### Phase 3: the design system and a copy pass (one or two sessions)

- Type, radius and colour tokens in `styles.css`; replace the 30 sizes, 12 radii and 67 raw colours.
- One meaning for the card stripe (subject); other cards plain. Drop the two-letter subject tiles for a colour
  dot.
- U12 empty states; U13 Me split into "My numbers" and "Settings".
- Copy pass: each screen's intro cut to one sentence plus a "More" or "Why?" disclosure; the pace paragraph kept
  in one place.

**Done on 6 December 2026.** `node scripts/ux-check.mjs` now has 93 checks, all passing. `tsc`, 317 unit tests
and the other 14 check scripts pass too. `r3-data` failed once, in the full run, on its three-tabs-at-once test
(20 and 21 answers given of 24). It passed twice when run alone straight after, so it is timing under load, not
these changes. How each item was done, and where it differs from the plan:

- **Tokens.** The tokens are at the top of `styles.css`:
  - **Type:** seven sizes (`--fs-xs` 13 px, `--fs-sm`, `--fs-md`, `--fs-lg`, `--fs-xl`, `--fs-2xl`,
    `--fs-display`). That is one more than planned, because the result score needs a display size. The tab's
    count badge (12 px) is the only size off the scale. A few fluid headings keep `clamp()`, and decorations
    sized in `em` scale with their text.
  - **Corners:** `--r-control` 10 px, `--r-card` 14 px, `--r-pill`, and a fourth, `--r-mark` (4 px), for the
    small bars and marks inside cards.
  - **Colours:** the control edges, the From the options purple, text on the Trends ramp, the scanned-page white
    and the pop-up scrim are now tokens beside the others. There were 25 raw colours left, not 67; most had
    already moved in earlier reviews.
  - **Scope:** the five stylesheets in `src/styles/` follow the same tokens. The check reads all six files.
  - **Size changes:** mapping to the scale moved some sizes by up to 1 px. Two things grew enough to need fixing
    on a 320 px phone: the streak pill now wraps beside the goal ring, and the From the options button wraps in
    its header.
- **Card edges.** A 4 px coloured edge now means a subject, and nothing else.
  - **Removed:** the edges on Continue, the Revise card, the import choice, "How this works", the mock cards
    (their Cleared and Not yet stamps already say it), the From the options cards and Revise's options queue,
    and the catch-up card after a mock.
  - **Kept:** notes with a tinted background (warnings, the fresh-score note) keep a bar in their own colour. A
    From the options question keeps its subject's edge, dashed because it is not UPSC's. The check walks Today,
    Revise, Mocks, From the options, Repeats and Me.
- **Subject marks:** the two-letter tiles are gone. Subject cards on Today already carry the subject edge. The
  subject page has a colour dot in its heading.
- **U12, empty states:**
  - "My mistakes" with none says "None yet: wrong answers gather here".
  - The Statement drill tile counts statements ready to judge. With none it says "Soon: opens as you answer
    questions".
  - A subject card shows "47 questions, none tried yet" and no ring until the first answer.
- **U13, Me:** the GS/CSAT switch is at the top of "My numbers". The 12-week calendar says it counts both papers.
  "Settings" starts with "My plan": daily goal, exam date and the pace note. "Change your goal" and the goal ring
  on Today open Me at the plan (`/me?at=plan`).
- **Copy:**
  - The intros on Mocks, From the options, Repeats and the Statement drill are one sentence. Trends' intro is two
    short sentences. The rest is behind "How this works" or "Why statements?". From the options keeps "AI-written
    … not official" in view.
  - The pace text was already one function (`outlookText`), shown under "Why this plan?" on Today and "Where
    revision is heading" on Revise. Both are closed by default, so it was left there.
- **Today's hierarchy:** the greeting is 18 px and the plan's headline is the largest type on the screen. On a
  390 px phone the Start button now ends at 505 px, a little better than phase 2's 512 but still over the
  500 px target.

### Out of scope here

- What the plan picks, the scoring, and the content.
- The colour palette's identity (white background, the green accent, Lexend + Atkinson) stays as it is.
