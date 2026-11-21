import type { Choice, Confidence, PaperKind, Question } from '../types'

/** Marks for a correct answer. Both papers total 200. */
export const MARKS: Record<PaperKind, number> = { gs: 2, csat: 2.5 }
/** A wrong answer loses one third of the question's marks. */
export const PENALTY_FRACTION = 1 / 3
/** CSAT is qualifying at 33 percent of 200. */
export const CSAT_QUALIFYING = 66
export const MOCK_DURATION_MS = 2 * 60 * 60 * 1000

export interface ScoreBucket {
  correct: number
  wrong: number
  blank: number
  /** questions that count towards the score (dropped ones excluded) */
  counted: number
  score: number
  max: number
}

export interface MockScore extends ScoreBucket {
  dropped: number
  bySubject: Record<string, ScoreBucket>
  byConfidence: Record<Confidence | 'unmarked', ScoreBucket>
  /** CSAT only */
  qualified?: boolean
}

function emptyBucket(): ScoreBucket {
  return { correct: 0, wrong: 0, blank: 0, counted: 0, score: 0, max: 0 }
}

/** A question counts for marks only if UPSC kept it and an answer is known. */
export function isScorable(q: Question): boolean {
  return q.answerStatus !== 'dropped' && q.answerStatus !== 'missing' && q.answer !== null
}

export function isAccepted(q: Question, choice: Choice | null | undefined): boolean {
  return !!choice && (choice === q.answer || !!q.alsoAccepted?.includes(choice))
}

/** null = not scorable, or left blank */
export function judge(q: Question, choice: Choice | null | undefined): boolean | null {
  if (!isScorable(q) || !choice) return null
  return isAccepted(q, choice)
}

function add(b: ScoreBucket, marks: number, result: 'correct' | 'wrong' | 'blank') {
  b.counted += 1
  b.max += marks
  b[result] += 1
  if (result === 'correct') b.score += marks
  if (result === 'wrong') b.score -= marks * PENALTY_FRACTION
}

export function scoreMock(
  questions: Question[],
  answers: Record<string, Choice | undefined>,
  confidence: Record<string, Confidence | undefined> = {},
): MockScore {
  const total = emptyBucket()
  const bySubject: Record<string, ScoreBucket> = {}
  const byConfidence: MockScore['byConfidence'] = {
    sure: emptyBucket(),
    fair: emptyBucket(),
    guess: emptyBucket(),
    unmarked: emptyBucket(),
  }
  let dropped = 0
  let paper: PaperKind | undefined

  for (const q of questions) {
    paper = q.paper
    if (!isScorable(q)) {
      dropped += 1
      continue
    }
    const marks = MARKS[q.paper]
    const choice = answers[q.id]
    const result = !choice ? 'blank' : isAccepted(q, choice) ? 'correct' : 'wrong'
    add(total, marks, result)
    add((bySubject[q.subject] ??= emptyBucket()), marks, result)
    if (choice) add(byConfidence[confidence[q.id] ?? 'unmarked'], marks, result)
  }

  const out: MockScore = { ...total, dropped, bySubject, byConfidence }
  if (paper === 'csat') out.qualified = total.score >= CSAT_QUALIFYING
  return out
}

/** Expected marks per attempted question at a given accuracy (0 to 1). */
export function netPerAttempt(accuracy: number, marks: number): number {
  return accuracy * marks - (1 - accuracy) * marks * PENALTY_FRACTION
}

export function fmtMarks(n: number): string {
  const r = Math.round(n * 100) / 100
  return (Object.is(r, -0) ? 0 : r).toFixed(2).replace(/\.00$/, '')
}
