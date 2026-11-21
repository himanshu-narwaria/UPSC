// Browser checks for everyday friction and accessibility (second review, section D), on a phone.
// Usage: node scripts/friction-check.mjs        (run `npm run build` first)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const URL_ = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const OUT = path.join(process.cwd(), 'pipeline', 'work', 'tmp', 'friction-check')
fs.mkdirSync(OUT, { recursive: true })
const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8'))
const scorable = (q) => q.answer && q.answerStatus !== 'dropped' && q.answerStatus !== 'missing'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}
const PHONE = { width: 390, height: 844 }
const DAY = 86400000
const fresh = async (viewport = PHONE) => {
  const ctx = await browser.newContext({ viewport })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  return { ctx, page, errs }
}
// six weeks of practice in every GS subject, a few hundred answers
const gs = bank.questions.filter((q) => q.paper === 'gs' && q.year <= 2023 && scorable(q))
const seedAttempts = gs.slice(0, 420).map((q, i) => ({
  qid: q.id,
  t: Date.now() - (42 - (i % 42)) * DAY,
  choice: i % 3 ? q.answer : 'abcd'.split('').find((c) => c !== q.answer),
  correct: !!(i % 3),
  confidence: 'fair',
  mode: 'practice',
}))
const seed = (page, extra = {}) =>
  page.evaluate(
    (p) => localStorage.setItem('pyq-progress-v1', JSON.stringify({ version: 1, q: {}, mocks: [], savedAt: Date.now(), ...p })),
    { attempts: seedAttempts, ...extra },
  )
const screens = async (page, selector) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel)
    return el ? (el.getBoundingClientRect().top + window.scrollY) / window.innerHeight : -1
  }, selector)

{
  console.log('• first visit, and Next within reach after answering')
  const { ctx, page, errs } = await fresh()
  expect(await page.locator('.welcome').isVisible(), 'a first visit explains how the app works')
  await page.getByRole('button', { name: 'Got it' }).click()
  await page.reload()
  await page.waitForSelector('.mission')
  expect((await page.locator('.welcome').count()) === 0, '"Got it" puts it away for good')
  const q = bank.questions.find((x) => x.id === '2018-gs-011')
  await page.evaluate((id) => localStorage.setItem('pyq-session', JSON.stringify({ kind: 'practice', title: 'Check', ids: [id, '2018-gs-012'], index: 0, answered: {}, back: '/' })), q.id)
  await page.goto(URL_ + '#/practice')
  await page.waitForSelector('.q-card')
  await page.keyboard.press('abcd'.split('').find((c) => c !== q.answer))
  await page.locator('.conf-sure').click()
  await page.waitForSelector('.answer-panel')
  await page.waitForTimeout(900)
  const next = await page.getByRole('button', { name: 'Next →' }).boundingBox()
  expect(next && next.y + next.height <= PHONE.height, `Next is on screen after answering (bottom at ${Math.round((next?.y ?? 0) + (next?.height ?? 0))} px)`)
  const verdict = await page.locator('.answer-panel .verdict').boundingBox()
  expect(verdict && verdict.y >= 0 && verdict.y + verdict.height <= PHONE.height, 'the right/wrong verdict is in view')
  await page.screenshot({ path: path.join(OUT, 'answered.png') })
  // the statement truth after answering reads as a fact, not a verdict on the student
  await page.evaluate(() => localStorage.setItem('pyq-session', JSON.stringify({ kind: 'review', title: 'Check', ids: ['2020-gs-076'], index: 0, answered: {}, back: '/' })))
  await page.reload()
  await page.waitForSelector('.judge-truth')
  const truths = await page.locator('.judge-truth').allInnerTexts()
  expect(truths.every((t) => /^(True|False|Matched|Not matched)/.test(t)), `statements show True / False (${truths.join(', ')})`)
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• screens start at the top and name themselves; long pages are shorter')
  const { ctx, page, errs } = await fresh()
  await seed(page)
  await page.goto(URL_ + '#/me')
  await page.reload()
  await page.waitForSelector('h1')
  const backup = await screens(page, '#backup-settings')
  expect(backup > 0 && backup < 8, `Backup and settings starts ${backup.toFixed(1)} screens down on Me (was 11.7)`)
  expect(await page.title() === 'My numbers · Prelims PYQ', `the tab title names the screen ("${await page.title()}")`)
  await page.evaluate(() => window.scrollTo(0, 2500))
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await page.waitForSelector('.mission')
  expect((await page.evaluate(() => window.scrollY)) === 0, 'changing screens starts at the top')
  await page.goto(URL_ + '#/repeats')
  await page.waitForSelector('.theme-list')
  const repeats = await page.evaluate(() => document.documentElement.scrollHeight / window.innerHeight)
  expect(repeats < 25, `What UPSC repeats is ${repeats.toFixed(1)} screens (was 62.6)`)
  await page.goto(URL_ + '#/subject/polity')
  await page.waitForSelector('.topic-list')
  const topicsAt = await screens(page, '.topic-list')
  expect(topicsAt < 2, `a subject's topics start ${topicsAt.toFixed(1)} screens down (was 4.0)`)
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• search finds what a student remembers')
  const { ctx, page, errs } = await fresh()
  const count = async (text) => {
    await page.goto(URL_ + '#/bank?q=' + encodeURIComponent(text))
    await page.waitForSelector('.result-bar')
    return Number(await page.locator('.result-bar strong').first().innerText())
  }
  const co2 = await count('CO2')
  expect(co2 > 0 && co2 === (await count('CO₂')), `"CO2" and "CO₂" find the same ${co2} questions`)
  expect((await count('ecommerce')) === (await count('e-commerce')) && (await count('ecommerce')) > 0, '"ecommerce" finds what "e-commerce" finds')
  const passage = await count('insanitary')
  expect(passage > 0, `a word only in a passage is found (${passage})`)
  const expl = await count('stockholding')
  expect(expl > 0, `a word only in an explanation is found (${expl})`)
  expect(/found in its/.test(await page.locator('.q-list').innerText()), 'and the result says where it was found')
  await page.goto(URL_ + '#/bank?q=' + encodeURIComponent('2019 tiger'))
  await page.waitForSelector('.result-bar')
  const metas = await page.locator('.q-row-meta').allInnerTexts()
  expect(metas.length > 0 && metas.every((m) => m.startsWith('2019')), `"2019 tiger" finds 2019 questions (${metas.length})`)
  // a CSAT word, searched from the GS tab
  const csatWord = await count('above passage')
  expect(csatWord > 0 && /in both papers/.test(await page.locator('.result-bar').innerText()), 'a search covers both papers')
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• starting a new set asks before leaving one half done')
  const { ctx, page, errs } = await fresh()
  await page.evaluate(() =>
    localStorage.setItem('pyq-session', JSON.stringify({ kind: 'practice', title: 'Polity · quick set', ids: ['2018-gs-011', '2018-gs-012', '2018-gs-013', '2018-gs-014'], index: 2, answered: {}, back: '/' })),
  )
  await page.goto(URL_ + '#/subject/economy')
  await page.waitForSelector('.topic-list')
  let asked = ''
  page.once('dialog', async (d) => {
    asked = d.message()
    await d.dismiss()
  })
  await page.getByRole('button', { name: 'Quick 10' }).click()
  await page.waitForTimeout(300)
  expect(/Leave “Polity · quick set” at question 3 of 4/.test(asked), `it asks first: "${asked}"`)
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-session')).title)) === 'Polity · quick set', 'saying no keeps the open set')
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Quick 10' }).click()
  await page.waitForSelector('.q-card')
  expect(/Quick 10/.test(await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-session')).title)), 'saying yes starts the new one')
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• pop-ups, tables, large text, contrast, the drill exit')
  const { ctx, page, errs } = await fresh()
  await page.goto(URL_ + '#/mock')
  await page.waitForSelector('.mock-card')
  await page.locator('.mock-card').first().getByRole('button', { name: /Sit/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').waitFor()
  expect(await page.evaluate(() => !!document.activeElement?.closest('dialog')), 'the mock rules take keyboard focus')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  expect((await page.getByRole('dialog').count()) === 0, 'Escape closes them')
  // a submitted mock: the by-subject table fits a phone
  const paper = bank.questions.filter((q) => q.year === 2024 && q.paper === 'gs').sort((a, b) => a.number - b.number)
  const answers = Object.fromEntries(paper.slice(0, 40).map((q, i) => [q.id, i % 2 ? q.answer : 'abcd'.split('').find((c) => c !== q.answer)]))
  await page.evaluate((answers) => {
    const t = Date.now() - 3 * 3600000
    localStorage.setItem('pyq-progress-v1', JSON.stringify({ version: 1, attempts: [], q: {}, savedAt: Date.now(), mocks: [{ id: 'm1', paperKey: '2024-gs', startedAt: t, durationMs: 7200000, answers, confidence: {}, review: {}, cursor: 0, submittedAt: t + 7000000 }] }))
  }, answers)
  // reload first so the app reads the seeded progress, then open the result
  await page.reload()
  await page.waitForSelector('.mock-card')
  await page.goto(URL_ + '#/mock/m1/result')
  await page.waitForSelector('.result-hero')
  const fits = await page.evaluate(() =>
    [...document.querySelectorAll('.table-wrap')].map((w) => w.scrollWidth - w.clientWidth),
  )
  expect(fits.length > 0 && fits[fits.length - 2] <= 2, `the "By subject" table fits the screen (overflow ${fits.join(', ')} px)`)
  await page.screenshot({ path: path.join(OUT, 'mock-result.png'), fullPage: true })
  // 200% text: every tab can still be reached
  await page.goto(URL_ + '#/')
  await page.waitForSelector('.mission')
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  await page.getByRole('link', { name: 'Me', exact: true }).click()
  await page.waitForSelector('h1')
  expect((await page.title()).startsWith('My numbers'), 'at 200% text the Me tab can still be reached')
  // contrast of the controls the review measured
  const ratio = await page.evaluate(() => {
    const lum = (css) => {
      // "rgb(r, g, b)" in 0–255, or "color(srgb r g b)" in 0–1 (what color-mix() computes to)
      const nums = css.match(/\d*\.?\d+/g).map(Number)
      const ch = css.startsWith('color(') ? nums.slice(0, 3) : nums.slice(0, 3).map((v) => v / 255)
      const [r, g, b] = ch.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)
    const sel = document.querySelector('select')
    const border = getComputedStyle(sel).borderTopColor
    const probe = document.createElement('button')
    probe.className = 'btn conf conf-fair'
    probe.textContent = 'Fairly sure'
    document.body.appendChild(probe)
    const fair = cr(getComputedStyle(probe).color, getComputedStyle(probe).backgroundColor)
    probe.remove()
    return { field: cr(border, 'rgb(255, 255, 255)'), fair }
  })
  expect(ratio.field >= 3, `field borders reach 3:1 (${ratio.field.toFixed(2)})`)
  expect(ratio.fair >= 4.5, `"Fairly sure" text reaches 4.5:1 (${ratio.fair.toFixed(2)})`)
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

{
  console.log('• the drill has a way out')
  const { ctx, page, errs } = await fresh()
  const ids = bank.questions.filter((q) => q.statements).map((q) => q.id)
  await page.evaluate((ids) => {
    const t = Date.now() - 2 * 86400000
    localStorage.setItem('pyq-progress-v1', JSON.stringify({ version: 1, q: {}, mocks: [], savedAt: Date.now(), attempts: ids.map((qid, i) => ({ qid, t: t + i, choice: 'a', correct: false, confidence: 'fair', mode: 'practice' })) }))
  }, ids)
  await page.goto(URL_ + '#/drill')
  await page.reload()
  await page.waitForSelector('.drill-card')
  await page.locator('.drill-yes').click()
  await page.waitForSelector('.drill-reveal')
  await page.getByRole('button', { name: /^Next/ }).click()
  await page.getByRole('link', { name: 'Exit' }).click()
  await page.waitForSelector('.mission')
  expect(true, 'Exit in the middle of a round goes back to Today')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow <= 0, 'no sideways scroll')
  expect(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
  await ctx.close()
}

await browser.close()
console.log(failed ? `\n${failed} check(s) failed` : '\nall friction checks passed')
process.exit(failed ? 1 : 0)
