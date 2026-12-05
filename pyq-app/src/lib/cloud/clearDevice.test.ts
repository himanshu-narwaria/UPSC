import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Progress, Question } from '../../types'

// "Remove my progress from this device" on a shared computer (third review, 5 December 2026): the stores
// themselves, run as several "tabs" (fresh module instances) over shared stand-ins for localStorage and
// IndexedDB, the way store.test.ts does.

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

type Store = typeof import('../store')
type OptStore = typeof import('../optionStore')
async function openTab(): Promise<{ main: Store; opt: OptStore }> {
  vi.resetModules()
  const main = (await import('../store')) as Store
  const opt = (await import('../optionStore')) as OptStore
  await main.loadProgress()
  await opt.loadOptProgress()
  return { main, opt }
}
const saved = (): Progress => JSON.parse(shared.ls.get('pyq-progress-v1')!)
const savedOpt = () => JSON.parse(shared.ls.get('pyq-options-v1')!) as { attempts: { qid: string }[]; epoch?: number }
const q = (id: string) => ({ id, answer: 'a', paper: 'gs', year: 2018, number: 1, subject: 's', topic: 't' }) as unknown as Question

let now = Date.UTC(2026, 11, 5, 10)
beforeEach(() => {
  shared.idb.clear()
  shared.ls.clear()
  now = Date.UTC(2026, 11, 5, 10)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now)
})
afterEach(() => vi.useRealTimers())
const later = (ms: number) => vi.setSystemTime((now += ms))

describe('removing progress from a shared device', () => {
  it('a tab left open on the old progress does not bring it back with its next save', async () => {
    const A = await openTab()
    A.main.actions.answer(q('asha-1'), 'a', 'sure', 'practice')
    A.main.actions.answer(q('asha-2'), 'a', 'sure', 'practice')
    A.opt.optActions.answer('op-asha', 'a', true, 'sure')
    const B = await openTab() // the second tab: holds Asha's progress in memory
    expect(B.main.getProgress().attempts).toHaveLength(2)
    later(60_000)
    expect(await A.main.actions.clearDevice()).toBe(true)
    expect(await A.opt.optActions.clearDevice()).toBe(true)
    expect(saved().attempts).toEqual([])
    later(60_000)
    // the next person uses the tab that was already open, without reloading it
    B.main.actions.answer(q('bala-1'), 'a', 'sure', 'practice')
    B.opt.optActions.answer('op-bala', 'a', true, 'sure')
    expect(saved().attempts.map((a) => a.qid)).toEqual(['bala-1'])
    expect(B.main.getProgress().attempts.map((a) => a.qid)).toEqual(['bala-1'])
    expect(savedOpt().attempts.map((a) => a.qid)).toEqual(['op-bala'])
  })

  it('still wins when the device once had a later epoch from a fast clock', async () => {
    const A = await openTab()
    A.main.actions.answer(q('asha-1'), 'a', 'sure', 'practice')
    later(1000)
    await A.main.actions.resetAll() // epoch = now
    A.main.actions.answer(q('asha-2'), 'a', 'sure', 'practice')
    const B = await openTab()
    vi.setSystemTime((now -= 3_600_000)) // the clock is put back an hour
    await A.main.actions.clearDevice()
    B.main.actions.answer(q('bala-1'), 'a', 'sure', 'practice')
    expect(saved().attempts.map((a) => a.qid)).toEqual(['bala-1'])
  })

  it('removes the Undo copies, so the next person cannot undo their way to the last one’s progress', async () => {
    const A = await openTab()
    A.main.actions.answer(q('asha-1'), 'a', 'sure', 'practice')
    A.opt.optActions.answer('op-asha', 'a', true, 'sure')
    later(1000)
    await Promise.all([A.main.actions.resetAll(), A.opt.optActions.reset()]) // "Delete all my progress": kept for one Undo
    expect(shared.idb.has('pyq-progress-before-import')).toBe(true)
    expect(shared.idb.has('pyq-options-before-import')).toBe(true)
    await A.main.actions.clearDevice()
    await A.opt.optActions.clearDevice()
    expect(shared.idb.has('pyq-progress-before-import')).toBe(false)
    expect(shared.idb.has('pyq-options-before-import')).toBe(false)
    expect(await A.main.undoInfo()).toBeNull()
    expect(await A.main.actions.undoImport()).toBe(false)
    expect(saved().attempts).toEqual([])
  })

  it('leaves nothing behind in the second saved copy either', async () => {
    const A = await openTab()
    A.main.actions.answer(q('asha-1'), 'a', 'sure', 'practice')
    await A.main.actions.clearDevice()
    await A.opt.optActions.clearDevice()
    expect((shared.idb.get('pyq-progress-v1') as Progress).attempts).toEqual([])
    const C = await openTab() // the app opened afresh
    expect(C.main.getProgress().attempts).toEqual([])
    expect(C.main.getProgress().settings).toEqual({})
  })

  it('asks about the very latest copy, another tab’s last answer included, and touches nothing on "no"', async () => {
    const A = await openTab()
    const B = await openTab()
    A.main.actions.answer(q('sent'), 'a', 'sure', 'practice')
    later(1000)
    B.main.actions.answer(q('not-sent-yet'), 'a', 'sure', 'practice') // in the other tab, a moment before
    const seen: string[][] = []
    const ok = await A.main.actions.clearDevice((p) => {
      seen.push(p.attempts.map((a) => a.qid))
      return p.attempts.every((a) => a.qid === 'sent')
    })
    expect(ok).toBe(false)
    expect(seen).toEqual([['sent', 'not-sent-yet']])
    expect(saved().attempts.map((a) => a.qid)).toEqual(['sent', 'not-sent-yet'])
    expect(await A.opt.optActions.clearDevice(() => false)).toBe(false)
  })
})
