// Replays the failures found in the November 2026 review, against the built app opened as a file.
// Usage: node scripts/regress.mjs        (run `npm run build` first)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const URL_ = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const OUT = path.join(process.cwd(), 'pipeline', 'work', 'tmp', 'regress')
fs.mkdirSync(OUT, { recursive: true })
const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8'))
const byId = new Map(bank.questions.map((q) => [q.id, q]))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pyq-progress-v1') ?? '{"attempts":[]}'))
const errorsOf = (page) => {
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  return errs
}

async function answerOne(page) {
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-session')))
  const q = byId.get(s.ids[s.index])
  await page.locator('.option').nth('abcd'.indexOf(q.answer)).click()
  await page.locator('.conf-sure').click()
  await page.waitForSelector('.answer-panel')
  await page.getByRole('button', { name: /Next|Finish/ }).click()
}

// 1. two tabs ------------------------------------------------------------
{
  console.log('• two tabs')
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } })
  const a = await ctx.newPage()
  const b = await ctx.newPage()
  await a.goto(URL_ + '#/')
  await a.waitForSelector('.mission')
  await b.goto(URL_ + '#/me')
  await b.waitForSelector('.calendar')
  // tab A answers three questions while tab B sits open
  await a.getByRole('button', { name: "Start today's set" }).click()
  await a.waitForSelector('.q-card')
  for (let i = 0; i < 3; i++) await answerOne(a)
  // tab B, which loaded before those answers, changes a setting
  await b.locator('select').first().selectOption('30')
  await b.waitForTimeout(300)
  const p = await saved(b)
  expect(p.attempts.length === 3, `after tab B saves a setting, all 3 answers from tab A are still saved (${p.attempts.length})`)
  expect(p.settings?.dailyGoal === 30, 'and tab B’s new goal is saved too')
  await a.reload()
  await a.waitForSelector('.mission, .q-card')
  expect((await saved(a)).attempts.length === 3, 'tab A still has its 3 answers after a reload')
  // tab B shows tab A's answers live, without a reload
  await b.goto(URL_ + '#/')
  await b.waitForSelector('.mission')
  const today = await b.locator('.goal .ring-inner strong').innerText()
  expect(today === '3', `tab B’s Today screen shows the 3 answers made in tab A (${today})`)
  await ctx.close()
}

// 2. malformed backup -----------------------------------------------------
{
  console.log('• damaged backup file')
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } })
  const page = await ctx.newPage()
  const errs = errorsOf(page)
  const file = path.join(OUT, 'bad-backup.json')
  fs.writeFileSync(
    file,
    JSON.stringify({
      version: 1,
      attempts: [{ qid: '2024-gs-001', t: Date.now() - 5000, choice: 'a', correct: true, confidence: 'sure', mode: 'practice' }, null],
      q: { '2024-gs-001': null, '2024-gs-002': { bookmarked: true } },
      mocks: [{ id: '2024-gs-x', paperKey: '2024-gs', startedAt: Date.now() - 9_000_000 }],
    }),
  )
  await page.goto(URL_ + '#/me')
  await page.waitForSelector('.calendar')
  await page.locator('input[type=file]').setInputFiles(file)
  await page.waitForSelector('.import-choice')
  expect((await page.locator('.import-choice').innerText()).includes('damaged records'), 'the import screen says damaged records will be skipped')
  await page.getByRole('button', { name: 'Replace my progress with it' }).click()
  await page.waitForSelector('[role=status]')
  for (const h of ['/me', '/revision', '/mock', '/', '/bank']) {
    await page.goto(URL_ + '#' + h)
    await page.reload()
    await page.waitForTimeout(700)
    const blank = (await page.locator('main').innerText()).trim().length < 20
    expect(!blank, `${h} renders after importing the damaged file`)
  }
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  // undo brings back what was there before
  await page.goto(URL_ + '#/me')
  await page.waitForSelector('.calendar')
  const undoShown = await page
    .getByRole('button', { name: 'Undo the import' })
    .waitFor({ timeout: 3000 })
    .then(() => true)
    .catch(() => false)
  expect(undoShown, 'an Undo button is offered after the import')
  await ctx.close()
}

// 3. merge import ---------------------------------------------------------
{
  console.log('• merge two devices')
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  await page.getByRole('button', { name: "Start today's set" }).click()
  await page.waitForSelector('.q-card')
  await answerOne(page)
  await answerOne(page)
  const phone = path.join(OUT, 'phone-backup.json')
  const t = Date.now() - 86_400_000
  fs.writeFileSync(
    phone,
    JSON.stringify({ version: 1, attempts: [1, 2, 3].map((i) => ({ qid: `2019-gs-00${i}`, t: t + i, choice: 'a', correct: false, confidence: 'guess', mode: 'practice' })), q: {}, mocks: [] }),
  )
  await page.goto(URL_ + '#/me')
  await page.waitForSelector('.calendar')
  await page.locator('input[type=file]').setInputFiles(phone)
  await page.waitForSelector('.import-choice')
  await page.getByRole('button', { name: 'Merge into my progress' }).click()
  await page.waitForSelector('[role=status]')
  expect((await saved(page)).attempts.length === 5, `merge keeps the 2 answers here and adds the 3 from the file (${(await saved(page)).attempts.length})`)
  page.once('dialog', (d) => d.accept()) // Undo now asks first
  await page.getByRole('button', { name: 'Undo the import' }).click()
  await page.waitForTimeout(500)
  expect((await saved(page)).attempts.length === 2, `Undo restores the 2 answers from before the merge (${(await saved(page)).attempts.length})`)
  await ctx.close()
}

// 4. stale practice set ---------------------------------------------------
{
  console.log('• saved set naming removed questions')
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  const errs = errorsOf(page)
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  await page.evaluate(() => {
    localStorage.setItem(
      'pyq-session',
      JSON.stringify({
        kind: 'practice',
        title: 'Old set',
        ids: ['2024-gs-001', 'removed-1', '2024-gs-002', 'removed-2', '2024-gs-003'],
        index: 2,
        answered: { '2024-gs-001': { choice: 'a', confidence: 'sure' }, 'removed-1': { choice: 'b', confidence: 'sure' } },
        back: '/',
      }),
    )
  })
  await page.reload()
  await page.waitForSelector('.continue')
  expect((await page.locator('.continue').innerText()).includes('2 / 3'), 'Continue shows the set without the removed questions (2 / 3)')
  await page.locator('.continue').click()
  await page.waitForSelector('.q-card')
  expect((await page.locator('.q-meta').innerText()).includes('Q2'), 'it reopens on the right question')
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

// 5. keyboard: Enter activates the focused button ---------------------------
{
  console.log('• keyboard')
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } })
  const page = await ctx.newPage()
  await page.goto(URL_ + '#/mock')
  await page.waitForSelector('.mock-card')
  await page.locator('.mock-card').first().getByRole('button', { name: /Sit/ }).click()
  await page.getByRole('button', { name: 'Start the 2-hour timer' }).click()
  await page.waitForSelector('.mock-run .q-card')
  await page.locator('.option').nth(1).focus()
  await page.keyboard.press('Enter')
  expect(await page.locator('.option.is-selected').count() === 1, 'Enter on an option selects it')
  await page.getByRole('button', { name: 'Mark for review' }).focus()
  await page.keyboard.press('Enter')
  expect(await page.getByRole('button', { name: 'Unmark review' }).count() === 1, 'Enter on "Mark for review" marks it')
  expect((await page.locator('.q-meta').innerText()).includes('Question 1'), 'and stays on the same question')
  await page.getByRole('button', { name: 'Submit', exact: true }).focus()
  await page.keyboard.press('Enter')
  expect((await page.getByRole('dialog').count()) === 1, 'Enter on Submit opens the confirmation')
  expect(await page.evaluate(() => !!document.activeElement?.closest('dialog')), 'keyboard focus moves into the confirmation')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  expect((await page.getByRole('dialog').count()) === 0, 'Escape closes it')
  expect(await page.evaluate(() => document.activeElement?.textContent?.trim() === 'Submit'), 'and focus returns to the Submit button')
  await ctx.close()

  const ctx2 = await browser.newContext({ viewport: { width: 1366, height: 860 } })
  const p2 = await ctx2.newPage()
  await p2.goto(URL_ + '#/')
  await p2.waitForSelector('.mission')
  await p2.getByRole('button', { name: "Start today's set" }).click()
  await p2.waitForSelector('.q-card')
  await p2.keyboard.press('a')
  await p2.keyboard.press('1')
  await p2.waitForSelector('.answer-panel')
  const before = await p2.locator('.q-meta').innerText()
  await p2.getByRole('button', { name: 'Add note' }).focus()
  await p2.keyboard.press('Enter')
  await p2.locator('#note').fill('Remember the 1/3 penalty')
  await p2.getByRole('button', { name: 'Save note' }).focus()
  await p2.keyboard.press('Enter')
  await p2.waitForTimeout(300)
  expect((await p2.locator('.q-meta').innerText()) === before, 'Enter on "Save note" saves without skipping to the next question')
  const notes = Object.values((await saved(p2)).q).filter((x) => x.note === 'Remember the 1/3 penalty').length
  expect(notes === 1, 'the note is saved')
  await p2.locator('main').click({ position: { x: 5, y: 5 } })
  await p2.keyboard.press('ArrowRight')
  await p2.waitForTimeout(200)
  expect((await p2.locator('.q-meta').innerText()) !== before, 'the arrow key still moves to the next question')
  await ctx2.close()
}

// 6. notes on official answers -----------------------------------------------
{
  console.log('• notes on official answers')
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  await page.evaluate(() =>
    localStorage.setItem('pyq-session', JSON.stringify({ kind: 'practice', title: 't', ids: ['2017-gs-003'], index: 0, answered: {}, back: '/' })),
  )
  await page.goto(URL_ + '#/practice')
  await page.waitForSelector('.q-card')
  await page.locator('.option').nth(3).click()
  await page.locator('.conf-sure').click()
  await page.waitForSelector('.answer-panel')
  const note = await page.locator('.status-info').innerText().catch(() => '')
  expect(note.includes('About this answer'), 'the note on 2017-gs-003 (an official but debated answer) is shown')
  await page.screenshot({ path: path.join(OUT, 'official-note.png') })
  await ctx.close()
}

// 7. backup reminder --------------------------------------------------------
{
  console.log('• backup reminder')
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  await page.evaluate(() => {
    const now = Date.now()
    const attempts = Array.from({ length: 40 }, (_, i) => ({ qid: `2023-gs-${String(i + 1).padStart(3, '0')}`, t: now - i * 60000, choice: 'a', correct: true, confidence: 'sure', mode: 'practice' }))
    localStorage.setItem('pyq-progress-v1', JSON.stringify({ version: 1, attempts, q: {}, mocks: [], savedAt: now + 5 }))
  })
  await page.reload()
  await page.waitForSelector('.mission')
  expect(await page.locator('.backup-nudge').isVisible(), 'with 40 answers and no backup, Today shows a backup reminder')
  await page.screenshot({ path: path.join(OUT, 'backup-nudge.png') })
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Back up now' }).click()])
  expect(!!dl, 'Back up now downloads a backup')
  await page.waitForTimeout(300)
  expect(!(await page.locator('.backup-nudge').isVisible()), 'and the reminder goes away')
  await ctx.close()
}

await browser.close()
console.log(failed ? `\n${failed} check(s) failed` : '\nAll review fixes hold.')
process.exit(failed ? 1 : 0)
