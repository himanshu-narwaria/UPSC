import type { Concept, PaperKind, Question, Theme } from '../types'
import type { BankIndex } from './bank'
import { isScorable } from './scoring'

/** Just the two fields of a question's history this file needs (QSummary in the store has them). */
export interface Tried {
  firstCorrect: boolean
  status: 'correct' | 'wrong' | 'unattempted'
}

export type ConceptFilter = '' | 'fact' | 'new' | 'weak'

export const CONCEPT_FILTER_LABEL: Record<ConceptFilter, string> = {
  '': 'All',
  fact: 'Same fact re-asked',
  new: 'Not started',
  weak: 'Needs work',
}

export interface ConceptState {
  /** questions that can be practised now: scorable and not kept back for a mock */
  playable: Question[]
  untried: Question[]
  tried: number
  /** tried questions whose latest answer is wrong */
  wrongNow: number
}

/** Where the student stands on one concept. */
export function conceptState(
  bank: BankIndex,
  concept: Concept,
  summary: Map<string, Tried>,
  reserved: Set<string>,
): ConceptState {
  const playable = concept.questions
    .map((i) => bank.byId.get(i))
    .filter((q): q is Question => !!q && isScorable(q) && !reserved.has(`${q.year}-${q.paper}`))
  const untried = playable.filter((q) => !summary.has(q.id))
  let tried = 0
  let wrongNow = 0
  for (const i of concept.questions) {
    const s = summary.get(i)
    if (!s) continue
    tried++
    if (s.status === 'wrong') wrongNow++
  }
  return { playable, untried, tried, wrongNow }
}

/** Does a concept pass the Repeats page filter? */
export function conceptMatches(filter: ConceptFilter, concept: Concept, state: ConceptState): boolean {
  if (filter === 'fact') return concept.strength === 'same-fact'
  if (filter === 'new') return state.tried === 0
  if (filter === 'weak') return state.wrongNow > 0
  return true
}

/** Compare two rank lists, first entry most important. */
function higher(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]
  return false
}

/**
 * The repeated concept to practise next in a paper: one with something wrong first (fix what UPSC is most
 * likely to ask again), otherwise the most-repeated concept that still has untried questions.
 * Ties go to the concept asked in more years, then to the one with more questions.
 */
export function nextConcept(
  bank: BankIndex,
  paper: PaperKind,
  summary: Map<string, Tried>,
  reserved: Set<string>,
): { theme: Theme; concept: Concept; state: ConceptState; reason: 'fix' | 'new' } | null {
  let best: { theme: Theme; concept: Concept; state: ConceptState; reason: 'fix' | 'new'; rank: number[] } | null = null
  for (const theme of bank.themes) {
    if (bank.subjectById.get(theme.subject)?.paper !== paper) continue
    for (const concept of theme.concepts) {
      const state = conceptState(bank, concept, summary, reserved)
      if (!state.playable.length) continue
      const reason = state.wrongNow > 0 ? 'fix' : state.untried.length > 0 ? 'new' : null
      if (!reason) continue
      const rank = [reason === 'fix' ? 1 : 0, bank.conceptYears(concept).length, concept.questions.length]
      if (!best || higher(rank, best.rank)) best = { theme, concept, state, reason, rank }
    }
  }
  return best && { theme: best.theme, concept: best.concept, state: best.state, reason: best.reason }
}
