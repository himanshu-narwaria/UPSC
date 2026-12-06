// Browser checks for accessibility and small screens (third review, stream "a11y").
// Usage: node scripts/r3-a11y-check.mjs        (run `npm run build` first)
//   DIST=some/other/dist  checks another build (used to show each check failing on the build before the fixes)
//   AXE=path/to/axe.min.js  also runs axe-core on the screens changed here; without it that part is skipped
//   ONLY=small,names,reader,keys,contrast,axe  runs some sections only
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const DIST = path.resolve(process.env.DIST ?? 'dist')
const URL_ = pathToFileURL(path.join(DIST, 'index.html')).href
// screenshots; a build named with DIST keeps its own, so a before/after pair can be looked at side by side
const OUT = path.join(process.cwd(), 'pipeline', 'work', 'tmp', process.env.DIST ? 'r3-a11y-check-other' : 'r3-a11y-check')
fs.mkdirSync(OUT, { recursive: true })
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const wants = (name) => !ONLY || ONLY.includes(name)
const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8'))
const byId = new Map(bank.questions.map((q) => [q.id, q]))
const scorable = (q) => q.answer && q.answerStatus !== 'dropped' && q.answerStatus !== 'missing'
const DAY = 86400000
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}
const PHONE = { width: 390, height: 844 }
const LAPTOP = { width: 1280, height: 800 }

// ---- seeds ---------------------------------------------------------------------------------------------
/** a few hundred answers over two months, a third of them wrong and due for revision */
function seedProgress(extra = {}) {
  const qs = bank.questions.filter((q) => q.year <= 2023 && scorable(q))
  const now = Date.now()
  const attempts = []
  for (let i = 0; i < 300; i++) {
    const q = qs[i % qs.length]
    const ok = i % 3 !== 0
    attempts.push({ qid: q.id, t: now - Math.floor(((300 - i) / 300) * 60 * DAY), choice: ok ? q.answer : 'abcd'.split('').find((c) => c !== q.answer), correct: ok, confidence: ['sure', 'fair', 'guess'][i % 3], mode: 'practice' })
  }
  // every statement question answered two days ago, so the statement drill has cards
  const t = now - 2 * DAY
  bank.questions.filter((q) => q.statements).forEach((q, i) => attempts.push({ qid: q.id, t: t + i, choice: 'a', correct: false, confidence: 'fair', mode: 'practice' }))
  const today = Math.floor((now - new Date().getTimezoneOffset() * 60000) / DAY)
  const q = {}
  attempts.forEach((a, i) => {
    if (!a.correct && i < 300) q[a.qid] = { srs: { box: i % 3, due: today - (i % 4) }, u: a.t }
  })
  return { version: 1, attempts, q, mocks: [], savedAt: now, ...extra }
}
const mockOf = (id, paperKey, more = {}) => ({ id, paperKey, startedAt: Date.now(), durationMs: 2 * 3600 * 1000, answers: {}, confidence: {}, review: {}, cursor: 0, u: Date.now(), ...more })
const practiceSession = (ids, more = {}) => ({ kind: 'practice', title: 'Check', ids, index: 0, answered: {}, back: '/', ...more })

/** a page with progress (and a practice set) in place before the app loads */
async function open({ viewport = PHONE, theme = 'light', progress = seedProgress(), session = null, forcedColors, colorScheme, reducedMotion = 'reduce' } = {}) {
  const ctx = await browser.newContext({ viewport, forcedColors, colorScheme, reducedMotion })
  await ctx.addInitScript(
    ({ progress, theme, session }) => {
      if (sessionStorage.getItem('seeded')) return
      sessionStorage.setItem('seeded', '1')
      localStorage.setItem('pyq-progress-v1', JSON.stringify(progress))
      localStorage.setItem('pyq-theme', theme)
      localStorage.setItem('pyq-welcome', 'done')
      if (session) localStorage.setItem('pyq-session', JSON.stringify(session))
    },
    { progress, theme, session },
  )
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  page.on('dialog', (d) => d.accept())
  const go = async (hash, sel) => {
    await page.goto(URL_ + '#' + hash)
    await page.waitForSelector(sel, { timeout: 20000 })
    await page.waitForTimeout(150)
  }
  return { ctx, page, errs, go }
}
const noErrors = (errs) => expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pyq-progress-v1')))

/** what has keyboard focus, in a few words */
const focused = (page) =>
  page.evaluate(() => {
    const el = document.activeElement
    if (!el || el === document.body) return { tag: 'body', text: '', cls: '' }
    return {
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute('role') ?? '',
      text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 70),
      cls: String(el.className),
      heading: el.hasAttribute('data-q-heading'),
      choice: el.getAttribute('data-choice') ?? '',
      inMain: !!el.closest('main'),
    }
  })
const liveText = (page) => page.evaluate(() => document.getElementById('live-region')?.textContent ?? null)
const waitLive = (page, re) =>
  page
    .waitForFunction((src) => new RegExp(src).test(document.getElementById('live-region')?.textContent ?? ''), re.source, { timeout: 2500 })
    .then(() => true)
    .catch(() => false)
const h1s = (page) => page.evaluate(() => [...document.querySelectorAll('h1')].map((h) => h.textContent.replace(/\s+/g, ' ').trim()))
const stem = (page) => page.evaluate(() => document.querySelector('.q-stem')?.textContent.slice(0, 80) ?? '')

// =========================================================================================================
// 1. Small phones: nothing scrolls sideways or is cut off at 320 and 360 px
// =========================================================================================================
/** how far the page scrolls sideways, and what sticks out past the right edge (things inside a box that scrolls on purpose do not count) */
const overflow = (page) =>
  page.evaluate(() => {
    const W = document.documentElement.clientWidth
    const out = []
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0 || r.right <= W + 1) continue
      if (el.checkVisibility && !el.checkVisibility()) continue // inside a closed <details>
      const cs = getComputedStyle(el)
      if (cs.position === 'absolute' && cs.clip !== 'auto') continue // visually hidden text
      let p = el.parentElement
      let contained = false
      while (p && p !== document.body) {
        const o = getComputedStyle(p).overflowX
        if (o === 'auto' || o === 'scroll' || o === 'hidden') {
          contained = true
          break
        }
        p = p.parentElement
      }
      if (!contained) out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}→${Math.round(r.right)}`)
    }
    return { scroll: document.documentElement.scrollWidth - W, out: [...new Set(out)].slice(0, 4) }
  })
const fits = (o) => o.scroll <= 0 && o.out.length === 0
const describe = (o) => (fits(o) ? 'fits' : `sideways scroll ${o.scroll}px${o.out.length ? '; sticking out: ' + o.out.join(', ') : ''}`)

if (wants('small')) {
  // questions most likely to be wide: tables, figures, very long words
  const longWord = (q) => Math.max(...[q.stem, ...Object.values(q.options)].flatMap((s) => String(s).split(/\s+/).map((w) => w.length)))
  const wide = bank.questions
    .filter((q) => /\|.*\|/.test(q.stem) || /!\[/.test(q.stem + Object.values(q.options).join(' ')) || longWord(q) >= 20)
    .sort((a, b) => longWord(b) - longWord(a))
    .slice(0, 120)
    .map((q) => q.id)
  for (const width of [320, 360]) {
    console.log(`• small phone, ${width}px wide`)
    const progress = seedProgress({
      mocks: [mockOf('m-gs', '2024-gs'), mockOf('m-csat', '2023-csat'), mockOf('m-wide', '2024-gs', { ids: wide }), mockOf('m-one', '2022-gs')],
    })
    const { ctx, page, errs, go } = await open({ viewport: { width, height: 640 }, progress, session: practiceSession(['2020-gs-076', '2018-gs-011', '2018-csat-066']) })

    // the mock: every question of a GS paper, a CSAT paper and the widest questions in the bank
    for (const [id, label] of [
      ['m-gs', '2024 GS paper'],
      ['m-csat', '2023 CSAT paper'],
      ['m-wide', `${wide.length} widest questions`],
    ]) {
      await go('/mock/' + id, '.mock-run .q-card')
      const total = await page.locator('.palette-grid .pal').count()
      let worst = { scroll: 0, out: [] }
      let at = 0
      let cut = ''
      for (let i = 0; i < total; i++) {
        const o = await overflow(page)
        if (!fits(o) && (fits(worst) || o.scroll > worst.scroll)) {
          worst = o
          at = i + 1
        }
        // options and the three buttons under the question are fully inside the screen
        const clipped = await page.evaluate(() => {
          const W = document.documentElement.clientWidth
          return [...document.querySelectorAll('.option, .pager .btn, .mock-bar > *')].filter((e) => {
            const r = e.getBoundingClientRect()
            return r.width > 0 && (r.right > W + 0.5 || r.left < -0.5)
          }).length
        })
        if (clipped && !cut) cut = `question ${i + 1}: ${clipped} option(s) or button(s) past the edge`
        if (i === 0) {
          expect(fits(o) && !clipped, `mock (${label}) first question: ${describe(o)}`)
          if (id === 'm-gs') await page.screenshot({ path: path.join(OUT, `mock-${width}.png`) })
        }
        await page.keyboard.press('ArrowRight')
      }
      expect(fits(worst) && !cut, `mock (${label}): all ${total} questions fit${fits(worst) ? '' : ` — worst at question ${at}: ${describe(worst)}`}${cut ? ' — ' + cut : ''}`)
    }
    // the three buttons under the question do not overlap and are big enough to tap
    await go('/mock/m-one', '.mock-run .q-card')
    const pager = await page.evaluate(() => [...document.querySelectorAll('.mock-run .pager .btn')].map((b) => ({ ...b.getBoundingClientRect().toJSON(), name: b.textContent.replace(/\s+/g, ' ').trim() })))
    const apart = pager.every((b, i) => i === 0 || b.left >= pager[i - 1].right)
    expect(pager.length === 3 && apart && pager.every((b) => b.width >= 44 && b.height >= 44), `Previous / All questions / Next sit side by side, each at least 44px (${pager.map((b) => Math.round(b.width)).join(', ')}px wide)`)
    expect(pager[0].name.includes('Previous'), `the Previous button is still called "${pager[0].name}" for screen readers`)
    await page.locator('.judge-row .jb-t').first().click().catch(() => {})
    await page.keyboard.press('b')
    await page.getByRole('button', { name: 'Mark for review' }).click()
    expect(fits(await overflow(page)), 'mock with an answer, a statement mark, the confidence chips and a review mark: ' + describe(await overflow(page)))
    await page.screenshot({ path: path.join(OUT, `mock-answered-${width}.png`), fullPage: true })
    await page.locator('.palette-toggle').click()
    await page.waitForSelector('dialog[open] .palette-grid')
    await page.waitForTimeout(200)
    const pal = await page.evaluate(() => {
      const d = document.querySelector('dialog[open] .modal').getBoundingClientRect()
      const W = document.documentElement.clientWidth
      return { inside: d.left >= 0 && d.right <= W + 0.5, small: [...document.querySelectorAll('dialog[open] .pal')].filter((b) => b.getBoundingClientRect().width < 40).length }
    })
    expect(pal.inside && pal.small === 0, 'the list of all questions fits the screen, every number at least 40px wide')
    await page.screenshot({ path: path.join(OUT, `palette-${width}.png`) })
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Submit', exact: true }).click()
    await page.waitForSelector('dialog[open]')
    expect(fits(await overflow(page)), 'the submit pop-up: ' + describe(await overflow(page)))
    await page.getByRole('button', { name: 'Submit and see score' }).click()
    await page.waitForSelector('.result-hero')
    await page.waitForTimeout(200)
    expect(fits(await overflow(page)), 'mock result: ' + describe(await overflow(page)))

    // every other screen
    for (const [hash, sel, name] of [
      ['/', '.mission', 'Today'],
      ['/bank?q=tiger', '.result-bar', 'Questions'],
      ['/subject/polity', '.topic-list', 'a subject'],
      ['/mock', '.mock-card', 'Mocks'],
      ['/revision', 'main h1', 'Revise'],
      ['/trends', '.heat-list', 'Trends'],
      ['/repeats', '.theme-list', 'Repeats'],
      ['/me', '.calendar', 'Me'],
      ['/options', '.options-hero', 'From the options'],
      ['/drill', '.drill-card', 'statement drill'],
      ['/drill?mode=count', '.count-card', '"how many are correct" drill'],
    ]) {
      await go(hash, sel)
      // folded parts are opened first, so what is inside them is measured too
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)))
      const o = await overflow(page)
      expect(fits(o), `${name}: ${describe(o)}`)
    }
    // practice: a statement question judged, answered, a CSAT question, the end of the set
    await go('/practice', '.q-card')
    if (await page.locator('.recall-gate').count()) await page.getByRole('button', { name: 'Show options' }).click()
    await page.locator('.judge-row').nth(0).locator('.jb-t').click()
    await page.locator('.option').first().click()
    let o = await overflow(page)
    expect(fits(o), 'practice, option chosen: ' + describe(o))
    await page.locator('.conf-sure').click()
    await page.waitForSelector('.answer-panel')
    o = await overflow(page)
    expect(fits(o), 'practice, answered: ' + describe(o))
    await page.screenshot({ path: path.join(OUT, `practice-answered-${width}.png`), fullPage: true })
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(80)
      o = await overflow(page)
      expect(fits(o), `practice, ${i === 2 ? 'end of the set' : 'question ' + (i + 2)}: ${describe(o)}`)
    }
    // From the options: a practice question
    await go('/options', '.options-hero')
    const start = page.getByRole('button', { name: /Start|Practise/ }).first()
    if (await start.count()) {
      await start.click()
      await page.waitForSelector('.q-card', { timeout: 10000 }).catch(() => {})
      if (await page.locator('.q-card').count()) {
        o = await overflow(page)
        expect(fits(o), 'From the options, a practice question: ' + describe(o))
      }
    }
    noErrors(errs)
    await ctx.close()
  }
}

// =========================================================================================================
// 2. Nothing is told by colour alone: names in the mock's list of questions, marks that survive forced colours
// =========================================================================================================
if (wants('names')) {
  console.log('• the mock’s list of questions says what colour used to say')
  const { ctx, page, errs, go } = await open({ viewport: LAPTOP, progress: seedProgress({ mocks: [mockOf('m1', '2024-gs')] }) })
  await go('/mock/m1', '.mock-run .q-card')
  await page.keyboard.press('b')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('c')
  await page.getByRole('button', { name: 'Mark for review' }).click()
  await page.keyboard.press('ArrowRight')
  await page.getByRole('button', { name: 'Mark for review' }).click()
  await page.keyboard.press('ArrowRight')
  const names = await page.evaluate(() => [...document.querySelectorAll('.palette .palette-grid .pal')].slice(0, 5).map((b) => ({ label: b.getAttribute('aria-label'), current: b.getAttribute('aria-current') })))
  expect(names[0].label === 'Question 1, answered', `an answered question is named "${names[0].label}"`)
  expect(names[1].label === 'Question 2, answered, marked for review', `answered and marked: "${names[1].label}"`)
  expect(names[2].label === 'Question 3, not answered, marked for review', `marked only: "${names[2].label}"`)
  expect(names[4].label === 'Question 5, not answered', `untouched: "${names[4].label}"`)
  expect(names[3].current === 'true' && names.filter((n) => n.current).length === 1, 'the question on screen is marked as the current one (aria-current), and only it')
  noErrors(errs)
  await ctx.close()

  console.log('• Windows High Contrast (forced colours): every state still looks different')
  const fc = await open({ forcedColors: 'active', colorScheme: 'dark', progress: seedProgress({ mocks: [mockOf('m1', '2024-gs')] }), session: practiceSession(['2020-gs-076', '2018-gs-011']) })
  const look = (sel) =>
    fc.page.evaluate((sel) => {
      const el = document.querySelector(sel)
      if (!el) return null
      const c = getComputedStyle(el)
      const dot = getComputedStyle(el, '::after')
      return [c.backgroundColor, c.borderTopColor, c.borderTopStyle, c.borderTopWidth, c.borderLeftStyle, c.borderLeftWidth, c.outlineStyle, c.outlineWidth, c.color, c.stroke, c.strokeWidth, dot.content === 'none' ? '' : dot.backgroundColor].join('|')
    }, sel)
  const differ = async (a, b, msg) => {
    const [x, y] = [await look(a), await look(b)]
    expect(!!x && !!y && x !== y, msg + (x && y ? '' : ' (not found)'))
  }
  await fc.go('/mock/m1', '.mock-run .q-card')
  await fc.page.keyboard.press('b')
  await fc.page.keyboard.press('ArrowRight')
  await fc.page.keyboard.press('c')
  await fc.page.getByRole('button', { name: 'Mark for review' }).click()
  await fc.page.keyboard.press('ArrowRight')
  await fc.page.getByRole('button', { name: 'Mark for review' }).click()
  await fc.page.keyboard.press('ArrowRight')
  await fc.page.locator('.palette-toggle').click()
  await fc.page.waitForSelector('dialog[open] .palette-grid')
  await fc.page.waitForTimeout(250)
  const P = 'dialog[open] .pal'
  await differ(`${P}:nth-child(1)`, `${P}:nth-child(5)`, 'answered and blank numbers differ')
  await differ(`${P}:nth-child(1)`, `${P}:nth-child(2)`, 'answered, and answered + marked for review differ')
  await differ(`${P}:nth-child(3)`, `${P}:nth-child(5)`, 'marked for review and blank differ')
  await differ(`${P}:nth-child(4)`, `${P}:nth-child(5)`, 'the current question and a blank one differ')
  await fc.page.screenshot({ path: path.join(OUT, 'forced-palette.png') })
  await fc.page.keyboard.press('Escape')
  await fc.go('/practice', '.q-card')
  if (await fc.page.locator('.recall-gate').count()) await fc.page.getByRole('button', { name: 'Show options' }).click()
  await fc.page.locator('.judge-row').nth(0).locator('.jb-t').click()
  await fc.page.locator('.judge-row').nth(1).locator('.jb-f').click()
  await fc.page.locator('.option').nth(2).click()
  await fc.page.mouse.move(0, 0)
  await fc.page.waitForTimeout(250)
  await differ('.judge-row:nth-child(1) .jb-t', '.judge-row:nth-child(1) .jb-f', 'a pressed ✓ and the unpressed ✗ beside it differ')
  await differ('.judge-row:nth-child(2) .jb-f', '.judge-row:nth-child(3) .jb-f', 'a pressed ✗ and an unpressed ✗ differ')
  await differ('.option:nth-child(3)', '.option:nth-child(4)', 'the chosen option and another option differ')
  await fc.page.screenshot({ path: path.join(OUT, 'forced-practice-chosen.png') })
  // answer wrongly: option (a) is wrong for this question unless (a) is the key
  const key = byId.get('2020-gs-076').answer
  const wrong = 'abcd'.split('').find((c) => c !== key)
  await fc.page.keyboard.press(wrong)
  await fc.page.locator('.conf-sure').click()
  await fc.page.waitForSelector('.answer-panel')
  await fc.page.mouse.move(0, 0)
  await fc.page.waitForTimeout(250)
  await differ('.option.is-correct', '.option:not(.is-correct):not(.is-wrong)', 'the correct option and a plain one differ')
  await differ('.option.is-wrong', '.option:not(.is-correct):not(.is-wrong)', 'your wrong option and a plain one differ')
  await differ('.option.is-correct', '.option.is-wrong', 'the correct option and your wrong one differ')
  await fc.page.evaluate(() => document.querySelector('.options').scrollIntoView({ block: 'center' }))
  await fc.page.screenshot({ path: path.join(OUT, 'forced-practice-answered.png') })
  await fc.go('/subject/polity', '.topic-list')
  await differ('.ring-fill', '.ring-track', 'a progress ring’s arc and its track differ')
  const chips = await fc.page.evaluate(() => Object.fromEntries([1, 2, 3].map((l) => [l, getComputedStyle(document.querySelector('.heat-chip.heat-l' + l) ?? document.body).borderTopWidth])))
  expect(new Set(Object.values(chips)).size === 3 && chips[1] !== '0px', `the three "Asked N×" heat levels have edges of different weight (${Object.values(chips).join(', ')})`)
  await fc.page.screenshot({ path: path.join(OUT, 'forced-subject.png') })
  noErrors(fc.errs)
  await fc.ctx.close()
}

// =========================================================================================================
// 3. Screen readers: a message area that is always there, focus that follows, one main heading per screen
// =========================================================================================================
if (wants('reader')) {
  console.log('• answering a practice question tells a screen reader what happened')
  const ids = ['2018-gs-011', '2018-gs-012', '2018-gs-013']
  const q1 = byId.get(ids[0])
  const wrong = 'abcd'.split('').find((c) => c !== q1.answer)
  const { ctx, page, errs, go } = await open({ viewport: LAPTOP, progress: { version: 1, attempts: [], q: {}, mocks: [], savedAt: Date.now() }, session: practiceSession(ids) })
  await go('/practice', '.q-card')
  expect((await liveText(page)) === '', 'the message area is in the page, and empty, before anything is answered')
  expect(JSON.stringify(await h1s(page)) === JSON.stringify(['Check']), `one main heading, the name of the set (${JSON.stringify(await h1s(page))})`)
  // answer from the keyboard with focus on an option, the case that used to drop focus to the top of the page
  await page.locator('.option').nth('abcd'.indexOf(wrong)).focus()
  await page.keyboard.press(' ')
  await page.keyboard.press('1')
  await page.waitForSelector('.answer-panel')
  expect(await waitLive(page, /^Wrong\. The answer is \([a-d]\)/), `the verdict is put into the message area ("${await liveText(page)}")`)
  let f = await focused(page)
  expect(/verdict/.test(f.cls) && /^Wrong/.test(f.text), `focus moves to the verdict (on: ${f.tag} "${f.text}")`)
  await page.keyboard.press('Tab')
  f = await focused(page)
  expect(f.inMain && f.tag === 'button', `Tab then goes on to what follows the verdict (${f.text})`)
  // next question: focus on its heading
  await page.getByRole('button', { name: 'Next →' }).focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(200)
  f = await focused(page)
  expect(f.heading && f.text === 'Question 2 of 3', `after Next, focus is on the new question’s heading ("${f.text}")`)
  expect((await page.evaluate(() => scrollY)) === 0, 'and the page is at its top')
  await page.keyboard.press('Tab')
  f = await focused(page)
  expect(f.inMain && !!(await page.evaluate(() => document.activeElement.closest('.q-card'))), `Tab from there starts inside the question (${f.tag} "${f.text}")`)
  // "just show the answer" also moves focus to the verdict
  await page.getByRole('button', { name: 'Just show the answer' }).click()
  await page.waitForSelector('.answer-panel')
  f = await focused(page)
  expect(/verdict/.test(f.cls) && (await waitLive(page, /^Answer: \(/)), `"Just show the answer": focus and message go to the answer ("${f.text}")`)
  // end of the set
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.waitForSelector('.summary')
  await page.waitForTimeout(150)
  f = await focused(page)
  const heads = await h1s(page)
  expect(heads.length === 1 && f.tag === 'h1', `the end of the set has one main heading and it gets focus (${JSON.stringify(heads)}, focus on ${f.tag})`)
  await page.getByRole('button', { name: 'Look through the set' }).click()
  await page.waitForSelector('.q-card')
  f = await focused(page)
  expect(f.heading && f.text === 'Question 1 of 3', `"Look through the set" puts focus on the first question’s heading ("${f.text}")`)
  await page.evaluate(() => localStorage.removeItem('pyq-session'))
  await page.reload()
  await page.waitForSelector('.empty')
  expect((await h1s(page)).length === 1, `"No practice set is open" has its main heading (${JSON.stringify(await h1s(page))})`)
  noErrors(errs)
  await ctx.close()

  console.log('• changing screen and starting a set move focus to the new screen')
  {
    const { ctx, page, errs, go } = await open({ viewport: LAPTOP })
    await go('/me', '.calendar')
    await page.getByRole('link', { name: 'Trends', exact: true }).focus()
    await page.keyboard.press('Enter')
    await page.waitForSelector('table.heat')
    let f = await focused(page)
    expect(f.tag === 'h1' && f.text === 'What UPSC asks', `following a tab puts focus on the new screen’s heading (${f.tag} "${f.text}")`)
    await go('/', '.mission')
    await page.getByRole('button', { name: "Start today's set" }).focus()
    await page.keyboard.press('Enter')
    await page.waitForSelector('.q-card')
    await page.waitForTimeout(150)
    f = await focused(page)
    expect(f.inMain && f.tag === 'h1', `starting today’s set puts focus on the set’s heading (${f.tag} "${f.text}")`)
    expect((await h1s(page)).length === 1, 'the practice screen has one main heading')
    await go('/mock', '.mock-card')
    await page.locator('.mock-card').filter({ hasText: '2024' }).getByRole('button', { name: /Sit/ }).click()
    await page.getByRole('button', { name: /Start the/ }).focus()
    await page.keyboard.press('Enter')
    await page.waitForSelector('.mock-run .q-card')
    await page.waitForTimeout(150)
    f = await focused(page)
    expect(f.inMain && f.tag === 'h1' && /2024/.test(f.text), `starting a mock puts focus on its heading (${f.tag} "${f.text}")`)
    expect(JSON.stringify(await h1s(page)) === JSON.stringify(['2024 GS Paper 1']), `the mock has one main heading (${JSON.stringify(await h1s(page))})`)
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(100)
    f = await focused(page)
    expect(f.heading && /^Question 2 of 100/.test(f.text), `the next question in a mock gets focus on its heading ("${f.text}")`)
    await page.getByRole('button', { name: 'Mark for review' }).click()
    expect(await waitLive(page, /Question 2 marked for review/), `marking for review is spoken ("${await liveText(page)}")`)
    noErrors(errs)
    await ctx.close()
  }
  {
    // on a phone the list of questions is a pop-up: choosing a number lands on that question's heading
    const { ctx, page, errs, go } = await open({ progress: seedProgress({ mocks: [mockOf('m1', '2024-gs')] }) })
    await go('/mock/m1', '.mock-run .q-card')
    // closed without choosing (after moving on a question): focus goes back to the button that opened it
    await page.getByRole('button', { name: /^Next/ }).click()
    await page.locator('.palette-toggle').click()
    await page.waitForSelector('dialog[open] .palette-grid')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
    const back = await focused(page)
    expect(back.text === 'All questions', `Escape closes the list of questions and focus returns to its button (${back.tag} "${back.text}")`)
    await page.locator('.palette-toggle').click()
    await page.waitForSelector('dialog[open] .palette-grid')
    await page.locator('dialog[open] .pal').nth(6).click()
    await page.waitForTimeout(250)
    const f = await focused(page)
    expect(f.heading && /^Question 7 of 100/.test(f.text), `choosing 7 in the list of questions puts focus on question 7’s heading (${f.tag} "${f.text}")`)
    // time running low is spoken
    await page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem('pyq-progress-v1'))
      p.mocks[0].startedAt = Date.now() - p.mocks[0].durationMs + 10 * 60000 + 2500
      p.mocks[0].u = Date.now()
      p.savedAt = Date.now()
      localStorage.setItem('pyq-progress-v1', JSON.stringify(p))
    })
    await page.reload()
    await page.waitForSelector('.mock-run .q-card')
    const said = await page
      .waitForFunction(() => /10 minutes left/.test(document.getElementById('live-region')?.textContent ?? ''), null, { timeout: 8000 })
      .then(() => true)
      .catch(() => false)
    expect(said, `"10 minutes left" is spoken when the timer gets there ("${await liveText(page)}")`)
    noErrors(errs)
    await ctx.close()
  }

  console.log('• the statement drill')
  {
    const { ctx, page, errs, go } = await open({ viewport: LAPTOP })
    await go('/drill', '.drill-card')
    expect((await h1s(page)).length === 1, `one main heading at the start (${JSON.stringify(await h1s(page))})`)
    await page.keyboard.press('t')
    await page.waitForSelector('.drill-reveal')
    expect(await waitLive(page, /^(Right|Not quite): it is /), `the verdict is put into the message area ("${await liveText(page)}")`)
    let f = await focused(page)
    expect(/verdict/.test(f.cls), `focus moves to the verdict, not past it to the Next button (on: ${f.tag} "${f.text}")`)
    expect((await h1s(page)).length === 1, `still one main heading once the intro is put away (${JSON.stringify(await h1s(page))})`)
    await page.keyboard.press('Enter')
    await page.waitForSelector('.drill-buttons')
    f = await focused(page)
    expect(f.heading && /^Statement 2 of \d+/.test(f.text), `Enter goes to the next statement and focus to its heading ("${f.text}")`)
    await go('/drill?mode=count', '.count-card')
    // the one-at-a-time drill's keys must not judge its (hidden) card from this screen
    const judgedBefore = Object.keys((await saved(page)).drill ?? {}).length
    await page.keyboard.press('1')
    await page.keyboard.press('t')
    await page.waitForTimeout(150)
    expect(Object.keys((await saved(page)).drill ?? {}).length === judgedBefore && (await page.locator('.drill-reveal').count()) === 0, 'on the "how many are correct" cards, 1 and T judge nothing behind the scenes')
    await page.keyboard.press('b')
    await page.waitForSelector('.drill-reveal')
    f = await focused(page)
    expect(/verdict/.test(f.cls) && (await waitLive(page, /correct\.$/)), `"how many are correct": the verdict gets focus and is spoken ("${await liveText(page)}")`)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(150)
    f = await focused(page)
    expect(f.heading && /^Card 2 of/.test(f.text), `and the next card’s heading gets focus ("${f.text}")`)
    noErrors(errs)
    await ctx.close()
  }

  console.log('• From the options (the shared pieces work there without changes to its screen)')
  {
    const { ctx, page, errs, go } = await open({ viewport: LAPTOP })
    await go('/options', '.options-hero')
    const start = page.getByRole('button', { name: /Start|Practise/ }).first()
    if (!(await start.count())) console.log('  – no set can be started on this build (locked?): skipped')
    else {
      await start.click()
      await page.waitForSelector('.q-card')
      await page.waitForTimeout(150)
      expect((await h1s(page)).length === 1, `one main heading (${JSON.stringify(await h1s(page))})`)
      if (await page.locator('.recall-gate').count()) await page.getByRole('button', { name: 'Show options' }).click()
      await page.locator('.option').first().focus()
      await page.keyboard.press(' ')
      await page.keyboard.press('1')
      await page.waitForSelector('.answer-panel')
      const f = await focused(page)
      expect(/verdict/.test(f.cls) && (await waitLive(page, /^(Correct|Wrong)/)), `answering puts focus on the verdict and speaks it ("${await liveText(page)}")`)
    }
    noErrors(errs)
    await ctx.close()
  }
}

// =========================================================================================================
// 4. Keyboard: options as one group, shortcuts that can be turned off, a skip link, a reachable scroll area
// =========================================================================================================
if (wants('keys')) {
  console.log('• the options are one group for the keyboard')
  const ids = ['2018-gs-011', '2018-gs-012', '2018-gs-013']
  const blank = { version: 1, attempts: [], q: {}, mocks: [], savedAt: Date.now() }
  {
    const { ctx, page, errs, go } = await open({ viewport: LAPTOP, progress: blank, session: practiceSession(ids) })
    await go('/practice', '.q-card')
    const q = await stem(page)
    const stops = await page.evaluate(() => [...document.querySelectorAll('.option')].map((o) => o.tabIndex))
    expect(JSON.stringify(stops) === '[0,-1,-1,-1]', `only one option is a Tab stop (${JSON.stringify(stops)})`)
    await page.locator('.option').first().focus()
    await page.keyboard.press('ArrowDown')
    let f = await focused(page)
    expect(f.choice === 'b' && (await page.locator('.option').nth(1).getAttribute('aria-checked')) === 'true', `ArrowDown on (a) moves to (b) and chooses it (focus on "${f.choice}")`)
    await page.keyboard.press('ArrowRight')
    f = await focused(page)
    expect(f.choice === 'c' && (await stem(page)) === q, `ArrowRight on an option moves to (c) and stays on the same question (focus on "${f.choice}")`)
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    f = await focused(page)
    expect(f.choice === 'd' && (await stem(page)) === q, `ArrowLeft and ArrowUp go back, and round from (a) to (d) (focus on "${f.choice}")`)
    await page.keyboard.press('Home')
    f = await focused(page)
    expect(f.choice === 'a', `Home goes to the first option (focus on "${f.choice}")`)
    expect((await page.locator('.option[aria-checked=true]').count()) === 1 && JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.option')].map((o) => o.tabIndex))) === '[0,-1,-1,-1]', 'one option is chosen and it is the Tab stop')
    // a letter key while an option has focus: the choice and the focus move together
    await page.keyboard.press('c')
    f = await focused(page)
    expect(f.choice === 'c' && (await page.locator('.option').nth(2).getAttribute('aria-checked')) === 'true', `pressing C chooses (c) and takes focus with it (focus on "${f.choice}")`)
    // away from the options the arrows still change question
    await page.locator('main').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(150)
    expect((await stem(page)) !== q, 'with focus outside the options, ArrowRight still goes to the next question')
    await page.keyboard.press('ArrowLeft')
    await page.waitForTimeout(150)
    expect((await stem(page)) === q, 'and ArrowLeft back')
    // a mouse click on an option does not trap the arrow keys in the group
    await page.locator('.option').nth(1).click()
    expect((await page.locator('.option').nth(1).getAttribute('aria-checked')) === 'true', 'a click chooses the option')
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(150)
    expect((await stem(page)) !== q, 'after choosing with the mouse, ArrowRight goes to the next question as before')
    await page.keyboard.press('ArrowLeft')
    await page.waitForTimeout(150)
    // the old shortcuts
    await page.keyboard.press('a')
    expect((await page.locator('.option').first().getAttribute('aria-checked')) === 'true', 'A still picks (a)')
    await page.keyboard.press('2')
    await page.waitForSelector('.answer-panel')
    expect((await saved(page)).attempts.at(-1)?.confidence === 'fair', '2 still locks it in as "Fairly sure"')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(150)
    expect((await stem(page)) !== q, 'Enter still goes to the next question once answered')
    noErrors(errs)
    await ctx.close()
  }
  {
    // recall first: "Show options" pressed from the keyboard hands focus on to the options
    const { ctx, page, errs, go } = await open({ viewport: LAPTOP, progress: { ...blank, settings: { recall: true } }, session: practiceSession(ids) })
    await go('/practice', '.recall-gate')
    await page.getByRole('button', { name: 'Show options' }).focus()
    await page.keyboard.press('Enter')
    await page.waitForSelector('.option')
    const f = await focused(page)
    expect(f.choice === 'a', `"Show options" from the keyboard moves focus to the first option (focus on ${f.tag} "${f.choice || f.text}")`)
    noErrors(errs)
    await ctx.close()
  }
  {
    // in a mock
    const { ctx, page, errs, go } = await open({ viewport: LAPTOP, progress: { ...blank, mocks: [mockOf('m1', '2024-gs')] } })
    await go('/mock/m1', '.mock-run .q-card')
    await page.locator('.option').first().focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowRight')
    const m = (await saved(page)).mocks[0]
    const first = bank.questions.filter((q) => q.year === 2024 && q.paper === 'gs').sort((a, b) => a.number - b.number)[0]
    expect(m.cursor === 0 && m.answers[first.id] === 'c', `in a mock, arrows on an option move within the question and choose (question ${m.cursor + 1}, answer ${m.answers[first.id]})`)
    await page.locator('.option').nth(1).click()
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(100)
    const m2 = (await saved(page)).mocks[0]
    expect(m2.cursor === 1 && m2.answers[first.id] === 'b', `after a mouse click on (b), ArrowRight goes to question 2 and the answer stays (b) (question ${m2.cursor + 1}, answer ${m2.answers[first.id]})`)
    noErrors(errs)
    await ctx.close()
  }

  console.log('• letter and number shortcuts can be turned off')
  {
    // statement questions answered two days ago (so the drill has cards), nothing due for revision
    const drillable = { ...blank, attempts: bank.questions.filter((q) => q.statements && !ids.includes(q.id)).map((q, i) => ({ qid: q.id, t: Date.now() - 2 * DAY + i, choice: q.answer, correct: true, confidence: 'sure', mode: 'practice' })) }
    const { ctx, page, errs, go } = await open({ viewport: LAPTOP, progress: drillable, session: practiceSession(ids) })
    await go('/me', '.calendar')
    const box = page.getByRole('checkbox', { name: /Keyboard shortcuts/ })
    expect((await box.count()) === 1 && (await box.isChecked()), 'Me has a "Keyboard shortcuts" switch, on to begin with')
    await box.uncheck()
    expect((await saved(page)).settings?.shortcuts === false, 'turning it off is saved')
    await page.reload()
    await page.waitForSelector('.calendar')
    expect(!(await page.getByRole('checkbox', { name: /Keyboard shortcuts/ }).isChecked()), 'and still off after a reload')
    await go('/practice', '.q-card')
    const q = await stem(page)
    await page.keyboard.press('a')
    await page.keyboard.press('b')
    expect((await page.locator('.option[aria-checked=true]').count()) === 0, 'with shortcuts off, A and B choose nothing')
    await page.locator('.option').nth(1).click()
    await page.keyboard.press('1')
    await page.waitForTimeout(150)
    expect((await page.locator('.answer-panel').count()) === 0, 'and 1 does not lock the answer')
    expect((await page.locator('.commit kbd').first().isVisible()) === false, 'the key hints on the buttons are hidden')
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(150)
    expect((await stem(page)) !== q, 'the arrow keys still change question')
    await go('/drill', '.drill-card')
    await page.keyboard.press('t')
    await page.waitForTimeout(150)
    expect((await page.locator('.drill-reveal').count()) === 0, 'in the statement drill T does nothing')
    await page.locator('.drill-yes').focus()
    await page.keyboard.press('Enter')
    await page.waitForSelector('.drill-reveal')
    await page.keyboard.press('Enter')
    await page.waitForSelector('.drill-buttons')
    expect(true, 'while Enter on the button answers, and Enter goes to the next statement')
    await go('/me', '.calendar')
    await page.getByRole('checkbox', { name: /Keyboard shortcuts/ }).check()
    await go('/practice', '.q-card')
    await page.keyboard.press('a')
    expect((await page.locator('.option[aria-checked=true]').count()) === 1, 'turned back on, A picks again')
    noErrors(errs)
    await ctx.close()
  }

  console.log('• a skip link, and a scroll area the keyboard can reach')
  {
    const { ctx, page, errs, go } = await open({ viewport: LAPTOP })
    await go('/', '.mission')
    await page.keyboard.press('Tab')
    let f = await focused(page)
    expect(f.tag === 'a' && /^Skip to/.test(f.text), `the first Tab stop is "${f.text}"`)
    const shown = await page.evaluate(() => {
      const r = document.activeElement.getBoundingClientRect()
      return r.top >= 0 && r.left >= 0 && r.width > 40
    })
    expect(shown, 'it is on screen while it has focus')
    await page.keyboard.press('Enter')
    f = await focused(page)
    expect(f.inMain && (await page.evaluate(() => location.hash)) === '#/', `Enter on it moves focus into the main content and stays on the same screen (focus on ${f.tag} "${f.text.slice(0, 30)}")`)
    await page.keyboard.press('Tab')
    f = await focused(page)
    expect(f.inMain && f.tag !== 'h1', `the next Tab is the first control of the page, past the six tabs (${f.tag} "${f.text.slice(0, 30)}")`)
    noErrors(errs)
    await ctx.close()
  }
  {
    const { ctx, page, errs, go } = await open({ viewport: { width: 320, height: 640 } })
    await go('/me', '.calendar')
    const area = page.locator('[data-scroll-area]').first()
    const a = await area.evaluate((el) => ({ scrolls: el.scrollWidth > el.clientWidth + 1, tab: el.getAttribute('tabindex'), role: el.getAttribute('role'), label: el.getAttribute('aria-label') })).catch(() => null)
    expect(!!a && a.scrolls && a.tab === '0' && a.role === 'region' && !!a.label, `on a narrow phone the marks table scrolls sideways and is a named Tab stop (${JSON.stringify(a)})`)
    if (a) {
      await area.focus()
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(200)
      expect((await area.evaluate((el) => el.scrollLeft)) > 0, 'the arrow keys scroll it')
    }
    noErrors(errs)
    await ctx.close()
    const wide = await open({ viewport: LAPTOP })
    await wide.go('/me', '.calendar')
    const tab = await wide.page.locator('[data-scroll-area]').first().getAttribute('tabindex').catch(() => 'missing')
    expect(tab === null, 'on a wide screen, where the table fits, it is not an extra Tab stop')
    await wide.ctx.close()
  }
}

// =========================================================================================================
// 5. Contrast, measured here (no outside tool): text against what is behind it, opacity included
// =========================================================================================================
/** contrast ratio of the element's text against the nearest solid background behind it */
const contrastOf = (page, selector) =>
  page.evaluate((selector) => {
    const parse = (s) => {
      const m = s.match(/rgba?\(([^)]+)\)/)
      if (m) {
        const p = m[1].split(/[\s,/]+/).map(Number)
        return [p[0], p[1], p[2], p[3] ?? 1]
      }
      const c = s.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/)
      return c ? [c[1] * 255, c[2] * 255, c[3] * 255, c[4] === undefined ? 1 : Number(c[4])] : [0, 0, 0, 0]
    }
    const over = (top, under) => {
      const a = top[3]
      return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1)
    }
    const lum = (c) => {
      const [r, g, b] = c.slice(0, 3).map((v) => {
        v /= 255
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const mix = (c, under, a) => [0, 1, 2].map((k) => c[k] * a + under[k] * (1 - a)).concat(1)
    const one = (el) => {
      const chain = []
      for (let e = el; e; e = e.parentElement) chain.unshift(e)
      // from the page down to the element: what is painted behind the text; an element with opacity fades
      // itself and everything in it towards what was behind it
      let backdrop = [255, 255, 255, 1]
      const faded = []
      for (const e of chain) {
        const cs = getComputedStyle(e)
        if (Number(cs.opacity) < 1) faded.push({ a: Number(cs.opacity), behind: backdrop })
        backdrop = over(parse(cs.backgroundColor), backdrop)
      }
      let text = over(parse(getComputedStyle(el).color), backdrop)
      for (const g of faded.reverse()) {
        text = mix(text, g.behind, g.a)
        backdrop = mix(backdrop, g.behind, g.a)
      }
      const [x, y] = [lum(text), lum(backdrop)].sort((p, q) => q - p)
      return (x + 0.05) / (y + 0.05)
    }
    const els = [...document.querySelectorAll(selector)]
    if (!els.length) return null
    return Math.min(...els.map(one))
  }, selector)

if (wants('contrast')) {
  for (const theme of ['light', 'dark']) {
    console.log(`• contrast, ${theme} theme`)
    const { ctx, page, errs, go } = await open({ theme, session: practiceSession(['2020-gs-076', '2018-gs-011']) })
    const atLeast = async (sel, what, min = 4.5) => {
      const c = await contrastOf(page, sel)
      expect(c !== null && c >= min, `${what}: ${c === null ? 'not found' : c.toFixed(2) + ':1'} (needs ${min}:1)`)
    }
    await go('/options', '.options-hero')
    await atLeast('.options-badge', 'the "not UPSC" badge on From the options')
    await go('/', '.mission')
    if (await page.locator('.options-badge').count()) await atLeast('.options-badge', 'the same badge on Today')
    // on a phone Trends shows a line per row; the year-by-year grid is the laptop's
    await go('/trends', '.heat-list')
    await page.locator('.heat-line summary').first().click()
    await atLeast('.heat-years a span', 'a year in an opened Trends row')
    {
      const lap = await open({ theme, viewport: LAPTOP })
      await lap.go('/trends', 'table.heat')
      const c = await contrastOf(lap.page, '.heat-cell a')
      expect(c !== null && c >= 4.5, `the least readable count in the Trends grids: ${c === null ? 'not found' : c.toFixed(2) + ':1'} (needs 4.5:1)`)
      const emptyTh = await lap.page.evaluate(() => [...document.querySelectorAll('table.heat th')].filter((th) => !th.textContent.trim()).length)
      expect(emptyTh === 0, `no column heading in the Trends grids is empty (${emptyTh} empty)`)
      noErrors(lap.errs)
      await lap.ctx.close()
    }
    await go('/repeats', '.theme-list')
    const levels = await page.evaluate(() => [...document.querySelectorAll('main h1, main h2, main h3, main h4')].map((h) => Number(h.tagName[1])))
    const skips = levels.filter((l, i) => i > 0 && l > levels[i - 1] + 1).length
    expect(levels[0] === 1 && skips === 0, `Repeats: heading levels go down one step at a time (${levels.slice(0, 6).join(', ')}…)`)
    await go('/practice', '.q-card')
    if (await page.locator('.recall-gate').count()) await page.getByRole('button', { name: 'Show options' }).click()
    await page.locator('.judge-row').nth(0).locator('.jb-t').click()
    await page.locator('.judge-row').nth(1).locator('.jb-f').click()
    await page.mouse.move(0, 0)
    await page.waitForTimeout(200)
    expect((await page.locator('.option.is-out').count()) >= 1, 'statement marks strike options out')
    await atLeast('.option.is-out .md', 'the text of a struck-out option')
    await atLeast('.option.is-out .option-key', 'its letter')
    await page.screenshot({ path: path.join(OUT, `struck-out-${theme}.png`) })
    noErrors(errs)
    await ctx.close()
  }
}

// =========================================================================================================
// 6. axe-core on the screens changed here, light and dark, animations settled (only with AXE=…)
// =========================================================================================================
if (wants('axe')) {
  const AXE = process.env.AXE
  if (!AXE || !fs.existsSync(AXE)) console.log('• axe-core: skipped (set AXE=path/to/axe.min.js to run it)')
  else {
    for (const theme of ['light', 'dark']) {
      console.log(`• axe-core, ${theme} theme`)
      const { ctx, page, errs, go } = await open({ theme, progress: seedProgress({ mocks: [mockOf('m1', '2024-gs')] }), session: practiceSession(['2020-gs-076', '2018-gs-011', '2019-gs-020']) })
      const audit = async (state) => {
        await page.mouse.move(0, 0)
        await page.waitForTimeout(350)
        if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: AXE })
        const v = await page.evaluate(async () => {
          const res = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }, resultTypes: ['violations'] })
          return res.violations.map((x) => `${x.id}×${x.nodes.length} (${x.nodes[0].target.join(' ')})`)
        })
        expect(v.length === 0, `${state}: ${v.join('; ') || 'no violations'}`)
      }
      await go('/practice', '.q-card')
      await audit('practice, before answering')
      await page.locator('.judge-row').nth(0).locator('.jb-t').click()
      await page.locator('.judge-row').nth(1).locator('.jb-f').click()
      await audit('practice, statements judged')
      await page.locator('.option').first().click()
      await page.locator('.conf-sure').click()
      await page.waitForSelector('.answer-panel')
      await audit('practice, answered')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowRight')
      await page.waitForSelector('.summary')
      await audit('practice, end of the set')
      await go('/drill', '.drill-card')
      await audit('statement drill')
      await page.locator('.drill-yes').click()
      await page.waitForSelector('.drill-reveal')
      await audit('statement drill, judged')
      await go('/drill?mode=count', '.count-card')
      await audit('"how many are correct" drill')
      await go('/mock/m1', '.mock-run .q-card')
      await page.keyboard.press('b')
      await page.getByRole('button', { name: 'Mark for review' }).click()
      await audit('mock')
      await page.locator('.palette-toggle').click()
      await page.waitForSelector('dialog[open] .palette-grid')
      await audit('mock, list of questions')
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Submit', exact: true }).click()
      await page.waitForSelector('dialog[open]')
      await audit('mock, submit pop-up')
      await page.keyboard.press('Escape')
      await go('/trends', '.heat-list, table.heat')
      await audit('Trends')
      await go('/repeats', '.theme-list')
      await audit('Repeats')
      await go('/me', '.calendar')
      await audit('Me')
      await go('/options', '.options-hero')
      await audit('From the options')
      const start = page.getByRole('button', { name: /Start|Practise/ }).first()
      if (await start.count()) {
        await start.click()
        await page.waitForSelector('.q-card', { timeout: 10000 }).catch(() => {})
        if (await page.locator('.q-card').count()) await audit('From the options, a practice question')
      }
      noErrors(errs)
      await ctx.close()
    }
  }
}

await browser.close()
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed')
process.exit(failed ? 1 : 0)
