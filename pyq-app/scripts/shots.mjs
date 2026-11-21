// Screenshots of every main screen with realistic progress seeded in, for a visual review.
// Usage: node scripts/shots.mjs [baseUrl] [outDir]     (needs the dev or preview server running)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.argv[2] ?? 'http://localhost:5173/'
const OUT = process.argv[3] ?? 'shots'
fs.mkdirSync(OUT, { recursive: true })

const bank = JSON.parse(fs.readFileSync('public/data/bank.json', 'utf8'))
const DAY = 86_400_000
const now = Date.now()
const dayNum = (t) => {
  const d = new Date(t)
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY)
}

// a believable fortnight: ~230 GS answers, stronger in some subjects than others
function seed() {
  let r = 7
  const rand = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648)
  const skill = { polity: 0.82, economy: 0.48, environment: 0.7, geography: 0.6, 'science-tech': 0.55, 'history-modern': 0.75 }
  const attempts = []
  const q = {}
  const gs = bank.questions.filter((x) => x.paper === 'gs' && x.answer && x.year >= 2022 && skill[x.subject] !== undefined)
  gs.slice(0, 230).forEach((x, i) => {
    const daysAgo = [0, 1, 2, 3, 4, 6, 7, 8, 9, 12][i % 10]
    const t = now - daysAgo * DAY - (i % 7) * 600_000
    const correct = rand() < skill[x.subject]
    const wrong = 'abcd'.split('').find((c) => c !== x.answer)
    const confidence = ['sure', 'sure', 'fair', 'fair', 'guess'][i % 5]
    attempts.push({ qid: x.id, t, choice: correct ? x.answer : wrong, correct, confidence, mode: 'practice' })
    if (!correct || confidence === 'guess') q[x.id] = { srs: { box: i % 3, due: dayNum(t) + [1, 3, 7][i % 3] } }
    if (i % 23 === 0) q[x.id] = { ...q[x.id], bookmarked: true }
  })
  attempts.sort((a, b) => a.t - b.t)
  // one finished 2024 mock at roughly 96 marks
  const mockQs = bank.questions.filter((x) => x.paper === 'gs' && x.year === 2024)
  const answers = {}
  mockQs.forEach((x, i) => {
    if (!x.answer || i % 5 === 4) return
    answers[x.id] = i % 3 === 0 ? 'abcd'.split('').find((c) => c !== x.answer) : x.answer
  })
  const mock = { id: '2024-gs-seed', paperKey: '2024-gs', startedAt: now - 3 * DAY, durationMs: 7_200_000, answers, confidence: {}, review: {}, cursor: 0, submittedAt: now - 3 * DAY + 6_300_000 }
  return {
    progress: { version: 1, attempts, q, mocks: [mock], savedAt: now, settings: { dailyGoal: 20, examDate: new Date(now + 186 * DAY).toISOString().slice(0, 10) } },
    session: { kind: 'practice', title: 'Polity · Parliament and legislative procedure', ids: bank.questions.filter((x) => x.subject === 'polity' && x.topic === 'parliament').slice(0, 18).map((x) => x.id), index: 6, answered: {}, back: '/subject/polity' },
  }
}

const data = seed()
const browser = await chromium.launch({ channel: 'chrome', headless: true })

async function ctxFor(viewport, scheme = 'light') {
  const ctx = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: 1 })
  await ctx.addInitScript((d) => {
    if (!localStorage.getItem('pyq-seeded')) {
      localStorage.setItem('pyq-progress-v1', JSON.stringify(d.progress))
      localStorage.setItem('pyq-session', JSON.stringify(d.session))
      localStorage.setItem('pyq-seeded', '1')
    }
  }, data)
  return ctx
}

async function run(tag, viewport, scheme) {
  const ctx = await ctxFor(viewport, scheme)
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const shot = async (name, full = false) => page.screenshot({ path: path.join(OUT, `${tag}-${name}.png`), fullPage: full })
  const go = async (hash, wait) => {
    await page.goto(BASE + '#' + hash)
    await page.waitForSelector(wait)
    await page.waitForTimeout(900)
  }

  await go('/', '.mission')
  await shot('01-today', true)
  await go('/subject/economy', '.topic-card')
  await shot('02-subject', true)

  // practice: fresh question, then a wrong answer, then a right one
  await go('/practice', '.q-card')
  await shot('03-question')
  const first = await page.evaluate(() => JSON.parse(localStorage.getItem('pyq-session')))
  const ansOf = (id) => bank.questions.find((x) => x.id === id).answer
  const a1 = ansOf(first.ids[first.index])
  await page.locator('.option').nth('abcd'.indexOf(a1)).click()
  await page.locator('.conf-sure').click()
  await page.waitForTimeout(700)
  await shot('04-right', true)
  await page.getByRole('button', { name: /Next/ }).click()
  await page.waitForTimeout(300)
  const a2 = ansOf(first.ids[first.index + 1])
  await page.locator('.option').nth('abcd'.indexOf(a2)).click()
  await page.locator('.conf-fair').click()
  await page.waitForTimeout(500)
  await shot('05-run')
  // recall mode
  await page.getByRole('button', { name: /Next/ }).click()
  await page.getByRole('button', { name: /^Recall/ }).click()
  await page.waitForTimeout(300)
  await shot('06-recall')
  await page.getByRole('button', { name: /^Recall/ }).click()
  // jump to the end for the summary
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('pyq-session'))
    s.index = s.ids.length
    localStorage.setItem('pyq-session', JSON.stringify(s))
  })
  await page.reload()
  await page.waitForSelector('.summary')
  await page.waitForTimeout(500)
  await shot('07-summary')

  await go('/mock', '.mock-card')
  await shot('08-mocks', true)
  await page.locator('.mock-card').nth(1).getByRole('button', { name: /Sit/ }).click()
  await page.waitForSelector('.rules')
  await page.waitForTimeout(300)
  await shot('09-mock-start')
  await go('/mock/2024-gs-seed/result', '.result-hero')
  await shot('10-mock-result', true)
  await go('/revision', '.due-card')
  await shot('11-revise', true)
  await go('/me', '.calendar')
  await shot('12-me')
  await go('/bank?subject=polity', '.q-row')
  await shot('13-bank')
  await go('/trends', 'table.heat')
  await shot('14-trends')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  console.log(tag, 'page errors:', errors.length ? errors : 'none', '| sideways overflow px:', overflow)
  await ctx.close()
}

await run('phone', { width: 390, height: 844 }, 'light')
await run('laptop', { width: 1366, height: 860 }, 'light')
await run('dark', { width: 390, height: 844 }, 'dark')
await browser.close()
