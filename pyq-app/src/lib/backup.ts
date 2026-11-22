import type { Progress } from '../types'
import { getOptProgress } from './optionStore'
import { actions } from './store'

export function downloadJson(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Save a backup file and remember when, for the reminder. */
export function exportProgress(progress: Progress) {
  // the "From the options" answers ride along in their own field, so the file stays a normal progress file
  downloadJson(`prelims-pyq-progress-${new Date().toISOString().slice(0, 10)}.json`, { ...progress, optionPractice: getOptProgress() })
  actions.setSettings({ lastBackup: Date.now() })
}

/** Remind once there is real work to lose: 30+ answers and no backup in the last week. */
export function backupDue(progress: Progress, now: number = Date.now()): { due: boolean; days: number | null } {
  const last = progress.settings?.lastBackup
  const days = last ? Math.floor((now - last) / 86_400_000) : null
  const due = progress.attempts.length >= 30 && (days === null || days >= 7)
  return { due, days }
}
