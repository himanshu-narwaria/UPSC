import { describe, expect, it } from 'vitest'
import { indexBank } from './bank'
import { conceptMatches, conceptState, nextConcept, type Tried } from './concepts'
import type { Bank, Question } from '../types'

function q(id: string, year: number, extra: Partial<Question> = {}): Question {
  return {
    id, year, paper: 'gs', number: 1, page: 1, passageId: null, stem: 's', options: { a: 'a', b: 'b', c: 'c', d: 'd' },
    answer: 'a', answerStatus: 'official', subject: 'polity', topic: 't', format: 'direct', ...extra,
  }
}

const bank = indexBank({
  builtAt: '',
  taxonomy: {
    subjects: [
      { id: 'polity', name: 'Polity', short: 'Polity', paper: 'gs', topics: [{ id: 't', name: 'T' }] },
      { id: 'numeracy', name: 'Numeracy', short: 'Num', paper: 'csat', topics: [{ id: 't', name: 'T' }] },
    ],
    formats: [],
  },
  papers: [],
  passages: {},
  questions: [
    q('a1', 2016), q('a2', 2019), q('a3', 2022), q('a4', 2025),
    q('b1', 2017), q('b2', 2020),
    q('c1', 2018), q('c2', 2026),
    q('d1', 2018, { answerStatus: 'dropped', answer: null }), q('d2', 2021),
    q('n1', 2019, { paper: 'csat', subject: 'numeracy' }), q('n2', 2023, { paper: 'csat', subject: 'numeracy' }),
  ],
  concepts: [
    {
      id: 'th', subject: 'polity', name: 'Theme', summary: '',
      concepts: [
        { id: 'A', name: 'A', core: '', twist: '', strength: 'same-concept', questions: ['a1', 'a2', 'a3', 'a4'] },
        { id: 'B', name: 'B', core: '', twist: '', strength: 'same-fact', questions: ['b1', 'b2'] },
        { id: 'C', name: 'C', core: '', twist: '', strength: 'same-concept', questions: ['c1', 'c2'] },
        { id: 'D', name: 'D', core: '', twist: '', strength: 'same-concept', questions: ['d1', 'd2'] },
      ],
    },
    {
      id: 'tn', subject: 'numeracy', name: 'Num', summary: '',
      concepts: [{ id: 'N', name: 'N', core: '', twist: '', strength: 'same-method', questions: ['n1', 'n2'] }],
    },
  ],
} as Bank)

const right: Tried = { firstCorrect: true, status: 'correct' }
const wrong: Tried = { firstCorrect: false, status: 'wrong' }
const none = new Set<string>()
const concept = (id: string) => bank.conceptById.get(id)!.concept

describe('conceptState', () => {
  it('leaves out dropped questions and papers kept back for mocks', () => {
    expect(conceptState(bank, concept('D'), new Map(), none).playable.map((x) => x.id)).toEqual(['d2'])
    expect(conceptState(bank, concept('C'), new Map(), new Set(['2026-gs'])).playable.map((x) => x.id)).toEqual(['c1'])
  })

  it('counts what is tried and what is wrong now', () => {
    const s = conceptState(bank, concept('A'), new Map([['a1', right], ['a2', wrong]]), none)
    expect(s.tried).toBe(2)
    expect(s.wrongNow).toBe(1)
    expect(s.untried.map((x) => x.id)).toEqual(['a3', 'a4'])
  })
})

describe('conceptMatches', () => {
  const fresh = conceptState(bank, concept('B'), new Map(), none)
  const weak = conceptState(bank, concept('A'), new Map([['a2', wrong]]), none)
  it('filters by same fact, not started and needs work', () => {
    expect(conceptMatches('fact', concept('B'), fresh)).toBe(true)
    expect(conceptMatches('fact', concept('A'), weak)).toBe(false)
    expect(conceptMatches('new', concept('B'), fresh)).toBe(true)
    expect(conceptMatches('new', concept('A'), weak)).toBe(false)
    expect(conceptMatches('weak', concept('A'), weak)).toBe(true)
    expect(conceptMatches('weak', concept('B'), fresh)).toBe(false)
    expect(conceptMatches('', concept('B'), fresh)).toBe(true)
  })
})

describe('nextConcept', () => {
  it('starts with the concept asked in the most years', () => {
    expect(nextConcept(bank, 'gs', new Map(), none)?.concept.id).toBe('A')
    expect(nextConcept(bank, 'csat', new Map(), none)?.concept.id).toBe('N')
  })

  it('puts a concept with a wrong answer first', () => {
    const r = nextConcept(bank, 'gs', new Map([['b1', wrong]]), none)
    expect(r?.concept.id).toBe('B')
    expect(r?.reason).toBe('fix')
  })

  it('moves on once a concept is done and right', () => {
    const done = new Map<string, Tried>(['a1', 'a2', 'a3', 'a4'].map((i) => [i, right]))
    const r = nextConcept(bank, 'gs', done, none)
    expect(r?.concept.id).not.toBe('A')
    expect(r?.reason).toBe('new')
  })

  it('returns nothing when every concept is done', () => {
    const all = new Map<string, Tried>(bank.questions.map((x) => [x.id, right]))
    expect(nextConcept(bank, 'gs', all, none)).toBeNull()
  })
})
