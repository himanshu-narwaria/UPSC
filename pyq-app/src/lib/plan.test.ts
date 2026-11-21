import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Attempt, Bank, MockSession, Progress } from '../types'
import { indexBank } from './bank'
import { daysSincePractised, FINAL_WEEKS_DAYS, newPerDay, nextMock } from './plan'
import { cleanProgress } from './progressData'
import { buildSection, gsCutoffShare, mockQuestions, mockTitle, sectionDurationMs, sectionMark, SECTIONS } from './sections'
import { countRound, drillPool } from './statements'
import { buildMission, reservedPapers } from './today'
import { dayNumber } from './srs'

// Second November 2026 review, section B items 9-11, on the real question bank.

const bank = indexBank(JSON.parse(readFileSync('public/data/bank.json', 'utf8')) as Bank)
const empty = (): Progress => ({ version: 1, attempts: [], q: {}, mocks: [], settings: {} })
const DAY = 86_400_000
const T0 = Date.UTC(2026, 10, 21, 6)
const today = dayNumber(T0)
const answer = (qid: string, t: number, correct = true, extra: Partial<Attempt> = {}): Attempt => ({
  qid,
  t,
  choice: 'a',
  correct,
  confidence: 'sure',
  mode: 'practice',
  ...extra,
})

describe('timed tests', () => {
  const reserved = reservedPapers(bank, empty())

  it('build every kind at its size, from untried questions outside the papers kept for mocks', () => {
    for (const plan of SECTIONS) {
      const qs = buildSection(bank, empty(), plan.kind, reserved, 7)
      expect(qs.length, plan.kind).toBeGreaterThanOrEqual(plan.kind === 'csat-block' ? 6 : plan.size)
      expect(qs.length, plan.kind).toBeLessThanOrEqual(plan.size + 6)
      expect(qs.every((q) => q.paper === plan.paper && !reserved.has(`${q.year}-${q.paper}`))).toBe(true)
      expect(new Set(qs.map((q) => q.id)).size).toBe(qs.length)
    }
  })

  it('keep comprehension passages whole', () => {
    const qs = buildSection(bank, empty(), 'csat-rc', reserved, 3)
    const byPassage = new Map<string, number>()
    for (const q of qs) byPassage.set(q.passageId!, (byPassage.get(q.passageId!) ?? 0) + 1)
    for (const [pid, n] of byPassage) expect(n).toBe(bank.questions.filter((q) => q.passageId === pid).length)
  })

  it('maths and reasoning tests use only standalone questions of their kind', () => {
    const maths = buildSection(bank, empty(), 'csat-maths', reserved, 3)
    expect(maths.every((q) => ['numeracy', 'data-interpretation'].includes(q.subject) && !q.passageId)).toBe(true)
    const reasoning = buildSection(bank, empty(), 'csat-reasoning', reserved, 3)
    expect(reasoning.every((q) => ['reasoning', 'decision-making'].includes(q.subject) && !q.passageId)).toBe(true)
  })

  it('a GS test spreads its 25 questions over subjects in the recent papers’ shares', () => {
    const qs = buildSection(bank, empty(), 'gs-mixed', reserved, 11)
    expect(qs).toHaveLength(25)
    expect(new Set(qs.map((q) => q.subject)).size).toBeGreaterThanOrEqual(8)
  })

  it('takes untried questions first', () => {
    const maths = bank.questions.filter((q) => q.paper === 'csat' && q.subject === 'numeracy' && !q.passageId && !reserved.has(`${q.year}-csat`))
    const p = empty()
    p.attempts = maths.slice(0, maths.length - 30).map((q, i) => answer(q.id, T0 - DAY + i))
    const qs = buildSection(bank, p, 'csat-maths', reserved, 5)
    const tried = new Set(p.attempts.map((a) => a.qid))
    expect(qs.filter((q) => tried.has(q.id))).toHaveLength(0)
  })

  it('are timed at the exam’s pace and measured against a scaled mark', () => {
    const csat = buildSection(bank, empty(), 'csat-maths', reserved, 1)
    expect(sectionDurationMs(csat, 'csat')).toBe(30 * 60_000)
    const gs = buildSection(bank, empty(), 'gs-mixed', reserved, 1)
    expect(sectionDurationMs(gs, 'gs')).toBe(30 * 60_000)
    expect(sectionMark('csat', 50)).toBeCloseTo(16.5, 5)
    expect(gsCutoffShare()).toBeGreaterThan(0.4)
    expect(gsCutoffShare()).toBeLessThan(0.5)
  })

  it('a test keeps its own questions and title, and survives a backup', () => {
    const qs = buildSection(bank, empty(), 'csat-block', reserved, 1)
    const m: MockSession = { id: 't1', paperKey: 'section-csat', ids: qs.map((q) => q.id), section: 'csat-block', title: 'CSAT daily block', startedAt: T0, durationMs: 1, answers: {}, confidence: {}, review: {}, cursor: 0 }
    expect(mockQuestions(bank, m).map((q) => q.id)).toEqual(m.ids)
    expect(mockTitle(bank, m)).toBe('CSAT daily block')
    const back = cleanProgress({ version: 1, attempts: [], q: {}, mocks: [m] })!.mocks[0]
    expect(back).toMatchObject({ ids: m.ids, section: 'csat-block', title: 'CSAT daily block' })
    // and sitting one does not count as sitting a paper kept for mocks
    const p = { ...empty(), mocks: [{ ...m, submittedAt: T0 }] }
    expect(reservedPapers(bank, p).size).toBe(reserved.size)
  })
})

describe('how many papers to keep for mocks', () => {
  it('follows the setting, and the old on/off setting still works', () => {
    expect(reservedPapers(bank, empty()).size).toBe(6)
    expect(reservedPapers(bank, { ...empty(), settings: { reserveYears: 5 } }).size).toBe(10)
    expect(reservedPapers(bank, { ...empty(), settings: { reserveYears: 0 } }).size).toBe(0)
    expect(reservedPapers(bank, { ...empty(), settings: { reserveNewest: false } }).size).toBe(0)
    expect(cleanProgress({ version: 1, attempts: [], q: {}, mocks: [], settings: { reserveYears: 99 } })!.settings!.reserveYears).toBe(6)
  })
})

describe('the plan', () => {
  it('knows when CSAT was last practised', () => {
    const p = { ...empty(), attempts: [answer('2018-csat-001', T0 - 5 * DAY), answer('2018-gs-001', T0)] }
    expect(daysSincePractised(p, 'csat', today)).toBe(5)
    expect(daysSincePractised(p, 'gs', today)).toBe(0)
    expect(daysSincePractised(empty(), 'csat', today)).toBeNull()
  })

  it('measures the pace of new questions, not revision or mocks', () => {
    const attempts = [
      ...Array.from({ length: 28 }, (_, i) => answer(`2018-gs-${String(i + 1).padStart(3, '0')}`, T0 - (i % 14) * DAY)),
      answer('2018-gs-001', T0, false, { mode: 'revision' }),
      answer('2019-gs-001', T0, true, { mode: 'mock' }),
    ]
    expect(newPerDay({ ...empty(), attempts }, today)).toBe(2)
  })

  it('suggests the oldest paper kept for mocks first, once there is enough practice', () => {
    expect(nextMock(bank, empty(), 'gs', null, today)).toMatchObject({ dueIn: null, paper: { year: 2024 } })
    const practised = { ...empty(), attempts: bank.questions.slice(0, 160).map((q, i) => answer(q.id, T0 - DAY + i)) }
    expect(nextMock(bank, practised, 'gs', null, today)).toMatchObject({ dueIn: 0, every: 14, paper: { year: 2024 } })
  })

  it('spaces mocks to fit the papers left before the exam', () => {
    const sat: MockSession = { id: 'm', paperKey: '2024-gs', startedAt: T0 - 5 * DAY, durationMs: 1, answers: {}, confidence: {}, review: {}, cursor: 0, submittedAt: T0 - 5 * DAY }
    const p = { ...empty(), mocks: [sat] }
    // 10 GS papers not sat, 120 days left: one every 11 days, the last one 5 days ago
    const m = nextMock(bank, p, 'gs', 120, today)
    expect(m).toMatchObject({ every: 11, since: 5, dueIn: 6, paper: { year: 2025 } })
    // far from the exam, never more than 3 weeks apart; close to it, never less than a week
    expect(nextMock(bank, p, 'gs', 900, today).every).toBe(21)
    expect(nextMock(bank, p, 'gs', 20, today).every).toBe(7)
  })
})

describe("today's set", () => {
  const started = () => {
    // a few answers in many topics, so mixing has topics to draw on
    const p = empty()
    const seen = new Set<string>()
    for (const q of bank.questions) {
      if (q.paper !== 'gs' || q.year > 2020 || seen.has(q.topic)) continue
      seen.add(q.topic)
      p.attempts.push(answer(q.id, T0 - 3 * DAY + p.attempts.length))
    }
    return p
  }

  it('takes two thirds of the new questions from one topic and mixes in the rest', () => {
    const m = buildMission(bank, started(), 'gs', 20, today)
    const fromFocus = m.fresh.filter((q) => q.subject === m.focus!.subject && q.topic === m.focus!.topic).length
    expect(m.fresh).toHaveLength(20)
    expect(fromFocus).toBe(14)
    expect(m.mixed).toBe(6)
    expect(new Set(m.fresh.map((q) => q.topic)).size).toBeGreaterThanOrEqual(5)
  })

  it('in the final weeks, brings no new questions: revision, then past mistakes, confident ones first', () => {
    const p = empty()
    p.attempts = [
      answer('2018-gs-001', T0 - 9 * DAY, false, { confidence: 'fair' }),
      answer('2016-gs-002', T0 - 9 * DAY, false, { confidence: 'sure' }),
      answer('2019-gs-003', T0 - 9 * DAY, false, { confidence: 'fair' }),
    ]
    const m = buildMission(bank, p, 'gs', 20, today, undefined, true)
    expect(m.final).toBe(true)
    expect(m.fresh).toHaveLength(0)
    expect(m.sweep.map((q) => q.id)).toEqual(['2016-gs-002', '2019-gs-003', '2018-gs-001'])
    expect(FINAL_WEEKS_DAYS).toBe(21)
  })
})

describe('"how many are correct?" practice', () => {
  it('puts three plain statements from different questions together, and knows the count', () => {
    const pool = drillPool(bank.questions, new Set())
    let seed = 5
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
    const round = countRound(pool, 10, rand)
    expect(round).toHaveLength(10)
    for (const c of round) {
      expect(c.cards).toHaveLength(3)
      expect(new Set(c.cards.map((x) => x.q.id)).size).toBe(3)
      expect(new Set(c.cards.map((x) => x.q.subject)).size).toBe(1)
      expect(c.answer).toBe(c.cards.filter((x) => x.item.truth).length)
      expect(c.cards.every((x) => x.q.statements!.polarity === 'positive' && x.q.statements!.kind === 'statements')).toBe(true)
      // every statement stands on its own: no "It is…" pointing back at a question that is not shown
      expect(c.cards.every((x) => !/^(it|this|they|these)\b/i.test(x.item.text.trim()))).toBe(true)
    }
    expect(new Set(round.flatMap((c) => c.cards.map((x) => x.id))).size).toBe(30)
  })
})
