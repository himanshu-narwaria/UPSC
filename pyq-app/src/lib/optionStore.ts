import { del, get, set } from 'idb-keyval'
import { useSyncExternalStore } from 'react'
import type { Choice, Confidence } from '../types'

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
}

export interface OptProgress {
  version: 1
  attempts: OptAttempt[]
  /** qid -> { on, u }: the latest change wins when merging */
  bookmarks: Record<string, { on: boolean; u: number }>
  settings: { recall?: boolean }
  settingsAt?: number
  savedAt?: number
}

export interface OptSummary {
  attempts: number
  firstCorrect: boolean
  status: 'correct' | 'wrong'
}

const KEY = 'pyq-options-v1'
const UNDO_KEY = 'pyq-options-before-import'

export function emptyOptProgress(): OptProgress {
  return { version: 1, attempts: [], bookmarks: {}, settings: {} }
}

const CHOICE = new Set(['a', 'b', 'c', 'd'])
const CONF = new Set(['sure', 'fair', 'guess'])

/** Anything in, a safe OptProgress out (or null when it is not one). Damaged records are dropped. */
export function cleanOptProgress(data: unknown): OptProgress | null {
  if (!data || typeof data !== 'object') return null
  const d = data as Partial<OptProgress>
  if (!Array.isArray(d.attempts)) return null
  const attempts: OptAttempt[] = []
  for (const a of d.attempts as Partial<OptAttempt>[]) {
    if (!a || typeof a.qid !== 'string' || typeof a.t !== 'number') continue
    const choice = a.choice && CHOICE.has(a.choice) ? a.choice : null
    const confidence = a.confidence && CONF.has(a.confidence) ? a.confidence : null
    const correct = typeof a.correct === 'boolean' ? a.correct : null
    const rec: OptAttempt = { qid: a.qid, t: a.t, choice, correct, confidence }
    if (a.skipped) rec.skipped = true
    attempts.push(rec)
  }
  attempts.sort((x, y) => x.t - y.t)
  const bookmarks: OptProgress['bookmarks'] = {}
  if (d.bookmarks && typeof d.bookmarks === 'object') {
    for (const [k, v] of Object.entries(d.bookmarks)) {
      if (v && typeof v === 'object' && typeof v.u === 'number') bookmarks[k] = { on: !!v.on, u: v.u }
    }
  }
  const settings = d.settings && typeof d.settings === 'object' ? { recall: !!d.settings.recall } : {}
  return {
    version: 1,
    attempts,
    bookmarks,
    settings,
    settingsAt: typeof d.settingsAt === 'number' ? d.settingsAt : undefined,
    savedAt: typeof d.savedAt === 'number' ? d.savedAt : undefined,
  }
}

/** Everything on both sides kept: attempts joined (one per question and moment), latest bookmark and settings win. */
export function mergeOptProgress(a: OptProgress, b: OptProgress): OptProgress {
  const seen = new Set<string>()
  const attempts: OptAttempt[] = []
  for (const x of [...a.attempts, ...b.attempts]) {
    const k = `${x.qid}|${x.t}`
    if (seen.has(k)) continue
    seen.add(k)
    attempts.push(x)
  }
  attempts.sort((x, y) => x.t - y.t)
  const bookmarks = { ...a.bookmarks }
  for (const [k, v] of Object.entries(b.bookmarks)) if (!bookmarks[k] || bookmarks[k].u < v.u) bookmarks[k] = v
  const bNewer = (b.settingsAt ?? 0) > (a.settingsAt ?? 0)
  return {
    version: 1,
    attempts,
    bookmarks,
    settings: bNewer ? b.settings : a.settings,
    settingsAt: Math.max(a.settingsAt ?? 0, b.settingsAt ?? 0) || undefined,
    savedAt: Math.max(a.savedAt ?? 0, b.savedAt ?? 0) || undefined,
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
    mutate((p) => ({ ...p, attempts: [...p.attempts, { qid, t: Date.now(), choice, correct, confidence }] }))
  },
  skip(qid: string) {
    mutate((p) => ({ ...p, attempts: [...p.attempts, { qid, t: Date.now(), choice: null, correct: null, confidence: null, skipped: true }] }))
  },
  toggleBookmark(qid: string) {
    mutate((p) => ({ ...p, bookmarks: { ...p.bookmarks, [qid]: { on: !p.bookmarks[qid]?.on, u: Date.now() } } }))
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
    mutate((p) => (how === 'merge' ? mergeOptProgress(p, incoming) : { ...incoming }))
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
    mutate(() => restored)
    saveIdb()
    await optActions.forgetUndo()
  },
  /** Clear answers and bookmarks (called alongside "Delete all my progress"); kept for one undo. */
  async reset() {
    await loadOptProgress()
    syncFromDisk()
    try {
      await set(UNDO_KEY, state)
    } catch {
      /* ignore */
    }
    mutate((p) => ({ ...emptyOptProgress(), settings: p.settings, settingsAt: p.settingsAt }))
    saveIdb()
  },
}
