/**
 * Uses the finished website like a student, in Chrome: chooses a subject, answers a question, comes back, takes the next one,
 * and opens everything once more with no connection.
 *   npm run site, then:  node start/check.mjs [address of the website] [folder for screenshots]
 * Without an address it checks site/, from a small web server with the rules of vercel.json, and opened from the folder (file://).
 */
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const root = path.join(import.meta.dirname, '..')
const site = path.join(root, 'site')
const args = process.argv.slice(2)
const given = args.find((a) => a.startsWith('http'))
const shots = args.find((a) => !a.startsWith('http'))
if (shots) fs.mkdirSync(shots, { recursive: true })

let passed = 0
let failed = 0
const check = (ok, name, detail = '') => {
  if (ok) return void passed++
  failed++
  console.log('FAIL', name, detail)
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const rules = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).headers.map((r) => [new RegExp(`^${r.source}$`), r.headers])
/** Like the real one: the same headers, and a folder without its last "/" is sent on to the address with it. */
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0])
  for (const [source, headers] of rules) if (source.test(url)) for (const h of headers) res.setHeader(h.key, h.value)
  let file = path.join(site, url)
  if (!file.startsWith(site) || !fs.existsSync(file)) return void res.writeHead(404).end()
  if (fs.statSync(file).isDirectory()) {
    if (!url.endsWith('/')) return void res.writeHead(308, { location: url + '/' }).end()
    file = path.join(file, 'index.html')
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file))
})

const SUBJECTS = [
  { name: 'Prelims PYQ', title: 'Prelims PYQ', back: '.to-start:visible', shot: 'pyq' },
  { name: 'Economy', title: 'Economy Practice', back: '.to-subjects:visible', shot: 'economy' },
  { name: 'Polity', title: 'Polity Practice', back: '.to-subjects:visible', shot: 'polity' },
]
const LAPTOP = { viewport: { width: 1280, height: 800 } }
const PHONE = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const browser = await chromium.launch({ channel: 'chrome' })

async function visit(name, home, options, colorScheme) {
  const web = home.startsWith('http')
  const context = await browser.newContext({ ...options, colorScheme })
  const page = await context.newPage()
  page.setDefaultTimeout(45000)
  const wrong = []
  page.on('pageerror', (e) => wrong.push(e.message))
  // what the browser refuses (the Content-Security-Policy, for one) is only said in its console
  page.on('console', (m) => m.type() === 'error' && wrong.push(m.text().slice(0, 200)))
  // "aborted" only means that the next page was opened before this one had finished
  page.on('requestfailed', (r) => r.failure()?.errorText !== 'net::ERR_ABORTED' && wrong.push(`${r.failure()?.errorText} ${r.url()}`))
  const shot = (what) => shots && page.screenshot({ path: path.join(shots, `${name}-${what}.png`) })
  const fits = async (what) => check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: ${what} fits the screen`)
  const ready = () => page.locator('#main h1').first().waitFor()
  const doneToday = () => page.locator('.goal').innerText()
  const asks = async () => (await page.locator('h1').innerText()) === 'What do you want to study?'
  const open = async (subject) => {
    await page.locator('a.subject', { has: page.locator('h2', { hasText: subject.name }) }).click()
    await ready()
  }

  await page.goto(home)
  check(await asks(), name + ': the start page asks for the subject')
  check((await page.locator('a.subject').count()) === 3, name + ': three choices')
  check(!/\{\{/.test(await page.content()), name + ': all numbers are filled in')
  check(await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('700 20px Lexend') && getComputedStyle(document.querySelector('.subject')).borderRadius === '16px')), name + ': its font and style are there')
  check(await page.locator('a.subject').last().evaluate((a) => a.getBoundingClientRect().bottom <= innerHeight), name + ': all three are seen without scrolling')
  await fits('start page')
  await shot('start')

  for (const subject of SUBJECTS) {
    await open(subject)
    check((await page.title()).endsWith(subject.title), `${name}: ${subject.name} opens`, await page.title())
    check(/^0\b/.test(await doneToday()), `${name}: ${subject.name} starts at 0, whatever was answered in the others`, await doneToday())
    check((await page.locator(subject.back).count()) === 1, `${name}: ${subject.name} shows the way back once`)
    await fits(subject.name)
    await shot(subject.shot)

    // one answer, then back to Today and to the start page
    await page.getByRole('button', { name: /^Start today/ }).first().click()
    await page.locator('.option').first().click()
    const commit = page.locator('.conf-sure').or(page.getByRole('button', { name: /^(Check|Submit)/ })).first()
    if (await commit.isVisible().catch(() => false)) await commit.click()
    await page.waitForTimeout(400)
    await page.evaluate(() => (location.hash = '#/'))
    await ready()
    await page.waitForFunction(() => /^1\b/.test(document.querySelector('.goal')?.innerText ?? ''), null, { timeout: 5000 }).catch(() => {})
    check(/^1\b/.test(await doneToday()), `${name}: ${subject.name} counts the answer`, await doneToday())
    await page.locator(subject.back).click()
    await page.locator('a.subject').first().waitFor()
    check(await asks(), `${name}: back from ${subject.name}`)
  }

  // links from the time when Prelims PYQ was the first page, and the way back from a mock paper
  await page.goto('about:blank')
  await page.goto(home + '#/revision')
  await page.waitForURL(/pyq\.html#\/revision$/)
  await ready()
  check(/^Revise · Prelims PYQ/.test(await page.title()), name + ': an old bookmark still opens its screen', await page.title())
  await page.goto(new URL('mock-papers/mock-2027.html', home).href)
  await page.locator('.home a').click()
  await page.waitForURL(/pyq\.html#\/mock$/)
  await ready()
  check(/^Mocks · Prelims PYQ/.test(await page.title()), name + ': a mock paper leads back to Mocks', await page.title())

  if (web) {
    for (const folder of ['economy', 'polity']) {
      await page.goto(home + folder)
      await ready()
      check(page.url().startsWith(`${home}${folder}/`), `${name}: /${folder} works without its last slash`, page.url())
    }
    // everything opened so far opens again with no connection
    await page.goto(home + 'pyq.html')
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await page.goto(home + '#')
    for (const subject of SUBJECTS) {
      await open(subject)
      await page.waitForLoadState('networkidle')
      await page.locator(subject.back).click()
      await page.locator('a.subject').first().waitFor()
    }
    await context.setOffline(true)
    await page.goto('about:blank')
    await page.goto(home)
    check(await asks(), name + ': the start page opens with no connection')
    check(await page.evaluate(() => document.fonts.ready.then(() => [...document.fonts].some((f) => f.family.includes('Lexend') && f.status === 'loaded'))), name + ': with its font')
  } else await page.goto(home)
  // each has kept its own answer
  for (const subject of SUBJECTS) {
    await open(subject)
    check(/^1\b/.test(await doneToday()), `${name}: ${subject.name} still has its one answer${web ? ', with no connection' : ''}`, await doneToday())
    await page.locator(subject.back).click()
    await page.locator('a.subject').first().waitFor()
  }
  check(!wrong.length, name + ': nothing went wrong on the way', wrong.slice(0, 4))
  await context.close()
}

const start = Date.now()
let web = given && given.replace(/\/?$/, '/')
if (!web) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  web = `http://127.0.0.1:${server.address().port}/`
}
const visits = [
  ['laptop', web, LAPTOP, 'light'],
  ['phone', web, PHONE, 'light'],
  ['phone-dark', web, PHONE, 'dark'],
]
if (!given) visits.push(['folder', pathToFileURL(path.join(site, 'index.html')).href, LAPTOP, 'dark'])
await Promise.all(visits.map((v) => visit(...v).catch((e) => check(false, v[0] + ': stopped', e.message.split('\n').slice(0, 4).join(' ')))))
await browser.close()
server.close()
console.log(`${passed} checks passed, ${failed} failed, ${Math.round((Date.now() - start) / 1000)} s`)
process.exit(failed ? 1 : 0)
