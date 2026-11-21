import type { Confidence, QState } from '../types'

/**
 * Days to wait after each successful recall. Clearing the last step retires the question; the
 * "everything I ever got wrong" sweep on the Revise page brings retired ones back before the exam.
 */
export const INTERVALS = [1, 3, 7, 21, 60]
/** where a right-but-only-fairly-sure answer enters the ladder: one check a week later */
export const FAIR_ENTRY = 2

/** Local calendar day as a whole number, so "due today" follows the user's clock. */
export function dayNumber(t: number = Date.now()): number {
  const d = new Date(t)
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)
}

export function dayToDate(day: number): Date {
  const d = new Date(day * 86_400_000)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

/**
 * Update a question's revision state after an answer.
 *
 * - Wrong: goes to (or back to) the first step, due tomorrow. A wrong "Sure" is marked hot: it reveals a
 *   misconception, the costliest kind of error under negative marking, so it is revised first.
 * - Right but guessed: treated as not known. Joins the queue if it is not in it; stays on its step if it is.
 * - Right with confidence while in the queue and due: moves up one step; past the last step it is retired.
 * - Right and "Fairly sure", outside the queue: one check a week later, then up the ladder as usual.
 * - Right and "Sure", outside the queue: known; nothing to revise.
 */
export function nextSrs(
  state: QState,
  correct: boolean,
  confidence: Confidence | null,
  today: number = dayNumber(),
): Pick<QState, 'srs' | 'mastered'> {
  const cur = state.srs
  if (!correct) {
    const srs = { box: 0, due: today + INTERVALS[0] } as NonNullable<QState['srs']>
    if (confidence === 'sure') srs.hot = true
    return { srs, mastered: false }
  }
  if (confidence === 'guess') {
    if (!cur) return { srs: { box: 0, due: today + INTERVALS[0] }, mastered: false }
    return { srs: { box: cur.box, due: today + INTERVALS[cur.box] }, mastered: false }
  }
  if (!cur) {
    if (confidence === 'fair') return { srs: { box: FAIR_ENTRY, due: today + INTERVALS[FAIR_ENTRY] }, mastered: false }
    return { srs: undefined, mastered: state.mastered }
  }
  if (cur.due > today) return { srs: cur, mastered: false } // answered early: does not count as a spaced recall
  const box = cur.box + 1
  if (box >= INTERVALS.length) return { srs: undefined, mastered: true }
  return { srs: { box, due: today + INTERVALS[box] }, mastered: false }
}

export function isDue(state: QState | undefined, today: number = dayNumber()): boolean {
  return !!state?.srs && state.srs.due <= today
}
