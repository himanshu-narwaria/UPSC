// Browser checks for the third review's "learning" fixes (the daily plan), on a phone-size screen:
// From the options open for every year (papers kept for a mock marked), option answers counted as seen in the mock, mocks held for
// revision and the catch-up after one, the honest revision outlook, CSAT and the options queue on Today
// and Revise, Today's one next action, and the final weeks.
// Usage: node scripts/r3-learning-check.mjs        (run `npm run build` first)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { iso, threeMonthStudent } from './r3-learning-seed.mjs'

const URL_ = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const OUT = path.join(process.cwd(), 'pipeline', 'work', 'tmp', 'r3-learning', 'check')
fs.mkdirSync(OUT, { recursive: true })
const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8'))
const options = JSON.parse(fs.readFileSync('public/data/options-bank.json', 'utf8')).questions
const scorable = (q) => q.answer && q.answerStatus !== 'dropped' && q.answerStatus !== 'missing'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}
const DAY = 86400000
const PHONE = { width: 390, height: 844 }
const dayNum = (t = Date.now()) => {
  const d = new Date(t)
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY)
}
const today = dayNum()
const wrong = (q) => 'abcd'.split('').find((c) => c !== q.answer && !(q.alsoAccepted ?? []).includes(c))
const text = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim()
// the words of an element including what waits in a closed <details> (Today's "Why this plan?" and "Mocks and pace")
const allText = async (loc) => (await loc.first().textContent().catch(() => '') ?? '').replace(/\s+/g, ' ').trim()

const fresh = async () => {
  const ctx = await browser.newContext({ viewport: PHONE })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  page.on('dialog', (d) => d.accept())
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  return { ctx, page, errs }
}
/** Replace both stores and open a screen (a full load, so nothing of the earlier state is left in memory). */
const open = async (page, route, sel, progress, opt) => {
  // from Today, which saves nothing by itself (a running mock would write over the seed), once any save still pending is through
  await page.goto('about:blank')
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  await page.waitForTimeout(600)
  await page.evaluate(
    ([p, o]) => {
      localStorage.clear()
      localStorage.setItem('pyq-welcome', 'done')
      if (p) localStorage.setItem('pyq-progress-v1', JSON.stringify({ version: 1, attempts: [], q: {}, mocks: [], savedAt: Date.now(), ...p }))
      if (o) localStorage.setItem('pyq-options-v1', JSON.stringify({ version: 1, attempts: [], q: {}, settings: {}, savedAt: Date.now(), ...o }))
      // the second copy of both stores; the delete goes through once this page lets go of the database
      indexedDB.deleteDatabase('keyval-store')
    },
    [progress ?? null, opt ?? null],
  )
  await page.goto('about:blank')
  await page.goto(URL_ + '#' + route)
  await page.waitForSelector(sel)
  await page.waitForTimeout(250)
}
const done = async ({ ctx, errs }) => {
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

const gsOld = bank.questions.filter((q) => q.paper === 'gs' && q.year <= 2022 && scorable(q))
const paperOf = (key) => bank.questions.filter((q) => `${q.year}-${q.paper}` === key)
const sat = (paperKey, daysAgo, extra = {}) => ({
  id: 'm-' + paperKey + '-' + daysAgo,
  paperKey,
  startedAt: Date.now() - daysAgo * DAY - 7200000,
  durationMs: 7200000,
  answers: {},
  confidence: {},
  review: {},
  cursor: 0,
  submittedAt: Date.now() - daysAgo * DAY,
  ...extra,
})
/** 200 old GS questions answered right three weeks ago: ready for a first mock, nothing in revision. */
const practised = gsOld.slice(300, 500).map((q) => ({ qid: q.id, t: Date.now() - 21 * DAY, choice: q.answer, correct: true, confidence: 'sure', mode: 'practice' }))
/** `n` questions answered wrong `daysAgo` days ago and due since the next day. */
const backlog = (n, daysAgo = 3, from = 0) => {
  const qs = gsOld.slice(from, from + n)
  return {
    attempts: qs.map((q) => ({ qid: q.id, t: Date.now() - daysAgo * DAY, choice: wrong(q), correct: false, confidence: 'fair', mode: 'practice' })),
    q: Object.fromEntries(qs.map((q) => [q.id, { srs: { box: 0, due: today - daysAgo + 1 }, u: 1 }])),
  }
}
const optYears = [...new Set(options.map((q) => q.year))].sort()
const startBottom = (page) =>
  page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === "Start today's set")
    return { bottom: b ? Math.round(b.getBoundingClientRect().bottom) : -1, nav: Math.round(document.querySelector('.nav').getBoundingClientRect().top) }
  })

{
  // Every year can be practised (until 6 December 2026 a year was locked until its GS mock was sat). A year whose
  // paper is kept for a mock is marked, and the UPSC question behind each answer stays hidden until that mock.
  console.log('• From the options: a new student can practise every year; years kept for a mock are marked')
  const s = await fresh()
  const { page } = s
  await open(page, '/options', '.options-hero')
  const note = await text(page.locator('.kept-note'))
  expect(/kept for your mocks/.test(note) && /stays\s+hidden until you have sat that paper as a mock/.test(note), `the page says which papers are kept and what that means: "${note.slice(0, 150)}…"`)
  expect((await page.getByRole('button', { name: /^Practise \(\d+ new\)/ }).count()) === optYears.length, `all ${optYears.length} years offer their questions (${optYears.join(', ')})`)
  expect((await page.locator('.kept-chip').count()) >= 1 && (await page.locator('.year-card.is-locked, .lock-chip').count()) === 0, 'years kept for a mock are marked, none locked')
  expect(/2026 GS Paper 1/.test(await text(page.locator('.year-card').first())), 'the newest paper (2026) is listed first')
  await page.screenshot({ path: path.join(OUT, 'options-open.png'), fullPage: true })
  // a saved set of a kept year opens
  const kept = options.filter((q) => q.year === 2026).slice(0, 3).map((q) => q.id)
  await page.evaluate((ids) => localStorage.setItem('pyq-options-session', JSON.stringify({ title: 'Kept year', ids, index: 0, answered: {}, back: '/options' })), kept)
  await page.goto(URL_ + '#/options/practice')
  await page.reload()
  await page.waitForSelector('.empty, .options-card')
  expect((await page.locator('.options-card').count()) === 1, 'a saved set of a kept year opens')
  await page.locator('.options-card .option').first().click()
  await page.locator('.conf-fair').click()
  await page.waitForSelector('.answer-panel .verdict')
  expect((await page.locator('.source-q').count()) === 0 && /stays hidden until you have sat the 2026 GS paper as a mock/.test(await text(page.locator('.source-hidden'))), 'in a kept year the UPSC question behind it stays hidden')
  await page.goto(URL_ + '#/options')
  await page.waitForSelector('.kept-note')
  await page.locator('.kept-note').getByRole('link', { name: 'GS mocks' }).click()
  await page.waitForSelector('.mock-card')
  expect(/#\/mock\?paper=gs/.test(page.url()), 'the note links to the GS mocks')
  // Today no longer speaks of a lock
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  expect(/for every year made so far/.test(await text(page.locator('.options-entry'))), 'Today says every year made so far is there')
  await done(s)
}

{
  console.log('• sitting the 2025 mock shows its UPSC questions; keeping no papers back marks nothing')
  const s = await fresh()
  const { page } = s
  await open(page, '/options', '.options-hero', { mocks: [sat('2025-gs', 1)] })
  const y2025 = page.locator('.year-card').filter({ hasText: '2025 GS Paper 1' })
  expect((await y2025.locator('.kept-chip').count()) === 0, '2025 is no longer marked as kept')
  expect((await page.locator('.year-card').filter({ hasText: '2026 GS Paper 1' }).locator('.kept-chip').count()) === 1, '2026 is still marked')
  expect(!/2025/.test(await text(page.locator('.kept-note'))), 'the note no longer names 2025')
  await y2025.getByRole('button', { name: /^Practise \(\d+ new\)/ }).click()
  await page.waitForSelector('.options-card .option')
  await page.locator('.options-card .option').first().click()
  await page.locator('.conf-fair').click()
  await page.waitForSelector('.answer-panel .verdict')
  expect((await page.locator('.source-q').count()) === 1 && (await page.locator('.source-hidden').count()) === 0, 'once its mock is sat the source UPSC question is shown')
  await open(page, '/options', '.options-hero', { settings: { reserveYears: 0, reserveNewest: false } })
  expect((await page.locator('.kept-note').count()) === 0 && (await page.locator('.kept-chip').count()) === 0, 'with no papers kept for mocks nothing is marked')
  expect((await page.getByRole('button', { name: /^Practise \(\d+ new\)/ }).count()) === optYears.length, 'and every year offers its questions')
  await done(s)
}

{
  console.log('• an option answer counts as "seen" in the mock; answered-before questions keep their revision, source hidden')
  const s = await fresh()
  const { page } = s
  // before the lock existed: every option question of the first 30 source questions of 2026, five days ago, all wrong
  const sources = [...new Set(options.filter((q) => q.year === 2026).map((q) => q.sourceQid))].slice(0, 30)
  const done2026 = options.filter((q) => sources.includes(q.sourceQid))
  const opt = {
    attempts: done2026.map((q, i) => ({ qid: q.id, t: Date.now() - 5 * DAY + i, choice: 'abcd'.split('').find((c) => c !== q.answer), correct: false, confidence: 'fair' })),
    q: Object.fromEntries(done2026.map((q) => [q.id, { srs: { box: 0, due: today - 4 }, u: 1 }])),
  }
  await open(page, '/mock', '.mock-card', {}, opt)
  const card = await text(page.locator('.mock-card').filter({ hasText: '2026' }))
  expect(/30 met already \(all through From the options\)/.test(card), `the 2026 paper's card counts them: "${card.slice(0, 140)}"`)
  // the kept year shows what was answered, and its revision keeps going with the source question hidden
  await page.goto(URL_ + '#/options')
  await page.waitForSelector('.options-hero')
  const y2026 = page.locator('.year-card').filter({ hasText: '2026 GS Paper 1' })
  expect(new RegExp(`${done2026.length} of \\d+ done`).test(await text(y2026)), 'the kept 2026 card counts the questions answered')
  const dueBtn = await text(page.getByRole('button', { name: /^Due for revision/ }))
  expect(new RegExp(`next 10 of ${done2026.length}`).test(dueBtn), `revision comes ten at a time ("${dueBtn}")`)
  await page.getByRole('button', { name: /^Due for revision/ }).click()
  await page.waitForSelector('.options-card .option')
  const sess = await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-options-session')))
  expect(sess.ids.length === 10, `the set holds 10 questions (${sess.ids.length})`)
  await page.locator('.options-card .option').first().click()
  await page.locator('.conf-fair').click()
  await page.waitForSelector('.answer-panel .verdict')
  expect((await page.locator('.source-q').count()) === 0 && /stays hidden until you have sat the 2026 GS paper as a mock/.test(await text(page.locator('.source-hidden'))), 'the UPSC question and its answer stay hidden while the paper is kept for a mock')
  // now the 2026 mock is sat: its result says how many questions were not new, and how they were met
  const paper = paperOf('2026-gs')
  const mock = sat('2026-gs', 0, { id: 'm2026', startedAt: Date.now() - 3600000, submittedAt: Date.now() - 60000, answers: Object.fromEntries(paper.filter(scorable).map((q) => [q.id, q.answer])) })
  const total = paper.filter(scorable).length
  await open(page, '/mock/m2026/result', '.result-hero', { mocks: [mock] }, opt)
  const note = await text(page.locator('.fresh-note'))
  expect(new RegExp(`You had already met 30 of these ${total} questions before this mock \\(all of them through From the options\\)`).test(note), `the result counts them as seen: "${note.slice(0, 170)}"`)
  expect(new RegExp(`On the ${total - 30} that were new to you`).test(note), 'and scores the new questions apart')
  await page.screenshot({ path: path.join(OUT, 'result-seen-through-options.png') })
  await done(s)
}

{
  console.log('• Today for the 3-month student: one thing first, the Start button on the first screen, nothing that contradicts it')
  const s = await fresh()
  const { page } = s
  const at = await startBottom(page)
  expect(at.bottom > 0 && at.bottom < at.nav, `new student: Start today's set ends ${at.bottom}px down, above the tab bar at ${at.nav}px`)
  const m3 = threeMonthStudent()
  await open(page, '/', '.mission', m3.prog, m3.opt)
  const at3 = await startBottom(page)
  expect(at3.bottom > 0 && at3.bottom < at3.nav, `3-month student: Start today's set ends ${at3.bottom}px down, above the tab bar at ${at3.nav}px`)
  const head = await text(page.locator('.mission h2'))
  const waiting = Number((head.match(/Revision first: (\d+) questions are waiting/) ?? [])[1])
  expect(waiting > 100, `the headline is the priority: "${head}"`)
  const mission = await allText(page.locator('.mission'))
  expect(!/days behind/.test(mission) && /will not catch up: the set takes 18 a day, and about \d+ more fall due each day/.test(mission), 'no "N days behind": it says the set alone will not catch up, with the numbers')
  expect(new RegExp(`The most urgent 18 of the ${waiting} due`).test(mission), 'the set and the headline give the same count')
  const line = await text(page.locator('.plan-line'))
  expect(new RegExp(`revision ${waiting} waiting`).test(line), `so does the line below ("${line}")`)
  const mocks = await allText(page.locator('.plan-mocks'))
  expect(/next GS (mock|test) after revision/.test(mocks), 'the GS mock waits for revision instead of being "due in 2 days"')
  expect(/next CSAT (mock|test)/.test(mocks), 'the next CSAT mock shows on the GS tab too')
  const all = await text(page.locator('.page'))
  expect(!/1, 3, 7, 21 days/.test(all) && !/more wait in Revise/.test(all), 'the old ladder wording and the second revision count are gone')
  expect((await page.locator('.repeat-next').count()) === 0, 'the repeated-concept card (new questions) is put away while revision comes first')
  expect((await page.locator('.nudge-card').filter({ hasText: /Due (now|in|tomorrow)/ }).count()) === 0, 'no card calls a mock due')
  const csat = await text(page.locator('.nudge-card').filter({ hasText: 'CSAT' }).first())
  expect(/\d+ CSAT questions are due for revision/.test(csat) && /daily block brings some of it each time/.test(csat), `CSAT revision shows on the GS tab: "${csat.slice(0, 110)}"`)
  expect((await page.getByRole('link', { name: 'CSAT daily block' }).count()) === 1, 'with one CSAT daily block button')
  const pace = await allText(page.locator('.plan-pace'))
  expect(/At this pace you will have tried about \d+% of GS Paper 1 before the final weeks/.test(pace), `the plan states the pace: "${pace}"`)
  const size = await page.evaluate(() => ({
    screens: +(document.documentElement.scrollHeight / window.innerHeight).toFixed(1),
    tappable: [...document.querySelector('.page').querySelectorAll('button, a.btn, a.quick-tile, a.card')].filter((b) => b.offsetParent).length,
  }))
  expect(size.screens < 3.2, `Today is ${size.screens} phone screens long (was 3.8), with ${size.tappable} things to tap (was 22)`)
  await page.screenshot({ path: path.join(OUT, 'today-3-months.png'), fullPage: true })

  // the extra revision the plan asks for is one tap
  const more = page.getByRole('button', { name: /^Revise \d+ more$/ })
  const n = Number((await text(more)).match(/\d+/)[0])
  const dueFirst = await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-progress-v1')).q)
  await more.click()
  await page.waitForSelector('.q-card')
  const sess = await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-session')))
  expect(sess.kind === 'revision' && sess.title === 'Extra revision' && sess.ids.length === n, `"Revise ${n} more" opens ${sess.ids.length} revision questions`)
  expect(sess.ids.every((id) => dueFirst[id]?.srs?.due <= today || sess.twins?.[id]), 'all of them due for revision (or the fresh problem standing in for one)')
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')

  // From the options: its queue shows on Today, a day's share at a time
  const entry = await text(page.locator('.options-entry'))
  expect(/\d+ due for revision; 10 are today's share/.test(entry), `Today shows the options queue: "${entry.slice(0, 120)}"`)
  await page.getByRole('button', { name: 'From the options: 10 due' }).click()
  await page.waitForSelector('.options-card .option')
  const osess = await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-options-session')))
  expect(osess.ids.length === 10 && osess.back === '/', 'the button opens ten of them and comes back to Today')
  // and on Revise, with the outlook in the same words
  await page.goto(URL_ + '#/revision')
  await page.waitForSelector('.due-card')
  const od = await text(page.locator('.options-due'))
  expect(/From the options: \d+ due/.test(od) && /Revise today's 10/.test(od), `Revise shows it too: "${od.slice(0, 90)}"`)
  expect(/GS Paper 1: \d+ due\. At (this pace|the pace you have kept \(about \d days in 7\)) revision will not catch up/.test(await allText(page.locator('.behind-note'))), 'Revise says where GS revision is heading')
  await page.screenshot({ path: path.join(OUT, 'revise-3-months.png'), fullPage: true })
  await done(s)
}

{
  console.log('• a mock waits while revision is well behind, and is called due again when it is not')
  const s = await fresh()
  const { page } = s
  const b = backlog(80)
  // exam in 100 days: a mock every 21 days at most; the 2024 paper was sat 25 days ago, so 2025 has reached its date
  const base = { settings: { examDate: iso(100), lastBackup: Date.now() }, mocks: [sat('2024-gs', 25)] }
  await open(page, '/', '.mission', { ...base, attempts: [...practised, ...b.attempts], q: b.q })
  expect(/Revision first: 80 questions are waiting/.test(await text(page.locator('.mission h2'))), 'with 80 waiting, revision is the headline')
  const hold = await text(page.locator('.nudge-card').filter({ hasText: 'On hold for revision' }))
  expect(/On hold for revision: the 2025 GS Paper 1/.test(hold) && /80 questions are waiting in revision/.test(hold) && /In \d+ days it is due either way/.test(hold), `the mock is on hold, and says for how long: "${hold.slice(0, 170)}"`)
  expect(/next GS mock after revision/.test(await allText(page.locator('.plan-mocks'))), 'the plan line agrees')
  await page.screenshot({ path: path.join(OUT, 'today-mock-held.png'), fullPage: true })
  await page.goto(URL_ + '#/mock')
  await page.waitForSelector('.mock-plan')
  expect(/the 2025 GS Paper 1 has reached its date, but 80 questions are waiting in revision/.test(await text(page.locator('.mock-plan'))), 'the Mocks page says the same')

  await open(page, '/', '.mission', { ...base, attempts: practised })
  expect(/Sit the 2025 GS Paper 1 as a mock/.test(await text(page.locator('.mission h2'))), 'with revision in hand, the mock is the one thing to do next')
  expect(/Expect about \d+ of its questions to come back in revision afterwards/.test(await text(page.locator('.mission .next-why'))), 'and Today says what it will bring')
  expect(await page.getByRole('button', { name: "Start today's set" }).isVisible(), "today's set is still one tap away")
  await page.getByRole('link', { name: 'Go to mocks' }).click()
  await page.waitForSelector('.mock-card')
  expect(/next is the 2025 GS Paper 1, due now/.test(await text(page.locator('.mock-plan'))), 'the Mocks page names the same paper')
  await page.locator('.mock-card').filter({ hasText: '2025' }).getByRole('button', { name: 'Sit this paper' }).click()
  const cost = await text(page.getByRole('dialog').locator('.mock-cost'))
  expect(/What it brings: about \d+ of its questions will come back in revision/.test(cost), `the start screen shows the revision it will bring: "${cost}"`)
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(OUT, 'mock-start.png') })
  await done(s)
}

{
  console.log('• after a mock: the result and Today plan the catch-up')
  const s = await fresh()
  const { page } = s
  // the 2024 paper, sat yesterday: 40 wrong, the rest right; plus 20 older questions waiting
  const paper = paperOf('2024-gs').filter(scorable)
  const t = Date.now() - DAY
  const answers = Object.fromEntries(paper.map((q, i) => [q.id, i < 40 ? wrong(q) : q.answer]))
  const mock = sat('2024-gs', 1, { id: 'm2024', answers })
  const b = backlog(20)
  const progress = {
    settings: { examDate: iso(120), lastBackup: Date.now() },
    mocks: [mock],
    attempts: [...practised, ...b.attempts, ...paper.map((q, i) => ({ qid: q.id, t, choice: answers[q.id], correct: i >= 40, confidence: null, mode: 'mock', mockId: 'm2024' }))],
    q: { ...b.q, ...Object.fromEntries(paper.slice(0, 40).map((q) => [q.id, { srs: { box: 0, due: today }, u: 1 }])) },
  }
  await open(page, '/mock/m2024/result', '.result-hero', progress)
  const plan = await text(page.locator('.mock-catch-up'))
  expect(/40 questions from this mock/.test(plan) && /revision answers over the next 5 days/.test(plan) && /about \d+ a day/.test(plan), `the result plans it: "${plan.slice(0, 210)}"`)
  await page.screenshot({ path: path.join(OUT, 'result-catch-up.png'), fullPage: true })
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  expect(/Catch up after your mock/.test(await text(page.locator('.mission h2'))), 'the day after, Today leads with the catch-up')
  const why = await text(page.locator('.mission .next-why'))
  // 60 waiting, 18 in the set, 42 over five days: 9 more today
  expect(/2024 GS Paper 1 put 40 questions into revision\. Day 1 of 5: today's set, then 9 more/.test(why), `with the numbers: "${why}"`)
  expect(await page.getByRole('button', { name: 'Revise 9 more' }).isVisible(), 'and a "Revise 9 more" button')
  expect((await page.locator('.mission .behind-note').count()) === 0, 'with no second, different piece of advice beside it')
  await page.screenshot({ path: path.join(OUT, 'today-catch-up.png'), fullPage: true })
  await done(s)
}

{
  console.log('• after the kept papers: a GS mixed test, not a mostly practised old paper')
  const s = await fresh()
  const { page } = s
  const quarter = bank.papers
    .filter((p) => p.paper === 'gs' && p.year <= 2023)
    .flatMap((p) => paperOf(p.key).filter(scorable).slice(0, 25))
  const progress = {
    settings: { lastBackup: Date.now() },
    mocks: [sat('2024-gs', 44), sat('2025-gs', 30), sat('2026-gs', 15)],
    attempts: quarter.map((q) => ({ qid: q.id, t: Date.now() - 20 * DAY, choice: q.answer, correct: true, confidence: 'sure', mode: 'practice' })),
  }
  await open(page, '/', '.mission', progress)
  expect(/Time for a GS mixed test/.test(await text(page.locator('.mission h2'))), `Today suggests the test: "${await text(page.locator('.mission h2'))}"`)
  expect(/would measure memory/.test(await text(page.locator('.mission .next-why'))), 'and says why not a full paper')
  await page.goto(URL_ + '#/mock')
  await page.waitForSelector('.mock-plan')
  expect(/The better check now is a GS mixed test, due now/.test(await text(page.locator('.mock-plan'))), 'the Mocks page says the same')
  // every paper has been sat, so no year of the options questions is marked as kept, the newest first
  await page.goto(URL_ + '#/options')
  await page.waitForSelector('.options-hero')
  expect((await page.locator('.kept-chip').count()) === 0 && /2026 GS Paper 1/.test(await text(page.locator('.year-card').first())), 'no year is marked as kept now, newest paper first')
  await done(s)
}

{
  console.log('• the pace the exam date needs; the CSAT block brings due CSAT revision; the final weeks keep a third for past mistakes')
  const s = await fresh()
  const { page } = s
  const one = gsOld[0]
  await open(page, '/', '.mission', {
    settings: { examDate: iso(180), lastBackup: Date.now() },
    attempts: [{ qid: one.id, t: Date.now() - DAY, choice: one.answer, correct: true, confidence: 'sure', mode: 'practice' }],
  })
  const pace = await allText(page.locator('.plan-pace'))
  expect(/you will have tried about \d+% of GS Paper 1 before the final weeks\. All of it needs about 30 answers a day; your goal is 20\./.test(pace), `a new student with 180 days is told the pace: "${pace}"`)

  const csat = bank.questions.filter((q) => q.paper === 'csat' && q.year <= 2022 && scorable(q) && !q.passageId && ['numeracy', 'reasoning'].includes(q.subject)).slice(0, 3)
  await open(page, '/mock?test=csat-block', '.modal', {
    settings: { lastBackup: Date.now() },
    attempts: csat.map((q) => ({ qid: q.id, t: Date.now() - 4 * DAY, choice: wrong(q), correct: false, confidence: 'fair', mode: 'practice' })),
    q: Object.fromEntries(csat.map((q) => [q.id, { srs: { box: 0, due: today - 3 }, u: 1 }])),
  })
  await page.getByRole('button', { name: 'Start the clock' }).click()
  await page.waitForSelector('.mock-run .q-card')
  const ids = await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-progress-v1')).mocks.at(-1).ids)
  expect(csat.every((q) => ids.includes(q.id)), `the daily block holds the 3 CSAT questions due for revision (${ids.length} questions in all)`)

  const b = backlog(60)
  const older = gsOld.slice(100, 130)
  await open(page, '/', '.mission', {
    settings: { examDate: iso(10), lastBackup: Date.now() },
    attempts: [...older.map((q) => ({ qid: q.id, t: Date.now() - 40 * DAY, choice: wrong(q), correct: false, confidence: 'sure', mode: 'practice' })), ...b.attempts],
    q: { ...b.q, ...Object.fromEntries(older.map((q) => [q.id, { srs: { box: 3, due: today + 10 }, u: 1 }])) },
  })
  const steps = await page.locator('.mission-steps li').allInnerTexts()
  const flat = steps.map((t) => t.replace(/\s+/g, ' '))
  expect(flat.length === 2 && /^13 Revise/.test(flat[0]) && /^7 Past mistakes/.test(flat[1]), `ten days out with 60 due: ${flat.map((t) => t.slice(0, 22)).join(' | ')}`)
  expect(/final weeks/i.test(await text(page.locator('.mission .eyebrow'))), 'in final-weeks mode')
  await done(s)
}

{
  console.log('• a mock whose time ran out while the student was away: scored, and Today says so once')
  const s = await fresh()
  const { page } = s
  const paper = paperOf('2023-gs').filter(scorable)
  // started three hours ago, never submitted: 30 answers given, 10 of them wrong
  const answers = Object.fromEntries(paper.slice(0, 30).map((q, i) => [q.id, i < 10 ? wrong(q) : q.answer]))
  const left = { id: 'm-left', paperKey: '2023-gs', startedAt: Date.now() - 3 * 3600000, durationMs: 7200000, answers, confidence: {}, review: {}, cursor: 0 }
  await open(page, '/', '.mission', { settings: { lastBackup: Date.now() }, mocks: [left] })
  const note = await text(page.locator('.timed-out-note'))
  expect(/Your 2023 GS Paper 1 ran out of time on .+ and has been scored/.test(note), `Today says what happened: "${note}"`)
  expect(!/still running/.test(await text(page.locator('.mission h2'))), 'and no longer treats it as running')
  await page.goto(URL_ + '#/mock')
  await page.waitForSelector('.mock-card')
  expect(await page.locator('.timed-out-note').isVisible(), 'the Mocks page says it too')
  await page.locator('.timed-out-note').getByRole('link', { name: 'See the result' }).click()
  await page.waitForSelector('.result-hero')
  expect(/10 questions from this mock/.test(await text(page.locator('.mock-catch-up'))), 'its result plans the revision of the 10 wrong answers')
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  expect((await page.locator('.timed-out-note').count()) === 0, 'once the result has been opened the notice is gone')
  await done(s)
}

await browser.close()
console.log(failed ? `\n${failed} check(s) failed` : '\nall learning checks passed')
process.exit(failed ? 1 : 0)
