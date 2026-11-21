import { describe, expect, it } from 'vitest'
import type { Attempt, Bank, Progress, QState, Question } from '../types'
import { indexBank } from './bank'
import { dueQuestions } from './filters'
import { drillPool } from './statements'
import { answeredBeforeToday, buildMission } from './today'

// Second November 2026 review, section B: revision kept up, mocks kept fresh, the drill kept honest.

function q(id: string, year: number, extra: Partial<Question> = {}): Question {
  return {
    id,
    year,
    paper: 'gs',
    number: Number(id.split('-').pop()),
    page: 1,
    passageId: null,
    stem: 's',
    options: { a: 'a', b: 'b', c: 'c', d: 'd' },
    answer: 'a',
    answerStatus: 'official',
    subject: 'polity',
    topic: 'hot',
    format: 'direct',
    ...extra,
  }
}
const years = [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]
const questions = years.flatMap((y) => Array.from({ length: 40 }, (_, i) => q(`${y}-gs-${String(i + 1).padStart(3, '0')}`, y)))
const bank = indexBank({
  builtAt: '',
  taxonomy: {
    subjects: [{ id: 'polity', name: 'Polity', short: 'Polity', paper: 'gs', topics: [{ id: 'hot', name: 'Hot' }] }],
    formats: [{ id: 'direct', name: 'Direct', short: 'Direct' }],
  },
  papers: years.map((y) => ({ key: `${y}-gs`, year: y, paper: 'gs' as const, series: 'A', bookletCode: '', questionCount: 40, answerSources: [] })),
  passages: {},
  questions,
} as Bank)

const TODAY = 20_000
/** `n` questions from 2016–2023 due for revision, each one day late on the first step */
function withDue(n: number, srs: (i: number) => NonNullable<QState['srs']> = () => ({ box: 0, due: TODAY - 1 })): Progress {
  const pool = questions.filter((x) => x.year <= 2023).slice(0, n)
  const q: Record<string, QState> = {}
  const attempts: Attempt[] = []
  pool.forEach((x, i) => {
    q[x.id] = { srs: srs(i) }
    attempts.push({ qid: x.id, t: 1, choice: 'b', correct: false, confidence: 'fair', mode: 'practice' })
  })
  return { version: 1, attempts, q, mocks: [] }
}

describe("today's set", () => {
  it('with a little revision due, does it all and fills up with new questions', () => {
    const m = buildMission(bank, withDue(6), 'gs', 20, TODAY)
    expect(m.due).toHaveLength(6)
    expect(m.fresh).toHaveLength(14)
    expect(m.behindDays).toBe(0)
  })

  it('with revision piling up, slows new questions to 2 and says how far behind it is', () => {
    const m = buildMission(bank, withDue(90), 'gs', 20, TODAY)
    expect(m.due).toHaveLength(18)
    expect(m.fresh).toHaveLength(2)
    expect(m.backlog).toBe(90)
    expect(m.behindDays).toBe(Math.ceil(90 / 15))
  })

  it('at a goal of 30, gives revision up to 25 places before it counts as behind', () => {
    const m = buildMission(bank, withDue(40), 'gs', 30, TODAY)
    expect(m.due).toHaveLength(25)
    expect(m.fresh).toHaveLength(5)
    expect(m.behindDays).toBe(0)
  })

  it('when nothing new is left, the whole set goes to revision', () => {
    const p = withDue(40)
    // every unreserved question already answered
    for (const x of questions.filter((x) => x.year <= 2023 && !p.q[x.id])) {
      p.attempts.push({ qid: x.id, t: 1, choice: 'a', correct: true, confidence: 'sure', mode: 'practice' })
    }
    const m = buildMission(bank, p, 'gs', 20, TODAY)
    expect(m.fresh).toHaveLength(0)
    expect(m.due).toHaveLength(20)
  })
})

describe('revision order', () => {
  it('serves a fresh mistake before a long-step question that is a few days late', () => {
    // 0: a 21-day-step question 5 days late; 1: yesterday's mistake, due today; 2: a 1-day step 10 days late
    const steps: NonNullable<QState['srs']>[] = [
      { box: 3, due: TODAY - 5 },
      { box: 0, due: TODAY },
      { box: 0, due: TODAY - 10 },
    ]
    const p = withDue(3, (i) => steps[i])
    const ids = questions.filter((x) => x.year <= 2023).slice(0, 3).map((x) => x.id)
    expect(dueQuestions(bank.questions, p, TODAY).map((x) => x.id)).toEqual([ids[2], ids[1], ids[0]])
  })

  it('still puts confident mistakes first', () => {
    const steps: NonNullable<QState['srs']>[] = [
      { box: 0, due: TODAY - 10 },
      { box: 2, due: TODAY, hot: true },
    ]
    const p = withDue(2, (i) => steps[i])
    const ids = questions.filter((x) => x.year <= 2023).slice(0, 2).map((x) => x.id)
    expect(dueQuestions(bank.questions, p, TODAY)[0].id).toBe(ids[1])
  })
})

describe('statement drill', () => {
  const st = (id: string) =>
    q(id, 2018, {
      format: 'statements-code',
      statements: {
        kind: 'statements',
        polarity: 'positive',
        lead: 'Consider the following statements:',
        items: [
          { label: '1', text: 'x', truth: true, why: '' },
          { label: '2', text: 'y', truth: false, why: '' },
        ],
        source: 'both',
        implies: {},
      },
    })
  const qs = [st('2018-gs-101'), st('2018-gs-102'), st('2018-gs-103')]
  const day = (d: number) => Date.UTC(2026, 10, d, 12)

  it('only takes statements of questions answered before today', () => {
    const p: Progress = {
      version: 1,
      attempts: [
        { qid: '2018-gs-101', t: day(19), choice: 'a', correct: true, confidence: 'sure', mode: 'practice' },
        { qid: '2018-gs-102', t: day(21), choice: 'a', correct: true, confidence: 'sure', mode: 'practice' },
      ],
      q: {},
      mocks: [],
    }
    const today = Math.floor(day(21) / 86_400_000)
    const unlocked = answeredBeforeToday(p, today)
    expect([...unlocked]).toEqual(['2018-gs-101'])
    expect(drillPool(qs, new Set(), (id) => unlocked.has(id)).map((c) => c.id)).toEqual(['2018-gs-101#1', '2018-gs-101#2'])
    expect(drillPool(qs, new Set())).toHaveLength(6)
  })
})
