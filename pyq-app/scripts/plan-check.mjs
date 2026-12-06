// Browser checks for the study plan: Today's plan line and nudges, timed tests, the fix set, the
// "how many" drill, recall-first revision, the final weeks and the reserve setting.
// Usage: node scripts/plan-check.mjs        (run `npm run build` first)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const URL_ = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const OUT = path.join(process.cwd(), 'pipeline', 'work', 'tmp', 'plan-check')
fs.mkdirSync(OUT, { recursive: true })
const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8'))
const scorable = (q) => q.answer && q.answerStatus !== 'dropped' && q.answerStatus !== 'missing'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}
const DAY = 86400000
const iso = (days) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10)
const fresh = async (viewport = { width: 390, height: 844 }) => {
  const ctx = await browser.newContext({ viewport })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  return { ctx, page, errs }
}
const seed = (page, progress) =>
  page.evaluate((p) => localStorage.setItem('pyq-progress-v1', JSON.stringify({ version: 1, q: {}, mocks: [], savedAt: Date.now(), ...p })), progress)
const gsOld = bank.questions.filter((q) => q.paper === 'gs' && q.year <= 2022 && scorable(q))
// 200 GS answers over the last 10 days, a third wrong
const practised = gsOld.slice(0, 200).map((q, i) => ({
  qid: q.id,
  t: Date.now() - (10 - (i % 10)) * DAY,
  choice: i % 3 ? q.answer : 'abcd'.split('').find((c) => c !== q.answer),
  correct: !!(i % 3),
  confidence: 'fair',
  mode: 'practice',
}))

{
  console.log('• Today: plan line, CSAT reminder, next mock, remembered paper tab')
  const { ctx, page, errs } = await fresh()
  await seed(page, { attempts: practised, settings: { examDate: iso(150) } })
  await page.reload()
  await page.waitForSelector('.mission')
  const plan = (await page.locator('.plan-line').innerText()).replace(/\s+/g, ' ')
  expect(/of GS Paper 1 tried/.test(plan) && /CSAT not started/.test(plan), `the plan line: "${plan}"`)
  // the mock dates moved under Today's "Mocks and pace" (closed), so read its words
  const mocks = ((await page.locator('.plan-mocks').textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ')
  expect(/next GS mock now/.test(mocks), 'it says the next GS mock is due now')
  const nudges = await page.locator('.nudge-card').allInnerTexts()
  expect(nudges.some((t) => /not started CSAT/.test(t)), 'a CSAT reminder is shown')
  // a mock that is due is now the one thing Today puts first, not a card further down
  expect(/Sit the 2024 GS Paper 1 as a mock/.test(await page.locator('.mission h2').innerText()), 'the next full mock is the 2024 GS paper, due now')
  await page.screenshot({ path: path.join(OUT, 'today.png'), fullPage: true })
  await page.getByRole('tab', { name: 'CSAT' }).click()
  await page.reload()
  await page.waitForSelector('.mission')
  expect((await page.getByRole('tab', { name: 'CSAT' }).getAttribute('aria-selected')) === 'true', 'the CSAT tab is remembered after a reload')
  await page.getByRole('tab', { name: 'GS Paper 1' }).click()

  console.log('• the CSAT daily block, its result and the fix set')
  await page.getByRole('link', { name: 'CSAT daily block' }).click()
  await page.getByRole('button', { name: 'Start the clock' }).click()
  await page.waitForSelector('.mock-run .q-card')
  const title = await page.locator('.session-title .truncate').innerText()
  const count = await page.locator('.palette .palette-grid .pal').count()
  const clock = await page.locator('.timer').innerText()
  expect(title === 'CSAT daily block' && count >= 6 && count <= 12, `a ${count}-question block titled "${title}"`)
  expect(/^0:(1\d|0\d):/.test(clock), `timed at 90 seconds a question (${clock})`)
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-progress-v1')).mocks.at(-1))
  const qs = s.ids.map((id) => bank.questions.find((q) => q.id === id))
  // answer the first two: one right, one wrong
  await page.keyboard.press(qs[0].answer)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('abcd'.split('').find((c) => c !== qs[1].answer))
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByRole('button', { name: 'Submit and see score' }).click()
  await page.waitForSelector('.result-hero')
  const hero = (await page.locator('.result-hero').innerText()).replace(/\s+/g, ' ')
  expect(/a third of the marks/.test(hero), `measured against the qualifying third: "${hero.slice(0, 160)}"`)
  expect(await page.locator('.fix-set').isVisible(), 'a fix set is offered')
  await page.screenshot({ path: path.join(OUT, 'block-result.png'), fullPage: true })
  await page.getByRole('button', { name: 'Start the fix set' }).click()
  await page.waitForSelector('.q-card')
  const sess = await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-session')))
  expect(sess.ids.length === 1 && sess.ids[0] === qs[1].id && /fix set/.test(sess.title), `the fix set holds the wrong answer (${sess.ids})`)
  // sitting a test is not sitting a paper kept for mocks
  await page.goto(URL_ + '#/mock?paper=csat')
  await page.waitForSelector('.mock-card')
  expect(/Last: /.test(await page.locator('.timed-tests').innerText()), 'the Mocks page shows the last block result')
  expect((await page.locator('.mock-card').filter({ hasText: '2024' }).innerText()).includes('Kept out of daily practice'), 'the 2024 CSAT paper is still kept for a mock')
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• a GS timed test')
  const { ctx, page, errs } = await fresh({ width: 1280, height: 860 })
  await page.goto(URL_ + '#/mock')
  await page.waitForSelector('.timed-tests')
  await page.locator('.test-card').filter({ hasText: 'GS mixed test' }).getByRole('button', { name: 'Start' }).click()
  await page.getByRole('button', { name: 'Start the clock' }).click()
  await page.waitForSelector('.mock-run .q-card')
  const count = await page.locator('.palette .palette-grid .pal').count()
  const clock = await page.locator('.timer').innerText()
  expect(count === 25 && /^0:(30|29):/.test(clock), `25 questions in 30 minutes (${count}, ${clock})`)
  expect(/Question 1 · \d{4} paper/.test(await page.locator('.q-meta').innerText()), 'numbered 1, 2, 3… with the paper year shown')
  await page.screenshot({ path: path.join(OUT, 'gs-test.png') })
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• "how many are correct?" drill')
  const { ctx, page, errs } = await fresh()
  const ids = bank.questions.filter((q) => q.statements).map((q) => q.id)
  await seed(page, { attempts: ids.map((qid, i) => ({ qid, t: Date.now() - 2 * DAY + i, choice: 'a', correct: false, confidence: 'fair', mode: 'practice' })) })
  await page.goto(URL_ + '#/drill?mode=count')
  await page.reload()
  await page.waitForSelector('.count-card')
  expect((await page.locator('.count-list li').count()) === 3, 'three statements on the card')
  await page.keyboard.press('b')
  await page.waitForSelector('.drill-reveal')
  const verdict = await page.locator('.drill-reveal .verdict').innerText()
  expect(/correct\.$/.test(verdict.trim()), `the count is revealed: "${verdict}"`)
  expect((await page.locator('.count-why').count()) === 3, 'each statement shows whether it is correct and why')
  await page.screenshot({ path: path.join(OUT, 'count-drill.png'), fullPage: true })
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• revision asks for recall first; the final weeks; the reserve setting')
  const { ctx, page, errs } = await fresh()
  const q = gsOld[0]
  await seed(page, {
    attempts: [{ qid: q.id, t: Date.now() - 3 * DAY, choice: 'abcd'.split('').find((c) => c !== q.answer), correct: false, confidence: 'sure', mode: 'practice' }],
    q: { [q.id]: { srs: { box: 0, due: 0 }, u: 1 } },
    settings: { examDate: iso(10) },
  })
  await page.reload()
  await page.waitForSelector('.mission')
  const eyebrow = await page.locator('.mission .eyebrow').innerText()
  expect(/final weeks/i.test(eyebrow), `ten days out, the set is in final-weeks mode ("${eyebrow}")`)
  expect((await page.locator('.mission-steps').innerText()).includes('Revise') && !(await page.locator('.mission-steps').innerText()).includes('New'), 'revision only, no new questions')
  await page.getByRole('button', { name: "Start today's set" }).click()
  await page.waitForSelector('.q-card')
  expect(await page.locator('.recall-gate').isVisible(), 'the question being revised hides its options until recalled')
  await page.getByRole('button', { name: 'Show options' }).click()
  expect((await page.locator('.option').count()) === 4, 'the options show when asked for')
  await page.goto(URL_ + '#/me')
  await page.waitForSelector('h1')
  await page.locator('select').filter({ has: page.locator('option', { hasText: '5 years for mocks' }) }).selectOption('5')
  await page.goto(URL_ + '#/mock')
  await page.waitForSelector('.mock-card')
  expect((await page.locator('.mock-card').filter({ hasText: '2022' }).innerText()).includes('Kept out of daily practice'), 'keeping 5 years holds back the 2022 paper too')
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

await browser.close()
console.log(failed ? `\n${failed} check(s) failed` : '\nall plan checks passed')
process.exit(failed ? 1 : 0)
