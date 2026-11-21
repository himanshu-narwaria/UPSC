import type { PaperInfo, PaperKind, Progress } from '../types'
import type { BankIndex } from './bank'
import { isScorable } from './scoring'
import { dayNumber } from './srs'
import { summarize } from './store'
import { reservedPapers } from './today'

/** The last weeks before the exam: no new questions, only revision and a sweep of past mistakes. */
export const FINAL_WEEKS_DAYS = 21
/** Answers before a first full mock is worth sitting. */
export const READY_FOR_MOCK = 150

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

export interface NextMock {
  /** the paper to sit next, or null when every paper has been sat */
  paper: PaperInfo | null
  /** days until it is due; 0 = due now; null = not ready yet (too little practice) */
  dueIn: number | null
  /** days between full mocks in the plan */
  every: number
  /** days since the last full mock of this paper; null if none */
  since: number | null
}

/**
 * When to sit the next full mock of a paper, and which. Papers kept for mocks go first, oldest of them
 * first (the newest is the best rehearsal, so it is saved for last); then papers not sat yet, newest
 * first. Mocks are spread evenly up to the exam: every 7 to 21 days, every 14 without an exam date.
 */
export function nextMock(bank: BankIndex, progress: Progress, paper: PaperKind, daysLeft: number | null, today: number = dayNumber()): NextMock {
  const full = progress.mocks.filter((m) => m.submittedAt && !m.section && bank.paperByKey.get(m.paperKey)?.paper === paper)
  const sat = new Set(full.map((m) => m.paperKey))
  const reserved = reservedPapers(bank, progress)
  const unsat = bank.papers.filter((p) => p.paper === paper && !sat.has(p.key))
  const order = [
    ...unsat.filter((p) => reserved.has(p.key)).sort((a, b) => a.year - b.year),
    ...unsat.filter((p) => !reserved.has(p.key)).sort((a, b) => b.year - a.year),
  ]
  const remaining = Math.max(order.length, 1)
  const every = daysLeft !== null && daysLeft > 0 ? Math.max(7, Math.min(21, Math.floor((daysLeft - 3) / remaining))) : 14
  const last = full.reduce((t, m) => Math.max(t, m.submittedAt!), 0)
  const since = last ? today - dayNumber(last) : null
  const answered = summarize(progress).size
  let dueIn: number | null
  if (!order.length) dueIn = null
  else if (since !== null) dueIn = Math.max(0, every - since)
  else dueIn = answered >= READY_FOR_MOCK ? 0 : null
  return { paper: order[0] ?? null, dueIn, every, since }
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

/** "in 3 days", "today", "this week" */
export function whenText(days: number): string {
  if (days <= 0) return 'now'
  if (days === 1) return 'tomorrow'
  return `in ${days} days`
}
