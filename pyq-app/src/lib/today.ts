import type { PaperKind, Progress, Question } from '../types'
import type { BankIndex } from './bank'
import { nextConcept, type Tried } from './concepts'
import { dueQuestions } from './filters'
import { isScorable } from './scoring'
import { dayNumber } from './srs'
import { summarize } from './store'

export const DEFAULT_GOAL = 20
export const GOAL_CHOICES = [10, 20, 30, 50]
/**
 * New questions in a day's set while revision is behind. Each new question costs about four or five
 * revision answers over the following weeks, so when the queue grows the set slows down on new
 * questions instead of letting mistakes wait for weeks; it never stops them completely.
 */
const MIN_FRESH = 5
const MIN_FRESH_BEHIND = 2
/** revision counts as "behind" once more than this many days of it are waiting */
const BEHIND_DAYS = 2
/**
 * Share of the final-weeks set kept for past mistakes not yet put right, however much revision is due.
 * Without it a student with a large backlog never met the sweep at all: revision took every place.
 */
const SWEEP_SHARE = 1 / 3

export interface SetShape {
  /** revision answers a day the set is built round (the goal less a few places for new questions) */
  pace: number
  /** more than two days of revision are waiting, so new questions are slowed to two a day */
  behind: boolean
  /** revision places in today's set for this backlog, and the places left for new questions */
  revision: number
  fresh: number
}

/** How a day's set of `goal` questions divides between revision and new questions when `due` are waiting. */
export function setShape(goal: number, due: number): SetShape {
  const floor = Math.min(MIN_FRESH, Math.ceil(goal / 2))
  const pace = Math.max(1, goal - floor)
  const behind = due > pace * BEHIND_DAYS
  const minFresh = behind ? Math.min(MIN_FRESH_BEHIND, floor) : floor
  const revision = Math.min(due, Math.max(0, goal - minFresh))
  return { pace, behind, revision, fresh: goal - revision }
}

/** Answers given on each local day (every answer counts, including revision and mocks). */
export function activityByDay(progress: Progress): Map<number, number> {
  const m = new Map<number, number>()
  for (const a of progress.attempts) {
    if (!a.choice) continue
    const d = dayNumber(a.t)
    m.set(d, (m.get(d) ?? 0) + 1)
  }
  return m
}

export interface Streak {
  /** consecutive days with at least one answer, ending today or yesterday */
  current: number
  best: number
  today: number
  /** true when nothing has been answered today yet, so the streak ends tonight unless you practise */
  atRisk: boolean
}

export function streak(progress: Progress, today: number = dayNumber()): Streak {
  const days = activityByDay(progress)
  const doneToday = days.get(today) ?? 0
  let current = 0
  for (let d = doneToday ? today : today - 1; days.has(d); d--) current++
  let best = 0
  let run = 0
  let prev = NaN
  for (const d of [...days.keys()].sort((a, b) => a - b)) {
    run = d === prev + 1 ? run + 1 : 1
    best = Math.max(best, run)
    prev = d
  }
  return { current, best, today: doneToday, atRisk: current > 0 && doneToday === 0 }
}

export function daysUntil(examDate: string | undefined, now: Date = new Date()): number | null {
  if (!examDate || !/^\d{4}-\d{2}-\d{2}$/.test(examDate)) return null
  const [y, m, d] = examDate.split('-').map(Number)
  const exam = Date.UTC(y, m - 1, d)
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((exam - today) / 86_400_000)
}

export interface Mission {
  due: Question[]
  fresh: Question[]
  /** every question of this paper due for revision today, of which `due` is the part in today's set */
  backlog: number
  /** days of revision waiting at the set's pace, when revision is behind; 0 when it is not */
  behindDays: number
  /** final weeks: past mistakes not yet put right; they get a third of the set even when revision would fill it */
  sweep: Question[]
  /** how many of `fresh` are mixed in from other topics already started (the rest are from `focus`) */
  mixed: number
  /** the final weeks before the exam: revision and past mistakes only */
  final: boolean
  /** the topic most of the new questions come from */
  focus: { subject: string; topic: string } | null
  /** why this topic was picked */
  reason: string
}

/** How many of the newest years are held back for mocks, unless the student chooses otherwise on Me. */
export const RESERVED_YEARS = 3
export const RESERVE_CHOICES = [0, 2, 3, 4, 5]

export function reserveYears(progress: Progress): number {
  const s = progress.settings
  if (s?.reserveYears !== undefined) return s.reserveYears
  return s?.reserveNewest === false ? 0 : RESERVED_YEARS
}

/**
 * Papers held back from automatic practice: the newest RESERVED_YEARS years, both papers, until each
 * has been sat as a mock. Practising them first would make those mocks measure memory, not readiness.
 * Empty when the student has turned the setting off.
 */
export function reservedPapers(bank: BankIndex, progress: Progress): Set<string> {
  const n = reserveYears(progress)
  if (!n) return new Set()
  const sat = new Set(progress.mocks.filter((m) => m.submittedAt).map((m) => m.paperKey))
  const years = new Set(bank.years.slice(0, n))
  return new Set(bank.papers.filter((p) => years.has(p.year) && !sat.has(p.key)).map((p) => p.key))
}

const paperKeyOf = (q: Question) => `${q.year}-${q.paper}`

/** Share of the day's new questions taken from the focus topic; the rest come mixed from topics already started. */
const FOCUS_SHARE = 2 / 3

/**
 * What to do today: revision that is due, then new questions.
 *
 * New questions: two thirds from the topic where practice pays most (asked often by UPSC, largely
 * untouched by you, weighted up where your first-try accuracy is well below your own average), one
 * third mixed from other topics you have started, so the set is not one topic for days on end. Mixing
 * trains telling topics apart, as the exam paper demands.
 *
 * In the final weeks (`final`), no new questions: revision, and past mistakes not yet put right (confident
 * mistakes first, then the newest papers first). The mistakes get a third of the set even when the revision
 * that is due could fill all of it, and more when little revision is due.
 */
export function buildMission(
  bank: BankIndex,
  progress: Progress,
  paper: PaperKind,
  goal: number = DEFAULT_GOAL,
  today: number = dayNumber(),
  reserved: Set<string> = reservedPapers(bank, progress),
  final = false,
): Mission {
  // revision first, up to all but a few places; new questions fill the rest
  const dueAll = dueQuestions(bank.questions, progress, today).filter((q) => q.paper === paper)
  const shape = setShape(goal, dueAll.length)
  const behindDays = shape.behind ? Math.ceil(dueAll.length / shape.pace) : 0
  const summary = summarize(progress)

  if (final) {
    const sure = (id: string) => summary.get(id)?.first.confidence === 'sure' || !!progress.q[id]?.srs?.hot
    const mistakes = bank.questions
      .filter((q) => q.paper === paper && summary.get(q.id)?.status === 'wrong')
      .sort((a, b) => Number(sure(b.id)) - Number(sure(a.id)) || b.year - a.year || a.number - b.number)
    // revision takes two thirds of the places at most; the sweep takes the rest, and any place revision leaves
    let due = dueAll.slice(0, Math.max(0, goal - Math.ceil(goal * SWEEP_SHARE)))
    const inDue = new Set(due.map((q) => q.id))
    const sweep = mistakes.filter((q) => !inDue.has(q.id)).slice(0, goal - due.length)
    if (due.length + sweep.length < goal) {
      // few past mistakes left: revision has the places they do not need
      const inSweep = new Set(sweep.map((q) => q.id))
      due = dueAll.filter((q) => !inSweep.has(q.id)).slice(0, goal - sweep.length)
    }
    return { due, fresh: [], sweep, mixed: 0, backlog: dueAll.length, behindDays, focus: null, reason: '', final: true }
  }

  let due = dueAll.slice(0, shape.revision)
  const want = goal - due.length

  interface Bucket {
    subject: string
    topic: string
    fresh: Question[]
    attempted: number
    correct: number
  }
  const buckets = new Map<string, Bucket>()
  let attemptedAll = 0
  let correctAll = 0
  for (const q of bank.questions) {
    if (q.paper !== paper || !isScorable(q)) continue
    const key = q.subject + '/' + q.topic
    let b = buckets.get(key)
    if (!b) buckets.set(key, (b = { subject: q.subject, topic: q.topic, fresh: [], attempted: 0, correct: 0 }))
    const s = summary.get(q.id)
    if (!s) {
      if (!reserved.has(paperKeyOf(q))) b.fresh.push(q)
    } else {
      b.attempted++
      attemptedAll++
      // judged on the first try: retrying right after reading the explanation does not make a topic strong
      if (s.firstCorrect) {
        b.correct++
        correctAll++
      }
    }
  }
  // weak means well below YOUR average: at 50% overall, a flat "below 50%" flagged half the topics
  const average = attemptedAll >= 20 ? correctAll / attemptedAll : null
  const isWeak = (b: Bucket) => average !== null && b.attempted >= 4 && b.correct / b.attempted < average - 0.1

  const scored = [...buckets.values()]
    .filter((b) => b.fresh.length > 0)
    .map((b) => {
      const heat = bank.heat(b.subject, b.topic)
      const weak = isWeak(b)
      const score = (heat + 1) * Math.min(b.fresh.length, 10) * (weak ? 1.5 : 1)
      return { b, heat, weak, score, asked: bank.topicCount(b.subject, b.topic) }
    })
    // equal scores go to the topic UPSC has asked more often
    .sort((x, y) => y.score - x.score || y.asked - x.asked || x.b.topic.localeCompare(y.b.topic))

  // newest papers first within a topic: they are closest to what will be asked next
  const newestFirst = (list: Question[]) => [...list].sort((x, y) => y.year - x.year || x.number - y.number)
  const fresh: Question[] = []
  const top = scored[0]
  if (top) fresh.push(...newestFirst(top.b.fresh).slice(0, Math.ceil(want * FOCUS_SHARE)))
  const fromFocus = fresh.length
  // the rest mixed: one at a time from each topic already started, best-scoring first
  const started = scored.slice(1).filter((x) => x.b.attempted > 0)
  const queues = started.map((x) => newestFirst(x.b.fresh))
  for (let round = 0; fresh.length < want && queues.some((qq) => qq.length > round); round++) {
    for (const qq of queues) {
      if (fresh.length >= want) break
      if (qq[round]) fresh.push(qq[round])
    }
  }
  const mixed = fresh.length - fromFocus
  // early on, few topics are started: fill from the next topics in order
  const have = new Set(fresh.map((q) => q.id))
  for (const { b } of scored) {
    if (fresh.length >= want) break
    for (const q of newestFirst(b.fresh)) {
      if (fresh.length >= want) break
      if (!have.has(q.id)) {
        fresh.push(q)
        have.add(q.id)
      }
    }
  }
  // nothing new left to offer: the rest of the day goes to revision
  if (fresh.length < want) due = dueAll.slice(0, goal - fresh.length)

  let reason = ''
  if (top) {
    const count = bank.topicCount(top.b.subject, top.b.topic)
    reason =
      top.weak && average !== null
        ? `You get ${Math.round((top.b.correct / top.b.attempted) * 100)}% here on the first try, against ${Math.round(average * 100)}% overall, and UPSC has asked it ${count} times.`
        : `UPSC has asked it ${count} times since ${bank.years[bank.years.length - 1]}; you have ${top.b.fresh.length} left to try.`
  }
  return {
    due,
    fresh,
    sweep: [],
    mixed,
    backlog: dueAll.length,
    behindDays,
    focus: top ? { subject: top.b.subject, topic: top.b.topic } : null,
    reason,
    final: false,
  }
}

/** A question answered today or yesterday is left out of the repeated-concept set. */
export const CONCEPT_REST_DAYS = 2

/**
 * The repeated concept to practise next, with its set: questions last answered wrong, then untried ones.
 * A question answered in the last two days is left out and does not make its concept "one to fix": it
 * is due again tomorrow at the earliest, answering it sooner does not move it up the revision ladder,
 * and getting it right a day after reading the explanation shows little. One answer in three on this
 * card was such a repeat in the 180-day simulation.
 */
export function restedConcept(
  bank: BankIndex,
  progress: Progress,
  paper: PaperKind,
  reserved: Set<string> = reservedPapers(bank, progress),
  today: number = dayNumber(),
) {
  const view = new Map<string, Tried>()
  for (const [id, s] of summarize(progress)) {
    const rested = today - dayNumber(s.last.t) >= CONCEPT_REST_DAYS
    view.set(id, rested ? s : { firstCorrect: s.firstCorrect, status: 'correct' })
  }
  const next = nextConcept(bank, paper, view, reserved)
  if (!next) return null
  const set = [...next.state.playable.filter((q) => view.get(q.id)?.status === 'wrong'), ...next.state.untried]
  return set.length ? { ...next, set } : null
}

/** Questions first answered before today: their statements may go into the drill. */
export function answeredBeforeToday(progress: Progress, today: number = dayNumber()): Set<string> {
  const out = new Set<string>()
  for (const [qid, s] of summarize(progress)) if (dayNumber(s.first.t) < today) out.add(qid)
  return out
}

/**
 * A short random set of questions not yet attempted, falling back to any when all are done.
 * Papers held back for mocks are left out.
 */
export function quickSet(questions: Question[], progress: Progress, size = 10, reserved: Set<string> = new Set()): Question[] {
  const summary = summarize(progress)
  const pool = questions.filter((q) => isScorable(q) && !reserved.has(paperKeyOf(q)))
  const fresh = pool.filter((q) => !summary.has(q.id))
  const from = fresh.length >= size ? fresh : pool
  const a = [...from]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a.slice(0, size)
}

export function greeting(now: Date = new Date()): string {
  const h = now.getHours()
  return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}
