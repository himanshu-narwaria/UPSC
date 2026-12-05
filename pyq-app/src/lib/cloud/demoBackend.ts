import type { CloudBackend, Invite, Profile, Role, Session } from './backend'
import { MemoryServer } from './memoryServer'
import type { Pulled, Rows, Source } from './rows'

/**
 * A stand-in server kept in this browser's storage, for the browser checks only (switched on by the
 * `pyq-cloud-demo` flag). Same rules as the real one, including who may read whom; the sign-in code is
 * always 123456 and no email is sent.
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
  /** run a sync call against one person's server, saving afterwards */
  async function withServer<T>(userId: string, fn: (s: MemoryServer, p: Profile) => Promise<T>): Promise<T> {
    const db = load()
    const p = profileOf(db, userId)
    if (!p) throw new Error('no such person, or not allowed')
    const s = MemoryServer.fromJSON(db.servers[userId])
    s.epochs = { upsc: s.epochs.upsc, options: s.epochs.options }
    const out = await fn(s, p)
    db.servers[userId] = s.toJSON()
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
      pull: (source: Source, since: number) => withServer(me().userId, (s) => s.pull(source, since)),
      push: (source: Source, epoch: number, rows: Rows, summary?: unknown) =>
        withServer(me().userId, async (s, p) => {
          const r = await s.push(source, epoch, rows, summary)
          p.last_sync_at = new Date().toISOString()
          const db = load()
          const i = db.profiles.findIndex((x) => x.id === p.id)
          db.profiles[i] = p
          save(db)
          return r
        }),
      reset: (source: Source, epoch: number) => withServer(me().userId, (s) => s.reset(source, epoch)),
    },
    async myProfile() {
      const s = readSession()
      return s ? profileOf(load(), s.userId) : null
    },
    async updateMyProfile(patch) {
      const db = load()
      const p = profileOf(db, me().userId)
      if (p) Object.assign(p, patch)
      save(db)
    },
    async deleteMyData() {
      const db = load()
      delete db.servers[me().userId]
      const p = profileOf(db, me().userId)
      if (p) p.consented_at = null
      save(db)
    },
    async people() {
      const db = load()
      return staff(db) ? db.profiles : db.profiles.filter((p) => p.id === me().userId)
    },
    async summaries() {
      const db = load()
      if (!staff(db)) return []
      return Object.entries(db.servers)
        .filter(([, s]) => s.summary)
        .map(([user_id, s]) => ({ user_id, data: s.summary, updated_at: profileOf(db, user_id)?.last_sync_at ?? '' }))
    },
    async pullPerson(userId, source) {
      const db = load()
      if (!staff(db) && userId !== me().userId) throw new Error('no such person, or not allowed')
      const out: Pulled = await MemoryServer.fromJSON(db.servers[userId]).pull(source, 0)
      // as in the database: only the person and the owner read notes
      if (!owner(db) && userId !== me().userId) out.notes = []
      return out
    },
    async setApproved(userId, approved) {
      const db = load()
      if (!staff(db)) throw new Error('only a mentor can approve')
      const p = profileOf(db, userId)
      if (p) p.approved = approved
      save(db)
    },
    async setRole(userId, role: Role) {
      const db = load()
      if (!owner(db)) throw new Error('only the owner can change roles')
      const p = profileOf(db, userId)
      if (p) p.role = role
      save(db)
    },
    async invites() {
      const db = load()
      return staff(db) ? db.invites : []
    },
    async addInvite(email, role) {
      const db = load()
      if (!staff(db) || (role !== 'aspirant' && !owner(db))) throw new Error('not allowed')
      const e = email.trim().toLowerCase()
      db.invites = [...db.invites.filter((i) => i.email !== e), { email: e, role, created_at: new Date().toISOString() }]
      save(db)
    },
    async removeInvite(email) {
      const db = load()
      if (!staff(db)) throw new Error('not allowed')
      db.invites = db.invites.filter((i) => i.email !== email)
      save(db)
    },
  }
}
