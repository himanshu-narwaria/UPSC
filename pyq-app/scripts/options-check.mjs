// Checks the "From the options" section in the built app (file://): it opens from Today, practice works, the
// main UPSC progress is untouched by it, and a backup carries its answers through export, wipe and import.
// Saves phone and laptop screenshots.
// Usage: node scripts/options-check.mjs [outDir]     (run the option and app builds first)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const OUT = process.argv[2] ?? 'shots'
fs.mkdirSync(OUT, { recursive: true })
const base = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const opts = JSON.parse(fs.readFileSync('public/data/options-bank.json', 'utf8'))
if (!opts.questions.length) {
  console.log('No option questions built yet; nothing to check.')
  process.exit(1)
}
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}
const mainStore = (page) => page.evaluate(() => localStorage.getItem('pyq-progress-v1'))
const optStore = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pyq-options-v1') || '{"attempts":[]}'))

async function answerSome(page, n) {
  for (let i = 0; i < n; i++) {
    await page.waitForSelector('.options-card .option')
    await page.locator('.options-card .option').nth(i % 4).click()
    await page.locator('.conf-fair').click()
    await page.waitForSelector('.answer-panel .verdict')
    if (i < n - 1) await page.getByRole('button', { name: /Next/ }).click()
  }
}

for (const [label, viewport] of [['phone', { width: 390, height: 844 }], ['laptop', { width: 1280, height: 900 }]]) {
  console.log('•', label)
  const ctx = await browser.newContext({ viewport, acceptDownloads: true })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 160)))

  // some real UPSC progress first
  await page.goto(base)
  await page.waitForSelector('.mission')
  await page.getByRole('button', { name: "Start today's set" }).click()
  await page.waitForSelector('.q-card')
  await page.locator('.option').first().click()
  await page.locator('.conf-sure').click()
  await page.waitForSelector('.answer-panel')
  // a year's option questions stay locked while its paper is kept for a mock (see r3-learning-check.mjs);
  // this student keeps no papers back, so the section is open
  await page.goto(base + '#/me')
  await page.waitForSelector('h1')
  await page.locator('select').filter({ has: page.locator('option', { hasText: '5 years for mocks' }) }).selectOption('0')
  await page.goto(base + '#/')
  await page.waitForSelector('.mission')
  const before = await mainStore(page)
  const dueBefore = await page.locator('.nav .badge').textContent().catch(() => null)

  // into the section from Today
  await page.locator('.options-entry').click()
  await page.waitForSelector('.options-hero')
  expect((await page.locator('.year-card').count()) >= 1, 'the section lists at least one ready year')
  await page.screenshot({ path: `${OUT}/options-home-${label}.png`, fullPage: true })
  await page.locator('.year-card .btn').first().click()
  await page.waitForSelector('.options-card')
  expect(await page.locator('.options-card .options-badge').isVisible(), 'every question carries the "not UPSC" label')
  await page.screenshot({ path: `${OUT}/options-question-${label}.png` })
  await answerSome(page, 3)
  await page.locator('.source-q summary').click()
  expect((await page.locator('.source-q .source-options li').count()) === 4, 'the source UPSC question is shown with its options')
  await page.locator('.answer-panel').screenshot({ path: `${OUT}/options-answer-${label}.png` })

  const after = await mainStore(page)
  expect(after === before, 'the main UPSC progress did not change')
  const o = await optStore(page)
  expect(o.attempts.filter((a) => !a.skipped).length === 3, 'the section kept its 3 answers in its own store')
  await page.goto(base + '#/')
  await page.waitForSelector('.mission')
  const dueAfter = await page.locator('.nav .badge').textContent().catch(() => null)
  expect(dueAfter === dueBefore, 'the revision count did not change')

  // backup round trip
  await page.goto(base + '#/me')
  await page.waitForSelector('text=Export progress')
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export progress' }).click()])
  const file = path.join(OUT, `options-backup-${label}.json`)
  await dl.saveAs(file)
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
  expect(saved.optionPractice?.attempts?.length >= 3, 'the backup file includes the section’s answers')
  await page.evaluate(async () => {
    localStorage.clear()
    await new Promise((r) => {
      const req = indexedDB.deleteDatabase('keyval-store')
      req.onsuccess = req.onerror = req.onblocked = () => r()
    })
  })
  await page.reload()
  await page.waitForSelector('text=Import a backup')
  expect((await optStore(page)).attempts.length === 0, 'after wiping, the section is empty')
  await page.locator('input[type=file]').setInputFiles(file)
  await page.getByRole('button', { name: 'Merge into my progress' }).click()
  await page.waitForSelector('[role=status]')
  const back = await optStore(page)
  expect(back.attempts.filter((a) => !a.skipped).length === 3, 'importing the backup brought the section’s answers back')
  const mainBack = JSON.parse((await mainStore(page)) || '{"attempts":[]}')
  expect(mainBack.attempts.length === JSON.parse(before).attempts.length, 'and the main progress came back as it was')

  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  expect(!wide, 'no sideways scroll')
  expect(!errors.length, 'no errors in the page' + (errors.length ? ': ' + errors.join(' | ') : ''))
  await ctx.close()
}
await browser.close()
console.log(failed ? `\n${failed} check(s) failed.` : '\nFrom the options works and stays separate.')
process.exit(failed ? 1 : 0)
