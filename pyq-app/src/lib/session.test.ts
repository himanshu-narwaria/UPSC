import { beforeEach, describe, expect, it } from 'vitest'

// a tiny in-memory localStorage, since tests run outside a browser
const store = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage

const { saveSession, validSession, openSession, clearSession } = await import('./session')

const exists = (id: string) => !id.startsWith('gone')

describe('saved practice set after a data rebuild', () => {
  beforeEach(() => {
    store.clear()
    clearSession()
  })

  it('drops questions that no longer exist and keeps the place', () => {
    saveSession({
      kind: 'practice',
      title: 't',
      ids: ['a', 'gone1', 'b', 'c', 'gone2', 'd'],
      index: 3,
      answered: { a: { choice: 'a', confidence: 'sure' }, gone1: { choice: 'b', confidence: null } },
      back: '/',
    })
    const s = validSession(exists)!
    expect(s.ids).toEqual(['a', 'b', 'c', 'd'])
    // it was on 'c' (index 3 of the old list); 'c' is index 2 of the new one
    expect(s.ids[s.index]).toBe('c')
    expect(Object.keys(s.answered)).toEqual(['a'])
  })

  it('offers no Continue when nothing in the set exists any more', () => {
    saveSession({ kind: 'practice', title: 't', ids: ['gone1', 'gone2'], index: 0, answered: {}, back: '/' })
    expect(openSession(exists)).toBeNull()
  })

  it('leaves a healthy set untouched', () => {
    const s = { kind: 'practice' as const, title: 't', ids: ['a', 'b'], index: 1, answered: {}, back: '/' }
    saveSession(s)
    expect(validSession(exists)).toEqual(s)
  })
})
