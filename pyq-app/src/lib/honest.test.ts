import { describe, expect, it } from 'vitest'
import type { Attempt, Bank, Choice, Confidence, Mode, MockSession, Progress, Question } from '../types'
import { indexBank } from './bank'
import { dueQuestions } from './filters'
import { freshScore, seenBefore } from './seen'
import { confidenceStats, tallyBy } from './stats'
import { buildMission, quickSet, reservedPapers } from './today'

// Section 2 of the November 2026 review: the numbers must not flatter the student.

function q(id: string, year: number, topic = 'hot', paper: 'gs' | 'csat' = 'gs'): Question {
  return {
    id,
    year,
    paper,
    number: Number(id.split('-').pop()) || 1,
    page: 1,
    passageId: null,
    stem: 's',
    options: { a: 'a', b: 'b', c: 'c', d: 'd' },
    answer: 'a',
    answerStatus: 'official',
    subject: 'polity',
    topic,
    format: 'direct',
  }
}
const years = [2016, 2020, 2023, 2024, 2025, 2026]
const questions = years.flatMap((y) => Array.from({ length: 5 }, (_, i) => q(`${y}-gs-00${i + 1}`, y)))
const bank = indexBank({
  builtAt: '',
  taxonomy: {
    subjects: [{ id: 'polity', name: 'Polity', short: 'Polity', paper: 'gs', topics: [{ id: 'hot', name: 'Hot' }] }],
    formats: [{ id: 'direct', name: 'Direct', short: 'Direct' }],
  },
  papers: years.map((y) => ({ key: `${y}-gs`, year: y, paper: 'gs' as const, series: 'A', bookletCode: '', questionCount: 5, answerSources: [] })),
  passages: {},
  questions,
} as Bank)

const att = (qid: string, t: number, choice: Choice, confidence: Confidence | null = 'sure', mode: Mode = 'practice'): Attempt => ({
  qid,
  t,
  choice,
  correct: choice === 'a',
  confidence,
  mode,
})
const prog = (attempts: Attempt[], extra: Partial<Progress> = {}): Progress => ({ version: 1, attempts, q: {}, mocks: [], ...extra })

describe('first-try accuracy', () => {
  it('retrying a wrong question after the explanation does not make the topic look strong', () => {
    const p = prog([att('2016-gs-001', 1, 'b'), att('2016-gs-002', 2, 'b'), att('2016-gs-001', 3, 'a', 'sure'), att('2016-gs-002', 4, 'a', 'sure')])
    const t = tallyBy(bank.questions, p, () => 'all').get('all')!
    expect(t.attempted).toBe(2)
    expect(t.correct).toBe(0)
  })

  it('the guessing verdict counts only first answers, not revision', () => {
    const p = prog([
      att('2016-gs-001', 1, 'b', 'guess'),
      att('2016-gs-002', 2, 'b', 'guess'),
      att('2016-gs-003', 3, 'a', 'guess'),
      att('2016-gs-004', 4, 'b', 'guess'),
      // revision of answers already seen, all "right"
      att('2016-gs-001', 10, 'a', 'guess', 'revision'),
      att('2016-gs-002', 11, 'a', 'guess', 'revision'),
      att('2016-gs-004', 12, 'a', 'guess', 'revision'),
    ])
    const guess = confidenceStats(bank, p, 'gs').find((r) => r.level === 'guess')!
    expect(guess.attempts).toBe(4)
    expect(guess.correct).toBe(1)
  })
})

describe('papers kept for mocks', () => {
  it('holds back the three newest years until each is sat as a mock', () => {
    expect([...reservedPapers(bank, prog([]))].sort()).toEqual(['2024-gs', '2025-gs', '2026-gs'])
    const sat: MockSession = { id: 'm', paperKey: '2025-gs', startedAt: 1, durationMs: 1, answers: {}, confidence: {}, review: {}, cursor: 0, submittedAt: 2 }
    expect([...reservedPapers(bank, prog([], { mocks: [sat] }))].sort()).toEqual(['2024-gs', '2026-gs'])
    expect(reservedPapers(bank, prog([], { settings: { reserveNewest: false } })).size).toBe(0)
  })

  it("today's set and quick sets leave them out", () => {
    const m = buildMission(bank, prog([]), 'gs', 30)
    expect(m.fresh.length).toBe(15)
    expect(m.fresh.every((x) => x.year <= 2023)).toBe(true)
    const quick = quickSet(bank.questions, prog([]), 30, reservedPapers(bank, prog([])))
    expect(quick.every((x) => x.year <= 2023)).toBe(true)
  })
})

describe('mock score on questions that were new', () => {
  it('separates what was practised before the mock from what was new', () => {
    const mock: MockSession = {
      id: 'm',
      paperKey: '2024-gs',
      startedAt: 100,
      durationMs: 7_200_000,
      answers: { '2024-gs-001': 'a', '2024-gs-002': 'a', '2024-gs-003': 'a', '2024-gs-004': 'b' },
      confidence: {},
      review: {},
      cursor: 0,
      submittedAt: 200,
    }
    // two of the five were practised before the mock; the mock's own answers come later and do not count as "seen"
    const p = prog([att('2024-gs-001', 10, 'a'), att('2024-gs-002', 20, 'b'), att('2024-gs-003', 200, 'a', null, 'mock')])
    const paper = bank.byPaperKey.get('2024-gs')!
    expect([...seenBefore(paper, p, mock.startedAt)].sort()).toEqual(['2024-gs-001', '2024-gs-002'])
    const f = freshScore(paper, p, mock)
    expect(f).toMatchObject({ seen: 2, total: 5 })
    // new questions: 003 right (+2), 004 wrong (−2/3), 005 blank; max 6
    expect(f.max).toBe(6)
    expect(f.score).toBeCloseTo(2 - 2 / 3, 10)
    expect(f.per200).toBeCloseTo(((2 - 2 / 3) / 6) * 200, 10)
  })
})

describe('revision order', () => {
  it('puts confident mistakes first', () => {
    const today = 20000
    const p = prog([], {
      q: {
        '2016-gs-001': { srs: { box: 0, due: today - 3 } },
        '2016-gs-002': { srs: { box: 0, due: today, hot: true } },
        '2016-gs-003': { srs: { box: 1, due: today - 1 } },
      },
    })
    expect(dueQuestions(bank.questions, p, today).map((x) => x.id)).toEqual(['2016-gs-002', '2016-gs-001', '2016-gs-003'])
  })
})
