import { getProgress } from './store'

/**
 * Letter and number shortcuts (A–D, 1–3, T, F) can be turned off on the Me screen: with speech input or
 * a screen reader a stray letter would otherwise pick an answer. Arrows, Enter and Space are not affected.
 */
export function shortcutsOn(): boolean {
  return getProgress().settings?.shortcuts !== false
}

/** A key that types a character (a letter, a digit, punctuation). Space is handled apart: it presses buttons. */
export function isCharKey(key: string): boolean {
  return key.length === 1 && key !== ' '
}

type KeyLike = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'defaultPrevented' | 'target'>

/**
 * Shortcut keys must never take over from the browser's own handling of the focused element:
 * typing goes into text fields, Enter or Space activates the focused button or link, and arrow keys
 * inside a group of options move between the options instead of changing the question.
 */
export function shortcutBlocked(e: KeyLike, charKeys: boolean = shortcutsOn()): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return true
  if (!charKeys && isCharKey(e.key)) return true
  const el = e.target as HTMLElement | null
  if (!el || !el.closest) return false
  if (el.closest('input, textarea, select, [contenteditable="true"]')) return true
  if ((e.key === 'Enter' || e.key === ' ') && el.closest('button, a[href], summary, [role="button"], [role="radio"], [role="tab"]')) return true
  // arrow keys on a focused option belong to the group of options
  if (e.key.startsWith('Arrow') && el.closest('[role="radiogroup"]')) return true
  // a sideways-scrolling area that has focus scrolls with the arrow keys
  if (e.key.startsWith('Arrow') && el.closest('[data-scroll-area]')) return true
  // keys pressed inside an open dialog belong to the dialog
  if (el.closest('[role="dialog"], dialog')) return true
  return false
}
