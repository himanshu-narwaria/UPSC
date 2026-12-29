// Opens the deployed app and walks a few screens. Usage: node scripts/live-check.mjs [url]
import { chromium } from 'playwright-core'

const URL_ = process.argv[2] ?? 'https://upsc-ochre-delta.vercel.app/pyq.html'
const b = await chromium.launch({ channel: 'chrome', headless: true })
const page = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage()
page.setDefaultTimeout(45000)
const errs = []
page.on('pageerror', (e) => errs.push(e.message))
page.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}
await page.goto(URL_)
await page.waitForSelector('.mission')
expect((await page.title()).startsWith('Today'), `the app loads ("${await page.title()}")`)
await page.getByRole('button', { name: "Start today's set" }).click()
await page.waitForSelector('.q-card')
expect(true, 'today’s set opens: ' + (await page.locator('.q-meta').first().innerText()).replace(/\s+/g, ' ').slice(0, 50))
await page.getByRole('button', { name: 'View original page' }).count()
await page.goto(URL_ + '#/mock')
await page.waitForSelector('.mock-card')
expect((await page.locator('.mock-card').count()) === 11, 'the Mocks page lists the 11 GS papers')
await page.goto(URL_ + '#/bank?q=CO2')
await page.waitForSelector('.result-bar')
expect(Number(await page.locator('.result-bar strong').first().innerText()) > 0, 'search works')
expect(errs.length === 0, errs.length ? 'errors: ' + errs.join(' | ') : 'no errors in the page')
await b.close()
console.log(failed ? `\n${failed} check(s) failed` : '\nthe live site works')
process.exit(failed ? 1 : 0)
