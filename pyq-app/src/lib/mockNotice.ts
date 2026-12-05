import type { MockSession, Progress } from '../types'

/**
 * A mock or timed test whose time ran out while the student was away is scored by the store on the next
 * visit. Today and Mocks say so once, until its result has been opened on this device.
 */
const KEY = 'pyq-mock-results-seen'
/** older than this, a result is history, not news */
const NEWS_DAYS = 14

function seenIds(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** The result page of this mock has been opened here. */
export function markResultSeen(id: string): void {
  const ids = seenIds()
  if (ids.includes(id)) return
  try {
    localStorage.setItem(KEY, JSON.stringify([...ids, id].slice(-50)))
  } catch {
    /* the notice then shows again next time: harmless */
  }
}

/** The latest mock that ran to the end of its time and whose result has not been opened yet; null if none. */
export function unseenTimedOut(progress: Progress, now: number = Date.now()): MockSession | null {
  const seen = new Set(seenIds())
  let found: MockSession | null = null
  for (const m of progress.mocks) {
    if (!m.submittedAt || seen.has(m.id)) continue
    if (m.submittedAt < m.startedAt + m.durationMs || now - m.submittedAt > NEWS_DAYS * 86_400_000) continue
    if (!found || m.submittedAt > found.submittedAt!) found = m
  }
  return found
}
