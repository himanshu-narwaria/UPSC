import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bank, Choice, Progress, Question } from '../types'

// The store itself, run as several "tabs" (fresh module instances) over shared stand-ins for
// localStorage and IndexedDB. Each test here is a bug found in the second November 2026 review.

const shared = vi.hoisted(() => ({ idb: new Map<string, unknown>(), ls: new Map<string, string>() }))
vi.mock('idb-keyval', () => ({
  get: async (k: string) => structuredClone(shared.idb.get(k)),
  set: async (k: string, v: unknown) => void shared.idb.set(k, structuredClone(v)),
  del: async (k: string) => void shared.idb.delete(k),
}))
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => shared.ls.get(k) ?? null,
    setItem: (k: string, v: string) => void shared.ls.set(k, String(v)),
    removeItem: (k: string) => void shared.ls.delete(k),
  },
})

type Store = typeof import('./store')
async function openTab(): Promise<Store> {
  vi.resetModules()
  const m = (await import('./store')) as Store
  await m.loadProgress()
  return m
}
const saved = (): Progress => JSON.parse(shared.ls.get('pyq-progress-v1')!)

const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8')) as Bank
const scorable = (q: Question) => !!q.answer && q.answerStatus !== 'dropped' && q.answerStatus !== 'missing'
const gs = bank.questions.filter((q) => q.paper === 'gs' && q.year === 2018 && scorable(q) && !q.alsoAccepted)
const csat = bank.questions.filter((q) => q.paper === 'csat' && q.year === 2018 && scorable(q) && !q.alsoAccepted)
const wrongOf = (q: Question) => (['a', 'b', 'c', 'd'] as const).find((c) => c !== q.answer)!
const rightOf = (q: Question) => q.answer as Choice
const DAY = 86_400_000

let now = Date.UTC(2026, 10, 21, 10)
beforeEach(() => {
  shared.idb.clear()
  shared.ls.clear()
  now = Date.UTC(2026, 10, 21, 10)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now)
})
afterEach(() => vi.useRealTimers())
const later = (ms: number) => vi.setSystemTime((now += ms))

describe('Undo after an import or reset', () => {
  const file = (): Progress => ({
    version: 1,
    attempts: [{ qid: gs[9].id, t: now - 5 * DAY, choice: 'a', correct: false, confidence: 'sure', mode: 'practice' }],
    q: {},
    mocks: [],
    savedAt: now - 5 * DAY,
    settings: {},
  })

  it('works straight after an import', async () => {
    const A = await openTab()
    A.actions.answer(gs[0], rightOf(gs[0]), 'sure', 'practice')
    later(1000)
    await A.actions.importProgress(file(), 'merge')
    expect(A.getProgress().attempts).toHaveLength(2)
    expect(await A.undoInfo()).toMatchObject({ kind: 'import' })
    expect(await A.actions.undoImport()).toBe(true)
    expect(A.getProgress().attempts.map((a) => a.qid)).toEqual([gs[0].id])
  })

  it('lapses once anything new is answered, so it can never wipe later work', async () => {
    const A = await openTab()
    await A.actions.importProgress(file(), 'merge')
    later(60_000)
    A.actions.answer(gs[1], rightOf(gs[1]), 'sure', 'practice')
    expect(await A.undoInfo()).toBeNull()
    expect(await A.actions.undoImport()).toBe(false)
    expect(A.getProgress().attempts).toHaveLength(2)
  })

  it('lapses when another tab answers', async () => {
    const A = await openTab()
    const B = await openTab()
    await A.actions.importProgress(file(), 'merge')
    later(60_000)
    B.actions.answer(gs[1], rightOf(gs[1]), 'sure', 'practice')
    expect(await A.actions.undoImport()).toBe(false)
    expect(saved().attempts.some((a) => a.qid === gs[1].id)).toBe(true)
  })

  it('lapses after a day', async () => {
    const A = await openTab()
    await A.actions.resetAll()
    expect(await A.undoInfo()).toMatchObject({ kind: 'reset' })
    later(DAY + 1000)
    expect(await A.undoInfo()).toBeNull()
  })

  it('ignores an undo copy saved by the older version (no date)', async () => {
    shared.idb.set('pyq-progress-before-import', { version: 1, attempts: [], q: {}, mocks: [] })
    const A = await openTab()
    expect(await A.undoInfo()).toBeNull()
    expect(shared.idb.has('pyq-progress-before-import')).toBe(false)
  })
})

describe('two open tabs', () => {
  it('a reason cleared in one tab stays cleared', async () => {
    const A = await openTab()
    const B = await openTab()
    const q = gs[0]
    A.actions.answer(q, wrongOf(q), 'sure', 'practice')
    A.actions.tagMistake(q.id, 'misread')
    B.actions.toggleBookmark(gs[5].id)
    later(1000)
    A.actions.tagMistake(q.id, null)
    later(1000)
    B.actions.toggleBookmark(gs[6].id)
    A.actions.toggleBookmark(gs[7].id)
    expect(saved().attempts.find((a) => a.qid === q.id)!.why).toBeUndefined()
    expect(B.getProgress().attempts.find((a) => a.qid === q.id)!.why).toBeUndefined()
  })

  it('a reason changed in one tab is the one kept', async () => {
    const A = await openTab()
    const B = await openTab()
    const q = gs[0]
    A.actions.answer(q, wrongOf(q), 'sure', 'practice')
    A.actions.tagMistake(q.id, 'misread')
    B.actions.toggleBookmark(gs[5].id)
    later(1000)
    A.actions.tagMistake(q.id, 'confused')
    later(1000)
    B.actions.toggleBookmark(gs[6].id)
    expect(saved().attempts.find((a) => a.qid === q.id)!.why).toBe('confused')
  })

  it('a mock answer cleared in one tab is not brought back by the other', async () => {
    const A = await openTab()
    const m = A.actions.startMock('2018-gs')
    A.actions.updateMock(m.id, (x) => ({ ...x, answers: { [gs[0].id]: 'a', [gs[1].id]: 'b' } }))
    const B = await openTab()
    later(1000)
    A.actions.updateMock(m.id, (x) => ({ ...x, answers: { [gs[0].id]: 'a' } }))
    later(1000)
    B.actions.updateMock(m.id, (x) => ({ ...x, timeOn: { ...(x.timeOn ?? {}), [gs[2].id]: 5000 } }))
    const mock = saved().mocks[0]
    expect(mock.answers).toEqual({ [gs[0].id]: 'a' })
    expect(mock.timeOn?.[gs[2].id]).toBe(5000)
  })
})

describe('a mock that ran out of time while closed', () => {
  it('does not overwrite answers given after it ended', async () => {
    const A = await openTab()
    const q = gs[0]
    const m = A.actions.startMock('2018-gs')
    A.actions.updateMock(m.id, (x) => ({ ...x, answers: { [q.id]: wrongOf(q) } }))
    later(3 * 3600_000) // the mock's two hours are long over
    A.actions.answer(q, rightOf(q), 'sure', 'practice')
    const srsAfterPractice = A.getProgress().q[q.id]?.srs
    later(1000)
    A.actions.submitMock(m.id, bank.questions.filter((x) => x.year === 2018 && x.paper === 'gs'))
    const p = A.getProgress()
    const ts = p.attempts.map((a) => a.t)
    expect(ts).toEqual([...ts].sort((x, y) => x - y))
    expect(A.statusOf(p, q.id)).toBe('correct')
    expect(A.getProgress().q[q.id]?.srs).toEqual(srsAfterPractice)
    // and the same after a reload
    const B = await openTab()
    expect(B.statusOf(B.getProgress(), q.id)).toBe('correct')
  })
})

describe('CSAT revision with a fresh problem', () => {
  const [orig, twin, twin2] = csat

  it('a right answer moves the original up; the fresh problem gets no revision entry of its own', async () => {
    const A = await openTab()
    A.actions.answer(orig, wrongOf(orig), 'fair', 'practice')
    expect(A.statusOf(A.getProgress(), orig.id)).toBe('wrong')
    later(DAY + 1000)
    A.actions.answerTwin(twin, orig, rightOf(twin), 'sure')
    const p = A.getProgress()
    expect(p.q[orig.id]?.srs?.box).toBe(1)
    expect(p.q[twin.id]?.srs).toBeUndefined()
    expect(p.attempts.at(-1)).toMatchObject({ qid: twin.id, forQid: orig.id, correct: true })
    // cleared through the fresh problem: no longer one of "my mistakes"
    expect(A.statusOf(p, orig.id)).toBe('correct')
    expect(A.summarize(p).get(orig.id)?.firstCorrect).toBe(false)
  })

  it('a wrong answer keeps the original due and adds nothing else to revision', async () => {
    const A = await openTab()
    A.actions.answer(orig, wrongOf(orig), 'fair', 'practice')
    later(DAY + 1000)
    A.actions.answerTwin(twin2, orig, wrongOf(twin2), 'sure')
    const p = A.getProgress()
    expect(p.q[orig.id]?.srs?.box).toBe(0)
    expect(p.q[twin2.id]?.srs).toBeUndefined()
    expect(A.statusOf(p, orig.id)).toBe('wrong')
  })
})

describe('skips', () => {
  it('are kept as decisions without changing accuracy or revision', async () => {
    const A = await openTab()
    A.actions.skip(gs[0], 'practice')
    const p = A.getProgress()
    expect(p.attempts).toHaveLength(1)
    expect(A.summarize(p).has(gs[0].id)).toBe(false)
    expect(p.q[gs[0].id]).toBeUndefined()
  })
})
