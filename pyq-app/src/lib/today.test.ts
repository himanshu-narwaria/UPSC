import { describe, expect, it } from 'vitest'
import type { Attempt, Bank, Choice, Progress, Question } from '../types'
import { indexBank } from './bank'
import { dayNumber } from './srs'
import { buildMission, daysUntil, quickSet, streak } from './today'

const DAY = 86_400_000
const noon = (daysAgo: number) => {
  const d = new Date()
  d.setHours(12, 0, 0, 0)
  return d.getTime() - daysAgo * DAY
}

function q(id: string, subject: string, topic: string, year = 2024, extra: Partial<Question> = {}): Question {
  return {
    id,
    year,
    paper: 'gs',
    number: Number(id.replace(/\D/g, '')) || 1,
    page: 1,
    passageId: null,
    stem: 's',
    options: { a: 'a', b: 'b', c: 'c', d: 'd' },
    answer: 'a',
    answerStatus: 'official',
    subject,
    topic,
    format: 'direct',
    ...extra,
  }
}

function bankOf(questions: Question[]) {
  const bank: Bank = {
    builtAt: '',
    taxonomy: {
      subjects: [
        { id: 'polity', name: 'Polity', short: 'Polity', paper: 'gs', topics: [{ id: 'hot', name: 'Hot' }, { id: 'cold', name: 'Cold' }, { id: 'mid', name: 'Mid' }] },
      ],
      formats: [{ id: 'direct', name: 'Direct', short: 'Direct' }],
    },
    papers: [],
    passages: {},
    questions,
  }
  return indexBank(bank)
}

const attempt = (qid: string, t: number, correct = true, choice: Choice = 'a'): Attempt => ({
  qid,
  t,
  choice,
  correct,
  confidence: 'sure',
  mode: 'practice',
})
const progressOf = (attempts: Attempt[], qmap: Progress['q'] = {}): Progress => ({ version: 1, attempts, q: qmap, mocks: [] })

describe('streak', () => {
  it('is zero with no answers', () => {
    expect(streak(progressOf([]))).toMatchObject({ current: 0, best: 0, today: 0, atRisk: false })
  })
  it('counts consecutive days ending today', () => {
    const p = progressOf([attempt('a', noon(2)), attempt('b', noon(1)), attempt('c', noon(0)), attempt('d', noon(0))])
    expect(streak(p)).toMatchObject({ current: 3, best: 3, today: 2, atRisk: false })
  })
  it('keeps yesterday’s streak alive but flags it until you practise today', () => {
    const p = progressOf([attempt('a', noon(3)), attempt('b', noon(2)), attempt('c', noon(1))])
    expect(streak(p)).toMatchObject({ current: 3, today: 0, atRisk: true })
  })
  it('resets after a missed day and remembers the best run', () => {
    const p = progressOf([attempt('a', noon(9)), attempt('b', noon(8)), attempt('c', noon(7)), attempt('d', noon(6)), attempt('e', noon(0))])
    expect(streak(p)).toMatchObject({ current: 1, best: 4 })
  })
})

describe('daysUntil', () => {
  it('counts whole days to the exam and rejects bad input', () => {
    const now = new Date(2026, 10, 21, 23, 30)
    expect(daysUntil('2026-11-21', now)).toBe(0)
    expect(daysUntil('2026-12-06', now)).toBe(15)
    expect(daysUntil('2026-11-20', now)).toBe(-1)
    expect(daysUntil(undefined, now)).toBeNull()
    expect(daysUntil('soon', now)).toBeNull()
  })
})

describe("today's set", () => {
  // "hot" is asked far more than "cold", so it should be chosen first
  const questions = [
    ...Array.from({ length: 12 }, (_, i) => q(`h${i + 1}`, 'polity', 'hot', 2015 + (i % 10))),
    ...Array.from({ length: 4 }, (_, i) => q(`m${i + 1}`, 'polity', 'mid')),
    ...Array.from({ length: 2 }, (_, i) => q(`c${i + 1}`, 'polity', 'cold')),
  ]
  const bank = bankOf(questions)

  it('ranks topics by how often they are asked', () => {
    expect(bank.topicCount('polity', 'hot')).toBe(12)
    expect(bank.heat('polity', 'hot')).toBeGreaterThan(bank.heat('polity', 'cold'))
  })

  it('picks new questions from the most-asked untouched topic, newest first', () => {
    const m = buildMission(bank, progressOf([]), 'gs', 10)
    expect(m.due).toHaveLength(0)
    expect(m.focus).toEqual({ subject: 'polity', topic: 'hot' })
    expect(m.fresh).toHaveLength(10)
    expect(m.fresh.every((x) => x.topic === 'hot')).toBe(true)
    expect(m.fresh[0].year).toBeGreaterThanOrEqual(m.fresh[9].year)
  })

  it('puts due revision first and never offers a question already attempted as new', () => {
    const today = dayNumber()
    const p = progressOf([attempt('h1', noon(2), false, 'b'), attempt('h2', noon(2))], { h1: { srs: { box: 0, due: today } } })
    const m = buildMission(bank, p, 'gs', 10)
    expect(m.due.map((x) => x.id)).toEqual(['h1'])
    expect(m.fresh).toHaveLength(9)
    expect(m.fresh.some((x) => x.id === 'h1' || x.id === 'h2')).toBe(false)
  })

  it('spills into the next topic when one runs out, and skips dropped questions', () => {
    const small = bankOf([
      q('h1', 'polity', 'hot'),
      q('h2', 'polity', 'hot'),
      q('h3', 'polity', 'hot', 2024, { answerStatus: 'dropped', answer: null }),
      q('m1', 'polity', 'mid'),
    ])
    const m = buildMission(small, progressOf([]), 'gs', 10)
    expect(m.fresh.map((x) => x.id).sort()).toEqual(['h1', 'h2', 'm1'])
  })

  it('returns an empty set when everything is done', () => {
    const p = progressOf(questions.map((x) => attempt(x.id, noon(1))))
    const m = buildMission(bank, p, 'gs', 10)
    expect(m.fresh).toHaveLength(0)
    expect(m.focus).toBeNull()
  })

  it('quick set prefers questions not yet tried', () => {
    const p = progressOf(questions.slice(0, 6).map((x) => attempt(x.id, noon(1))))
    const set = quickSet(questions, p, 10)
    expect(set).toHaveLength(10)
    expect(set.every((x) => !questions.slice(0, 6).includes(x))).toBe(true)
  })
})
