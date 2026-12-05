import { del, get, set } from '../kv'
import { useSyncExternalStore } from 'react'
import type { Progress } from '../../types'
import type { BankIndex } from '../bank'
import { clearOptSession } from '../optionSession'
import { emptyOptProgress, getOptProgress, optActions, subscribeOptProgress, type OptProgress } from '../optionStore'
import { emptyProgress } from '../progressData'
import { clearSession } from '../session'
import { actions, forgetUndoCopy, getProgress, subscribeProgress } from '../store'
import type { CloudBackend, Profile, Session } from './backend'
import { cloudConfigured, demoOn, openedAsFile } from './config'
import { demoBackend } from './demoBackend'
import { SyncRefused, syncSource, unsentCount, type Local, type Summary, type SyncApi, type SyncMeta } from './engine'
import { applyOptions, applyUpsc, noteHash, optionRows, upscRows, type Source } from './rows'
import { AUTH_STORAGE_KEY, loadSupabase, supabaseBackend } from './supabaseBackend'
import { buildDigest } from './summary'

/**
 * The signed-in account and the automatic sync. Progress is still saved on the device first, exactly as
 * before; when signed in, changes are sent to the server about 15 seconds after they happen, when the app is
 * hidden or closed, when the connection returns, and every few minutes (which also brings in what was done
 * on the person's other devices).
 *
 * Three rules keep people's records safe here:
 * - Nothing is sent unless the server says the person has agreed to the notice and has been approved. When
 *   it says otherwise (for instance the data was deleted from another device), syncing stops and the copy on
 *   this device is left exactly as it is.
 * - Progress is removed from a device only after checking that every record of it is on the server.
 * - A device belongs to one account at a time (the "link"). Removing progress from the device cuts the link
 *   first, so the emptied copy can never reach the server as "this person reset their progress", and every
 *   other open tab reloads when someone signs in or out.
 */

export interface AccountState {
  /** a server is configured and this copy of the app may use it */
  enabled: boolean
  /** a server is configured, but this is the downloaded file: signing in is offered on the website only */
  fileOnly: boolean
  /** the first session check has finished */
  ready: boolean
  /** this device may be signed in, but that could not be checked (no connection): shown with "Try again" */
  loadFailed: boolean
  session: Session | null
  profile: Profile | null
  /** signed in but has not agreed to the privacy notice (or deleted their data since): nothing is sent */
  needsConsent: boolean
  /** agreed, but no mentor has approved them yet: nothing is recorded on the server, all stays on the device */
  waiting: boolean
  /** this device holds progress linked to someone else: nothing is sent until that is resolved */
  conflict: { email: string; unsent: number } | null
  status: 'idle' | 'syncing' | 'error'
  lastSync: number | null
  error: string
  /** what just happened, in words, kept while the card changes view */
  notice: string
  /** records too large to send: they stay on this device */
  held: number
}

/** who this device's progress belongs to */
const LINK_KEY = 'pyq-sync-link'
/** who is signed in on this device right now; every tab checks it before sending anything */
const MARK_KEY = 'pyq-sync-user'
/** changed whenever the account changes in one tab, so the others reload */
const REV_KEY = 'pyq-sync-rev'
/** a line to show once after the page reloads itself (this tab only) */
const NOTICE_KEY = 'pyq-sync-notice'
/** older versions kept the digest fingerprint here */
const OLD_DIGEST_KEY = 'pyq-sync-digest'
const metaKey = (userId: string, source: Source) => `pyq-sync-meta:${userId}:${source}`
const AUTO_DELAY_MS = 15_000
const EVERY_MS = 5 * 60_000

interface Link {
  userId: string
  email: string
  /** a new one each time the device is linked; sync memory from an earlier link is ignored */
  id: string
}

let backend: CloudBackend | null = null
let bank: BankIndex | null = null
let state: AccountState = {
  enabled: false,
  fileOnly: false,
  ready: false,
  loadFailed: false,
  session: null,
  profile: null,
  needsConsent: false,
  waiting: false,
  conflict: null,
  status: 'idle',
  lastSync: null,
  error: '',
  notice: '',
  held: 0,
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
  if (!backend) throw new Error('Sign-in has not loaded yet. Check your connection and try again.')
  return backend
}
export function clearNotice() {
  if (state.notice) setState({ notice: '' })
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

// ---------------------------------------------------------------- small things kept in this browser

function lsGet(key: string): string | null | undefined {
  try {
    return localStorage.getItem(key)
  } catch {
    return undefined // storage is not available at all
  }
}
function lsSet(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key)
    else if (localStorage.getItem(key) !== value) localStorage.setItem(key, value)
    return true
  } catch {
    return false // full or unavailable: these then last for this visit only
  }
}

let memoryLink: Link | null = null
/**
 * The link this tab is working under. If the stored one is no longer this one, another tab has removed the
 * progress or linked the device afresh, and what this tab holds in memory describes a device that is gone.
 */
let tabLinkId: string | null = null
function readLink(): Link | null {
  const raw = lsGet(LINK_KEY)
  if (raw === undefined) return memoryLink
  try {
    const l = raw ? (JSON.parse(raw) as Partial<Link>) : null
    return l && typeof l.userId === 'string' ? { userId: l.userId, email: String(l.email ?? ''), id: String(l.id ?? '') } : null
  } catch {
    return null
  }
}
function writeLink(s: Session | null): Link | null {
  memoryLink = s ? { userId: s.userId, email: s.email, id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}` } : null
  lsSet(LINK_KEY, memoryLink ? JSON.stringify(memoryLink) : null)
  tabLinkId = memoryLink?.id ?? null
  return memoryLink
}
/** The link between this device and the signed-in person, made now if the device belongs to nobody yet. */
function ensureLink(s: Session): Link {
  const l = readLink()
  if (l && l.userId === s.userId && l.id) {
    tabLinkId = l.id
    return l
  }
  return writeLink(s)!
}

/** Tell the other open tabs that the account changed: they reload and take it from there. */
function announce() {
  lsSet(REV_KEY, `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`)
}

/**
 * Progress was just removed from this device for the next person. Start the page afresh, so that nothing of
 * the last person is left in this tab's memory either (an open note, a set on screen, the Undo button, a
 * mentor's lists), and say what happened once it is back.
 */
function startAfresh(notice: string) {
  try {
    if (notice) sessionStorage.setItem(NOTICE_KEY, notice)
  } catch {
    /* the line is then simply not shown */
  }
  if (typeof location !== 'undefined') location.reload()
}
function takeNotice(): string {
  try {
    const n = sessionStorage.getItem(NOTICE_KEY) ?? ''
    sessionStorage.removeItem(NOTICE_KEY)
    return n
  } catch {
    return ''
  }
}

/** The sign-in changed under this tab (another tab signed out, or someone else signed in). */
class StaleTab extends Error {}
/** Progress on this device changed in a way the running sync did not expect: go round again. */
class TryAgain extends Error {}

/** false when the mark could not be written (storage full): it then proves nothing, and is not consulted */
let markKept = true
function setMark(userId: string | null) {
  markKept = lsSet(MARK_KEY, userId)
}

function assertStillSignedIn(s: Session) {
  const mark = lsGet(MARK_KEY)
  if (markKept && mark !== undefined && mark !== s.userId) throw new StaleTab()
  // linked afresh, or unlinked, by another tab since this one last looked
  if (tabLinkId !== null && lsGet(LINK_KEY) !== undefined && readLink()?.id !== tabLinkId) throw new StaleTab()
}

/**
 * This tab's idea of the account is out of date: start again from what is stored. At most once every few
 * seconds, so that a browser that keeps refusing to store anything cannot make the page reload for ever.
 */
function reloadStale() {
  if (typeof location === 'undefined') return
  try {
    const last = Number(sessionStorage.getItem('pyq-sync-reloaded') ?? 0)
    if (Date.now() - last < 10_000) {
      setState({ session: null, profile: null, needsConsent: false, waiting: false, conflict: null, status: 'idle', loadFailed: true, error: 'The sign-in on this device changed. Reload the page.' })
      return
    }
    sessionStorage.setItem('pyq-sync-reloaded', String(Date.now()))
  } catch {
    /* without session storage there is no count to keep: reload */
  }
  location.reload()
}

async function readMeta(userId: string, source: Source, link: Link | null): Promise<SyncMeta | null> {
  const meta = ((await get(metaKey(userId, source)).catch(() => undefined)) as SyncMeta | undefined) ?? null
  // memory from an earlier link of this device (before its progress was removed, say) no longer describes it
  return meta && link && meta.link === link.id ? meta : null
}

async function forgetMeta(userId: string) {
  for (const source of ['upsc', 'options'] as Source[]) {
    try {
      await del(metaKey(userId, source))
    } catch {
      /* it is ignored anyway once the link is gone */
    }
  }
  lsSet(OLD_DIGEST_KEY, null)
}

// ---------------------------------------------------------------- starting up

async function ensureBackend(): Promise<CloudBackend> {
  if (backend) return backend
  // the pretend server exists only in the build made for the checks; see config.ts
  if (import.meta.env.MODE !== 'production' && demoOn()) backend = demoBackend()
  else backend = supabaseBackend(await loadSupabase())
  backend.onSessionChange((s) => {
    if (!s && state.session) {
      setMark(null)
      setState({ session: null, profile: null, needsConsent: false, waiting: false, conflict: null, status: 'idle' })
    }
  })
  return backend
}

/** Whether this device may hold a sign-in: only then is the sign-in code loaded when the app opens. */
function mayBeSignedIn(): boolean {
  if (demoOn()) return true
  const auth = lsGet(AUTH_STORAGE_KEY)
  return auth === undefined || auth !== null || !!lsGet(MARK_KEY)
}

/** Start: called once, after the question bank has loaded. Does nothing unless a server is configured. */
export async function initAccount(b: BankIndex): Promise<void> {
  bank = b
  if (!cloudConfigured()) {
    setState({ enabled: false, ready: true })
    return
  }
  if (openedAsFile()) {
    // the downloaded file: no sign-in is offered there (see config.ts), only where to find it
    setState({ enabled: false, fileOnly: true, ready: true })
    return
  }
  setState({ enabled: true, notice: takeNotice() })
  startAuto()
  if (mayBeSignedIn()) await connect()
  setState({ ready: true })
}

/** Load the sign-in code and pick up the session kept on this device. */
async function connect(): Promise<void> {
  try {
    const be = await ensureBackend()
    const s = await be.session()
    if (s) await afterSignIn(s)
    else setMark(null)
    setState({ loadFailed: false })
    if (canSync()) void syncNow()
  } catch (e) {
    // no connection, most likely: this device may well be signed in, it just cannot be checked right now
    setState({ loadFailed: true, error: message(e) })
  }
}

/** "Try again" after the sign-in code failed to load. */
export async function retryConnect(): Promise<void> {
  setState({ error: '' })
  await connect()
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

async function afterSignIn(s: Session, fresh = false) {
  let link = readLink()
  const profile = await cloud().myProfile()
  let conflict: AccountState['conflict'] = null
  // The same email under a new account id is the same person (the address was proved by the emailed code):
  // they deleted their account and came back. Anyone else is asked before anything is mixed.
  const mine = !!link && (link.userId === s.userId || (!!link.email && link.email === s.email))
  if (link && !mine) conflict = { email: link.email, unsent: await unsentFor(link.userId, link) }
  else if (link && (fresh || link.userId !== s.userId)) {
    // A new sign-in (not just the page opening again) links the device afresh: whatever happened to the
    // progress here while nobody was signed in ("Delete all my progress", an import, another person's
    // answers) is then joined with the server's copy, never sent as "this person reset their progress".
    link = writeLink(s)
  }
  tabLinkId = conflict ? null : (link?.id ?? null)
  setMark(s.userId)
  setState({ session: s, profile, needsConsent: !profile?.consented_at, waiting: !!profile && !profile.approved, conflict, error: '' })
}

/** Read the profile again: has consent been given or withdrawn elsewhere, has a mentor approved? */
export async function refreshProfile(): Promise<void> {
  if (!backend || !state.session) return
  const profile = await backend.myProfile()
  if (!state.session) return
  const was = state.needsConsent || state.waiting
  setState({ profile, needsConsent: !profile?.consented_at, waiting: !!profile && !profile.approved })
  if (was && canSync()) void syncNow()
}

export async function sendCode(email: string, captchaToken?: string) {
  const be = await ensureBackend()
  await be.sendCode(email.trim().toLowerCase(), captchaToken)
}

export async function verifyCode(email: string, code: string) {
  const be = await ensureBackend()
  const s = await be.verifyCode(email.trim().toLowerCase(), code.trim())
  setState({ notice: '' })
  await afterSignIn(s, true)
  announce()
  if (canSync()) void syncNow()
}

/** The privacy notice was accepted: record it, link this device, and send the first copy. */
export async function giveConsent(name: string) {
  await cloud().giveConsent(name.trim())
  const profile = await cloud().myProfile()
  setState({ profile, needsConsent: !profile?.consented_at, waiting: !!profile && !profile.approved, notice: '' })
  if (!state.conflict && state.session) ensureLink(state.session)
  announce()
  await syncNow()
}

export function canSync(): boolean {
  return !!backend && !!state.session && !state.needsConsent && !state.waiting && !state.conflict && !!bank && !closing
}

// ---------------------------------------------------------------- what is not on the server yet

/** How many records of this device's progress the server does not hold, as far as the device knows. */
async function unsentFor(userId: string, link: Link | null): Promise<number> {
  const [u, o] = await Promise.all([readMeta(userId, 'upsc', link), readMeta(userId, 'options', link)])
  return unsentCount(getProgress(), u, upscIO) + unsentCount(getOptProgress(), o, optionsIO)
}

/** For the signed-in person. Everything counts while nothing may be sent (no consent, not approved). */
export async function unsentHere(): Promise<number> {
  const s = state.session
  if (!s) return 0
  return unsentFor(s.userId, readLink())
}

// ---------------------------------------------------------------- leaving

export type SignOutResult =
  | { done: true }
  /**
   * Progress was NOT removed and the person is still signed in.
   * - 'not-recorded': nothing of theirs is recorded on the server (not approved yet, or no consent)
   * - 'not-sent': the last sync did not go through, or `unsent` records are not on the server yet
   */
  | { done: false; unsent: number; why: 'not-recorded' | 'not-sent' }

/** stops this tab's sync while the account is being closed down or the device emptied */
let closing = false

/**
 * Sign out.
 * - 'keep': the progress stays on this device (it still belongs to this person: someone else who signs in
 *   here is asked before anything is mixed).
 * - 'remove': for a shared device. First everything is sent; the progress is removed only if every record is
 *   then on the server. If not, nothing is removed, the person stays signed in and is told how many records
 *   are not there yet.
 * - 'remove-anyway': the person was told, has a backup, and chose to remove it all the same.
 */
export async function signOut(how: 'keep' | 'remove' | 'remove-anyway'): Promise<SignOutResult> {
  const s = state.session
  let synced = false
  if (canSync()) {
    synced = await syncNow()
    // something was answered while that ran: once more, so the check below is about the latest copy
    if (synced && (await unsentHere()) > 0) synced = await syncNow()
  }
  if (how === 'remove' && s) {
    const unsent = await unsentHere()
    // an empty device has nothing to lose; otherwise the sync just now must have gone through, with nothing left over
    const holds = unsentCount(getProgress(), null, upscIO) + unsentCount(getOptProgress(), null, optionsIO)
    if (holds > 0 && (!synced || unsent > 0)) return { done: false, unsent: synced ? unsent : Math.max(unsent, 0), why: synced || canSync() ? 'not-sent' : 'not-recorded' }
  }
  closing = true
  try {
    if (running) await running.catch(() => undefined)
    if (how !== 'keep' && s) {
      const link = readLink()
      const metas = how === 'remove' ? await Promise.all([readMeta(s.userId, 'upsc', link), readMeta(s.userId, 'options', link)]) : null
      const removed = await emptyDevice(
        s.userId,
        metas && ((p) => unsentCount(p, metas[0], upscIO) === 0),
        metas && ((p) => unsentCount(p, metas[1], optionsIO) === 0),
      )
      if (!removed) {
        // an answer arrived from another tab at the last moment: nothing was removed
        setMark(s.userId)
        ensureLink(s)
        return { done: false, unsent: await unsentHere(), why: 'not-sent' }
      }
    }
    setMark(null)
    try {
      await cloud().signOut()
    } catch {
      /* the backend forgets the sign-in kept on this device either way */
    }
    setState({
      session: null,
      profile: null,
      needsConsent: false,
      waiting: false,
      conflict: null,
      status: 'idle',
      error: '',
      lastSync: null,
      held: 0,
      notice: '',
    })
    announce()
    if (how !== 'keep') startAfresh('Signed out. Your progress was removed from this device.')
    return { done: true }
  } finally {
    closing = false
  }
}

/**
 * Remove all progress from this device. The order matters: first the sign-in mark and the link go, so that
 * no tab can send the emptied copy to anyone's account (not as a reset, not at all); then the progress, its
 * Undo copies and any half-done practice set; then the sync memory.
 */
async function emptyDevice(linkedUserId: string, okUpsc: ((p: Progress) => boolean) | null, okOptions: ((p: OptProgress) => boolean) | null): Promise<boolean> {
  setMark(null)
  writeLink(null)
  if (!(await actions.clearDevice(okUpsc ?? undefined))) return false
  if (!(await optActions.clearDevice(okOptions ?? undefined))) return false
  await forgetUndoCopy()
  clearSession()
  clearOptSession()
  await forgetMeta(linkedUserId)
  return true
}

/**
 * Someone else's progress is on this device. 'clear' removes it (and its Undo copy) and links the device to
 * the person now signed in; 'signout' leaves everything as it is.
 */
export async function resolveConflict(how: 'clear' | 'signout') {
  if (how === 'signout') return void (await signOut('keep'))
  const s = state.session
  const old = readLink()
  if (!s) return
  closing = true
  try {
    if (running) await running.catch(() => undefined)
    await emptyDevice(old?.userId ?? s.userId, null, null)
    setMark(s.userId)
    ensureLink(s)
    announce()
    startAfresh('')
  } finally {
    closing = false
  }
}

/** Remove everything this person has on the server (the progress on this device stays). */
export async function deleteMyServerData() {
  const s = state.session
  if (!s) return
  closing = true
  try {
    if (running) await running.catch(() => undefined)
    await cloud().deleteMyData()
    await forgetMeta(s.userId)
    const profile = await cloud().myProfile().catch(() => state.profile && { ...state.profile, consented_at: null })
    setState({
      profile,
      needsConsent: true,
      lastSync: null,
      status: 'idle',
      error: '',
      notice: 'Deleted from the server. Nothing more is sent from any of your devices unless you agree again. Your progress on this device has not been touched.',
    })
    announce()
  } finally {
    closing = false
  }
}

/** Delete the account itself and everything recorded under it. The progress on this device stays. */
export async function deleteMyAccount() {
  const s = state.session
  if (!s) return
  closing = true
  try {
    if (running) await running.catch(() => undefined)
    await cloud().deleteMyAccount()
    setMark(null)
    // The link stays: the progress here is still this person's. If they sign up again with the same email
    // it goes along with them; anyone else who signs in here is asked before anything is mixed.
    await forgetMeta(s.userId)
    try {
      await cloud().signOut()
    } catch {
      /* already signed out */
    }
    setState({
      session: null,
      profile: null,
      needsConsent: false,
      waiting: false,
      conflict: null,
      status: 'idle',
      error: '',
      lastSync: null,
      held: 0,
      notice: 'Your account and everything recorded on the server were deleted. Your progress on this device has not been touched.',
    })
    announce()
  } finally {
    closing = false
  }
}

// ---------------------------------------------------------------- the sync itself

let running: Promise<boolean> | null = null
let again = false
let adopting = false

/** Sync now. Resolves true only if it ran and everything went through. It never rejects. */
export function syncNow(): Promise<boolean> {
  if (!canSync()) return Promise.resolve(false)
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    setState({ status: 'syncing', error: '' })
    try {
      // one tab at a time, where the browser can arrange it
      const locks = (navigator as Navigator & { locks?: { request: (n: string, f: () => Promise<void>) => Promise<void> } }).locks
      if (locks) await locks.request('pyq-cloud-sync', syncBoth)
      else await syncBoth()
      setState({ status: 'idle', lastSync: Date.now() })
      return true
    } catch (e) {
      if (e instanceof SyncRefused) {
        // The server will not take this person's progress. Stop, keep everything on the device, and say why.
        const profile = await cloud()
          .myProfile()
          .catch(() => state.profile)
        setState({
          status: 'idle',
          profile,
          needsConsent: e.reason === 'consent' || !profile?.consented_at,
          waiting: e.reason === 'approval' || (!!profile && !profile.approved),
          ...(e.reason === 'consent'
            ? {
                lastSync: null,
                notice:
                  'Recording is switched off for your account: your data was deleted from the server, here or on another device. Nothing has been removed from this device, and nothing more is sent unless you agree again.',
              }
            : {}),
        })
      } else if (e instanceof StaleTab) {
        // another tab signed out, or someone else signed in: this tab's copy of the account is out of date
        reloadStale()
      } else if (e instanceof TryAgain) {
        again = true
        setState({ status: 'idle' })
      } else {
        const offline = (typeof navigator !== 'undefined' && navigator.onLine === false) || /failed to fetch|networkerror|load failed/i.test(message(e))
        setState({ status: 'error', error: offline ? 'No connection to the server.' : `The sync did not go through (${message(e)}).` })
      }
      return false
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

/** The server calls, each one checked first: is this tab's person still the one signed in on this device? */
function guarded(s: Session): SyncApi {
  const api = cloud().api
  const check = async () => {
    assertStillSignedIn(s)
    const now = await cloud().session()
    if (!now || now.userId !== s.userId) throw new StaleTab()
  }
  return {
    pull: async (source, since) => (await check(), api.pull(source, since)),
    push: async (source, epoch, rows, summary) => (await check(), api.push(source, epoch, rows, summary)),
    reset: async (source, expect) => (await check(), api.reset(source, expect)),
  }
}

async function syncBoth() {
  const s = state.session!
  assertStillSignedIn(s)
  const link = ensureLink(s)
  const api = guarded(s)
  const digest: Summary<Progress> = (p) => {
    const d = buildDigest(bank!, p, getOptProgress())
    const { at: _at, ...rest } = d
    return { hash: noteHash(JSON.stringify(rest)), data: d }
  }
  let held = 0
  for (const source of ['upsc', 'options'] as Source[]) {
    const meta = await readMeta(s.userId, source, link)
    const before = source === 'upsc' ? upscIO.epoch(getProgress()) : optionsIO.epoch(getOptProgress())
    const r = source === 'upsc' ? await syncSource(api, 'upsc', getProgress(), meta, upscIO, digest) : await syncSource(api, 'options', getOptProgress(), meta, optionsIO)
    assertStillSignedIn(s)
    if (r.adopt !== 'none') {
      // "Delete all my progress", an import or an undo happened here while the sync ran: do not fold the
      // old copy back in; the next round sends the new one
      const now = source === 'upsc' ? upscIO.epoch(getProgress()) : optionsIO.epoch(getOptProgress())
      if (now !== before) throw new TryAgain()
      adopting = true
      try {
        if (source === 'upsc') actions.adoptSynced(r.local as Progress, r.adopt)
        else optActions.adoptSynced(r.local as OptProgress, r.adopt)
      } finally {
        adopting = false
      }
    }
    await set(metaKey(s.userId, source), { ...r.meta, link: link.id } satisfies SyncMeta).catch(() => undefined)
    held += r.held
  }
  if (held !== state.held) setState({ held })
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
  window.addEventListener('online', () => {
    if (state.loadFailed) void retryConnect()
    else void syncNow()
  })
  const lookAgain = () => {
    if (state.loadFailed) void retryConnect()
    // not recording yet (no consent, or waiting for approval): see whether that has changed meanwhile
    else if (state.session && (state.needsConsent || state.waiting)) void refreshProfile().catch(() => undefined)
    else void syncNow()
  }
  document.addEventListener('visibilitychange', () => {
    // leaving: send what is pending; coming back: bring in what other devices did meanwhile
    lookAgain()
  })
  setInterval(lookAgain, EVERY_MS)
  // Someone signed in or out, removed progress, or gave or withdrew consent in another tab: start afresh
  // from what is stored, rather than carry on with a copy of the account (and of the progress) that is no
  // longer true.
  window.addEventListener('storage', (e) => {
    if (e.key === REV_KEY && e.newValue !== e.oldValue) location.reload()
    else if (e.key === MARK_KEY && (e.newValue ?? null) !== (state.session?.userId ?? null)) location.reload()
  })
}
