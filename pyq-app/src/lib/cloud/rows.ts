import type { Attempt, DrillState, MockSession, Progress, QState, Settings } from '../../types'
import { cleanOptProgress, emptyOptProgress, mergeOptProgress, type OptAttempt, type OptProgress, type OptQState } from '../optionStore'
import { cleanProgress, emptyProgress, mergeProgress } from '../progressData'
import { LIMITS } from './limits'

/**
 * Progress as rows for the server, and server rows folded back into progress. Pure functions only, so the
 * sync rules are unit-tested without a network. Two kinds of progress are synced separately ("sources"):
 * the UPSC questions (`upsc`) and the AI-written From the options questions (`options`).
 */

export type Source = 'upsc' | 'options'

export interface QRow {
  qid: string
  rec: Record<string, unknown>
  u: number
}
export interface NoteRow {
  qid: string
  note: string
  u: number
}
export interface MockRow {
  id: string
  rec: MockSession | Record<string, never>
  u: number
  deleted?: boolean
}
export interface DrillRow {
  sid: string
  rec: DrillState
  t: number
}
export interface MetaRow {
  rec: { settings?: Settings | { recall?: boolean }; settingsAt?: number }
  u: number
}

/** What goes up in one push, or comes down in one pull. */
export interface Rows {
  attempts: (Attempt | OptAttempt)[]
  qstate: QRow[]
  notes: NoteRow[]
  mocks?: MockRow[]
  drill?: DrillRow[]
  meta?: MetaRow | null
}

export interface Pulled extends Rows {
  epoch: number
  cursor: number
  /** how many times this person has deleted their data from the server */
  gen: number
  /** the person has agreed to the privacy notice; false means nothing may be sent */
  consent: boolean
  /** a mentor has approved the person; false means nothing is accepted yet */
  approved: boolean
}

/** What this device has already sent, by record, with the version sent. */
export interface Pushed {
  a: Record<string, number>
  q: Record<string, number>
  /** a short fingerprint of the note text sent */
  n: Record<string, string>
  m: Record<string, number>
  d: Record<string, number>
  meta: number
}

export function emptyPushed(): Pushed {
  return { a: {}, q: {}, n: {}, m: {}, d: {}, meta: 0 }
}

/** The server's key for an answer (it never holds two answers to one question in the same millisecond). */
export const attemptKey = (a: { qid: string; t: number }) => `${a.qid}|${a.t}`

/** A short, stable fingerprint of a note, to notice when its text changed. */
export function noteHash(text: string): string {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0
  return `${text.length}:${(h >>> 0).toString(36)}`
}

/** A question record without its note and timestamp: the part mentors may see. */
function qPart(s: QState | OptQState): Record<string, unknown> {
  const rec: Record<string, unknown> = { ...s }
  delete rec.note
  delete rec.nu
  delete rec.u
  return rec
}

/** The note row for a question, or none if it never had a note on this device. Older notes have no `nu`. */
function noteRow(qid: string, s: { note?: string; nu?: number; u?: number }): NoteRow | null {
  if (s.nu === undefined && !s.note) return null
  return { qid, note: s.note ?? '', u: s.nu ?? s.u ?? 0 }
}

// ---------------------------------------------------------------- local → rows

export function upscRows(p: Progress): Rows {
  const qstate: QRow[] = []
  const notes: NoteRow[] = []
  for (const [qid, s] of Object.entries(p.q)) {
    qstate.push({ qid, rec: qPart(s), u: s.u ?? 0 })
    const n = noteRow(qid, s)
    if (n) notes.push(n)
  }
  const mocks: MockRow[] = p.mocks.map((m) => ({ id: m.id, rec: m, u: m.u ?? m.startedAt }))
  for (const id of p.deletedMocks ?? []) mocks.push({ id, rec: {}, u: 0, deleted: true })
  const drill: DrillRow[] = Object.entries(p.drill ?? {}).map(([sid, rec]) => ({ sid, rec, t: rec.t }))
  return {
    attempts: p.attempts,
    qstate,
    notes,
    mocks,
    drill,
    meta: { rec: { settings: p.settings ?? {}, settingsAt: p.settingsAt }, u: p.settingsAt ?? 0 },
  }
}

export function optionRows(p: OptProgress): Rows {
  const qstate: QRow[] = []
  const notes: NoteRow[] = []
  for (const [qid, s] of Object.entries(p.q)) {
    qstate.push({ qid, rec: qPart(s), u: s.u })
    const n = noteRow(qid, s)
    if (n) notes.push(n)
  }
  return {
    attempts: p.attempts,
    qstate,
    notes,
    meta: { rec: { settings: p.settings, settingsAt: p.settingsAt }, u: p.settingsAt ?? 0 },
  }
}

/**
 * The records the server does not have yet (or has an older version of), and the bookkeeping after they
 * are sent. Notes go up only when their text changed, so answering a question does not resend its note;
 * an empty note goes up only to clear one sent before.
 */
export function changedRows(rows: Rows, pushed: Pushed): { changes: Rows; after: Pushed; count: number; held: number } {
  const after: Pushed = { a: { ...pushed.a }, q: { ...pushed.q }, n: { ...pushed.n }, m: { ...pushed.m }, d: { ...pushed.d }, meta: pushed.meta }
  const changes: Rows = { attempts: [], qstate: [], notes: [] }
  // a record too large for the server stays on the device and is counted, never sent and never marked as sent
  let held = 0
  const fits = (id: string, rec: unknown, max: number, stamp: number) => {
    // a note is measured by its own length, everything else by the length of its JSON; the database keeps
    // times as whole numbers, so a record with any other kind of time (from a hand-edited backup) cannot go
    const size = typeof rec === 'string' ? rec.length : JSON.stringify(rec).length
    if (id.length <= LIMITS.idChars && size <= max && Number.isSafeInteger(stamp)) return true
    held++
    return false
  }
  for (const a of rows.attempts) {
    const k = attemptKey(a)
    const v = a.wu ?? 0
    if ((after.a[k] === undefined || v > after.a[k]) && fits(a.qid, a, LIMITS.attemptChars, Number.isSafeInteger(v) ? a.t : NaN)) {
      changes.attempts.push(a)
      after.a[k] = v
    }
  }
  for (const r of rows.qstate) {
    if ((after.q[r.qid] === undefined || r.u > after.q[r.qid]) && fits(r.qid, r, LIMITS.qstateChars, r.u)) {
      changes.qstate.push(r)
      after.q[r.qid] = r.u
    }
  }
  for (const r of rows.notes) {
    const h = noteHash(r.note)
    if (r.note === '' && after.n[r.qid] === undefined) continue
    if (after.n[r.qid] !== h && fits(r.qid, r.note, LIMITS.noteChars, r.u)) {
      changes.notes.push(r)
      after.n[r.qid] = h
    }
  }
  if (rows.mocks) {
    changes.mocks = []
    for (const m of rows.mocks) {
      const v = m.deleted ? -1 : m.u
      const was = after.m[m.id]
      if (was === -1) continue
      if ((was === undefined || v === -1 || v > was) && fits(m.id, m, LIMITS.mockChars, m.u)) {
        changes.mocks.push(m)
        after.m[m.id] = v
      }
    }
  }
  if (rows.drill) {
    changes.drill = []
    for (const d of rows.drill) {
      if ((after.d[d.sid] === undefined || d.t > after.d[d.sid]) && fits(d.sid, d, LIMITS.drillChars, d.t)) {
        changes.drill.push(d)
        after.d[d.sid] = d.t
      }
    }
  }
  if (rows.meta && rows.meta.u > after.meta && fits('', rows.meta, LIMITS.metaChars, rows.meta.u)) {
    changes.meta = rows.meta
    after.meta = rows.meta.u
  }
  const count =
    changes.attempts.length + changes.qstate.length + changes.notes.length + (changes.mocks?.length ?? 0) + (changes.drill?.length ?? 0) + (changes.meta ? 1 : 0)
  return { changes, after, count, held }
}

/** Mark everything the server just sent as already held there, so it is not sent straight back. */
export function notePulled(pulled: Rows, pushed: Pushed): Pushed {
  const after: Pushed = { a: { ...pushed.a }, q: { ...pushed.q }, n: { ...pushed.n }, m: { ...pushed.m }, d: { ...pushed.d }, meta: pushed.meta }
  for (const a of pulled.attempts) after.a[attemptKey(a)] = Math.max(after.a[attemptKey(a)] ?? 0, a.wu ?? 0)
  for (const r of pulled.qstate) after.q[r.qid] = Math.max(after.q[r.qid] ?? 0, r.u)
  for (const r of pulled.notes) after.n[r.qid] = noteHash(r.note)
  for (const m of pulled.mocks ?? []) after.m[m.id] = m.deleted ? -1 : Math.max(after.m[m.id] ?? 0, m.u)
  for (const d of pulled.drill ?? []) after.d[d.sid] = Math.max(after.d[d.sid] ?? 0, d.t)
  if (pulled.meta) after.meta = Math.max(after.meta, pulled.meta.u)
  return after
}

/** Split a push into parts of at most `size` records, so no single request is huge. */
export function chunks(rows: Rows, size: number = LIMITS.chunk): Rows[] {
  const out: Rows[] = []
  let cur: Rows = { attempts: [], qstate: [], notes: [] }
  let n = 0
  const flush = () => {
    out.push(cur)
    cur = { attempts: [], qstate: [], notes: [] }
    n = 0
  }
  const put = <K extends 'attempts' | 'qstate' | 'notes' | 'mocks' | 'drill'>(k: K, list: NonNullable<Rows[K]>) => {
    for (const x of list as unknown[]) {
      if (n >= size) flush()
      ;((cur[k] ??= [] as never) as unknown[]).push(x)
      n++
    }
  }
  put('attempts', rows.attempts)
  put('qstate', rows.qstate)
  put('notes', rows.notes)
  if (rows.mocks) put('mocks', rows.mocks)
  if (rows.drill) put('drill', rows.drill)
  if (rows.meta) cur.meta = rows.meta
  flush()
  return out.filter((r) => r.attempts.length || r.qstate.length || r.notes.length || r.mocks?.length || r.drill?.length || r.meta)
}

// ---------------------------------------------------------------- rows → local

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
/** an id that is safe to use as an object key */
const goodId = (v: unknown): v is string => typeof v === 'string' && v !== '' && v.length <= 200 && v !== '__proto__' && v !== 'constructor' && v !== 'prototype'
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/**
 * Whatever the server sent, as a well-formed pull, or an error if it is not a pull at all. The server is data
 * from outside this device: a mentor reads rows other people wrote, and a row could have been written by
 * something other than this app. Rows that are not the right shape are dropped one by one; the fields inside
 * each record are cleaned later, by the same code that cleans a backup file (applyUpsc / applyOptions).
 */
export function cleanPulled(raw: unknown): Pulled {
  // The header decides what happens to the copy on this device (a changed epoch replaces it), so it is never
  // guessed: an empty or half answer (a proxy's blank page, an older database) is an error, not "epoch 0".
  if (!isObj(raw) || num(raw.epoch) === undefined || num(raw.cursor) === undefined || num(raw.gen) === undefined || typeof raw.consent !== 'boolean' || typeof raw.approved !== 'boolean') {
    throw new Error('The server sent an answer this app does not understand. Nothing was changed.')
  }
  const p = raw
  const out: Pulled = {
    epoch: p.epoch as number,
    cursor: p.cursor as number,
    gen: p.gen as number,
    consent: p.consent as boolean,
    approved: p.approved as boolean,
    attempts: [],
    qstate: [],
    notes: [],
    meta: null,
  }
  for (const a of list(p.attempts)) if (isObj(a) && goodId(a.qid) && num(a.t) !== undefined) out.attempts.push(a as unknown as Attempt)
  for (const r of list(p.qstate)) if (isObj(r) && goodId(r.qid) && isObj(r.rec)) out.qstate.push({ qid: r.qid, rec: r.rec, u: num(r.u) ?? 0 })
  for (const r of list(p.notes)) if (isObj(r) && goodId(r.qid) && typeof r.note === 'string') out.notes.push({ qid: r.qid, note: r.note, u: num(r.u) ?? 0 })
  if (Array.isArray(p.mocks)) {
    out.mocks = []
    for (const m of p.mocks) {
      if (isObj(m) && goodId(m.id) && isObj(m.rec)) out.mocks.push({ id: m.id, rec: m.rec as MockRow['rec'], u: num(m.u) ?? 0, deleted: m.deleted === true })
    }
  }
  if (Array.isArray(p.drill)) {
    out.drill = []
    for (const d of p.drill) if (isObj(d) && goodId(d.sid) && isObj(d.rec)) out.drill.push({ sid: d.sid, rec: d.rec as unknown as DrillState, t: num(d.t) ?? 0 })
  }
  if (isObj(p.meta) && isObj(p.meta.rec)) out.meta = { rec: p.meta.rec as MetaRow['rec'], u: num(p.meta.u) ?? 0 }
  return out
}

/**
 * Fold a pull into local progress. Answers are joined, mocks and settings merged as between two tabs.
 * Question records and notes come down separately (mentors may see one but not the other), so each is
 * applied on its own, each by its own time: the newer question record wins but keeps the local note, and
 * the newer note (by when it was written or cleared) wins over the local one.
 * Everything pulled goes through the same cleaning as a backup file, so a damaged or hand-made row cannot
 * make a screen crash; the result keeps the local epoch.
 */
export function applyUpsc(local: Progress, pulled: Rows): Progress {
  const remote = {
    ...emptyProgress(),
    attempts: pulled.attempts as Attempt[],
    mocks: (pulled.mocks ?? []).filter((m) => !m.deleted).map((m) => m.rec as MockSession),
    deletedMocks: (pulled.mocks ?? []).filter((m) => m.deleted).map((m) => m.id),
    // question records ride through the cleaning too, each with its own time; notes are applied separately
    q: Object.fromEntries(pulled.qstate.map((r) => [r.qid, { ...r.rec, u: r.u, note: undefined, nu: undefined }])),
    drill: pulled.drill?.length ? Object.fromEntries(pulled.drill.map((d) => [d.sid, d.rec])) : undefined,
    settings: pulled.meta ? pulled.meta.rec.settings : undefined,
    settingsAt: pulled.meta ? pulled.meta.rec.settingsAt : undefined,
  }
  const clean = cleanProgress({ ...remote, version: 1 }) ?? emptyProgress()
  const cleanQ = clean.q
  clean.q = {}
  clean.epoch = local.epoch
  if (!clean.deletedMocks?.length) delete clean.deletedMocks
  if (clean.drill && !Object.keys(clean.drill).length) delete clean.drill
  if (!pulled.meta) delete clean.settingsAt
  const merged = mergeProgress(local, clean)
  merged.q = applyQ(merged.q, cleanQ, pulled.notes)
  if (!merged.deletedMocks?.length) delete merged.deletedMocks
  return merged
}

export function applyOptions(local: OptProgress, pulled: Rows): OptProgress {
  const clean =
    cleanOptProgress({
      attempts: pulled.attempts,
      q: Object.fromEntries(pulled.qstate.map((r) => [r.qid, { ...r.rec, u: r.u, note: undefined, nu: undefined }])),
      settings: pulled.meta ? pulled.meta.rec.settings : undefined,
      settingsAt: pulled.meta ? pulled.meta.rec.settingsAt : undefined,
    }) ?? emptyOptProgress()
  const cleanQ = clean.q
  const remote: OptProgress = { ...clean, q: {} }
  if (local.epoch) remote.epoch = local.epoch
  else delete remote.epoch
  const merged = mergeOptProgress(local, remote)
  merged.q = applyQ(merged.q, cleanQ, pulled.notes)
  return merged
}

function applyQ<S extends { note?: string; nu?: number; u?: number }>(q: Record<string, S>, pulledQ: Record<string, S>, notes: NoteRow[]): Record<string, S> {
  const out = { ...q }
  for (const [qid, rec] of Object.entries(pulledQ)) {
    const cur = out[qid]
    const u = rec.u ?? 0
    if (!cur || u >= (cur.u ?? 0)) {
      const next = { ...rec, u } as S
      if (cur?.note) next.note = cur.note
      if (cur?.nu !== undefined) next.nu = cur.nu
      out[qid] = next
    }
  }
  for (const r of notes) {
    if (typeof r.note !== 'string') continue
    const cur = out[r.qid]
    // a local note's time: when it was written, or (older data) its record's time
    const localNu = cur ? (cur.nu ?? (cur.note ? (cur.u ?? 0) : -1)) : -1
    if (r.u <= localNu) continue
    const next = { ...(cur ?? {}), nu: r.u, u: Math.max(cur?.u ?? 0, r.u) } as S
    if (r.note) next.note = r.note
    else delete next.note
    out[r.qid] = next
  }
  return out
}
