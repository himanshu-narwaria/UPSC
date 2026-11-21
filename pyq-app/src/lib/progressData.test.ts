import { describe, expect, it } from 'vitest'
import type { Attempt, MockSession, Progress } from '../types'
import { cleanProgress, countNew, emptyProgress, mergeProgress } from './progressData'

const att = (qid: string, t: number, extra: Partial<Attempt> = {}): Attempt => ({
  qid,
  t,
  choice: 'a',
  correct: true,
  confidence: 'sure',
  mode: 'practice',
  ...extra,
})
const mock = (id: string, extra: Partial<MockSession> = {}): MockSession => ({
  id,
  paperKey: '2024-gs',
  startedAt: 1000,
  durationMs: 7_200_000,
  answers: {},
  confidence: {},
  review: {},
  cursor: 0,
  ...extra,
})
const prog = (p: Partial<Progress>): Progress => ({ ...emptyProgress(), ...p })

describe('cleanProgress', () => {
  it('rejects things that are not progress files', () => {
    expect(cleanProgress(null)).toBeNull()
    expect(cleanProgress({})).toBeNull()
    expect(cleanProgress({ version: 2, attempts: [], q: {} })).toBeNull()
    expect(cleanProgress([1, 2])).toBeNull()
  })

  it('drops damaged records one by one instead of crashing later', () => {
    const report = { dropped: 0 }
    const p = cleanProgress(
      {
        version: 1,
        attempts: [att('x', 2), null, { qid: 'y' }, att('z', 1)],
        q: { ok: { bookmarked: true, u: 5 }, bad: null, alsoBad: 'yes' },
        mocks: [mock('m1'), { id: 'm2' }, null],
        settings: { dailyGoal: 'lots', examDate: 'soon', recall: true },
      },
      report,
    )!
    expect(p.attempts.map((a) => a.qid)).toEqual(['z', 'x'])
    expect(Object.keys(p.q)).toEqual(['ok'])
    expect(p.mocks.map((m) => m.id)).toEqual(['m1'])
    expect(p.settings).toEqual({ recall: true })
    expect(report.dropped).toBe(6)
  })

  it('repairs a mock with no answers instead of letting it crash the mocks page', () => {
    const p = cleanProgress({ version: 1, attempts: [], q: {}, mocks: [{ id: 'm', paperKey: '2024-gs', startedAt: 5 }] })!
    expect(p.mocks[0].answers).toEqual({})
    expect(p.mocks[0].review).toEqual({})
  })

  it('keeps only valid letters and confidences', () => {
    const p = cleanProgress({
      version: 1,
      attempts: [att('q', 1, { choice: 'e' as never, confidence: 'certain' as never, mode: 'cheat' as never })],
      q: {},
      mocks: [mock('m', { answers: { a: 'b', b: 'z' } as never })],
    })!
    expect(p.attempts[0]).toMatchObject({ choice: null, confidence: null, mode: 'practice' })
    expect(p.mocks[0].answers).toEqual({ a: 'b' })
  })
})

describe('mergeProgress', () => {
  it('keeps answers from both tabs (the two-tab data loss)', () => {
    const tabA = prog({ attempts: [att('q1', 10), att('q2', 11), att('q3', 12)], savedAt: 12 })
    const tabB = prog({ attempts: [], settings: { dailyGoal: 30 }, settingsAt: 13, savedAt: 13 })
    const m = mergeProgress(tabB, tabA)
    expect(m.attempts.map((a) => a.qid)).toEqual(['q1', 'q2', 'q3'])
    expect(m.settings?.dailyGoal).toBe(30)
  })

  it('does not double-count an answer present in both copies', () => {
    const a = prog({ attempts: [att('q1', 10), att('q2', 20)] })
    const b = prog({ attempts: [att('q1', 10), att('q3', 30)] })
    expect(mergeProgress(a, b).attempts).toHaveLength(3)
  })

  it('keeps the newer version of each question record, including a removal', () => {
    const a = prog({ q: { x: { bookmarked: true, u: 100 }, y: { note: 'old', u: 50 } } })
    const b = prog({ q: { x: { u: 200 }, y: { note: 'new', u: 60 } } })
    const m = mergeProgress(a, b)
    expect(m.q.x.bookmarked).toBeUndefined()
    expect(m.q.y.note).toBe('new')
  })

  it('does not bring back a deleted mock or its answers', () => {
    const a = prog({ mocks: [mock('m1'), mock('m2')], attempts: [att('q', 1, { mockId: 'm1', mode: 'mock' })] })
    const b = prog({ mocks: [mock('m2')], deletedMocks: ['m1'] })
    const m = mergeProgress(a, b)
    expect(m.mocks.map((x) => x.id)).toEqual(['m2'])
    expect(m.attempts).toHaveLength(0)
  })

  it('prefers the submitted copy of a mock, then the one with more work', () => {
    const running = mock('m', { answers: { a: 'a', b: 'b' } })
    const submitted = mock('m', { answers: { a: 'a' }, submittedAt: 99 })
    expect(mergeProgress(prog({ mocks: [running] }), prog({ mocks: [submitted] })).mocks[0].submittedAt).toBe(99)
    const more = mock('m', { answers: { a: 'a', b: 'b', c: 'c' } })
    expect(Object.keys(mergeProgress(prog({ mocks: [running] }), prog({ mocks: [more] })).mocks[0].answers)).toHaveLength(3)
  })

  it('lets a reset or a replacing import win over an older tab', () => {
    const old = prog({ attempts: [att('q1', 10)], epoch: undefined })
    const reset = prog({ attempts: [], epoch: 500 })
    expect(mergeProgress(old, reset).attempts).toHaveLength(0)
    expect(mergeProgress(reset, old).attempts).toHaveLength(0)
  })

  it('merges across epochs when asked to (import and merge)', () => {
    const here = prog({ attempts: [att('q1', 10)], epoch: 1 })
    const file = prog({ attempts: [att('q2', 20)], epoch: 2 })
    expect(mergeProgress(here, file, { ignoreEpoch: true }).attempts).toHaveLength(2)
  })

  it('takes the newer settings', () => {
    const a = prog({ settings: { dailyGoal: 10 }, settingsAt: 5 })
    const b = prog({ settings: { dailyGoal: 50 }, settingsAt: 9 })
    expect(mergeProgress(a, b).settings?.dailyGoal).toBe(50)
    expect(mergeProgress(b, a).settings?.dailyGoal).toBe(50)
  })

  it('counts what an import would add', () => {
    const here = prog({ attempts: [att('q1', 10)], mocks: [mock('m1')] })
    const file = prog({ attempts: [att('q1', 10), att('q2', 20)], mocks: [mock('m1'), mock('m2')] })
    expect(countNew(here, file)).toEqual({ attempts: 1, mocks: 1 })
  })
})
