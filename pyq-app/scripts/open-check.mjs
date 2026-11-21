// Checks that the app starts however it is opened: double-click (file://), a plain static file
// server at a sub-path (like VS Code Live Server), and that practice works and progress is kept.
// Usage: node scripts/open-check.mjs        (run `npm run build` first)
import { chromium } from 'playwright-core'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}

async function check(label, url) {
  console.log('•', label)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 160)))
  await page.goto(url)
  try {
    await page.waitForSelector('.mission', { timeout: 15000 })
  } catch {
    /* reported below */
  }
  // the source page is meant to fail and forward to the built app; only errors after that count
  errors.length = 0
  expect(await page.locator('.mission').count(), 'the Today screen appears')
  expect(/dist\/index\.html/.test(page.url()), 'it is running the built app: ' + decodeURI(page.url()).replace(/^.*pyq-app/, '…'))
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready
    return [document.fonts.check('600 20px Lexend'), document.fonts.check('16px "Atkinson Hyperlegible Next"')]
  })
  expect(fonts[0] && fonts[1], 'both fonts load')
  // answer one question, look at its scan, reload, and see the answer kept
  await page.getByRole('button', { name: "Start today's set" }).click()
  await page.waitForSelector('.q-card')
  await page.locator('.option').first().click()
  await page.locator('.conf-sure').click()
  await page.waitForSelector('.answer-panel')
  await page.getByRole('button', { name: 'View original page' }).click()
  await page.waitForSelector('.modal-page img')
  await page.waitForFunction(() => document.querySelector('.modal-page img')?.complete)
  expect(await page.locator('.modal-page img').evaluate((i) => i.naturalWidth > 0), 'the scanned page image loads')
  await page.reload()
  await page.waitForSelector('.q-card, .mission')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-progress-v1') ?? '{}').attempts?.length ?? 0)
  expect(saved === 1, `the answer is still saved after a reload (${saved})`)
  expect(errors.length === 0, errors.length ? 'errors: ' + errors.slice(0, 3).join(' | ') : 'no errors in the page')
  await ctx.close()
}

// a bare static server, serving the whole project folder under /pyq-app/, with no special handling
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.css': 'text/css' }
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/pyq-app\//, '')
  let file = path.join(root, rel)
  if (!file.startsWith(root)) return res.writeHead(403).end()
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html')
  if (!fs.existsSync(file)) return res.writeHead(404).end('not found')
  // like most plain servers, unknown types such as .tsx are not served as JavaScript
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(0, r))
const port = server.address().port

await check('double-click dist/index.html', pathToFileURL(path.join(root, 'dist', 'index.html')).href)
await check('double-click index.html (the source page)', pathToFileURL(path.join(root, 'index.html')).href)
await check('double-click "Open Prelims PYQ.html"', pathToFileURL(path.join(root, 'Open Prelims PYQ.html')).href)
await check('plain file server, source page (like Live Server)', `http://localhost:${port}/pyq-app/index.html`)

server.close()
await browser.close()
console.log(failed ? `\n${failed} check(s) failed` : '\nThe app opens every way tested.')
process.exit(failed ? 1 : 0)
