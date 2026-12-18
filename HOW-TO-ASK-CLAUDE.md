# How to ask Claude for the best results on this project

Claude reads `CLAUDE.md` (in this folder) at the start of every session, so the project's rules (accuracy
first, opens by double-click, a push to `main` goes live, plain English) are already in place. You do not need
to repeat them. What still makes the difference is how you ask.

## Seven habits that get the best results

1. **Say the goal and who it is for.** "Aspirants keep missing revision on their phones; make revision easier
   to find" beats "improve the Revise tab". If something is for your group or a mentor, say so.
2. **Say what "done" looks like.** "Done when the 2023 questions are in the app and every check passes" or
   "just give me the list, don't change anything".
3. **One job at a time, or say the order.** "Do A, then B, then C" works. "Do everything" also works, but say
   which part matters most if time or usage runs short.
4. **Ask for the plan first on anything new or large.** "First tell me the plan" gets you a plan and questions
   before any code is written. Then answer the questions and say "go". For the biggest jobs (a new section,
   something done to every question) go in three steps: the brief (a `*-PROMPT.md` file you can read and
   correct), then the plan, then "go". `QUICK-SOLVE-PROMPT.md` was made this way.
5. **Show, don't describe, when something looks wrong.** A screenshot plus what you did ("on my phone, Today →
   Start, then Next") is worth more than "it's broken".
6. **Say the exact words for anything that goes live.** Claude will not commit, push or publish unless you ask
   in that message (see the phrases below). Approval for one push does not carry over to the next.
7. **Correct quickly, and say "remember this"** when you want a preference kept for future sessions
   ("remember: notes are only for me, never for mentors").

## Phrases that mean specific things here

| You say | Claude does |
|---|---|
| "first tell me the plan" | plans and asks its questions; changes nothing yet |
| "start working" / "go" | builds what was planned, checks it, reports |
| "check X" / "review X" | looks and reports findings, most serious first; changes nothing |
| "fix X" | changes it, runs the checks, reports what was and was not verified |
| "push to github" | commits, pushes the working branch **and `main`**: the live site updates within a minute |
| "push the branch only" | commits and pushes the branch; the live site does not change |
| "don't push" / say nothing | everything stays on this computer |
| "continue" | picks up where the last session stopped (it reads its notes first) |

## Ready-to-copy requests

Replace the parts in [brackets].

**Next year of "From the options"**
> Continue From the options with [2023]. Same process and checks as 2024. Show me 10 sample questions from
> different subjects before adding it to the app. Don't push.

**Quick solve: start** (the fastest sound way to solve each question; the brief is `QUICK-SOLVE-PROMPT.md`)
> Read QUICK-SOLVE-PROMPT.md and do steps 1 to 3 of "One by one, in this order": the twelve samples, the
> 2025 pilot, then stop and show me. Tell me how many agents and how long before the agents start. Don't push.

**Quick solve: the next year**
> Continue Quick solve with [2026]. Same process and checks as the pilot. Show me 10 quick solves of
> different kinds before adding the year to the app. Don't push.

**A question someone reported as wrong**
> Aspirants flagged these questions: [paste the ids and what they said, or attach the flags file from Me →
> Export flags]. Check each against the scan and a reliable source, fix the ones that are really wrong, tell
> me which you left and why. Don't push.

**UPSC published the final 2026 answer key**
> UPSC has published the final answer key for Prelims 2026: [link or PDF]. Replace the provisional answers,
> list every question whose answer changed, and fix their explanations and Quick solve cards. Run every check.
> Don't push.

**Something looks wrong or is hard to use**
> [Screenshot.] On my [phone/laptop], when I [do this], I see [this] but expected [that]. Find the cause,
> fix it, and show me a screenshot of the fixed screen at phone size.

**A new feature**
> I want [what aspirants or mentors should be able to do, and why]. First tell me the plan and ask me
> anything you need to decide. Don't build yet.

**A big new piece of work: brief, then plan, then go**
> I want [what, and why it helps aspirants]. First write the brief as a `[NAME]-PROMPT.md` file like the
> others in this folder, and measure in the question bank whatever the brief claims. Then tell me the plan:
> the steps, how many agents, how long. Don't start until I say go.

**Refresh the mock papers** (around April 2027)
> Refresh the 2027 mock papers' current-affairs questions with news up to [month]. Same writer and checker
> process as before. Tell me how many questions changed. Don't push.

**Turn on sign-in and recording progress**
> I've done supabase/SETUP.md. Project URL: [https://….supabase.co]. Anon key: [the anon / publishable key, never
> the secret one]. Connect the app, update vercel.json, run every check, and tell me exactly what to test
> on my phone. Don't push yet.

**A review before an important day**
> Review the whole app as an aspirant using it daily on a phone. List problems by how much they hurt, most
> serious first, with a one-line fix for each. Don't change anything.

**Publishing**
> Run every check. If all pass, push to github. Then confirm the live site shows the change.

**Picking up after a break**
> Continue. First tell me in five lines where things stand and what you plan to do next.

## Things to avoid

- **Asking for guarantees the evidence can't give** ("predict the exam with 100% accuracy"). You will get the
  honest version: the closest the evidence allows, with the measured hit rate.
- **Asking to skip the checks or the second-agent fact check** to save time. A wrong fact in a study app costs
  more than the time saved.
- **Pasting secret keys or passwords** (the Supabase `service_role` key, your database password, the email
  service's key). The repository is public, and Claude never needs them.
- **Starting two big jobs in two sessions at once on the same files.** Other sessions run on this computer;
  give each one its own task.

## Big jobs and usage

Jobs like a year of option questions or a new mock paper run many agents at once (writers and checkers per
subject). They take an hour or more and use a lot of usage. Ask "how many agents and roughly how long?" before
saying go. If a usage limit is hit midway, the finished files are saved; say "continue" after it resets, or
switch model with `/model` and say "continue on [model]".

## Where to look yourself

- The app: double-click `pyq-app/Open Prelims PYQ.html`, or the live site.
- What the app does and how it is built: `pyq-app/README.md`.
- Turning on sign-in: `pyq-app/supabase/SETUP.md`.
- Past reviews and their fixes: `pyq-app/docs/`.
- The brief behind each big piece of work: the `*-PROMPT.md` files in this folder (the app, From the options,
  Quick solve).
