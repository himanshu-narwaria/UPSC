import { del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval'

/**
 * The browser database (IndexedDB), through idb-keyval. Where a browser has no IndexedDB at all, idb-keyval
 * throws on the spot instead of returning a failed promise, which slips past every `.catch()`. These always
 * return a promise, so callers handle "no database" the same way as any other failed save.
 */
export async function get<T = unknown>(key: string): Promise<T | undefined> {
  return idbGet<T>(key)
}

export async function set(key: string, value: unknown): Promise<void> {
  await idbSet(key, value)
}

export async function del(key: string): Promise<void> {
  await idbDel(key)
}
