import type { Attempt, DrillState, MockSession, Progress, QState, Settings } from '../../types'
import { emptyOptProgress, mergeOptProgress, type OptAttempt, type OptProgress, type OptQState } from '../optionStore'
import { cleanProgress, emptyProgress, mergeProgress } from '../progressData'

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
export function changedRows(rows: Rows, pushed: Pushed): { changes: Rows; after: Pushed; count: number } {
  const after: Pushed = { a: { ...pushed.a }, q: { ...pushed.q }, n: { ...pushed.n }, m: { ...pushed.m }, d: { ...pushed.d }, meta: pushed.meta }
  const changes: Rows = { attempts: [], qstate: [], notes: [] }
  for (const a of rows.attempts) {
    const k = attemptKey(a)
    const v = a.wu ?? 0
    if (after.a[k] === undefined || v > after.a[k]) {
      changes.attempts.push(a)
      after.a[k] = v
    }
  }
  for (const r of rows.qstate) {
    if (after.q[r.qid] === undefined || r.u > after.q[r.qid]) {
      changes.qstate.push(r)
      after.q[r.qid] = r.u
    }
  }
  for (const r of rows.notes) {
    const h = noteHash(r.note)
    if (r.note === '' && after.n[r.qid] === undefined) continue
    if (after.n[r.qid] !== h) {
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
      if (was === undefined || v === -1 || v > was) {
        changes.mocks.push(m)
        after.m[m.id] = v
      }
    }
  }
  if (rows.drill) {
    changes.drill = []
    for (const d of rows.drill) {
      if (after.d[d.sid] === undefined || d.t > after.d[d.sid]) {
        changes.drill.push(d)
        after.d[d.sid] = d.t
      }
    }
  }
  if (rows.meta && rows.meta.u > after.meta) {
    changes.meta = rows.meta
    after.meta = rows.meta.u
  }
  const count =
    changes.attempts.length + changes.qstate.length + changes.notes.length + (changes.mocks?.length ?? 0) + (changes.drill?.length ?? 0) + (changes.meta ? 1 : 0)
  return { changes, after, count }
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
export function chunks(rows: Rows, size = 1500): Rows[] {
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

/**
 * Fold a pull into local progress. Answers are joined, mocks and settings merged as between two tabs.
 * Question records and notes come down separately (mentors may see one but not the other), so each is
 * applied on its own, each by its own time: the newer question record wins but keeps the local note, and
 * the newer note (by when it was written or cleared) wins over the local one.
 */
export function applyUpsc(local: Progress, pulled: Rows): Progress {
  const remote: Progress = {
    ...emptyProgress(),
    attempts: pulled.attempts as Attempt[],
    mocks: (pulled.mocks ?? []).filter((m) => !m.deleted).map((m) => m.rec as MockSession),
    deletedMocks: (pulled.mocks ?? []).filter((m) => m.deleted).map((m) => m.id),
    epoch: local.epoch,
  }
  if (pulled.meta) {
    remote.settings = (pulled.meta.rec.settings ?? {}) as Settings
    remote.settingsAt = pulled.meta.rec.settingsAt
  }
  if (pulled.drill?.length) remote.drill = Object.fromEntries(pulled.drill.map((d) => [d.sid, d.rec]))
  // run the server's copy through the same cleaning as a backup file: it is data from outside this device
  const clean = cleanProgress({ ...remote, version: 1 }) ?? remote
  clean.epoch = local.epoch
  if (remote.deletedMocks?.length) clean.deletedMocks = remote.deletedMocks
  const merged = mergeProgress(local, clean)
  merged.q = applyQ(merged.q, pulled) as Record<string, QState>
  if (!merged.deletedMocks?.length) delete merged.deletedMocks
  return merged
}

export function applyOptions(local: OptProgress, pulled: Rows): OptProgress {
  const remote: OptProgress = { ...emptyOptProgress(), attempts: pulled.attempts as OptAttempt[], epoch: local.epoch }
  if (pulled.meta) {
    remote.settings = (pulled.meta.rec.settings ?? {}) as OptProgress['settings']
    remote.settingsAt = pulled.meta.rec.settingsAt
  }
  const merged = mergeOptProgress(local, remote)
  merged.q = applyQ(merged.q, pulled) as Record<string, OptQState>
  return merged
}

function applyQ<S extends { note?: string; nu?: number; u?: number }>(q: Record<string, S>, pulled: Rows): Record<string, S> {
  const out = { ...q }
  for (const r of pulled.qstate) {
    const cur = out[r.qid]
    if (!cur || r.u >= (cur.u ?? 0)) {
      const next = { ...(r.rec as unknown as S), u: r.u } as S
      if (cur?.note) next.note = cur.note
      if (cur?.nu !== undefined) next.nu = cur.nu
      out[r.qid] = next
    }
  }
  for (const r of pulled.notes) {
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
