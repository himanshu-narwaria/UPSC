// Browser checks for the fixes from the second November 2026 review (section A).
// Usage: node scripts/fixes-check.mjs        (run `npm run build` first)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const URL_ = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const OUT = path.join(process.cwd(), 'pipeline', 'work', 'tmp', 'fixes-check')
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

{
  console.log('• a skip is counted once, even after a reload')
  const { ctx, page, errs } = await fresh()
  const ids = bank.questions.filter((q) => q.paper === 'gs' && q.year === 2018 && scorable(q)).slice(0, 3).map((q) => q.id)
  await page.evaluate((ids) => localStorage.setItem('pyq-session', JSON.stringify({ kind: 'practice', title: 'Check', ids, index: 0, answered: {}, back: '/' })), ids)
  await page.goto(URL_ + '#/practice')
  await page.waitForSelector('.q-card')
  await page.getByRole('button', { name: 'Skip →' }).click()
  await page.waitForTimeout(200)
  await page.reload()
  await page.waitForSelector('.q-card')
  await page.getByRole('button', { name: '← Previous' }).click()
  await page.getByRole('button', { name: 'Skip →' }).click()
  await page.waitForTimeout(200)
  const p = await saved(page)
  expect(p.attempts.filter((a) => a.skipped && a.qid === ids[0]).length === 1, `one skip logged (got ${p.attempts.filter((a) => a.skipped).length})`)
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• statement marks made in a mock show in its review')
  const { ctx, page, errs } = await fresh({ width: 1280, height: 860 })
  const paper = bank.questions.filter((q) => q.year === 2024 && q.paper === 'gs').sort((a, b) => a.number - b.number)
  const idx = paper.findIndex((q) => q.statements && scorable(q) && q.statements.items.length >= 2)
  const target = paper[idx]
  await page.goto(URL_ + '#/mock')
  await page.waitForSelector('.mock-card')
  await page.locator('.mock-card').filter({ hasText: '2024' }).getByRole('button', { name: 'Sit this paper' }).click()
  await page.getByRole('button', { name: 'Start the 2-hour timer' }).click()
  await page.waitForSelector('.mock-run .q-card')
  for (let i = 0; i < idx; i++) await page.keyboard.press('ArrowRight')
  await page.waitForSelector('.judge')
  // mark the first two statements as the key says, then answer with the key
  for (let i = 0; i < 2; i++) {
    const it = target.statements.items[i]
    await page.locator('.judge-row').nth(i).locator(it.truth ? '.jb-t' : '.jb-f').click()
  }
  await page.keyboard.press(target.answer)
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByRole('button', { name: 'Submit and see score' }).click()
  await page.waitForSelector('.result-hero')
  await page.getByRole('button', { name: /Review whole paper/ }).click()
  await page.waitForSelector('.q-card')
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-session')))
  await page.evaluate((i) => {
    const s = JSON.parse(localStorage.getItem('pyq-session'))
    s.index = i
    localStorage.setItem('pyq-session', JSON.stringify(s))
  }, s.ids.indexOf(target.id))
  await page.reload()
  await page.waitForSelector('.judge-head')
  const head = await page.locator('.judge-head').innerText()
  expect(/You judged 2 of 2 right/.test(head), `the review says how the statements were judged: "${head.replace(/\n/g, ' ')}"`)
  await page.screenshot({ path: path.join(OUT, 'mock-review-judge.png'), fullPage: true })
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• the drill counts only its own statements')
  const { ctx, page, errs } = await fresh()
  const polity = bank.questions.filter((q) => q.subject === 'polity' && q.statements && q.year <= 2023)
  const ancient = bank.questions.filter((q) => q.subject === 'history-ancient' && q.statements).map((q) => q.id)
  await page.evaluate(({ ids, ancient }) => {
    const drill = {}
    for (const id of ids) drill[id] = { r: 1, w: 0, t: Date.now(), ok: true }
    // ancient-history questions answered two days ago, so their statements are in the drill
    const t = Date.now() - 2 * 86400000
    const attempts = ancient.map((qid, i) => ({ qid, t: t + i, choice: 'a', correct: true, confidence: 'sure', mode: 'practice' }))
    localStorage.setItem('pyq-progress-v1', JSON.stringify({ version: 1, attempts, q: {}, mocks: [], savedAt: Date.now(), drill }))
  }, { ids: polity.flatMap((q) => q.statements.items.map((i) => `${q.id}#${i.label}`)), ancient })
  await page.goto(URL_ + '#/drill?subject=history-ancient')
  await page.reload()
  await page.waitForSelector('.drill-card')
  const head = await page.locator('.page').innerText()
  const m = head.match(/(\d+)\s+of\s+(\d+)\s+judged/)
  expect(m && Number(m[1]) === 0, `ancient history shows none judged (got "${m?.[0]}")`)
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• Undo after an import asks first, and lapses after a new answer')
  const { ctx, page, errs } = await fresh()
  const q = bank.questions.find((x) => x.paper === 'gs' && x.year === 2018 && scorable(x))
  const file = path.join(OUT, 'backup.json')
  fs.writeFileSync(
    file,
    JSON.stringify({ version: 1, attempts: [{ qid: q.id, t: Date.now() - 5 * 86400000, choice: 'a', correct: q.answer === 'a', confidence: 'sure', mode: 'practice' }], q: {}, mocks: [], savedAt: Date.now() - 5 * 86400000 }),
  )
  await page.goto(URL_ + '#/me')
  await page.waitForSelector('h1')
  await page.locator('input[type=file]').setInputFiles(file)
  await page.getByRole('button', { name: 'Merge into my progress' }).click()
  await page.getByRole('button', { name: 'Undo the import' }).waitFor()
  expect(true, 'after an import, "Undo the import" is offered')
  let asked = ''
  page.once('dialog', async (d) => {
    asked = d.message()
    await d.dismiss()
  })
  await page.getByRole('button', { name: 'Undo the import' }).click()
  await page.waitForTimeout(200)
  expect(/Undo the import at/.test(asked), `it asks first: "${asked}"`)
  expect((await saved(page)).attempts.length === 1, 'saying no keeps the imported answer')
  // answer something new: the offer lapses
  const other = bank.questions.find((x) => x.paper === 'gs' && x.year === 2019 && scorable(x))
  await page.evaluate((id) => localStorage.setItem('pyq-session', JSON.stringify({ kind: 'practice', title: 'Check', ids: [id], index: 0, answered: {}, back: '/' })), other.id)
  await page.goto(URL_ + '#/practice')
  await page.waitForSelector('.q-card')
  await page.keyboard.press(other.answer)
  await page.locator('.conf-sure').click()
  await page.waitForSelector('.answer-panel')
  await page.goto(URL_ + '#/me')
  await page.waitForSelector('h1')
  await page.waitForTimeout(300)
  expect((await page.getByRole('button', { name: 'Undo the import' }).count()) === 0, 'after a new answer, Undo is no longer offered')
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log("• when revision is behind, Today's set says so and slows new questions")
  const { ctx, page, errs } = await fresh()
  const old = bank.questions.filter((q) => q.paper === 'gs' && q.year <= 2020 && scorable(q)).slice(0, 90).map((q) => q.id)
  await page.evaluate((ids) => {
    const q = {}
    for (const id of ids) q[id] = { srs: { box: 0, due: 0 }, u: 1 }
    const attempts = ids.map((qid, i) => ({ qid, t: 1000 + i, choice: 'a', correct: false, confidence: 'fair', mode: 'practice' }))
    localStorage.setItem('pyq-progress-v1', JSON.stringify({ version: 1, attempts, q, mocks: [], savedAt: Date.now() }))
  }, old)
  await page.reload()
  await page.waitForSelector('.mission')
  const steps = await page.locator('.mission-steps .step-n').allInnerTexts()
  expect(JSON.stringify(steps) === '["18","2"]', `18 revision and 2 new questions (got ${steps})`)
  // "about 6 days behind" read as a promise and rarely came true: Today now says how many wait and where that is heading
  // the outlook waits under "Why this plan?" (closed), so read the card's words, not what is drawn
  const note = ((await page.locator('.mission').textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ')
  expect(/Revision first: 90 questions are waiting/.test(note) && /(will not catch up|back on schedule|only just keeping pace)/.test(note), `the set says how far behind revision is: "${note}"`)
  await page.screenshot({ path: path.join(OUT, 'behind.png'), fullPage: true })
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• practice from a subject page leaves the papers kept for mocks alone')
  const { ctx, page, errs } = await fresh()
  const reservedYears = [...new Set(bank.questions.map((q) => q.year))].sort((a, b) => b - a).slice(0, 3)
  await page.goto(URL_ + '#/subject/economy')
  await page.waitForSelector('.topic-card')
  await page.getByRole('button', { name: /^All untried/ }).click()
  await page.waitForSelector('.q-card')
  let ids = (await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-session')))).ids
  expect(ids.length > 50 && !ids.some((id) => reservedYears.includes(Number(id.slice(0, 4)))), `"All untried" has ${ids.length} questions, none from ${reservedYears.join('/')}`)
  await page.goto(URL_ + '#/subject/economy')
  await page.waitForSelector('.topic-card')
  expect(/kept for mocks/.test(await page.locator('.subject-hero').innerText()), 'the page says how many are kept for mocks')
  await page.locator('.topic-card').first().getByRole('button', { name: /^Practise/ }).click()
  await page.waitForSelector('.q-card')
  ids = (await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-session')))).ids
  expect(!ids.some((id) => reservedYears.includes(Number(id.slice(0, 4)))), `topic practice has none from the kept papers (${ids.length} questions)`)
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• content: pair headings in the drill, zoomable passages, 2026 dispute notes')
  const { ctx, page, errs } = await fresh()
  // answer the Kurd/Madhesi/Rohingya pairs question two days ago, and miss its first pair in the drill
  await page.evaluate(() => {
    const t = Date.now() - 2 * 86400000
    localStorage.setItem(
      'pyq-progress-v1',
      JSON.stringify({
        version: 1,
        attempts: [{ qid: '2016-gs-019', t, choice: 'a', correct: false, confidence: 'fair', mode: 'practice' }],
        q: {},
        mocks: [],
        savedAt: Date.now(),
        drill: { '2016-gs-019#1': { r: 0, w: 1, t, ok: false } },
      }),
    )
  })
  await page.goto(URL_ + '#/drill?subject=current-ir')
  await page.reload()
  await page.waitForSelector('.drill-card')
  const card = await page.locator('.drill-card').innerText()
  expect(/Kurd – Bangladesh/.test(card) && /Community sometimes mentioned in the news → In the affairs of/.test(card), 'a pair card shows the table headings')
  // an image passage opens full size
  const id = '2016-csat-001'
  await page.evaluate((id) => localStorage.setItem('pyq-session', JSON.stringify({ kind: 'practice', title: 'Check', ids: [id], index: 0, answered: {}, back: '/' })), id)
  await page.goto(URL_ + '#/practice')
  await page.waitForSelector('.passage')
  const link = page.locator('.passage a.figure-link').first()
  expect((await link.count()) === 1 && /figures\/2016-csat-p01/.test((await link.getAttribute('href')) ?? ''), 'the passage image links to its full-size file')
  expect(/as printed in the question paper/.test((await page.locator('.passage img').first().getAttribute('alt')) ?? ''), 'the image says what it is')
  expect(await page.locator('.passage-image-note').isVisible(), 'a note says it can be opened full size')
  // the 2026 notes say when they were last checked
  await page.evaluate(() => localStorage.setItem('pyq-session', JSON.stringify({ kind: 'review', title: 'Check', ids: ['2026-gs-010'], index: 0, answered: {}, back: '/' })))
  await page.reload()
  await page.waitForSelector('.answer-panel')
  const panel = await page.locator('.answer-panel').innerText()
  expect(/27 challenged/.test(panel) && /21 Nov 2026/.test(panel), '2026 GS Q10 mentions the wider challenge and the date checked')
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

await browser.close()
console.log(failed ? `\n${failed} check(s) failed` : '\nall fix checks passed')
process.exit(failed ? 1 : 0)
