import { del, get, set } from 'idb-keyval'
import { createContext, useContext, useSyncExternalStore } from 'react'
import type {
  Attempt,
  Choice,
  Confidence,
  DrillState,
  Mark,
  MockSession,
  WhyWrong,
  Mode,
  Progress,
  QState,
  QStatus,
  Question,
  Settings,
} from '../types'
import { cleanProgress, emptyProgress, mergeProgress, type CleanReport } from './progressData'
import { judge, MOCK_DURATION_MS } from './scoring'
import { recordJudgements } from './statements'
import { nextSrs } from './srs'

const KEY = 'pyq-progress-v1'
/** the state just before the last import or reset, so it can be undone once */
const UNDO_KEY = 'pyq-progress-before-import'

let state: Progress = emptyProgress()
const listeners = new Set<() => void>()
let idbTimer: ReturnType<typeof setTimeout> | undefined
/** savedAt of the copy this tab last wrote or read; a newer one in storage means another tab saved */
let knownSavedAt = 0

/** Storage health, shown as a warning when saving fails. */
export interface StorageHealth {
  /** localStorage refused the last save (usually because it is full) */
  localFailed: boolean
  /** whether the browser agreed not to clear this site's data on its own */
  persisted: boolean | null
}
let health: StorageHealth = { localFailed: false, persisted: null }
const healthListeners = new Set<() => void>()
function setHealth(patch: Partial<StorageHealth>) {
  health = { ...health, ...patch }
  healthListeners.forEach((l) => l())
}
export function useStorageHealth(): StorageHealth {
  return useSyncExternalStore(
    (cb) => {
      healthListeners.add(cb)
      return () => healthListeners.delete(cb)
    },
    () => health,
  )
}

/**
 * Two copies, each stamped with savedAt:
 * - localStorage, written synchronously on every change, so nothing is lost if the tab closes at once;
 * - IndexedDB, written shortly after, which has far more room if localStorage ever fills up.
 * On load the two are merged, so neither can roll the other back.
 */
function saveLocal() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
    if (health.localFailed) setHealth({ localFailed: false })
  } catch {
    // full or unavailable: the IndexedDB copy still holds everything, but say so
    if (!health.localFailed) setHealth({ localFailed: true })
  }
}

function saveIdb() {
  clearTimeout(idbTimer)
  idbTimer = undefined
  set(KEY, state).catch(() => {
    /* unavailable: the localStorage copy still holds it */
  })
}

function readLocal(): Progress | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? cleanProgress(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

/** If another tab saved since this tab last looked, fold its work into ours first. */
function syncFromDisk(): boolean {
  const disk = readLocal()
  if (!disk || (disk.savedAt ?? 0) <= knownSavedAt) return false
  state = mergeProgress(state, disk)
  knownSavedAt = disk.savedAt ?? 0
  return true
}

function notify() {
  listeners.forEach((l) => l())
}

/** Every change goes through here: pick up other tabs' work, apply the change, save both copies. */
function mutate(fn: (p: Progress) => Progress) {
  syncFromDisk()
  state = { ...fn(state), savedAt: Math.max(Date.now(), knownSavedAt + 1) }
  knownSavedAt = state.savedAt!
  saveLocal()
  notify()
  clearTimeout(idbTimer)
  idbTimer = setTimeout(saveIdb, 400)
}

export async function loadProgress(): Promise<void> {
  let fromIdb: Progress | null = null
  try {
    fromIdb = cleanProgress(await get(KEY))
  } catch {
    /* ignore */
  }
  const fromLocal = readLocal()
  state = fromIdb && fromLocal ? mergeProgress(fromIdb, fromLocal) : (fromIdb ?? fromLocal ?? emptyProgress())
  knownSavedAt = state.savedAt ?? 0

  if (typeof window === 'undefined') return
  const flush = () => idbTimer && saveIdb()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
    // back on a tab that was left open: pick up anything saved elsewhere meanwhile
    else if (syncFromDisk()) notify()
  })
  window.addEventListener('pagehide', flush)
  // another tab saved: show its work here straight away
  window.addEventListener('storage', (e) => {
    if (e.key === KEY && syncFromDisk()) notify()
  })
  // ask the browser not to clear this site's data when disk space runs low
  navigator.storage
    ?.persist?.()
    .then((granted) => setHealth({ persisted: granted }))
    .catch(() => setHealth({ persisted: false }))
}

/** Accepts anything and returns a usable, crash-proof Progress, or null if it is not a progress file. */
export function parseProgress(data: unknown, report?: CleanReport): Progress | null {
  return cleanProgress(data, report)
}

export function getProgress(): Progress {
  return state
}

/**
 * Set by the mentors' dashboard around one aspirant's page: every screen inside then shows that aspirant's
 * progress instead of the person using the app. Read-only by design: actions still act on your own progress.
 */
export const ViewProgressContext = createContext<Progress | null>(null)

export function useProgress(): Progress {
  const viewing = useContext(ViewProgressContext)
  const live = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )
  return viewing ?? live
}

/** Be told of every change (used by cloud sync to know when there is something to send). */
export function subscribeProgress(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

function patchQ(q: Progress['q'], qid: string, patch: Partial<QState>, u: number = Date.now()): Progress['q'] {
  const next: QState = { ...q[qid], ...patch, u }
  for (const k of Object.keys(next) as (keyof QState)[]) {
    if (next[k] === undefined || next[k] === false || next[k] === '') delete next[k]
  }
  // an emptied record stays as { u } so that merging with another tab does not bring the old one back
  return { ...q, [qid]: next }
}

/** Apply one answer to a Progress value. Pure, so it can be tested and batched. */
export function applyAnswer(
  p: Progress,
  q: Question,
  choice: Choice | null,
  confidence: Confidence | null,
  mode: Mode,
  t: number,
  mockId?: string,
  marks?: Record<string, Mark>,
): Progress {
  const correct = judge(q, choice)
  const attempt: Attempt = { qid: q.id, t, choice, correct, confidence, mode }
  if (mockId) attempt.mockId = mockId
  if (marks && Object.keys(marks).length) attempt.marks = marks
  let qmap = p.q
  if (correct !== null) {
    const { srs, mastered } = nextSrs(p.q[q.id] ?? {}, correct, confidence)
    qmap = patchQ(p.q, q.id, { srs, mastered }, t)
  }
  return { ...p, attempts: [...p.attempts, attempt], q: qmap, drill: recordJudgements(p.drill, q, marks, t) }
}

/** How long Undo stays on offer after an import or reset. */
export const UNDO_WINDOW_MS = 24 * 60 * 60 * 1000

interface UndoStash {
  at: number
  kind: 'import' | 'reset'
  progress: Progress
}

async function stashForUndo(kind: UndoStash['kind']) {
  try {
    await set(UNDO_KEY, { at: Date.now(), kind, progress: { ...state } } satisfies UndoStash)
  } catch {
    /* without IndexedDB there is simply no undo */
  }
}

/**
 * The undo on offer, if any. It lapses after a day, and as soon as a new answer is given after the
 * import or reset: undoing then would silently throw that work away.
 */
export async function undoInfo(): Promise<{ at: number; kind: UndoStash['kind'] } | null> {
  let raw: unknown
  try {
    raw = await get(UNDO_KEY)
  } catch {
    return null
  }
  if (!raw) return null
  const s = raw as Partial<UndoStash>
  const stale =
    typeof s.at !== 'number' || // saved by an older version, with no date: cannot tell how old it is
    Date.now() - s.at > UNDO_WINDOW_MS ||
    state.attempts.some((a) => a.t > s.at!)
  if (stale || (s.kind !== 'import' && s.kind !== 'reset')) {
    try {
      await del(UNDO_KEY)
    } catch {
      /* ignore */
    }
    return null
  }
  return { at: s.at!, kind: s.kind }
}

export const actions = {
  answer(q: Question, choice: Choice, confidence: Confidence | null, mode: Mode, marks?: Record<string, Mark>) {
    mutate((p) => applyAnswer(p, q, choice, confidence, mode, Date.now(), undefined, marks))
  },
  /** The student moved past a question without answering it: a decision worth counting. */
  skip(q: Question, mode: Mode) {
    mutate((p) => {
      const t = Date.now()
      return { ...p, attempts: [...p.attempts, { qid: q.id, t, choice: null, correct: null, confidence: null, mode, skipped: true }] }
    })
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
      const a = { ...attempts[idx], wu: Date.now() }
      if (why) a.why = why
      else delete a.why
      attempts[idx] = a
      return { ...p, attempts }
    })
  },
  /**
   * CSAT revision answered on a fresh problem of the same type: the answer is logged for the fresh
   * question, and its result moves the ORIGINAL question along its revision ladder. The fresh problem
   * gets no revision entry of its own: if it is missed, the original stays due and a different fresh
   * problem is served next time, so one due item never turns into two.
   */
  answerTwin(q: Question, original: Question, choice: Choice, confidence: Confidence | null, marks?: Record<string, Mark>) {
    mutate((p) => {
      const t = Date.now()
      const correct = judge(q, choice)
      const attempt: Attempt = { qid: q.id, t, choice, correct, confidence, mode: 'revision', forQid: original.id }
      if (marks && Object.keys(marks).length) attempt.marks = marks
      let next: Progress = { ...p, attempts: [...p.attempts, attempt], drill: recordJudgements(p.drill, q, marks, t) }
      if (correct !== null) {
        const { srs, mastered } = nextSrs(next.q[original.id] ?? {}, correct, confidence)
        next = { ...next, q: patchQ(next.q, original.id, { srs, mastered }, t) }
      }
      return next
    })
  },
  /** One statement judged in the drill. */
  judgeStatement(id: string, ok: boolean) {
    mutate((p) => {
      const cur = p.drill?.[id]
      const rec: DrillState = { r: (cur?.r ?? 0) + (ok ? 1 : 0), w: (cur?.w ?? 0) + (ok ? 0 : 1), t: Date.now(), ok }
      return { ...p, drill: { ...(p.drill ?? {}), [id]: rec } }
    })
  },
  setNote(qid: string, note: string) {
    mutate((p) => ({ ...p, q: patchQ(p.q, qid, { note: note.trim() ? note : undefined, nu: Date.now() }) }))
  },
  toggleBookmark(qid: string) {
    mutate((p) => ({ ...p, q: patchQ(p.q, qid, { bookmarked: !p.q[qid]?.bookmarked }) }))
  },
  setFlag(qid: string, text: string | null) {
    mutate((p) => ({ ...p, q: patchQ(p.q, qid, { flag: text === null ? undefined : { text, t: Date.now() } }) }))
  },
  removeFromRevision(qid: string) {
    mutate((p) => ({ ...p, q: patchQ(p.q, qid, { srs: undefined }) }))
  },

  /** Start a full paper, or (with `test`) a timed test on the given questions. */
  startMock(paperKey: string, test?: Pick<MockSession, 'ids' | 'section' | 'title' | 'durationMs'>): MockSession {
    const mock: MockSession = {
      id: `${paperKey}-${Date.now().toString(36)}`,
      paperKey,
      startedAt: Date.now(),
      durationMs: MOCK_DURATION_MS,
      ...(test ?? {}),
      answers: {},
      confidence: {},
      review: {},
      cursor: 0,
    }
    mock.u = mock.startedAt
    mutate((p) => ({ ...p, mocks: [...p.mocks, mock] }))
    return mock
  },
  updateMock(id: string, fn: (m: MockSession) => MockSession) {
    mutate((p) => ({ ...p, mocks: p.mocks.map((m) => (m.id === id && !m.submittedAt ? { ...fn(m), u: Date.now() } : m)) }))
  },
  /**
   * Close the mock and log every answered question as an attempt. A mock that ran out of time while
   * closed is filed at its end time; answers given elsewhere since then stay the latest result, and
   * do not have their revision step overwritten by the older mock answer.
   */
  submitMock(id: string, questions: Question[]) {
    mutate((p) => {
      const mock = p.mocks.find((m) => m.id === id)
      if (!mock || mock.submittedAt) return p
      const now = Math.min(Date.now(), mock.startedAt + mock.durationMs)
      let next: Progress = { ...p, mocks: p.mocks.map((m) => (m.id === id ? { ...m, submittedAt: now, u: Date.now() } : m)) }
      const answeredSince = new Set(p.attempts.filter((a) => a.t > now && a.correct !== null).map((a) => a.qid))
      for (const q of questions) {
        const choice = mock.answers[q.id]
        if (!choice) continue
        const after = applyAnswer(next, q, choice, mock.confidence[q.id] ?? null, 'mock', now, id, mock.marks?.[q.id])
        next = answeredSince.has(q.id) ? { ...after, q: next.q } : after
      }
      if (answeredSince.size) next = { ...next, attempts: [...next.attempts].sort((x, y) => x.t - y.t) }
      return next
    })
  },
  deleteMock(id: string) {
    mutate((p) => ({
      ...p,
      mocks: p.mocks.filter((m) => m.id !== id),
      attempts: p.attempts.filter((a) => a.mockId !== id),
      deletedMocks: [...new Set([...(p.deletedMocks ?? []), id])],
    }))
  },

  setSettings(patch: Partial<Settings>) {
    mutate((p) => ({ ...p, settings: { ...p.settings, ...patch }, settingsAt: Date.now() }))
  },

  /**
   * Bring in a backup. 'replace' swaps everything for the file; 'merge' adds the file's work to what is
   * here (the way to combine phone and laptop). Either way the current state is kept for one Undo.
   */
  async importProgress(incoming: Progress, how: 'replace' | 'merge') {
    syncFromDisk()
    await stashForUndo('import')
    if (how === 'merge') {
      mutate((p) => ({ ...mergeProgress(p, incoming, { ignoreEpoch: true }), epoch: p.epoch }))
    } else {
      mutate(() => ({ ...incoming, epoch: Date.now(), deletedMocks: undefined }))
    }
    saveIdb()
  },
  async undoImport(): Promise<boolean> {
    syncFromDisk()
    // re-check: another tab may have answered something since the button was shown
    if (!(await undoInfo())) return false
    let before: Progress | null = null
    try {
      before = cleanProgress(((await get(UNDO_KEY)) as UndoStash | undefined)?.progress)
    } catch {
      /* ignore */
    }
    if (!before) return false
    const restored = before
    mutate(() => ({ ...restored, epoch: Date.now() }))
    saveIdb()
    try {
      await del(UNDO_KEY)
    } catch {
      /* ignore */
    }
    return true
  },
  async resetAll() {
    syncFromDisk()
    await stashForUndo('reset')
    mutate((p) => ({ ...emptyProgress(), settings: p.settings, settingsAt: p.settingsAt, epoch: Date.now() }))
    saveIdb()
  },

  /**
   * Take in progress from cloud sync. 'merge' joins it with anything answered while the sync ran (and takes
   * the server's epoch); 'replace' is for when another device reset or replaced this person's progress.
   */
  adoptSynced(remote: Progress, how: 'merge' | 'replace') {
    mutate((p) => (how === 'replace' ? { ...remote } : { ...mergeProgress(p, remote, { ignoreEpoch: true }), epoch: remote.epoch }))
    saveIdb()
  },

  /**
   * Empty this device's copy so that the next person to use it finds nothing of the last one: used by
   * "Sign out and remove my progress from this device" and when a second person removes the first one's
   * progress (cloud/account.ts, which also unlinks the device first so this is never sent as a reset).
   * - The empty copy gets a new epoch of the device's own, so a tab left open on the old progress gives way
   *   to it instead of bringing the old progress back with its next save.
   * - The Undo copy goes too: otherwise the next person could press "Undo" and get the last one's progress.
   * - `onlyIf` is asked about the very latest copy (other tabs' saves included) at the moment of clearing;
   *   if it says no, nothing is touched and false is returned.
   */
  async clearDevice(onlyIf?: (p: Progress) => boolean): Promise<boolean> {
    syncFromDisk()
    if (onlyIf && !onlyIf(state)) return false
    const epoch = Math.max(Date.now(), (state.epoch ?? 0) + 1)
    mutate(() => ({ ...emptyProgress(), epoch }))
    saveIdb()
    try {
      await del(UNDO_KEY)
    } catch {
      /* without IndexedDB there was no undo copy either */
    }
    return true
  },
}

/** The raw saved data, for the "download my data" escape hatch when something has gone wrong. */
export function rawSavedData(): string {
  // when localStorage is full its copy is out of date; what this tab holds is newer
  if (health.localFailed) return JSON.stringify(state)
  try {
    return localStorage.getItem(KEY) ?? JSON.stringify(state)
  } catch {
    return JSON.stringify(state)
  }
}

export interface QSummary {
  attempts: number
  /** the first scored answer to this question: the honest measure of what you knew */
  first: Attempt
  last: Attempt
  /** latest result: what is still to fix */
  status: QStatus
  /** whether the first answer was right */
  firstCorrect: boolean
}

let summaryFor: Attempt[] | undefined
let summaryCache = new Map<string, QSummary>()

/**
 * First and latest result, and attempt count, per question. Cached until attempts change.
 * A fresh CSAT problem solved in place of a due question also counts as the latest result of that
 * question (not its first), so clearing it through fresh problems takes it off "My mistakes".
 */
export function summarize(p: Progress): Map<string, QSummary> {
  if (summaryFor === p.attempts) return summaryCache
  const m = new Map<string, QSummary>()
  for (const a of p.attempts) {
    if (a.correct === null) continue
    const prev = m.get(a.qid)
    m.set(a.qid, {
      attempts: (prev?.attempts ?? 0) + 1,
      first: prev?.first ?? a,
      last: a,
      status: a.correct ? 'correct' : 'wrong',
      firstCorrect: prev ? prev.firstCorrect : a.correct,
    })
    const orig = a.forQid ? m.get(a.forQid) : undefined
    if (orig) m.set(a.forQid!, { ...orig, last: a, status: a.correct ? 'correct' : 'wrong' })
  }
  summaryFor = p.attempts
  summaryCache = m
  return m
}

export function statusOf(p: Progress, qid: string): QStatus {
  return summarize(p).get(qid)?.status ?? 'unattempted'
}
