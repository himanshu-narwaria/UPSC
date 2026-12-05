import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { CloudBackend, Invite, Profile, Role, Session, SummaryRow } from './backend'
import { CLOUD_CONFIG } from './config'
import type { Pulled, Rows, Source } from './rows'

/** The real server: Supabase, with the tables and functions in supabase/schema.sql. */
export function supabaseBackend(): CloudBackend {
  const sb: SupabaseClient = createClient(CLOUD_CONFIG.url, CLOUD_CONFIG.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'pyq-auth' },
  })
  const fail = (what: string, e: { message?: string } | null) => {
    if (e) throw new Error(`${what}: ${e.message ?? 'failed'}`)
  }
  const toSession = (u: { id: string; email?: string } | null | undefined): Session | null => (u ? { userId: u.id, email: u.email ?? '' } : null)

  return {
    kind: 'supabase',
    async session() {
      const { data } = await sb.auth.getSession()
      return toSession(data.session?.user)
    },
    onSessionChange(cb) {
      sb.auth.onAuthStateChange((_e, s) => cb(toSession(s?.user)))
    },
    async sendCode(email) {
      const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })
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
      await sb.auth.signOut({ scope: 'local' })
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
        return data as { ok: true } | { ok: false; reason: 'epoch'; epoch: number }
      },
      async reset(source, epoch) {
        const { error } = await sb.rpc('sync_reset', { p_source: source, p_epoch: epoch })
        fail('Sync (reset) failed', error)
      },
    },
    async myProfile() {
      const { data: u } = await sb.auth.getUser()
      if (!u.user) return null
      const { data, error } = await sb.from('profiles').select('*').eq('id', u.user.id).maybeSingle()
      fail('Could not read your account', error)
      return (data as Profile) ?? null
    },
    async updateMyProfile(patch) {
      const { data: u } = await sb.auth.getUser()
      if (!u.user) throw new Error('Not signed in')
      const { error } = await sb.from('profiles').update(patch).eq('id', u.user.id)
      fail('Could not update your account', error)
    },
    async deleteMyData() {
      const { error } = await sb.rpc('delete_my_data')
      fail('Could not delete your data', error)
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
