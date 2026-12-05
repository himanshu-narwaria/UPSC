// Checks for loading, offline use and hosting (third-review fixes, stream "phone"):
// the loading screen written into index.html, the question bank arriving in two files, the "could not load"
// screen, the service worker (opens at once on a dead-slow connection, a new build takes over on the next
// open, kept scans are refreshed), the headers in vercel.json with the app really running under its
// Content-Security-Policy, install details, colours on browsers without color-mix(), and "Use on phone.bat".
// Serves dist/ itself on a free port (closed at the end) with the headers from vercel.json.
// Usage: node scripts/r3-phone-check.mjs        (run `npm run build` first)
import { chromium } from 'playwright-core'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import zlib from 'node:zlib'

const ROOT = process.cwd()
const DIST = path.join(ROOT, 'dist')
const OUT = path.join(ROOT, 'pipeline', 'work', 'tmp', 'r3-phone-check')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'r3-phone-'))
fs.mkdirSync(OUT, { recursive: true })
const PHONE = { width: 390, height: 844 }
const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8'))
const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8'))
const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8')

let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// `node scripts/r3-phone-check.mjs installed` runs only the sections whose title contains that word
const only = process.argv[2]
const section = async (title, run) => {
  if (only && !title.includes(only)) return
  console.log('• ' + title)
  await run()
}

// ---------- a static server that sends vercel.json's headers and can be made slow, stuck or broken ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }
const RULES = vercel.headers.map((r) => ({
  re: new RegExp('^' + r.source.split('(.*)').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.*)') + '$'),
  headers: r.headers,
}))
const headersFor = (rel) => Object.fromEntries(RULES.filter((r) => r.re.test(rel)).flatMap((r) => r.headers.map((h) => [h.key, h.value])))

async function serve(root) {
  const state = { delay: 0, hang: false, holds: [], fails: [], drops: [], log: [] }
  const server = http.createServer(async (req, res) => {
    let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (rel.endsWith('/')) rel += 'index.html'
    const entry = { path: rel, status: 0, conditional: !!(req.headers['if-none-match'] || req.headers['if-modified-since']) }
    state.log.push(entry)
    if (state.hang) return // a connection that is up but never answers
    if (state.drops.some((re) => re.test(rel))) return req.socket.destroy() // the connection breaks
    if (state.delay) await sleep(state.delay)
    for (const h of [...state.holds]) if (h.re.test(rel)) await h.promise
    const file = path.join(root, rel)
    const extra = headersFor(rel)
    if (state.fails.some((re) => re.test(rel)) || !file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      entry.status = 404
      res.writeHead(404, { 'Content-Type': 'text/plain', ...extra }).end('not found')
      return
    }
    const body = fs.readFileSync(file)
    const etag = '"' + crypto.createHash('sha1').update(body).digest('hex').slice(0, 16) + '"'
    const h = { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', ETag: etag, ...extra }
    if (req.headers['if-none-match'] === etag) {
      entry.status = 304
      res.writeHead(304, h).end()
      return
    }
    entry.status = 200
    res.writeHead(200, h).end(body)
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const port = server.address().port
  return {
    state,
    port,
    /** a name that is not an address, like the hosted site */
    url: `http://pyq.localhost:${port}/`,
    /** the same server by number, like the laptop's address on Wi-Fi */
    ipUrl: `http://127.0.0.1:${port}/`,
    hold(re) {
      let release
      const h = { re, promise: new Promise((r) => (release = r)) }
      state.holds.push(h)
      return () => {
        state.holds = state.holds.filter((x) => x !== h)
        release()
      }
    },
    close: () => new Promise((r) => (server.closeAllConnections(), server.close(r))),
  }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })

/** a phone-size page that notes page errors and anything the Content-Security-Policy refused */
async function open({ sw = false, theme, progress, userAgent, colorScheme, clock = false } = {}) {
  const ctx = await browser.newContext({ viewport: PHONE, serviceWorkers: sw ? 'allow' : 'block', userAgent, colorScheme })
  await ctx.addInitScript(
    ({ theme, progress }) => {
      window.__csp = []
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective}: ${e.blockedURI || 'inline'}`))
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1')
        localStorage.setItem('pyq-welcome', 'done')
        if (theme) localStorage.setItem('pyq-theme', theme)
        if (progress) localStorage.setItem('pyq-progress-v1', JSON.stringify(progress))
      }
    },
    { theme, progress },
  )
  const page = await ctx.newPage()
  if (clock) await page.clock.install()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  return { ctx, page, errors }
}
const session = (page, ids) =>
  page.evaluate((ids) => localStorage.setItem('pyq-session', JSON.stringify({ kind: 'practice', title: 'Check', ids, index: 0, answered: {}, back: '/' })), ids)
const answer = async (page) => {
  await page.waitForSelector('.q-card')
  await page.locator('.option').first().click()
  await page.locator('.conf-sure').click()
  await page.waitForSelector('.answer-panel')
}

// ---------- test data ----------
const scorable = (q) => q.answer && q.answerStatus !== 'dropped' && q.answerStatus !== 'missing'
const byId = new Map(bank.questions.map((q) => [q.id, q]))
// a GS question that belongs to a repeated concept
const conceptQ = bank.concepts
  .flatMap((t) => t.concepts)
  .filter((c) => new Set(c.questions.map((i) => byId.get(i)?.year)).size >= 2)
  .flatMap((c) => c.questions.map((i) => byId.get(i)))
  .find((q) => q && q.paper === 'gs' && scorable(q) && q.explanation && !q.statements)
// a word found in one explanation and in no question, option or passage (as the app's search sees text)
const searchable = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
const own = searchable(bank.questions.map((q) => q.stem + ' ' + Object.values(q.options).join(' ')).join(' | ') + ' | ' + Object.values(bank.passages).map((p) => p.directions + ' ' + p.text).join(' | '))
const ownTight = own.replace(/ /g, '')
let onlyInExplanation = ''
const searchQ = bank.questions.find((q) => {
  if (q.paper !== 'gs') return false
  onlyInExplanation = searchable(q.explanation ?? '').split(' ').find((w) => w.length >= 10 && /^[a-z]+$/.test(w) && !own.includes(w) && !ownTight.includes(w)) ?? ''
  return !!onlyInExplanation
})
const statementIds = bank.questions.filter((q) => q.statements).map((q) => q.id)
const drillProgress = {
  version: 1,
  attempts: statementIds.map((qid, i) => ({ qid, t: Date.now() - 2 * 86400000 + i, choice: 'a', correct: false, confidence: 'fair', mode: 'practice' })),
  q: {},
  mocks: [],
  savedAt: Date.now(),
}

// =====================================================================================================
await section('the build', async () => {
  const gz = (f) => zlib.gzipSync(fs.readFileSync(path.join(DIST, f)), { level: 6 }).length
  const data = fs.readdirSync(path.join(DIST, 'data')).sort()
  expect(JSON.stringify(data) === JSON.stringify(['bank-more.js', 'bank.js', 'options-bank.js']), `dist/data holds the bank in two scripts and the options bank: ${data.join(', ')}`)
  const first = gz('data/bank.js')
  expect(first < 450 * 1024, `the first download of the bank is ${(first / 1024).toFixed(0)} KB gzipped (it was 971 KB as one file); the rest, ${(gz('data/bank-more.js') / 1024).toFixed(0)} KB, follows`)
  expect(!/type="module"/.test(html) && (html.match(/<script defer src=/g) ?? []).length === 2, 'index.html loads two classic scripts (bank, app) and no module')
  const boot = html.indexOf('id="boot"')
  const sheet = html.indexOf('<link rel="stylesheet"')
  expect(boot > 0 && /Prelims PYQ<\/p>/.test(html) && /Loading the question bank…/.test(html), 'index.html carries the loading screen itself: the app name and "Loading the question bank…"')
  expect(sheet > boot && sheet < html.indexOf('id="root"') && !/<head>[\s\S]*rel="stylesheet"[\s\S]*<\/head>/.test(html), 'the stylesheet is linked after the loading screen, so it cannot hold that screen back')
  expect(/<link rel="manifest" href="\.\/manifest\.webmanifest"/.test(html) && /<link rel="apple-touch-icon" href="\.\/icons\/apple-touch-icon\.png"/.test(html) && fs.existsSync(path.join(DIST, 'icons/apple-touch-icon.png')), 'index.html links the install manifest and the apple-touch-icon from the start')
  expect(/<meta name="apple-mobile-web-app-title" content="Prelims PYQ"/.test(html), 'index.html names the app for the iPhone Home Screen')
  expect(/name="theme-color" media="\(prefers-color-scheme: light\)" content="#ffffff"/.test(html) && /name="theme-color" media="\(prefers-color-scheme: dark\)" content="#121211"/.test(html), 'theme-color is given for the light and the dark theme')
  expect(!html.includes('\r'), 'index.html is written with the same line endings on every machine (the policy hashes depend on it)')

  const sw = fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8')
  expect(!/__BUILD__|__SCANS__|__PRECACHE__/.test(sw) && /const VERSION = "[0-9a-f]{12}"/.test(sw) && /const SCANS_VERSION = "[0-9a-f]{12}"/.test(sw), 'the service worker is stamped with the build version and a version for the scans')
  expect(['./', './data/bank.js', './data/bank-more.js', './data/options-bank.js'].every((f) => sw.includes(`"${f}"`)) && /"\.\/assets\/style-[^"]+\.css"/.test(sw), 'it keeps the page, both parts of the bank, the options bank and the stylesheet')

  // vercel.json
  const rule = (p) => headersFor(p)
  expect(rule('/assets/index-abc.js')['Cache-Control'] === 'public, max-age=31536000, immutable', 'vercel.json: hashed /assets files are cached for good (immutable)')
  expect(/must-revalidate|no-cache/.test(rule('/data/bank.js')['Cache-Control'] ?? ''), `vercel.json: /data is checked with the server each time (${rule('/data/bank.js')['Cache-Control']})`)
  expect(/max-age=\d+/.test(rule('/pages/2020-gs/p01.webp')['Cache-Control'] ?? '') && /max-age=\d+/.test(rule('/figures/x.png')['Cache-Control'] ?? ''), `vercel.json: scanned pages and figures are cached (${rule('/pages/x/p01.webp')['Cache-Control']})`)
  expect(/no-cache|max-age=0/.test(rule('/sw.js')['Cache-Control'] ?? ''), 'vercel.json: the service worker file is never served stale')
  const all = rule('/')
  const csp = all['Content-Security-Policy'] ?? ''
  expect(all['X-Content-Type-Options'] === 'nosniff' && !!all['Referrer-Policy'], `vercel.json: nosniff and Referrer-Policy (${all['Referrer-Policy']}) on every response`)
  expect(/frame-ancestors 'none'/.test(csp) && /default-src 'self'/.test(csp) && !/unsafe-inline|unsafe-eval/.test(csp), 'vercel.json: a Content-Security-Policy with frame-ancestors, and no unsafe-inline or unsafe-eval')
  expect(/connect-src 'self' https:\/\/YOUR-PROJECT\.supabase\.co/.test(csp), 'the policy has a connect-src placeholder for the Supabase project')
  // a comment may mention a tag by name; only real tags count
  const real = (page) => page.replace(/<!--[\s\S]*?-->/g, '')
  const hashes = (tag) => [...real(html).matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`)
  const scripts = hashes('script')
  const styles = hashes('style')
  expect(scripts.length === 1 && styles.length === 1 && csp.includes(scripts[0]) && csp.includes(styles[0]), 'the policy allows exactly the one inline script and the one inline style of the built page, by hash')
  // the source page gives the same inline text whatever line endings git checked it out with
  const src = real(fs.readFileSync('index.html', 'utf8').replace(/\r\n/g, '\n'))
  const srcHash = (tag) => `'sha256-${crypto.createHash('sha256').update(src.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))[1]).digest('base64')}'`
  expect(srcHash('script') === scripts[0] && srcHash('style') === styles[0], 'the built inline script and style are byte for byte the ones in the source index.html')

  const bat = fs.readFileSync('Use on phone.bat', 'utf8')
  const build = bat.indexOf('call npm.cmd run build')
  expect(build > 0 && !/if not exist dist/i.test(bat) && build < bat.indexOf('vite preview'), '"Use on phone.bat" rebuilds every time before serving')
  expect(/only while this window is open/.test(bat) && /without a connection/.test(bat) && /different address/.test(bat) && /Export progress/.test(bat), 'and says plainly: no offline use this way, and answers are tied to the laptop’s address, so export')
})

// =====================================================================================================
const s = await serve(DIST)

await section('first visit: something shows at once, the bank arrives in two parts', async () => {
  const { ctx, page, errors } = await open()
  let releaseBank = s.hold(/\/data\/bank\.js$/)
  let releaseMore = s.hold(/\/data\/bank-more\.js$/)
  await page.goto(s.url + '#/bank?q=' + onlyInExplanation, { waitUntil: 'commit' })
  await page.waitForSelector('#boot .boot-name', { state: 'visible', timeout: 5000 }).catch(() => {})
  const boot = await page.locator('#boot').innerText().catch(() => '')
  expect(/Prelims PYQ/.test(boot) && /Loading the question bank…/.test(boot), `while the bank is still downloading the page already shows: "${boot.replace(/\s+/g, ' ')}"`)
  expect((await page.locator('#root').innerHTML()) === '' && (await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)) === 'rgb(255, 255, 255)', 'on a white page, before the app has drawn anything')
  expect((await page.locator('link[rel=manifest]').count()) === 1 && (await page.locator('link[rel=apple-touch-icon]').count()) === 1, 'the install manifest and icon are linked before the bank has loaded')
  await shot(page, 'boot-light')
  releaseBank()
  await page.waitForSelector('.q-list, .empty', { timeout: 15000 })
  expect((await page.locator('#boot').count()) === 0, 'the loading screen is gone once the app is up')
  expect(await page.evaluate(() => window.__PYQ_BANK__.lean === true && window.__PYQ_BANK__.questions.every((q) => !q.explanation)), 'the app started on the first part of the bank alone (no explanations yet)')
  // a search for a word that is only in an explanation
  await page.waitForSelector('.more-pending')
  const note = await page.locator('.more-pending').innerText()
  expect(/Loading explanations…/.test(note) && (await page.locator('.q-row').count()) === 0, `searching "${onlyInExplanation}" before explanations arrive finds nothing yet and says why: "${note}"`)
  await shot(page, 'search-pending')
  releaseMore()
  await page.waitForSelector('.q-row', { timeout: 15000 }).catch(() => {})
  expect((await page.locator('.q-row').count()) >= 1 && /found in its explanation/.test(await page.locator('.q-list').innerText()), 'when they arrive the same search finds the question, with no reload')
  expect((await page.locator('.more-pending').count()) === 0, 'and the "loading explanations" note goes away')

  // an answered question while the explanations are still on their way
  releaseMore = s.hold(/\/data\/bank-more\.js$/)
  await session(page, [conceptQ.id])
  await page.goto(s.url + '#/practice')
  await page.reload()
  await answer(page)
  expect((await page.locator('.answer-panel .more-pending').first().innerText().catch(() => '')).includes('Loading explanations…') && (await page.locator('.explanation').count()) === 0, 'an answered question says "Loading explanations…" where the explanation will be')
  await page.locator('.concept-note summary').first().click()
  expect((await page.locator('.concept-note details[open] .more-pending').count()) === 1, 'so does its repeated-concept note')
  await page.locator('.answer-panel').scrollIntoViewIfNeeded()
  await shot(page, 'answer-pending')
  releaseMore()
  await page.waitForSelector('.explanation', { timeout: 15000 }).catch(() => {})
  const shown = await page.locator('.explanation .md').innerText().catch(() => '')
  expect(shown.length > 80, `the explanation then appears in place (${shown.length} characters)`)
  expect(/What UPSC keeps testing/.test(await page.locator('.concept-note details[open]').innerText()) && (await page.locator('.more-pending').count()) === 0, 'and the concept note fills in')
  expect(!errors.length, 'no errors in the page' + (errors.length ? ': ' + errors.join(' | ') : ''))
  await ctx.close()
})

await section('the statement drill and the Repeats page before and after the explanations arrive', async () => {
  const { ctx, page, errors } = await open({ progress: drillProgress })
  let releaseMore = s.hold(/\/data\/bank-more\.js$/)
  await page.goto(s.url + '#/drill')
  await page.waitForSelector('.drill-yes')
  await page.locator('.drill-yes').click()
  await page.waitForSelector('.drill-reveal')
  expect((await page.locator('.drill-reveal .more-pending').count()) === 1 && (await page.locator('.drill-why').count()) === 0, 'a judged statement says the explanations are loading where its reason will be')
  await shot(page, 'drill-pending')
  releaseMore()
  await page.waitForSelector('.drill-why', { timeout: 15000 }).catch(() => {})
  expect((await page.locator('.drill-why').count()) === 1 && (await page.locator('.more-pending').count()) === 0, 'and shows the reason when they arrive')

  releaseMore = s.hold(/\/data\/bank-more\.js$/)
  await page.goto(s.url + '#/drill?mode=count')
  await page.reload()
  await page.waitForSelector('.count-card')
  await page.locator('.count-buttons .btn').first().click()
  await page.waitForSelector('.count-why')
  expect((await page.locator('.count-card .more-pending').count()) === 1, 'the "how many" drill does the same')
  releaseMore()
  await page.waitForFunction(() => !document.querySelector('.more-pending') && [...document.querySelectorAll('.count-why')].every((e) => e.textContent.length > 30), null, { timeout: 15000 }).catch(() => {})
  expect((await page.locator('.more-pending').count()) === 0, 'and fills in its reasons')

  releaseMore = s.hold(/\/data\/bank-more\.js$/)
  await page.goto(s.url + '#/repeats?paper=gs&view=ranked')
  await page.reload()
  await page.waitForSelector('.concept')
  const n = await page.locator('.concept').count()
  await page.locator('.concept summary').first().click()
  expect(n > 50 && (await page.locator('.concept[open] .more-pending').count()) === 1, `Repeats lists its ${n} concepts from the first part of the bank; an opened one says its notes are loading`)
  await shot(page, 'concept-pending')
  releaseMore()
  await page.waitForFunction(() => /What UPSC keeps testing/.test(document.querySelector('.concept[open]')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {})
  expect(/How they changed it/.test(await page.locator('.concept[open]').innerText()), 'and shows them when they arrive')
  expect(!errors.length, 'no errors in the page' + (errors.length ? ': ' + errors.join(' | ') : ''))
  await ctx.close()
})

await section('the explanations fail to download', async () => {
  const { ctx, page } = await open({ clock: true })
  s.state.log.length = 0
  s.state.fails.push(/\/data\/bank-more\.js$/)
  await page.goto(s.url)
  await page.waitForSelector('.mission')
  await session(page, [conceptQ.id])
  await page.goto(s.url + '#/practice')
  await answer(page)
  expect((await page.locator('.answer-panel .more-pending').count()) >= 1, 'the app opens and questions can be answered without them')
  // it tries again by itself a few times (2, 6 and 15 seconds apart), then offers a button
  for (let i = 0; i < 8 && !(await page.locator('.more-pending.is-failed').count()); i++) {
    await page.clock.fastForward(16000)
    await page.waitForTimeout(250)
  }
  const tries = s.state.log.filter((e) => /bank-more/.test(e.path)).length
  const text = await page.locator('.answer-panel .more-pending.is-failed').first().innerText().catch(() => '')
  expect(tries === 4 && /did not load/.test(text) && /Try again/.test(text), `after ${tries} tries it says so, with a button: "${text.replace(/\s+/g, ' ')}"`)
  await page.locator('.answer-panel').scrollIntoViewIfNeeded()
  await shot(page, 'answer-failed')
  s.state.fails.length = 0
  await page.locator('.answer-panel .more-pending.is-failed button').first().click()
  await page.waitForSelector('.explanation', { timeout: 15000 }).catch(() => {})
  expect((await page.locator('.explanation').count()) === 1, '"Try again" brings the explanation in')
  await ctx.close()
})

await section('the app cannot load', async () => {
  // the hosted site: a file is missing or the connection dropped
  let { ctx, page } = await open()
  s.state.fails.push(/\/data\/bank\.js$/)
  await page.goto(s.url)
  await page.waitForSelector('#boot .boot-retry', { timeout: 15000 }).catch(() => {})
  let text = await page.locator('#boot').innerText().catch(() => '')
  expect(/could not finish loading/.test(text) && /connection/.test(text) && !/npm run build|Open Prelims PYQ\.html/.test(text), `on the hosted site it talks about the connection, not about laptop files: "${text.replace(/\s+/g, ' ').slice(0, 150)}"`)
  expect((await page.locator('.boot-bar').count()) === 0 && (await page.getByRole('button', { name: 'Try again' }).count()) === 1, 'with a "Try again" button, and the progress bar gone')
  await shot(page, 'fail-hosted')
  s.state.fails.length = 0
  await page.getByRole('button', { name: 'Try again' }).click()
  await page.waitForSelector('.mission', { timeout: 15000 }).catch(() => {})
  expect((await page.locator('.mission').count()) === 1, '"Try again" loads the app once the file is reachable')
  expect(!s.state.log.some((e) => /bank\.json/.test(e.path)), 'it no longer asks for data/bank.json, which the build does not ship')
  await ctx.close()

  // the app's own script does not arrive
  ;({ ctx, page } = await open())
  s.state.fails.push(/\/assets\/index-.*\.js$/)
  await page.goto(s.url)
  await page.waitForSelector('#boot .boot-retry', { timeout: 15000 }).catch(() => {})
  expect(/could not finish loading/.test(await page.locator('#boot').innerText()), 'the same screen appears when the app script itself fails to download (before, the page stayed blank)')
  s.state.fails.length = 0
  await ctx.close()

  // only the stylesheet does not arrive (the connection breaks): the app would start, but bare
  ;({ ctx, page } = await open())
  s.state.drops.push(/\/assets\/style-.*\.css$/)
  await page.goto(s.url)
  await page.waitForSelector('#boot .boot-retry', { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(1500)
  expect(/could not finish loading/.test(await page.locator('#boot').innerText()) && !(await page.locator('#root').isVisible()), 'if only the stylesheet fails to download, the student gets the same screen instead of an app with no styling')
  s.state.drops.length = 0
  await page.getByRole('button', { name: 'Try again' }).click()
  await page.waitForSelector('.mission', { timeout: 15000 }).catch(() => {})
  expect((await page.locator('.mission').isVisible().catch(() => false)) && (await page.locator('#boot').count()) === 0, 'and "Try again" brings the app up, styled')
  await ctx.close()

  // served from the laptop over Wi-Fi ("Use on phone.bat"): an address made of numbers
  ;({ ctx, page } = await open())
  s.state.fails.push(/\/data\/bank\.js$/)
  await page.goto(s.ipUrl)
  await page.waitForSelector('#boot .boot-retry', { timeout: 15000 }).catch(() => {})
  text = await page.locator('#boot').innerText().catch(() => '')
  expect(/same Wi-Fi as the laptop/.test(text) && /Use on phone/.test(text), `opened from the laptop’s address it points at the Wi-Fi and the laptop window: "${text.replace(/\s+/g, ' ').slice(0, 150)}"`)
  await shot(page, 'fail-wifi')
  s.state.fails.length = 0
  await ctx.close()

  // opened from a folder with the bank file missing
  const broken = path.join(TMP, 'broken')
  fs.cpSync(DIST, broken, { recursive: true, filter: (src) => !/[\\/](pages|figures|data)([\\/]|$)/.test(src) })
  ;({ ctx, page } = await open())
  await page.goto(pathToFileURL(path.join(broken, 'index.html')).href)
  await page.waitForSelector('#boot .boot-retry', { timeout: 15000 }).catch(() => {})
  text = await page.locator('#boot').innerText().catch(() => '')
  expect(/Open Prelims PYQ\.html/.test(text) && /npm run build/.test(text) && (await page.getByRole('button', { name: 'Try again' }).count()) === 1, `opened as a file it gives the folder instructions, also with "Try again": "${text.replace(/\s+/g, ' ').slice(0, 130)}"`)
  await shot(page, 'fail-file')
  await ctx.close()

  // a slow first visit is told it is still coming
  ;({ ctx, page } = await open({ clock: true }))
  const release = s.hold(/\/data\/bank\.js$/)
  await page.goto(s.url, { waitUntil: 'commit' })
  await page.waitForSelector('#boot-msg')
  await page.clock.fastForward(9000)
  expect(/Still loading/.test(await page.locator('#boot-msg').innerText()), 'after 8 seconds the loading screen says it is still loading, and that a slow first visit can take a minute')
  release()
  await page.waitForSelector('.mission', { timeout: 15000 }).catch(() => {})
  await ctx.close()
})

await section('dark theme and the browser bar colour', async () => {
  const { ctx, page } = await open({ theme: 'dark' })
  const release = s.hold(/\/data\/bank\.js$/)
  await page.goto(s.url, { waitUntil: 'commit' })
  await page.waitForSelector('#boot .boot-name')
  const colours = await page.evaluate(() => [getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.querySelector('.boot-name')).color])
  expect(colours[0] === 'rgb(18, 18, 17)' && colours[1] === 'rgb(238, 237, 232)', `with the dark theme chosen the loading screen is dark from the first paint (${colours.join(' / ')})`)
  await shot(page, 'boot-dark')
  const metas = () => page.evaluate(() => [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => (m.getAttribute('media') ?? 'always') + ' ' + m.content))
  expect((await metas()).every((m) => m === 'always #121211'), `and the browser bar is dark: ${JSON.stringify(await metas())}`)
  release()
  await page.waitForSelector('.mission')
  await page.goto(s.url + '#/me')
  await page.getByRole('radio', { name: 'Light' }).click()
  expect((await metas()).every((m) => m === 'always #ffffff'), 'choosing Light in Me turns the browser bar white at once')
  await page.getByRole('radio', { name: 'Match device' }).click()
  const auto = await metas()
  expect(auto.some((m) => /light\) #ffffff/.test(m)) && auto.some((m) => /dark\) #121211/.test(m)), `"Match device" hands the choice back to the phone: ${JSON.stringify(auto)}`)
  await ctx.close()

  const dark = await open({ colorScheme: 'dark' })
  const hold = s.hold(/\/data\/bank\.js$/)
  await dark.page.goto(s.url, { waitUntil: 'commit' })
  await dark.page.waitForSelector('#boot .boot-name')
  expect((await dark.page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)) === 'rgb(18, 18, 17)', 'a phone set to dark gets the dark loading screen without choosing anything')
  hold()
  await dark.ctx.close()
})

await section('the app really runs under the Content-Security-Policy in vercel.json', async () => {
  const { ctx, page, errors } = await open({ sw: true, progress: drillProgress })
  const refused = []
  page.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && refused.push(m.text().slice(0, 200)))
  const res = await page.goto(s.url)
  const h = res.headers()
  expect(h['x-content-type-options'] === 'nosniff' && /frame-ancestors 'none'/.test(h['content-security-policy'] ?? '') && !!h['referrer-policy'], 'the test server sends the headers from vercel.json')
  await page.waitForSelector('.mission')
  // the policy is in force: an inline script that is not the page's own must be refused
  const ran = await page.evaluate(() => {
    const el = document.createElement('script')
    el.textContent = 'window.__inlineRan = true'
    document.head.appendChild(el)
    return window.__inlineRan === true
  })
  const blocked = await page.evaluate(() => window.__csp.splice(0))
  expect(!ran && blocked.length === 1, `an injected inline script is refused (${blocked.join(', ') || 'nothing refused'}), so the policy is in force`)
  refused.length = 0
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.mission')).borderRadius !== '0px' && document.fonts.ready.then(() => document.fonts.check('600 20px Lexend'))), 'the stylesheet and fonts are applied')

  const walk = ['#/', '#/bank', '#/bank?q=tiger', '#/mock', '#/revision', '#/trends', '#/repeats', '#/me', '#/options', '#/drill', '#/drill?mode=count', '#/subject/polity', '#/mentor']
  for (const route of walk) {
    await page.goto(s.url + route)
    await page.waitForSelector('h1, .mission, .drill-card', { timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(250)
  }
  // a practice question: explanation (Markdown), concept note, the scanned page
  await session(page, [conceptQ.id])
  await page.goto(s.url + '#/practice')
  await answer(page)
  await page.waitForSelector('.explanation')
  await page.getByRole('button', { name: 'View original page' }).click()
  await page.waitForFunction(() => document.querySelector('.modal-page img')?.complete)
  expect(await page.locator('.modal-page img').evaluate((i) => i.naturalWidth > 0), 'a scanned page loads')
  await page.keyboard.press('Escape')
  // a statement question with the judge, questions with a figure in them, and questions with a table
  const text = (q) => q.stem + ' ' + Object.values(q.options).join(' ')
  const figures = bank.questions.filter((q) => /!\[/.test(text(q))).slice(0, 3)
  const tables = bank.questions.filter((q) => /<table|\n\|.*\|\n/.test(text(q) + ' ' + (q.explanation ?? ''))).slice(0, 2)
  await session(page, [statementIds[0], ...figures, ...tables].map((q) => q.id ?? q))
  await page.goto(s.url + '#/practice')
  await page.reload()
  let drawn = 0
  for (let i = 0; i < 6; i++) {
    await page.waitForSelector('.q-card')
    // figures load when scrolled to
    for (const img of await page.locator('img.figure').all()) await img.scrollIntoViewIfNeeded().catch(() => {})
    await page.waitForFunction(() => [...document.querySelectorAll('img.figure')].every((img) => img.complete), null, { timeout: 5000 }).catch(() => {})
    drawn += await page.evaluate(() => [...document.querySelectorAll('img.figure')].filter((img) => img.naturalWidth > 0).length)
    await answer(page)
    await page.waitForTimeout(150)
    const next = page.getByRole('button', { name: /^Next/ })
    if (!(await next.count())) break
    await next.first().click()
    await page.waitForTimeout(150)
    if (!(await page.locator('.option').count())) break
  }
  expect(figures.length > 0 && drawn >= 1, `figures inside questions are drawn (${drawn} in ${figures.length} questions with figures)`)
  // From the options: its bank is a script loaded on demand
  await page.goto(s.url + '#/options')
  await page.waitForSelector('.year-card', { timeout: 15000 }).catch(() => {})
  expect((await page.locator('.year-card').count()) >= 1, 'From the options loads its question file')
  // a backup: a file download made in the page
  await page.goto(s.url + '#/me')
  const download = page.waitForEvent('download', { timeout: 10000 }).catch(() => null)
  await page.getByRole('button', { name: 'Export progress' }).click()
  expect(!!(await download), 'exporting a backup still downloads a file')
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 }).catch(() => {})
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller), 'the service worker starts under the policy')
  const violations = await page.evaluate(() => window.__csp)
  expect(!violations.length && !refused.length, `walking ${walk.length} screens, practice, the drill, From the options and a backup: nothing was refused by the policy` + (violations.length || refused.length ? ': ' + [...violations, ...refused].slice(0, 4).join(' | ') : ''))
  expect(!errors.length, 'no errors in the page' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''))
  await ctx.close()
})

await section('advice for iPhones, shown only there', async () => {
  const iphone = await open({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' })
  await iphone.page.goto(s.url + '#/me')
  await iphone.page.waitForSelector('#backup-settings')
  const advice = await iphone.page.locator('.ios-advice').innerText().catch(() => '')
  expect(/7 days/.test(advice) && /Home Screen/.test(advice), `on an iPhone the backup section says: "${advice.replace(/\s+/g, ' ')}"`)
  await iphone.page.locator('.ios-advice').scrollIntoViewIfNeeded().catch(() => {})
  await shot(iphone.page, 'me-ios')
  await iphone.ctx.close()
  const other = await open()
  await other.page.goto(s.url + '#/me')
  await other.page.waitForSelector('#backup-settings')
  expect((await other.page.locator('.ios-advice').count()) === 0, 'other devices are not shown it')
  await other.ctx.close()
})

await section('older phones: every colour made with color-mix() has a plain stand-in', async () => {
  const { ctx, page } = await open()
  await page.goto(s.url)
  await page.waitForSelector('.mission')
  // every rule that uses color-mix() must be mirrored inside the "@supports not (color-mix)" block
  const gaps = await page.evaluate(() => {
    const uses = new Map()
    const covered = new Map()
    const note = (map, rule) => {
      if (rule.type === CSSRule.KEYFRAMES_RULE) {
        if (map === covered || /color-mix\(/.test(rule.cssText)) map.set('@keyframes ' + rule.name, new Set(['*']))
        return
      }
      if (!rule.style) return
      // read from the rule's text: a shorthand written with var() gives no value when asked property by property
      const props = rule.style.cssText
        .split(';')
        .map((d) => d.trim())
        .filter((d) => d && (map === covered || /color-mix\(/.test(d)))
        .map((d) => d.slice(0, d.indexOf(':')).trim())
      if (!props.length) return
      for (const sel of rule.selectorText.split(',').map((x) => x.trim())) {
        if (!map.has(sel)) map.set(sel, new Set())
        props.forEach((p) => map.get(sel).add(p))
      }
    }
    const visit = (rules, inFallback) => {
      for (const rule of rules) {
        const fallback = rule.type === CSSRule.SUPPORTS_RULE && /not\s*\(\s*color\s*:\s*color-mix/.test(rule.conditionText)
        // (a style rule has cssRules of its own these days, for nesting, so go by type)
        if (rule.type === CSSRule.STYLE_RULE || rule.type === CSSRule.KEYFRAMES_RULE) note(inFallback ? covered : uses, rule)
        else if (rule.cssRules) visit(rule.cssRules, inFallback || fallback)
      }
    }
    for (const sheet of document.styleSheets) if (sheet.href) visit(sheet.cssRules, false)
    // a shorthand in the stand-in covers its longhands (border-left covers border-left-color)
    const has = (sel, prop) => {
      const c = covered.get(sel)
      return !!c && (c.has('*') || [...c].some((p) => p === prop || prop.startsWith(p + '-') || p.startsWith(prop + '-')))
    }
    const missing = []
    let count = 0
    for (const [sel, props] of uses) for (const p of props) (count++, has(sel, p) || missing.push(sel + ' { ' + p + ' }'))
    return { count, missing }
  })
  expect(gaps.count >= 16 && !gaps.missing.length, `${gaps.count} declarations use color-mix(); each has a stand-in` + (gaps.missing.length ? ', except: ' + gaps.missing.join('; ') : ''))
  await ctx.close()

  // a browser that does not know color-mix(): the same stylesheet with the function renamed to one nobody knows
  const old = async (stripFallback) => {
    const o = await open({ progress: drillProgress })
    await o.page.route('**/assets/*.css', async (route) => {
      let css = fs.readFileSync(path.join(DIST, new URL(route.request().url()).pathname), 'utf8').replaceAll('color-mix(', 'color-mixx(')
      if (stripFallback) css = css.replace(/@supports not \(color: ?color-mixx\(/g, '@supports (color: color-mixx(')
      await route.fulfill({ status: 200, contentType: 'text/css', body: css })
    })
    await o.page.goto(s.url + '#/subject/polity')
    await o.page.waitForSelector('.subject-hero')
    const hero = await o.page.evaluate(() => {
      const cs = (sel) => getComputedStyle(document.querySelector(sel))
      return { ring: cs('.ring-fill').stroke, heroShadow: cs('.subject-hero').boxShadow, heroBg: cs('.subject-hero').backgroundImage }
    })
    await session(o.page, [statementIds[0]])
    await o.page.goto(s.url + '#/practice')
    await o.page.waitForSelector('.q-card')
    await o.page.locator('.option').first().click()
    await o.page.waitForSelector('.conf-fair')
    const fair = await o.page.evaluate(() => {
      const cs = getComputedStyle(document.querySelector('.conf-fair'))
      return { bg: cs.backgroundColor, ink: cs.color }
    })
    if (!stripFallback) await shot(o.page, 'old-browser-practice')
    await o.ctx.close()
    return { ...hero, ...fair }
  }
  const without = await old(true)
  const withIt = await old(false)
  expect(without.ring === 'none' && without.heroBg === 'none' && without.bg === 'rgba(0, 0, 0, 0)', `without the stand-ins such a browser loses the subject ring and wash (ring stroke: ${without.ring}), and "Fairly sure" is ${without.ink} text on no background (${without.bg}): white on white`)
  expect(withIt.ring !== 'none' && withIt.heroBg !== 'none' && /inset/.test(withIt.heroShadow), `with them the ring is drawn (${withIt.ring}) and the subject card keeps its wash and edge`)
  expect(withIt.bg !== 'rgba(0, 0, 0, 0)' && withIt.bg !== withIt.ink && withIt.bg !== 'rgb(255, 255, 255)', `"Fairly sure" is a solid button there (${withIt.bg} under ${withIt.ink})`)
})

// =====================================================================================================
await section('installed app: opens at once on a dead-slow connection, and a new build takes over on the next open', async () => {
  // a copy of the build that can be changed like a redeploy, with one paper's scans
  const copy = path.join(TMP, 'site')
  fs.cpSync(DIST, copy, { recursive: true, filter: (src) => !/[\\/](pages|figures)[\\/]/.test(src) || /[\\/]pages[\\/]2020-gs([\\/]|$)/.test(src) })
  const site = await serve(copy)
  const { ctx, page, errors } = await open({ sw: true })
  const builtAt = () => page.evaluate(() => window.__PYQ_BANK__?.builtAt)
  // asked from here, every 200 ms: the question is asynchronous, which page.waitForFunction does not wait for
  const until = async (ask, arg, timeout = 60000) => {
    for (const end = Date.now() + timeout; Date.now() < end; await sleep(200)) if (await page.evaluate(ask, arg).catch(() => false)) return true
    return false
  }
  /** the worker of this version has finished installing and has taken over */
  const settled = (version) =>
    until(async (name) => {
      const reg = await navigator.serviceWorker.getRegistration()
      return !!reg && !!reg.active && !reg.installing && !reg.waiting && !!navigator.serviceWorker.controller && (await caches.keys()).includes(name)
    }, 'pyq-app-' + version)
  const version = fs.readFileSync(path.join(copy, 'sw.js'), 'utf8').match(/const VERSION = "([^"]+)"/)[1]
  const scans = fs.readFileSync(path.join(copy, 'sw.js'), 'utf8').match(/const SCANS_VERSION = "([^"]+)"/)[1]
  const first = bank.builtAt

  await page.goto(site.url)
  await page.waitForSelector('.mission')
  await settled(version)
  const kept = await page.evaluate(async (name) => (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname), 'pyq-app-' + version)
  expect(['/', '/data/bank.js', '/data/bank-more.js', '/data/options-bank.js'].every((f) => kept.includes(f)), `after one visit the app, both parts of the bank and the options bank are kept (${kept.length} files)`)
  // two scans opened while online
  const scanUrls = fs.readdirSync(path.join(copy, 'pages/2020-gs')).slice(0, 2).map((f) => 'pages/2020-gs/' + f)
  const fetchLen = (u) => page.evaluate(async (u) => {
    try {
      const r = await fetch(u)
      return r.ok ? (await r.arrayBuffer()).byteLength : -1
    } catch {
      return -1
    }
  }, u)
  const sizes = [await fetchLen(scanUrls[0]), await fetchLen(scanUrls[1])]
  expect((await page.evaluate(async (name) => (await (await caches.open(name)).keys()).length, 'pyq-scans-' + scans)) === 2, 'scans opened once are kept, in a cache named after the scans’ own version')

  // a connection that takes 6 seconds to answer anything
  site.state.delay = 6000
  let t = Date.now()
  await page.reload()
  await page.waitForSelector('.mission', { timeout: 30000 }).catch(() => {})
  let ms = Date.now() - t
  expect(ms < 3000, `with every request taking 6 s to be answered, the app opens from its kept copy in ${ms} ms (before: it waited for the network each time)`)
  await page.waitForSelector('text=Loading explanations', { timeout: 300 }).catch(() => {})
  await session(page, [conceptQ.id])
  await page.goto(site.url + '#/practice')
  await answer(page)
  expect((await page.locator('.explanation').count()) === 1, 'explanations are there too, from the kept copy')
  // a connection that is up but never answers
  site.state.delay = 0
  site.state.hang = true
  t = Date.now()
  await page.goto(site.url + '#/')
  await page.reload()
  await page.waitForSelector('.mission', { timeout: 30000 }).catch(() => {})
  ms = Date.now() - t
  expect((await page.locator('.mission').count()) === 1 && ms < 3000, `on a connection that never answers it still opens, in ${ms} ms (before: never)`)
  site.state.hang = false

  // a redeploy: a new bank, a new worker version, and one of the two kept scans replaced
  const edit = (f, from, to) => fs.writeFileSync(path.join(copy, f), fs.readFileSync(path.join(copy, f), 'utf8').replace(from, to))
  edit('data/bank.js', /"builtAt":"[^"]+"/, '"builtAt":"2027-01-01T00:00:00+00:00"')
  edit('data/bank-more.js', /"builtAt":"[^"]+"/, '"builtAt":"2027-01-01T00:00:00+00:00"')
  edit('sw.js', /const VERSION = "[^"]+"/, 'const VERSION = "newbuild0001"')
  edit('sw.js', /const SCANS_VERSION = "[^"]+"/, 'const SCANS_VERSION = "newscans0001"')
  const other = fs.readdirSync(path.join(copy, 'pages/2020-gs'))[5]
  fs.copyFileSync(path.join(copy, 'pages/2020-gs', other), path.join(copy, scanUrls[1]))
  const newSize = fs.statSync(path.join(copy, scanUrls[1])).size
  site.state.log.length = 0

  await page.reload()
  await page.waitForSelector('.mission')
  expect((await builtAt()) === first, 'the first open after a deploy shows the kept build at once…')
  await settled('newbuild0001')
  const during = await page.evaluate(() => caches.keys())
  expect(during.includes('pyq-app-' + version) && (await builtAt()) === first, '…while the new build downloads behind it; the open app is left as it is, its files still kept')
  await page.reload()
  await page.waitForSelector('.mission')
  const now = await builtAt()
  expect(now === '2027-01-01T00:00:00+00:00', `the next open is the new build (bank built ${now})`)
  expect(await page.evaluate(() => window.__PYQ_BANK__.builtAt === window.__PYQ_BANK_MORE__?.builtAt || new Promise((r) => setTimeout(() => r(window.__PYQ_BANK__.builtAt === window.__PYQ_BANK_MORE__?.builtAt), 1500))), 'with both parts of the bank from the same build')
  await until(async (names) => {
    const k = await caches.keys()
    return names.every((n) => !k.includes(n)) && k.includes('pyq-scans-newscans0001')
  }, ['pyq-app-' + version, 'pyq-scans-' + scans], 30000)
  const after = await page.evaluate(() => caches.keys())
  expect(JSON.stringify(after.sort()) === JSON.stringify(['pyq-app-newbuild0001', 'pyq-scans-newscans0001']), `the old build's cache and the old scans cache are then cleared away: ${JSON.stringify(after)}`)
  const asked = site.state.log.filter((e) => scanUrls.some((u) => e.path === '/' + u))
  expect(asked.length === 2 && asked.every((e) => e.conditional) && asked.filter((e) => e.status === 304).length === 1, `the kept scans were checked with the server: ${asked.map((e) => e.status).join(' and ')} (the unchanged one costs no download)`)

  await ctx.setOffline(true)
  await page.reload()
  await page.waitForSelector('.mission', { timeout: 20000 }).catch(() => {})
  expect((await builtAt()) === '2027-01-01T00:00:00+00:00', 'offline, the kept copy is the new build')
  const offline = [await fetchLen(scanUrls[0]), await fetchLen(scanUrls[1])]
  expect(offline[0] === sizes[0] && offline[1] === newSize && newSize !== sizes[1], `offline, the unchanged scan is still kept and the changed one is the new file (${offline[1]} bytes, was ${sizes[1]})`)
  await page.goto(site.url + '#/me')
  await page.waitForSelector('text=Offline: ready', { timeout: 10000 }).catch(() => {})
  expect((await page.locator('text=Offline: ready').count()) === 1, 'the Me tab says offline use is ready')
  await ctx.setOffline(false)
  expect(!errors.length, 'no errors in the page' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''))
  await ctx.close()
  await site.close()
})

await section('opened by double-click: the two-part bank works from a folder too', async () => {
  const { ctx, page, errors } = await open()
  await page.goto(pathToFileURL(path.join(DIST, 'index.html')).href)
  await page.waitForSelector('.mission')
  expect((await page.locator('#boot').count()) === 0 && (await page.locator('link[rel=manifest]').count()) === 0, 'the loading screen gives way to the app; the install manifest is not asked for from a folder')
  await session(page, [conceptQ.id])
  await page.goto(pathToFileURL(path.join(DIST, 'index.html')).href + '#/practice')
  await answer(page)
  await page.waitForSelector('.explanation', { timeout: 15000 }).catch(() => {})
  expect((await page.locator('.explanation').count()) === 1, 'the explanation arrives (from data/bank-more.js, by script tag)')
  expect(!errors.length, 'no errors in the page' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''))
  await ctx.close()
})

await browser.close()
await s.close()
fs.rmSync(TMP, { recursive: true, force: true })
console.log(failed ? `\n${failed} check(s) failed.` : '\nLoading, offline use and hosting all check out.')
console.log('Screenshots: ' + OUT)
process.exit(failed ? 1 : 0)
