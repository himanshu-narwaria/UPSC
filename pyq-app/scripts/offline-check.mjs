// Checks that the hosted app works with no connection: serves dist/ on localhost, opens it once online,
// then cuts the network and expects the app, both question banks and an already-viewed scan to still open.
// Also checks the build ships each question bank once (.js only) and the app can be installed.
// Usage: node scripts/offline-check.mjs        (run `npm run build` first)
import { chromium } from 'playwright-core'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const dist = path.join(process.cwd(), 'dist')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (rel.endsWith('/')) rel += 'index.html'
  const file = path.join(dist, rel)
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end('not found')
    return
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const base = `http://localhost:${server.address().port}/`

let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}

console.log('• the build')
expect(!fs.existsSync(path.join(dist, 'data/bank.json')) && !fs.existsSync(path.join(dist, 'data/options-bank.json')), 'each question bank ships once (.js only)')
const sw = fs.readFileSync(path.join(dist, 'sw.js'), 'utf8')
expect(!sw.includes('__BUILD__') && !sw.includes('__PRECACHE__') && sw.includes('./data/bank.js'), 'the service worker is stamped with a version and its file list')
const manifest = JSON.parse(fs.readFileSync(path.join(dist, 'manifest.webmanifest'), 'utf8'))
expect(manifest.icons.every((i) => fs.existsSync(path.join(dist, i.src))), 'the install manifest and its icons are there')

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))

console.log('• online, first visit')
await page.goto(base)
await page.waitForSelector('.mission')
expect((await page.locator('link[rel=manifest]').count()) === 1, 'the page links the install manifest')
await page.evaluate(() => navigator.serviceWorker.ready)
// wait until the worker has taken over and finished keeping its files
await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 })
await page.waitForFunction(async () => (await caches.keys()).some((k) => k.startsWith('pyq-app-')), null, { timeout: 30000 })
// open one scanned page while online, so it should be kept
await page.getByRole('button', { name: "Start today's set" }).click()
await page.waitForSelector('.q-card')
await page.locator('.option').first().click()
await page.locator('.conf-sure').click()
await page.waitForSelector('.answer-panel')
await page.getByRole('button', { name: 'View original page' }).click()
await page.waitForFunction(() => document.querySelector('.modal-page img')?.complete)
const scan = await page.locator('.modal-page img').getAttribute('src')
// open a mock paper from Mocks while online (a page of its own, kept as it is opened, like a scan)
const paperHref = fs.existsSync(path.join(dist, 'mock-papers')) ? await (async () => {
  await page.goto(base + '#/mock')
  await page.waitForSelector('.coming-papers a', { timeout: 20000 })
  const href = await page.locator('.coming-papers a').first().getAttribute('href')
  await page.locator('.coming-papers a').first().click()
  await page.waitForSelector('h1')
  await page.evaluate(() => document.fonts.ready)
  return href
})() : null

console.log('• offline')
await ctx.setOffline(true)
await page.goto(base)
await page.waitForSelector('.mission', { timeout: 20000 }).catch(() => {})
expect((await page.locator('.mission').count()) === 1, 'the app opens with no connection')
await page.goto(base + '#/options')
await page.waitForSelector('.options-hero', { timeout: 20000 }).catch(() => {})
expect((await page.locator('.year-card').count()) >= 1, 'From the options loads its questions offline')
const kept = await page.evaluate(async (src) => {
  try {
    const res = await fetch(src)
    return res.ok
  } catch {
    return false
  }
}, scan)
expect(kept, 'a scanned page opened earlier is still available')
if (paperHref) {
  await page.goto(new URL(paperHref, base).href).catch(() => {})
  const paper = await page.evaluate(async () => {
    await document.fonts.ready
    const started = !!document.querySelector('#start')
    return { title: document.querySelector('h1')?.textContent ?? '', styled: getComputedStyle(document.body).fontFamily.includes('Atkinson'), font: document.fonts.check('600 20px Lexend'), started }
  }).catch(() => ({ title: '', styled: false, font: false, started: false }))
  expect(/Mock for Prelims/.test(paper.title) && paper.styled && paper.font, `a mock paper opened earlier opens offline, with its styles and fonts (${paper.title || 'did not open'})`)
  if (paper.started) {
    await page.locator('#start').click()
    expect(await page.locator('#questions').isVisible(), 'and its script runs: the paper can be sat offline')
  }
}
await page.goto(base + '#/me')
await page.waitForSelector('text=Offline: ready', { timeout: 10000 }).catch(() => {})
expect((await page.locator('text=Offline: ready').count()) === 1, 'the Me tab says offline use is ready')
expect(!errors.length, 'no errors in the page' + (errors.length ? ': ' + errors.join(' | ') : ''))

await browser.close()
server.close()
console.log(failed ? `\n${failed} check(s) failed.` : '\nThe app works offline.')
process.exit(failed ? 1 : 0)
