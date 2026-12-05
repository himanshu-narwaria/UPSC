// Shared by the sign-in and sync checks (cloud-check.mjs, r3-sync-check.mjs).
//
// Signing in is not offered in the double-clicked file, and the pretend ("demo") server is not part of the
// normal build. So these checks make their own build of the app with the demo server compiled in
// (`vite build --mode demo`, into pipeline/work/tmp/r3-sync/demo-dist, which git ignores) and serve it on
// localhost for as long as the script runs. `npm run build` is not needed first, and dist/ is not touched.
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'

export const ROOT = process.cwd()
export const DEMO_DIST = path.join(ROOT, 'pipeline', 'work', 'tmp', 'r3-sync', 'demo-dist')
const PUBLIC = path.join(ROOT, 'public')

/** The question banks beside a build, so that it also opens as a double-clicked file. */
function copyBanks(dir) {
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true })
  for (const f of fs.readdirSync(path.join(PUBLIC, 'data')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(PUBLIC, 'data', f), path.join(dir, 'data', f))
}

/** Build the app with the demo server in it. The scans and the rest of public/ are served from there instead of being copied. */
export async function buildDemo() {
  await build({ mode: 'demo', logLevel: 'error', publicDir: false, build: { outDir: DEMO_DIST, emptyOutDir: true } })
  copyBanks(DEMO_DIST)
  return DEMO_DIST
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }

/** Serve the demo build (and public/ beside it) on a free localhost port. Returns { base, close }. */
export async function serveDemo() {
  const find = (rel) => {
    for (const dir of [DEMO_DIST, PUBLIC]) {
      const file = path.join(dir, rel)
      if (file.startsWith(dir) && fs.existsSync(file) && !fs.statSync(file).isDirectory()) return file
    }
    return null
  }
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (rel.endsWith('/')) rel += 'index.html'
    const file = find(rel)
    if (!file) return void res.writeHead(404).end('not found')
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
    fs.createReadStream(file).pipe(res)
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  return { base: `http://localhost:${server.address().port}/`, close: () => new Promise((r) => server.close(r)) }
}

/** The demo build opened as a double-clicked file (where no sign-in may be offered). */
export const demoFileUrl = () => pathToFileURL(path.join(DEMO_DIST, 'index.html')).href

export const launch = () => chromium.launch({ channel: 'chrome', headless: true })

/**
 * A browser profile with the demo server switched on and empty (plus any invites), and optional extra
 * storage. `serverDown` adds a switch (`localStorage['r3-server-down'] = '1'`) that makes every write to the
 * demo server fail, as if the connection had dropped.
 */
export async function demoContext(browser, { viewport = { width: 390, height: 844 }, invites = [], storage = {}, autoDialogs = true } = {}) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' })
  if (autoDialogs) ctx.on('page', (pg) => pg.on('dialog', (d) => d.accept().catch(() => {})))
  await ctx.addInitScript(
    ([inv, extra]) => {
      if (!localStorage.getItem('r3-seeded')) {
        localStorage.setItem('r3-seeded', '1')
        localStorage.setItem('pyq-cloud-demo', '1')
        localStorage.setItem('pyq-welcome', 'done')
        localStorage.setItem('pyq-demo-db', JSON.stringify({ profiles: [], invites: inv.map((i) => ({ ...i, created_at: '' })), servers: {} }))
        for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v)
      }
      const orig = Storage.prototype.setItem
      Storage.prototype.setItem = function (k, v) {
        if (k === 'pyq-demo-db' && localStorage.getItem('r3-server-down') === '1') throw new Error('Failed to fetch')
        return orig.call(this, k, v)
      }
    },
    [invites, storage],
  )
  return ctx
}

export const ls = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key)
export const localAnswers = async (page) => (await ls(page, 'pyq-progress-v1'))?.attempts?.length ?? 0
/** what the demo server holds for one email */
export async function serverOf(page, email) {
  const d = await ls(page, 'pyq-demo-db')
  const p = d.profiles.find((x) => x.email === email)
  const s = p ? d.servers[p.id] : null
  return { exists: !!p, id: p?.id, approved: p?.approved ?? false, consented: p?.consented_at ?? null, answers: s ? s.attempts.length : 0, notes: s ? s.notes.length : 0, digest: s?.summary ?? null, epochs: s?.epochs ?? null }
}
export const idbKeys = (page) =>
  page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('keyval-store')
        r.onsuccess = () => {
          const g = r.result.transaction('keyval').objectStore('keyval').getAllKeys()
          g.onsuccess = () => res(g.result)
        }
        r.onerror = () => res([])
      }),
  )

const cardText = (page) => page.locator('.account-card').innerText()

export function driver(base) {
  async function openMe(page) {
    await page.goto(base + '#/me')
    await page.waitForSelector('.account-card')
    await page.waitForFunction(() => !/Checking…/.test(document.querySelector('.account-card')?.textContent ?? ''))
  }
  /** Sign in; with `name`, also agree to the notice if it is shown. Leaves the Me page open. */
  async function signIn(page, email, name) {
    await openMe(page)
    await page.locator('.account-card input[type=email]').fill(email)
    await page.getByRole('button', { name: 'Email me a code' }).click()
    await page.locator('.account-form input[inputmode=numeric]').fill('123456')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForFunction(() => /Signed in as|Before your progress|another account/.test(document.querySelector('.account-card')?.textContent ?? ''))
    if (name && (await page.locator('.consent').count())) await agree(page, name)
  }
  async function agree(page, name) {
    await page.locator('.consent input').fill(name)
    await page.getByRole('button', { name: 'I agree: record my progress' }).click()
    await page.waitForFunction(() => !document.querySelector('.consent'))
    await settle(page)
  }
  /** wait until no sync is running */
  async function settle(page) {
    await page.waitForFunction(() => !/Syncing…|Saving…/.test(document.querySelector('.account-card')?.textContent ?? ''), null, { timeout: 15000 })
  }
  async function waitSynced(page) {
    await page.waitForFunction(() => /Synced /.test(document.querySelector('.account-card')?.textContent ?? ''), null, { timeout: 15000 })
  }
  /** Press "Sync now" and wait for it to finish, whatever the outcome. Returns the card's text. */
  async function syncNow(page) {
    await openMe(page)
    const btn = page.getByRole('button', { name: 'Sync now' })
    if (await btn.count()) {
      await btn.click()
      await page.waitForTimeout(150)
      await settle(page)
    }
    return cardText(page)
  }
  /**
   * "Sign out" with one of the two choices. Returns true if it signed out, false if the app refused to
   * remove the progress (the panel then explains why and stays open).
   */
  async function signOut(page, how /* 'keep' | 'remove' */) {
    await openMe(page)
    if (!(await page.locator('.signout-panel').count())) await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await page.getByRole('button', { name: how === 'remove' ? 'Remove it (shared device)' : 'Keep it here' }).click()
    // after removing, the page reloads itself and then says so; wait for that, not for the moment before it
    const done = how === 'remove' ? 'Signed out\. Your progress was removed from this device' : 'Your email'
    await page.waitForFunction((re) => new RegExp(`${re}|Nothing was removed`).test(document.querySelector('.account-card')?.textContent ?? ''), done, { timeout: 20000 })
    return !/Nothing was removed/.test(await page.locator('.account-card').innerText())
  }
  /** Answer `n` questions of today's set (first option, "sure"). */
  async function answer(page, n) {
    await page.goto(base + '#/')
    await page.waitForSelector('.mission')
    await page.getByRole('button', { name: /Start today's set|Continue/ }).first().click()
    for (let i = 0; i < n; i++) {
      await page.waitForSelector('.q-card')
      const show = page.getByRole('button', { name: /^Show options/ })
      if (await show.count()) await show.click()
      await page.locator('.option').first().click()
      await page.locator('.conf-sure').click()
      await page.waitForSelector('.answer-panel')
      await page.getByRole('button', { name: /Next|Finish/ }).click()
    }
  }
  return { openMe, signIn, agree, settle, waitSynced, syncNow, signOut, answer, cardText }
}

export function reporter() {
  let failed = 0
  return {
    expect(ok, msg) {
      if (!ok) failed++
      console.log(ok ? '  ✓' : '  ✗', msg)
      return ok
    },
    get failed() {
      return failed
    },
  }
}

// ---------------------------------------------------------------- a build with a (pretend) Supabase project configured

export const CONFIGURED_DIST = path.join(ROOT, 'pipeline', 'work', 'tmp', 'r3-sync', 'configured-dist')
export const FAKE_SUPABASE = 'https://pyq-check.supabase.co'

/**
 * The normal (production) build, but with a Supabase address configured through the build variables, to
 * check what only a configured app does: loading Supabase's code on demand, the human check, the file://
 * rule. Its requests are answered by `mockSupabase` below; nothing leaves this machine.
 */
export async function buildConfigured({ turnstile = false } = {}) {
  const env = { VITE_PYQ_SUPABASE_URL: FAKE_SUPABASE, VITE_PYQ_SUPABASE_ANON_KEY: 'anon-key-for-checks', VITE_PYQ_SITE_URL: 'https://example.invalid/app', VITE_PYQ_TURNSTILE_SITE_KEY: turnstile ? 'site-key-for-checks' : '' }
  const before = {}
  for (const [k, v] of Object.entries(env)) {
    before[k] = process.env[k]
    process.env[k] = v
  }
  try {
    await build({ mode: 'production', logLevel: 'error', publicDir: false, build: { outDir: CONFIGURED_DIST, emptyOutDir: true } })
    copyBanks(CONFIGURED_DIST)
  } finally {
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
  return CONFIGURED_DIST
}

/** Serve any built folder (with public/ beside it) on a free localhost port. */
export async function serveDir(dir) {
  const find = (rel) => {
    for (const d of [dir, PUBLIC]) {
      const file = path.join(d, rel)
      if (file.startsWith(d) && fs.existsSync(file) && !fs.statSync(file).isDirectory()) return file
    }
    return null
  }
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (rel.endsWith('/')) rel += 'index.html'
    const file = find(rel)
    if (!file) return void res.writeHead(404).end('not found')
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
    fs.createReadStream(file).pipe(res)
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  return { base: `http://localhost:${server.address().port}/`, close: () => new Promise((r) => server.close(r)) }
}

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')

/**
 * Answer the app's requests to the pretend Supabase project inside the browser, the way the real service is
 * documented to (sign-in by emailed code, one profile row, the sync functions). Returns the list of requests
 * seen, each { method, path, body }. This checks that the app asks for the right things in the right order;
 * it is no proof of how the real service behaves.
 */
export async function mockSupabase(ctx, { userId = '11111111-1111-4111-8111-111111111111', approved = true } = {}) {
  const seen = []
  const profile = { id: userId, email: '', name: null, role: 'aspirant', approved, consented_at: null, last_sync_at: null, created_at: new Date().toISOString() }
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
  await ctx.route(FAKE_SUPABASE + '/**', async (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const url = new URL(req.url())
    let body = null
    try {
      body = req.postDataJSON()
    } catch {
      body = req.postData()
    }
    seen.push({ method: req.method(), path: url.pathname, body })
    const json = (data, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(data) })
    if (url.pathname === '/auth/v1/otp') {
      profile.email = body?.email ?? ''
      return json({})
    }
    if (url.pathname === '/auth/v1/verify') {
      if (body?.token !== '654321') return json({ code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }, 403)
      const exp = Math.floor(Date.now() / 1000) + 3600
      const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: profile.email, app_metadata: {}, user_metadata: {}, created_at: profile.created_at }
      return json({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: userId, role: 'authenticated', exp, email: profile.email })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'refresh', user })
    }
    if (url.pathname === '/auth/v1/logout') return json({})
    if (url.pathname === '/rest/v1/profiles') return json((req.headers()['accept'] ?? '').includes('vnd.pgrst.object') ? profile : [profile])
    if (url.pathname === '/rest/v1/rpc/give_consent') {
      profile.consented_at = new Date().toISOString()
      profile.name = body?.p_name ?? null
      return route.fulfill({ status: 204, headers: cors })
    }
    if (url.pathname === '/rest/v1/rpc/sync_pull') return json({ epoch: 0, gen: 0, consent: !!profile.consented_at, approved: profile.approved, cursor: 0, attempts: [], qstate: [], notes: [], meta: null, mocks: [], drill: [] })
    if (url.pathname === '/rest/v1/rpc/sync_push') return json({ ok: true })
    return json({ message: 'not mocked: ' + url.pathname }, 404)
  })
  return seen
}
