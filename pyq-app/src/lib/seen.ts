import type { MockSession, Progress, Question } from '../types'
import { isScorable, scoreMock } from './scoring'

/** Questions of a paper answered at any point before `before` (epoch ms): in practice, revision or an earlier mock. */
export function seenBefore(questions: Question[], progress: Progress, before: number = Infinity): Set<string> {
  const ids = new Set(questions.map((q) => q.id))
  const seen = new Set<string>()
  for (const a of progress.attempts) {
    if (a.t < before && a.choice && ids.has(a.qid)) seen.add(a.qid)
  }
  return seen
}

export interface FreshScore {
  /** scorable questions already seen before the mock started */
  seen: number
  /** scorable questions in the paper */
  total: number
  /** score on the questions that were new, and its maximum */
  score: number
  max: number
  /** that score scaled to the paper's 200 marks, comparable with the cut-off; null if nothing was new */
  per200: number | null
}

/**
 * How the mock went on the questions the student had not met before. A mock on a paper you have
 * largely practised measures memory; this is the part that measures readiness.
 */
export function freshScore(questions: Question[], progress: Progress, mock: MockSession): FreshScore {
  const scorable = questions.filter(isScorable)
  const seen = seenBefore(scorable, progress, mock.startedAt)
  const fresh = scorable.filter((q) => !seen.has(q.id))
  const s = scoreMock(fresh, mock.answers, mock.confidence)
  return {
    seen: seen.size,
    total: scorable.length,
    score: s.score,
    max: s.max,
    per200: s.max ? (s.score / s.max) * 200 : null,
  }
}
