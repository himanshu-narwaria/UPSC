// Checks the Quick solve card in the built app (file://, as when double-clicked): it is hidden until an answer is
// locked in, then shown above the explanation with its label, moves and (CSAT) time; a question without a card
// shows its explanation and no empty card; a running mock never shows one; no sideways scroll on a 320 px phone;
// both themes. Saves phone and laptop screenshots.
// Usage: node scripts/quick-check.mjs [outDir] [year]     (npm run build first; year picks the card questions)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const OUT = process.argv[2] ?? path.join('pipeline', 'work', 'tmp', 'quick-check')
fs.mkdirSync(OUT, { recursive: true })
const base = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8'))
const allCards = bank.questions.filter((q) => q.quick)
const YEAR = process.argv[3] ? Number(process.argv[3]) : null
const withCard = YEAR ? allCards.filter((q) => q.year === YEAR) : allCards
if (!withCard.length) {
  console.log('No Quick solve cards in the bank yet; nothing to check.')
  process.exit(1)
}
const LABEL = 'AI-written, checked by a second AI. Not an official method.'
const gsQ = withCard.find((q) => q.paper === 'gs' && q.quick.unsure && q.quick.watch) ?? withCard.find((q) => q.paper === 'gs')
const csatQ = withCard.find((q) => q.paper === 'csat' && typeof q.quick.time === 'number')
const years = new Set(allCards.map((q) => q.year))
const noCard = bank.questions.find((q) => !q.quick && q.explanation && !years.has(q.year) && q.answerStatus === 'official')
const ids = [gsQ, csatQ, noCard].filter(Boolean).map((q) => q.id)

const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
const expect = (ok, msg, extra) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg, ok || extra === undefined ? '' : JSON.stringify(extra))
}
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

async function open(viewport, scheme = 'light') {
  const ctx = await browser.newContext({ viewport, colorScheme: scheme })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 160)))
  page.on('dialog', (d) => void d.accept())
  await page.goto(base)
  await page.evaluate((ids) => {
    localStorage.setItem('pyq-welcome', 'done')
    localStorage.setItem('pyq-session', JSON.stringify({ kind: 'practice', title: 'Quick solve check', ids, index: 0, answered: {}, back: '/' }))
  }, ids)
  await page.goto(base + '#/practice')
  await page.waitForSelector('.q-card')
  return { ctx, page, errors }
}

async function answerShown(page) {
  // recall mode may hide the options first
  const show = page.getByRole('button', { name: /Show options/ })
  if (await show.count()) await show.first().click()
  await page.locator('.options-card .option, .option').first().click()
  await page.locator('.conf-fair').click()
  await page.waitForSelector('.answer-panel .verdict')
}

for (const [label, viewport, scheme] of [
  ['phone-320', { width: 320, height: 740 }, 'light'],
  ['phone-390-dark', { width: 390, height: 844 }, 'dark'],
  ['laptop', { width: 1280, height: 900 }, 'light'],
]) {
  console.log('•', label)
  const { ctx, page, errors } = await open(viewport, scheme)

  // 1. a GS question with a card
  expect((await page.locator('.quick-solve').count()) === 0, `${gsQ.id}: no card before answering`)
  await answerShown(page)
  await page.waitForSelector('.quick-solve', { timeout: 15000 })
  const head = await page.locator('.quick-solve h3').innerText()
  expect(head.includes('Quick solve') && head.includes(LABEL), 'the card carries its label', head)
  const order = await page.evaluate(() => {
    const qs = document.querySelector('.quick-solve')
    const ex = document.querySelector('.answer-panel .explanation')
    return !!qs && !!ex && !!(qs.compareDocumentPosition(ex) & Node.DOCUMENT_POSITION_FOLLOWING)
  })
  expect(order, 'the card sits above the explanation')
  const text = await page.locator('.quick-solve').innerText()
  expect(text.includes('Start with:') && text.includes('You need to know:'), 'start and needs are shown')
  expect((await page.locator('.quick-solve .qs-steps li').count()) === gsQ.quick.steps.length, `all ${gsQ.quick.steps.length} steps are shown`)
  expect((await page.locator('.quick-solve .qs-move').count()) === gsQ.quick.moves.length, 'each move is named')
  await page.locator('.quick-solve .qs-move summary').first().click()
  expect(await page.locator('.quick-solve .qs-move[open] p').first().isVisible(), 'a move opens to say how to do it')
  expect((await page.locator('.quick-solve .qs-time').count()) === 0, 'a GS card has no time line')
  expect(await noOverflow(page), 'no sideways scroll')
  await page.locator('.quick-solve').scrollIntoViewIfNeeded()
  await page.screenshot({ path: path.join(OUT, `${label}-gs.png`), fullPage: true })

  // 2. a CSAT question with a time target
  if (csatQ) {
    await page.getByRole('button', { name: /Next/ }).click()
    await page.waitForSelector('.q-card')
    expect((await page.locator('.quick-solve').count()) === 0, `${csatQ.id}: no card before answering`)
    await page.waitForTimeout(3200) // a real attempt takes a few seconds; under 3 s no time is shown
    await answerShown(page)
    await page.waitForSelector('.quick-solve')
    const time = await page.locator('.quick-solve .qs-time').innerText()
    expect(/about .* with this method\. You took \d+/.test(time), 'a CSAT card gives the target and the time taken', time)
    expect(await noOverflow(page), 'no sideways scroll on the CSAT card')
    await page.screenshot({ path: path.join(OUT, `${label}-csat.png`), fullPage: true })
  }

  // 3. a question with no card
  if (noCard) {
    await page.getByRole('button', { name: /Next/ }).click()
    await page.waitForSelector('.q-card')
    await answerShown(page)
    await page.waitForSelector('.answer-panel .explanation')
    expect((await page.locator('.quick-solve').count()) === 0, `${noCard.id}: no card and no empty box where there is no quick solve`)
  }
  expect(errors.length === 0, 'no errors in the page', errors)
  await ctx.close()
}

// 4. a running mock never shows a card
{
  console.log('• mock')
  const paperKey = `${gsQ.year}-gs`
  const { ctx, page } = await open({ width: 1280, height: 900 })
  await page.goto(base + '#/mock')
  await page.waitForSelector('.mock-card')
  await page.locator('.mock-card').filter({ hasText: String(gsQ.year) }).first().getByRole('button', { name: /Sit this paper/ }).click()
  await page.waitForSelector('.rules')
  await page.getByRole('button', { name: /Start the 2-hour timer/ }).click()
  await page.waitForSelector('.mock-run .q-card')
  await page.keyboard.press('a')
  await page.waitForTimeout(300)
  expect((await page.locator('.quick-solve').count()) === 0, `no card while sitting ${paperKey} as a mock`)
  await ctx.close()
}

await browser.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
