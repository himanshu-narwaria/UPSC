// Browser checks for the UX review's fixes (docs/ux-review/UX-CRITIQUE-AND-PLAN.md), so a fixed flaw cannot
// come back. Phase 1: the tab bar on a 320 px phone, the reading width on a laptop, the quiet Submit in a mock,
// 44 px touch targets and a 13 px text floor on a phone, the "Asked" icon, "Tap" on touch screens.
// Phase 2: Today's first screen, the Question bank's filter sheet, Trends on a phone, Revise's explanation,
// the statement judge's height, a barely-sat mock's result, and one Bookmark control in practice.
// Phase 3: type, corner and colour tokens; card edges only for subjects; a colour dot for a subject; empty
// states that say what will fill them; Me in two parts; one-sentence intros; the plan as the largest type.
// Usage: node scripts/ux-check.mjs          (run `npm run build` first)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { threeMonthStudent } from './r3-learning-seed.mjs'

const URL_ = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const OUT = path.join('pipeline', 'work', 'tmp', 'ux-check')
fs.mkdirSync(OUT, { recursive: true })
const m3 = threeMonthStudent()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
const expect = (ok, msg, detail = []) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
  if (!ok) for (const d of detail.slice(0, 12)) console.log('      ' + d)
}

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
const SMALL = { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
const LAPTOP = { viewport: { width: 1280, height: 800 } }

async function open(device) {
  const ctx = await browser.newContext(device)
  const page = await ctx.newPage()
  page.on('dialog', (d) => d.accept())
  await page.goto(URL_ + '#/')
  await page.waitForSelector('body')
  await page.evaluate(
    ([p, o]) => {
      localStorage.setItem('pyq-progress-v1', JSON.stringify(p))
      localStorage.setItem('pyq-options-v1', JSON.stringify(o))
      localStorage.setItem('pyq-welcome', 'done')
    },
    [m3.prog, m3.opt],
  )
  await page.reload()
  await page.waitForSelector('.mission')
  return { ctx, page }
}
async function go(page, route) {
  await page.goto(URL_ + route)
  await page.waitForTimeout(600)
}
async function startSet(page) {
  await go(page, '#/')
  await page.getByRole('button', { name: "Start today's set" }).click()
  await page.waitForSelector('.q-card')
  await page.waitForTimeout(300)
}
async function startMock(page) {
  await go(page, '#/mock')
  await page.getByRole('button', { name: 'Sit this paper' }).nth(2).click()
  await page.getByRole('button', { name: 'Start the 2-hour timer' }).click()
  await page.waitForSelector('.mock-run .q-card')
}

// every control a finger has to hit, with its tap area (an absolutely placed ::after widens it); a link inside a
// sentence is exempt, as in WCAG 2.5.8
function targets() {
  const out = []
  const vis = (e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed'
  for (const e of document.querySelectorAll('button, a[href], summary, select, input:not([type=hidden]), [role=button], [role=tab]')) {
    if (!vis(e) || e.closest('.sr-only') || e.classList.contains('skip-link') || e.closest('[aria-hidden=true]')) continue
    // a box inside its label is tapped through the whole label
    const r = (e.tagName === 'INPUT' && e.closest('label') ? e.closest('label') : e).getBoundingClientRect()
    if (!r.width || !r.height) continue
    const parent = e.parentElement
    const ownText = parent ? [...parent.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim() : ''
    const inSentence = ownText.length > 0 && ['A', 'BUTTON'].includes(e.tagName) && getComputedStyle(e).display === 'inline'
    if (inSentence) continue
    let h = r.height
    let w = r.width
    const a = getComputedStyle(e, '::after')
    if (a.content !== 'none' && a.position === 'absolute') {
      h += Math.max(0, -parseFloat(a.top) || 0) + Math.max(0, -parseFloat(a.bottom) || 0)
      w += Math.max(0, -parseFloat(a.left) || 0) + Math.max(0, -parseFloat(a.right) || 0)
    }
    if (h < 44 - 0.5 || w < 44 - 0.5) out.push(`${(e.innerText || e.getAttribute('aria-label') || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 32)} [${e.tagName.toLowerCase()}.${[...e.classList].join('.')}] ${Math.round(w)}x${Math.round(h)}`)
  }
  return out
}
// visible text under 13 px (0.8rem, 12.8 px, counts as 13); the tab's count badge (12 px) and keyboard hints are exempt
function smallText() {
  const out = new Map()
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (w.nextNode()) {
    const el = w.currentNode.parentElement
    if (!el || !w.currentNode.textContent.trim() || el.offsetParent === null) continue
    if (el.closest('.sr-only, .badge, kbd, svg, [aria-hidden=true]')) continue
    const fs = parseFloat(getComputedStyle(el).fontSize)
    if (fs < 12.75) out.set(`${w.currentNode.textContent.trim().slice(0, 30)} [${el.tagName.toLowerCase()}.${[...el.classList].join('.')}]`, fs.toFixed(1))
  }
  return [...out.entries()].map(([k, v]) => `${k} ${v}px`)
}

const SCREENS = [
  ['Today', '#/'],
  ['Questions', '#/bank'],
  ['Subject', '#/subject/polity'],
  ['Revise', '#/revision'],
  ['Mocks', '#/mock'],
  ['Trends', '#/trends'],
  ['From the options', '#/options'],
  ['Me', '#/me'],
]

// ---------------------------------------------------------------- 1. the tab bar on a 320 px phone
console.log('• a 320 px phone')
{
  const { ctx, page } = await open(SMALL)
  for (const [name, route] of SCREENS) {
    await go(page, route)
    const r = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      tabs: [...document.querySelectorAll('.nav-tab')].map((t) => {
        const b = t.getBoundingClientRect()
        return { label: t.innerText.split('\n')[0], left: b.left, right: b.right }
      }),
    }))
    const out = r.tabs.filter((t) => t.left < -0.5 || t.right > 320.5)
    expect(out.length === 0 && r.tabs.length === 6, `${name}: all six tabs lie on the screen`, out.map((t) => `${t.label}: ${Math.round(t.left)}-${Math.round(t.right)}`))
    expect(r.scroll <= 320, `${name}: nothing scrolls sideways (${r.scroll}px)`)
  }
  const badge = await page.evaluate(() => {
    const b = document.querySelector('.nav-tab .badge')
    if (!b) return null
    const t = b.closest('.nav-tab').getBoundingClientRect()
    const r = b.getBoundingClientRect()
    return { inside: r.left >= t.left - 0.5 && r.right <= t.right + 0.5, text: b.textContent }
  })
  expect(badge !== null && badge.inside, `the Revise count (${badge?.text}) stays inside its own tab`)
  await page.screenshot({ path: path.join(OUT, 'small-me.png') })
  // with large text the bar still scrolls rather than cutting a label off
  await page.evaluate(() => (document.documentElement.style.fontSize = '150%'))
  await page.waitForTimeout(200)
  const big = await page.evaluate(() =>
    [...document.querySelectorAll('.nav-tab')].every((t) => {
      const r = document.createRange()
      r.selectNodeContents(t.firstChild)
      return r.getBoundingClientRect().width <= t.clientWidth + 1
    }),
  )
  expect(big, 'at 150% text every tab label is whole (the bar scrolls instead)')
  await ctx.close()
}

// ---------------------------------------------------------------- 2. a laptop: reading width and the mock
console.log('• a laptop')
{
  const { ctx, page } = await open(LAPTOP)
  await startSet(page)
  const passage = await page.locator('.q-layout.has-passage').count()
  const w = await page.locator('.q-card').first().evaluate((e) => e.getBoundingClientRect().width)
  expect(passage > 0 || w <= 760, `a question without a passage is read in a column of at most 760 px (${Math.round(w)})`)
  await page.screenshot({ path: path.join(OUT, 'laptop-practice.png') })
  await startMock(page)
  const mw = await page.locator('.mock-run .q-card').first().evaluate((e) => e.getBoundingClientRect().width)
  expect(mw <= 790, `a mock question is read in a column of at most 790 px (${Math.round(mw)})`)
  const submit = page.locator('.mock-bar').getByRole('button', { name: 'Submit', exact: true })
  expect((await submit.getAttribute('class')).includes('btn-quiet'), 'the Submit beside the clock is a quiet button, not the loudest on screen')
  await page.locator('.palette .palette-grid button').last().click()
  await page.waitForTimeout(300)
  expect(await page.getByRole('button', { name: 'Submit paper' }).isVisible(), 'on the last question "Next" becomes "Submit paper"')
  await page.getByRole('button', { name: 'Submit paper' }).click()
  expect(await page.getByRole('heading', { name: 'Submit this paper?' }).isVisible(), 'and it asks first')
  await page.screenshot({ path: path.join(OUT, 'laptop-mock-last.png') })
  await ctx.close()
}

// ---------------------------------------------------------------- 3. a phone: touch targets and text size
console.log('• a phone (touch)')
{
  const { ctx, page } = await open(PHONE)
  const all = []
  for (const [name, route] of SCREENS) {
    await go(page, route)
    const small = await page.evaluate(targets)
    expect(small.length === 0, `${name}: every control is at least 44 px to tap`, small)
    const tiny = await page.evaluate(smallText)
    expect(tiny.length === 0, `${name}: no text under 13 px`, tiny)
    all.push(name)
    await page.screenshot({ path: path.join(OUT, `phone-${route.replace(/[#/?=]/g, '') || 'today'}.png`), fullPage: true })
  }
  await startSet(page)
  for (const [name, fn] of [
    ['a practice question', targets],
    ['a practice question: text', smallText],
  ]) {
    const r = await page.evaluate(fn)
    expect(r.length === 0, `${name}: ${fn === targets ? 'every control is at least 44 px to tap' : 'no text under 13 px'}`, r)
  }
  await page.screenshot({ path: path.join(OUT, 'phone-practice.png'), fullPage: true })
  await startMock(page)
  const r = await page.evaluate(targets)
  expect(r.length === 0, 'a mock question: every control is at least 44 px to tap', r)
  await page.screenshot({ path: path.join(OUT, 'phone-mock.png'), fullPage: true })

  // the frequency of a topic is not drawn with the streak's flame
  await go(page, '#/subject/polity')
  const flames = await page.locator('.heat-chip svg.flame:not(.freq)').count()
  const freq = await page.locator('.heat-chip svg.freq').count()
  expect(flames === 0 && freq > 0, `"Asked" chips use the frequency bars, not the streak's flame (${freq} bars, ${flames} flames)`)
  await go(page, '#/trends')
  expect(await page.getByText('Open a line, then tap a year to see its questions.', { exact: false }).isVisible(), 'Trends says "tap" on a touch screen')
  await ctx.close()
}

// ---------------------------------------------------------------- 4. phase 2: Today says what to do first
console.log('• phase 2: Today')
{
  const { ctx, page } = await open(PHONE)
  await go(page, '#/')
  const r = await page.evaluate(() => {
    const start = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === "Start today's set")
    return { bottom: start ? Math.round(start.getBoundingClientRect().bottom) : null, why: !!document.querySelector('.mission details.plan-why') }
  })
  // it ended about 640 px down before phase 2 (the tab bar starts near 784 px); 512 after it
  expect(r.bottom !== null && r.bottom <= 520, `on a 390 px phone "Start today's set" ends within the first 520 px (${r.bottom})`)
  expect(r.why, 'the arithmetic behind the plan waits under "Why this plan?"')
  const visible = await page.locator('.mission').innerText()
  expect(!/will not catch up|fall due each day/.test(visible), 'the card itself carries no pace arithmetic until opened')
  await page.locator('.plan-why > summary').click()
  expect(/fall due each day|keeping pace|back on schedule/.test(await page.locator('.mission').innerText()), 'opening it shows the outlook')
  const line = await page.locator('.plan-line').innerText()
  expect(/\(\+\d+ CSAT\)/.test(line), `the line under the card explains the Revise count with both papers ("${line.replace(/\s+/g, ' ')}")`)
  await page.screenshot({ path: path.join(OUT, 'phase2-today.png') })
  await ctx.close()
}

// ---------------------------------------------------------------- 5. phase 2: the other screens
console.log('• phase 2: Question bank on a phone')
{
  const { ctx, page } = await open(PHONE)
  await go(page, '#/bank')
  const first = await page.evaluate(() => Math.round(document.querySelector('.q-row')?.getBoundingClientRect().top ?? 9999))
  expect(first < 844 - 120, `the first question starts ${first} px down, inside the first screen`)
  expect((await page.locator('.filters .chips').count()) === 0, 'the year and status chips wait in the Filters sheet')
  await page.getByRole('button', { name: /^Filters/ }).click()
  await page.waitForSelector('dialog[open] .chips')
  await page.locator('dialog[open] .chips').first().getByRole('button', { name: '2024', exact: true }).click()
  await page.waitForTimeout(400)
  const show = await page.locator('dialog[open] .modal-foot .btn').innerText()
  expect(/^Show \d+ questions?$/.test(show), `the sheet ends with "${show}"`)
  await page.locator('dialog[open] .modal-foot .btn').click()
  await page.waitForTimeout(300)
  const btn = await page.getByRole('button', { name: /^Filters/ }).innerText()
  expect(btn === 'Filters (1)', `the button counts what is on ("${btn}")`)
  const chip = page.getByRole('button', { name: 'Remove the filter 2024' })
  expect(await chip.isVisible(), 'the year shows as a chip that removes it')
  await page.screenshot({ path: path.join(OUT, 'phase2-bank.png') })
  await chip.click()
  await page.waitForTimeout(400)
  expect((await page.getByRole('button', { name: /^Filters/ }).innerText()) === 'Filters', 'and taking it off clears the count')
  await ctx.close()
}
{
  const { ctx, page } = await open(LAPTOP)
  await go(page, '#/bank')
  expect((await page.locator('.filters .chips').count()) === 2 && (await page.getByRole('button', { name: /^Filters/ }).count()) === 0, 'on a laptop the filters stay in the page')
  await ctx.close()
}

console.log('• phase 2: Trends')
{
  const { ctx, page } = await open(PHONE)
  await go(page, '#/trends')
  expect((await page.locator('table.heat').count()) === 0 && (await page.locator('.heat-list').count()) === 3, 'on a phone each grid is a list of lines, not an 11-column table')
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  expect(!wide, 'nothing scrolls sideways')
  await page.locator('.heat-line summary').first().click()
  const years = await page.locator('.heat-line[open] .heat-years li').count()
  expect(years >= 10, `opening a line shows every year (${years})`)
  await page.screenshot({ path: path.join(OUT, 'phase2-trends-phone.png'), fullPage: true })
  await page.locator('.heat-line[open] .heat-years a').first().click()
  await page.waitForSelector('.result-bar')
  expect(/#\/bank\?/.test(page.url()) && /year=/.test(page.url()), 'a year opens those questions')
  await ctx.close()
  for (const width of [700, 1280]) {
    const c = await open({ viewport: { width, height: 800 } })
    await go(c.page, '#/trends')
    const r = await c.page.evaluate(() =>
      [...document.querySelectorAll('.heat-wrap')].map((w) => ({ scrolls: w.scrollWidth > w.clientWidth + 1, hint: w.nextElementSibling?.classList.contains('scroll-hint') ?? false })),
    )
    const bad = r.filter((x) => x.scrolls && !x.hint).length
    expect(r.length === 3 && bad === 0, `at ${width} px every grid shows all its columns or says it scrolls (${r.filter((x) => x.scrolls).length} scroll, ${bad} without a cue)`)
    if (width === 700) await c.page.screenshot({ path: path.join(OUT, 'phase2-trends-700.png') })
    await c.ctx.close()
  }
}

console.log('• phase 2: Revise, the statement judge, practice tools')
{
  const { ctx, page } = await open(PHONE)
  await go(page, '#/revision')
  expect(await page.locator('details.how-revision').evaluate((d) => d.open), '"How revision works" is open on the first visit')
  await go(page, '#/')
  await go(page, '#/revision')
  expect(!(await page.locator('details.how-revision').evaluate((d) => d.open)), 'and closed after that')
  // a Statement-I/II question with its statement marks: option A within 1.2 screens
  await page.evaluate(() =>
    localStorage.setItem('pyq-session', JSON.stringify({ kind: 'practice', title: 'Check', ids: ['2023-gs-076'], index: 0, answered: {}, back: '/' })),
  )
  await go(page, '#/practice')
  await page.waitForSelector('.q-card')
  if (await page.locator('.recall-gate').count()) await page.getByRole('button', { name: 'Show options' }).click()
  const a = await page.evaluate(() => Math.round(document.querySelector('.option')?.getBoundingClientRect().top ?? 9999))
  expect(a < 844 * 1.2, `a long Statement-I/II question shows option A at ${a} px (under ${Math.round(844 * 1.2)})`)
  await page.screenshot({ path: path.join(OUT, 'phase2-statement.png'), fullPage: true })
  await page.locator('.option').first().click()
  const conf = page.locator('.conf-fair')
  if (await conf.count()) await conf.click()
  await page.waitForSelector('.answer-panel')
  const tools = await page.locator('.tools-row').innerText()
  expect(!/Bookmark/.test(tools) && (await page.getByRole('button', { name: 'Bookmark', exact: true }).count()) === 1, `one Bookmark control: the ☆ in the header (tools: "${tools.replace(/\s+/g, ' ')}")`)
  await ctx.close()
}

console.log('• phase 2: a barely-sat mock')
{
  const { ctx, page } = await open(PHONE)
  await startMock(page)
  await page.locator('.option').first().click()
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByRole('button', { name: 'Submit and see score' }).click()
  await page.waitForSelector('.result-hero')
  const h1 = await page.locator('.result-hero h1').innerText()
  expect(h1 === 'Too short to measure', `one answer gets no verdict ("${h1}")`)
  expect((await page.locator('.cut-bar').count()) === 0 && (await page.getByText('What this mock says').count()) === 0, 'no cut-off bar and no analysis')
  const zero = await page.evaluate(() => [...document.querySelectorAll('table.data tbody tr')].filter((tr) => [...tr.querySelectorAll('td')].slice(0, 2).every((td) => td.textContent.trim() === '0')).length)
  expect(zero === 0, `no table row of zeros (${zero})`)
  await page.screenshot({ path: path.join(OUT, 'phase2-mock-short.png'), fullPage: true })
  const url = page.url()
  const id = decodeURIComponent(url.match(/#\/mock\/([^/]+)\/result/)[1])
  await page.getByRole('button', { name: /^Discard this mock/ }).click()
  await page.waitForSelector('.mock-card')
  const gone = await page.evaluate((id) => !JSON.parse(localStorage.getItem('pyq-progress-v1')).mocks.some((m) => m.id === id), id)
  expect(gone, 'Discard takes it away and goes back to Mocks')
  await ctx.close()
}
{
  // a mock sat in full: the score is drawn on the bar, as a dot labelled "You", even below zero
  const { ctx, page } = await open(PHONE)
  const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8'))
  const paper = bank.questions.filter((q) => q.year === 2018 && q.paper === 'gs')
  const answers = Object.fromEntries(paper.slice(0, 50).map((q) => [q.id, 'abcd'.split('').find((c) => c !== q.answer) ?? 'a']))
  await page.evaluate((answers) => {
    const p = JSON.parse(localStorage.getItem('pyq-progress-v1'))
    const t = Date.now() - 3 * 3600000
    p.mocks.push({ id: 'ux-neg', paperKey: '2018-gs', startedAt: t, durationMs: 7200000, answers, confidence: {}, review: {}, cursor: 0, submittedAt: t + 7000000 })
    localStorage.setItem('pyq-progress-v1', JSON.stringify(p))
  }, answers)
  await page.reload()
  await go(page, '#/mock/ux-neg/result')
  await page.waitForSelector('.result-hero')
  const you = await page.locator('.cut-bar .cut-you').innerText()
  expect(/^You -/.test(you), `a negative score is still drawn on the bar ("${you}")`)
  await page.locator('.result-hero').screenshot({ path: path.join(OUT, 'phase2-mock-negative.png') })
  await ctx.close()
}

// ---------------------------------------------------------------- 6. phase 3: the design system and copy
console.log('• phase 3: tokens in the stylesheet')
{
  const css = fs.readFileSync(path.join('src', 'styles.css'), 'utf8')
  // the stylesheets each review stream added (src/styles/*.css) are held to the same tokens
  const others = fs.readdirSync(path.join('src', 'styles')).filter((f) => f.endsWith('.css')).map((f) => fs.readFileSync(path.join('src', 'styles', f), 'utf8')).join('\n')
  const all = css + '\n' + others
  // (an em size scales with its parent, a decoration such as a fold arrow, so only rem and px count)
  const sizes = [...all.matchAll(/font(?:-size)?:[^;]*?\b(\d*\.?\d+(?:rem|px))\b[^;]*;/g)]
    .map((m) => m[0])
    .filter((d) => !/var\(--fs-/.test(d) && !/clamp\(/.test(d) && !/^font: *\d+(\.\d+)?px\/[\d.]+ var\(--body\)/.test(d))
  expect(sizes.length === 1 && /0\.75rem/.test(sizes[0]), `every font size is on the type scale but the tab badge (${sizes.length} off it)`, sizes)
  const radii = [...all.matchAll(/border-radius: *([^;]+);/g)].map((m) => m[1]).filter((v) => !v.split(/\s+/).every((x) => /^var\(--r-|^0$|^50%$|^28%$/.test(x)))
  expect(radii.length === 0, `every corner uses a radius token (${radii.length} do not)`, radii)
  const tokens = css.slice(0, css.indexOf('/* ---------- base ---------- */'))
  const rest = (css.slice(css.indexOf('/* ---------- base ---------- */')) + others).replace(/mask-image:[^;]+;/g, '')
  const raw = rest.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g) ?? []
  expect(raw.length === 0 && tokens.length > 0, `colours are set only in the token blocks at the top (${raw.length} elsewhere)`, raw)
}

console.log('• phase 3: card edges, subject marks, empty states, Today')
{
  // a new student: nothing answered yet
  const ctx = await browser.newContext(PHONE)
  const page = await ctx.newPage()
  await page.goto(URL_ + '#/')
  await page.evaluate(() => localStorage.setItem('pyq-welcome', 'done'))
  await page.reload()
  await page.waitForSelector('.mission')
  const tiles = await page.locator('.quick-tile strong').allInnerTexts()
  expect(!tiles.includes('0'), `no quick tile shows a large 0 (${tiles.join(' | ')})`)
  expect((await page.locator('.subject-card .ring').count()) === 0, 'subject cards show no 0% rings before the first answer')
  expect((await page.locator('.subject-badge').count()) === 0, 'no two-letter subject tiles')
  const sizes = await page.evaluate(() => ({
    hello: parseFloat(getComputedStyle(document.querySelector('.hello h1')).fontSize),
    plan: parseFloat(getComputedStyle(document.querySelector('.mission-head h2')).fontSize),
    biggest: Math.max(...[...document.querySelectorAll('main h1, main h2, main h3, main p, main a, main button')].map((e) => parseFloat(getComputedStyle(e).fontSize))),
  }))
  expect(sizes.plan > sizes.hello && sizes.plan >= sizes.biggest, `the plan's headline is the largest type on Today (${sizes.plan} px; greeting ${sizes.hello} px)`)
  await page.screenshot({ path: path.join(OUT, 'phase3-today-new.png'), fullPage: true })
  await ctx.close()
}
{
  const { ctx, page } = await open(PHONE)
  const stripes = async () =>
    page.evaluate(() => {
      const callouts = '.status-note, .fresh-note, .sweep, .judge-row, .plan-more, .heat-line-name, .recall-gate'
      const out = []
      for (const e of document.querySelectorAll('main *')) {
        if (e.closest(callouts)) continue
        const cs = getComputedStyle(e)
        for (const side of ['Left', 'Top']) {
          const w = parseFloat(cs[`border${side}Width`])
          if (w >= 3 && cs[`border${side}Style`] !== 'none' && !e.closest('[style*="--subj"]'))
            out.push(`${e.tagName.toLowerCase()}.${[...e.classList].join('.')} ${side.toLowerCase()} ${w}px`)
        }
      }
      return out
    })
  for (const [name, route] of [
    ['Today', '#/'],
    ['Revise', '#/revision'],
    ['Mocks', '#/mock'],
    ['From the options', '#/options'],
    ['Repeats', '#/repeats'],
    ['Me', '#/me'],
  ]) {
    await go(page, route)
    const r = await stripes()
    expect(r.length === 0, `${name}: a coloured card edge always means a subject (${r.length} that do not)`, r)
  }
  await go(page, '#/subject/polity')
  expect((await page.locator('.subject-hero h1 .subject-dot').count()) === 1, 'a subject page marks its subject with a colour dot in the heading')

  // Me: numbers first (paper switch at the top), then Settings with the plan in it
  await go(page, '#/me')
  const order = await page.evaluate(() => {
    const all = [...document.querySelectorAll('main .seg, main h1, main h2')]
    const at = (pred) => all.findIndex(pred)
    return {
      seg: at((e) => e.classList.contains('seg')),
      weeks: at((e) => /Last 12 weeks/.test(e.textContent)),
      settings: at((e) => e.tagName === 'H1' && e.textContent.trim() === 'Settings'),
      plan: at((e) => e.textContent.trim() === 'My plan'),
    }
  })
  expect(order.seg >= 0 && order.seg < order.weeks, 'Me: the GS/CSAT switch is at the top of the numbers')
  expect(order.settings > order.weeks && order.plan > order.settings, 'Me: daily goal and exam date are under Settings, in "My plan"')
  await go(page, '#/me?at=plan')
  await page.waitForTimeout(400)
  const top = await page.evaluate(() => Math.round(document.getElementById('my-plan').getBoundingClientRect().top))
  expect(top >= 0 && top < 300, `"Change your goal" on Today opens Me at the plan (${top} px from the top)`)

  // intros: one sentence, or two short ones, with the rest behind "How this works" or "Why?"
  for (const [name, route] of [
    ['Mocks', '#/mock'],
    ['From the options', '#/options'],
    ['Repeats', '#/repeats'],
    ['Statement drill', '#/drill'],
    ['Trends', '#/trends'],
  ]) {
    await go(page, route)
    const lede = (await page.locator('main .lede').first().innerText()).trim()
    const sentences = lede.split(/(?<=[.?!])\s+/).length
    expect(sentences <= 2 && lede.length <= 170, `${name}: the intro is short (${sentences} sentence${sentences > 1 ? 's' : ''}, ${lede.length} characters)`)
  }
  await ctx.close()
}

await browser.close()
console.log(failed ? `\n${failed} check(s) failed.` : '\nall checks passed - screenshots in ' + OUT)
process.exit(failed ? 1 : 0)
