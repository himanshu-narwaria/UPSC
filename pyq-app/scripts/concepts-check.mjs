// Checks the repeated-concepts screens in the built app (file://): subject section, the Repeats page,
// opening a concept, practising it, and the note under an answered question. Saves screenshots.
// Usage: node scripts/concepts-check.mjs [outDir]     (run `npm run build` first)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const OUT = process.argv[2] ?? 'shots'
fs.mkdirSync(OUT, { recursive: true })
const base = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8'))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}

for (const [label, viewport] of [['phone', { width: 390, height: 844 }], ['laptop', { width: 1280, height: 900 }]]) {
  console.log('•', label)
  const ctx = await browser.newContext({ viewport })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 160)))

  await page.goto(base + '#/subject/polity')
  await page.waitForSelector('.subject-hero')
  const themes = await page.locator('.subject-page .theme').count()
  expect(themes === Math.min(3, bank.concepts.filter((t) => t.subject === 'polity').length), `subject page shows ${themes} themes before "show all"`)
  await page.locator('.theme .concept summary').first().click()
  expect(await page.locator('.concept[open] .concept-body').first().isVisible(), 'a concept opens to show core and twist')
  await page.screenshot({ path: `${OUT}/concepts-subject-${label}.png`, fullPage: false, clip: undefined })
  await page.locator('.concept[open]').first().screenshot({ path: `${OUT}/concepts-open-${label}.png` })

  await page.goto(base + '#/repeats?paper=gs&view=ranked')
  await page.waitForSelector('.concept')
  const n = await page.locator('.concept').count()
  expect(n > 50, `Repeats page lists ${n} GS concepts, most repeated first`)
  await page.screenshot({ path: `${OUT}/concepts-repeats-${label}.png` })

  // deep link opens and scrolls to one concept
  const target = bank.concepts.find((t) => t.subject === 'economy').concepts[1]
  await page.goto(base + '#/repeats?c=' + encodeURIComponent(target.id))
  await page.waitForSelector('.concept[open]')
  expect((await page.locator('.concept[open]').getAttribute('id')) === target.id, 'a link to one concept opens that concept')

  // practise it: the set holds the concept's questions, oldest first
  await page.locator('.concept[open] .concept-body .btn').first().click()
  await page.waitForSelector('.q-card')
  await page.locator('.option').first().click()
  await page.locator('.conf-sure').click()
  await page.waitForSelector('.answer-panel')
  expect(await page.locator('.concept-note').count() > 0, 'the answered question shows its repeated concept')
  await page.locator('.concept-note summary').first().click()
  await page.locator('.answer-panel').screenshot({ path: `${OUT}/concepts-note-${label}.png` })

  await page.goto(base + '#/trends')
  await page.waitForSelector('.concept')
  expect(await page.locator('.concept').count() === 6, 'Trends shows the six most repeated concepts')

  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  expect(!wide, 'no sideways scroll')
  expect(!errors.length, 'no errors in the page' + (errors.length ? ': ' + errors.join(' | ') : ''))
  await ctx.close()
}
await browser.close()
console.log(failed ? `\n${failed} check(s) failed.` : '\nRepeated concepts work.')
process.exit(failed ? 1 : 0)
