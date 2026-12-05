import { chunks, changedRows, emptyPushed, notePulled, type Pulled, type Pushed, type Rows, type Source } from './rows'

/** The three server calls sync needs. The real one talks to Supabase; tests use an in-memory one. */
export interface SyncApi {
  pull(source: Source, since: number): Promise<Pulled>
  push(source: Source, epoch: number, rows: Rows, summary?: unknown): Promise<{ ok: true } | { ok: false; reason: 'epoch'; epoch: number }>
  reset(source: Source, epoch: number): Promise<void>
}

/** What a device remembers between syncs, per signed-in person and source. */
export interface SyncMeta {
  /** the server epoch this device last agreed with */
  epochSeen: number
  /** the server's running number up to which this device has pulled */
  cursor: number
  pushed: Pushed
}

/** How to read and write one kind of local progress. */
export interface Local<T> {
  epoch(p: T): number
  withEpoch(p: T, epoch: number): T
  empty(): T
  rows(p: T): Rows
  apply(p: T, pulled: Rows): T
}

export interface SyncResult<T> {
  /** progress after folding in the server's changes */
  local: T
  /**
   * How the caller should take it in:
   * - 'merge': join it with whatever changed locally while the sync ran
   * - 'replace': another device reset or replaced the progress; this copy wins outright
   */
  adopt: 'merge' | 'replace' | 'none'
  meta: SyncMeta
  pushed: number
  pulled: number
}

const pulledCount = (p: Rows) =>
  p.attempts.length + p.qstate.length + p.notes.length + (p.mocks?.length ?? 0) + (p.drill?.length ?? 0) + (p.meta ? 1 : 0)

/**
 * One sync of one source. The rules follow the local "epoch" rules: a reset or a replacing import starts a
 * new epoch, and between epochs the later one wins outright instead of being merged.
 *
 * - First link of this device to this person (no meta): everything on the device and on the server is
 *   joined, nothing is thrown away, and the device takes the server's epoch.
 * - This device reset or replaced since it last synced: the server copy is cleared and replaced by this one.
 * - Another device did: this device's copy is replaced by the server's.
 * - Otherwise: pull what is new, fold it in, push what the server lacks.
 */
export async function syncSource<T>(api: SyncApi, source: Source, local: T, meta: SyncMeta | null, io: Local<T>, summary?: (p: T) => unknown): Promise<SyncResult<T>> {
  const localEpoch = io.epoch(local)

  if (meta && localEpoch > meta.epochSeen) {
    // a reset or replacing import happened here since the last sync
    const server = await api.pull(source, meta.cursor)
    if (server.epoch <= localEpoch) {
      await api.reset(source, localEpoch)
      const fresh: SyncMeta = { epochSeen: localEpoch, cursor: 0, pushed: emptyPushed() }
      const n = await pushAll(api, source, localEpoch, io.rows(local), fresh, summary?.(local))
      return { local, adopt: 'none', meta: n.meta, pushed: n.count, pulled: 0 }
    }
    // ...but another device has started an even newer epoch: that one wins
    return takeServer(api, source, io, summary)
  }

  const since = meta ? meta.cursor : 0
  let pulled = await api.pull(source, since)

  if (meta && pulled.epoch > meta.epochSeen) return takeServer(api, source, io, summary)

  let merged: T
  let adopt: SyncResult<T>['adopt']
  let base: SyncMeta
  if (!meta) {
    // first link: join everything, whatever the epochs, and adopt the server's epoch
    if (since !== 0) pulled = await api.pull(source, 0)
    merged = io.withEpoch(io.apply(io.withEpoch(local, pulled.epoch), pulled), pulled.epoch)
    adopt = 'merge'
    base = { epochSeen: pulled.epoch, cursor: pulled.cursor, pushed: notePulled(pulled, emptyPushed()) }
  } else {
    merged = pulledCount(pulled) ? io.apply(local, pulled) : local
    adopt = pulledCount(pulled) ? 'merge' : 'none'
    base = { ...meta, cursor: pulled.cursor, pushed: notePulled(pulled, meta.pushed) }
  }

  const n = await pushAll(api, source, base.epochSeen, io.rows(merged), base, summary?.(merged))
  if (n.epochMoved) return takeServer(api, source, io, summary)
  return { local: merged, adopt, meta: n.meta, pushed: n.count, pulled: pulledCount(pulled) }
}

/** Another device reset or replaced this person's progress: start again from the server's copy. */
async function takeServer<T>(api: SyncApi, source: Source, io: Local<T>, summary?: (p: T) => unknown): Promise<SyncResult<T>> {
  const all = await api.pull(source, 0)
  const local = io.apply(io.withEpoch(io.empty(), all.epoch), all)
  const meta: SyncMeta = { epochSeen: all.epoch, cursor: all.cursor, pushed: notePulled(all, emptyPushed()) }
  const n = await pushAll(api, source, all.epoch, io.rows(local), meta, summary?.(local))
  return { local, adopt: 'replace', meta: n.meta, pushed: n.count, pulled: pulledCount(all) }
}

async function pushAll(
  api: SyncApi,
  source: Source,
  epoch: number,
  rows: Rows,
  meta: SyncMeta,
  summary: unknown,
): Promise<{ meta: SyncMeta; count: number; epochMoved?: boolean }> {
  const { changes, after, count } = changedRows(rows, meta.pushed)
  const parts = count ? chunks(changes) : []
  if (!parts.length && summary === undefined) return { meta, count: 0 }
  if (!parts.length) parts.push({ attempts: [], qstate: [], notes: [] })
  for (let i = 0; i < parts.length; i++) {
    const res = await api.push(source, epoch, parts[i], i === parts.length - 1 ? summary : undefined)
    if (!res.ok) return { meta, count: 0, epochMoved: true }
  }
  return { meta: { ...meta, pushed: after }, count }
}
