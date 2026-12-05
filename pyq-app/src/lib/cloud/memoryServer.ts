import type { SyncApi } from './engine'
import { attemptKey, type DrillRow, type MetaRow, type MockRow, type NoteRow, type Pulled, type QRow, type Rows, type Source } from './rows'

/**
 * An in-memory stand-in for the database's sync functions (supabase/schema.sql: sync_push, sync_pull,
 * sync_reset), with the same rules: newer versions win, older ones change nothing, a push from an outdated
 * epoch is refused, deleting a mock deletes its answers. Used by the unit tests; it is one person's data.
 */
export class MemoryServer implements SyncApi {
  private seq = 0
  epochs: Record<Source, number> = { upsc: 0, options: 0 }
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

  /** everything, as plain data (the demo backend keeps it in the browser between page loads) */
  toJSON() {
    return {
      seq: this.seq,
      epochs: this.epochs,
      attempts: [...this.attempts],
      qstate: [...this.qstate],
      notes: [...this.notes],
      mocks: [...this.mocks],
      drill: [...this.drill],
      meta: [...this.meta],
      summary: this.summary,
    }
  }

  static fromJSON(d: ReturnType<MemoryServer['toJSON']> | null | undefined): MemoryServer {
    const m = new MemoryServer()
    if (!d) return m
    m.seq = d.seq
    m.epochs = d.epochs
    m.attempts = new Map(d.attempts)
    m.qstate = new Map(d.qstate)
    m.notes = new Map(d.notes)
    m.mocks = new Map(d.mocks)
    m.drill = new Map(d.drill)
    m.meta = new Map(d.meta)
    m.summary = d.summary
    return m
  }

  private next() {
    return ++this.seq
  }

  private check() {
    if (this.offline) throw new Error('offline')
  }

  async push(source: Source, epoch: number, rows: Rows, summary?: unknown) {
    this.check()
    this.pushes++
    if (epoch !== this.epochs[source]) return { ok: false as const, reason: 'epoch' as const, epoch: this.epochs[source] }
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
    if (summary !== undefined) this.summary = summary
    return { ok: true as const }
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

  async reset(source: Source, epoch: number) {
    this.check()
    for (const m of [this.attempts, this.qstate, this.notes] as Map<string, unknown>[]) for (const k of [...m.keys()]) if (k.startsWith(source + '|')) m.delete(k)
    this.meta.delete(source)
    if (source === 'upsc') {
      this.mocks.clear()
      this.drill.clear()
    }
    this.epochs[source] = epoch
  }
}
