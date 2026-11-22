import type { Choice, Confidence } from '../types'

/** An open set of option questions. Stored apart from the main practice set, so "Continue" on Today never mixes them. */
export interface OptSession {
  title: string
  ids: string[]
  index: number
  answered: Record<string, { choice: Choice | null; confidence: Confidence | null }>
  skipped?: string[]
  back: string
}

const KEY = 'pyq-options-session'
let current: OptSession | null = null

export function saveOptSession(s: OptSession) {
  current = s
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* lasts until the page closes */
  }
}

export function loadOptSession(): OptSession | null {
  if (current) return current
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) current = JSON.parse(raw) as OptSession
  } catch {
    /* ignore */
  }
  return current
}

export function clearOptSession() {
  current = null
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

/** The saved set with questions that no longer exist removed; null when nothing usable is left. */
export function validOptSession(exists: (id: string) => boolean): OptSession | null {
  const s = loadOptSession()
  if (!s || !Array.isArray(s.ids)) return null
  const ids = s.ids.filter(exists)
  if (!ids.length) return null
  if (ids.length === s.ids.length) return s
  const before = s.ids.slice(0, s.index).filter(exists).length
  const cleaned = { ...s, ids, index: Math.min(before, ids.length) }
  saveOptSession(cleaned)
  return cleaned
}
