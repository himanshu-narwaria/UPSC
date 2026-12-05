import type { Attempt, Choice, Confidence, DrillState, Mark, MockSession, Mode, Progress, QState, Settings, WhyWrong } from '../types'
import { INTERVALS } from './srs'

/**
 * Pure helpers for the saved progress: cleaning untrusted data (storage, imported files) and merging
 * two copies (two open tabs, or a backup from another device). No browser APIs here, so all of it is
 * unit-tested.
 */

export function emptyProgress(): Progress {
  return { version: 1, attempts: [], q: {}, mocks: [], settings: {} }
}

const CHOICES = new Set(['a', 'b', 'c', 'd'])
const CONFIDENCES = new Set(['sure', 'fair', 'guess'])
const MODES = new Set(['practice', 'mock', 'revision'])
const WHYS = new Set(['unknown', 'confused', 'misread', 'overthought', 'slip'])
const SECTION_KINDS = new Set(['gs-mixed', 'csat-rc', 'csat-maths', 'csat-reasoning', 'csat-block'])

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)

function cleanAttempt(v: unknown): Attempt | null {
  if (!isObj(v)) return null
  const qid = str(v.qid)
  const t = num(v.t)
  if (!qid || t === undefined) return null
  const a: Attempt = {
    qid,
    t,
    choice: CHOICES.has(v.choice as string) ? (v.choice as Choice) : null,
    correct: typeof v.correct === 'boolean' ? v.correct : null,
    confidence: CONFIDENCES.has(v.confidence as string) ? (v.confidence as Confidence) : null,
    mode: MODES.has(v.mode as string) ? (v.mode as Mode) : 'practice',
  }
  const mockId = str(v.mockId)
  if (mockId) a.mockId = mockId
  if (isObj(v.marks)) {
    const marks: Record<string, Mark> = {}
    for (const [k, m] of Object.entries(v.marks)) if (m === 't' || m === 'f') marks[k] = m
    if (Object.keys(marks).length) a.marks = marks
  }
  if (v.skipped === true) a.skipped = true
  if (typeof v.why === 'string' && WHYS.has(v.why)) a.why = v.why as WhyWrong
  if (num(v.wu) !== undefined) a.wu = v.wu as number
  const forQid = str(v.forQid)
  if (forQid) a.forQid = forQid
  return a
}

/** Day numbers outside 1 January 2020 to about the year 2500 are not days this app can have set. */
const MIN_DAY = 18_262
const MAX_DAY = 200_000

/**
 * A revision date made safe. A date that is not a real day (a damaged file) becomes "due now". With `pull`,
 * a date is also never later than one full step from today: a question cannot be due later than that unless
 * the device's clock was ahead when it was answered, and it must still come back.
 */
export function cleanDue(due: number, box: number, today?: number, pull = false): number {
  let d = Math.floor(due)
  if (d < MIN_DAY || d > MAX_DAY) d = today ?? MIN_DAY
  if (pull && today !== undefined) d = Math.min(d, today + INTERVALS[box])
  return d
}

/**
 * Whether the device's clock can be taken as right for pulling revision dates back to today: only when
 * most answers are dated before today. If most are dated after it, the clock has more likely been set back
 * (a laptop whose clock battery died starts in some past year), and pulling every date back to that "today"
 * would bring the whole revision queue due at once.
 */
export function clockLooksRight(attempts: { t: number }[], today?: number): boolean {
  if (today === undefined) return false
  const limit = (today + 2) * 86_400_000
  let after = 0
  for (const a of attempts) if (a.t > limit) after++
  return after * 2 < attempts.length
}

function cleanQState(v: unknown, today?: number, pull = false): QState | null {
  if (!isObj(v)) return null
  const s: QState = {}
  if (str(v.note)?.trim()) s.note = v.note as string
  if (num(v.nu) !== undefined) s.nu = v.nu as number
  if (v.bookmarked === true) s.bookmarked = true
  if (isObj(v.flag) && str(v.flag.text) !== undefined) s.flag = { text: v.flag.text as string, t: num(v.flag.t) ?? 0 }
  if (isObj(v.srs) && num(v.srs.box) !== undefined && num(v.srs.due) !== undefined) {
    const box = Math.max(0, Math.min(INTERVALS.length - 1, Math.floor(v.srs.box as number)))
    s.srs = { box, due: cleanDue(v.srs.due as number, box, today, pull) }
    if (v.srs.hot === true) s.srs.hot = true
  }
  if (v.mastered === true) s.mastered = true
  if (num(v.u) !== undefined) s.u = v.u as number
  return s
}

function cleanChoiceMap<T extends string>(v: unknown, allowed: Set<string>): Record<string, T> {
  const out: Record<string, T> = {}
  if (!isObj(v)) return out
  for (const [k, x] of Object.entries(v)) if (typeof x === 'string' && allowed.has(x)) out[k] = x as T
  return out
}

function cleanMock(v: unknown): MockSession | null {
  if (!isObj(v)) return null
  const id = str(v.id)
  const paperKey = str(v.paperKey)
  const startedAt = num(v.startedAt)
  if (!id || !paperKey || startedAt === undefined) return null
  const review: Record<string, boolean> = {}
  if (isObj(v.review)) for (const [k, x] of Object.entries(v.review)) if (x === true) review[k] = true
  const m: MockSession = {
    id,
    paperKey,
    startedAt,
    durationMs: num(v.durationMs) ?? 2 * 60 * 60 * 1000,
    answers: cleanChoiceMap<Choice>(v.answers, CHOICES),
    confidence: cleanChoiceMap<Confidence>(v.confidence, CONFIDENCES),
    review,
    cursor: Math.max(0, Math.floor(num(v.cursor) ?? 0)),
  }
  if (isObj(v.timeOn)) {
    const timeOn: Record<string, number> = {}
    for (const [k, x] of Object.entries(v.timeOn)) if (num(x) !== undefined && (x as number) >= 0) timeOn[k] = x as number
    m.timeOn = timeOn
  }
  if (isObj(v.marks)) {
    const marks: Record<string, Record<string, Mark>> = {}
    for (const [qid, mm] of Object.entries(v.marks)) {
      if (!isObj(mm)) continue
      const one: Record<string, Mark> = {}
      for (const [k, x] of Object.entries(mm)) if (x === 't' || x === 'f') one[k] = x
      if (Object.keys(one).length) marks[qid] = one
    }
    m.marks = marks
  }
  const submittedAt = num(v.submittedAt)
  if (submittedAt !== undefined) m.submittedAt = submittedAt
  if (num(v.u) !== undefined) m.u = v.u as number
  if (Array.isArray(v.ids)) m.ids = v.ids.filter((x): x is string => typeof x === 'string')
  if (typeof v.section === 'string' && SECTION_KINDS.has(v.section)) m.section = v.section as MockSession['section']
  if (str(v.title)) m.title = v.title as string
  return m
}

function cleanSettings(v: unknown): Settings {
  const s: Settings = {}
  if (!isObj(v)) return s
  if (num(v.dailyGoal)) s.dailyGoal = Math.max(1, Math.min(500, Math.floor(v.dailyGoal as number)))
  if (typeof v.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.examDate)) s.examDate = v.examDate
  if (typeof v.recall === 'boolean') s.recall = v.recall
  if (typeof v.reserveNewest === 'boolean') s.reserveNewest = v.reserveNewest
  if (num(v.reserveYears) !== undefined) s.reserveYears = Math.max(0, Math.min(6, Math.floor(v.reserveYears as number)))
  if (typeof v.recallRevision === 'boolean') s.recallRevision = v.recallRevision
  if (typeof v.shortcuts === 'boolean') s.shortcuts = v.shortcuts
  if (num(v.lastBackup) !== undefined) s.lastBackup = v.lastBackup as number
  return s
}

export interface CleanReport {
  /** records dropped because they were damaged */
  dropped: number
}

/**
 * Accepts anything and returns a fully usable Progress, or null if it is not a progress file at all.
 * Damaged records are dropped one by one instead of rejecting the whole file, and nothing that comes
 * out of here can make a screen crash. Pass today's day number (the stores do) to also pull back revision
 * dates set while the device's clock was far ahead: see cleanDue and clockLooksRight.
 */
export function cleanProgress(data: unknown, report: CleanReport = { dropped: 0 }, today?: number): Progress | null {
  if (!isObj(data) || data.version !== 1 || !Array.isArray(data.attempts) || !isObj(data.q)) return null
  const attempts: Attempt[] = []
  for (const a of data.attempts) {
    const c = cleanAttempt(a)
    if (c) attempts.push(c)
    else report.dropped++
  }
  attempts.sort((x, y) => x.t - y.t)
  const pull = clockLooksRight(attempts, today)
  const q: Record<string, QState> = {}
  for (const [k, v] of Object.entries(data.q)) {
    const c = cleanQState(v, today, pull)
    if (c) q[k] = c
    else report.dropped++
  }
  const mocks: MockSession[] = []
  for (const m of Array.isArray(data.mocks) ? data.mocks : []) {
    const c = cleanMock(m)
    if (c) mocks.push(c)
    else report.dropped++
  }
  const out: Progress = {
    version: 1,
    attempts,
    q,
    mocks,
    savedAt: num(data.savedAt) ?? 0,
    settings: cleanSettings(data.settings),
  }
  if (num(data.settingsAt) !== undefined) out.settingsAt = data.settingsAt as number
  if (num(data.epoch) !== undefined) out.epoch = data.epoch as number
  if (Array.isArray(data.deletedMocks)) out.deletedMocks = data.deletedMocks.filter((x): x is string => typeof x === 'string')
  if (isObj(data.drill)) {
    const drill: Record<string, DrillState> = {}
    for (const [k, v] of Object.entries(data.drill)) {
      if (isObj(v) && num(v.t) !== undefined) {
        drill[k] = { r: Math.max(0, Math.floor(num(v.r) ?? 0)), w: Math.max(0, Math.floor(num(v.w) ?? 0)), t: v.t as number, ok: v.ok === true }
      } else report.dropped++
    }
    out.drill = drill
  }
  return out
}

const attemptKey = (a: Attempt) => `${a.qid}|${a.t}|${a.mode}|${a.mockId ?? ''}`

function mergeMock(x: MockSession, y: MockSession): MockSession {
  if (x.submittedAt && !y.submittedAt) return x
  if (y.submittedAt && !x.submittedAt) return y
  // both running or both submitted: the copy changed last wins, so a cleared or changed answer stays
  // cleared or changed. Copies saved before mocks carried a stamp fall back to "more recorded work".
  const size = (m: MockSession) => Object.keys(m.answers).length + Object.keys(m.review).length + m.cursor / 1000
  const pick = x.u !== undefined || y.u !== undefined ? ((y.u ?? 0) > (x.u ?? 0) ? y : x) : size(y) > size(x) ? y : x
  if (!x.timeOn && !y.timeOn) return pick
  const timeOn: Record<string, number> = { ...(x.timeOn ?? {}) }
  for (const [k, v] of Object.entries(y.timeOn ?? {})) timeOn[k] = Math.max(timeOn[k] ?? 0, v)
  return { ...pick, timeOn }
}

/**
 * Combine two copies of progress without losing work from either.
 * - Different epochs (one side was reset or replaced by an import): the later epoch wins outright.
 * - Same epoch: answers are a union, each question record keeps its newer version, mocks are a union
 *   minus deleted ones, and the newer settings win.
 * Used when another tab has saved, when loading the two stored copies, and for "Import and merge".
 */
export function mergeProgress(a: Progress, b: Progress, opts: { ignoreEpoch?: boolean } = {}): Progress {
  if (!opts.ignoreEpoch && (a.epoch ?? 0) !== (b.epoch ?? 0)) return (a.epoch ?? 0) > (b.epoch ?? 0) ? a : b

  const deleted = new Set([...(a.deletedMocks ?? []), ...(b.deletedMocks ?? [])])

  const mocks = new Map<string, MockSession>()
  for (const m of [...a.mocks, ...b.mocks]) {
    if (deleted.has(m.id)) continue
    const cur = mocks.get(m.id)
    mocks.set(m.id, cur ? mergeMock(cur, m) : m)
  }

  const byKey = new Map<string, Attempt>()
  for (const x of [...a.attempts, ...b.attempts]) {
    if (x.mockId && deleted.has(x.mockId)) continue
    const k = attemptKey(x)
    const cur = byKey.get(k)
    if (!cur) {
      byKey.set(k, x)
      continue
    }
    // the same answer in both copies: keep the marks either one has, and the reason set or cleared last
    const whyFrom = (x.wu ?? 0) > (cur.wu ?? 0) ? x : (cur.wu ?? 0) > (x.wu ?? 0) ? cur : cur.why ? cur : x
    // One mock filed in two places from two copies of it (each device files a mock whose time ran out), with
    // this answer changed in between: the choice held by the copy of the mock that won above is the one that
    // counts, so the mock's score and the answer log agree.
    const held = x.mockId ? mocks.get(x.mockId)?.answers[x.qid] : undefined
    const [base, other] = held !== undefined && x.choice === held && cur.choice !== held ? [x, cur] : [cur, x]
    byKey.set(k, { ...other, ...base, why: whyFrom.why, wu: whyFrom.wu, marks: base.marks ?? other.marks })
  }
  const attempts = [...byKey.values()].sort((x, y) => x.t - y.t)
  for (const x of attempts) {
    if (x.why === undefined) delete x.why
    if (x.wu === undefined) delete x.wu
    if (x.marks === undefined) delete x.marks
  }

  const q: Record<string, QState> = { ...a.q }
  for (const [k, v] of Object.entries(b.q)) {
    const cur = q[k]
    if (!cur || (v.u ?? 0) >= (cur.u ?? 0)) q[k] = v
  }

  const newerSettings = (b.settingsAt ?? 0) > (a.settingsAt ?? 0) ? b : a
  const out: Progress = {
    version: 1,
    attempts,
    q,
    mocks: [...mocks.values()].sort((x, y) => x.startedAt - y.startedAt),
    savedAt: Math.max(a.savedAt ?? 0, b.savedAt ?? 0),
    settings: { ...newerSettings.settings },
    settingsAt: newerSettings.settingsAt,
    epoch: Math.max(a.epoch ?? 0, b.epoch ?? 0) || undefined,
  }
  if (deleted.size) out.deletedMocks = [...deleted]
  if (a.drill || b.drill) {
    // each statement keeps its newer record
    const drill: Record<string, DrillState> = { ...(a.drill ?? {}) }
    for (const [k, v] of Object.entries(b.drill ?? {})) if (!drill[k] || v.t >= drill[k].t) drill[k] = v
    out.drill = drill
  }
  return out
}

/** Everything in the copy that is not also in the base: how much an import or merge brings in. */
export function countNew(base: Progress, incoming: Progress): { attempts: number; mocks: number } {
  const have = new Set(base.attempts.map(attemptKey))
  const mocks = new Set(base.mocks.map((m) => m.id))
  return {
    attempts: incoming.attempts.filter((x) => !have.has(attemptKey(x))).length,
    mocks: incoming.mocks.filter((m) => !mocks.has(m.id)).length,
  }
}

// ---------------------------------------------------------------- comparing two copies

/**
 * Adds up records into a short print that does not depend on their order or on the order of their keys.
 * Two copies with the same print hold the same records (two 32-bit sums: a chance match is not a concern).
 */
export function printer(): { add(...fields: unknown[]): void; done(): string } {
  let a = 0
  let b = 0
  let n = 0
  return {
    add(...fields) {
      const s = JSON.stringify(fields)
      let x = 0x811c9dc5
      let y = 0x9747b28c
      for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i)
        x = Math.imul(x ^ c, 0x01000193)
        y = Math.imul(y ^ c, 0x5bd1e995)
      }
      a = (a + (x >>> 0)) >>> 0
      b = (b + (y >>> 0)) >>> 0
      n++
    },
    done: () => `${n}.${a.toString(36)}.${b.toString(36)}`,
  }
}

/** A map as sorted pairs, leaving out what cleaning would drop, so the same content always prints the same. */
function pairs<T>(o: Record<string, T> | undefined, keep: (v: T) => boolean = () => true): [string, T][] {
  return Object.keys(o ?? {})
    .sort()
    .filter((k) => keep(o![k]))
    .map((k) => [k, o![k]])
}

/**
 * A print of all the work in a copy: answers, question records (notes, bookmarks, flags, revision), mocks and
 * drill judgements. Settings and the save stamps are left out. Used to tell whether anything at all has been
 * done since an import or reset, without trusting the device's clock.
 */
export function workPrint(p: Progress): string {
  const out = printer()
  for (const a of p.attempts) {
    out.add('a', a.qid, a.t, a.mode, a.mockId ?? '', a.choice, a.correct, a.confidence, !!a.skipped, a.why ?? '', a.wu ?? 0, a.forQid ?? '', pairs(a.marks))
  }
  for (const [id, s] of Object.entries(p.q)) {
    const srs = s.srs ? [s.srs.box, s.srs.due, !!s.srs.hot] : null
    out.add('q', id, s.u ?? 0, s.note ?? '', s.nu ?? 0, !!s.bookmarked, s.flag ? [s.flag.text, s.flag.t] : null, srs, !!s.mastered)
  }
  for (const m of p.mocks) {
    const marks = pairs(m.marks, (v) => Object.keys(v).length > 0).map(([k, v]) => [k, pairs(v)])
    out.add(
      'm',
      [m.id, m.paperKey, m.ids ?? null, m.section ?? '', m.title ?? '', m.startedAt, m.durationMs, m.cursor, m.u ?? 0, m.submittedAt ?? 0],
      pairs(m.answers),
      pairs(m.confidence),
      pairs(m.review, (v) => v === true).map(([k]) => k),
      marks,
      pairs(m.timeOn),
    )
  }
  for (const [id, d] of Object.entries(p.drill ?? {})) out.add('d', id, d.r, d.w, d.t, d.ok)
  for (const id of new Set(p.deletedMocks ?? [])) out.add('x', id)
  return out.done()
}

/**
 * Whether `mine` holds anything `theirs` lacks: a record that is missing there or strictly newer here.
 * (Two versions of a record with the same stamp count as the same, so two tabs can never keep answering
 * each other.) Used to decide whether a tab must save again after folding in another tab's save.
 */
export function hasMore(mine: Progress, theirs: Progress): boolean {
  const em = mine.epoch ?? 0
  const et = theirs.epoch ?? 0
  if (em !== et) return em > et
  if ((mine.settingsAt ?? 0) > (theirs.settingsAt ?? 0)) return true

  const gone = new Set(theirs.deletedMocks ?? [])
  for (const id of mine.deletedMocks ?? []) if (!gone.has(id)) return true

  for (const [id, s] of Object.entries(mine.q)) {
    const o = theirs.q[id]
    if (!o || (s.u ?? 0) > (o.u ?? 0)) return true
  }
  for (const [id, d] of Object.entries(mine.drill ?? {})) {
    const o = theirs.drill?.[id]
    if (!o || d.t > o.t) return true
  }

  const mocks = new Map(theirs.mocks.map((m) => [m.id, m]))
  const size = (m: MockSession) => Object.keys(m.answers).length + Object.keys(m.review).length + m.cursor / 1000
  for (const m of mine.mocks) {
    if (gone.has(m.id)) continue
    const o = mocks.get(m.id)
    if (!o) return true
    if (!!m.submittedAt !== !!o.submittedAt) {
      if (m.submittedAt) return true
      continue
    }
    if (m.u !== undefined || o.u !== undefined ? (m.u ?? 0) > (o.u ?? 0) : size(m) > size(o)) return true
    for (const [k, v] of Object.entries(m.timeOn ?? {})) if (v > (o.timeOn?.[k] ?? 0)) return true
  }

  const answers = new Map(theirs.attempts.map((a) => [attemptKey(a), a]))
  for (const a of mine.attempts) {
    if (a.mockId && gone.has(a.mockId)) continue
    const o = answers.get(attemptKey(a))
    if (!o || (a.wu ?? 0) > (o.wu ?? 0) || (a.marks && !o.marks)) return true
  }
  return false
}
