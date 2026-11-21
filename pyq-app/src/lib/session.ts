import type { Choice, Confidence, Mark } from '../types'

/** One run through a list of questions: a practice set, a revision round, or a mock review. */
export interface Session {
  kind: 'practice' | 'revision' | 'review'
  title: string
  ids: string[]
  index: number
  /** answers given in this session (pre-filled for a mock review) */
  answered: Record<string, { choice: Choice | null; confidence: Confidence | null; marks?: Record<string, Mark> }>
  /** where "Exit" goes back to */
  back: string
  /** CSAT revision: fresh question id -> the due question it stands in for */
  twins?: Record<string, string>
  /** questions already logged as skipped in this set, so coming back to the set does not count them twice */
  skipped?: string[]
}

const KEY = 'pyq-session'

export function saveSession(s: Session) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* the session then lasts until the page is closed */
  }
  current = s
}

let current: Session | null = null

export function loadSession(): Session | null {
  if (current) return current
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) current = JSON.parse(raw) as Session
  } catch {
    /* ignore */
  }
  return current
}

export function startSession(s: Omit<Session, 'index' | 'answered'> & Partial<Pick<Session, 'index' | 'answered'>>) {
  saveSession({ index: 0, answered: {}, ...s })
}

/**
 * Before a new set replaces one that is part done, ask. Answers are saved either way; what would be
 * lost is the place in the set and the questions not reached yet.
 */
export function okToReplace(): boolean {
  const s = loadSession()
  if (!s || s.kind === 'review' || !Array.isArray(s.ids)) return true
  const started = s.index > 0 || Object.keys(s.answered ?? {}).length > 0
  if (!started || s.index >= s.ids.length) return true
  if (typeof window === 'undefined' || typeof window.confirm !== 'function') return true
  return window.confirm(
    `Leave “${s.title}” at question ${s.index + 1} of ${s.ids.length}? Your answers so far are saved; only your place in that set is lost.`,
  )
}

export function clearSession() {
  current = null
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

/** An open set that still has questions left, for the "Continue" button. */
export function openSession(exists: (id: string) => boolean): Session | null {
  const s = validSession(exists)
  return s && s.kind !== 'review' && s.index < s.ids.length ? s : null
}

/**
 * The saved set with any question that no longer exists removed, and the position moved to match.
 * Returns null when nothing usable is left. Saves the cleaned set back if anything changed.
 */
export function validSession(exists: (id: string) => boolean): Session | null {
  const s = loadSession()
  if (!s || !Array.isArray(s.ids)) return null
  const ids = s.ids.filter(exists)
  if (ids.length === s.ids.length) return s
  if (!ids.length) {
    clearSession()
    return null
  }
  const before = s.ids.slice(0, Math.min(s.index, s.ids.length)).filter(exists).length
  const answered: Session['answered'] = {}
  for (const [id, a] of Object.entries(s.answered ?? {})) if (exists(id)) answered[id] = a
  const cleaned: Session = { ...s, ids, index: Math.min(before, ids.length), answered }
  saveSession(cleaned)
  return cleaned
}
