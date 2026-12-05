import { useSyncExternalStore } from 'react'
import type { Choice, Confidence, Srs, WhyWrong } from '../types'
import { cleanDue, clockLooksRight, printer } from './progressData'
import { dayNumber, INTERVALS, nextSrs } from './srs'
import { createTabStore } from './tabStore'

/**
 * Progress on the "From the options" practice questions. Kept apart from the main progress on purpose:
 * these are AI-written questions, so they must never touch UPSC coverage, accuracy, streaks, revision or
 * mock figures. Same safety as the main store (both are built on tabStore.ts): a localStorage copy written at
 * once, an IndexedDB copy shortly after, merged on load, and other tabs' saves never lost.
 */

export interface OptAttempt {
  qid: string
  t: number
  choice: Choice | null
  correct: boolean | null
  confidence: Confidence | null
  skipped?: boolean
  /** why the student thinks they missed it, and when they said so */
  why?: WhyWrong
  wu?: number
}

/** What is kept per question besides its answers. The record with the later `u` wins when merging. */
export interface OptQState {
  bookmarked?: boolean
  note?: string
  /** when the note was last written or cleared */
  nu?: number
  /** "I think this question or its answer is wrong" */
  flag?: { text: string; t: number }
  /** place on the 1, 3, 7, 21, 60-day revision ladder (same rules as the main app) */
  srs?: Srs
  mastered?: boolean
  u: number
}

export interface OptProgress {
  version: 1
  attempts: OptAttempt[]
  q: Record<string, OptQState>
  settings: { recall?: boolean }
  settingsAt?: number
  savedAt?: number
  /**
   * Set when this section's progress is reset or replaced by an import. Copies from different epochs are
   * never merged: the later epoch wins, so a reset on one device is not undone by another (as in the main store).
   */
  epoch?: number
}

export interface OptSummary {
  attempts: number
  firstCorrect: boolean
  status: 'correct' | 'wrong'
}

const KEY = 'pyq-options-v1'

export function emptyOptProgress(): OptProgress {
  return { version: 1, attempts: [], q: {}, settings: {} }
}

const CHOICE = new Set(['a', 'b', 'c', 'd'])
const CONF = new Set(['sure', 'fair', 'guess'])
const WHY = new Set(['unknown', 'confused', 'misread', 'overthought', 'slip'])
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * Anything in, a safe OptProgress out (or null when it is not one). Damaged records are dropped. With today's
 * day number, revision dates set while the device clock was ahead are pulled back too (see cleanDue).
 */
export function cleanOptProgress(data: unknown, today?: number): OptProgress | null {
  if (!isObj(data) || !Array.isArray(data.attempts)) return null
  const attempts: OptAttempt[] = []
  for (const a of data.attempts as unknown[]) {
    if (!isObj(a) || typeof a.qid !== 'string' || typeof a.t !== 'number') continue
    const rec: OptAttempt = {
      qid: a.qid,
      t: a.t,
      choice: typeof a.choice === 'string' && CHOICE.has(a.choice) ? (a.choice as Choice) : null,
      correct: typeof a.correct === 'boolean' ? a.correct : null,
      confidence: typeof a.confidence === 'string' && CONF.has(a.confidence) ? (a.confidence as Confidence) : null,
    }
    if (a.skipped) rec.skipped = true
    if (typeof a.why === 'string' && WHY.has(a.why)) rec.why = a.why as WhyWrong
    if (typeof a.wu === 'number') rec.wu = a.wu
    attempts.push(rec)
  }
  attempts.sort((x, y) => x.t - y.t)
  const pull = clockLooksRight(attempts, today)

  const q: OptProgress['q'] = {}
  if (isObj(data.q)) {
    for (const [id, raw] of Object.entries(data.q)) {
      if (!isObj(raw)) continue
      const s: OptQState = { u: typeof raw.u === 'number' ? raw.u : 0 }
      if (raw.bookmarked === true) s.bookmarked = true
      if (typeof raw.note === 'string' && raw.note.trim()) s.note = raw.note
      if (typeof raw.nu === 'number') s.nu = raw.nu
      if (isObj(raw.flag) && typeof raw.flag.text === 'string' && typeof raw.flag.t === 'number') {
        s.flag = { text: raw.flag.text, t: raw.flag.t }
      }
      if (isObj(raw.srs) && Number.isFinite(raw.srs.box) && Number.isFinite(raw.srs.due)) {
        const box = Math.max(0, Math.min(INTERVALS.length - 1, Math.floor(raw.srs.box as number)))
        s.srs = { box, due: cleanDue(raw.srs.due as number, box, today, pull) }
        if (raw.srs.hot === true) s.srs.hot = true
      }
      if (raw.mastered === true) s.mastered = true
      q[id] = s
    }
  }
  // the first version kept bookmarks in their own map
  if (isObj(data.bookmarks)) {
    for (const [id, raw] of Object.entries(data.bookmarks)) {
      if (!isObj(raw) || typeof raw.u !== 'number' || (q[id] && q[id].u >= raw.u)) continue
      q[id] = { ...q[id], u: raw.u }
      if (raw.on) q[id].bookmarked = true
      else delete q[id].bookmarked
    }
  }
  const settings: OptProgress['settings'] = isObj(data.settings) && typeof data.settings.recall === 'boolean' ? { recall: data.settings.recall } : {}
  return {
    version: 1,
    attempts,
    q,
    settings,
    settingsAt: typeof data.settingsAt === 'number' ? data.settingsAt : undefined,
    savedAt: typeof data.savedAt === 'number' ? data.savedAt : undefined,
    ...(typeof data.epoch === 'number' && data.epoch > 0 ? { epoch: data.epoch } : {}),
  }
}

/** Everything on both sides kept: attempts joined (one per question and moment), the later per-question record and settings win. */
export function mergeOptProgress(a: OptProgress, b: OptProgress, opts: { ignoreEpoch?: boolean } = {}): OptProgress {
  if (!opts.ignoreEpoch && (a.epoch ?? 0) !== (b.epoch ?? 0)) return (a.epoch ?? 0) > (b.epoch ?? 0) ? a : b
  const byKey = new Map<string, OptAttempt>()
  for (const x of [...a.attempts, ...b.attempts]) {
    const k = `${x.qid}|${x.t}`
    const prev = byKey.get(k)
    // the same answer on both sides: keep the copy with the later "why" tag
    if (!prev || (x.wu ?? 0) > (prev.wu ?? 0)) byKey.set(k, x)
  }
  const attempts = [...byKey.values()].sort((x, y) => x.t - y.t)
  const q = { ...a.q }
  for (const [id, s] of Object.entries(b.q)) if (!q[id] || q[id].u < s.u) q[id] = s
  const bNewer = (b.settingsAt ?? 0) > (a.settingsAt ?? 0)
  return {
    version: 1,
    attempts,
    q,
    settings: bNewer ? b.settings : a.settings,
    settingsAt: Math.max(a.settingsAt ?? 0, b.settingsAt ?? 0) || undefined,
    savedAt: Math.max(a.savedAt ?? 0, b.savedAt ?? 0) || undefined,
    ...(Math.max(a.epoch ?? 0, b.epoch ?? 0) ? { epoch: Math.max(a.epoch ?? 0, b.epoch ?? 0) } : {}),
  }
}

/** A print of all the work in a copy (answers and per-question records; settings and save stamps left out). */
export function optWorkPrint(p: OptProgress): string {
  const out = printer()
  for (const a of p.attempts) out.add('a', a.qid, a.t, a.choice, a.correct, a.confidence, !!a.skipped, a.why ?? '', a.wu ?? 0)
  for (const [id, s] of Object.entries(p.q)) {
    const srs = s.srs ? [s.srs.box, s.srs.due, !!s.srs.hot] : null
    out.add('q', id, s.u, s.note ?? '', s.nu ?? 0, !!s.bookmarked, s.flag ? [s.flag.text, s.flag.t] : null, srs, !!s.mastered)
  }
  return out.done()
}

/** Whether `mine` holds anything `theirs` lacks: a record missing there or strictly newer here. */
export function optHasMore(mine: OptProgress, theirs: OptProgress): boolean {
  const em = mine.epoch ?? 0
  const et = theirs.epoch ?? 0
  if (em !== et) return em > et
  if ((mine.settingsAt ?? 0) > (theirs.settingsAt ?? 0)) return true
  for (const [id, s] of Object.entries(mine.q)) {
    const o = theirs.q[id]
    if (!o || s.u > o.u) return true
  }
  const answers = new Map(theirs.attempts.map((a) => [`${a.qid}|${a.t}`, a]))
  for (const a of mine.attempts) {
    const o = answers.get(`${a.qid}|${a.t}`)
    if (!o || (a.wu ?? 0) > (o.wu ?? 0)) return true
  }
  return false
}

/** Per question: how many tries, whether the first was right, and the latest result. Skips are not tries. */
export function summarizeOpt(p: OptProgress): Map<string, OptSummary> {
  if (cacheFor === p.attempts) return cache
  const m = new Map<string, OptSummary>()
  for (const a of p.attempts) {
    if (a.correct === null) continue
    const prev = m.get(a.qid)
    m.set(a.qid, {
      attempts: (prev?.attempts ?? 0) + 1,
      firstCorrect: prev ? prev.firstCorrect : a.correct,
      status: a.correct ? 'correct' : 'wrong',
    })
  }
  cacheFor = p.attempts
  cache = m
  return m
}
let cacheFor: OptAttempt[] | null = null
let cache = new Map<string, OptSummary>()

function patchQ(q: OptProgress['q'], qid: string, patch: Partial<OptQState>, u: number = Date.now()): OptProgress['q'] {
  const next: OptQState = { ...q[qid], ...patch, u }
  for (const k of Object.keys(next) as (keyof OptQState)[]) {
    if (k !== 'u' && (next[k] === undefined || next[k] === false || next[k] === '')) delete next[k]
  }
  // an emptied record stays as { u } so that merging does not bring the old one back
  return { ...q, [qid]: next }
}

/** One answer applied: logged, and the question moved along the revision ladder. Pure, so it can be tested. */
export function applyOptAnswer(
  p: OptProgress,
  qid: string,
  choice: Choice,
  correct: boolean,
  confidence: Confidence | null,
  t: number = Date.now(),
): OptProgress {
  const { srs, mastered } = nextSrs(p.q[qid] ?? {}, correct, confidence, dayNumber(t))
  return {
    ...p,
    attempts: [...p.attempts, { qid, t, choice, correct, confidence }],
    q: patchQ(p.q, qid, { srs, mastered }, t),
  }
}

/**
 * Ids due for revision today or earlier, most urgent first: mistakes made while "Sure", then by how late each
 * is RELATIVE to its gap, as `dueQuestions` orders the UPSC queue. Sorting by plain due date made a fresh
 * mistake one day late wait behind every older question a few days late.
 */
export function dueOptIds(p: OptProgress, today: number = dayNumber()): string[] {
  const urgency = (s: Srs) => (today - s.due + 1) / INTERVALS[Math.min(Math.max(s.box, 0), INTERVALS.length - 1)]
  return Object.entries(p.q)
    .filter(([, s]) => s.srs && s.srs.due <= today)
    .sort(
      (a, b) =>
        Number(!!b[1].srs!.hot) - Number(!!a[1].srs!.hot) ||
        urgency(b[1].srs!) - urgency(a[1].srs!) ||
        a[1].srs!.due - b[1].srs!.due ||
        a[0].localeCompare(b[0]),
    )
    .map(([id]) => id)
}

// ---------------------------------------------------------------- live state
const disk = createTabStore<OptProgress>({
  key: KEY,
  empty: emptyOptProgress,
  clean: (data) => cleanOptProgress(data, dayNumber()),
  merge: mergeOptProgress,
  hasMore: optHasMore,
})
const mutate = disk.mutate
const saveIdb = disk.saveIdb

/** Load once (both copies, merged) and start listening for other tabs. Safe to call many times. */
export function loadOptProgress(): Promise<void> {
  return disk.load()
}

/**
 * For store.ts only, which runs an import, a reset and their Undo for both stores as one step (one undo
 * copy, checked and put back together): fold in other tabs' saves, and swap in a whole new copy.
 */
export const optDisk = {
  sync: disk.sync,
  replace(next: OptProgress) {
    mutate(() => next)
    saveIdb()
  },
}

/** Be told of every change (used by cloud sync). */
export function subscribeOptProgress(cb: () => void): () => void {
  return disk.subscribe(cb)
}

export function getOptProgress(): OptProgress {
  return disk.get()
}

export function useOptProgress(): OptProgress {
  return useSyncExternalStore(disk.subscribe, disk.get)
}

export const optActions = {
  answer(qid: string, choice: Choice, correct: boolean, confidence: Confidence | null) {
    mutate((p) => applyOptAnswer(p, qid, choice, correct, confidence))
  },
  skip(qid: string) {
    mutate((p) => ({ ...p, attempts: [...p.attempts, { qid, t: Date.now(), choice: null, correct: null, confidence: null, skipped: true }] }))
  },
  /** Tag the latest wrong answer to a question with the reason the student gives. */
  tagMistake(qid: string, why: WhyWrong | null) {
    mutate((p) => {
      let idx = -1
      for (let i = p.attempts.length - 1; i >= 0; i--) {
        if (p.attempts[i].qid === qid && p.attempts[i].correct === false) {
          idx = i
          break
        }
      }
      if (idx < 0) return p
      const attempts = [...p.attempts]
      const a: OptAttempt = { ...attempts[idx], wu: Date.now() }
      if (why) a.why = why
      else delete a.why
      attempts[idx] = a
      return { ...p, attempts }
    })
  },
  toggleBookmark(qid: string) {
    mutate((p) => ({ ...p, q: patchQ(p.q, qid, { bookmarked: !p.q[qid]?.bookmarked }) }))
  },
  setNote(qid: string, note: string) {
    mutate((p) => ({ ...p, q: patchQ(p.q, qid, { note: note.trim() ? note : undefined, nu: Date.now() }) }))
  },
  setFlag(qid: string, text: string | null) {
    mutate((p) => ({ ...p, q: patchQ(p.q, qid, { flag: text === null ? undefined : { text, t: Date.now() } }) }))
  },
  setRecall(on: boolean) {
    mutate((p) => ({ ...p, settings: { ...p.settings, recall: on }, settingsAt: Date.now() }))
  },
  /** Take in progress from cloud sync (see the main store's adoptSynced). */
  adoptSynced(remote: OptProgress, how: 'merge' | 'replace') {
    mutate((p) => (how === 'replace' ? { ...remote } : { ...mergeOptProgress(p, remote, { ignoreEpoch: true }), epoch: remote.epoch }))
    saveIdb()
  },
  /**
   * Empty this device's copy before someone else uses it (see the main store's clearDevice, which also
   * removes the one Undo copy both stores share): a new epoch of the device's own so other tabs give way,
   * and `onlyIf` asked about the latest copy.
   */
  async clearDevice(onlyIf?: (p: OptProgress) => boolean): Promise<boolean> {
    disk.sync()
    const now = disk.get()
    if (onlyIf && !onlyIf(now)) return false
    const epoch = Math.max(Date.now(), (now.epoch ?? 0) + 1)
    mutate(() => ({ ...emptyOptProgress(), epoch }))
    saveIdb()
    return true
  },
}
