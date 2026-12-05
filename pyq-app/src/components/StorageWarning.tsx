import { useState } from 'react'
import { exportProgress } from '../lib/backup'
import { getProgress } from '../lib/store'
import { useStorageHealth } from '../lib/storageHealth'

/** 1: the quick save is failing but the browser database still holds everything. 2: nothing is being saved. */
type Level = 0 | 1 | 2

/** the worst level the student has already hidden since the app was opened */
let hidden: Level = 0

/**
 * Shown on Today when saving on this device is failing (storage full or blocked), so the student hears of it
 * where they work and not only on the Me page. It can be hidden, and then stays hidden until the app is
 * opened again or the problem gets worse.
 */
export default function StorageWarning() {
  const health = useStorageHealth()
  const [, setTick] = useState(0)
  const level: Level = !health.localFailed ? 0 : health.idbFailed ? 2 : 1
  if (level === 0 || level <= hidden) return null
  return (
    <div className="storage-warning" role="alert">
      <span>
        {level === 2 ? (
          <>
            <strong>Your new answers are not being saved.</strong> This browser's storage is full or blocked. Save a backup file now, then free some
            space.
          </>
        ) : (
          <>
            <strong>This browser has run short of space for your progress.</strong> Your answers are still being saved, but save a backup file now to be safe.
          </>
        )}
      </span>
      <span className="row gap">
        <button className="btn btn-small" onClick={() => exportProgress(getProgress())}>
          Back up now
        </button>
        <button
          className="btn btn-small btn-quiet"
          onClick={() => {
            hidden = level
            setTick((n) => n + 1)
          }}
        >
          Hide
        </button>
      </span>
    </div>
  )
}
