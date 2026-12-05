import { describe, expect, it } from 'vitest'
import type { Progress } from '../../types'
import { emptyProgress, mergeProgress } from '../progressData'
import { SyncRefused, syncSource, unsentCount, type Local, type SyncApi, type SyncMeta } from './engine'
import { LIMITS } from './limits'
import { applyUpsc, noteHash, upscRows } from './rows'

/**
 * Sync scenarios that must hold against every server: the in-memory one (sync.test.ts, which the demo
 * backend uses) and the real SQL in supabase/schema.sql loaded into Postgres (schema.pgtest.ts). Each is a
 * finding of the third review (5 December 2026). Test helper only: nothing here ships in the app.
 */

/** One signed-in person on some server, with the controls a test needs. */
export interface Person {
  api: SyncApi
  /** "Delete my data from the server" */
  deleteMyData(): Promise<void>
  /** "I agree: record my progress" */
  giveConsent(): Promise<void>
  /** a mentor approves or un-approves them */
  setApproved(on: boolean): Promise<void>
  /** question ids of the answers the server holds */
  serverAnswers(): Promise<string[]>
  /** the digest for mentors, or null */
  serverDigest(): Promise<unknown>
  /** note texts the server holds */
  serverNotes(): Promise<string[]>
}

let clock = 1_780_000_000_000
export const tick = () => (clock += 1000)
export const skipClock = (ms: number) => (clock += ms)

export const upscIO: Local<Progress> = {
  epoch: (p) => p.epoch ?? 0,
  withEpoch: (p, e) => ({ ...p, epoch: e || undefined }),
  empty: emptyProgress,
  rows: upscRows,
  apply: applyUpsc,
  now: () => clock,
}

export function answer(p: Progress, qid: string, correct = true): Progress {
  const t = tick()
  return {
    ...p,
    attempts: [...p.attempts, { qid, t, choice: 'a', correct, confidence: 'sure', mode: 'practice' }],
    q: { ...p.q, [qid]: { ...p.q[qid], srs: correct ? undefined : { box: 0, due: 20500 }, u: t } },
  }
}

/** "Delete all my progress" on a device: an empty copy under a new epoch of the device's own. */
export const resetHere = (at = tick()): Progress => ({ ...emptyProgress(), epoch: at })

const digestOf = (p: Progress) => {
  const data = { v: 1, n: p.attempts.length }
  return { hash: noteHash(JSON.stringify(data)), data }
}

/** A device: its local progress and its sync memory, taking in each result the way the store does. */
export class UpscDevice {
  meta: SyncMeta | null = null
  data: Progress
  constructor(
    private server: SyncApi,
    data: Progress = emptyProgress(),
  ) {
    this.data = data
  }
  async sync() {
    const r = await syncSource(this.server, 'upsc', this.data, this.meta, upscIO, digestOf)
    if (r.adopt === 'replace') this.data = { ...r.local }
    else if (r.adopt === 'merge') this.data = { ...mergeProgress(this.data, r.local, { ignoreEpoch: true }), epoch: r.local.epoch }
    this.meta = r.meta
    return r
  }
  get unsent() {
    return unsentCount(this.data, this.meta, upscIO)
  }
  get qids() {
    return this.data.attempts.map((a) => a.qid).sort()
  }
}

const refusedFor = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p
  } catch (e) {
    return e instanceof SyncRefused ? e.reason : `other error: ${(e as Error).message}`
  }
  return 'not refused'
}

export function syncScenarios(name: string, newPerson: () => Promise<Person>) {
  describe(`${name}: "delete my data from the server" stops every device`, () => {
    it('another device is refused, keeps all its answers, and the server stays empty', async () => {
      const who = await newPerson()
      const phone = new UpscDevice(who.api)
      const laptop = new UpscDevice(who.api)
      for (let i = 0; i < 30; i++) laptop.data = answer(laptop.data, 'q' + i)
      await laptop.sync()
      await phone.sync()
      await who.deleteMyData() // pressed on the phone
      laptop.data = answer(laptop.data, 'after-delete')
      expect(await refusedFor(laptop.sync())).toBe('consent')
      expect(laptop.data.attempts).toHaveLength(31)
      expect(await who.serverAnswers()).toEqual([])
      expect(await who.serverDigest()).toBeNull()
    })

    it('a device that had reset since linking is refused too, and is not emptied', async () => {
      const who = await newPerson()
      const phone = new UpscDevice(who.api)
      const laptop = new UpscDevice(who.api)
      await laptop.sync()
      laptop.data = resetHere() // "Delete all my progress" once, long ago
      for (let i = 0; i < 30; i++) laptop.data = answer(laptop.data, 'q' + i)
      await laptop.sync()
      await phone.sync()
      expect(phone.data.attempts).toHaveLength(30)
      for (let i = 0; i < 5; i++) laptop.data = answer(laptop.data, 'laptop-only' + i) // not yet sent
      await who.deleteMyData()
      expect(await refusedFor(laptop.sync())).toBe('consent')
      expect(laptop.data.attempts).toHaveLength(35)
      expect(await refusedFor(phone.sync())).toBe('consent')
      expect(phone.data.attempts).toHaveLength(30)
      expect(await who.serverAnswers()).toEqual([])
    })

    it('after agreeing again every device sends its whole copy, and list and detail agree', async () => {
      const who = await newPerson()
      const phone = new UpscDevice(who.api)
      const laptop = new UpscDevice(who.api)
      for (let i = 0; i < 10; i++) laptop.data = answer(laptop.data, 'q' + i)
      await laptop.sync()
      await phone.sync()
      phone.data = answer(phone.data, 'phone-only')
      await who.deleteMyData()
      await who.giveConsent()
      await laptop.sync()
      // the laptop's digest had not changed since before the deletion: it is sent again all the same
      expect(await who.serverAnswers()).toHaveLength(10)
      expect(await who.serverDigest()).toEqual({ v: 1, n: 10 })
      await phone.sync()
      await laptop.sync()
      expect(phone.qids).toHaveLength(11)
      expect(laptop.qids).toEqual(phone.qids)
      expect(await who.serverAnswers()).toHaveLength(11)
      expect(await who.serverDigest()).toEqual({ v: 1, n: 11 })
    })

    it('a request already on its way when the data was deleted is refused, not half-applied', async () => {
      const who = await newPerson()
      const laptop = new UpscDevice(who.api, answer(emptyProgress(), 'q1'))
      await laptop.sync()
      const before = laptop.meta!.epochSeen
      await who.deleteMyData()
      await who.giveConsent() // agreed again on another device a moment later
      const late = await who.api.push('upsc', before, { attempts: [{ qid: 'late', t: 5, choice: 'a', correct: true, confidence: null, mode: 'practice' }], qstate: [], notes: [] })
      expect(late).toMatchObject({ ok: false, reason: 'epoch' })
      expect(await who.serverAnswers()).toEqual([])
    })
  })

  describe(`${name}: someone a mentor has not approved`, () => {
    it('has nothing recorded on the server and keeps everything on the device; approval lets it through', async () => {
      const who = await newPerson()
      await who.setApproved(false)
      const phone = new UpscDevice(who.api, answer(answer(emptyProgress(), 'q1'), 'q2'))
      expect(await refusedFor(phone.sync())).toBe('approval')
      expect(phone.data.attempts).toHaveLength(2)
      expect(phone.unsent).toBeGreaterThan(0)
      expect(await who.serverAnswers()).toEqual([])
      expect(await who.serverDigest()).toBeNull()
      expect(await who.api.push('upsc', 0, { attempts: [], qstate: [], notes: [] }, { v: 1, flags: [{ qid: 'x', text: 'spam', t: 1 }] })).toMatchObject({ ok: false, reason: 'approval' })
      await who.setApproved(true)
      await phone.sync()
      expect(await who.serverAnswers()).toEqual(['q1', 'q2'])
      expect(phone.unsent).toBe(0)
    })
  })

  describe(`${name}: resets and device clocks`, () => {
    it('a reset on a device whose clock is behind is still sent', async () => {
      const who = await newPerson()
      const fast = new UpscDevice(who.api)
      const slow = new UpscDevice(who.api)
      await fast.sync()
      fast.data = resetHere(tick() + 10 * 60_000) // the first reset, on a device whose clock runs 10 minutes fast
      for (let i = 0; i < 20; i++) fast.data = answer(fast.data, 'old' + i)
      await fast.sync()
      await slow.sync()
      expect(slow.data.attempts).toHaveLength(20)
      skipClock(2 * 60_000) // two minutes later, "Delete all my progress" on the other device
      slow.data = answer(resetHere(), 'new1')
      await slow.sync()
      expect(await who.serverAnswers()).toEqual(['new1'])
      await fast.sync()
      expect(fast.qids).toEqual(['new1'])
    })

    it('a device that takes the server copy never moves its own epoch backwards', async () => {
      const who = await newPerson()
      const phone = new UpscDevice(who.api, answer(emptyProgress(), 'q1'))
      await phone.sync()
      // the laptop was reset once before it was linked, by a clock an hour fast
      const was = tick() + 60 * 60_000
      const laptop = new UpscDevice(who.api, resetHere(was))
      await laptop.sync()
      expect(laptop.qids).toEqual(['q1'])
      phone.data = answer(resetHere(), 'q9') // "Delete all my progress" on the phone
      await phone.sync()
      await laptop.sync()
      expect(laptop.qids).toEqual(['q9'])
      // later than before, so a tab left open on the old copy gives way instead of winning and wiping the server
      expect(laptop.data.epoch ?? 0).toBeGreaterThan(was)
    })

    it('resets on two devices between syncs are joined: neither loses what it did since', async () => {
      const who = await newPerson()
      const phone = new UpscDevice(who.api, answer(emptyProgress(), 'old'))
      const laptop = new UpscDevice(who.api)
      await phone.sync()
      await laptop.sync()
      phone.data = answer(resetHere(), 'phone-new')
      laptop.data = answer(resetHere(), 'laptop-new')
      await phone.sync()
      await laptop.sync()
      await phone.sync()
      expect(laptop.qids).toEqual(['laptop-new', 'phone-new'])
      expect(phone.qids).toEqual(['laptop-new', 'phone-new'])
      expect(await who.serverAnswers()).toEqual(['laptop-new', 'phone-new'])
    })

    it('linking a device that was once reset joins both sides and resets nothing on the server', async () => {
      const who = await newPerson()
      const phone = new UpscDevice(who.api, answer(emptyProgress(), 'q1'))
      await phone.sync()
      const laptop = new UpscDevice(who.api, answer(resetHere(), 'q2')) // used before signing in, and reset once
      const own = laptop.data.epoch
      await laptop.sync()
      expect(laptop.qids).toEqual(['q1', 'q2'])
      // the device keeps its own epoch (a tab left open on the old copy cannot win over the joined one)
      expect(laptop.data.epoch).toBe(own)
      await laptop.sync()
      await phone.sync()
      expect(phone.qids).toEqual(['q1', 'q2'])
      expect(await who.serverAnswers()).toEqual(['q1', 'q2'])
    })
  })

  describe(`${name}: sizes`, () => {
    it('an over-long note stays on the device and is counted; everything else still syncs', async () => {
      const who = await newPerson()
      const t = tick()
      const phone = new UpscDevice(who.api, {
        ...answer(emptyProgress(), 'q1'),
        q: { q1: { note: 'x'.repeat(LIMITS.noteChars + 1), nu: t, u: t }, q2: { note: 'short', nu: t, u: t } },
      })
      const r = await phone.sync()
      expect(r.held).toBe(1)
      expect(await who.serverAnswers()).toEqual(['q1'])
      expect(await who.serverNotes()).toEqual(['short'])
      expect(phone.unsent).toBe(1) // the device knows one record is not on the server
    })

    it('whatever the app agrees to send, the server accepts: the largest note and report, in 3-byte characters', async () => {
      const who = await newPerson()
      const t = tick()
      const phone = new UpscDevice(who.api, {
        ...emptyProgress(),
        q: {
          q1: { note: '好'.repeat(LIMITS.noteChars), nu: t, u: t },
          q2: { flag: { text: '好'.repeat(LIMITS.qstateChars - 200), t }, u: t },
        },
      })
      const r = await phone.sync()
      expect(r.held).toBe(0)
      expect((await who.serverNotes())[0]).toHaveLength(LIMITS.noteChars)
    })

    it('the server refuses an oversized row sent past the app', async () => {
      const who = await newPerson()
      const big = { qid: 'big', t: 2, choice: 'a', correct: true, confidence: null, mode: 'practice', pad: 'x'.repeat(1_000_000) } as never
      await expect(who.api.push('upsc', 0, { attempts: [big], qstate: [], notes: [] })).rejects.toThrow(/too large/)
      expect(await who.serverAnswers()).toEqual([])
    })
  })
}
