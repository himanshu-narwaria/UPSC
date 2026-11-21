import { describe, expect, it } from 'vitest'
import type { Attempt, Bank, Choice, Confidence, MockSession, Progress, Question } from '../types'
import { indexBank } from './bank'
import { formatStats, mockInsight, sureCalibration, whyStats, withTwins } from './insights'
import { cleanProgress, mergeProgress } from './progressData'

// Section 3 of the November 2026 review, part 2: where the marks go, and why.

function q(id: string, over: Partial<Question> = {}): Question {
  const [year, paper] = id.split('-')
  return {
    id,
    year: Number(year),
    paper: paper as 'gs' | 'csat',
    number: Number(id.split('-').pop()) || 1,
    page: 1,
    passageId: null,
    stem: 's',
    options: { a: 'a', b: 'b', c: 'c', d: 'd' },
    answer: 'a',
    answerStatus: 'official',
    subject: paper === 'gs' ? 'polity' : 'numeracy',
    topic: paper === 'gs' ? 'hot' : 'percent',
    format: 'direct',
    ...over,
  }
}
const questions = [
  q('2016-gs-001'),
  q('2016-gs-002'),
  q('2016-gs-003', { format: 'statements-how-many' }),
  q('2016-gs-004', { format: 'statements-how-many' }),
  q('2016-csat-001'),
  q('2016-csat-002'),
  q('2016-csat-003', { topic: 'speed' }),
  q('2016-csat-004', { passageId: 'p1', subject: 'comprehension', topic: 'main-idea' }),
  q('2025-csat-005'),
]
const bank = indexBank({
  builtAt: '',
  taxonomy: {
    subjects: [
      { id: 'polity', name: 'Polity', short: 'Polity', paper: 'gs', topics: [{ id: 'hot', name: 'Hot' }] },
      { id: 'numeracy', name: 'Numeracy', short: 'Maths', paper: 'csat', topics: [{ id: 'percent', name: 'Percent' }, { id: 'speed', name: 'Speed' }] },
      { id: 'comprehension', name: 'Comprehension', short: 'RC', paper: 'csat', topics: [{ id: 'main-idea', name: 'Main idea' }] },
    ],
    formats: [
      { id: 'direct', name: 'Direct', short: 'Direct' },
      { id: 'statements-how-many', name: 'How many statements', short: 'How many' },
    ],
  },
  papers: [
    { key: '2016-gs', year: 2016, paper: 'gs' as const, series: 'A', bookletCode: '', questionCount: 4, answerSources: [] },
    { key: '2016-csat', year: 2016, paper: 'csat' as const, series: 'A', bookletCode: '', questionCount: 4, answerSources: [] },
    { key: '2025-csat', year: 2025, paper: 'csat' as const, series: 'A', bookletCode: '', questionCount: 1, answerSources: [] },
  ],
  passages: {},
  questions,
} as Bank)

const att = (qid: string, t: number, choice: Choice | null, confidence: Confidence | null = 'sure', extra: Partial<Attempt> = {}): Attempt => ({
  qid,
  t,
  choice,
  correct: choice === null ? null : choice === 'a',
  confidence,
  mode: 'practice',
  ...extra,
})
const prog = (attempts: Attempt[], extra: Partial<Progress> = {}): Progress => ({ version: 1, attempts, q: {}, mocks: [], ...extra })

describe('accuracy and marks by question format', () => {
  it('uses first answers, counts skips, and shows which formats lose marks', () => {
    const p = prog([
      att('2016-gs-001', 1, 'a'),
      att('2016-gs-002', 2, 'a'),
      att('2016-gs-003', 3, 'b'),
      att('2016-gs-004', 4, 'b'),
      att('2016-gs-003', 5, 'a'), // a retry does not change the first answer
      att('2016-gs-004', 6, null, null, { skipped: true }),
      att('2016-csat-001', 7, 'b'), // other paper
    ])
    const rows = formatStats(bank, p, 'gs')
    expect(rows.map((r) => r.format)).toEqual(['direct', 'statements-how-many'])
    expect(rows[0]).toMatchObject({ answered: 2, right: 2, net: 4, skipped: 0 })
    expect(rows[1]).toMatchObject({ answered: 2, right: 0, skipped: 1 })
    expect(rows[1].net).toBeCloseTo(-4 / 3, 10)
  })

  it('a skip on its own is not an answer', () => {
    const rows = formatStats(bank, prog([att('2016-gs-001', 1, null, null, { skipped: true })]), 'gs')
    expect(rows).toEqual([{ format: 'direct', answered: 0, right: 0, net: 0, skipped: 1 }])
  })
})

describe('reasons for mistakes', () => {
  it('counts tagged reasons, most common first, and the untagged rest', () => {
    const p = prog([
      att('2016-gs-001', 1, 'b', 'sure', { why: 'misread' }),
      att('2016-gs-002', 2, 'b', 'sure', { why: 'misread' }),
      att('2016-gs-003', 3, 'b', 'sure', { why: 'unknown' }),
      att('2016-gs-004', 4, 'b'),
      att('2016-csat-001', 5, 'a'),
    ])
    const w = whyStats(p)
    expect(w.rows).toEqual([
      { why: 'misread', count: 2 },
      { why: 'unknown', count: 1 },
    ])
    expect(w).toMatchObject({ tagged: 3, untagged: 1 })
  })

  it('a tag survives merging two copies of the data', () => {
    const plain = prog([att('2016-gs-001', 1, 'b')])
    const tagged = prog([att('2016-gs-001', 1, 'b', 'sure', { why: 'confused' })])
    expect(mergeProgress(plain, tagged).attempts).toHaveLength(1)
    expect(mergeProgress(plain, tagged).attempts[0].why).toBe('confused')
    expect(mergeProgress(tagged, plain).attempts[0].why).toBe('confused')
  })

  it('a backup keeps tags and skips, and drops an unknown tag', () => {
    const c = cleanProgress({
      version: 1,
      attempts: [att('2016-gs-001', 1, 'b', 'sure', { why: 'misread' }), att('2016-gs-002', 2, null, null, { skipped: true }), { ...att('2016-gs-003', 3, 'b'), why: 'bogus' }],
      q: {},
      mocks: [],
    })!
    expect(c.attempts[0].why).toBe('misread')
    expect(c.attempts[1].skipped).toBe(true)
    expect(c.attempts[2].why).toBeUndefined()
  })

  it('"Sure" calibration uses first answers only', () => {
    const p = prog([att('2016-gs-001', 1, 'a'), att('2016-gs-002', 2, 'b'), att('2016-gs-002', 3, 'a'), att('2016-gs-003', 4, 'b', 'guess')])
    expect(sureCalibration(bank, p, 'gs')).toEqual({ sure: 2, right: 1 })
  })
})

describe('mock analysis', () => {
  const paper = bank.byPaperKey.get('2016-gs')!
  const mock: MockSession = {
    id: 'm',
    paperKey: '2016-gs',
    startedAt: 0,
    durationMs: 4 * 60_000,
    answers: { '2016-gs-001': 'a', '2016-gs-002': 'b', '2016-gs-003': 'a' },
    confidence: { '2016-gs-001': 'sure', '2016-gs-002': 'guess', '2016-gs-003': 'guess' },
    review: {},
    cursor: 0,
    submittedAt: 1,
    timeOn: { '2016-gs-001': 30_000, '2016-gs-002': 240_000, '2016-gs-003': 90_000, '2016-gs-004': 200_000 },
  }

  it('splits marks by format and works out the score without guesses', () => {
    const a = mockInsight(paper, mock)
    expect(a.byFormat.find((r) => r.format === 'direct')).toMatchObject({ correct: 1, wrong: 1, blank: 0 })
    expect(a.byFormat.find((r) => r.format === 'statements-how-many')).toMatchObject({ correct: 1, wrong: 0, blank: 1, net: 2 })
    expect(a.guesses).toBe(2)
    expect(a.withoutGuesses).toBe(2) // only the sure, right answer is left
  })

  it('reports pace and the slow questions, slowest first', () => {
    const t = mockInsight(paper, mock).timing!
    expect(t.answeredAvgSec).toBe(Math.round((30 + 240 + 90) / 3))
    expect(t.targetSec).toBe(60)
    expect(t.slow.map((s) => [s.q.id, s.result])).toEqual([
      ['2016-gs-002', 'wrong'],
      ['2016-gs-004', 'blank'],
    ])
  })

  it('has no pace for a mock sat before timing was recorded', () => {
    expect(mockInsight(paper, { ...mock, timeOn: undefined }).timing).toBeNull()
  })

  it('merging two copies of a mock keeps the larger time per question', () => {
    const a = prog([], { mocks: [{ ...mock, timeOn: { '2016-gs-001': 10_000 } }] })
    const b = prog([], { mocks: [{ ...mock, timeOn: { '2016-gs-001': 30_000, '2016-gs-002': 5_000 } }] })
    expect(mergeProgress(a, b).mocks[0].timeOn).toEqual({ '2016-gs-001': 30_000, '2016-gs-002': 5_000 })
  })
})

describe('CSAT revision with a fresh problem', () => {
  const due = ['2016-csat-001', '2016-csat-003', '2016-csat-004', '2016-gs-001'].map((id) => bank.byId.get(id)!)
  const seen = prog([att('2016-csat-001', 1, 'b'), att('2016-csat-003', 2, 'b'), att('2016-csat-004', 3, 'b'), att('2016-gs-001', 4, 'b')])

  it('swaps a maths question for an unseen one of the same topic', () => {
    const { list, twins } = withTwins(due, bank, seen, new Set())
    expect(list.map((x) => x.id)).toEqual(['2016-csat-002', '2016-csat-003', '2016-csat-004', '2016-gs-001'])
    expect(twins).toEqual({ '2016-csat-002': '2016-csat-001' })
  })

  it('leaves passages, GS, and topics with nothing new alone; never uses papers kept for mocks', () => {
    const allSeen = prog([...seen.attempts, att('2016-csat-002', 5, 'a')])
    // 2025-csat-005 is the only unseen percent question, but that paper is kept for mocks
    const { list, twins } = withTwins(due, bank, allSeen, new Set(['2025-csat']))
    expect(list).toEqual(due)
    expect(twins).toEqual({})
    // once the paper is no longer held back, it can be used
    expect(withTwins(due, bank, allSeen, new Set()).twins).toEqual({ '2025-csat-005': '2016-csat-001' })
  })

  it('never picks a question that is already in the same set', () => {
    const { list, twins } = withTwins(due, bank, seen, new Set(), ['2016-csat-002'])
    expect(list.map((x) => x.id)).not.toContain('2016-csat-002')
    expect(twins).toEqual({ '2025-csat-005': '2016-csat-001' })
  })

  it('does not give two due questions the same twin', () => {
    const two = [q('2016-csat-001'), q('2017-csat-009')].map((x) => bank.byId.get(x.id) ?? x)
    const { twins } = withTwins(two, bank, seen, new Set())
    expect(new Set(Object.keys(twins)).size).toBe(Object.keys(twins).length)
    expect(Object.keys(twins)).toEqual(['2016-csat-002', '2025-csat-005'])
  })
})
