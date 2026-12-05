import type { MockSession, PaperInfo, PaperKind, Progress, Question } from '../types'
import type { BankIndex } from './bank'
import type { OptProgress } from './optionStore'
import { isScorable, judge } from './scoring'
import { mockQuestions, sectionPlan, type SectionKind } from './sections'
import { seenBefore } from './seen'
import { dayNumber, FAIR_ENTRY, INTERVALS } from './srs'
import { summarize } from './store'
import { activityByDay, DEFAULT_GOAL, reservedPapers, setShape } from './today'

/** The last weeks before the exam: no new questions, only revision and a sweep of past mistakes. */
export const FINAL_WEEKS_DAYS = 21
/** Answers before a first full mock is worth sitting. */
export const READY_FOR_MOCK = 150
/**
 * With this many days of revision waiting (at the daily set's pace) the next mock is held back. A full paper
 * adds 40 to 60 questions to the queue the next day; sat on top of a backlog, mocks every two weeks left
 * 365 to 840 questions waiting by the exam in the 180-day simulations.
 */
export const MOCK_HOLD_DAYS = 4
/**
 * The longest a mock is held back past its date. Revision debt may delay a mock, but must not cancel it:
 * the papers kept for mocks are the only honest measure of readiness, and a student who only ever does
 * the daily set at a small goal would otherwise never be told to sit one.
 */
export const MOCK_HOLD_MAX = 14
/** A paper with this share already met no longer measures readiness (the result page says the same). */
export const SEEN_TOO_MUCH = 0.2
/** Days after a mock over which its revision is spread. */
export const CATCH_UP_DAYS = 5
/** "Catching up" should mean within about two weeks; beyond that the plan asks for extra revision. */
export const CATCH_UP_TARGET = 14
/** How far ahead the revision projection looks. */
export const OUTLOOK_DAYS = 42
/** The most extra revision a day the plan will ask for. */
export const MAX_EXTRA = 30

const paperOfId = (qid: string): PaperKind => (qid.includes('-csat-') ? 'csat' : 'gs')

/** Whole days since anything of this paper was last answered (any mode); null if never. */
export function daysSincePractised(progress: Progress, paper: PaperKind, today: number = dayNumber()): number | null {
  for (let i = progress.attempts.length - 1; i >= 0; i--) {
    const a = progress.attempts[i]
    if (a.choice && paperOfId(a.qid) === paper) return today - dayNumber(a.t)
  }
  return null
}

/** New questions (first tries outside mocks) per day over the last two weeks. */
export function newPerDay(progress: Progress, today: number = dayNumber(), days = 14): number {
  let n = 0
  for (const s of summarize(progress).values()) {
    if (s.first.mode !== 'mock' && today - dayNumber(s.first.t) < days) n++
  }
  return n / days
}

/** Questions of one paper due for revision now. */
export function backlogOf(bank: BankIndex, progress: Progress, paper: PaperKind, today: number = dayNumber()): number {
  let n = 0
  for (const [id, s] of Object.entries(progress.q)) {
    if (s.srs && s.srs.due <= today && bank.byId.get(id)?.paper === paper) n++
  }
  return n
}

// ---------------------------------------------------------------- the next mock

export interface NextMock {
  /** the paper to sit next; null when a timed test is the better check, or nothing is left */
  paper: PaperInfo | null
  /**
   * Set instead of `paper` once the papers kept for mocks are sat and every paper left is one the student
   * has largely practised: a timed test on untried questions measures readiness, a mock on a familiar
   * paper measures memory.
   */
  test: SectionKind | null
  /** days until it is due; 0 = due now; null = not yet (too little practice, or held back: see `held`) */
  dueIn: number | null
  /** days between mocks in the plan */
  every: number
  /** days since the last full mock of this paper (or timed test, when a test is what is planned); null if none */
  since: number | null
  /** it has reached its date, but revision of this paper is well behind: catch up first (for `heldFor` more days at most) */
  held: boolean
  heldFor: number
  /** days since it reached its date (0 when that is still ahead) */
  overdue: number
  /** revision of this paper is well behind (true while held, and also when the hold has run out and the mock is due anyway) */
  behind: boolean
  /** questions of this paper due for revision now */
  backlog: number
}

const CSAT_TESTS: SectionKind[] = ['csat-maths', 'csat-rc', 'csat-reasoning']

/**
 * When to sit the next full mock of a paper, and which. Papers kept for mocks go first, oldest of them
 * first (the newest is the best rehearsal, so it is saved for last); then papers not sat yet that are
 * still mostly new to the student, newest first; after those, timed tests. Mocks are spread evenly up
 * to the exam: every 7 to 21 days, every 14 without an exam date. A mock that reaches its date while
 * revision is well behind waits (`held`), for two weeks at most.
 */
export function nextMock(
  bank: BankIndex,
  progress: Progress,
  paper: PaperKind,
  daysLeft: number | null,
  today: number = dayNumber(),
  opt?: OptProgress | null,
): NextMock {
  const submitted = progress.mocks.filter((m) => m.submittedAt)
  const full = submitted.filter((m) => !m.section && bank.paperByKey.get(m.paperKey)?.paper === paper)
  const sat = new Set(full.map((m) => m.paperKey))
  const reserved = reservedPapers(bank, progress)
  const unsat = bank.papers.filter((p) => p.paper === paper && !sat.has(p.key))
  const seenShare = (p: PaperInfo) => {
    const qs = bank.byPaperKey.get(p.key) ?? []
    return qs.length ? seenBefore(qs, progress, Infinity, opt).size / qs.length : 0
  }
  const order = [
    ...unsat.filter((p) => reserved.has(p.key)).sort((a, b) => a.year - b.year),
    ...unsat.filter((p) => !reserved.has(p.key) && seenShare(p) < SEEN_TOO_MUCH).sort((a, b) => b.year - a.year),
  ]

  // no paper left that would still measure readiness: a timed test instead (for CSAT, the kind sat longest ago)
  const tests = submitted.filter((m) => m.section && m.section !== 'csat-block' && m.paperKey === `section-${paper}`)
  let test: SectionKind | null = null
  if (!order.length) {
    const lastOf = (k: SectionKind) => tests.filter((m) => m.section === k).reduce((t, m) => Math.max(t, m.submittedAt!), 0)
    test = paper === 'gs' ? 'gs-mixed' : [...CSAT_TESTS].sort((a, b) => lastOf(a) - lastOf(b))[0]
  }

  const span = daysLeft !== null && daysLeft > 0 ? daysLeft - 3 : null
  const every = test
    ? span === null ? 14 : Math.max(7, Math.min(14, span))
    : span === null ? 14 : Math.max(7, Math.min(21, Math.floor(span / Math.max(order.length, 1))))
  const last = [...full, ...(test ? tests : [])].reduce((t, m) => Math.max(t, m.submittedAt!), 0)
  const since = last ? today - dayNumber(last) : null
  const summary = summarize(progress)
  let dueIn: number | null
  /** days since the mock reached its date */
  let overdue = 0
  if (since !== null) {
    dueIn = Math.max(0, every - since)
    overdue = since - every
  } else if (summary.size >= READY_FOR_MOCK) {
    dueIn = 0
    // the first mock reached its date on the day the 150th question was answered
    const firsts = [...summary.values()].map((x) => x.first.t).sort((a, b) => a - b)
    overdue = today - dayNumber(firsts[READY_FOR_MOCK - 1])
  } else dueIn = null

  const goal = progress.settings?.dailyGoal ?? DEFAULT_GOAL
  const backlog = backlogOf(bank, progress, paper, today)
  const behind = backlog >= setShape(goal, backlog).pace * MOCK_HOLD_DAYS
  const held = dueIn === 0 && behind && overdue < MOCK_HOLD_MAX
  return {
    paper: order[0] ?? null,
    test,
    dueIn: held ? null : dueIn,
    every,
    since,
    held,
    heldFor: held ? MOCK_HOLD_MAX - Math.max(0, overdue) : 0,
    overdue: dueIn === 0 ? Math.max(0, overdue) : 0,
    behind,
    backlog,
  }
}

/** Share of a paper's questions outside the papers kept for mocks that have been tried. */
export function coverage(bank: BankIndex, progress: Progress, paper: PaperKind): { done: number; total: number } {
  const reserved = reservedPapers(bank, progress)
  const summary = summarize(progress)
  let done = 0
  let total = 0
  for (const q of bank.questions) {
    if (q.paper !== paper || !isScorable(q) || reserved.has(`${q.year}-${q.paper}`)) continue
    total++
    if (summary.has(q.id)) done++
  }
  return { done, total }
}

/**
 * The next mock as the revision projection needs it: when the plan will call it due (a held mock at the end
 * of its hold), and about how many questions it will add. Null when none is on the calendar, and for a
 * student who is evidently not sitting mocks (none sat yet, or this one left for over a week): counting a
 * mock that never comes made every projection too gloomy.
 */
export function plannedMock(bank: BankIndex, progress: Progress, paper: PaperKind, plan: NextMock, today: number = dayNumber()): PlannedMock | null {
  const inDays = plan.held ? plan.heldFor : plan.dueIn
  if (inDays === null || plan.since === null || (!plan.held && plan.overdue > 7)) return null
  const adds = mockAdds(bank, progress, paper, plan, today)
  return adds ? { inDays, adds } : null
}

/** About how many questions the next mock or test in the plan will add to revision. */
export function mockAdds(bank: BankIndex, progress: Progress, paper: PaperKind, plan: NextMock, today: number = dayNumber()): number {
  const count = plan.paper ? plan.paper.questionCount : plan.test ? sectionPlan(plan.test).size : 0
  return count ? expectedMockRevision(bank, progress, paper, count, today) : 0
}

/** "in 3 days", "today", "this week" */
export function whenText(days: number): string {
  if (days <= 0) return 'now'
  if (days === 1) return 'tomorrow'
  return `in ${days} days`
}

// ---------------------------------------------------------------- how the student actually studies

export interface StudyRates {
  /** of revision answers: moved up a step, stayed (right but guessed), sent back to the start (wrong) */
  advance: number
  stay: number
  fail: number
  /** of first tries outside mocks: joined the queue at the first step (wrong, or right by a guess) */
  newToQueue: number
  /** of first tries outside mocks: right but only "Fairly sure", so checked once a week later */
  newFair: number
  /** share of recent days with any practice */
  attendance: number
  /** revision answers given for each new question tried, over the last four weeks */
  revisionPerNew: number
}

/** Evidence counts for as much as this many typical answers, so early numbers do not swing the plan. */
const PRIOR = 20
/** Revision answers each new question brings over the following weeks, until the student's own figure is known. */
const REVISION_PER_NEW = 4.5

/**
 * The student's own rates, from their history, pulled towards typical values while there is little of it.
 * The typical values are from the review's simulations: about a fifth of revision answers wrong, about
 * half of first tries wrong or guessed.
 */
export function studyRates(progress: Progress, paper: PaperKind, today: number = dayNumber()): StudyRates {
  let rev = 0
  let revWrong = 0
  let revGuess = 0
  let rev28 = 0
  const lastDay = new Map<string, number>()
  for (const a of progress.attempts) {
    if (a.correct === null || paperOfId(a.qid) !== paper) continue
    const d = dayNumber(a.t)
    const before = lastDay.get(a.forQid ?? a.qid)
    lastDay.set(a.forQid ?? a.qid, d)
    // a second go on the same day (a fix set, "retry the wrong ones") says nothing about recall after a gap
    if (a.mode !== 'revision' || before === undefined || before === d || today - d > 60) continue
    rev++
    if (today - d <= 28) rev28++
    if (!a.correct) revWrong++
    else if (a.confidence === 'guess') revGuess++
  }
  const fail = (revWrong + 0.2 * PRIOR) / (rev + PRIOR)
  const stay = (revGuess + 0.05 * PRIOR) / (rev + PRIOR)
  let first = 0
  let first28 = 0
  let toQueue = 0
  let fair = 0
  for (const s of summarize(progress).values()) {
    if (s.first.mode === 'mock' || paperOfId(s.first.qid) !== paper) continue
    first++
    if (today - dayNumber(s.first.t) <= 28) first28++
    if (!s.firstCorrect || s.first.confidence === 'guess') toQueue++
    else if (s.first.confidence === 'fair') fair++
  }
  const days = activityByDay(progress)
  let firstDay = today
  for (const d of days.keys()) if (d < firstDay) firstDay = d
  const span = Math.min(14, today - firstDay)
  let active = 0
  for (let d = today - span; d < today; d++) if (days.has(d)) active++
  return {
    advance: 1 - fail - stay,
    stay,
    fail,
    newToQueue: (toQueue + 0.5 * PRIOR) / (first + PRIOR),
    newFair: (fair + 0.2 * PRIOR) / (first + PRIOR),
    attendance: span < 5 ? 1 : Math.max(0.4, active / span),
    revisionPerNew: Math.max(2, Math.min(8, (rev28 + REVISION_PER_NEW * PRIOR) / (first28 + PRIOR))),
  }
}

// ---------------------------------------------------------------- where revision is heading

export interface RevisionOutlook {
  /** questions of this paper due now */
  backlog: number
  /** more than two days of revision are waiting */
  behind: boolean
  /** revision answers in a day's set while it is like this */
  perDay: number
  /** share of recent days with any practice: the projection assumes it stays the same */
  attendance: number
  /** questions that fall due each day over the next two weeks at this pace (old ones returning and new mistakes) */
  arriving: number
  /** days until revision is back on schedule doing only the daily set as the student has been; null = not in the next six weeks */
  catchUpDays: number | null
  /** about how many will be waiting two weeks from now at this pace */
  in14: number
  /**
   * What can honestly be said: 'clearing' = back on schedule within two weeks; 'stuck' = clearly still
   * behind in two weeks; 'holding' = near the line either way, so no date is promised.
   */
  trend: 'ok' | 'clearing' | 'holding' | 'stuck'
  /** extra revision answers a day that bring it back within about two weeks; 0 when the daily set is enough */
  extra: number
  /** days it then takes; null when even that is not enough */
  extraDays: number | null
}

/** A mock on the plan's own calendar, so the projection does not promise a date the plan is about to break. */
export interface PlannedMock {
  inDays: number
  adds: number
}

interface Projection {
  days: number | null
  arriving: number
  in14: number
}

/**
 * Plays the revision queue forward in expected numbers: each day the set answers the most urgent
 * questions (those on the earliest steps first), right answers move up and come back later, wrong ones
 * come back tomorrow, and the day's new questions add their mistakes. Returns the first day on which
 * revision is no longer behind.
 */
function project(
  bank: BankIndex,
  progress: Progress,
  paper: PaperKind,
  goal: number,
  today: number,
  rates: StudyRates,
  extra: number,
  horizon: number,
  freshLeft: number,
  /** days from today on which the final weeks begin (no new questions); Infinity without an exam date */
  finalFrom: number,
  /** the mock the plan itself has coming: in how many days, and about how many questions it will add */
  mock: PlannedMock | null,
): Projection {
  const steps = INTERVALS.length
  const sched = new Map<number, number[]>()
  const at = (d: number) => {
    let row = sched.get(d)
    if (!row) sched.set(d, (row = new Array<number>(steps).fill(0)))
    return row
  }
  for (const [id, s] of Object.entries(progress.q)) {
    if (!s.srs || bank.byId.get(id)?.paper !== paper) continue
    at(Math.max(0, s.srs.due - today))[Math.min(Math.max(s.srs.box, 0), steps - 1)]++
  }
  if (mock && mock.adds > 0) at(Math.max(0, mock.inDays) + 1)[0] += mock.adds
  const pool = new Array<number>(steps).fill(0)
  let arriving = 0
  let days: number | null = null
  let in14 = 0
  for (let d = 0; d <= Math.max(horizon, 14); d++) {
    const row = sched.get(d)
    if (row) {
      for (let b = 0; b < steps; b++) pool[b] += row[b]
      if (d >= 1 && d <= 14) arriving += row.reduce((n, v) => n + v, 0)
    }
    const total = pool.reduce((n, v) => n + v, 0)
    const shape = setShape(goal, Math.round(total))
    if (d === 14) in14 = Math.round(total)
    if (d > 0 && days === null && !shape.behind && d <= horizon) days = d
    if (days !== null && d >= 14) break
    const final = d >= finalFrom
    let fresh = final ? 0 : Math.min(shape.fresh, freshLeft)
    let left = Math.min(total, goal - fresh + extra) * rates.attendance
    fresh *= rates.attendance
    freshLeft -= fresh
    for (let b = 0; b < steps && left > 0; b++) {
      const n = Math.min(pool[b], left)
      if (!n) continue
      pool[b] -= n
      left -= n
      if (b + 1 < steps) at(d + INTERVALS[b + 1])[b + 1] += n * rates.advance
      at(d + INTERVALS[b])[b] += n * rates.stay
      at(d + 1)[0] += n * rates.fail
    }
    if (fresh) {
      at(d + INTERVALS[0])[0] += fresh * rates.newToQueue
      at(d + INTERVALS[FAIR_ENTRY])[FAIR_ENTRY] += fresh * rates.newFair
    }
  }
  return { days, arriving: Math.round(arriving / 14), in14 }
}

const EXTRA_STEPS = [5, 10, 15, 20, 25, MAX_EXTRA]

/**
 * Where revision of one paper is heading. Replaces "N days behind", which read as a promise and came
 * true one time in twenty: dividing the backlog by the daily pace ignores everything that falls due in
 * the meantime. This plays the queue forward with the student's own rates instead.
 */
export function revisionOutlook(
  bank: BankIndex,
  progress: Progress,
  paper: PaperKind,
  goal: number = DEFAULT_GOAL,
  today: number = dayNumber(),
  daysLeft: number | null = null,
  mock: PlannedMock | null = null,
): RevisionOutlook {
  const backlog = backlogOf(bank, progress, paper, today)
  const shape = setShape(goal, backlog)
  if (!shape.behind) return { backlog, behind: false, perDay: shape.revision, attendance: 1, arriving: 0, catchUpDays: 0, in14: backlog, trend: 'ok', extra: 0, extraDays: 0 }
  const rates = studyRates(progress, paper, today)
  const cover = coverage(bank, progress, paper)
  const horizon = daysLeft !== null && daysLeft > 0 ? Math.min(OUTLOOK_DAYS, daysLeft) : OUTLOOK_DAYS
  const finalFrom = daysLeft !== null ? Math.max(0, daysLeft - FINAL_WEEKS_DAYS) : Infinity
  const run = (extra: number) => project(bank, progress, paper, goal, today, rates, extra, horizon, cover.total - cover.done, finalFrom, mock)
  const base = run(0)
  let extra = 0
  let extraDays: number | null = base.days
  if (base.days === null || base.days > CATCH_UP_TARGET) {
    for (const e of EXTRA_STEPS) {
      extra = e
      extraDays = run(e).days
      if (extraDays !== null && extraDays <= CATCH_UP_TARGET) break
    }
  }
  // "behind" starts above two days of revision; twice that in two weeks is clearly still behind
  const line = shape.pace * 2
  const trend = base.days !== null && base.days <= CATCH_UP_TARGET ? 'clearing' : base.in14 > line * 2 ? 'stuck' : 'holding'
  return {
    backlog,
    behind: true,
    perDay: shape.revision,
    attendance: rates.attendance,
    arriving: base.arriving,
    catchUpDays: base.days,
    in14: base.in14,
    trend,
    extra,
    extraDays,
  }
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`

/**
 * The outlook in words for the student. Only what the projection supports is said: a date when revision
 * is clearing, "will not catch up" when it clearly is not, and no date in between.
 * `fresh` is how many new questions today's set still brings.
 */
export function outlookText(o: RevisionOutlook, fresh: number = 2): string {
  if (!o.behind) return 'Revision is up to date.'
  const slowed = `Until then today's set brings in only ${fresh} new question${fresh === 1 ? '' : 's'}.`
  // the projection counts the days actually studied: say so when that is well short of every day
  const pace = o.attendance < 0.75 ? `At the pace you have kept (about ${Math.max(1, Math.round(o.attendance * 7))} days in 7)` : 'At this pace'
  if (o.trend === 'clearing') return `${pace} revision is back on schedule in about ${days(o.catchUpDays ?? 1)}. ${slowed}`
  const add =
    o.extraDays !== null
      ? `Add ${o.extra} a day in Revise and it clears in about ${days(o.extraDays)}, or raise your daily goal.`
      : `Even ${o.extra} more a day would take over six weeks: take the most urgent first, as the set does, and raise your daily goal if you can.`
  if (o.trend === 'stuck')
    return `${pace} revision will not catch up: the set takes ${o.perDay} a day, and about ${o.arriving} more fall due each day. ${add}`
  return `Revision is only just keeping pace: about ${o.in14} will still be waiting in two weeks. ${add}`
}

// ---------------------------------------------------------------- what a mock costs in revision

/** Questions of a sat mock that went into revision: the wrong answers, and right answers that were guesses. */
export function mockRevision(questions: Question[], mock: MockSession): number {
  let n = 0
  for (const q of questions) {
    const r = judge(q, mock.answers[q.id])
    if (r === false || (r === true && mock.confidence[q.id] === 'guess')) n++
  }
  return n
}

/**
 * About how many questions a paper or test of `count` questions will add to revision: the student's rate in
 * earlier mocks of that paper, or else their first-try rate in practice.
 */
export function expectedMockRevision(bank: BankIndex, progress: Progress, paper: PaperKind, count: number, today: number = dayNumber()): number {
  let asked = 0
  let added = 0
  for (const m of progress.mocks) {
    if (!m.submittedAt || m.section || bank.paperByKey.get(m.paperKey)?.paper !== paper) continue
    const qs = mockQuestions(bank, m).filter(isScorable)
    // a paper handed in nearly blank says nothing about how the next one will go
    if (qs.filter((q) => m.answers[q.id]).length < 20) continue
    asked += qs.length
    added += mockRevision(qs, m)
  }
  const rate = asked >= 50 ? added / asked : studyRates(progress, paper, today).newToQueue
  return Math.round(rate * count)
}

export interface CatchUp {
  /** the mock or timed test sat in the last five days that this follows; null when revision is simply behind */
  mock: MockSession | null
  /** which of the five days after that mock today is (1 to 5); 0 without one */
  day: number
  /** how many questions that mock put into revision */
  added: number
  /** extra revision answers planned for today, beyond those in today's set */
  target: number
  /** how many of them are still to do */
  left: number
  /** where in the due list the extra round starts: after the questions today's set will take, if it is not done yet */
  skip: number
}

/**
 * The extra revision to do today. After a mock or test: what the set cannot absorb, spread over the five
 * days that follow. Otherwise, when revision is behind and the daily set alone will not catch up: the
 * extra the outlook asks for. Recomputed each day from what is actually waiting.
 */
export function catchUpPlan(
  bank: BankIndex,
  progress: Progress,
  paper: PaperKind,
  goal: number,
  outlook: RevisionOutlook,
  today: number = dayNumber(),
): CatchUp {
  let doneToday = 0
  for (let i = progress.attempts.length - 1; i >= 0; i--) {
    const a = progress.attempts[i]
    if (dayNumber(a.t) < today) break
    if (a.mode === 'revision' && a.choice && paperOfId(a.qid) === paper) doneToday++
  }
  // the day's starting backlog, near enough: what is waiting now plus what has been revised today
  const startBacklog = outlook.backlog + doneToday
  const inSet = setShape(goal, startBacklog).revision
  const beyond = Math.max(0, startBacklog - inSet)

  let mock: MockSession | null = null
  for (const m of progress.mocks) {
    if (!m.submittedAt || m.section === 'csat-block') continue
    const p = m.section ? (m.paperKey === 'section-csat' ? 'csat' : 'gs') : bank.paperByKey.get(m.paperKey)?.paper
    if (p === paper && (!mock || m.submittedAt > mock.submittedAt!)) mock = m
  }
  const day = mock ? today - dayNumber(mock.submittedAt!) : 0
  if (!mock || day < 1 || day > CATCH_UP_DAYS) mock = null
  const added = mock ? mockRevision(mockQuestions(bank, mock), mock) : 0

  let target = mock ? Math.ceil(beyond / (CATCH_UP_DAYS + 1 - day)) : outlook.extra
  target = Math.min(target, MAX_EXTRA, beyond)
  if (target < 3) target = 0
  const setDone = doneToday >= inSet
  const left = Math.max(0, Math.min(setDone ? inSet + target - doneToday : target, outlook.backlog))
  return { mock, day: mock ? day : 0, added, target, left, skip: setDone ? 0 : Math.min(inSet, outlook.backlog) }
}

// ---------------------------------------------------------------- the pace the exam date needs

export interface ExamPace {
  /** questions of this paper outside the papers kept for mocks, and how many are tried */
  total: number
  done: number
  /** new questions a day: measured over the last two weeks, or estimated from the goal early on */
  perDay: number
  /** share of `total` tried by the time the final weeks begin, at that rate */
  willReach: number
  /** answers a day that would cover all of it, to the nearest 5 above; null when the present pace does */
  needGoal: number | null
}

/**
 * How much of a paper the student will have tried by the final weeks at the pace kept, and the daily
 * goal that would cover all of it. Null without an exam date, or inside the final weeks.
 */
export function examPace(
  bank: BankIndex,
  progress: Progress,
  paper: PaperKind,
  goal: number,
  daysLeft: number | null,
  today: number = dayNumber(),
): ExamPace | null {
  if (daysLeft === null || daysLeft <= FINAL_WEEKS_DAYS) return null
  const { done, total } = coverage(bank, progress, paper)
  if (!total) return null
  const daysForNew = daysLeft - FINAL_WEEKS_DAYS
  let firstDay = today
  let recent = 0
  for (const s of summarize(progress).values()) {
    if (paperOfId(s.first.qid) !== paper) continue
    const d = dayNumber(s.first.t)
    if (d < firstDay) firstDay = d
    if (s.first.mode !== 'mock' && today - d >= 1 && today - d <= 14) recent++
  }
  // two weeks of history: the pace actually kept (missed days and revision included); before that, the goal's share
  const measured = today - firstDay >= 14
  const perDay = measured ? recent / 14 : goal / (1 + REVISION_PER_NEW)
  const untried = total - done
  const willReach = Math.min(1, (done + perDay * daysForNew) / total)
  let needGoal: number | null = null
  if (willReach < 0.97 && untried > 0) {
    // every new question a day beyond today's pace costs itself and the revision it brings
    const more = untried / daysForNew - perDay
    const raw = goal + more * (1 + studyRates(progress, paper, today).revisionPerNew)
    needGoal = Math.ceil(Math.max(raw, goal + 1) / 5) * 5
  }
  return { total, done, perDay, willReach, needGoal }
}

// ---------------------------------------------------------------- one thing to do next

export type NextKind = 'resume-mock' | 'final' | 'revision' | 'catch-up' | 'mock' | 'csat' | 'set'

/**
 * The one thing Today puts first. A running clock beats everything; in the final weeks the set is the
 * plan; in the five days after a mock its catch-up leads (while that plan is enough to clear what is
 * waiting); revision well behind comes before any mock; then other extra revision, a mock that is due,
 * CSAT left too long, and otherwise the day's set.
 */
export function rankNext(s: {
  mockRunning: boolean
  final: boolean
  /** a mock was sat in the last five days and its catch-up has something left for today */
  afterMock?: boolean
  /** revision is far enough behind to hold the next mock */
  wellBehind: boolean
  /** extra revision is planned for today */
  catchUp: boolean
  mockDue: boolean
  csatStale: boolean
}): NextKind {
  if (s.mockRunning) return 'resume-mock'
  if (s.final) return 'final'
  if (s.afterMock) return 'catch-up'
  if (s.wellBehind) return 'revision'
  if (s.catchUp) return 'catch-up'
  if (s.mockDue) return 'mock'
  if (s.csatStale) return 'csat'
  return 'set'
}
