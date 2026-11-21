// End-to-end walk through the app's main flows in a real browser (the system's Chrome).
// Usage: node scripts/smoke.mjs [baseUrl] [outDir]      (needs `npm run dev` or `npm run preview` running)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.argv[2] ?? 'http://localhost:5173/'
const OUT = process.argv[3] ?? 'smoke-shots'
fs.mkdirSync(OUT, { recursive: true })

const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8'))
const byId = new Map(bank.questions.map((q) => [q.id, q]))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const errors = []
const log = (...a) => console.log('•', ...a)
const expect = (cond, msg) => {
  if (!cond) {
    errors.push('FAILED: ' + msg)
    console.log('  ✗', msg)
  } else console.log('  ✓', msg)
}

async function newPage(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true, ...opts })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  // the walk-through starts sets one after another: answer "yes, leave the half-done set"
  // (other confirmations are answered by the step that triggers them)
  page.on('dialog', (d) => {
    if (/^Leave /.test(d.message())) void d.accept()
  })
  page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()))
  return { ctx, page }
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') })
const session = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pyq-session')))
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

/** Answer the question on screen. right=true picks the keyed answer, false picks another option. */
async function answer(page, right, confidence = 'sure') {
  const s = await session(page)
  const q = byId.get(s.ids[s.index])
  const letter = right ? q.answer : 'abcd'.split('').find((c) => c !== q.answer && !(q.alsoAccepted ?? []).includes(c))
  await page.locator('.option').nth('abcd'.indexOf(letter)).click()
  await page.locator('.conf-' + confidence).click()
  await page.waitForSelector('.answer-panel')
}

// ---------- phone ----------
{
  const { ctx, page } = await newPage({ width: 390, height: 844 })
  await page.goto(BASE)
  await page.waitForSelector('.mission')
  await shot(page, '01-today-phone')
  expect(await noOverflow(page), 'Today has no sideways scroll on a phone')

  log("today's set")
  await page.getByRole('button', { name: "Start today's set" }).click()
  await page.waitForSelector('.q-card')
  const s0 = await session(page)
  expect(s0.ids.length >= 5 && s0.title === "Today's set", `today's set opens with ${s0.ids.length} questions`)
  await shot(page, '02-question-phone')
  await answer(page, false, 'sure')
  expect((await page.locator('.verdict').first().innerText()).startsWith('Wrong'), 'a wrong answer is marked wrong')
  await shot(page, '03-wrong-phone')
  await page.getByRole('button', { name: /Next/ }).click()
  await answer(page, true, 'guess')
  expect((await page.locator('.verdict').first().innerText()) === 'Correct', 'a right answer is marked correct')
  await page.getByRole('button', { name: /Next/ }).click()
  await answer(page, true, 'sure')
  await page.getByRole('button', { name: /Next/ }).click()
  await answer(page, true, 'fair')
  expect(await page.locator('.run-pill').isVisible(), 'the in-a-row pill appears after consecutive right answers')
  expect(await noOverflow(page), 'practice has no sideways scroll on a phone')

  // original scan
  await page.getByRole('button', { name: 'View original page' }).click()
  await page.waitForSelector('.modal-page img')
  await page.waitForFunction(() => document.querySelector('.modal-page img')?.complete)
  expect(await page.locator('.modal-page img').evaluate((img) => img.naturalWidth > 0), 'original page scan loads')
  await page.getByRole('button', { name: 'Close' }).click()

  // recall mode hides the options until asked
  await page.getByRole('button', { name: /Next/ }).click()
  await page.getByRole('button', { name: /^Recall/ }).click()
  expect((await page.locator('.option').count()) === 0 && (await page.locator('.recall-gate').isVisible()), 'recall mode hides the options')
  await page.getByRole('button', { name: 'Show options' }).click()
  expect((await page.locator('.option').count()) === 4, 'options appear when asked for')
  await page.getByRole('button', { name: /^Recall/ }).click()

  // close the tab and come back: progress and the open set both survive
  await page.goto(BASE + '#/')
  await page.reload()
  await page.waitForSelector('.mission')
  const today = await page.locator('.goal .ring-inner strong').innerText()
  expect(today === '4', `after a reload, "answered today" shows 4 (got ${today})`)
  expect(await page.locator('.continue').isVisible(), 'Continue where you stopped is offered after a reload')
  await page.locator('.continue').click()
  await page.waitForSelector('.q-card')
  expect((await session(page)).index === 4, 'Continue reopens the set at the same question')

  // subject page and a topic practice
  log('subject page')
  await page.goto(BASE + '#/subject/polity')
  await page.waitForSelector('.topic-card')
  expect(await noOverflow(page), 'subject page has no sideways scroll on a phone')
  await shot(page, '04-subject-phone')
  await page.locator('.topic-card').first().getByRole('button', { name: /Practise/ }).click()
  await page.waitForSelector('.q-card')
  expect((await session(page)).title.startsWith('Polity'), 'a topic opens as its own practice set')

  // bank filter and search
  log('bank')
  await page.goto(BASE + '#/bank?year=2024')
  await page.waitForSelector('.q-row')
  expect((await page.locator('.result-bar strong').innerText()) === '100', '2024 GS filter shows 100 questions')
  await page.fill('input[type=search]', 'cocoa')
  await page.waitForTimeout(500)
  expect(Number(await page.locator('.result-bar strong').innerText()) >= 1, 'text search finds questions')

  for (const h of ['/mock', '/revision', '/trends', '/me']) {
    await page.goto(BASE + '#' + h)
    await page.waitForTimeout(500)
    expect(await noOverflow(page), `${h} has no sideways scroll on a phone`)
  }
  await ctx.close()
}

// ---------- laptop ----------
{
  const { ctx, page } = await newPage({ width: 1366, height: 860 })
  await page.goto(BASE + '#/trends')
  await page.waitForSelector('table.heat')
  await shot(page, '05-trends-laptop')

  // mock: rules screen first, then answer a few, reload, submit
  log('mock')
  await page.goto(BASE + '#/mock')
  await page.waitForSelector('.mock-card')
  await page.locator('.mock-card').filter({ hasText: '2024' }).getByRole('button', { name: 'Sit this paper' }).click()
  await page.waitForSelector('.rules')
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-progress-v1') ?? '{}').mocks ?? [])).length === 0, 'no timer starts until the rules are accepted')
  await page.getByRole('button', { name: 'Start the 2-hour timer' }).click()
  await page.waitForSelector('.mock-run .q-card')
  const paper = bank.questions.filter((q) => q.year === 2024 && q.paper === 'gs').sort((a, b) => a.number - b.number)
  // first five questions: three right, two wrong
  for (let i = 0; i < 5; i++) {
    const q = paper[i]
    const key = i < 3 ? q.answer : 'abcd'.split('').find((c) => c !== q.answer)
    await page.keyboard.press(key)
    if (i === 2) await page.getByRole('button', { name: 'Mark for review' }).click()
    await page.keyboard.press('ArrowRight')
  }
  await shot(page, '06-mock-running-laptop')
  expect((await page.locator('.palette .palette-grid .pal.is-answered').count()) === 5, 'palette shows 5 answered')
  await page.waitForTimeout(400)
  await page.reload()
  await page.waitForSelector('.mock-run .q-card')
  expect((await page.locator('.palette .palette-grid .pal.is-answered').count()) === 5, 'answers survive a reload mid-mock')
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByRole('button', { name: 'Submit and see score' }).click()
  await page.waitForSelector('.result-hero')
  await shot(page, '07-mock-result-laptop')
  const score = await page.locator('.hero-number').innerText()
  expect(score === '4.67', `mock score is 3 × 2 − 2 × 2/3 = 4.67 (got ${score})`)
  expect((await page.locator('.result-hero').innerText()).includes('87.98'), 'the result is compared with the 2024 cut-off of 87.98')

  // export, reset, import
  log('backup')
  await page.goto(BASE + '#/me')
  await page.waitForSelector('.calendar')
  await page.locator('input[type=date]').fill('2027-05-23')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export progress' }).click()])
  const file = path.join(OUT, 'backup.json')
  await download.saveAs(file)
  const backup = JSON.parse(fs.readFileSync(file, 'utf8'))
  expect(backup.attempts.length === 5 && backup.mocks.length === 1, `export holds ${backup.attempts.length} answers and 1 mock`)
  expect(backup.settings?.examDate === '2027-05-23', 'export carries the exam date setting')
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Delete all my progress' }).click()
  await page.waitForTimeout(300)
  await page.locator('input[type=file]').setInputFiles(file)
  await page.waitForSelector('.import-choice')
  await page.getByRole('button', { name: 'Replace my progress with it' }).click()
  await page.waitForSelector('[role=status]')
  const msg = await page.locator('[role=status]').innerText()
  expect(msg.startsWith('Replaced') && (await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-progress-v1')).attempts.length)) === 5, `import restores the 5 answers: "${msg}"`)

  // revision: the two wrong answers are queued, and fall due tomorrow
  log('revision')
  await page.goto(BASE + '#/revision')
  await page.waitForSelector('.due-card')
  const queued = await page.locator('.stat').first().locator('.stat-value').innerText()
  expect(queued === '2', `the two wrong mock answers are in the revision queue (got ${queued})`)
  await ctx.close()

  const { ctx: ctx2, page: p2 } = await newPage({ width: 1366, height: 860 })
  await p2.goto(BASE + '#/me')
  await p2.waitForSelector('.calendar')
  await p2.locator('input[type=file]').setInputFiles(file)
  await p2.waitForSelector('.import-choice')
  await p2.getByRole('button', { name: 'Merge into my progress' }).click()
  await p2.waitForSelector('[role=status]')
  await p2.clock.install({ time: Date.now() + 2 * 86_400_000 })
  await p2.goto(BASE + '#/revision')
  await p2.reload()
  await p2.waitForSelector('.due-card')
  const due = await p2.locator('.hero-number').innerText()
  expect(due === '2', `two days later both are due (got ${due})`)
  await p2.getByRole('button', { name: 'Start revision' }).click()
  await p2.waitForSelector('.q-card')
  await shot(p2, '08-revision-laptop')
  await ctx2.close()
}

// ---------- dark theme, CSAT passage ----------
{
  const { ctx, page } = await newPage({ width: 390, height: 844 }, { colorScheme: 'dark' })
  await page.goto(BASE + '#/bank?paper=csat&year=2024')
  await page.waitForSelector('.q-row')
  await page.locator('.q-row').first().click()
  await page.waitForSelector('.passage')
  await shot(page, '09-csat-passage-dark-phone')
  await ctx.close()
}

await browser.close()
console.log(errors.length ? `\n${errors.length} problem(s):\n` + errors.join('\n') : '\nAll checks passed, no page errors.')
process.exit(errors.length ? 1 : 0)
