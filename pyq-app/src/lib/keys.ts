/**
 * Shortcut keys must never take over from the browser's own handling of the focused element:
 * typing goes into text fields, and Enter or Space activates the focused button or link.
 */
export function shortcutBlocked(e: KeyboardEvent): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return true
  const el = e.target as HTMLElement | null
  if (!el || !el.closest) return false
  if (el.closest('input, textarea, select, [contenteditable="true"]')) return true
  if ((e.key === 'Enter' || e.key === ' ') && el.closest('button, a[href], summary, [role="button"], [role="radio"], [role="tab"]')) return true
  // keys pressed inside an open dialog belong to the dialog
  if (el.closest('[role="dialog"], dialog')) return true
  return false
}
