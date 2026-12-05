NOTES for the README, stream "a11y" (third-review fixes, 5 December 2026)
Plain text, ready to paste. Three parts: what the README should say, what the person merging must know,
and the small change left for the From-the-options practice screen.


1. FOR THE README
-----------------

In "What is in it" (a new heading, "Keyboard, screen readers and small phones"):

- Small phones. Every screen fits a 320 px wide phone with no sideways scrolling, including a mock in
  progress (which used to be cut off on 320 and 360 px phones). Under 350 px the mock's Previous button
  shows only its arrow.
- Keyboard. A "Skip to the main content" link is the first Tab stop on every screen. The four options are
  one group: Tab reaches the chosen option (or the first), and the arrow keys, Home and End move between
  options and choose, as with any radio buttons. With focus anywhere else, ← and → change the question as
  before. A–D pick an option, 1–3 lock it in, T / F answer in the statement drill, Enter goes on.
- Turning the letter and number keys off. Me → Practice → "Keyboard shortcuts" (on by default). Off, the
  keys A–D, 1–3, T and F do nothing and their hints are hidden; arrows, Enter and Space still work. For
  people who use a screen reader or voice typing. The choice is kept with the other settings in the
  progress (settings.shortcuts), so a backup carries it.
- Screen readers. Every screen has one main heading. Changing screen, starting a set and moving to another
  question put focus on the heading of what is now on screen; answering puts focus on the verdict and also
  speaks it through a message area that is always in the page. In a mock, marking for review and the time
  left at 10, 5 and 1 minutes are spoken. The mock's list of questions names each state ("Question 4,
  answered, marked for review") and marks the current question.
- Windows High Contrast (forced colours). Answered / marked / current questions, pressed ✓ and ✗, the
  chosen, correct and wrong options, progress rings and "Asked N×" chips each keep a mark that does not
  depend on colour (the system's highlight colour, a thick or dashed edge, an outline).
- Contrast. Text in both themes is at least 4.5:1, including struck-out options, the Trends grids and the
  "not UPSC" badge in the dark theme.

In the list of browser checks (after `node scripts/cloud-check.mjs`), add:

- `node scripts/r3-a11y-check.mjs` (after `npm run build`): small phones (every screen, every question of
  two papers and the 120 widest questions, at 320 and 360 px), names and forced colours, focus and spoken
  messages, the keyboard, contrast. `AXE=path/to/axe.min.js` adds an axe-core pass over the changed
  screens (axe-core is not a dependency of the project; install it anywhere outside it).
  `ONLY=small,names,reader,keys,contrast,axe` runs some sections; `DIST=other/dist` checks another build.

For developers (a short paragraph, wherever the code layout is described):

- `src/lib/a11y.ts`: `announce(text)` speaks a short message (it fills the `#live-region` element that
  `App.tsx` always renders: do not give that element `role="status"`, several suites wait for
  `[role=status]` on the Me screen); `focusOn(elementOrSelector)` moves focus without scrolling;
  `useQuestionFocus` (called inside `QuestionBody`) handles focus for any one-question-at-a-time screen;
  `useFocusAfterRender` is for screens that change in place (the drills).
- A new screen needs one `<h1>`. `App.tsx` moves focus to it on every change of screen. A screen that
  really has no place for one goes on the `NO_HEADING` list in `App.tsx`, which adds a hidden one.
- A table that can be wider than a phone goes in `<ScrollArea label="…">` (`src/components/ScrollArea.tsx`)
  instead of `<div className="table-wrap">`, so the keyboard can reach and scroll it.
- Key handlers call `shortcutBlocked(e)` first (`src/lib/keys.ts`); it now also applies the "Keyboard
  shortcuts" setting and leaves arrow keys to a focused group of options.


2. FOR THE PERSON MERGING
-------------------------

Edits outside the files this stream owns (all small):

- `src/types.ts`: `Settings.shortcuts?: boolean` (one field).
- `src/lib/progressData.ts`: one line in `cleanSettings` keeps `shortcuts`. Its test is in the new
  `src/lib/keys.test.ts`, not in `progressData.test.ts`.
- `src/pages/Me.tsx`: two imports after the `AccuracyBars` import; the two `<div className="table-wrap">`
  become `<ScrollArea label="…">` (opening and closing tags); one line `<ShortcutsSetting />` after the
  "Recall first when revising" row in the Practice card.
- `src/components/HeatGrid.tsx` (no stream owns it; only Trends uses it): the empty corner `<th />` now
  holds a hidden label, from a new optional prop `rowsLabel`.
- `src/styles.css`, edited in place, nothing appended: `.mock-layout` / `.q-layout.has-passage` columns are
  `minmax(0, 1fr)` (three lines); `--s8` (light) and `--s5` (dark, in both dark blocks) go from #2a78d6 to
  #2672d0; `.heat-7` loses `color: #fff !important`; `.option.is-out` opacity 0.55 → 0.7.
- Everything else new is in `src/styles/r3-a11y.css`. It also holds a dark-theme colour for
  `.options-badge` (a From-the-options style): if stream `learning` restyles that badge, keep its text at
  4.5:1 in the dark (it was 2.95:1).

Things that could clash with other streams:

- `App.tsx` now renders, inside `.app`: a skip link before the nav, `<main id="main">`, and
  `<div id="live-region" class="sr-only" aria-live="polite">` after main. Stream `phone`'s load-failure
  screen is outside `App` and is not touched.
- Home, Mocks, MockResult, Revision, OptionsHome (stream `learning`) and the account and mentor screens
  (stream `sync`) were not edited. They get the skip link and the focus-on-heading behaviour from `App.tsx`
  with no change. The Me screen has two `<h1>`s ("My numbers" and "Backup and settings"): left as it is,
  it is a shared file; the second would better be an `<h2>` styled the same.
- The statement drill had a slip: on the "how many are correct" cards the keys T, F, 1 and 2 silently
  judged the hidden one-at-a-time card. Fixed in `Drill.tsx` (its key handler now ignores that mode).
- Other `table-wrap` boxes (`Insights.tsx`, `MockResult.tsx`, `Revision.tsx`, tables inside question
  text from `Markdown.tsx`) were not changed. With a few hundred seeded answers none of those on Me or
  Revise scrolled sideways at 320, 360 or 390 px (only "Does guessing pay off?" did, and it is now
  reachable), and the Trends grids hold links, so the keyboard already scrolls them. If one of the others
  ever does scroll, it needs `ScrollArea` too.
- `scripts/*.mjs`: no existing suite was changed.

Behaviour that changed on purpose (worth a line in release notes):

- Arrow keys on a focused option now move between options and choose, instead of changing the question.
  A mouse click or tap on an option does not leave focus on it, so click-then-arrow still changes the
  question, as it always did.
- After "Next" (button or key) focus is on the new question's hidden heading, not on the Next button. So
  holding Enter no longer skips through unanswered questions; Enter still goes on once a question is
  answered, and → always does.
- In the statement drill focus goes to the verdict, not to the Next button; Enter, Space and → still go on.

Not tested with a real screen reader. Focus and the message area were checked in Chrome through the DOM
(what has focus, what the message area contains) and with axe-core, not with NVDA, JAWS, TalkBack or
VoiceOver. One thing to listen for: after answering, the verdict is both focused and put in the message
area, so some screen readers may say it twice. If that happens, drop the `announce` call in
`useQuestionFocus` (src/lib/a11y.ts) and keep the focus move. Forced colours were checked in Chrome's
emulation (dark high-contrast colours), not on a Windows machine with a contrast theme switched on.


3. LEFT FOR STREAM `learning`: src/pages/OptionPractice.tsx
-----------------------------------------------------------

The From-the-options practice screen already gets, with no edit: the options as one keyboard group, the
"Keyboard shortcuts" setting, focus on the question heading and on the verdict, the spoken verdict (all
through `QuestionBody` and `shortcutBlocked`), and a hidden main heading from `App.tsx`. Checked by
`scripts/r3-a11y-check.mjs` ("From the options (the shared pieces work there…)").

Two lines would finish it:

1. Line ~338, the verdict: remove `role="status"` so it is not announced a second time by screen readers
   that do read a status added together with its text:
       <div className={'verdict verdict-' + verdict.cls}>
2. In `<QuestionBody … />` (~line 254) add the heading a screen reader hears on each new question:
       heading={`Question ${session.index + 1} of ${total}`}
   (without it the heading just says "Question").

Optional: at the end of a set nothing takes focus there. One line in `Runner`, as in `Practice.tsx`:
       useEffect(() => { if (session && !oq) focusOn('.summary h2') }, [!oq])   // focusOn from '../lib/a11y'
And if the screen gets its own `<h1>` (the set's title in the bar, as Practice now has), remove
'/options/practice' from `NO_HEADING` in `App.tsx`.
