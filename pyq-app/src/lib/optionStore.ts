import { del, get, set } from 'idb-keyval'
import { useSyncExternalStore } from 'react'
import type { Choice, Confidence, Srs, WhyWrong } from '../types'
import { dayNumber, INTERVALS, nextSrs } from './srs'

/**
 * Progress on the "From the options" practice questions. Kept apart from the main progress on purpose:
 * these are AI-written questions, so they must never touch UPSC coverage, accuracy, streaks, revision or
 * mock figures. Same safety as the main store: a localStorage copy written at once, an IndexedDB copy
 * shortly after, merged on load, and other tabs' saves folded in before every change.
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
const UNDO_KEY = 'pyq-options-before-import'

export function emptyOptProgress(): OptProgress {
  return { version: 1, attempts: [], q: {}, settings: {} }
}

const CHOICE = new Set(['a', 'b', 'c', 'd'])
const CONF = new Set(['sure', 'fair', 'guess'])
const WHY = new Set(['unknown', 'confused', 'misread', 'overthought', 'slip'])
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Anything in, a safe OptProgress out (or null when it is not one). Damaged records are dropped. */
export function cleanOptProgress(data: unknown): OptProgress | null {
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
      if (isObj(raw.srs) && typeof raw.srs.box === 'number' && typeof raw.srs.due === 'number') {
        s.srs = { box: raw.srs.box, due: raw.srs.due }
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
let state: OptProgress = emptyOptProgress()
let knownSavedAt = 0
let idbTimer: ReturnType<typeof setTimeout> | undefined
let loaded: Promise<void> | null = null
const listeners = new Set<() => void>()

function readLocal(): OptProgress | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? cleanOptProgress(JSON.parse(raw)) : null
  } catch {
    return null
  }
}
function saveLocal() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* the IndexedDB copy still holds it */
  }
}
function saveIdb() {
  clearTimeout(idbTimer)
  idbTimer = undefined
  set(KEY, state).catch(() => {
    /* the localStorage copy still holds it */
  })
}
function syncFromDisk(): boolean {
  const disk = readLocal()
  if (!disk || (disk.savedAt ?? 0) <= knownSavedAt) return false
  state = mergeOptProgress(state, disk)
  knownSavedAt = disk.savedAt ?? 0
  return true
}
function notify() {
  listeners.forEach((l) => l())
}
function mutate(fn: (p: OptProgress) => OptProgress) {
  syncFromDisk()
  state = { ...fn(state), savedAt: Math.max(Date.now(), knownSavedAt + 1) }
  knownSavedAt = state.savedAt!
  saveLocal()
  notify()
  clearTimeout(idbTimer)
  idbTimer = setTimeout(saveIdb, 400)
}

/** Load once (both copies, merged) and start listening for other tabs. Safe to call many times. */
export function loadOptProgress(): Promise<void> {
  if (loaded) return loaded
  loaded = (async () => {
    let fromIdb: OptProgress | null = null
    try {
      fromIdb = cleanOptProgress(await get(KEY))
    } catch {
      /* ignore */
    }
    const fromLocal = readLocal()
    state = fromIdb && fromLocal ? mergeOptProgress(fromIdb, fromLocal) : (fromIdb ?? fromLocal ?? emptyOptProgress())
    knownSavedAt = state.savedAt ?? 0
    notify()
    if (typeof window === 'undefined') return
    const flush = () => idbTimer && saveIdb()
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush()
      else if (syncFromDisk()) notify()
    })
    window.addEventListener('pagehide', flush)
    window.addEventListener('storage', (e) => {
      if (e.key === KEY && syncFromDisk()) notify()
    })
  })()
  return loaded
}

/** Be told of every change (used by cloud sync). */
export function subscribeOptProgress(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function getOptProgress(): OptProgress {
  return state
}

export function useOptProgress(): OptProgress {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )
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
  /** From a backup file: 'merge' keeps both sides, 'replace' takes the file. The current state is kept for undo. */
  async importFrom(incoming: OptProgress, how: 'merge' | 'replace') {
    await loadOptProgress()
    syncFromDisk()
    try {
      await set(UNDO_KEY, state)
    } catch {
      /* no undo without IndexedDB */
    }
    mutate((p) =>
      how === 'merge' ? { ...mergeOptProgress(p, incoming, { ignoreEpoch: true }), epoch: p.epoch } : { ...incoming, epoch: Date.now() },
    )
    saveIdb()
  },
  /** An import that brought no answers for this section: nothing here to undo, so drop any older snapshot. */
  async forgetUndo() {
    try {
      await del(UNDO_KEY)
    } catch {
      /* ignore */
    }
  },
  /** Put back the state from just before the last import or reset (called alongside the main undo). */
  async undoImport() {
    let before: OptProgress | null = null
    try {
      before = cleanOptProgress(await get(UNDO_KEY))
    } catch {
      /* ignore */
    }
    if (!before) return
    const restored = before
    mutate(() => ({ ...restored, epoch: Date.now() }))
    saveIdb()
    await optActions.forgetUndo()
  },
  /** Take in progress from cloud sync (see the main store's adoptSynced). */
  adoptSynced(remote: OptProgress, how: 'merge' | 'replace') {
    mutate((p) => (how === 'replace' ? { ...remote } : { ...mergeOptProgress(p, remote, { ignoreEpoch: true }), epoch: remote.epoch }))
    saveIdb()
  },
  /** Empty this device's copy before someone else signs in here. */
  clearDevice() {
    mutate(() => emptyOptProgress())
    saveIdb()
  },
  /** Clear answers and per-question records (called alongside "Delete all my progress"); kept for one undo. */
  async reset() {
    await loadOptProgress()
    syncFromDisk()
    try {
      await set(UNDO_KEY, state)
    } catch {
      /* ignore */
    }
    mutate((p) => ({ ...emptyOptProgress(), settings: p.settings, settingsAt: p.settingsAt, epoch: Date.now() }))
    saveIdb()
  },
}
