import { del, get, set } from 'idb-keyval'
import { useSyncExternalStore } from 'react'
import type { Progress } from '../../types'
import type { BankIndex } from '../bank'
import { emptyOptProgress, getOptProgress, optActions, subscribeOptProgress, type OptProgress } from '../optionStore'
import { emptyProgress } from '../progressData'
import { actions, getProgress, subscribeProgress } from '../store'
import type { CloudBackend, Profile, Session } from './backend'
import { cloudConfigured, demoOn } from './config'
import { demoBackend } from './demoBackend'
import { syncSource, type Local, type SyncMeta } from './engine'
import { applyOptions, applyUpsc, noteHash, optionRows, upscRows, type Source } from './rows'
import { supabaseBackend } from './supabaseBackend'
import { buildDigest } from './summary'

/**
 * The signed-in account and the automatic sync. Progress is still saved on the device first, exactly as
 * before; when signed in, changes are sent to the server about 15 seconds after they happen, when the app is
 * hidden or closed, when the connection returns, and every few minutes (which also brings in what was done
 * on the person's other devices).
 */

export interface AccountState {
  /** a server is configured at all */
  enabled: boolean
  /** the first session check has finished */
  ready: boolean
  session: Session | null
  profile: Profile | null
  /** signed in but has not yet agreed to the privacy notice: nothing is sent until they do */
  needsConsent: boolean
  /** this device holds progress linked to someone else: nothing is sent until that is resolved */
  conflict: { email: string } | null
  status: 'idle' | 'syncing' | 'error'
  lastSync: number | null
  error: string
}

const LINK_KEY = 'pyq-sync-link'
const DIGEST_KEY = 'pyq-sync-digest'
const metaKey = (userId: string, source: Source) => `pyq-sync-meta:${userId}:${source}`
const AUTO_DELAY_MS = 15_000
const EVERY_MS = 5 * 60_000

let backend: CloudBackend | null = null
let bank: BankIndex | null = null
let state: AccountState = {
  enabled: false,
  ready: false,
  session: null,
  profile: null,
  needsConsent: false,
  conflict: null,
  status: 'idle',
  lastSync: null,
  error: '',
}
const listeners = new Set<() => void>()
function setState(patch: Partial<AccountState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export function useAccount(): AccountState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )
}
export function getAccount(): AccountState {
  return state
}
export function cloud(): CloudBackend {
  if (!backend) throw new Error('No server is configured')
  return backend
}

const upscIO: Local<Progress> = {
  epoch: (p) => p.epoch ?? 0,
  withEpoch: (p, e) => ({ ...p, epoch: e || undefined }),
  empty: emptyProgress,
  rows: upscRows,
  apply: applyUpsc,
}
const optionsIO: Local<OptProgress> = {
  epoch: (p) => p.epoch ?? 0,
  withEpoch: (p, e) => ({ ...p, epoch: e || undefined }),
  empty: emptyOptProgress,
  rows: optionRows,
  apply: applyOptions,
}

function readLink(): { userId: string; email: string } | null {
  try {
    const raw = localStorage.getItem(LINK_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}
function writeLink(s: Session | null) {
  try {
    if (s) localStorage.setItem(LINK_KEY, JSON.stringify({ userId: s.userId, email: s.email }))
    else localStorage.removeItem(LINK_KEY)
  } catch {
    /* without storage the link lasts this visit */
  }
}

/** Start: called once, after the question bank has loaded. Does nothing unless a server is configured. */
export async function initAccount(b: BankIndex): Promise<void> {
  bank = b
  if (!cloudConfigured()) {
    setState({ enabled: false, ready: true })
    return
  }
  backend = demoOn() ? demoBackend() : supabaseBackend()
  setState({ enabled: true })
  try {
    const s = await backend.session()
    if (s) await afterSignIn(s)
  } catch (e) {
    setState({ error: message(e) })
  }
  setState({ ready: true })
  startAuto()
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

async function afterSignIn(s: Session) {
  const link = readLink()
  const profile = await cloud().myProfile()
  setState({
    session: s,
    profile,
    needsConsent: !profile?.consented_at,
    conflict: link && link.userId !== s.userId ? { email: link.email } : null,
    error: '',
  })
}

export async function sendCode(email: string) {
  await cloud().sendCode(email.trim().toLowerCase())
}

export async function verifyCode(email: string, code: string) {
  const s = await cloud().verifyCode(email.trim().toLowerCase(), code.trim())
  await afterSignIn(s)
  if (canSync()) void syncNow()
}

/** The privacy notice was accepted: record it, link this device, and send the first copy. */
export async function giveConsent(name: string) {
  await cloud().updateMyProfile({ consented_at: new Date().toISOString(), name: name.trim() || null })
  const profile = await cloud().myProfile()
  setState({ profile, needsConsent: false })
  if (!state.conflict) writeLink(state.session)
  await syncNow()
}

/**
 * Someone else's progress is on this device. 'clear' empties it (their copy is on the server if they had
 * signed in) and links this device to the person now signed in.
 */
export async function resolveConflict(how: 'clear' | 'signout') {
  if (how === 'signout') return signOut(false)
  const old = readLink()
  actions.clearDevice()
  optActions.clearDevice()
  if (old) await forgetMeta(old.userId)
  writeLink(state.session)
  setState({ conflict: null })
  if (canSync()) await syncNow()
}

async function forgetMeta(userId: string) {
  try {
    await del(metaKey(userId, 'upsc'))
    await del(metaKey(userId, 'options'))
  } catch {
    /* ignore */
  }
  try {
    localStorage.removeItem(DIGEST_KEY)
  } catch {
    /* ignore */
  }
}

/** Sign out. With `removeLocal` the progress is also removed from this device (a shared computer). */
export async function signOut(removeLocal: boolean) {
  if (canSync()) {
    try {
      await syncNow()
    } catch {
      /* what was not sent stays on the device */
    }
  }
  const s = state.session
  await cloud().signOut()
  if (removeLocal) {
    actions.clearDevice()
    optActions.clearDevice()
    if (s) await forgetMeta(s.userId)
    writeLink(null)
  }
  setState({ session: null, profile: null, needsConsent: false, conflict: null, status: 'idle', error: '', lastSync: null })
}

/** Remove everything this person has on the server (the progress on this device stays). */
export async function deleteMyServerData() {
  const s = state.session
  if (!s) return
  await cloud().deleteMyData()
  await forgetMeta(s.userId)
  writeLink(null)
  const profile = await cloud().myProfile()
  setState({ profile, needsConsent: true, lastSync: null })
}

export function canSync(): boolean {
  return !!backend && !!state.session && !state.needsConsent && !state.conflict && !!bank
}

// ---------------------------------------------------------------- the sync itself

let running: Promise<void> | null = null
let again = false
let adopting = false

export function syncNow(): Promise<void> {
  if (!canSync()) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    setState({ status: 'syncing', error: '' })
    try {
      const work = () => syncBoth()
      // one tab at a time, where the browser can arrange it
      const locks = (navigator as Navigator & { locks?: { request: (n: string, f: () => Promise<void>) => Promise<void> } }).locks
      if (locks) await locks.request('pyq-cloud-sync', work)
      else await work()
      setState({ status: 'idle', lastSync: Date.now() })
    } catch (e) {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      setState({ status: 'error', error: offline ? 'No connection. Your answers are saved here and will be sent later.' : message(e) })
    } finally {
      running = null
      if (again) {
        again = false
        setTimeout(() => void syncNow(), 1000)
      }
    }
  })()
  return running
}

async function syncBoth() {
  const s = state.session!
  const api = cloud().api
  const digestFor = (p: Progress) => {
    const d = buildDigest(bank!, p, getOptProgress())
    const { at: _at, ...rest } = d
    const h = noteHash(JSON.stringify(rest))
    let last = ''
    try {
      last = localStorage.getItem(DIGEST_KEY) ?? ''
    } catch {
      /* ignore */
    }
    if (h === last) return undefined
    pendingDigest = h
    return d
  }
  let pendingDigest = ''

  for (const source of ['upsc', 'options'] as Source[]) {
    const meta = ((await get(metaKey(s.userId, source)).catch(() => undefined)) as SyncMeta | undefined) ?? null
    const r =
      source === 'upsc'
        ? await syncSource(api, 'upsc', getProgress(), meta, upscIO, digestFor)
        : await syncSource(api, 'options', getOptProgress(), meta, optionsIO)
    if (r.adopt !== 'none') {
      adopting = true
      try {
        if (source === 'upsc') actions.adoptSynced(r.local as Progress, r.adopt)
        else optActions.adoptSynced(r.local as OptProgress, r.adopt)
      } finally {
        adopting = false
      }
    }
    await set(metaKey(s.userId, source), r.meta).catch(() => undefined)
    if (source === 'upsc' && pendingDigest) {
      try {
        localStorage.setItem(DIGEST_KEY, pendingDigest)
      } catch {
        /* ignore */
      }
    }
  }
  if (!readLink()) writeLink(s)
}

let timer: ReturnType<typeof setTimeout> | undefined
let started = false

function schedule() {
  if (adopting || !canSync()) return
  clearTimeout(timer)
  timer = setTimeout(() => void syncNow(), AUTO_DELAY_MS)
}

function startAuto() {
  if (started || typeof window === 'undefined') return
  started = true
  subscribeProgress(schedule)
  subscribeOptProgress(schedule)
  window.addEventListener('online', () => void syncNow())
  document.addEventListener('visibilitychange', () => {
    // leaving: send what is pending; coming back: bring in what other devices did meanwhile
    void syncNow()
  })
  setInterval(() => void syncNow(), EVERY_MS)
  cloud().onSessionChange((s) => {
    if (!s && state.session) setState({ session: null, profile: null })
  })
  if (canSync()) void syncNow()
}
