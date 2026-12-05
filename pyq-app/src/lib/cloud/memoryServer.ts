import type { PushResult, ResetResult, SyncApi } from './engine'
import { SERVER_LIMITS } from './limits'
import { attemptKey, type DrillRow, type MetaRow, type MockRow, type NoteRow, type Pulled, type QRow, type Rows, type Source } from './rows'

const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v) ?? '').length

/**
 * An in-memory stand-in for the database's sync functions (supabase/schema.sql: sync_push, sync_pull,
 * sync_reset, delete_my_data), with the same rules: nothing is accepted without consent and approval, newer
 * versions win, older ones change nothing, a push from an outdated epoch is refused, the server picks the
 * epoch of a reset, deleting a mock deletes its answers, oversized requests are refused. Used by the unit
 * tests and the demo backend; it is one person's data. The same scenarios are run against the real SQL in
 * schema.pgtest.ts, so the two cannot drift apart unnoticed.
 */
export class MemoryServer implements SyncApi {
  private seq = 0
  epochs: Record<Source, number> = { upsc: 0, options: 0 }
  /** counts "delete my data" */
  gen = 0
  /** the person has agreed to the notice / been approved (the profile's columns in the database) */
  consented = true
  approved = true
  attempts = new Map<string, { source: Source; rec: Rows['attempts'][number]; wu: number; seq: number }>()
  qstate = new Map<string, QRow & { seq: number }>()
  notes = new Map<string, NoteRow & { seq: number }>()
  mocks = new Map<string, MockRow & { seq: number }>()
  drill = new Map<string, DrillRow & { seq: number }>()
  meta = new Map<Source, MetaRow & { seq: number }>()
  summary: unknown = null
  pushes = 0
  /** set to make the next call fail, as if offline */
  offline = false
  /** the server's clock, for the epoch of a reset (tests set it) */
  now: () => number = () => Date.now()

  /** everything, as plain data (the demo backend keeps it in the browser between page loads) */
  toJSON() {
    return {
      seq: this.seq,
      epochs: this.epochs,
      gen: this.gen,
      attempts: [...this.attempts],
      qstate: [...this.qstate],
      notes: [...this.notes],
      mocks: [...this.mocks],
      drill: [...this.drill],
      meta: [...this.meta],
      summary: this.summary,
    }
  }

  static fromJSON(d: Partial<ReturnType<MemoryServer['toJSON']>> | null | undefined): MemoryServer {
    const m = new MemoryServer()
    if (!d) return m
    m.seq = d.seq ?? 0
    m.epochs = { upsc: d.epochs?.upsc ?? 0, options: d.epochs?.options ?? 0 }
    m.gen = d.gen ?? 0
    m.attempts = new Map(d.attempts ?? [])
    m.qstate = new Map(d.qstate ?? [])
    m.notes = new Map(d.notes ?? [])
    m.mocks = new Map(d.mocks ?? [])
    m.drill = new Map(d.drill ?? [])
    m.meta = new Map(d.meta ?? [])
    m.summary = d.summary ?? null
    return m
  }

  private next() {
    return ++this.seq
  }

  private check() {
    if (this.offline) throw new Error('offline')
  }

  /** the refusals every write shares, in the database's order */
  private refusal(source: Source, epoch: number): { ok: false; reason: 'consent' | 'approval' | 'epoch'; epoch?: number } | null {
    if (!this.consented) return { ok: false, reason: 'consent' }
    if (!this.approved) return { ok: false, reason: 'approval' }
    if (epoch !== this.epochs[source]) return { ok: false, reason: 'epoch', epoch: this.epochs[source] }
    return null
  }

  private checkSizes(rows: Rows, summary: unknown) {
    const L = SERVER_LIMITS
    const n = rows.attempts.length + rows.qstate.length + rows.notes.length + (rows.mocks?.length ?? 0) + (rows.drill?.length ?? 0)
    if (n > L.perRequest) throw new Error('too many records in one request')
    const big =
      rows.attempts.some((a) => bytes(a) > L.attemptBytes || a.qid.length > L.idChars) ||
      rows.qstate.some((r) => bytes(r) > L.qstateBytes || r.qid.length > L.idChars) ||
      rows.notes.some((r) => bytes(r) > L.noteBytes || r.note.length > L.noteChars || r.qid.length > L.idChars) ||
      (rows.mocks ?? []).some((m) => bytes(m) > L.mockBytes || m.id.length > L.idChars) ||
      (rows.drill ?? []).some((d) => bytes(d) > L.drillBytes || d.sid.length > L.idChars) ||
      (rows.meta ? bytes(rows.meta) > L.metaBytes : false) ||
      (summary !== undefined && bytes(summary) > L.summaryBytes)
    if (big) throw new Error('a record is too large')
  }

  async push(source: Source, epoch: number, rows: Rows, summary?: unknown): Promise<PushResult> {
    this.check()
    this.pushes++
    const no = this.refusal(source, epoch)
    if (no) return no
    this.checkSizes(rows, summary)
    for (const a of rows.attempts) {
      const k = `${source}|${attemptKey(a)}`
      const cur = this.attempts.get(k)
      const wu = a.wu ?? 0
      if (!cur || wu > cur.wu) this.attempts.set(k, { source, rec: a, wu, seq: this.next() })
    }
    for (const r of rows.qstate) {
      const k = `${source}|${r.qid}`
      const cur = this.qstate.get(k)
      if (!cur || (r.u >= cur.u && JSON.stringify(r.rec) !== JSON.stringify(cur.rec))) this.qstate.set(k, { ...r, seq: this.next() })
    }
    for (const r of rows.notes) {
      const k = `${source}|${r.qid}`
      const cur = this.notes.get(k)
      if (!cur || r.u > cur.u) this.notes.set(k, { ...r, seq: this.next() })
    }
    if (source === 'upsc') {
      for (const m of rows.mocks ?? []) {
        const cur = this.mocks.get(m.id)
        if (!cur || (m.deleted && !cur.deleted) || (!cur.deleted && m.u > cur.u)) {
          this.mocks.set(m.id, { ...m, deleted: !!m.deleted, seq: this.next() })
        }
        if (m.deleted) {
          for (const [k, a] of this.attempts) if (a.source === 'upsc' && (a.rec as { mockId?: string }).mockId === m.id) this.attempts.delete(k)
        }
      }
      for (const d of rows.drill ?? []) {
        const cur = this.drill.get(d.sid)
        if (!cur || d.t > cur.t) this.drill.set(d.sid, { ...d, seq: this.next() })
      }
    }
    if (rows.meta) {
      const cur = this.meta.get(source)
      if (!cur || rows.meta.u > cur.u) this.meta.set(source, { ...rows.meta, seq: this.next() })
    }
    const L = SERVER_LIMITS
    if (this.attempts.size > L.attempts || this.qstate.size > L.qstate || this.notes.size > L.notes || this.mocks.size > L.mocks || this.drill.size > L.drill) {
      throw new Error('this account holds too many records')
    }
    let total = 0
    for (const m of [this.attempts, this.qstate, this.notes, this.mocks, this.drill] as Map<string, unknown>[]) for (const v of m.values()) total += bytes(v)
    if (total > L.totalBytes) throw new Error('this account holds too much')
    if (summary !== undefined) this.summary = summary
    return { ok: true }
  }

  async pull(source: Source, since: number): Promise<Pulled> {
    this.check()
    const mine = <V extends { seq: number }>(m: Map<string, V>) => [...m.entries()].filter(([k, v]) => k.startsWith(source + '|') && v.seq > since).map(([, v]) => v)
    const strip = <V extends { seq: number }>(v: V) => {
      const { seq: _seq, ...rest } = v
      return rest
    }
    const out: Pulled = {
      epoch: this.epochs[source],
      gen: this.gen,
      consent: this.consented,
      approved: this.approved,
      cursor: Math.max(since, this.seq),
      attempts: mine(this.attempts).map((a) => a.rec),
      qstate: mine(this.qstate).map(strip),
      notes: mine(this.notes).map(strip),
      meta: (() => {
        const m = this.meta.get(source)
        return m && m.seq > since ? strip(m) : null
      })(),
    }
    if (source === 'upsc') {
      out.mocks = [...this.mocks.values()].filter((m) => m.seq > since).map(strip)
      out.drill = [...this.drill.values()].filter((d) => d.seq > since).map(strip)
    }
    return out
  }

  private clear(source: Source) {
    for (const m of [this.attempts, this.qstate, this.notes] as Map<string, unknown>[]) for (const k of [...m.keys()]) if (k.startsWith(source + '|')) m.delete(k)
    this.meta.delete(source)
    if (source === 'upsc') {
      this.mocks.clear()
      this.drill.clear()
    }
  }

  async reset(source: Source, expect: number): Promise<ResetResult> {
    this.check()
    const no = this.refusal(source, expect)
    if (no) return no
    this.clear(source)
    this.epochs[source] = Math.max(this.epochs[source] + 1, this.now())
    return { ok: true, epoch: this.epochs[source] }
  }

  /** "Delete my data from the server": every row and the digest; consent is withdrawn; both epochs move on. */
  deleteAll() {
    this.check()
    this.clear('upsc')
    this.clear('options')
    this.summary = null
    this.consented = false
    this.gen++
    this.epochs = { upsc: Math.max(this.epochs.upsc + 1, this.now()), options: Math.max(this.epochs.options + 1, this.now()) }
  }
}
