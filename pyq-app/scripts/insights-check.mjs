// Browser checks for skips, reasons for mistakes, CSAT fresh-problem revision, mock timing and mock analysis.
// Usage: node scripts/insights-check.mjs        (run `npm run build` first)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const URL_ = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const OUT = path.join(process.cwd(), 'pipeline', 'work', 'tmp', 'insights-check')
fs.mkdirSync(OUT, { recursive: true })
const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8'))
const scorable = (q) => q.answer && q.answerStatus !== 'dropped' && q.answerStatus !== 'missing'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pyq-progress-v1') ?? '{"attempts":[]}'))
const fresh = async (viewport = { width: 390, height: 844 }) => {
  const ctx = await browser.newContext({ viewport })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  return { ctx, page, errs }
}
const session = (page, ids, extra = {}) =>
  page.evaluate((s) => localStorage.setItem('pyq-session', JSON.stringify(s)), { kind: 'practice', title: 'Check', ids, index: 0, answered: {}, back: '/', ...extra })

const gs = bank.questions.filter((q) => q.paper === 'gs' && q.year === 2018 && scorable(q) && q.format === 'direct').slice(0, 3)

{
  console.log('• skipping and tagging a mistake in practice')
  const { ctx, page, errs } = await fresh()
  await session(page, gs.map((q) => q.id))
  await page.goto(URL_ + '#/practice')
  await page.waitForSelector('.q-card')
  await page.getByRole('button', { name: 'Skip →' }).click()
  await page.waitForTimeout(200)
  let p = await saved(page)
  expect(p.attempts.filter((a) => a.skipped).map((a) => a.qid).join() === gs[0].id, 'moving on without answering records one skip')
  // going back and forward again does not count the same question twice
  await page.getByRole('button', { name: '← Previous' }).click()
  await page.getByRole('button', { name: 'Skip →' }).click()
  await page.waitForTimeout(200)
  p = await saved(page)
  expect(p.attempts.filter((a) => a.skipped).length === 1, 'skipping the same question again in the set is not counted twice')
  // answer the second one wrongly
  const wrong = 'abcd'.split('').find((c) => c !== gs[1].answer)
  await page.keyboard.press(wrong)
  await page.locator('.conf-sure').click()
  await page.waitForSelector('.answer-panel')
  expect(await page.locator('.why-chips').isVisible(), 'a wrong answer asks why it was missed')
  await page.screenshot({ path: path.join(OUT, 'why-chips.png'), fullPage: true })
  await page.locator('.why-chips').getByRole('button', { name: 'Misread the question' }).click()
  await page.waitForTimeout(200)
  p = await saved(page)
  expect(p.attempts.find((a) => a.qid === gs[1].id && a.correct === false)?.why === 'misread', 'the reason is saved with the wrong answer')
  expect((await page.locator('.why-chips .is-on').innerText()) === 'Misread the question', 'the chosen reason shows as selected')
  await page.locator('.why-chips').getByRole('button', { name: 'Misread the question' }).click()
  await page.waitForTimeout(200)
  p = await saved(page)
  expect(!p.attempts.find((a) => a.qid === gs[1].id && a.correct === false)?.why, 'tapping it again clears the reason')
  await page.locator('.why-chips').getByRole('button', { name: "Didn't know it" }).click()
  await page.waitForTimeout(150)

  await page.goto(URL_ + '#/me')
  await page.waitForSelector('h2')
  const me = await page.locator('.page').innerText()
  expect(/Which question formats pay/.test(me), 'the Me page has the by-format table')
  expect(/Why I get things wrong/.test(me) && /Didn't know it/.test(me), 'the Me page shows the tagged reason')
  await page.screenshot({ path: path.join(OUT, 'me-insights.png'), fullPage: true })
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• CSAT revision with a fresh problem of the same type')
  // an old CSAT maths question with an unseen sibling of the same topic
  const pool = bank.questions.filter((q) => q.paper === 'csat' && q.year <= 2020 && ['numeracy', 'reasoning'].includes(q.subject) && !q.passageId && scorable(q))
  const orig = pool.find((q) => pool.some((x) => x.id !== q.id && x.topic === q.topic && x.subject === q.subject))
  const { ctx, page, errs } = await fresh()
  await page.evaluate(
    ({ id }) => {
      const now = Date.now()
      localStorage.setItem(
        'pyq-progress-v1',
        JSON.stringify({
          version: 1,
          attempts: [{ qid: id, t: now - 86400000 * 5, choice: 'a', correct: false, confidence: 'fair', mode: 'practice' }],
          q: { [id]: { srs: { box: 1, due: 0 }, u: now } },
          mocks: [],
          savedAt: now,
        }),
      )
    },
    { id: orig.id },
  )
  await page.goto(URL_ + '#/revision')
  await page.reload()
  await page.waitForSelector('h1')
  await page.getByRole('button', { name: 'Start revision' }).click()
  await page.waitForSelector('.q-card')
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-session')))
  const twinId = s.ids[0]
  const twin = bank.questions.find((q) => q.id === twinId)
  expect(twinId !== orig.id && s.twins?.[twinId] === orig.id, `the due question ${orig.id} is replaced by ${twinId}`)
  expect(twin?.topic === orig.topic, 'the replacement is the same type of problem')
  expect(await page.locator('.twin-note').isVisible(), 'the page says this is a fresh problem standing in for a due one')
  await page.screenshot({ path: path.join(OUT, 'twin.png'), fullPage: true })
  await page.keyboard.press(twin.answer)
  await page.locator('.conf-sure').click()
  await page.waitForSelector('.answer-panel')
  await page.waitForTimeout(200)
  const p = await saved(page)
  const a = p.attempts.find((x) => x.qid === twinId)
  expect(a?.forQid === orig.id && a.correct === true, 'the answer is saved against the fresh problem, marked as standing in for the original')
  expect(p.q[orig.id]?.srs?.box === 2, `the original moves up its revision step (box ${p.q[orig.id]?.srs?.box})`)
  expect(!p.q[twinId]?.srs, 'the fresh problem, answered right, does not join the revision queue')
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• mock timing and analysis')
  const { ctx, page, errs } = await fresh({ width: 1280, height: 860 })
  await page.goto(URL_ + '#/mock')
  await page.waitForSelector('.mock-card')
  await page.locator('.mock-card').filter({ hasText: '2024' }).getByRole('button', { name: 'Sit this paper' }).click()
  await page.getByRole('button', { name: 'Start the 2-hour timer' }).click()
  await page.waitForSelector('.mock-run .q-card')
  const paper = bank.questions.filter((q) => q.year === 2024 && q.paper === 'gs').sort((a, b) => a.number - b.number)
  for (let i = 0; i < 4; i++) {
    const q = paper[i]
    const key = i < 2 ? q.answer : 'abcd'.split('').find((c) => c !== q.answer)
    await page.keyboard.press(key)
    if (i >= 2) await page.locator('.conf-inline').getByRole('button', { name: /guess/i }).click()
    await page.waitForTimeout(700)
    await page.keyboard.press('ArrowRight')
  }
  await page.waitForTimeout(300)
  let p = await saved(page)
  const t = p.mocks[0]?.timeOn ?? {}
  expect(paper.slice(0, 4).every((q) => t[q.id] >= 500 && t[q.id] < 5000), `time on each answered question is saved (${paper.slice(0, 4).map((q) => t[q.id]).join(', ')} ms)`)
  // a result needs a fifth of the paper answered (under that it says "Too short to measure"): 16 more, all right
  // (a question with no single key, dropped or with two accepted answers, is passed over)
  for (let i = 4, n = 0; n < 16; i++) {
    if (typeof paper[i].answer === 'string' && paper[i].answer.length === 1) {
      await page.keyboard.press(paper[i].answer)
      await page.waitForTimeout(80)
      n++
    }
    await page.keyboard.press('ArrowRight')
  }
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByRole('button', { name: 'Submit and see score' }).click()
  await page.waitForSelector('.result-hero')
  const text = await page.locator('.page').innerText()
  expect(/What this mock says/.test(text), 'the result has the analysis section')
  expect(/Aim for 97\.98/.test(text), 'the target is the 2024 cut-off + 10 (97.98)')
  expect(/Your 2 guesses cost you/.test(text) && /would have been 36/.test(text), 'it shows the score without the two wrong guesses (36)')
  expect(/Pace: \d+ s per answered question/.test(text), 'it shows the pace per question')
  expect(/By question format/.test(text), 'it splits marks by question format')
  await page.screenshot({ path: path.join(OUT, 'mock-analysis.png'), fullPage: true })
  await page.goto(URL_ + '#/mock')
  await page.waitForSelector('.mock-card')
  const list = await page.locator('.page').innerText()
  expect(/Your mocks so far/.test(list) && /2024 GS/.test(list), 'the mock list shows the history table')
  await page.screenshot({ path: path.join(OUT, 'mock-history.png'), fullPage: true })
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

await browser.close()
console.log(failed ? `\n${failed} check(s) failed` : '\nall insight checks passed')
process.exit(failed ? 1 : 0)
