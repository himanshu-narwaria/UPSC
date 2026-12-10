// Browser checks for the "local data safety" fixes of the third review (December 2026, stream "data"):
// Undo after an import or reset, mocks that run out of time away from their page, tabs saving at the same
// moment, a browser with no IndexedDB, storage that is full, and impossible revision dates.
// Usage: node scripts/r3-data-check.mjs [A,B,C,D,E,F]      (run `npm run build` first)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const only = (process.argv[2] ?? 'A,B,C,D,E,F').split(',')
const URL_ = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const OUT = path.join(process.cwd(), 'pipeline', 'work', 'tmp', 'r3-data-check')
fs.mkdirSync(OUT, { recursive: true })
const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8'))
const byId = new Map(bank.questions.map((q) => [q.id, q]))
const DAY = 86_400_000
const HOUR = 3_600_000
const PHONE = { width: 390, height: 844 }
const LAPTOP = { width: 1280, height: 860 }
const T0 = Date.UTC(2026, 11, 5, 4, 30) // 10:00 IST, 5 December 2026
// the page carries a 4 MB question bank: on a busy machine a load can take far longer than usual
const NAV_TIMEOUT = 120_000

const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}
const saved = (page, key = 'pyq-progress-v1') => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key)

/** A little real-looking progress in both stores, dated before `now`. */
function seed(now) {
  const gs = bank.questions.filter((q) => q.paper === 'gs' && q.year === 2017 && q.answer).slice(0, 30)
  const attempts = gs.map((q, i) => ({ qid: q.id, t: now - 3 * DAY + i * 60_000, choice: i % 3 ? q.answer : 'abcd'.replace(q.answer, '')[0], correct: i % 3 !== 0, confidence: 'sure', mode: 'practice' }))
  const q = {}
  const today = Math.floor(now / DAY)
  for (const a of attempts) if (!a.correct) q[a.qid] = { srs: { box: 0, due: today - 2 }, u: a.t }
  const progress = { version: 1, attempts, q, mocks: [], savedAt: now - 60_000, settings: { dailyGoal: 20 } }
  const oatt = ['op-seed-1', 'op-seed-2', 'op-seed-3'].map((qid, i) => ({ qid, t: now - 2 * DAY + i * 1000, choice: 'a', correct: true, confidence: 'sure' }))
  const options = { version: 1, attempts: oatt, q: Object.fromEntries(oatt.map((a) => [a.qid, { u: a.t }])), settings: {}, savedAt: now - 60_000 }
  return { progress, options }
}

/** A fresh browser profile. `data` is written to storage once, before the app first loads. */
async function open({ viewport = PHONE, data = null, time = null, init = null } = {}) {
  const ctx = await browser.newContext({ viewport, timezoneId: 'Asia/Kolkata', acceptDownloads: true })
  ctx.setDefaultNavigationTimeout(NAV_TIMEOUT)
  await ctx.addInitScript(
    ([d]) => {
      try {
        if (localStorage.getItem('r3-seeded')) return
        localStorage.setItem('r3-seeded', '1')
        localStorage.setItem('pyq-welcome', 'done')
        if (d) {
          localStorage.setItem('pyq-progress-v1', JSON.stringify(d.progress))
          localStorage.setItem('pyq-options-v1', JSON.stringify(d.options))
        }
      } catch {
        /* about:blank has no storage */
      }
    },
    [data],
  )
  if (init) await ctx.addInitScript(init)
  const page = await ctx.newPage()
  if (time !== null) await page.clock.install({ time })
  const errs = []
  const dialogs = []
  page.on('pageerror', (e) => errs.push(e.message))
  page.on('dialog', (d) => {
    dialogs.push(d.message())
    void d.accept()
  })
  return { ctx, page, errs, dialogs }
}
const noErrors = (errs) => expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ').slice(0, 300) : 'no page errors')

async function goMe(page) {
  await page.goto(URL_ + '#/me')
  await page.waitForSelector('.calendar')
}
async function undoOffered(page) {
  await goMe(page)
  await page.waitForTimeout(500)
  return (await page.getByRole('button', { name: /Undo the (import|reset)/ }).count()) > 0
}
async function resetAll(page) {
  await goMe(page)
  await page.getByRole('button', { name: /Delete all my progress/ }).click()
  await page.waitForFunction(() => /All progress deleted/.test(document.querySelector('main')?.textContent ?? ''))
}
async function importFile(page, file, how) {
  await goMe(page)
  await page.locator('input[type=file]').setInputFiles(file)
  await page.waitForSelector('.import-choice')
  await page.getByRole('button', { name: how === 'replace' ? 'Replace my progress with it' : 'Merge into my progress' }).click()
  await page.waitForFunction(() => /Merged:|Replaced with the file/.test(document.querySelector('main')?.textContent ?? ''))
}
/** Answer `n` questions of the practice set that is open, each correctly. */
async function answerN(page, n) {
  for (let i = 0; i < n; i++) {
    await page.waitForSelector('.q-card')
    const show = page.getByRole('button', { name: /^Show options/ })
    if (await show.count()) await show.click()
    const s = await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-session')))
    const q = byId.get(s.ids[s.index])
    await page.locator('.option').nth(q?.answer ? 'abcd'.indexOf(q.answer) : 0).click()
    await page.locator('.conf-sure').click()
    await page.waitForSelector('.answer-panel')
    await page.getByRole('button', { name: /Next|Finish/ }).click()
  }
}
/** Answer `n` From the options questions through its own screens. False if that practice could not be started. */
async function answerOptions(page, n) {
  await page.goto(URL_ + '#/options')
  await page.waitForSelector('main h1')
  const start = page.getByRole('button', { name: /Start|Continue|Practise|questions/i }).first()
  if (!(await start.count()) || (await start.isDisabled())) return false
  await start.click()
  if (!(await page.waitForSelector('.options-card .option', { timeout: 5000 }).then(() => true, () => false))) return false
  for (let i = 0; i < n; i++) {
    await page.waitForSelector('.options-card .option')
    await page.locator('.options-card .option').nth(i % 4).click()
    await page.locator('.conf-fair').click()
    await page.waitForSelector('.answer-panel .verdict')
    await page.getByRole('button', { name: /Next|Finish/ }).click()
  }
  return true
}

// ---------------------------------------------------------------------------------------------------
if (only.includes('A')) {
  console.log('A. Undo after an import or reset never throws away later work')
  {
    console.log('• reset, then four From the options answers')
    const { ctx, page, errs, dialogs } = await open({ data: seed(Date.now()) })
    await resetAll(page)
    expect(/undo this/i.test(dialogs[0] ?? '') && /nothing new/.test(dialogs[0] ?? ''), 'the question before deleting says Undo lasts only while nothing new is done')
    expect(await undoOffered(page), 'Undo is on offer straight after the reset')
    await page.locator('main [role=status]').first().scrollIntoViewIfNeeded()
    await page.screenshot({ path: path.join(OUT, 'me-after-reset.png') })
    let viaScreens = await answerOptions(page, 4)
    if (!viaScreens) {
      // From the options could not be practised here (it may be locked until a mock is sat): save the four
      // answers the way a second tab would have
      await page.evaluate(() => {
        const p = JSON.parse(localStorage.getItem('pyq-options-v1'))
        const t = Date.now()
        for (let i = 0; i < 4; i++) p.attempts.push({ qid: 'op-new-' + i, t: t + i, choice: 'a', correct: true, confidence: 'fair' })
        p.savedAt = t + 10
        localStorage.setItem('pyq-options-v1', JSON.stringify(p))
      })
    }
    console.log(`    (the four answers were given ${viaScreens ? 'on the From the options screens' : 'as another tab would save them'})`)
    expect(!(await undoOffered(page)), 'Undo is no longer offered')
    expect((await saved(page, 'pyq-options-v1')).attempts.length === 4, 'the four answers are still there')
    noErrors(errs)
    await ctx.close()
  }
  {
    console.log('• reset, then only a bookmark (no answer)')
    const { ctx, page, errs } = await open({ data: seed(Date.now()) })
    await resetAll(page)
    await page.goto(URL_ + '#/')
    await page.waitForSelector('.mission')
    await page.getByRole('button', { name: "Start today's set" }).click()
    await page.waitForSelector('.q-card')
    await page.getByRole('button', { name: 'Bookmark', exact: true }).first().click()
    await page.waitForTimeout(200)
    const marked = Object.values((await saved(page)).q).filter((s) => s.bookmarked).length
    expect(marked === 1, 'a question was bookmarked')
    expect(!(await undoOffered(page)), 'Undo is no longer offered')
    expect(Object.values((await saved(page)).q).filter((s) => s.bookmarked).length === 1, 'the bookmark is still there')
    noErrors(errs)
    await ctx.close()
  }
  {
    console.log('• replace-import, then a note, a drill judgement and a started mock saved by another tab')
    const now = Date.now()
    const { ctx, page, errs } = await open({ data: seed(now) })
    const file = path.join(OUT, 'small-backup.json')
    const small = seed(now - 20 * DAY)
    fs.writeFileSync(file, JSON.stringify({ ...small.progress, attempts: small.progress.attempts.slice(0, 5), optionPractice: small.options }))
    await importFile(page, file, 'replace')
    expect(await undoOffered(page), 'Undo is on offer straight after the import')
    await page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem('pyq-progress-v1'))
      const t = Date.now()
      p.q['2020-gs-005'] = { note: 'my new note', nu: t, u: t }
      p.drill = { '2020-gs-005#1': { r: 1, w: 0, t, ok: true } }
      p.mocks = [{ id: '2021-gs-x', paperKey: '2021-gs', startedAt: t, durationMs: 7_200_000, answers: { '2021-gs-001': 'a' }, confidence: {}, review: {}, cursor: 1, u: t }]
      p.savedAt = t + 5
      localStorage.setItem('pyq-progress-v1', JSON.stringify(p))
    })
    await page.reload()
    expect(!(await undoOffered(page)), 'Undo is no longer offered')
    const p = await saved(page)
    expect(p.q['2020-gs-005']?.note === 'my new note' && Object.keys(p.drill ?? {}).length === 1 && p.mocks.length === 1, 'the note, the judgement and the mock are still there')
    noErrors(errs)
    await ctx.close()
  }
  {
    console.log('• merge-import, nothing done since: Undo puts everything back, also after a reload; a changed setting is kept')
    const now = Date.now()
    const data = seed(now)
    const { ctx, page, errs, dialogs } = await open({ data })
    const file = path.join(OUT, 'other-backup.json')
    const other = seed(now - 20 * DAY)
    other.options.attempts = other.options.attempts.map((a) => ({ ...a, qid: a.qid + '-b' }))
    fs.writeFileSync(file, JSON.stringify({ ...other.progress, optionPractice: other.options }))
    await importFile(page, file, 'merge')
    expect((await saved(page)).attempts.length === 60 && (await saved(page, 'pyq-options-v1')).attempts.length === 6, 'the import brought in 30 answers and 3 From the options answers')
    await page.reload()
    await page.waitForSelector('.calendar')
    // a setting changed after the import must not cost the Undo, nor be lost by it
    await page.locator('input[type=date]').first().fill('2027-05-23')
    await page.waitForTimeout(300)
    expect(await undoOffered(page), 'Undo is still on offer after a reload and a changed setting')
    await page.getByRole('button', { name: 'Undo the import' }).click()
    await page.waitForFunction(() => /Undone:/.test(document.querySelector('main')?.textContent ?? ''))
    expect(/exactly/.test(dialogs.at(-1) ?? ''), `the question asked: "${(dialogs.at(-1) ?? '').slice(0, 90)}…"`)
    const p = await saved(page)
    const o = await saved(page, 'pyq-options-v1')
    const same = JSON.stringify(p.attempts) === JSON.stringify(data.progress.attempts) && JSON.stringify(p.q) === JSON.stringify(data.progress.q)
    expect(same && p.mocks.length === 0, 'answers and question records are exactly as before the import')
    expect(JSON.stringify(o.attempts) === JSON.stringify(data.options.attempts), 'so are the From the options answers')
    expect(p.settings.examDate === '2027-05-23', 'the exam date set after the import is kept')
    noErrors(errs)
    await ctx.close()
  }
  {
    console.log('• reset, the device clock is then set back an hour, three answers')
    const { ctx, page, errs } = await open({ data: seed(T0), time: T0 })
    await resetAll(page)
    await page.clock.setSystemTime(T0 - HOUR)
    await page.goto(URL_ + '#/')
    await page.waitForSelector('.mission')
    await page.getByRole('button', { name: "Start today's set" }).click()
    await answerN(page, 3)
    expect(!(await undoOffered(page)), 'Undo is no longer offered')
    expect((await saved(page)).attempts.length === 3, 'the three answers are still there')
    noErrors(errs)
    await ctx.close()
  }
}

// ---------------------------------------------------------------------------------------------------
if (only.includes('B')) {
  console.log('B. A mock or timed test that runs out of time away from its page is scored anyway')
  const startFullMock = async (page) => {
    await page.goto(URL_ + '#/mock')
    await page.waitForSelector('main h1')
    await page.getByRole('button', { name: /Sit this paper|Sit again/ }).first().click()
    await page.getByRole('button', { name: 'Start the 2-hour timer' }).click()
    await page.waitForURL(/#\/mock\/[^/]+$/)
    const id = decodeURIComponent(page.url().split('#/mock/')[1])
    for (let i = 0; i < 5; i++) {
      await page.locator('.option').nth(i % 4).click()
      await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(100)
    }
    return id
  }
  const filed = async (page, id) => {
    const p = await saved(page)
    const m = p.mocks.find((x) => x.id === id)
    return { m, logged: p.attempts.filter((a) => a.mockId === id), atEnd: !!m?.submittedAt && m.submittedAt === m.startedAt + m.durationMs }
  }
  {
    console.log('• a full mock: five answers, then the app is closed for three hours')
    const { ctx, page, errs } = await open({ viewport: LAPTOP, time: T0 })
    const id = await startFullMock(page)
    await page.goto('about:blank')
    await page.clock.setSystemTime(T0 + 3 * HOUR)
    await page.goto(URL_ + '#/')
    await page.waitForSelector('.mission')
    const r = await filed(page, id)
    expect(r.atEnd, 'on opening the app (Today, not the mock) it is filed as of the end of its two hours')
    expect(r.logged.length === 5 && r.logged.every((a) => a.t === r.m.submittedAt), `its five answers are in the answer log (${r.logged.length})`)
    await page.goto(URL_ + '#/mock')
    await page.waitForSelector('main h1')
    const text = await page.locator('main').innerText()
    expect(!/in progress and its clock is running/.test(text), 'Mocks no longer says a mock is in progress')
    await page.goto(URL_ + '#/mock/' + encodeURIComponent(id))
    await page.waitForURL(/\/result$/)
    expect(true, 'opening the mock shows its result')
    noErrors(errs)
    await ctx.close()
  }
  {
    console.log('• a full mock left running while the app stays open on Today')
    const { ctx, page, errs } = await open({ viewport: LAPTOP, time: T0 })
    const id = await startFullMock(page)
    await page.goto(URL_ + '#/')
    await page.waitForSelector('.mission')
    await page.clock.runFor(2 * HOUR - 60_000)
    expect(!(await filed(page, id)).m.submittedAt, 'a minute before the end it is still running')
    await page.clock.runFor(60_000 + 5000)
    const r = await filed(page, id)
    expect(r.atEnd && r.logged.length === 5, 'a few seconds after the end it is filed, with its five answers, without touching the app')
    noErrors(errs)
    await ctx.close()
  }
  {
    console.log('• a timed test: answers, then the app is closed for two days')
    const { ctx, page, errs } = await open({ viewport: LAPTOP, data: seed(T0), time: T0 })
    await page.goto(URL_ + '#/mock')
    await page.waitForSelector('main h1')
    await page.getByRole('button', { name: 'Start', exact: true }).first().click()
    await page.getByRole('button', { name: 'Start the clock' }).click()
    await page.waitForURL(/#\/mock\/[^/]+$/)
    const id = decodeURIComponent(page.url().split('#/mock/')[1])
    for (let i = 0; i < 6; i++) {
      await page.locator('.option').nth(i % 4).click()
      await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(100)
    }
    const before = (await saved(page)).attempts.length
    await page.goto('about:blank')
    await page.clock.setSystemTime(T0 + 2 * DAY)
    await page.goto(URL_ + '#/revision')
    await page.waitForSelector('main h1')
    const r = await filed(page, id)
    expect(r.atEnd && r.logged.length === 6, `opening the app on Revise files the test with its six answers (${r.logged.length})`)
    expect((await saved(page)).attempts.length === before + 6, 'the answers count in the figures')
    noErrors(errs)
    await ctx.close()
  }
}

// ---------------------------------------------------------------------------------------------------
if (only.includes('C')) {
  console.log('C. Tabs answering at the same moment lose nothing')
  const TABS = 3
  const ROUNDS = 8
  // [milliseconds between the tabs' clicks, whether all tabs work through the same set (Today's)]
  for (const [stagger, sameSet] of [[0, false], [15, false], [0, true]]) {
    const ctx = await browser.newContext({ viewport: LAPTOP })
    ctx.setDefaultNavigationTimeout(NAV_TIMEOUT)
    await ctx.addInitScript(() => {
      localStorage.setItem('pyq-welcome', 'done')
      // every answer this tab ever saves, so that none can go missing unnoticed
      window.__everSaved = new Set()
      const orig = Storage.prototype.setItem
      Storage.prototype.setItem = function (k, v) {
        if (k === 'pyq-progress-v1') {
          try {
            for (const a of JSON.parse(v).attempts) window.__everSaved.add(`${a.qid}|${a.t}|${a.mode}`)
          } catch {}
        }
        return orig.call(this, k, v)
      }
    })
    const subjects = ['polity', 'economy', 'geography']
    const tabs = []
    const errs = []
    for (let i = 0; i < TABS; i++) {
      const p = await ctx.newPage()
      p.on('pageerror', (e) => errs.push(e.message))
      if (sameSet) {
        await p.goto(URL_ + '#/')
        await p.waitForSelector('.mission')
        await p.getByRole('button', { name: /Start today's set|Continue/ }).first().click()
      } else {
        // each tab practises a different subject, so they never share a question
        await p.goto(URL_ + '#/subject/' + subjects[i])
        await p.waitForSelector('main h1')
        await p.getByRole('button', { name: /^Practise|All untried/ }).first().click()
      }
      await p.waitForSelector('.q-card')
      tabs.push(p)
    }
    const answerOne = async (page) => {
      for (let tries = 0; tries < 8; tries++) {
        const show = page.getByRole('button', { name: /^Show options/ })
        if (await show.count()) await show.click({ force: true }).catch(() => {})
        // on a tall question the first option can sit under the docked options panel's header, where a click at its
        // position lands on the header: send the click to the option itself
        await page.locator('.option').first().dispatchEvent('click', {}, { timeout: 2000 }).catch(() => {})
        await page.locator('.conf-fair').click({ force: true, timeout: 1000 }).catch(() => {})
        if (await page.waitForSelector('.answer-panel', { timeout: 1500 }).then(() => true, () => false)) {
          await page.getByRole('button', { name: /Next|Finish/ }).click({ force: true })
          return true
        }
      }
      return false
    }
    let given = 0
    for (let r = 0; r < ROUNDS; r++) {
      const res = await Promise.all(
        tabs.map(async (t, i) => {
          if (stagger) await t.waitForTimeout(i * stagger)
          return answerOne(t)
        }),
      )
      given += res.filter(Boolean).length
    }
    await tabs[0].waitForTimeout(1500)
    const inStorage = (await saved(tabs[0])).attempts.length
    const inTabs = await Promise.all(tabs.map((t) => t.locator('body').evaluate(() => JSON.parse(localStorage.getItem('pyq-progress-v1')).attempts.length)))
    const everSaved = new Set((await Promise.all(tabs.map((t) => t.evaluate(() => [...window.__everSaved])))).flat())
    for (const t of tabs) await t.close()
    const check = await ctx.newPage()
    await check.goto(URL_ + '#/me')
    await check.waitForSelector('.calendar')
    await check.waitForTimeout(800)
    const final = await saved(check)
    const after = final.attempts.length
    const have = new Set(final.attempts.map((a) => `${a.qid}|${a.t}|${a.mode}`))
    const missing = [...everSaved].filter((k) => !have.has(k))
    console.log(`• ${TABS} tabs x ${ROUNDS} rounds, ${stagger} ms apart${sameSet ? ', all on the same set' : ', each on its own subject'}`)
    if (sameSet) {
      // tabs on one set share its place, so a click can land on a question another tab has just answered:
      // the number of answers is not known in advance, only that none ever saved may be missing
      expect(everSaved.size >= ROUNDS, `${everSaved.size} answers were saved by one tab or another`)
    } else {
      expect(given === TABS * ROUNDS && everSaved.size === given, `${given} answers given`)
      expect(inStorage === given && inTabs.every((n) => n === given), `all of them in storage, as every tab sees it, while the tabs are open (${inStorage})`)
    }
    expect(missing.length === 0 && after === everSaved.size, `every answer any tab ever saved is there after closing the tabs and opening the app again (${after} of ${everSaved.size})`)
    noErrors(errs)
    await ctx.close()
  }
}

// ---------------------------------------------------------------------------------------------------
if (only.includes('D')) {
  console.log('D. A browser with no IndexedDB')
  const { ctx, page, errs, dialogs } = await open({
    init: () => Object.defineProperty(window, 'indexedDB', { get: () => undefined }),
  })
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  expect(true, 'Today opens')
  await page.getByRole('button', { name: "Start today's set" }).click()
  await answerN(page, 2)
  await page.waitForTimeout(700) // the delayed save to the database is tried, and fails quietly
  await page.goto(URL_ + '#/me')
  await page.waitForSelector('.calendar')
  await page.getByRole('button', { name: /Delete all my progress/ }).click()
  await page.waitForFunction(() => /All progress deleted/.test(document.querySelector('main')?.textContent ?? ''))
  const msg = await page.locator('main').innerText()
  expect(/CANNOT be undone/.test(dialogs[0] ?? ''), 'the question before deleting says it cannot be undone here')
  expect(/cannot be undone/.test(msg) && !/Undo the reset/.test(msg), 'the message after deleting does not promise an Undo, and no Undo button is shown')
  expect((await saved(page)).attempts.length === 0, 'the progress is deleted')
  await page.locator('main [role=status]').first().scrollIntoViewIfNeeded()
  await page.screenshot({ path: path.join(OUT, 'me-reset-no-indexeddb.png') })
  // importing a backup works too
  const file = path.join(OUT, 'small-backup-d.json')
  fs.writeFileSync(file, JSON.stringify(seed(Date.now() - DAY).progress))
  await importFile(page, file, 'merge')
  expect((await saved(page)).attempts.length === 30, 'a backup can still be imported')
  for (const r of ['/options', '/revision', '/mock', '/']) {
    await page.goto(URL_ + '#' + r)
    await page.waitForTimeout(400)
  }
  await page.reload()
  await page.waitForSelector('.mission')
  expect((await saved(page)).attempts.length === 30, 'and is still there after a reload')
  noErrors(errs)
  await ctx.close()
}

// ---------------------------------------------------------------------------------------------------
if (only.includes('E')) {
  console.log('E. Storage that is full')
  const fullLocal = () => {
    const orig = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, v) {
      if (window.__full && String(k).startsWith('pyq-progress')) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
      return orig.call(this, k, v)
    }
  }
  {
    console.log('• localStorage full, the database working')
    const { ctx, page, errs } = await open({ data: seed(Date.now()), init: fullLocal })
    await page.goto(URL_ + '#/')
    await page.waitForSelector('.mission')
    expect((await page.locator('.storage-warning').count()) === 0, 'no warning while saving works')
    await page.evaluate(() => (window.__full = true))
    await page.getByRole('button', { name: /Start today's set|Continue/ }).first().click()
    await answerN(page, 2)
    await page.goto(URL_ + '#/') // (a change of screen, not a reload)
    await page.waitForSelector('.mission')
    const warn = page.locator('.storage-warning')
    expect((await warn.count()) === 1, 'Today shows the warning')
    const text = (await warn.innerText().catch(() => '')).replace(/\s+/g, ' ')
    console.log(`    "${text}"`)
    expect(/still being saved/.test(text) && /backup/.test(text), 'it says the answers are still being saved and asks for a backup')
    await page.screenshot({ path: path.join(OUT, 'today-storage-nearly-full.png') })
    const box = await warn.boundingBox()
    expect(!!box && box.x >= 0 && box.x + box.width <= 390, 'it fits a phone screen')
    const [download] = await Promise.all([page.waitForEvent('download'), warn.getByRole('button', { name: 'Back up now' }).click()])
    const file = JSON.parse(fs.readFileSync(await download.path(), 'utf8'))
    expect(file.attempts.length === 32, `"Back up now" saves a file with every answer, the two new ones too (${file.attempts.length})`)
    await warn.getByRole('button', { name: 'Hide' }).click()
    expect((await page.locator('.storage-warning').count()) === 0, '"Hide" hides it')
    await page.goto(URL_ + '#/me')
    await page.waitForSelector('.calendar')
    await page.goto(URL_ + '#/')
    await page.waitForSelector('.mission')
    expect((await page.locator('.storage-warning').count()) === 0, 'and it stays hidden on coming back to Today')
    await page.waitForTimeout(600)
    await page.reload() // (space has been freed: the page's own setItem is back)
    await page.waitForSelector('.mission')
    expect((await saved(page)).attempts.length === 32, 'after a reload with space again, the two answers are back in the quick store as well')
    noErrors(errs)
    await ctx.close()
  }
  {
    console.log('• localStorage full and no database: nothing can be saved')
    const { ctx, page, errs } = await open({
      data: seed(Date.now()),
      init: () => {
        Object.defineProperty(window, 'indexedDB', { get: () => undefined })
        const orig = Storage.prototype.setItem
        Storage.prototype.setItem = function (k, v) {
          if (window.__full && String(k).startsWith('pyq-progress')) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
          return orig.call(this, k, v)
        }
      },
    })
    await page.goto(URL_ + '#/')
    await page.waitForSelector('.mission')
    await page.evaluate(() => (window.__full = true))
    await page.getByRole('button', { name: /Start today's set|Continue/ }).first().click()
    await answerN(page, 1)
    await page.goto(URL_ + '#/') // (a change of screen, not a reload)
    await page.waitForSelector('.mission')
    const text = (await page.locator('.storage-warning').innerText().catch(() => '')).replace(/\s+/g, ' ')
    console.log(`    "${text}"`)
    expect(/not being saved/.test(text), 'Today says plainly that new answers are not being saved')
    await page.screenshot({ path: path.join(OUT, 'today-storage-not-saving.png') })
    await page.goto(URL_ + '#/me')
    await page.waitForSelector('.calendar')
    expect(/new answers will be lost/.test(await page.locator('main').innerText()), 'Me says the same')
    noErrors(errs)
    await ctx.close()
  }
}

// ---------------------------------------------------------------------------------------------------
if (only.includes('F')) {
  console.log('F. Revision dates that cannot be right')
  {
    console.log('• a backup with an absurd revision date')
    const { ctx, page, errs } = await open({ data: seed(Date.now()) })
    const g = bank.questions.filter((q) => q.paper === 'gs' && q.year === 2016 && q.answer)
    const file = path.join(OUT, 'absurd-dates.json')
    fs.writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        attempts: g.slice(0, 3).map((q, i) => ({ qid: q.id, t: Date.now() - DAY - i, choice: 'a', correct: false, confidence: 'sure', mode: 'practice' })),
        q: { [g[0].id]: { srs: { box: 3, due: 1e12 } }, [g[1].id]: { srs: { box: 0, due: -1e12 } }, [g[2].id]: { srs: { box: 1, due: 1 } } },
        mocks: [],
      }),
    )
    await importFile(page, file, 'merge')
    await page.goto(URL_ + '#/revision')
    await page.waitForSelector('main h1')
    await page.waitForTimeout(300)
    const text = await page.locator('main').innerText()
    expect(!/Invalid Date|NaN/.test(text), 'Revise shows no "Invalid Date"')
    const today = await page.evaluate(() => {
      const d = new Date()
      return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)
    })
    const p = await saved(page)
    expect(g.slice(0, 3).every((q) => p.q[q.id]?.srs?.due === today), 'the three questions are simply due today')
    noErrors(errs)
    await ctx.close()
  }
  {
    console.log('• the device clock a year ahead for a day, then put right')
    const { ctx, page, errs } = await open({ data: seed(T0), time: T0 })
    await page.clock.setSystemTime(T0 + 365 * DAY)
    await page.goto(URL_ + '#/')
    await page.waitForSelector('.mission')
    await page.getByRole('button', { name: /Start today's set|Continue/ }).first().click()
    for (let i = 0; i < 3; i++) {
      await page.waitForSelector('.q-card')
      const show = page.getByRole('button', { name: /^Show options/ })
      if (await show.count()) await show.click()
      const s = await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-session')))
      const q = byId.get(s.ids[s.index])
      await page.locator('.option').nth((('abcd'.indexOf(q.answer) + 1) % 4)).click() // a wrong answer
      await page.locator('.conf-sure').click()
      await page.waitForSelector('.answer-panel')
      await page.getByRole('button', { name: /Next|Finish/ }).click()
    }
    await page.clock.setSystemTime(T0 + DAY)
    await page.goto(URL_ + '#/revision')
    await page.reload()
    await page.waitForSelector('main h1')
    // what the student sees straight after the reload, before anything is saved again
    const rows = (await page.locator('table.data tbody tr').allInnerTexts()).map((r) => r.replace(/\s+/g, ' ').trim())
    expect(rows.length === 1 && rows[0] === 'Tomorrow 3', `Revise lists them as coming tomorrow, and nothing a year out (${rows.join(' / ')})`)
    const day = Math.floor((T0 + DAY + 5.5 * HOUR) / DAY)
    const far = day + 60
    await page.goto(URL_ + '#/me')
    await page.waitForSelector('.calendar')
    await page.locator('input[type=date]').first().fill('2027-05-23') // any change, so the cleaned copy is saved
    await page.waitForTimeout(300)
    const p = await saved(page)
    const late = Object.values(p.q).filter((s) => s.srs && s.srs.due > far).length
    const soon = Object.values(p.q).filter((s) => s.srs && s.srs.due === day + 1).length
    expect(late === 0, `no revision date is left a year out (${late})`)
    expect(soon >= 3, `the wrong answers made under the wrong clock are due tomorrow (${soon})`)
    noErrors(errs)
    await ctx.close()
  }
}

await browser.close()
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed')
process.exit(failed ? 1 : 0)
