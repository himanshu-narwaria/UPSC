import { describe, expect, it } from 'vitest'
import type { Choice, Question } from '../types'
import { CSAT_QUALIFYING, fmtMarks, judge, netPerAttempt, scoreMock } from './scoring'
import { applyAnswer } from './store'
import { dayNumber, INTERVALS, nextSrs } from './srs'

function q(n: number, answer: Choice | null, extra: Partial<Question> = {}): Question {
  return {
    id: `t-${n}`,
    year: 2024,
    paper: 'gs',
    number: n,
    page: 1,
    passageId: null,
    stem: 'stem',
    options: { a: 'a', b: 'b', c: 'c', d: 'd' },
    answer,
    answerStatus: answer ? 'official' : 'missing',
    subject: 'polity',
    topic: 'parliament',
    format: 'direct',
    ...extra,
  }
}

describe('scoreMock', () => {
  it('scores GS at +2 / −2/3 and leaves blanks at zero', () => {
    const qs = [q(1, 'a'), q(2, 'b'), q(3, 'c'), q(4, 'd')]
    const s = scoreMock(qs, { 't-1': 'a', 't-2': 'b', 't-3': 'a' })
    expect(s.correct).toBe(2)
    expect(s.wrong).toBe(1)
    expect(s.blank).toBe(1)
    expect(s.score).toBeCloseTo(4 - 2 / 3, 10)
    expect(s.max).toBe(8)
  })

  it('reproduces a realistic full GS paper', () => {
    // 100 questions, 60 right, 25 wrong, 15 blank: 120 − 25 × 2/3 = 103.33
    const qs = Array.from({ length: 100 }, (_, i) => q(i + 1, 'a'))
    const answers: Record<string, Choice> = {}
    qs.forEach((x, i) => {
      if (i < 60) answers[x.id] = 'a'
      else if (i < 85) answers[x.id] = 'b'
    })
    const s = scoreMock(qs, answers)
    expect(s.score).toBeCloseTo(103.333, 2)
    expect(fmtMarks(s.score)).toBe('103.33')
    expect(s.max).toBe(200)
  })

  it('excludes dropped questions from score, max and counts', () => {
    const qs = [q(1, 'a'), q(2, 'b', { answerStatus: 'dropped' }), q(3, null)]
    const s = scoreMock(qs, { 't-1': 'a', 't-2': 'c', 't-3': 'a' })
    expect(s.dropped).toBe(2)
    expect(s.counted).toBe(1)
    expect(s.wrong).toBe(0)
    expect(s.score).toBe(2)
    expect(s.max).toBe(2)
  })

  it('does not penalise an answer to a dropped question even if it has a recorded answer', () => {
    const qs = [q(1, 'a', { answerStatus: 'dropped' })]
    expect(scoreMock(qs, { 't-1': 'b' }).score).toBe(0)
  })

  it('scores CSAT at +2.5 / −2.5/3 and applies the qualifying mark', () => {
    const qs = Array.from({ length: 80 }, (_, i) => q(i + 1, 'a', { paper: 'csat', subject: 'numeracy' }))
    const answers: Record<string, Choice> = {}
    // 27 right = 67.5; one wrong = −0.833 -> 66.67, qualifies
    qs.slice(0, 27).forEach((x) => (answers[x.id] = 'a'))
    answers[qs[27].id] = 'b'
    const s = scoreMock(qs, answers)
    expect(s.max).toBe(200)
    expect(s.score).toBeCloseTo(67.5 - 2.5 / 3, 10)
    expect(s.qualified).toBe(true)
    // two more wrong drop it below 66
    answers[qs[28].id] = 'b'
    answers[qs[29].id] = 'b'
    const s2 = scoreMock(qs, answers)
    expect(s2.score).toBeLessThan(CSAT_QUALIFYING)
    expect(s2.qualified).toBe(false)
  })

  it('accepts either answer when the official key allows two', () => {
    const qs = [q(1, 'c', { alsoAccepted: ['d'] }), q(2, 'c', { alsoAccepted: ['d'] }), q(3, 'c', { alsoAccepted: ['d'] })]
    const s = scoreMock(qs, { 't-1': 'c', 't-2': 'd', 't-3': 'a' })
    expect(s.correct).toBe(2)
    expect(s.wrong).toBe(1)
    expect(judge(qs[1], 'd')).toBe(true)
  })

  it('splits by subject and by confidence', () => {
    const qs = [q(1, 'a'), q(2, 'a', { subject: 'economy' }), q(3, 'a', { subject: 'economy' })]
    const s = scoreMock(qs, { 't-1': 'a', 't-2': 'b', 't-3': 'a' }, { 't-1': 'sure', 't-2': 'guess' })
    expect(s.bySubject.polity.score).toBe(2)
    expect(s.bySubject.economy.score).toBeCloseTo(2 - 2 / 3, 10)
    expect(s.byConfidence.sure.correct).toBe(1)
    expect(s.byConfidence.guess.wrong).toBe(1)
    expect(s.byConfidence.unmarked.correct).toBe(1)
  })
})

describe('judge and break-even', () => {
  it('returns null for blanks and unscorable questions', () => {
    expect(judge(q(1, 'a'), null)).toBeNull()
    expect(judge(q(1, null), 'a')).toBeNull()
    expect(judge(q(1, 'a', { answerStatus: 'dropped' }), 'a')).toBeNull()
    expect(judge(q(1, 'a'), 'a')).toBe(true)
    expect(judge(q(1, 'a'), 'b')).toBe(false)
  })
  it('breaks even at 25 percent accuracy', () => {
    expect(netPerAttempt(0.25, 2)).toBeCloseTo(0, 10)
    expect(netPerAttempt(0.5, 2)).toBeGreaterThan(0)
    expect(netPerAttempt(0.2, 2.5)).toBeLessThan(0)
  })
})

describe('revision schedule', () => {
  const today = 20000
  it('puts a wrong answer in the queue for tomorrow, and resets on a later miss', () => {
    expect(nextSrs({}, false, 'guess', today).srs).toEqual({ box: 0, due: today + 1 })
    expect(nextSrs({ srs: { box: 2, due: today } }, false, null, today).srs).toEqual({ box: 0, due: today + 1 })
  })
  it('marks a wrong "Sure" answer as a misconception to revise first', () => {
    expect(nextSrs({}, false, 'sure', today).srs).toEqual({ box: 0, due: today + 1, hot: true })
    expect(nextSrs({}, false, 'fair', today).srs?.hot).toBeUndefined()
    // getting it right on schedule clears the flag
    expect(nextSrs({ srs: { box: 0, due: today, hot: true } }, true, 'sure', today).srs?.hot).toBeUndefined()
  })
  it('gives a right but only "fairly sure" answer one check a week later', () => {
    expect(nextSrs({}, true, 'fair', today).srs).toEqual({ box: 2, due: today + 7 })
  })
  it('has a 60-day step before retiring', () => {
    expect(INTERVALS[INTERVALS.length - 1]).toBe(60)
    expect(nextSrs({ srs: { box: 3, due: today } }, true, 'sure', today).srs).toEqual({ box: 4, due: today + 60 })
    expect(nextSrs({ srs: { box: 4, due: today } }, true, 'sure', today)).toEqual({ srs: undefined, mastered: true })
  })
  it('queues a lucky guess but ignores a confident right answer outside the queue', () => {
    expect(nextSrs({}, true, 'guess', today).srs).toEqual({ box: 0, due: today + 1 })
    expect(nextSrs({}, true, 'sure', today).srs).toBeUndefined()
  })
  it('climbs one step per due recall and retires after the last step', () => {
    let state = { srs: { box: 0, due: today } }
    for (let i = 1; i < INTERVALS.length; i++) {
      const r = nextSrs(state, true, 'sure', state.srs.due)
      expect(r.srs).toEqual({ box: i, due: state.srs.due + INTERVALS[i] })
      state = { srs: r.srs! }
    }
    const last = nextSrs(state, true, 'fair', state.srs.due)
    expect(last.srs).toBeUndefined()
    expect(last.mastered).toBe(true)
  })
  it('does not advance when answered before it is due', () => {
    const s = { box: 1, due: today + 3 }
    expect(nextSrs({ srs: s }, true, 'sure', today).srs).toEqual(s)
  })
  it('uses the local calendar day', () => {
    const a = new Date(2026, 10, 21, 0, 5).getTime()
    const b = new Date(2026, 10, 21, 23, 55).getTime()
    expect(dayNumber(a)).toBe(dayNumber(b))
    expect(dayNumber(b) + 1).toBe(dayNumber(new Date(2026, 10, 22, 0, 1).getTime()))
  })
})

describe('applyAnswer', () => {
  it('logs the attempt and schedules a wrong answer', () => {
    const p0 = { version: 1 as const, attempts: [], q: {}, mocks: [] }
    const p1 = applyAnswer(p0, q(1, 'a'), 'b', 'sure', 'practice', 1000)
    expect(p1.attempts).toHaveLength(1)
    expect(p1.attempts[0].correct).toBe(false)
    expect(p1.q['t-1'].srs?.box).toBe(0)
    // a dropped question is logged but never scheduled
    const p2 = applyAnswer(p0, q(2, 'a', { answerStatus: 'dropped' }), 'b', null, 'practice', 1000)
    expect(p2.attempts[0].correct).toBeNull()
    expect(p2.q['t-2']).toBeUndefined()
  })
})
