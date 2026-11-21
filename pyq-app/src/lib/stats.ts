import type { Confidence, PaperKind, Progress, Question } from '../types'
import type { BankIndex } from './bank'
import { isScorable, MARKS, PENALTY_FRACTION } from './scoring'
import { summarize } from './store'

export interface Tally {
  total: number
  attempted: number
  correct: number
}

const tally = (): Tally => ({ total: 0, attempted: 0, correct: 0 })

export function accuracy(t: { attempted: number; correct: number }): number | null {
  return t.attempted ? t.correct / t.attempted : null
}

/**
 * Coverage, and accuracy on the first try at each question. Retrying a question after reading its
 * explanation shows you remember the answer, not that you knew it, so it does not change this number.
 */
export function tallyBy(
  questions: Question[],
  progress: Progress,
  keyOf: (q: Question) => string,
): Map<string, Tally> {
  const summary = summarize(progress)
  const out = new Map<string, Tally>()
  for (const q of questions) {
    if (!isScorable(q)) continue
    const k = keyOf(q)
    let t = out.get(k)
    if (!t) out.set(k, (t = tally()))
    t.total += 1
    const s = summary.get(q.id)
    if (s) {
      t.attempted += 1
      if (s.firstCorrect) t.correct += 1
    }
  }
  return out
}

export interface TopicStat extends Tally {
  subject: string
  topic: string
}

/** Topics with the lowest accuracy, among those with enough attempts to mean something. */
export function weakestTopics(bank: BankIndex, progress: Progress, paper: PaperKind, minAttempts = 4): TopicStat[] {
  const m = tallyBy(
    bank.questions.filter((q) => q.paper === paper),
    progress,
    (q) => q.subject + '/' + q.topic,
  )
  const out: TopicStat[] = []
  for (const [k, t] of m) {
    if (t.attempted < minAttempts) continue
    const [subject, topic] = k.split('/')
    out.push({ subject, topic, ...t })
  }
  return out.sort((a, b) => a.correct / a.attempted - b.correct / b.attempted || b.attempted - a.attempted)
}

export interface ConfidenceRow {
  level: Confidence
  attempts: number
  correct: number
  /** marks actually gained or lost on these attempts */
  net: number
}

/**
 * Only the first answer to each question counts, in practice or a mock. Revision and retries come after
 * you have seen the answer, so counting them would make guesses look better than they are.
 */
export function confidenceStats(bank: BankIndex, progress: Progress, paper: PaperKind): ConfidenceRow[] {
  const rows: Record<Confidence, ConfidenceRow> = {
    sure: { level: 'sure', attempts: 0, correct: 0, net: 0 },
    fair: { level: 'fair', attempts: 0, correct: 0, net: 0 },
    guess: { level: 'guess', attempts: 0, correct: 0, net: 0 },
  }
  const marks = MARKS[paper]
  for (const s of summarize(progress).values()) {
    const a = s.first
    if (!a.confidence || a.correct === null) continue
    const q = bank.byId.get(a.qid)
    if (!q || q.paper !== paper) continue
    const r = rows[a.confidence]
    r.attempts += 1
    if (a.correct) {
      r.correct += 1
      r.net += marks
    } else {
      r.net -= marks * PENALTY_FRACTION
    }
  }
  return [rows.sure, rows.fair, rows.guess]
}

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  sure: 'Sure',
  fair: 'Fairly sure',
  guess: 'Guess',
}

/** With four options and a one-third penalty, an answer pays off above 25 percent accuracy. */
export const BREAK_EVEN = 0.25

export function pct(n: number | null): string {
  return n === null ? '–' : Math.round(n * 100) + '%'
}
