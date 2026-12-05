import { describe, expect, it } from 'vitest'
import type { Progress } from '../../types'
import { applyOptAnswer, emptyOptProgress, type OptProgress } from '../optionStore'
import { emptyProgress, mergeProgress } from '../progressData'
import { syncSource, type Local, type SyncMeta } from './engine'
import { MemoryServer } from './memoryServer'
import { applyOptions, applyUpsc, changedRows, cleanPulled, emptyPushed, noteHash, optionRows, upscRows } from './rows'
import { syncScenarios, UpscDevice, type Person } from './scenarios'

const upsc: Local<Progress> = {
  epoch: (p) => p.epoch ?? 0,
  withEpoch: (p, e) => ({ ...p, epoch: e || undefined }),
  empty: emptyProgress,
  rows: upscRows,
  apply: applyUpsc,
}
const options: Local<OptProgress> = {
  epoch: (p) => p.epoch ?? 0,
  withEpoch: (p, e) => ({ ...p, epoch: e || undefined }),
  empty: emptyOptProgress,
  rows: optionRows,
  apply: applyOptions,
}

let clock = 1_700_000_000_000
const tick = () => (clock += 1000)

function answer(p: Progress, qid: string, correct = true): Progress {
  const t = tick()
  return {
    ...p,
    attempts: [...p.attempts, { qid, t, choice: 'a', correct, confidence: 'sure', mode: 'practice' }],
    q: { ...p.q, [qid]: { ...p.q[qid], srs: correct ? undefined : { box: 0, due: 20500 }, u: t } },
  }
}

/** A device: its local progress and its sync memory, taking in each result the way the store does. */
class Device<T> {
  meta: SyncMeta | null = null
  constructor(
    public data: T,
    private io: Local<T>,
    private merge: (a: T, b: T) => T,
  ) {}
  async sync(server: MemoryServer, source: 'upsc' | 'options') {
    const r = await syncSource(server, source, this.data, this.meta, this.io)
    if (r.adopt === 'replace') this.data = r.local
    else if (r.adopt === 'merge') this.data = this.io.withEpoch(this.merge(this.data, r.local), this.io.epoch(r.local))
    this.meta = r.meta
    return r
  }
}
const upscDevice = (p: Progress = emptyProgress()) => new Device(p, upsc, (a, b) => mergeProgress(a, b, { ignoreEpoch: true }))

describe('rows', () => {
  it('sends a note only when its text changed, and an empty one only to clear', () => {
    const p: Progress = { ...emptyProgress(), q: { x: { note: 'hello', nu: 5, u: 5 }, y: { bookmarked: true, u: 6 } } }
    const first = changedRows(upscRows(p), emptyPushed())
    expect(first.changes.notes.map((n) => n.qid)).toEqual(['x'])
    const again = changedRows(upscRows({ ...p, q: { ...p.q, x: { note: 'hello', nu: 5, bookmarked: true, u: 9 } } }), first.after)
    expect(again.changes.notes).toEqual([])
    expect(again.changes.qstate.map((r) => r.qid)).toEqual(['x'])
    const cleared = changedRows(upscRows({ ...p, q: { ...p.q, x: { nu: 12, u: 12 } } }), first.after)
    expect(cleared.changes.notes).toEqual([{ qid: 'x', note: '', u: 12 }])
  })

  it('a question record from the server keeps the local note', () => {
    const local: Progress = { ...emptyProgress(), q: { x: { note: 'mine', nu: 5, u: 5 } } }
    const out = applyUpsc(local, { attempts: [], qstate: [{ qid: 'x', rec: { bookmarked: true }, u: 9 }], notes: [] })
    expect(out.q.x).toEqual({ bookmarked: true, note: 'mine', nu: 5, u: 9 })
  })

  it('answering a question on one device does not wipe a note written on another', () => {
    // the laptop answered q x at time 20 but never had a note; the phone wrote one at time 10
    const local: Progress = { ...emptyProgress(), q: { x: { bookmarked: true, u: 20 } } }
    expect(upscRows(local).notes).toEqual([])
    const out = applyUpsc(local, { attempts: [], qstate: [], notes: [{ qid: 'x', note: 'from phone', u: 10 }] })
    expect(out.q.x.note).toBe('from phone')
  })

  it('a note cleared here is not brought back by an older copy', () => {
    const local: Progress = { ...emptyProgress(), q: { x: { nu: 30, u: 30 } } }
    const out = applyUpsc(local, { attempts: [], qstate: [], notes: [{ qid: 'x', note: 'old text', u: 10 }] })
    expect(out.q.x.note).toBeUndefined()
  })

  it('note fingerprints differ for different text', () => {
    expect(noteHash('a')).not.toBe(noteHash('b'))
    expect(noteHash('same')).toBe(noteHash('same'))
  })
})

describe('sync between two devices', () => {
  it('answers on the phone reach the laptop, and the other way round', async () => {
    const server = new MemoryServer()
    const phone = upscDevice(answer(emptyProgress(), 'q1'))
    const laptop = upscDevice(answer(emptyProgress(), 'q2', false))
    await phone.sync(server, 'upsc')
    await laptop.sync(server, 'upsc')
    await phone.sync(server, 'upsc')
    expect(phone.data.attempts.map((a) => a.qid).sort()).toEqual(['q1', 'q2'])
    expect(laptop.data.attempts.map((a) => a.qid).sort()).toEqual(['q1', 'q2'])
    expect(phone.data.q.q2.srs).toEqual({ box: 0, due: 20500 })
  })

  it('a second sync with nothing new sends nothing', async () => {
    const server = new MemoryServer()
    const phone = upscDevice(answer(emptyProgress(), 'q1'))
    await phone.sync(server, 'upsc')
    const r = await phone.sync(server, 'upsc')
    expect(r.pushed).toBe(0)
  })

  it('work done offline goes up once the connection is back', async () => {
    const server = new MemoryServer()
    const phone = upscDevice()
    await phone.sync(server, 'upsc')
    phone.data = answer(phone.data, 'q7')
    server.offline = true
    await expect(phone.sync(server, 'upsc')).rejects.toThrow('offline')
    server.offline = false
    await phone.sync(server, 'upsc')
    const laptop = upscDevice()
    await laptop.sync(server, 'upsc')
    expect(laptop.data.attempts.map((a) => a.qid)).toEqual(['q7'])
  })

  it('linking a device that already has progress keeps both sides', async () => {
    const server = new MemoryServer()
    const phone = upscDevice(answer(emptyProgress(), 'q1'))
    await phone.sync(server, 'upsc')
    // the laptop was used before signing in, and had once been reset (its own epoch)
    const laptop = upscDevice({ ...answer(emptyProgress(), 'q2'), epoch: 123 })
    await laptop.sync(server, 'upsc')
    expect(laptop.data.attempts.map((a) => a.qid).sort()).toEqual(['q1', 'q2'])
    // the device keeps its own epoch: it is not sent to the server as a reset, and never goes backwards
    expect(laptop.data.epoch).toBe(123)
    expect(server.epochs.upsc).toBe(0)
    await phone.sync(server, 'upsc')
    expect(phone.data.attempts).toHaveLength(2)
  })

  it('a reset on one device clears the others instead of coming back', async () => {
    const server = new MemoryServer()
    const phone = upscDevice(answer(emptyProgress(), 'q1'))
    const laptop = upscDevice()
    await phone.sync(server, 'upsc')
    await laptop.sync(server, 'upsc')
    // the phone deletes all its progress (a new epoch), then answers one more
    phone.data = answer({ ...emptyProgress(), epoch: tick() }, 'q9')
    await phone.sync(server, 'upsc')
    await laptop.sync(server, 'upsc')
    expect(laptop.data.attempts.map((a) => a.qid)).toEqual(['q9'])
    // the server picked the new epoch; the laptop's own epoch moved on too, so its other tabs give way
    expect(server.epochs.upsc).toBeGreaterThan(0)
    expect(laptop.data.epoch ?? 0).toBeGreaterThan(0)
    expect([...server.attempts.values()].map((a) => a.rec.qid)).toEqual(['q9'])
  })

  it('a deleted mock takes its answers with it everywhere', async () => {
    const server = new MemoryServer()
    const t = tick()
    const withMock: Progress = {
      ...emptyProgress(),
      mocks: [{ id: 'm1', paperKey: '2024-gs', startedAt: t, durationMs: 1, answers: { q1: 'a' }, confidence: {}, review: {}, cursor: 0, submittedAt: t, u: t }],
      attempts: [{ qid: 'q1', t, choice: 'a', correct: true, confidence: null, mode: 'mock', mockId: 'm1' }],
    }
    const phone = upscDevice(withMock)
    const laptop = upscDevice()
    await phone.sync(server, 'upsc')
    await laptop.sync(server, 'upsc')
    expect(laptop.data.mocks).toHaveLength(1)
    phone.data = { ...phone.data, mocks: [], attempts: [], deletedMocks: ['m1'] }
    await phone.sync(server, 'upsc')
    await laptop.sync(server, 'upsc')
    expect(laptop.data.mocks).toHaveLength(0)
    expect(laptop.data.attempts).toHaveLength(0)
  })

  it('notes and a cleared note travel', async () => {
    const server = new MemoryServer()
    const t0 = tick()
    const phone = upscDevice({ ...emptyProgress(), q: { q1: { note: 'remember Art 85', nu: t0, u: t0 } } })
    const laptop = upscDevice()
    await phone.sync(server, 'upsc')
    await laptop.sync(server, 'upsc')
    expect(laptop.data.q.q1.note).toBe('remember Art 85')
    const t1 = tick()
    phone.data = { ...phone.data, q: { q1: { nu: t1, u: t1 } } }
    await phone.sync(server, 'upsc')
    await laptop.sync(server, 'upsc')
    expect(laptop.data.q.q1.note).toBeUndefined()
  })

  it('settings follow the newer change', async () => {
    const server = new MemoryServer()
    const phone = upscDevice({ ...emptyProgress(), settings: { dailyGoal: 30 }, settingsAt: tick() })
    const laptop = upscDevice()
    await phone.sync(server, 'upsc')
    await laptop.sync(server, 'upsc')
    expect(laptop.data.settings?.dailyGoal).toBe(30)
  })

  it('a large first push goes up in parts', async () => {
    const server = new MemoryServer()
    let p = emptyProgress()
    for (let i = 0; i < 3500; i++) p = answer(p, `q${i}`)
    const phone = upscDevice(p)
    await phone.sync(server, 'upsc')
    expect(server.pushes).toBeGreaterThan(2)
    expect(server.attempts.size).toBe(3500)
  })
})

describe('sync of From the options', () => {
  const optDevice = (p: OptProgress = emptyOptProgress()) => new Device(p, options, (a, b) => ({ ...a, ...b }))

  it('answers and revision steps reach the other device', async () => {
    const server = new MemoryServer()
    const phone = optDevice(applyOptAnswer(emptyOptProgress(), 'op-1', 'a', false, 'sure', tick()))
    const laptop = optDevice()
    await phone.sync(server, 'options')
    await laptop.sync(server, 'options')
    expect(laptop.data.attempts.map((a) => a.qid)).toEqual(['op-1'])
    expect(laptop.data.q['op-1'].srs?.box).toBe(0)
  })

  it('is kept apart from the UPSC progress on the server', async () => {
    const server = new MemoryServer()
    await optDevice(applyOptAnswer(emptyOptProgress(), 'op-1', 'a', true, 'sure', tick())).sync(server, 'options')
    const pulled = await server.pull('upsc', 0)
    expect(pulled.attempts).toEqual([])
  })
})

// ---------------------------------------------------------------- third review (5 December 2026)

/** One person on the in-memory server, with the controls the shared scenarios need. */
async function memoryPerson(): Promise<Person> {
  const server = new MemoryServer()
  return {
    api: server,
    deleteMyData: async () => server.deleteAll(),
    giveConsent: async () => void (server.consented = true),
    setApproved: async (on) => void (server.approved = on),
    serverAnswers: async () => [...server.attempts.values()].map((a) => a.rec.qid).sort(),
    serverDigest: async () => server.summary,
    serverNotes: async () => [...server.notes.values()].map((n) => n.note),
  }
}
syncScenarios('in-memory server', memoryPerson)

describe('rows from the server are cleaned before they reach a screen', () => {
  const head = { epoch: 0, cursor: 0, gen: 0, consent: true, approved: true }

  it('an answer that is not a pull at all is an error, never "an empty server at epoch 0"', () => {
    for (const raw of [null, undefined, 'x', 42, [], {}, { epoch: 0, cursor: 0 }, { ...head, consent: 'yes' }, { ...head, epoch: '0' }]) {
      expect(() => cleanPulled(raw), JSON.stringify(raw)).toThrow(/does not understand/)
    }
  })

  it('an empty answer from the server changes nothing on a device, whatever its history', async () => {
    // a proxy's blank page, say: the client library hands that on as `null` with no error
    const server = new MemoryServer()
    const phone = new UpscDevice(server, answer(emptyProgress(), 'q1'))
    await phone.sync()
    phone.data = answer({ ...emptyProgress(), epoch: tick() }, 'q2') // reset once: its epoch on the server is no longer 0
    await phone.sync()
    phone.data = answer(phone.data, 'q3')
    const meta = phone.meta
    const blank = { ...server, pull: async () => null as never, push: server.push.bind(server), reset: server.reset.bind(server) }
    await expect(new UpscDevice(blank, phone.data).sync()).rejects.toThrow(/does not understand/)
    const again = Object.assign(new UpscDevice(blank, phone.data), { meta })
    await expect(again.sync()).rejects.toThrow(/does not understand/)
    expect(again.data.attempts.map((a) => a.qid)).toEqual(['q2', 'q3'])
    expect([...server.attempts.values()].map((a) => a.rec.qid)).toEqual(['q2'])
  })

  it('a pull whose lists are the wrong shape becomes an empty, usable one', () => {
    const p = cleanPulled({ ...head, attempts: 'x', qstate: { a: 1 }, notes: null, mocks: 7, meta: 'm' })
    expect(p).toMatchObject({ epoch: 0, cursor: 0, gen: 0, attempts: [], qstate: [], notes: [], meta: null })
    expect(() => applyUpsc(emptyProgress(), p)).not.toThrow()
    expect(() => applyOptions(emptyOptProgress(), p)).not.toThrow()
  })

  it('bad rows are dropped one by one and good ones kept', () => {
    const p = cleanPulled({
      epoch: 5,
      cursor: 9,
      gen: 2,
      consent: false,
      approved: true,
      attempts: [{ qid: 'ok', t: 1, choice: 'a', correct: true }, { qid: 7, t: 1 }, { qid: 'no-time' }, null, 'x', { qid: '__proto__', t: 2 }],
      qstate: [{ qid: 'ok', rec: { bookmarked: true }, u: 3 }, { qid: 'bad', rec: 'nope', u: 1 }, { rec: {}, u: 1 }],
      notes: [{ qid: 'ok', note: 'fine', u: 4 }, { qid: 'bad', note: { a: 1 }, u: 4 }],
      mocks: [{ id: 'm', rec: { id: 'm' }, u: 1 }, { id: 'x', rec: null }],
      drill: [{ sid: 's', rec: { r: 1, w: 0, t: 1, ok: true }, t: 1 }, { sid: 's2' }],
      meta: { rec: { settings: { dailyGoal: 20 } }, u: 1 },
    })
    expect(p.consent).toBe(false)
    expect(p.gen).toBe(2)
    expect(p.attempts.map((a) => a.qid)).toEqual(['ok'])
    expect(p.qstate.map((r) => r.qid)).toEqual(['ok'])
    expect(p.notes.map((r) => r.qid)).toEqual(['ok'])
    expect(p.mocks!.map((m) => m.id)).toEqual(['m'])
    expect(p.drill!.map((d) => d.sid)).toEqual(['s'])
  })

  it('a malformed UPSC question record cannot put bad fields into progress', () => {
    const pulled = cleanPulled({
      ...head,
      attempts: [{ qid: 'q1', t: 1, choice: 'zzz', correct: 'yes', confidence: 9, mode: 'nope' }],
      qstate: [{ qid: 'q1', rec: { flag: 'not-an-object', srs: { box: 'x', due: 1 }, bookmarked: 'true', note: 'smuggled', nu: 99 }, u: 5 }],
      notes: [],
    })
    const out = applyUpsc(emptyProgress(), pulled)
    expect(out.attempts[0]).toEqual({ qid: 'q1', t: 1, choice: null, correct: null, confidence: null, mode: 'practice' })
    // nothing but the time survives, and a note never comes in through the question record (mentors may read those)
    expect(out.q.q1).toEqual({ u: 5 })
  })

  it('a malformed From the options row cannot either', () => {
    const pulled = cleanPulled({
      ...head,
      attempts: [{ qid: 'op-1', t: 1, choice: 'zzz', correct: 'yes', confidence: 9 }, { qid: 'op-2', t: 2, choice: 'b', correct: false, confidence: 'sure' }],
      qstate: [
        { qid: 'op-1', rec: { flag: { text: { a: 1 }, t: 'x' }, srs: 'x', note: 'smuggled' }, u: 5 },
        { qid: 'op-2', rec: { flag: { text: 'wrong key', t: 3 }, srs: { box: 1, due: 20509 } }, u: 6 },
      ],
      notes: [{ qid: 'op-2', note: 'mine', u: 7 }],
      meta: { rec: { settings: { recall: 'yes' }, settingsAt: 'x' }, u: 1 },
    })
    const out = applyOptions(emptyOptProgress(), pulled)
    expect(out.attempts[0]).toEqual({ qid: 'op-1', t: 1, choice: null, correct: null, confidence: null })
    expect(out.q['op-1']).toEqual({ u: 5 })
    expect(out.q['op-2']).toEqual({ flag: { text: 'wrong key', t: 3 }, srs: { box: 1, due: 20509 }, note: 'mine', nu: 7, u: 7 })
    expect(out.settings).toEqual({})
  })
})

describe('records the database could not store', () => {
  it('an answer with a time that is not a whole number is held back, not sent to fail the whole sync', async () => {
    const server = new MemoryServer()
    const p = answer(emptyProgress(), 'q1')
    const phone = new UpscDevice(server, { ...p, attempts: [...p.attempts, { qid: 'odd', t: 1700000000000.5, choice: 'a', correct: true, confidence: null, mode: 'practice' }] })
    const r = await phone.sync()
    expect(r.held).toBe(1)
    expect([...server.attempts.values()].map((a) => a.rec.qid)).toEqual(['q1'])
    expect(phone.unsent).toBe(1)
  })
})

describe('what is not on the server yet', () => {
  it('counts every record before the first sync, nothing after it, and new work since', async () => {
    const server = new MemoryServer()
    const phone = new UpscDevice(server, answer(answer(emptyProgress(), 'q1'), 'q2'))
    expect(phone.unsent).toBe(4) // two answers and two question records
    await phone.sync()
    expect(phone.unsent).toBe(0)
    phone.data = answer(phone.data, 'q3')
    expect(phone.unsent).toBe(2)
  })

  it('counts the whole copy again after a reset or replacing import here', async () => {
    const server = new MemoryServer()
    const phone = new UpscDevice(server, answer(emptyProgress(), 'q1'))
    await phone.sync()
    phone.data = { ...phone.data, epoch: tick() } // "Undo" or a replacing import: same answers, new epoch
    expect(phone.unsent).toBe(2)
  })

  it('a failed sync leaves the count standing', async () => {
    const server = new MemoryServer()
    const phone = new UpscDevice(server, answer(emptyProgress(), 'q1'))
    server.offline = true
    await expect(phone.sync()).rejects.toThrow('offline')
    expect(phone.unsent).toBe(2)
  })
})
