// Browser checks for statement judging and the statement drill, against the built app opened as a file.
// Usage: node scripts/statements-check.mjs        (run `npm run build` first)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const URL_ = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const OUT = path.join(process.cwd(), 'pipeline', 'work', 'tmp', 'statements-check')
fs.mkdirSync(OUT, { recursive: true })
const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8'))
const byId = new Map(bank.questions.map((q) => [q.id, q]))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}

// the drill only takes statements of questions answered before today: answer them all "two days ago"
const statementIds = bank.questions.filter((q) => q.statements).map((q) => q.id)
const seedAnswered = (page, extra = {}) =>
  page.evaluate(
    ({ ids, extra }) => {
      const t = Date.now() - 2 * 86400000
      const p = {
        version: 1,
        attempts: ids.map((qid, i) => ({ qid, t: t + i, choice: 'a', correct: false, confidence: 'fair', mode: 'practice' })),
        q: {},
        mocks: [],
        savedAt: Date.now(),
        ...extra,
      }
      localStorage.setItem('pyq-progress-v1', JSON.stringify(p))
    },
    { ids: statementIds, extra },
  )
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pyq-progress-v1') ?? '{"attempts":[]}'))

// a three-statement coded question, e.g. 2020-gs-076 (steel slag): key (d) 1, 2 and 3
const QID = '2020-gs-076'
const q = byId.get(QID)

{
  console.log('• judging statements in practice')
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  await page.evaluate((id) => localStorage.setItem('pyq-session', JSON.stringify({ kind: 'practice', title: 'Check', ids: [id], index: 0, answered: {}, back: '/' })), QID)
  await page.goto(URL_ + '#/practice')
  await page.waitForSelector('.judge')
  expect((await page.locator('.judge-row').count()) === q.statements.items.length, `the judge lists all ${q.statements.items.length} statements`)
  // options: (a) 1 and 2 only, (b) 2 and 3 only, (c) 1 and 3 only, (d) 1, 2 and 3
  // marking only 2 ✗ leaves (c); marking 1 ✓ instead leaves (a), (c), (d)
  await page.locator('.judge-row').nth(0).locator('.jb-t').click()
  let out = await page.locator('.option.is-out .option-key').allInnerTexts()
  expect(JSON.stringify(out.map((s) => s.toLowerCase())) === '["b"]', `marking 1 ✓ strikes out only (b) (got ${out})`)
  let advice = await page.locator('.judge-advice').innerText()
  expect(/3 options left/.test(advice), `the advice counts the options left: "${advice}"`)
  await page.locator('.judge-row').nth(1).locator('.jb-f').click()
  out = await page.locator('.option.is-out .option-key').allInnerTexts()
  expect(JSON.stringify(out.map((s) => s.toLowerCase())) === '["a","b","d"]', `adding 2 ✗ leaves only (c) (struck: ${out})`)
  advice = await page.locator('.judge-advice').innerText()
  expect(/Only \(c\) fits/.test(advice), `the advice names the one option left: "${advice}"`)
  await page.screenshot({ path: path.join(OUT, 'judge-marked.png'), fullPage: true })
  // choose (c) and lock it in
  await page.locator('.option').nth(2).click()
  await page.locator('.conf-fair').click()
  await page.waitForSelector('.answer-panel')
  const head = await page.locator('.judge-head').innerText()
  expect(/You judged 1 of 2 right/.test(head), `after the answer, the judge says how many marks were right: "${head.replace(/\n/g, ' ')}"`)
  expect((await page.locator('.judge-row.is-wrong').count()) === 1, 'the wrongly judged statement is highlighted')
  await page.screenshot({ path: path.join(OUT, 'judge-revealed.png'), fullPage: true })
  const p = await saved(page)
  const att = p.attempts.find((a) => a.qid === QID)
  expect(att?.marks?.['1'] === 't' && att?.marks?.['2'] === 'f', 'the marks are saved with the answer')
  expect(p.drill?.[QID + '#1']?.ok === true && p.drill?.[QID + '#2']?.ok === false, 'each judged statement is recorded for the drill')
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• statement drill')
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.quick-drill')
  // before answering anything, the drill explains why it is empty instead of giving answers away
  await page.locator('.quick-drill').click()
  await page.waitForSelector('.empty')
  expect(/the day after you answer its/.test(await page.locator('.empty').innerText()), 'with nothing answered yet, the drill says why it is empty')
  await seedAnswered(page)
  await page.reload()
  await page.waitForSelector('.drill-card')
  await page.screenshot({ path: path.join(OUT, 'drill-card.png'), fullPage: true })
  // three cards: click, keyboard T, keyboard F
  await page.locator('.drill-yes').click()
  await page.waitForSelector('.drill-reveal')
  await page.screenshot({ path: path.join(OUT, 'drill-reveal.png'), fullPage: true })
  await page.getByRole('button', { name: /^Next/ }).click()
  await page.keyboard.press('t')
  await page.waitForSelector('.drill-reveal')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.drill-buttons')
  await page.keyboard.press('f')
  await page.waitForSelector('.drill-reveal')
  const n = Object.keys((await saved(page)).drill ?? {}).length
  expect(n === 3, `three judged statements are saved (${n})`)
  // subject filter
  await page.goto(URL_ + '#/drill?subject=polity')
  await page.waitForSelector('.drill-card')
  const chip = await page.locator('.drill-card .subject-chip').innerText()
  expect(/Polity/.test(chip), `the Polity drill shows Polity statements (${chip})`)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow <= 0, 'no sideways scroll on a phone')
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• list item shown with its question')
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  // make one statement of 2018-gs-034 ("USA", ASEAN free-trade partners) the only missed one, so the drill opens on it
  await page.evaluate(() => {
  })
  await seedAnswered(page, { drill: { '2018-gs-034#6': { r: 0, w: 1, t: 1, ok: false } } })
  await page.goto(URL_ + '#/drill?subject=' + byId.get('2018-gs-034').subject)
  await page.reload()
  await page.waitForSelector('.drill-card')
  let found = false
  for (let i = 0; i < 20 && !found; i++) {
    const text = await page.locator('.drill-statement').innerText()
    if (text.trim() === 'USA') {
      found = true
      const lead = (await page.locator('.drill-lead').allInnerTexts()).join(' ')
      expect(/ASEAN/.test(lead), `the card for "USA" shows its question: "${lead}"`)
      expect(/Does this one fit/.test(await page.locator('.drill-card').innerText()), 'and asks "Does this one fit?"')
      await page.screenshot({ path: path.join(OUT, 'drill-fit.png'), fullPage: true })
    } else {
      await page.keyboard.press('t')
      await page.waitForSelector('.drill-reveal')
      await page.keyboard.press('Enter')
      await page.waitForSelector('.drill-card')
    }
  }
  if (!found) {
    const tag = byId.get('2018-gs-034')
    expect(false, `the missed "USA" card did not come up (subject ${tag.subject})`)
  }
  await ctx.close()
}

{
  console.log('• judging statements in a mock')
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } })
  const page = await ctx.newPage()
  await page.goto(URL_ + '#/mock')
  await page.waitForSelector('.mock-card')
  await page.locator('.mock-card').filter({ hasText: '2020' }).getByRole('button', { name: /Sit/ }).click()
  await page.getByRole('button', { name: 'Start the 2-hour timer' }).click()
  await page.waitForSelector('.mock-run .q-card')
  // jump to the statement question via the palette
  await page.locator('.palette .pal').nth(q.number - 1).click()
  await page.waitForSelector('.judge')
  await page.locator('.judge-row').nth(1).locator('.jb-f').click()
  await page.waitForTimeout(300)
  await page.reload()
  await page.waitForSelector('.judge')
  expect((await page.locator('.judge-row').nth(1).locator('.jb-f.is-on').count()) === 1, 'a statement mark in a mock survives a reload')
  expect((await page.locator('.option.is-out').count()) >= 1, 'and still strikes out options')
  await ctx.close()
}

await browser.close()
console.log(failed ? `\n${failed} check(s) failed` : '\nStatement judging and the drill work.')
process.exit(failed ? 1 : 0)
