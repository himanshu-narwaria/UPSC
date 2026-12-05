import type { SupabaseClient, createClient as CreateClient } from '@supabase/supabase-js'
import type { CloudBackend, Invite, Profile, Role, Session, SummaryRow } from './backend'
import { CLOUD_CONFIG } from './config'
import type { PushResult, ResetResult } from './engine'
import type { Pulled, Rows, Source } from './rows'

/** where supabase-js keeps the sign-in on the device */
export const AUTH_STORAGE_KEY = 'pyq-auth'

/**
 * Supabase's client library is about a quarter of the app's code and most people never need it (it is used
 * only once someone signs in). So it is not part of the app's one script: the library's own browser file is
 * kept at public/vendor/supabase.js (scripts/r3-sync-vendor.mjs copies it from the installed package; a unit
 * test fails while the two differ), and it is added to the page as a second plain script the first time it
 * is needed. A plain script, not `import()`, because the app must stay one classic script to open
 * by double-click.
 */
let loading: Promise<typeof CreateClient> | null = null
export function loadSupabase(): Promise<typeof CreateClient> {
  loading ??= new Promise<typeof CreateClient>((resolve, reject) => {
    const w = window as unknown as { supabase?: { createClient?: typeof CreateClient } }
    if (w.supabase?.createClient) return resolve(w.supabase.createClient)
    const el = document.createElement('script')
    el.src = new URL('./vendor/supabase.js', document.baseURI).href
    el.onload = () => (w.supabase?.createClient ? resolve(w.supabase.createClient) : reject(new Error('The sign-in code did not load.')))
    el.onerror = () => {
      el.remove()
      reject(new Error('Could not load sign-in. Check your connection and try again.'))
    }
    document.head.appendChild(el)
  }).catch((e: unknown) => {
    loading = null // let the next try start afresh
    throw e
  })
  return loading
}

/**
 * Remove the sign-in kept on this device, whatever the library managed to do. (Offline with a sign-in older
 * than an hour, its own sign-out fails and leaves the renewal key in storage: on a shared computer the next
 * visit would then sign the last person back in.)
 */
export function forgetStoredSignIn() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k && (k === AUTH_STORAGE_KEY || k.startsWith(AUTH_STORAGE_KEY + '-'))) localStorage.removeItem(k)
    }
  } catch {
    /* no storage, nothing kept */
  }
}

/** The real server: Supabase, with the tables and functions in supabase/schema.sql. */
export function supabaseBackend(createClient: typeof CreateClient): CloudBackend {
  const sb: SupabaseClient = createClient(CLOUD_CONFIG.url, CLOUD_CONFIG.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: AUTH_STORAGE_KEY },
  })
  const fail = (what: string, e: { message?: string } | null) => {
    if (e) throw new Error(`${what}: ${e.message ?? 'failed'}`)
  }
  const toSession = (u: { id: string; email?: string } | null | undefined): Session | null => (u ? { userId: u.id, email: u.email ?? '' } : null)

  return {
    kind: 'supabase',
    async session() {
      // An error here is not "signed out": with no connection and a sign-in older than an hour, the library
      // cannot renew it and says so. The caller must be able to tell that from a device nobody is signed in on.
      const { data, error } = await sb.auth.getSession()
      if (error && !data.session) throw new Error(`Could not check your sign-in: ${error.message ?? 'no connection'}`)
      return toSession(data.session?.user)
    },
    onSessionChange(cb) {
      sb.auth.onAuthStateChange((_e, s) => cb(toSession(s?.user)))
    },
    async sendCode(email, captchaToken) {
      const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, ...(captchaToken ? { captchaToken } : {}) } })
      fail('Could not send the code', error)
    },
    async verifyCode(email, code) {
      const { data, error } = await sb.auth.verifyOtp({ email, token: code, type: 'email' })
      fail('That code did not work', error)
      const s = toSession(data.user)
      if (!s) throw new Error('That code did not work')
      return s
    },
    async signOut() {
      try {
        await sb.auth.signOut({ scope: 'local' })
      } finally {
        forgetStoredSignIn()
      }
    },
    api: {
      async pull(source, since) {
        const { data, error } = await sb.rpc('sync_pull', { p_source: source, p_since: since })
        fail('Sync (download) failed', error)
        return data as Pulled
      },
      async push(source, epoch, rows: Rows, summary?: unknown) {
        const p: Record<string, unknown> = { ...rows }
        if (summary !== undefined) p.summary = summary
        if (!rows.meta) delete p.meta
        const { data, error } = await sb.rpc('sync_push', { p_source: source, p_epoch: epoch, p })
        fail('Sync (upload) failed', error)
        return data as PushResult
      },
      async reset(source, expect) {
        const { data, error } = await sb.rpc('sync_reset', { p_source: source, p_expect: expect })
        fail('Sync (reset) failed', error)
        return data as ResetResult
      },
    },
    async myProfile() {
      const { data: s } = await sb.auth.getSession()
      const id = s.session?.user.id
      if (!id) return null
      const { data, error } = await sb.from('profiles').select('*').eq('id', id).maybeSingle()
      fail('Could not read your account', error)
      return (data as Profile) ?? null
    },
    async giveConsent(name) {
      const { error } = await sb.rpc('give_consent', { p_name: name })
      fail('Could not record your agreement', error)
    },
    async deleteMyData() {
      const { error } = await sb.rpc('delete_my_data')
      fail('Could not delete your data', error)
    },
    async deleteMyAccount() {
      const { error } = await sb.rpc('delete_my_account')
      fail('Could not delete your account', error)
      // the account no longer exists: forget the sign-in kept on this device
      await sb.auth.signOut({ scope: 'local' }).catch(() => undefined)
      forgetStoredSignIn()
    },
    async people() {
      const { data, error } = await sb.from('profiles').select('*').order('created_at')
      fail('Could not read the list of people', error)
      return (data ?? []) as Profile[]
    },
    async summaries() {
      const { data, error } = await sb.from('summaries').select('*')
      fail('Could not read progress summaries', error)
      return (data ?? []) as SummaryRow[]
    },
    async pullPerson(userId: string, source: Source) {
      const { data, error } = await sb.rpc('sync_pull', { p_source: source, p_since: 0, p_user: userId })
      fail('Could not read that progress', error)
      return data as Pulled
    },
    async setApproved(userId, approved) {
      const { error } = await sb.from('profiles').update({ approved }).eq('id', userId)
      fail('Could not change approval', error)
    },
    async setRole(userId, role: Role) {
      const { error } = await sb.from('profiles').update({ role }).eq('id', userId)
      fail('Could not change the role', error)
    },
    async invites() {
      const { data, error } = await sb.from('invites').select('*').order('created_at')
      fail('Could not read invites', error)
      return (data ?? []) as Invite[]
    },
    async addInvite(email, role) {
      const { error } = await sb.from('invites').upsert({ email: email.trim().toLowerCase(), role })
      fail('Could not add the invite', error)
    },
    async removeInvite(email) {
      const { error } = await sb.from('invites').delete().eq('email', email)
      fail('Could not remove the invite', error)
    },
  }
}
