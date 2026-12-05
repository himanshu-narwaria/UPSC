import { get, set } from './kv'
import { reportSave } from './storageHealth'

/**
 * One saved copy of progress, kept safe across browser tabs. Both stores (the main progress and From the
 * options) are built on this.
 *
 * Two copies, each stamped with savedAt:
 * - localStorage, written synchronously on every change, so nothing is lost if the tab closes at once;
 * - IndexedDB, written shortly after, which has far more room if localStorage ever fills up.
 * On load the two are merged, so neither can roll the other back.
 *
 * Several tabs: each tab writes its whole copy, so the last one to save would win. To make sure no tab's
 * record is ever lost that way:
 * - before every change a tab folds in whatever is in storage, if it is not what the tab last saw there;
 * - when another tab saves, this tab is told (the browser's `storage` event carries the exact text that was
 *   written, even if it has been written over since). It folds that in, and if it then holds anything that
 *   storage lacks, it saves the union. Two tabs that save at the same instant, each without the other's
 *   answer, therefore both end up saving both answers.
 * "Holds anything more" is a strict test (missing or strictly newer records), so tabs cannot keep answering
 * each other for ever.
 */
export interface TabStoreOptions<T> {
  key: string
  empty(): T
  /** anything in, a safe copy out (null when it is not one) */
  clean(data: unknown): T | null
  merge(a: T, b: T): T
  /** whether `mine` holds anything `theirs` lacks */
  hasMore(mine: T, theirs: T): boolean
}

export interface TabStore<T> {
  get(): T
  /** Every change goes through here: pick up other tabs' work, apply the change, save both copies. */
  mutate(fn: (p: T) => T): void
  /** Fold in what another tab may have saved. True if this tab's copy changed. */
  sync(): boolean
  /** Load once (both copies, merged) and start listening for other tabs. Safe to call many times. */
  load(): Promise<void>
  /** Write the IndexedDB copy now instead of in a moment. */
  saveIdb(): void
  subscribe(cb: () => void): () => void
}

export function createTabStore<T extends { savedAt?: number }>(o: TabStoreOptions<T>): TabStore<T> {
  let state = o.empty()
  /** the latest savedAt seen anywhere, so this tab's next save is stamped after it */
  let knownSavedAt = 0
  /** the text in storage that this tab last wrote or folded in; anything else there is another tab's save */
  let knownRaw: string | null = null
  /** this tab holds something that the text in storage lacks */
  let ahead = false
  let idbTimer: ReturnType<typeof setTimeout> | undefined
  let loaded: Promise<void> | null = null
  const listeners = new Set<() => void>()

  const notify = () => listeners.forEach((l) => l())

  function parse(raw: string): T | null {
    try {
      return o.clean(JSON.parse(raw))
    } catch {
      return null
    }
  }

  function readRaw(): string | null {
    try {
      return localStorage.getItem(o.key)
    } catch {
      return null
    }
  }

  function saveLocal() {
    try {
      const raw = JSON.stringify(state)
      localStorage.setItem(o.key, raw)
      knownRaw = raw
      ahead = false
      reportSave(o.key, { localFailed: false })
    } catch {
      // full or unavailable: the IndexedDB copy still holds everything, but say so
      ahead = true
      reportSave(o.key, { localFailed: true })
    }
  }

  function saveIdb() {
    clearTimeout(idbTimer)
    idbTimer = undefined
    set(o.key, state).then(
      () => reportSave(o.key, { idbFailed: false }),
      // unavailable: the localStorage copy still holds it
      () => reportSave(o.key, { idbFailed: true }),
    )
  }

  function saveIdbSoon() {
    clearTimeout(idbTimer)
    idbTimer = setTimeout(saveIdb, 400)
  }

  /** Fold another copy into this tab's. True if this tab gained anything from it. */
  function fold(other: T): boolean {
    knownSavedAt = Math.max(knownSavedAt, other.savedAt ?? 0)
    if (!o.hasMore(other, state)) return false
    state = o.merge(state, other)
    return true
  }

  /** Look at storage; if it is not what this tab last saw there, another tab saved: fold it in. */
  function pull(): boolean {
    const raw = readRaw()
    if (raw === null || raw === knownRaw) return false
    knownRaw = raw
    const disk = parse(raw)
    if (!disk) {
      ahead = true
      return false
    }
    const gained = fold(disk)
    ahead = o.hasMore(state, disk)
    return gained
  }

  /** The same, for callers outside: screens and the database copy are brought up to date as well. */
  function sync(): boolean {
    const gained = pull()
    if (gained) {
      saveIdbSoon()
      notify()
    }
    return gained
  }

  function mutate(fn: (p: T) => T) {
    pull()
    state = { ...fn(state), savedAt: Math.max(Date.now(), knownSavedAt + 1) }
    knownSavedAt = state.savedAt!
    saveLocal()
    notify()
    saveIdbSoon()
  }

  /**
   * Another tab saved (`written` is the text it wrote), or this tab is back in view. Take in the other tab's
   * work, and save again if this tab is left holding more than storage does.
   */
  function reconcile(written?: string | null) {
    let gained = false
    if (written != null && written !== knownRaw && written !== readRaw()) {
      // storage has been written over since (by this tab or a third one): the event's copy is the only
      // place the other tab's work can be read from
      const copy = parse(written)
      if (copy && fold(copy)) {
        gained = true
        ahead = true
      }
    }
    if (pull()) gained = true
    const behind = ahead
    if (behind) saveLocal()
    if (gained || behind) saveIdbSoon()
    if (gained) notify()
  }

  function load(): Promise<void> {
    if (loaded) return loaded
    loaded = (async () => {
      let fromIdb: T | null = null
      try {
        fromIdb = o.clean(await get(o.key))
      } catch {
        // no database in this browser: localStorage alone (and no undo copy, which only fits there)
        reportSave(o.key, { idbFailed: true })
      }
      const raw = readRaw()
      const fromLocal = raw === null ? null : parse(raw)
      state = fromIdb && fromLocal ? o.merge(fromIdb, fromLocal) : (fromIdb ?? fromLocal ?? o.empty())
      knownSavedAt = state.savedAt ?? 0
      knownRaw = raw
      // the database held work that localStorage lost (it was full, or another tab wrote over it): put it back
      if (fromIdb && (!fromLocal || o.hasMore(state, fromLocal))) saveLocal()
      // and the other way round (the tab was closed before its delayed save to the database ran)
      if (fromLocal && (!fromIdb || o.hasMore(state, fromIdb))) saveIdbSoon()
      notify()

      if (typeof window === 'undefined') return
      const flush = () => {
        if (idbTimer) saveIdb()
      }
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flush()
        // back on a tab that was left open: pick up anything saved elsewhere meanwhile
        else reconcile()
      })
      window.addEventListener('pagehide', flush)
      // another tab saved: show its work here straight away, and make sure ours is not lost under it
      window.addEventListener('storage', (e) => {
        if (e.key === o.key) reconcile(e.newValue)
      })
    })()
    return loaded
  }

  return {
    get: () => state,
    mutate,
    sync,
    load,
    saveIdb,
    subscribe(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
  }
}
