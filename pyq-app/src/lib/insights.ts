import type { Choice, MockSession, PaperKind, Progress, Question, WhyWrong } from '../types'
import type { BankIndex } from './bank'
import { isAccepted, isScorable, MARKS, PENALTY_FRACTION, scoreMock } from './scoring'
import { summarize } from './store'

// ---------------------------------------------------------------- question formats

export interface FormatRow {
  format: string
  /** questions answered at least once (first answers only) */
  answered: number
  right: number
  /** marks gained or lost on those first answers */
  net: number
  /** times the student chose to skip a question of this format */
  skipped: number
}

/** First-try accuracy and net marks by question format: which formats to attempt and which to skip. */
export function formatStats(bank: BankIndex, progress: Progress, paper: PaperKind): FormatRow[] {
  const rows = new Map<string, FormatRow>()
  const row = (f: string) => {
    let r = rows.get(f)
    if (!r) rows.set(f, (r = { format: f, answered: 0, right: 0, net: 0, skipped: 0 }))
    return r
  }
  const marks = MARKS[paper]
  for (const s of summarize(progress).values()) {
    const q = bank.byId.get(s.first.qid)
    if (!q || q.paper !== paper || !isScorable(q)) continue
    const r = row(q.format)
    r.answered++
    if (s.firstCorrect) {
      r.right++
      r.net += marks
    } else r.net -= marks * PENALTY_FRACTION
  }
  for (const a of progress.attempts) {
    if (!a.skipped) continue
    const q = bank.byId.get(a.qid)
    if (q && q.paper === paper) row(q.format).skipped++
  }
  const order = bank.formats.map((f) => f.id)
  return [...rows.values()].sort((a, b) => order.indexOf(a.format) - order.indexOf(b.format))
}

// ---------------------------------------------------------------- reasons for mistakes

export const WHY_LABEL: Record<WhyWrong, string> = {
  unknown: "Didn't know it",
  confused: 'Mixed it up',
  misread: 'Misread the question',
  overthought: 'Overthought it',
  slip: 'Calculation slip',
}

export const WHY_ADVICE: Record<WhyWrong, string> = {
  unknown: 'Gaps in knowledge: the topic pages and the statement drill are the fix.',
  confused: 'Confusing similar facts: make a two-column note for each pair you mix up, and drill those statements.',
  misread: 'Misreading costs marks you already had: circle "not", "incorrect", "only" and "all" before reading the options.',
  overthought: 'Overthinking: in the exam, stay with a first answer you were sure of unless you find a definite reason to change it.',
  slip: 'Calculation slips: write each step, and check by substituting the answer back.',
}

export interface WhyRow {
  why: WhyWrong
  count: number
}

/** Tagged reasons across all wrong answers, most common first, and how many wrong answers are untagged. */
export function whyStats(progress: Progress): { rows: WhyRow[]; tagged: number; untagged: number } {
  const counts = new Map<WhyWrong, number>()
  let untagged = 0
  for (const a of progress.attempts) {
    if (a.correct !== false) continue
    if (a.why) counts.set(a.why, (counts.get(a.why) ?? 0) + 1)
    else untagged++
  }
  const rows = [...counts.entries()].map(([why, count]) => ({ why, count })).sort((a, b) => b.count - a.count)
  return { rows, tagged: rows.reduce((n, r) => n + r.count, 0), untagged }
}

/** Of first answers marked "Sure", the share that were right: the calibration of the student's confidence. */
export function sureCalibration(bank: BankIndex, progress: Progress, paper: PaperKind): { sure: number; right: number } {
  let sure = 0
  let right = 0
  for (const s of summarize(progress).values()) {
    const q = bank.byId.get(s.first.qid)
    if (!q || q.paper !== paper || s.first.confidence !== 'sure') continue
    sure++
    if (s.firstCorrect) right++
  }
  return { sure, right }
}

// ---------------------------------------------------------------- mocks

export interface MockFormatRow {
  format: string
  correct: number
  wrong: number
  blank: number
  net: number
}

export interface MockInsight {
  byFormat: MockFormatRow[]
  /** the score had every answer marked "Guess" been left blank */
  withoutGuesses: number
  guesses: number
  /** pacing; null when the mock has no timing (sat before timing was recorded) */
  timing: null | {
    answeredAvgSec: number
    /** questions over three minutes, slowest first */
    slow: { q: Question; sec: number; result: 'right' | 'wrong' | 'blank' }[]
    /** seconds per question to finish the paper in two hours */
    targetSec: number
  }
}

export function mockInsight(questions: Question[], mock: MockSession): MockInsight {
  const paper = questions[0]?.paper ?? 'gs'
  const marks = MARKS[paper]
  const rows = new Map<string, MockFormatRow>()
  for (const q of questions) {
    if (!isScorable(q)) continue
    let r = rows.get(q.format)
    if (!r) rows.set(q.format, (r = { format: q.format, correct: 0, wrong: 0, blank: 0, net: 0 }))
    const c = mock.answers[q.id]
    if (!c) r.blank++
    else if (isAccepted(q, c)) {
      r.correct++
      r.net += marks
    } else {
      r.wrong++
      r.net -= marks * PENALTY_FRACTION
    }
  }
  const noGuess: Record<string, Choice> = {}
  let guesses = 0
  for (const [qid, c] of Object.entries(mock.answers)) {
    if (mock.confidence[qid] === 'guess') guesses++
    else noGuess[qid] = c
  }
  const withoutGuesses = scoreMock(questions, noGuess).score

  let timing: MockInsight['timing'] = null
  const t = mock.timeOn ?? {}
  if (Object.keys(t).length) {
    const answered = questions.filter((q) => mock.answers[q.id] && t[q.id])
    const avg = answered.length ? answered.reduce((s, q) => s + t[q.id], 0) / answered.length / 1000 : 0
    const slow = questions
      .filter((q) => (t[q.id] ?? 0) > 180_000)
      .sort((a, b) => t[b.id] - t[a.id])
      .slice(0, 8)
      .map((q) => {
        const c = mock.answers[q.id]
        return { q, sec: Math.round(t[q.id] / 1000), result: !c ? ('blank' as const) : isAccepted(q, c) ? ('right' as const) : ('wrong' as const) }
      })
    timing = { answeredAvgSec: Math.round(avg), slow, targetSec: Math.round(mock.durationMs / 1000 / Math.max(questions.length, 1)) }
  }
  const order = ['direct', 'statements-code', 'statements-how-many', 'pairs-code', 'pairs-how-many', 'statement-reason']
  return {
    byFormat: [...rows.values()].sort((a, b) => order.indexOf(a.format) - order.indexOf(b.format)),
    withoutGuesses,
    guesses,
    timing,
  }
}

// ---------------------------------------------------------------- CSAT twins

const TWIN_SUBJECTS = new Set(['numeracy', 'reasoning', 'data-interpretation'])

/**
 * For CSAT maths and reasoning, re-solving a problem you remember builds nothing. Each due question of
 * that kind is swapped for an unseen one of the same topic when one is left; its answer then counts
 * for the original's revision step. Returns the list to practise and the twin map for the session.
 */
export function withTwins(
  due: Question[],
  bank: BankIndex,
  progress: Progress,
  reserved: Set<string>,
  /** questions already in the same set (e.g. today's new ones), which must not be picked again */
  exclude: Iterable<string> = [],
): { list: Question[]; twins: Record<string, string> } {
  const summary = summarize(progress)
  const used = new Set([...due.map((q) => q.id), ...exclude])
  const twins: Record<string, string> = {}
  const list = due.map((q) => {
    if (q.paper !== 'csat' || !TWIN_SUBJECTS.has(q.subject) || q.passageId) return q
    const twin = bank.questions.find(
      (x) =>
        x.paper === 'csat' &&
        x.subject === q.subject &&
        x.topic === q.topic &&
        !x.passageId &&
        isScorable(x) &&
        !summary.has(x.id) &&
        !used.has(x.id) &&
        !reserved.has(`${x.year}-${x.paper}`),
    )
    if (!twin) return q
    used.add(twin.id)
    twins[twin.id] = q.id
    return twin
  })
  return { list, twins }
}
