import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { emptyOptProgress } from '../optionStore'
import { emptyProgress } from '../progressData'
import { openedAsFile } from './config'
import { LIMITS, SERVER_LIMITS } from './limits'
import { cleanDigest, type Digest } from './summary'
import { AUTH_STORAGE_KEY, forgetStoredSignIn } from './supabaseBackend'

// Third review (5 December 2026): the mentors' dashboard must survive any digest, the size limits must agree
// between the app and the database, and the pieces around sign-in that can be checked without a browser.

const good: Digest = {
  v: 1,
  at: 5,
  lastDay: 20000,
  last7: 12,
  streak: 3,
  papers: { gs: { done: 10, total: 1000, attempted: 10, right: 6 }, csat: { done: 0, total: 800, attempted: 0, right: 0 } },
  subjects: [{ s: 'polity', attempted: 10, right: 6, total: 200 }],
  weak: [{ s: 'polity', t: 'parliament', attempted: 5, right: 1 }],
  mocks: [{ id: 'm1', title: '2024 GS Paper 1', at: 9, score: 88.5, max: 200, paper: 'gs' }],
  due: 4,
  options: { done: 2, right: 1, due: 1 },
  flags: [{ qid: '2024-gs-001', text: 'key looks wrong', t: 7 }],
  examDate: '2027-05-30',
  goal: 40,
}

describe('cleanDigest', () => {
  it('leaves a good digest exactly as it is', () => {
    expect(cleanDigest(JSON.parse(JSON.stringify(good)))).toEqual(good)
  })

  it('is null for something that is not a digest at all', () => {
    for (const x of [null, undefined, 'x', 42, [], true]) expect(cleanDigest(x)).toBeNull()
  })

  it('fills in every missing part, so {"v":1} cannot crash a screen', () => {
    const d = cleanDigest({ v: 1 })!
    expect(d.papers.gs).toEqual({ done: 0, total: 0, attempted: 0, right: 0 })
    expect(d.papers.csat.total).toBe(0)
    expect(d.subjects).toEqual([])
    expect(d.weak).toEqual([])
    expect(d.mocks).toEqual([])
    expect(d.flags).toEqual([])
    expect(d.lastDay).toBeNull()
    expect(d.options).toEqual({ done: 0, right: 0, due: 0 })
  })

  it('drops bad entries one by one and keeps the good ones', () => {
    const d = cleanDigest({
      ...good,
      papers: { gs: { done: 'many', total: null }, csat: 'x' },
      subjects: [{ s: 'polity', attempted: 3, right: 1, total: 9 }, { s: 7 }, null, 'x'],
      weak: 'not-a-list',
      mocks: [{ id: 'ok', title: 5, at: 'x', score: '1', max: 200, paper: 'essay' }, { title: 'no id' }],
      flags: [{ qid: 'q', text: { a: 1 }, t: 1 }, { qid: 'q2', text: 'real', t: 'yesterday' }, 'x', { text: 'no question' }],
      lastDay: 'today',
      examDate: '<script>',
      goal: -4,
    })!
    expect(d.papers.gs).toEqual({ done: 0, total: 0, attempted: 0, right: 0 })
    expect(d.subjects).toEqual([{ s: 'polity', attempted: 3, right: 1, total: 9 }])
    expect(d.weak).toEqual([])
    expect(d.mocks).toEqual([{ id: 'ok', title: 'Mock', at: 0, score: 0, max: 200, paper: null }])
    expect(d.flags).toEqual([{ qid: 'q2', text: 'real', t: 0 }])
    expect(d.lastDay).toBeNull()
    expect(d.examDate).toBeUndefined()
    expect(d.goal).toBeUndefined()
  })

  it('cuts what a mentor is shown to a readable size', () => {
    const d = cleanDigest({ flags: Array.from({ length: 5000 }, (_, i) => ({ qid: 'q' + i, text: 'x'.repeat(100_000), t: i })), flagsText: 'x' })!
    expect(d.flags).toHaveLength(LIMITS.digestFlags)
    expect(d.flags[0].text).toHaveLength(LIMITS.digestFlagChars)
  })
})

describe('limits', () => {
  it('whatever the app agrees to send fits the server limits even at three bytes a character', () => {
    expect(LIMITS.chunk).toBeLessThanOrEqual(SERVER_LIMITS.perRequest)
    expect(LIMITS.attemptChars * 3).toBeLessThan(SERVER_LIMITS.attemptBytes)
    expect(LIMITS.qstateChars * 3).toBeLessThan(SERVER_LIMITS.qstateBytes)
    expect(LIMITS.noteChars).toBeLessThanOrEqual(SERVER_LIMITS.noteChars)
    expect(LIMITS.noteChars * 3).toBeLessThan(SERVER_LIMITS.noteBytes)
    expect(LIMITS.mockChars * 3).toBeLessThan(SERVER_LIMITS.mockBytes)
    expect(LIMITS.drillChars * 3).toBeLessThan(SERVER_LIMITS.drillBytes)
    expect(LIMITS.metaChars * 3).toBeLessThan(SERVER_LIMITS.metaBytes)
    expect(LIMITS.digestFlags * (LIMITS.digestFlagChars + 120) * 3).toBeLessThan(SERVER_LIMITS.summaryBytes)
    expect(LIMITS.idChars).toBeLessThanOrEqual(SERVER_LIMITS.idChars)
  })

  it('the numbers in supabase/schema.sql are the ones in limits.ts', () => {
    const sql = fs.readFileSync('supabase/schema.sql', 'utf8')
    const L = SERVER_LIMITS
    expect(sql).toContain(`> ${L.perRequest} then`)
    expect(sql).toContain(`public.sync_oversize(a, 'qid', ${L.attemptBytes}) or public.sync_oversize(q, 'qid', ${L.qstateBytes}) or public.sync_oversize(n, 'qid', ${L.noteBytes})`)
    expect(sql).toContain(`public.sync_oversize(m, 'id', ${L.mockBytes}) or public.sync_oversize(d, 'sid', ${L.drillBytes})`)
    expect(sql).toContain(`char_length(x->>'note') > ${L.noteChars})`)
    expect(sql).toContain(`octet_length(coalesce(p->'meta', '{}')::text) > ${L.metaBytes}`)
    expect(sql).toContain(`octet_length(coalesce(p->'summary', '{}')::text) > ${L.summaryBytes}`)
    expect(sql).toContain(`char_length(x->>p_key) > ${L.idChars})`)
    expect(sql).toContain(`from attempts where user_id = me) > ${L.attempts})`)
    expect(sql).toContain(`from qstate where user_id = me) > ${L.qstate})`)
    expect(sql).toContain(`from notes where user_id = me) > ${L.notes})`)
    expect(sql).toContain(`from mocks where user_id = me) > ${L.mocks})`)
    expect(sql).toContain(`from drill where user_id = me) > ${L.drill})`)
    expect(sql).toContain(`> ${L.totalBytes} then`)
    expect(sql).toContain(`char_length(name) <= ${LIMITS.nameChars})`)
  })
})

describe('around sign-in', () => {
  it('the copy of Supabase the app loads on demand is the installed version', () => {
    const norm = (p: string) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
    expect(norm('public/vendor/supabase.js') === norm('node_modules/@supabase/supabase-js/dist/umd/supabase.js'), 'public/vendor/supabase.js is out of date: run `node scripts/r3-sync-vendor.mjs`').toBe(true)
  })

  it('the app script itself no longer imports Supabase (it is loaded only when someone signs in)', () => {
    const src = fs.readFileSync('src/lib/cloud/supabaseBackend.ts', 'utf8')
    expect(src).not.toMatch(/^import \{[^}]*\} from '@supabase\/supabase-js'/m)
    expect(src).toMatch(/^import type \{[^}]*\} from '@supabase\/supabase-js'/m)
  })

  it('signing out forgets the sign-in kept on the device, whatever the library managed to do', () => {
    // offline with a sign-in older than an hour, the library's own sign-out fails and leaves its renewal key
    const kept = new Map<string, string>([
      [AUTH_STORAGE_KEY, '{"refresh_token":"r"}'],
      [AUTH_STORAGE_KEY + '-code-verifier', 'v'],
      [AUTH_STORAGE_KEY + '-user', '{}'],
      ['pyq-progress-v1', '{}'],
      ['pyq-authentic-other', 'x'],
    ])
    const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { get length() { return kept.size }, key: (i: number) => [...kept.keys()][i] ?? null, removeItem: (k: string) => void kept.delete(k) },
    })
    try {
      forgetStoredSignIn()
    } finally {
      if (real) Object.defineProperty(globalThis, 'localStorage', real)
      else delete (globalThis as { localStorage?: unknown }).localStorage
    }
    expect([...kept.keys()].sort()).toEqual(['pyq-authentic-other', 'pyq-progress-v1'])
  })

  it('knows a double-clicked file from the website', () => {
    expect(openedAsFile('file:')).toBe(true)
    expect(openedAsFile('https:')).toBe(false)
    expect(openedAsFile('http:')).toBe(false)
  })

  it('empty progress has nothing to send', async () => {
    const { unsentCount } = await import('./engine')
    const { upscRows, optionRows, applyUpsc, applyOptions } = await import('./rows')
    const io = { epoch: () => 0, withEpoch: <T>(p: T) => p }
    expect(unsentCount(emptyProgress(), null, { ...io, empty: emptyProgress, rows: upscRows, apply: applyUpsc })).toBe(0)
    expect(unsentCount(emptyOptProgress(), null, { ...io, empty: emptyOptProgress, rows: optionRows, apply: applyOptions })).toBe(0)
  })
})
