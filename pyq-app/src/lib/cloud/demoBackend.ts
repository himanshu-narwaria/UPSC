import type { CloudBackend, Invite, Profile, Role, Session } from './backend'
import { LIMITS } from './limits'
import { MemoryServer } from './memoryServer'
import type { Pulled, Rows, Source } from './rows'

/**
 * A stand-in server kept in this browser's storage, for the browser checks only. It exists only in a build
 * made with `--mode demo` and is switched on there by the `pyq-cloud-demo` flag. Same rules as the real one
 * (supabase/schema.sql): who may read whom, consent and approval before anything is recorded, what a mentor
 * and the owner may change. The sign-in code is always 123456 and no email is sent.
 */
const DB_KEY = 'pyq-demo-db'
const SESSION_KEY = 'pyq-demo-session'
export const DEMO_CODE = '123456'

interface DemoDb {
  profiles: Profile[]
  invites: Invite[]
  servers: Record<string, ReturnType<MemoryServer['toJSON']>>
}

function load(): DemoDb {
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (raw) return JSON.parse(raw) as DemoDb
  } catch {
    /* fresh */
  }
  return { profiles: [], invites: [], servers: {} }
}
function save(db: DemoDb) {
  localStorage.setItem(DB_KEY, JSON.stringify(db))
}
function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

export function demoBackend(): CloudBackend {
  const listeners: ((s: Session | null) => void)[] = []
  const me = () => {
    const s = readSession()
    if (!s) throw new Error('not signed in')
    return s
  }
  const profileOf = (db: DemoDb, id: string) => db.profiles.find((p) => p.id === id) ?? null
  const staff = (db: DemoDb) => {
    const p = profileOf(db, me().userId)
    return !!p && (p.role === 'mentor' || p.role === 'owner')
  }
  const owner = (db: DemoDb) => profileOf(db, me().userId)?.role === 'owner'
  /** the database's is_approved(): records shown to mentors are an approved aspirant's, nobody else's */
  const listed = (db: DemoDb, id: string) => {
    const p = profileOf(db, id)
    return !!p && p.approved && p.role === 'aspirant'
  }
  /** the database's profiles_read rule */
  const visible = (db: DemoDb, p: Profile) => p.id === me().userId || (staff(db) && (p.approved || !!p.consented_at || p.role !== 'aspirant'))
  /** run a sync call against the signed-in person's server, saving afterwards */
  async function withServer<T>(fn: (s: MemoryServer, p: Profile, db: DemoDb) => Promise<T>): Promise<T> {
    const db = load()
    const p = profileOf(db, me().userId)
    if (!p) throw new Error('no profile for this account')
    const s = MemoryServer.fromJSON(db.servers[p.id])
    s.consented = !!p.consented_at
    s.approved = p.approved
    const out = await fn(s, p, db)
    db.servers[p.id] = s.toJSON()
    save(db)
    return out
  }

  return {
    kind: 'demo',
    async session() {
      return readSession()
    },
    onSessionChange(cb) {
      listeners.push(cb)
    },
    async sendCode(email) {
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Could not send the code: enter a valid email')
    },
    async verifyCode(email, code) {
      if (code !== DEMO_CODE) throw new Error('That code did not work')
      const db = load()
      const e = email.trim().toLowerCase()
      let p = db.profiles.find((x) => x.email === e)
      if (!p) {
        const inv = db.invites.find((x) => x.email === e)
        p = {
          id: `demo-${db.profiles.length + 1}-${Date.now().toString(36)}`,
          email: e,
          name: null,
          role: inv?.role ?? 'aspirant',
          approved: !!inv,
          consented_at: null,
          last_sync_at: null,
          created_at: new Date().toISOString(),
        }
        db.profiles.push(p)
        save(db)
      }
      const s = { userId: p.id, email: p.email }
      localStorage.setItem(SESSION_KEY, JSON.stringify(s))
      listeners.forEach((l) => l(s))
      return s
    },
    async signOut() {
      localStorage.removeItem(SESSION_KEY)
      listeners.forEach((l) => l(null))
    },
    api: {
      pull: (source: Source, since: number) => withServer((s) => s.pull(source, since)),
      push: (source: Source, epoch: number, rows: Rows, summary?: unknown) =>
        withServer(async (s, p) => {
          const r = await s.push(source, epoch, rows, summary)
          if (r.ok) p.last_sync_at = new Date().toISOString()
          return r
        }),
      reset: (source: Source, expect: number) => withServer((s) => s.reset(source, expect)),
    },
    async myProfile() {
      const s = readSession()
      return s ? profileOf(load(), s.userId) : null
    },
    async giveConsent(name) {
      const db = load()
      const p = profileOf(db, me().userId)
      if (!p) throw new Error('no profile for this account')
      p.consented_at ??= new Date().toISOString()
      const n = name.trim().slice(0, LIMITS.nameChars)
      if (n) p.name = n
      save(db)
    },
    async deleteMyData() {
      await withServer(async (s, p) => {
        s.deleteAll()
        p.consented_at = null
        p.last_sync_at = null
      })
    },
    async deleteMyAccount() {
      const db = load()
      const p = profileOf(db, me().userId)
      if (p?.role === 'owner') throw new Error("the owner's account is removed in Supabase, not here")
      if (p) {
        db.invites = db.invites.filter((i) => i.email !== p.email)
        db.profiles = db.profiles.filter((x) => x.id !== p.id)
        delete db.servers[p.id]
      }
      save(db)
      localStorage.removeItem(SESSION_KEY)
      listeners.forEach((l) => l(null))
    },
    async people() {
      const db = load()
      return db.profiles.filter((p) => visible(db, p))
    },
    async summaries() {
      const db = load()
      return Object.entries(db.servers)
        .filter(([id, s]) => s.summary && (id === me().userId || (staff(db) && listed(db, id))))
        .map(([user_id, s]) => ({ user_id, data: s.summary, updated_at: profileOf(db, user_id)?.last_sync_at ?? '' }))
    },
    async pullPerson(userId, source) {
      const db = load()
      const self = userId === me().userId
      if (!self && !(staff(db) && listed(db, userId))) throw new Error('no such person, or not allowed')
      const out: Pulled = await MemoryServer.fromJSON(db.servers[userId]).pull(source, 0)
      // as in the database: only the person and the owner read notes
      if (!owner(db) && !self) out.notes = []
      return out
    },
    async setApproved(userId, approved) {
      const db = load()
      const p = profileOf(db, userId)
      if (!p || !visible(db, p)) return
      if (!(owner(db) || (staff(db) && p.role === 'aspirant' && p.id !== me().userId))) throw new Error('only a mentor can approve an aspirant')
      p.approved = approved
      save(db)
    },
    async setRole(userId, role: Role) {
      const db = load()
      if (!owner(db)) throw new Error('only the owner can change roles')
      if (userId === me().userId) throw new Error('the owner cannot change their own role here')
      const p = profileOf(db, userId)
      if (p) p.role = role
      save(db)
    },
    async invites() {
      const db = load()
      return db.invites.filter((i) => owner(db) || (staff(db) && i.role === 'aspirant'))
    },
    async addInvite(email, role) {
      const db = load()
      const e = email.trim().toLowerCase()
      const existing = db.invites.find((i) => i.email === e)
      const may = (r: Role) => owner(db) || (staff(db) && r === 'aspirant')
      if (!may(role) || (existing && !may(existing.role))) throw new Error('not allowed')
      db.invites = [...db.invites.filter((i) => i.email !== e), { email: e, role, created_at: new Date().toISOString() }]
      save(db)
    },
    async removeInvite(email) {
      const db = load()
      db.invites = db.invites.filter((i) => !(i.email === email && (owner(db) || (staff(db) && i.role === 'aspirant'))))
      save(db)
    },
  }
}
