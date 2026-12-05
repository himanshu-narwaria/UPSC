// Phone screenshots (390x844) of the screens the learning stream changed, as a new user and as a 3-month
// user (the third review's simulated student on day 90: see r3-learning-seed.mjs).
// Usage: node scripts/r3-learning-shots.mjs [outDir]     (run `npm run build` first)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { threeMonthStudent } from './r3-learning-seed.mjs'

const OUT = process.argv[2] ?? path.join('pipeline', 'work', 'tmp', 'r3-learning', 'shots')
fs.mkdirSync(OUT, { recursive: true })
const URL_ = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const m3 = threeMonthStudent()

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const report = {}
async function walk(label, seed) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  page.on('dialog', (d) => d.accept())
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  if (seed) {
    await page.evaluate(
      ([p, o]) => {
        localStorage.setItem('pyq-progress-v1', JSON.stringify(p))
        localStorage.setItem('pyq-options-v1', JSON.stringify(o))
        localStorage.setItem('pyq-welcome', 'done')
      },
      [seed.prog, seed.opt],
    )
    await page.reload()
    await page.waitForSelector('.mission')
  }
  const r = {}
  for (const [name, route, sel] of [
    ['today', '#/', '.mission'],
    ['revise', '#/revision', 'h1'],
    ['options', '#/options', 'h1'],
    ['mocks', '#/mock', '.mock-card'],
  ]) {
    await page.goto(URL_ + route)
    await page.waitForSelector(sel)
    await page.waitForTimeout(400)
    r[name] = await page.evaluate(() => {
      const main = document.querySelector('.page')
      const start = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === "Start today's set")
      const nav = document.querySelector('.nav')
      return {
        screens: +(document.documentElement.scrollHeight / window.innerHeight).toFixed(1),
        tappable: [...main.querySelectorAll('button, a.btn, a.quick-tile, a.card')].filter((b) => b.offsetParent).length,
        startBottom: start ? Math.round(start.getBoundingClientRect().bottom) : null,
        navTop: nav ? Math.round(nav.getBoundingClientRect().top) : null,
      }
    })
    await page.screenshot({ path: path.join(OUT, `${label}-${name}.png`), fullPage: true })
    if (name === 'today') await page.screenshot({ path: path.join(OUT, `${label}-today-first-screen.png`) })
  }
  report[label] = r
  await ctx.close()
}
await walk('new', null)
await walk('m3', m3)
await browser.close()
for (const [label, r] of Object.entries(report))
  for (const [name, i] of Object.entries(r))
    console.log(`${label} ${name}: ${i.screens} phone screens, ${i.tappable} tappable${i.startBottom ? `, Start button ends ${i.startBottom}px down (tab bar at ${i.navTop}px)` : ''}`)
console.log('screenshots in', path.resolve(OUT))
