// The real database rules, tested without a Supabase project: supabase/schema.sql is loaded into an
// in-process Postgres (PGlite) behind a small stand-in for what Supabase provides (supabase/tests/
// supabase-stub.sql), and every call is made as role `authenticated` with a JWT subject, the way Supabase's
// API does. Not part of `npx vitest run` (PGlite is not a dependency of the app). To run, from pyq-app/:
//
//   npm install --no-save @electric-sql/pglite        (or point PGLITE at a folder that has it installed)
//   npx vitest run --config supabase/tests/vitest.config.mjs
//
// What this cannot show: Supabase's own sign-in service, its real auth.users table, and two requests at the
// same moment (PGlite has one connection).
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import type { PushResult, ResetResult, SyncApi } from './engine'
import type { Pulled, Rows, Source } from './rows'
import { syncScenarios, type Person } from './scenarios'

const ROOT = process.cwd()
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8')

interface Db {
  waitReady: Promise<void>
  exec(sql: string, opts?: { onNotice?: (n: { message: string }) => void }): Promise<unknown>
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>
}
let db: Db
const notices: string[] = []
const exec = (sql: string) => db.exec(sql, { onNotice: (n) => notices.push(n.message) })
const rows = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows

/** act as a signed-in person (null: the SQL editor, i.e. the table owner with no JWT) */
async function as(who: string | null) {
  await exec(
    `reset role; select set_config('request.jwt.claim.sub', '${who ?? ''}', false); select set_config('request.jwt.claims', '${who ? JSON.stringify({ sub: who, role: 'authenticated' }) : ''}', false);`,
  )
  if (who) await exec('set role authenticated')
}
/** run one statement as a person, always returning to the SQL editor role afterwards */
async function asUser<T>(who: string, fn: () => Promise<T>): Promise<T> {
  await as(who)
  try {
    return await fn()
  } finally {
    await as(null)
  }
}

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
let nextUser = 100
async function newUser(invitedAs?: 'aspirant' | 'mentor' | 'owner') {
  const id = uid(nextUser++)
  const email = `u${nextUser}@x.in`
  await as(null)
  if (invitedAs) await exec(`insert into public.invites (email, role) values ('${email}', '${invitedAs}')`)
  await exec(`insert into auth.users (id, email) values ('${id}', '${email}')`)
  return { id, email }
}

/** The app's sync calls for one person, against the real SQL functions. */
function apiFor(who: string): SyncApi {
  return {
    pull: (source: Source, since: number) => asUser(who, async () => (await rows('select public.sync_pull($1, $2) r', [source, since]))[0].r as Pulled),
    push: (source: Source, epoch: number, p: Rows, summary?: unknown) => {
      const body: Record<string, unknown> = { ...p }
      if (summary !== undefined) body.summary = summary
      if (!p.meta) delete body.meta
      return asUser(who, async () => (await rows('select public.sync_push($1, $2, $3::jsonb) r', [source, epoch, JSON.stringify(body)]))[0].r as PushResult)
    },
    reset: (source: Source, expect: number) => asUser(who, async () => (await rows('select public.sync_reset($1, $2) r', [source, expect]))[0].r as ResetResult),
  }
}

/** An invited aspirant who has agreed to the notice: the usual person. */
async function pgPerson(): Promise<Person> {
  const { id } = await newUser('aspirant')
  const giveConsent = () => asUser(id, async () => void (await rows(`select public.give_consent('Test person')`)))
  await giveConsent()
  return {
    api: apiFor(id),
    deleteMyData: () => asUser(id, async () => void (await rows('select public.delete_my_data()'))),
    giveConsent,
    setApproved: async (on) => void (await exec(`update public.profiles set approved = ${on} where id = '${id}'`)),
    serverAnswers: async () => (await rows(`select qid from public.attempts where user_id = '${id}' order by qid`)).map((r) => r.qid as string),
    serverDigest: async () => (await rows(`select data from public.summaries where user_id = '${id}'`))[0]?.data ?? null,
    serverNotes: async () => (await rows(`select note from public.notes where user_id = '${id}' order by qid`)).map((r) => r.note as string),
  }
}

async function runAccessTest(): Promise<{ error: string; oks: number; passed: boolean }> {
  notices.length = 0
  let error = ''
  try {
    await exec(read('supabase/access-test.sql'))
  } catch (e) {
    error = (e as Error).message
    await exec('rollback').catch(() => undefined)
    await as(null)
  }
  return { error, oks: notices.filter((n) => n.startsWith('ok:')).length, passed: notices.includes('ALL ACCESS CHECKS PASSED') }
}

beforeAll(async () => {
  const dir = process.env.PGLITE
  const spec = dir ? pathToFileURL(path.join(dir, 'node_modules/@electric-sql/pglite/dist/index.js')).href : '@electric-sql/pglite'
  let PGlite: new () => Db
  try {
    ;({ PGlite } = (await import(/* @vite-ignore */ spec)) as { PGlite: new () => Db })
  } catch {
    throw new Error('PGlite was not found. Run: npm install --no-save @electric-sql/pglite   (or set PGLITE to a folder that has it in node_modules)')
  }
  db = new PGlite()
  await db.waitReady
  await exec(read('supabase/tests/supabase-stub.sql'))
  await exec(read('supabase/schema.sql'))
})

describe('setting up, as SETUP.md says', () => {
  it('schema.sql can be run again over itself', async () => {
    await exec(read('supabase/schema.sql'))
    await exec(read('supabase/schema.sql'))
  })

  it('access-test.sql runs to the end and leaves nothing behind', async () => {
    const before = (await rows('select count(*)::int n from public.profiles'))[0].n
    const r = await runAccessTest()
    expect(r.error).toBe('')
    expect(r.passed).toBe(true)
    expect(r.oks).toBeGreaterThanOrEqual(95)
    expect((await rows('select count(*)::int n from public.profiles'))[0].n).toBe(before)
    expect((await rows(`select count(*)::int n from auth.users where email like 'test-%'`))[0].n).toBe(0)
  })

  it('the owner can be made either way: an invite before signing in, or an update after', async () => {
    const invited = await newUser('owner')
    expect((await rows(`select role, approved from public.profiles where id = '${invited.id}'`))[0]).toEqual({ role: 'owner', approved: true })
    const late = await newUser()
    await exec(`update public.profiles set role = 'owner', approved = true where email = '${late.email}'`)
    expect((await rows(`select role, approved from public.profiles where id = '${late.id}'`))[0]).toEqual({ role: 'owner', approved: true })
  })
})

describe('access-test.sql notices when a rule is broken (each hole is opened, then closed by running schema.sql again)', () => {
  const holes: [string, string, RegExp][] = [
    ['the profile guard is switched off', `alter table public.profiles disable trigger profiles_guard`, /ACCESS CHECK FAILED: an aspirant cannot change their own role \(it was allowed\)/],
    [
      'people may write their own rows directly again',
      `grant insert, update, delete on public.attempts to authenticated; create policy attempts_own on public.attempts for all using (user_id = auth.uid()) with check (user_id = auth.uid())`,
      /ACCESS CHECK FAILED: an aspirant cannot write answer rows directly/,
    ],
    ['signed-out visitors may read profiles', `grant select on public.profiles to anon`, /ACCESS CHECK FAILED: a signed-out visitor cannot read profiles/],
    [
      'mentors read every invite',
      `drop policy invites_read on public.invites; create policy invites_read on public.invites for select using (public.is_staff())`,
      /ACCESS CHECK FAILED: a mentor sees invites for aspirants only/,
    ],
    [
      'mentors read notes',
      `drop policy notes_read on public.notes; create policy notes_read on public.notes for select using (user_id = auth.uid() or public.is_staff())`,
      /ACCESS CHECK FAILED: a mentor cannot read an aspirant's notes/,
    ],
    [
      'pushes are accepted without consent',
      read('supabase/schema.sql')
        .slice(read('supabase/schema.sql').indexOf('create or replace function public.sync_push'), read('supabase/schema.sql').indexOf('-- Everything changed after'))
        .replace(`if prof.consented_at is null then return jsonb_build_object('ok', false, 'reason', 'consent'); end if;`, ''),
      /ACCESS CHECK FAILED: a push before agreeing to the notice is refused/,
    ],
  ]
  for (const [what, sql, expected] of holes) {
    it(what, async () => {
      await as(null)
      await exec(sql)
      const r = await runAccessTest()
      await exec(read('supabase/schema.sql'))
      expect(r.passed).toBe(false)
      expect(r.error).toMatch(expected)
      expect((await runAccessTest()).passed).toBe(true)
    })
  }
})

describe('rules the access test does not reach', () => {
  it('every function that writes takes the per-person lock before touching rows', async () => {
    // Two requests at once cannot be run here (one connection). What can be checked is that the lock is there:
    // with it, one person's rows get their running numbers in commit order, so a pull's cursor cannot skip one.
    for (const fn of ['sync_push', 'sync_reset', 'delete_my_data']) {
      const def = (await rows(`select pg_get_functiondef('public.${fn}'::regproc) d`))[0].d as string
      expect(def, fn).toContain('pg_advisory_xact_lock')
      expect(def.indexOf('pg_advisory_xact_lock'), fn).toBeLessThan(def.search(/delete from|insert into/))
    }
  })

  it('an address that only asked for a code never shows to a mentor, even in the waiting list', async () => {
    const mentor = await newUser('mentor')
    const typed = await newUser() // someone typed this address; nobody signed in or agreed
    const waiting = await newUser()
    await asUser(waiting.id, async () => void (await rows(`select public.give_consent('Waiting')`)))
    const seen = await asUser(mentor.id, async () => (await rows(`select id from public.profiles where id in ('${typed.id}', '${waiting.id}')`)).map((r) => r.id))
    expect(seen).toEqual([waiting.id])
  })

  it('the name mentors see is trimmed and capped when consent is given', async () => {
    const p = await newUser('aspirant')
    await asUser(p.id, async () => void (await rows(`select public.give_consent($1)`, ['  ' + 'x'.repeat(200) + '  '])))
    const name = (await rows(`select name from public.profiles where id = '${p.id}'`))[0].name as string
    expect(name).toHaveLength(80)
  })

  it('a staff member deleting their own data does not touch anyone else', async () => {
    const mentor = await newUser('mentor')
    const asp = await pgPerson()
    await asp.api.push('upsc', 0, { attempts: [{ qid: 'keep', t: 1, choice: 'a', correct: true, confidence: null, mode: 'practice' }], qstate: [], notes: [] })
    await asUser(mentor.id, async () => void (await rows('select public.delete_my_data()')))
    expect(await asp.serverAnswers()).toEqual(['keep'])
  })
})

syncScenarios('real SQL in Postgres', pgPerson)
