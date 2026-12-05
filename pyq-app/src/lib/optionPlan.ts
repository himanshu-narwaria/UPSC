import type { Progress } from '../types'
import type { BankIndex } from './bank'
import { dueOptIds, type OptProgress } from './optionStore'
import { dayNumber } from './srs'
import { reservedPapers } from './today'

/**
 * How "From the options" fits round the rest of the plan.
 *
 * Every option question is built from one UPSC question's options and shows that question, with its answer,
 * under the explanation. So a year's option questions give away that year's GS paper: they stay locked while
 * the paper is kept for a mock, and an option answer counts as having seen its source question.
 */

/** The UPSC question an option question was made from: "op-2026-gs-020-a-1" gives "2026-gs-020". */
export function optSourceQid(optId: string): string | null {
  const m = /^op-(\d{4}-(?:gs|csat)-\d+)-/.exec(optId)
  return m ? m[1] : null
}

/** The year of the paper an option question was made from. */
export function optYear(optId: string): number | null {
  const m = /^op-(\d{4})-/.exec(optId)
  return m ? Number(m[1]) : null
}

/**
 * Years whose option questions are locked: that year's GS paper is still kept back for a mock. A year opens
 * once the paper has been sat (submitted) as a mock, or when the student stops keeping it back on Me.
 */
export function lockedOptYears(bank: BankIndex, progress: Progress): Set<number> {
  const out = new Set<number>()
  for (const key of reservedPapers(bank, progress)) {
    const m = /^(\d{4})-gs$/.exec(key)
    if (m) out.add(Number(m[1]))
  }
  return out
}

/**
 * May this option question be shown now? Yes when its year is open. In a locked year, only a question
 * answered before the lock: its source question already counts as seen, and its revision should not stall.
 */
export function optPlayable(optId: string, locked: Set<number>, answered: { has(id: string): boolean }): boolean {
  const y = optYear(optId)
  return y === null || !locked.has(y) || answered.has(optId)
}

/** UPSC questions met through an option question answered before `before` (epoch ms). */
export function optSeenSources(opt: OptProgress | null | undefined, before: number = Infinity): Set<string> {
  const out = new Set<string>()
  if (!opt) return out
  for (const a of opt.attempts) {
    if (!a.choice || a.t >= before) continue
    const src = optSourceQid(a.qid)
    if (src) out.add(src)
  }
  return out
}

/** Option-question revision answers in one day: enough to keep the queue moving without crowding out UPSC work. */
export const OPT_REVISION_A_DAY = 10

export interface OptShare {
  /** everything due for revision, most urgent first */
  due: string[]
  /** revision answers already given today (answers to questions first met on an earlier day) */
  doneToday: number
  /** today's share still to do: the most urgent of `due`, up to what is left of the day's cap */
  share: string[]
}

/** Today's share of the option-question revision queue. */
export function optShareToday(
  opt: OptProgress,
  today: number = dayNumber(),
  cap: number = OPT_REVISION_A_DAY,
  /** when given, questions it rejects (rewritten since, so no longer in the bank) are left out */
  exists?: (id: string) => boolean,
): OptShare {
  const firstDay = new Map<string, number>()
  let doneToday = 0
  for (const a of opt.attempts) {
    if (!a.choice) continue
    const d = dayNumber(a.t)
    const first = firstDay.get(a.qid)
    if (first === undefined) firstDay.set(a.qid, d)
    else if (d === today && first < today) doneToday++
  }
  const all = dueOptIds(opt, today)
  const due = exists ? all.filter(exists) : all
  return { due, doneToday, share: due.slice(0, Math.max(0, cap - doneToday)) }
}
