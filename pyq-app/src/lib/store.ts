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
import { del, get, set } from './kv'
import { cleanOptProgress, emptyOptProgress, getOptProgress, loadOptProgress, mergeOptProgress, optDisk, optWorkPrint, type OptProgress } from './optionStore'
import { cleanProgress, emptyProgress, hasMore, mergeProgress, workPrint, type CleanReport } from './progressData'
import { judge, MOCK_DURATION_MS } from './scoring'
import { recordJudgements } from './statements'
import { dayNumber, nextSrs } from './srs'
import { setPersisted, storageHealth } from './storageHealth'
import { createTabStore } from './tabStore'

export { useStorageHealth, type StorageHealth } from './storageHealth'

const KEY = 'pyq-progress-v1'
/** both stores as they were just before the last import or reset, so it can be undone once */
const UNDO_KEY = 'pyq-progress-before-import'
/** where From the options kept its own undo copy before both went into one record; no longer read */
const OLD_OPT_UNDO_KEY = 'pyq-options-before-import'

/** The saved progress: a localStorage copy and an IndexedDB copy, kept safe across tabs (see tabStore.ts). */
const disk = createTabStore<Progress>({
  key: KEY,
  empty: emptyProgress,
  clean: (data) => cleanProgress(data, undefined, dayNumber()),
  merge: mergeProgress,
  hasMore,
})
const mutate = disk.mutate
const saveIdb = disk.saveIdb
/** If another tab saved since this tab last looked, fold its work into ours first. */
const syncFromDisk = disk.sync

export async function loadProgress(): Promise<void> {
  await disk.load()
  // the options store's separate undo copy from before both were kept together: nothing reads it now
  void del(OLD_OPT_UNDO_KEY).catch(() => undefined)
  if (typeof window === 'undefined') return
  // ask the browser not to clear this site's data when disk space runs low
  try {
    void navigator.storage
      ?.persist?.()
      .then(setPersisted)
      .catch(() => setPersisted(false))
  } catch {
    setPersisted(false)
  }
}

/** Accepts anything and returns a usable, crash-proof Progress, or null if it is not a progress file. */
export function parseProgress(data: unknown, report?: CleanReport): Progress | null {
  return cleanProgress(data, report, dayNumber())
}

export function getProgress(): Progress {
  return disk.get()
}

/**
 * Set by the mentors' dashboard around one aspirant's page: every screen inside then shows that aspirant's
 * progress instead of the person using the app. Read-only by design: actions still act on your own progress.
 */
export const ViewProgressContext = createContext<Progress | null>(null)

export function useProgress(): Progress {
  const viewing = useContext(ViewProgressContext)
  const live = useSyncExternalStore(disk.subscribe, disk.get)
  return viewing ?? live
}

/** Be told of every change (used by cloud sync to know when there is something to send). */
export function subscribeProgress(cb: () => void): () => void {
  return disk.subscribe(cb)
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
    // right but "Fairly sure" in a mock: not queued for the week-later check that practice gives it. A full
    // paper would add about 15 of them at once, on top of its mistakes (third review, learning item 2).
    const queueAs = mode === 'mock' && correct && confidence === 'fair' && !p.q[q.id]?.srs ? null : confidence
    const { srs, mastered } = nextSrs(p.q[q.id] ?? {}, correct, queueAs)
    qmap = patchQ(p.q, q.id, { srs, mastered }, t)
  }
  return { ...p, attempts: [...p.attempts, attempt], q: qmap, drill: recordJudgements(p.drill, q, marks, t) }
}

/** How long Undo stays on offer after an import or reset. */
export const UNDO_WINDOW_MS = 24 * 60 * 60 * 1000

/**
 * What is kept for one Undo: both stores as they were just before an import or reset, and a print of the
 * work in each just after it. Undo stays on offer only while the prints still match, that is, while nothing
 * at all has been done since (an answer, a note, a bookmark, a flag, a drill judgement, a mock, in either
 * store, in any tab). Comparing what is saved, not times, means a wrong or changed device clock cannot keep
 * an Undo on offer that would throw work away.
 */
interface UndoStash {
  at: number
  kind: 'import' | 'reset'
  progress: Progress
  /** workPrint of the progress just after the import or reset */
  after: string
  /** settingsAt just after it: a different value now means a setting was changed since */
  settingsAt?: number
  /** From the options, when the import or reset changed it too */
  options?: { progress: OptProgress; after: string; settingsAt?: number }
}

/** Imports, resets and their Undo take turns, so one never reads the undo copy while another is writing it. */
let undoTurn: Promise<unknown> = Promise.resolve()
function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  const run = undoTurn.then(fn, fn)
  undoTurn = run.catch(() => undefined)
  return run
}

/**
 * Drop the undo copy (both stores' progress from before the last import or reset). Also for whoever empties
 * this device for another person: the copy must not stay behind for them to "undo" into their own account.
 */
export async function forgetUndoCopy() {
  try {
    await del(UNDO_KEY)
  } catch {
    /* ignore */
  }
}

async function readUndo(): Promise<UndoStash | null> {
  let raw: unknown
  try {
    raw = await get(UNDO_KEY)
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Partial<UndoStash>
  const today = dayNumber()
  const progress = cleanProgress(s.progress, undefined, today)
  // a copy without a date or a print was kept by an older version: there is no telling what was done since
  if (!progress || typeof s.at !== 'number' || typeof s.after !== 'string' || (s.kind !== 'import' && s.kind !== 'reset')) {
    await forgetUndoCopy()
    return null
  }
  const out: UndoStash = { at: s.at, kind: s.kind, progress, after: s.after, settingsAt: s.settingsAt }
  if (s.options) {
    const options = cleanOptProgress(s.options.progress, today)
    if (!options || typeof s.options.after !== 'string') {
      await forgetUndoCopy()
      return null
    }
    out.options = { progress: options, after: s.options.after, settingsAt: s.options.settingsAt }
  }
  return out
}

/** Whether an undo copy can no longer be used: a day has passed, or anything has been done since it was kept. */
function lapsed(s: UndoStash): boolean {
  if (Date.now() - s.at > UNDO_WINDOW_MS) return true
  syncFromDisk()
  if (workPrint(disk.get()) !== s.after) return true
  if (!s.options) return false
  optDisk.sync()
  return optWorkPrint(getOptProgress()) !== s.options.after
}

/**
 * The undo on offer, if any. It lapses after a day, and as soon as anything new is done after the import
 * or reset (in either store, in any tab): undoing then would silently throw that work away.
 */
export function undoInfo(): Promise<{ at: number; kind: UndoStash['kind'] } | null> {
  return inTurn(async () => {
    await loadOptProgress()
    const s = await readUndo()
    if (!s) return null
    if (lapsed(s)) {
      await forgetUndoCopy()
      return null
    }
    return { at: s.at, kind: s.kind }
  })
}

/**
 * Replace the progress (and, when `buildOptions` is given, the From the options progress) after keeping
 * both for one Undo. Returns whether the undo copy could be kept: without IndexedDB there is no undo.
 */
function changeWithUndo(
  kind: UndoStash['kind'],
  build: (p: Progress) => Progress,
  buildOptions?: (p: OptProgress) => OptProgress,
): Promise<boolean> {
  return inTurn(async () => {
    await loadOptProgress()
    for (let tries = 0; ; tries++) {
      syncFromDisk()
      optDisk.sync()
      const before = disk.get()
      const optBefore = getOptProgress()
      const next = closeExpiredMocks(build(before))
      const optNext = buildOptions?.(optBefore)
      const stash: UndoStash = { at: Date.now(), kind, progress: before, after: workPrint(next), settingsAt: next.settingsAt }
      if (optNext) stash.options = { progress: optBefore, after: optWorkPrint(optNext), settingsAt: optNext.settingsAt }
      // the copy is put away first, so that closing the tab mid-way cannot leave a reset without its undo
      let kept = await set(UNDO_KEY, stash).then(
        () => true,
        () => false,
      )
      syncFromDisk()
      optDisk.sync()
      if (disk.get() !== before || getOptProgress() !== optBefore) {
        // something was saved while the copy was being put away: take the copy again
        if (tries < 3) continue
        // it keeps changing under us: go ahead with what is here now, without an undo
        await forgetUndoCopy()
        kept = false
        mutate((p) => closeExpiredMocks(build(p)))
        saveIdb()
        if (buildOptions) optDisk.replace(buildOptions(getOptProgress()))
        return kept
      }
      mutate(() => next)
      saveIdb()
      if (optNext) optDisk.replace(optNext)
      return kept
    }
  })
}

// ---------------------------------------------------------------- mocks that run out of time

/**
 * Close a mock and log each answered question as an attempt, in a copy. See actions.submitMock.
 * `byStudent` is false when the store files a mock that ran out of time on its own: the mock then keeps its
 * own "last changed" stamp, so that a copy of the same mock with later answers (made on another device
 * before the time ran out, and not yet seen here) still wins when the two are merged.
 */
function fileMock(p: Progress, id: string, questions: Question[], at: number, byStudent: boolean): Progress {
  const mock = p.mocks.find((m) => m.id === id)
  if (!mock || mock.submittedAt) return p
  const now = Math.min(at, mock.startedAt + mock.durationMs)
  const filed = (m: MockSession): MockSession => (byStudent ? { ...m, submittedAt: now, u: at } : { ...m, submittedAt: now })
  let next: Progress = { ...p, mocks: p.mocks.map((m) => (m.id === id ? filed(m) : m)) }
  const answeredSince = new Set(p.attempts.filter((a) => a.t > now && a.correct !== null).map((a) => a.qid))
  for (const q of questions) {
    const choice = mock.answers[q.id]
    if (!choice) continue
    const after = applyAnswer(next, q, choice, mock.confidence[q.id] ?? null, 'mock', now, id, mock.marks?.[q.id])
    next = answeredSince.has(q.id) ? { ...after, q: next.q } : after
  }
  if (answeredSince.size) next = { ...next, attempts: [...next.attempts].sort((x, y) => x.t - y.t) }
  return next
}

/** Given by the app once the question bank is loaded: the questions of a mock or timed test. */
let questionsOfMock: ((m: MockSession) => Question[]) | null = null
let mockTimer: ReturnType<typeof setTimeout> | undefined
/** The open mock page files its own mock the moment time is up; this is how long the store waits for it. */
const MOCK_GRACE_MS = 2000

const ranOut = (m: MockSession, now: number) => !m.submittedAt && now >= m.startedAt + m.durationMs

/** A copy in which every mock whose time is over has been filed, at the moment its time ran out. */
function closeExpiredMocks(p: Progress, now: number = Date.now()): Progress {
  const resolve = questionsOfMock
  if (!resolve) return p
  let next = p
  for (const m of p.mocks) if (ranOut(m, now)) next = fileMock(next, m.id, resolve(m), now, false)
  return next
}

function fileExpiredMocks() {
  const now = Date.now()
  if (questionsOfMock && disk.get().mocks.some((m) => ranOut(m, now))) mutate((p) => closeExpiredMocks(p))
  armMockTimer()
}

/** Wake up when the next running mock's time is over, even if its page is not the one open. */
function armMockTimer() {
  clearTimeout(mockTimer)
  mockTimer = undefined
  let end = Infinity
  for (const m of disk.get().mocks) if (!m.submittedAt) end = Math.min(end, m.startedAt + m.durationMs)
  if (end === Infinity) return
  mockTimer = setTimeout(fileExpiredMocks, Math.min(Math.max(0, end - Date.now()) + MOCK_GRACE_MS, 2 ** 31 - 1))
  // (under Node, in tests: a waiting timer must not keep the process alive)
  ;(mockTimer as { unref?: () => void }).unref?.()
}

/**
 * Call once the question bank is loaded. From then on a mock or timed test whose time has run out is filed
 * and scored wherever the student is: when the app opens, when its tab comes back into view, and at the
 * moment the time is over. Before this, a mock that ran out while the app was closed stayed "in progress",
 * and its answers were missing from the figures and from revision, until its own page was opened.
 */
export function startMockClocks(questionsOf: (m: MockSession) => Question[]) {
  const first = !questionsOfMock
  questionsOfMock = questionsOf
  fileExpiredMocks()
  if (!first) return
  disk.subscribe(armMockTimer)
  if (typeof document === 'undefined') return
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') fileExpiredMocks()
  })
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
    mutate((p) => fileMock(p, id, questions, Date.now(), true))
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
   * here (the way to combine phone and laptop). `options` is the file's From the options progress, if it
   * has any; it is brought in the same way. Either way both are first kept for one Undo.
   * Resolves to whether that undo copy could be kept (not in a browser without IndexedDB).
   */
  importProgress(incoming: Progress, how: 'replace' | 'merge', options?: OptProgress | null): Promise<boolean> {
    const opt = options ? (cleanOptProgress(options, dayNumber()) ?? options) : null
    return changeWithUndo(
      'import',
      (p) =>
        how === 'merge'
          ? // a mock in the file whose time is over is filed first, as its own device would have on opening
            { ...mergeProgress(p, closeExpiredMocks(incoming), { ignoreEpoch: true }), epoch: p.epoch }
          : { ...incoming, epoch: Date.now(), deletedMocks: undefined },
      opt
        ? (p) => (how === 'merge' ? { ...mergeOptProgress(p, opt, { ignoreEpoch: true }), epoch: p.epoch } : { ...opt, epoch: Date.now() })
        : undefined,
    )
  },
  /**
   * Put both stores back to how they were just before the last import or reset. Refuses (false) if anything
   * has been done since, so it can never throw work away. A setting changed since then is kept as it is now.
   */
  undoImport(): Promise<boolean> {
    return inTurn(async () => {
      await loadOptProgress()
      const s = await readUndo()
      if (!s) return false
      // checked here, with no pause before the restore: another tab may have done something since the
      // button was shown
      if (lapsed(s)) {
        await forgetUndoCopy()
        return false
      }
      const now = disk.get()
      const settings = now.settingsAt !== s.settingsAt ? { settings: now.settings, settingsAt: now.settingsAt } : {}
      mutate(() => closeExpiredMocks({ ...s.progress, epoch: Date.now(), ...settings }))
      saveIdb()
      if (s.options) {
        const opt = getOptProgress()
        const optSettings = opt.settingsAt !== s.options.settingsAt ? { settings: opt.settings, settingsAt: opt.settingsAt } : {}
        optDisk.replace({ ...s.options.progress, epoch: Date.now(), ...optSettings })
      }
      await forgetUndoCopy()
      return true
    })
  },
  /**
   * Delete all answers and per-question records in both stores (settings stay), keeping them for one Undo.
   * Resolves to whether that undo copy could be kept.
   */
  resetAll(): Promise<boolean> {
    return changeWithUndo(
      'reset',
      (p) => ({ ...emptyProgress(), settings: p.settings, settingsAt: p.settingsAt, epoch: Date.now() }),
      (p) => ({ ...emptyOptProgress(), settings: p.settings, settingsAt: p.settingsAt, epoch: Date.now() }),
    )
  },

  /**
   * Take in progress from cloud sync. 'merge' joins it with anything answered while the sync ran (and takes
   * the server's epoch); 'replace' is for when another device reset or replaced this person's progress.
   */
  adoptSynced(remote: Progress, how: 'merge' | 'replace') {
    mutate((p) =>
      closeExpiredMocks(how === 'replace' ? { ...remote } : { ...mergeProgress(p, remote, { ignoreEpoch: true }), epoch: remote.epoch }),
    )
    saveIdb()
  },

  /**
   * Empty this device's copy so that the next person to use it finds nothing of the last one: used by
   * "Sign out and remove my progress from this device" and when a second person removes the first one's
   * progress (cloud/account.ts, which also unlinks the device first so this is never sent as a reset).
   * - The empty copy gets a new epoch of the device's own, so a tab left open on the old progress gives way
   *   to it. Without that the other tab would hold "more" than the emptied copy and save the old progress
   *   straight back (see tabStore.ts).
   * - The Undo copy (both stores' progress from before an import or reset) goes too: otherwise the next
   *   person could press "Undo" and get the last one's progress.
   * - `onlyIf` is asked about the very latest copy (other tabs' saves included) at the moment of clearing;
   *   if it says no, nothing is touched and false is returned.
   */
  async clearDevice(onlyIf?: (p: Progress) => boolean): Promise<boolean> {
    syncFromDisk()
    const now = disk.get()
    if (onlyIf && !onlyIf(now)) return false
    const epoch = Math.max(Date.now(), (now.epoch ?? 0) + 1)
    mutate(() => ({ ...emptyProgress(), epoch }))
    saveIdb()
    await forgetUndoCopy()
    return true
  },
}

/** The raw saved data, for the "download my data" escape hatch when something has gone wrong. */
export function rawSavedData(): string {
  // when localStorage is full its copy is out of date; what this tab holds is newer
  if (storageHealth().localFailed) return JSON.stringify(disk.get())
  try {
    return localStorage.getItem(KEY) ?? JSON.stringify(disk.get())
  } catch {
    return JSON.stringify(disk.get())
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
