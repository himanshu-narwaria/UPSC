import { chunks, changedRows, cleanPulled, emptyPushed, notePulled, type Pulled, type Pushed, type Rows, type Source } from './rows'

/** Why the server would not take a write. */
export interface Refusal {
  ok: false
  /**
   * - 'epoch': the device's copy belongs to an older epoch (another device reset or replaced the progress)
   * - 'consent': the person has not agreed to the privacy notice, or deleted their data since
   * - 'approval': no mentor has approved the person yet
   */
  reason: 'epoch' | 'consent' | 'approval'
  epoch?: number
}
export type PushResult = { ok: true } | Refusal
export type ResetResult = { ok: true; epoch: number } | Refusal

/** The three server calls sync needs. The real one talks to Supabase; tests use an in-memory one. */
export interface SyncApi {
  pull(source: Source, since: number): Promise<Pulled>
  push(source: Source, epoch: number, rows: Rows, summary?: unknown): Promise<PushResult>
  /** clear the server copy and start a new epoch, which the server picks; `expect` is the epoch last agreed with */
  reset(source: Source, expect: number): Promise<ResetResult>
}

/**
 * The server will not take this person's progress right now. Nothing on the device is changed when this is
 * thrown: the caller stops syncing and keeps the local copy.
 */
export class SyncRefused extends Error {
  constructor(public reason: 'consent' | 'approval') {
    super(reason === 'consent' ? 'Recording is off until you agree to the notice.' : 'Waiting for a mentor to approve you.')
    this.name = 'SyncRefused'
  }
}

/** What a device remembers between syncs, per signed-in person and source. */
export interface SyncMeta {
  /** the server epoch this device last agreed with */
  epochSeen: number
  /**
   * The device's own epoch at that time. The two are separate numbers: the server picks its epochs, the
   * device stamps its own on a reset or a replacing import. A different device epoch now means "a reset or
   * replacing import happened here since the last sync". (Absent in memory saved by the first version, where
   * the two were the same number.)
   */
  localEpoch?: number
  /** the server's count of "delete my data" when this device last synced */
  gen?: number
  /** the server's running number up to which this device has pulled */
  cursor: number
  pushed: Pushed
  /** fingerprint of the digest for mentors last sent */
  digest?: string
  /** which link between this device and an account this memory belongs to (see account.ts) */
  link?: string
}

/** How to read and write one kind of local progress. */
export interface Local<T> {
  epoch(p: T): number
  withEpoch(p: T, epoch: number): T
  empty(): T
  rows(p: T): Rows
  /** fold pulled rows into `p`, keeping p's epoch */
  apply(p: T, pulled: Rows): T
  /** the device's clock (tests replace it) */
  now?: () => number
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
  /** records too large to send: they stay on the device */
  held: number
}

/** The digest for the mentors' list, with a fingerprint so an unchanged one is not sent again. */
export type Summary<T> = (p: T) => { hash: string; data: unknown } | undefined

const pulledCount = (p: Rows) =>
  p.attempts.length + p.qstate.length + p.notes.length + (p.mocks?.length ?? 0) + (p.drill?.length ?? 0) + (p.meta ? 1 : 0)

/** A pull, checked: if the server says it may not take this person's progress, stop before anything else. */
async function pull(api: SyncApi, source: Source, since: number): Promise<Pulled> {
  const p = cleanPulled(await api.pull(source, since))
  if (!p.consent) throw new SyncRefused('consent')
  if (!p.approved) throw new SyncRefused('approval')
  return p
}

/**
 * One sync of one source.
 *
 * - The server says the person has not agreed to the notice (or deleted their data), or is not approved:
 *   stop (SyncRefused). The device's copy is left exactly as it is.
 * - First link of this device to this person (no memory), or the server copy was deleted since this device
 *   last synced: everything on the device and on the server is joined and nothing is thrown away.
 * - This device reset or replaced its progress since it last synced: the server copy is cleared and replaced
 *   by this one, under a new epoch the server picks.
 * - Another device did: this device's copy is replaced by the server's.
 * - Both did: the two copies are joined (neither side's work since its reset is lost).
 * - Otherwise: pull what is new, fold it in, push what the server lacks.
 *
 * The device's own epoch never goes backwards here, so a tab that was left open cannot win over the result.
 */
export async function syncSource<T>(
  api: SyncApi,
  source: Source,
  local: T,
  meta0: SyncMeta | null,
  io: Local<T>,
  summary?: Summary<T>,
  attempt = 0,
): Promise<SyncResult<T>> {
  const retry = () => {
    // the server's epoch moved while this sync ran (another device reset just now): look again, twice at most
    if (attempt >= 2) throw new Error('Your progress changed on another device during the sync. It will be tried again.')
    return syncSource(api, source, local, meta0, io, summary, attempt + 1)
  }
  const mine = io.epoch(local)
  let meta = meta0
  const since = meta ? meta.cursor : 0
  let pulled = await pull(api, source, since)

  // "delete my data" was used since this device last synced: what it remembers having sent is gone
  if (meta && (meta.gen ?? 0) !== pulled.gen) meta = null

  if (meta) {
    const hereChanged = mine !== (meta.localEpoch ?? meta.epochSeen)
    const thereChanged = pulled.epoch !== meta.epochSeen
    if (thereChanged && !hereChanged) return takeServer(api, source, mine, io, summary, retry)
    if (hereChanged && !thereChanged) {
      const r = await api.reset(source, meta.epochSeen)
      if (r.ok) {
        const fresh: SyncMeta = { epochSeen: r.epoch, localEpoch: mine, gen: pulled.gen, cursor: pulled.cursor, pushed: emptyPushed() }
        const n = await pushAll(api, source, r.epoch, io.rows(local), fresh, summary?.(local))
        if (n.moved) return retry()
        return { local, adopt: 'none', meta: n.meta, pushed: n.count, pulled: 0, held: n.held }
      }
      if (r.reason !== 'epoch') throw new SyncRefused(r.reason)
      // another device moved the epoch at this very moment: join, as below
      meta = null
    } else if (hereChanged && thereChanged) {
      meta = null
    }
  }

  let merged: T
  let base: SyncMeta
  if (!meta) {
    if (since !== 0) pulled = await pull(api, source, 0)
    merged = pulledCount(pulled) ? io.apply(local, pulled) : local
    base = { epochSeen: pulled.epoch, localEpoch: mine, gen: pulled.gen, cursor: pulled.cursor, pushed: notePulled(pulled, emptyPushed()) }
  } else {
    merged = pulledCount(pulled) ? io.apply(local, pulled) : local
    base = { ...meta, localEpoch: mine, gen: pulled.gen, cursor: pulled.cursor, pushed: notePulled(pulled, meta.pushed) }
  }

  const n = await pushAll(api, source, base.epochSeen, io.rows(merged), base, summary?.(merged))
  if (n.moved) return retry()
  return { local: merged, adopt: pulledCount(pulled) ? 'merge' : 'none', meta: n.meta, pushed: n.count, pulled: pulledCount(pulled), held: n.held }
}

/** Another device reset or replaced this person's progress: start again from the server's copy. */
async function takeServer<T>(api: SyncApi, source: Source, mine: number, io: Local<T>, summary: Summary<T> | undefined, retry: () => Promise<SyncResult<T>>): Promise<SyncResult<T>> {
  const all = await pull(api, source, 0)
  // a new epoch of the device's own, later than the old one, so every other tab's copy gives way to this one
  const fresh = Math.max(mine + 1, (io.now ?? Date.now)())
  const local = io.apply(io.withEpoch(io.empty(), fresh), all)
  const meta: SyncMeta = { epochSeen: all.epoch, localEpoch: fresh, gen: all.gen, cursor: all.cursor, pushed: notePulled(all, emptyPushed()) }
  const n = await pushAll(api, source, all.epoch, io.rows(local), meta, summary?.(local))
  if (n.moved) return retry()
  return { local, adopt: 'replace', meta: n.meta, pushed: n.count, pulled: pulledCount(all), held: n.held }
}

async function pushAll(
  api: SyncApi,
  source: Source,
  epoch: number,
  rows: Rows,
  meta: SyncMeta,
  digest: { hash: string; data: unknown } | undefined,
): Promise<{ meta: SyncMeta; count: number; held: number; moved?: boolean }> {
  const { changes, after, count, held } = changedRows(rows, meta.pushed)
  const sendDigest = !!digest && digest.hash !== meta.digest
  const parts = count ? chunks(changes) : []
  if (!parts.length && !sendDigest) return { meta, count: 0, held }
  if (!parts.length) parts.push({ attempts: [], qstate: [], notes: [] })
  for (let i = 0; i < parts.length; i++) {
    const res = await api.push(source, epoch, parts[i], sendDigest && i === parts.length - 1 ? digest!.data : undefined)
    if (!res.ok) {
      if (res.reason === 'epoch') return { meta, count: 0, held, moved: true }
      throw new SyncRefused(res.reason)
    }
  }
  return { meta: { ...meta, pushed: after, ...(sendDigest ? { digest: digest!.hash } : {}) }, count, held }
}

/** How many records on the device the server does not have yet, as far as this device knows. */
export function unsentCount<T>(local: T, meta: SyncMeta | null, io: Local<T>): number {
  // a reset or replacing import since the last sync: the whole copy still has to go up
  const pushed = meta && io.epoch(local) === (meta.localEpoch ?? meta.epochSeen) ? meta.pushed : emptyPushed()
  const { count, held } = changedRows(io.rows(local), pushed)
  return count + held
}
