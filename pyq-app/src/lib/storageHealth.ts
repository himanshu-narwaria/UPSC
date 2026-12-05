import { useSyncExternalStore } from 'react'

/** Storage health, shown as a warning when saving fails. */
export interface StorageHealth {
  /** localStorage refused the last save (usually because it is full) */
  localFailed: boolean
  /** the browser database (IndexedDB) refused the last save, or the browser has none */
  idbFailed: boolean
  /** whether the browser agreed not to clear this site's data on its own */
  persisted: boolean | null
}

let health: StorageHealth = { localFailed: false, idbFailed: false, persisted: null }
const listeners = new Set<() => void>()
/** each saved copy (main progress, From the options) reports for itself; one failing is enough to warn */
const byKey = new Map<string, { localFailed?: boolean; idbFailed?: boolean }>()

function publish(next: StorageHealth) {
  if (next.localFailed === health.localFailed && next.idbFailed === health.idbFailed && next.persisted === health.persisted) return
  health = next
  listeners.forEach((l) => l())
}

/** Called by a store after each save attempt. */
export function reportSave(key: string, result: { localFailed?: boolean; idbFailed?: boolean }) {
  byKey.set(key, { ...byKey.get(key), ...result })
  const all = [...byKey.values()]
  publish({ ...health, localFailed: all.some((r) => r.localFailed), idbFailed: all.some((r) => r.idbFailed) })
}

export function setPersisted(persisted: boolean) {
  publish({ ...health, persisted })
}

export function storageHealth(): StorageHealth {
  return health
}

export function useStorageHealth(): StorageHealth {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => health,
  )
}
