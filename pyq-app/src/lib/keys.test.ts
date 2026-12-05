import { describe, expect, it } from 'vitest'
import { isCharKey, shortcutBlocked } from './keys'
import { cleanProgress } from './progressData'

/** a key press on an element that sits inside the given kinds of element (matched by a word in the selector) */
const press = (key: string, inside: string[] = [], extra: Partial<KeyboardEvent> = {}) =>
  ({
    key,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    defaultPrevented: false,
    target: { closest: (selector: string) => (inside.some((word) => selector.includes(word)) ? {} : null) },
    ...extra,
  }) as unknown as KeyboardEvent

describe('shortcut keys', () => {
  it('knows which keys type a character', () => {
    expect(['a', 'D', '1', '?'].every(isCharKey)).toBe(true)
    expect([' ', 'Enter', 'ArrowRight', 'Tab', 'Escape'].some(isCharKey)).toBe(false)
  })

  it('lets letters, numbers, arrows and Enter through when nothing claims them', () => {
    for (const key of ['a', 'd', '1', '3', 't', 'ArrowRight', 'ArrowLeft', 'Enter', ' ']) expect(shortcutBlocked(press(key), true)).toBe(false)
  })

  it('turns off letters and numbers, and nothing else, when shortcuts are off (WCAG 2.1.4)', () => {
    for (const key of ['a', 'D', '1', '3', 't', 'f']) expect(shortcutBlocked(press(key), false)).toBe(true)
    for (const key of ['ArrowRight', 'ArrowLeft', 'Enter', ' ']) expect(shortcutBlocked(press(key), false)).toBe(false)
  })

  it('leaves arrow keys to a group of options that has focus, and to a scroll area', () => {
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
      expect(shortcutBlocked(press(key, ['radiogroup']), true)).toBe(true)
      expect(shortcutBlocked(press(key, ['data-scroll-area']), true)).toBe(true)
    }
    // a letter pressed while an option has focus still picks that letter's option
    expect(shortcutBlocked(press('b', ['radiogroup']), true)).toBe(false)
  })

  it('still leaves typing to text fields, Enter and Space to buttons, and everything to an open dialog', () => {
    expect(shortcutBlocked(press('a', ['textarea']), true)).toBe(true)
    expect(shortcutBlocked(press('Enter', ['button']), true)).toBe(true)
    expect(shortcutBlocked(press(' ', ['[role="radio"]']), true)).toBe(true)
    expect(shortcutBlocked(press('ArrowRight', ['button']), true)).toBe(false)
    expect(shortcutBlocked(press('ArrowRight', ['dialog']), true)).toBe(true)
    expect(shortcutBlocked(press('a', [], { ctrlKey: true }), true)).toBe(true)
    expect(shortcutBlocked(press('ArrowRight', [], { defaultPrevented: true }), true)).toBe(true)
  })
})

describe('the "Keyboard shortcuts" setting', () => {
  it('survives saving, backup and import, and anything that is not on or off is dropped', () => {
    const file = (settings: unknown) => cleanProgress({ version: 1, attempts: [], q: {}, mocks: [], settings })
    expect(file({ shortcuts: false })?.settings?.shortcuts).toBe(false)
    expect(file({ shortcuts: true })?.settings?.shortcuts).toBe(true)
    expect(file({ shortcuts: 'no' })?.settings?.shortcuts).toBeUndefined()
    expect(file({})?.settings?.shortcuts).toBeUndefined()
  })
})
