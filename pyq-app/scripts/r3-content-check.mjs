// Third-review checks for the "From the options" content (stream `content`).
//   1. the corrected questions say what they should, and nothing still carries the phrases the review found wrong
//   2. the options build passes its checks, and the balance check fails on a skewed set (it cannot regress)
//   3. every question has a leak verdict
//   4. the student-flag loop works end to end on a throwaway copy: flags file -> plan -> revision -> check ->
//      accept -> outcome (a flag on a rewritten question follows it to its new id)
//   5. in the built app (file://) the rewritten questions open and read properly at phone width, and a saved
//      set that still names a replaced id does not break
// Usage: node scripts/r3-content-check.mjs [outDir]     (run pipeline/build_options.py and `npm run build` first)
//        PYTHON=<path to python> overrides the interpreter (default: the nearest pipeline/.venv)
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const OUT = process.argv[2] ?? 'shots'
fs.mkdirSync(OUT, { recursive: true })
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))

// ---------------------------------------------------------------- python
function findPython() {
  if (process.env.PYTHON) return process.env.PYTHON
  let dir = process.cwd()
  for (let i = 0; i < 8; i++) {
    for (const rel of ['pipeline/.venv/Scripts/python.exe', 'pyq-app/pipeline/.venv/Scripts/python.exe', 'pipeline/.venv/bin/python']) {
      const p = path.join(dir, rel)
      if (fs.existsSync(p)) return p
    }
    dir = path.dirname(dir)
  }
  return 'python'
}
const PY = findPython()
function py(cwd, args) {
  try {
    return { code: 0, out: execFileSync(PY, ['-I', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }) }
  } catch (e) {
    return { code: e.status ?? 1, out: String(e.stdout ?? '') + String(e.stderr ?? '') }
  }
}

// ---------------------------------------------------------------- 1. the corrected content
console.log('• corrected questions')
const all = [2026, 2025].flatMap((y) => readJson(`data/option-questions/${y}-gs.json`).questions)
const byId = new Map(all.map((q) => [q.id, q]))
const text = (q) => [q.stem, ...Object.values(q.options), q.explanation].join('\n')
expect(all.length === 570, `570 questions of 2025 and 2026 in data (${all.length})`)

const gonePhrases = [
  'the maximum subsidy a household can get is ₹78,000',
  'the first rail link between Bangladesh and India',
  'drug law enforcement sits in the Home Ministry',
  'Angel funds are a sub-category of venture capital funds',
  'venture capital funds (including angel funds)',
  'no substitute for it is known',
  'based on its MTSAT satellites',
  'Statement II explains Statement I. Hence (a).\n\n*Made from Statement I of UPSC 2025 GS Q7.*',
]
for (const phrase of gonePhrases) {
  const hit = all.filter((q) => text(q).includes(phrase)).map((q) => q.id)
  expect(hit.length === 0, `no question still says "${phrase.split('\n')[0].slice(0, 60)}"` + (hit.length ? ': ' + hit.join(', ') : ''))
}
const replaced = { ...readJson('pipeline/work/option-questions/rejected/2026-revise-r3.json').replaced, ...readJson('pipeline/work/option-questions/rejected/2025-revise-r3.json').replaced }
expect(Object.keys(replaced).length === 17, `17 questions were rewritten under new ids (${Object.keys(replaced).length})`)
expect(Object.entries(replaced).every(([o, n]) => !byId.has(o) && byId.has(n)), 'each old id is gone and its new id exists')
const solar = byId.get('op-2025-gs-070-3-2')
expect(!!solar && solar.answer === 'd' && /special category/.test(solar.stem) && /85,800/.test(solar.explanation) && solar.asOf === 'December 2026',
  'PM Surya Ghar: tests the special-category rate, explains ₹78,000 and ₹85,800, dated')
const deb = byId.get('op-2025-gs-007-I-2')
expect(!!deb && deb.answer === 'c' && /appropriation of the profits of a company and not a charge/.test(deb.stem), 'debenture interest: Statement II is plainly false, key (c)')
const angel = byId.get('op-2025-gs-001-II-1')
expect(!!angel && angel.answer === 'a' && /Category I AIF – Angel Funds/.test(angel.explanation) && !!angel.asOf && angel.facts.some((f) => /sep-2025/.test(f.basis)),
  'angel funds: same id and key, explanation and source follow SEBI\'s September 2025 circular, dated')
const rail = byId.get('op-2026-gs-066-3-2')
expect(!!rail && rail.answer === 'b' && /Mahisasan/.test(rail.explanation), 'Agartala–Akhaura: same id and key, no "first" claim, the older Mahisasan line named')
const ceib = byId.get('op-2026-gs-063-1-2')
expect(!!ceib && ceib.answer === 'd' && /split between the Home and Finance Ministries/.test(ceib.explanation), 'CEIB pairs: same id and key, drug control described as split')
const gemini = byId.get('op-2025-gs-094-3-1')
expect(!!gemini && !/GSAT-8/.test(gemini.explanation) && gemini.facts.some((f) => /Satellites_launched_so_far/.test(f.basis)), 'GEMINI: explanation no longer names GSAT-8 as a working GAGAN satellite; ISRO list cited')
// every how-many explanation that states its count agrees with the key
const WORDS = { none: 0, one: 1, two: 2, three: 3, four: 4 }
const mism = all.filter((q) => q.format.endsWith('how-many') && Object.keys(replaced).some((o) => replaced[o] === q.id)).filter((q) => {
  const m = /\bSo (?:only |all )?(none|one|two|three|four)\b/i.exec(q.explanation)
  const key = q.options[q.answer].toLowerCase()
  const want = key === 'none' ? 0 : WORDS[key.split(' ')[1]]
  return !m || WORDS[m[1].toLowerCase()] !== want
})
expect(mism.length === 0, 'in each rewritten how-many question the explanation\'s "So ..." line matches the key' + (mism.length ? ': ' + mism.map((q) => q.id).join(', ') : ''))
// the registry and the built bank hold every year (2024 back to 2018 were added after this round)
const everything = new Map([2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018].flatMap((y) => readJson(`data/option-questions/${y}-gs.json`).questions).map((q) => [q.id, q]))
const registry = readJson('data/option-questions/registry.json')
const regIds = Object.values(registry.items).flatMap((e) => e.questions)
expect(regIds.every((i) => everything.has(i)), 'the registry names only questions that exist')
const built = readJson('public/data/options-bank.json').questions
expect(built.length === everything.size && built.every((q) => JSON.stringify(q) === JSON.stringify(everything.get(q.id))), 'public/data/options-bank.json is built from this data')
const dated = all.filter((q) => q.asOf).length
expect(dated >= 277, `at least 277 questions carry an "as of" date (${dated}; 226 before the scan)`)
const scan = readJson('pipeline/work/option-questions/asof/2026-12.json')
const undatedTimeBound = scan.items.filter((i) => i.timeBound && i.verified && i.stillCorrect === true && byId.has(i.id) && !byId.get(i.id).asOf).map((i) => i.id)
expect(undatedTimeBound.length === 0, 'every question the scan found time-bound and still correct is dated' + (undatedTimeBound.length ? ': ' + undatedTimeBound.join(', ') : ''))

// ---------------------------------------------------------------- 2. build checks and balance
console.log('• build and answer-pattern balance   (python: ' + PY + ')')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'r3-content-'))
const copy = (rel) => fs.cpSync(rel, path.join(tmp, rel), { recursive: true })
for (const rel of ['data/option-questions', 'data/taxonomy.json', 'public/data/bank.json', 'pipeline/work/option-questions']) copy(rel)
for (const f of fs.readdirSync('pipeline').filter((f) => f.endsWith('.py'))) copy('pipeline/' + f)
const build = py(tmp, ['pipeline/build_options.py', '--strict'])
expect(build.code === 0 && /2603 option questions/.test(build.out), 'build_options.py --strict passes on the data' + (build.code ? '\n' + build.out.slice(-600) : ''))
expect(/how-many, 4 rows, all: 263 questions; Only one 57, Only two 74, Only three 76, All four 56/.test(build.out), 'four-row how-many answers are spread 57 / 74 / 76 / 56 (2018-2026)')
// skew a copy: make "Only three" the stated answer of every four-row how-many question of 2026
const skewPath = path.join(tmp, 'data/option-questions/2026-gs.json')
const good2026 = fs.readFileSync(skewPath, 'utf8')
const skew = JSON.parse(good2026)
for (const q of skew.questions) if (q.format.endsWith('how-many') && Object.values(q.options).includes('Only three')) q.answer = 'c'
fs.writeFileSync(skewPath, JSON.stringify(skew, null, 1))
const bad = py(tmp, ['pipeline/build_options.py', '--strict'])
expect(bad.code !== 0 && /answer pattern: how-many, 4 rows, 2026: 'Only three' is the answer in 33 of 33/.test(bad.out), 'the build fails when a four-row set is skewed to "Only three"')
fs.writeFileSync(skewPath, good2026)
const skew3 = JSON.parse(good2026)
for (const q of skew3.questions) if (q.format.endsWith('how-many') && Object.values(q.options).includes('All three')) q.answer = Object.keys(q.options).find((k) => q.options[k] === 'Only two')
fs.writeFileSync(skewPath, JSON.stringify(skew3, null, 1))
const bad3 = py(tmp, ['pipeline/build_options.py', '--strict'])
expect(bad3.code !== 0 && /answer pattern: how-many, 3 rows, 2026: 'Only two'/.test(bad3.out), 'and when a three-row set is skewed: the check covers every set size')
fs.writeFileSync(skewPath, good2026)

// ---------------------------------------------------------------- 3. leak verdicts
console.log('• leak check')
const leak = py(tmp, ['pipeline/option_leak.py', '--report'])
const lm = /the leak check flags (\d+) \((\d+)%\): (\d+) outright, (\d+) partial; not judged (\d+)/.exec(leak.out)
expect(leak.code === 0 && !!lm && lm[5] === '0', 'every question has a leak verdict' + (lm ? ` (${lm[1]} flagged: ${lm[3]} outright, ${lm[4]} partial)` : '\n' + leak.out.slice(-400)))

// ---------------------------------------------------------------- 4. the flag loop, on the copy
console.log('• student flags -> repair round -> outcome (on a copy)')
const oldSolar = 'op-2025-gs-070-3-1'
const keep = 'op-2026-gs-063-1-2'
const other = 'op-2026-gs-012-b-1'
const flagsFile = path.join(tmp, 'flags.json')
fs.writeFileSync(flagsFile, JSON.stringify([
  { id: oldSolar, note: 'Is 78,000 really the maximum everywhere?', flaggedAt: '2026-12-01T10:00:00.000Z' },
  { id: keep, note: 'Explanation is confusing about narcotics', flaggedAt: '2026-12-02T10:00:00.000Z' },
  { id: other, note: 'I think the capital was found at Rampurva', flaggedAt: '2026-12-02T11:00:00.000Z' },
  { id: 'op-2026-gs-003-II-1', note: 'gold coins', flaggedAt: '2026-11-25T10:00:00.000Z' },
  { id: '2024-gs-010', note: 'a UPSC question', flaggedAt: '2026-12-03T10:00:00.000Z' },
]))
const backup = path.join(tmp, 'backup.json')
fs.writeFileSync(backup, JSON.stringify({ version: 1, attempts: [], q: { '2023-gs-001': { flag: { text: 'upsc', t: 1 } } }, optionPractice: { q: { [keep]: { flag: { text: 'from a backup file', t: 1796000000000 } } } } }))
const dry = py(tmp, ['pipeline/option_flags.py', flagsFile, backup, '--round', 'flags-test', '--dry-run'])
let dryJson = null
try { dryJson = JSON.parse(dry.out) } catch { /* reported below */ }
expect(dry.code === 0 && dryJson?.flaggedQuestions === 3 && dryJson.flags === 4 && dryJson.unknown === 1 && dryJson.upscFlagsLeftAlone === 2,
  'reads an exported flags file and a backup: 4 flags on 3 option questions, 1 on a removed question, 2 UPSC flags left alone' + (dryJson ? '' : '\n' + dry.out.slice(-500)))
expect(dryJson?.carriedToNewId?.includes('op-2025-gs-070-3-2'), 'a flag on a rewritten question is carried to the question that replaced it')
expect(!fs.existsSync(path.join(tmp, 'pipeline/work/option-questions/revise/2026/flags-test')), '--dry-run writes nothing')
const planRun = py(tmp, ['pipeline/option_flags.py', flagsFile, backup, '--round', 'flags-test'])
const planDir = (y) => path.join(tmp, 'pipeline/work/option-questions/revise', y, 'flags-test')
const polityPlan = fs.existsSync(path.join(planDir('2026'), 'polity-plan.json')) ? readJson(path.join(planDir('2026'), 'polity-plan.json')) : []
expect(planRun.code === 0 && polityPlan.length === 1 && polityPlan[0].todo === 'flagged' && polityPlan[0].flags.length === 2 && !!polityPlan[0].explanation,
  'the plan holds each flagged question in full with todo "flagged" and every note')
expect(fs.existsSync(path.join(planDir('2026'), 'unknown.json')), 'the flag on a removed question is logged as unknown')
// a reviser's output: one explanation-only correction, one "the question is right", one stem change
const q63 = polityPlan[0]
fs.writeFileSync(path.join(planDir('2026'), 'polity.json'), JSON.stringify({ year: 2026, group: 'polity', revised: [{ ...q63, explanation: q63.explanation.replace('Each pair here is wrong.', 'Each pair here is wrong. (Checked again after a report.)') }], unchanged: [], drift: [] }))
fs.writeFileSync(path.join(planDir('2026'), 'history-culture.json'), JSON.stringify({ year: 2026, group: 'history-culture', revised: [], unchanged: [{ id: other, why: 'The capital was found at Sarnath; Rampurva gave the bull capital (NCERT, An Introduction to Indian Art, ch. 3).' }], drift: [] }))
const econPlan = readJson(path.join(planDir('2025'), 'economy-plan.json'))
fs.writeFileSync(path.join(planDir('2025'), 'economy.json'), JSON.stringify({ year: 2025, group: 'economy', revised: [{ ...econPlan[0], stem: econPlan[0].stem.replace('consider the following statements', 'consider these statements') }], unchanged: [], drift: [] }))
const checkDir = (y) => path.join(tmp, 'pipeline/work/option-questions/check', y, 'flags-test')
const blind = [py(tmp, ['pipeline/option_revise_accept.py', '2026', '--round', 'flags-test', '--blind']), py(tmp, ['pipeline/option_revise_accept.py', '2025', '--round', 'flags-test', '--blind'])]
const blindRows = fs.existsSync(path.join(checkDir('2026'), 'polity-rev-blind.json')) ? readJson(path.join(checkDir('2026'), 'polity-rev-blind.json')) : []
expect(blind.every((b) => b.code === 0) && blindRows.length === 1 && !('answer' in blindRows[0]) && !('explanation' in blindRows[0]), 'the checker\'s blind file has the stem and options only')
fs.writeFileSync(path.join(checkDir('2026'), 'polity-rev-verdicts.json'), JSON.stringify([{ id: keep, blindAnswer: q63.answer, verdict: 'accept', web: true, problems: '', leak: 'none', why: '' }]))
fs.writeFileSync(path.join(checkDir('2025'), 'economy-rev-verdicts.json'), JSON.stringify([{ id: 'op-2025-gs-070-3-2', blindAnswer: econPlan[0].answer, verdict: 'accept', web: true, problems: '', leak: 'none', why: '' }]))
const acc = [py(tmp, ['pipeline/option_revise_accept.py', '2026', '--round', 'flags-test']), py(tmp, ['pipeline/option_revise_accept.py', '2025', '--round', 'flags-test'])]
const after2026 = readJson(path.join(tmp, 'data/option-questions/2026-gs.json')).questions
const after2025 = readJson(path.join(tmp, 'data/option-questions/2025-gs.json')).questions
expect(acc.every((a) => a.code === 0) && after2026.some((q) => q.id === keep && /Checked again after a report/.test(q.explanation)), 'an explanation-only correction is accepted and keeps its id' + (acc.every((a) => a.code === 0) ? '' : '\n' + acc.map((a) => a.out.slice(-300)).join('\n')))
expect(after2025.some((q) => q.id === 'op-2025-gs-070-3-3') && !after2025.some((q) => q.id === 'op-2025-gs-070-3-2'), 'a correction that changes the stem gets the next free id')
const again = py(tmp, ['pipeline/option_revise_accept.py', '2026', '--round', 'flags-test'])
expect(again.code !== 0 && /already accepted/.test(again.out), 'a round cannot be accepted twice by accident')
const rebuilt = py(tmp, ['pipeline/build_options.py', '--strict'])
expect(rebuilt.code === 0, 'the options build still passes after the round')
const outc = py(tmp, ['pipeline/option_flags.py', '--outcome', 'flags-test'])
const outPath = path.join(tmp, 'pipeline/work/option-questions/flags/flags-test-outcome.json')
const rows = fs.existsSync(outPath) ? readJson(outPath) : []
const resultOf = (id) => rows.filter((r) => r.id === id).map((r) => r.result).join(' | ')
expect(outc.code === 0 && rows.length === 5, `the outcome lists all 5 option-question flags (${rows.length})` + (outc.code ? '\n' + outc.out.slice(-400) : ''))
expect(/^corrected/.test(resultOf(keep)), 'outcome: corrected in place')
expect(/rewritten: now op-2025-gs-070-3-3/.test(resultOf('op-2025-gs-070-3-2')), 'outcome: rewritten under a new id')
expect(/left as it is: The capital was found at Sarnath/.test(resultOf(other)), 'outcome: left as it is, with the reason for the student')
expect(/no such question now/.test(resultOf('op-2026-gs-003-II-1')), 'outcome: the removed question is explained')
fs.rmSync(tmp, { recursive: true, force: true })

// ---------------------------------------------------------------- 5. the built app
console.log('• the rewritten questions in the built app')
const base = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const distIds = new Set((fs.readFileSync('dist/data/options-bank.js', 'utf8').match(/"id":"op-[^"]+"/g) ?? []).map((s) => s.slice(6, -1)))
expect(Object.values(replaced).every((i) => distIds.has(i)), 'dist/ was built after the data changed (run `npm run build` if not)')
const show = ['op-2025-gs-070-3-2', 'op-2026-gs-026-2-3', 'op-2025-gs-007-I-2', 'op-2026-gs-066-3-2']
const browser = await chromium.launch({ channel: 'chrome', headless: true })
for (const [label, viewport] of [['phone', { width: 390, height: 844 }], ['laptop', { width: 1280, height: 900 }]]) {
  const ctx = await browser.newContext({ viewport })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 160)))
  await page.goto(base)
  await page.waitForSelector('.mission')
  // a saved set that still names a question replaced in this round, followed by rewritten ones
  await page.evaluate((ids) => {
    localStorage.setItem('pyq-options-session', JSON.stringify({ title: 'Third-review check', ids, index: 0, answered: {}, back: '/options' }))
    // From the options stays locked for a year while its paper is kept for a mock: this student keeps none back
    localStorage.setItem('pyq-progress-v1', JSON.stringify({ version: 1, attempts: [], q: {}, mocks: [], savedAt: Date.now(), settings: { reserveYears: 0, reserveNewest: false } }))
    // an answer and a revision date left over on the replaced id
    localStorage.setItem('pyq-options-v1', JSON.stringify({ version: 1, attempts: [{ qid: 'op-2025-gs-070-3-1', t: Date.now() - 86400000, choice: 'c', correct: true, confidence: 'sure', ms: 9000 }], q: { 'op-2025-gs-070-3-1': { u: 1, srs: { box: 0, due: 0 } } }, settings: {} }))
  }, ['op-2025-gs-070-3-1', ...show])
  await page.goto(base + '#/options/practice')
  await page.reload() // the app reads saved progress once, when it starts
  await page.waitForSelector('.options-card .option')
  for (let i = 0; i < show.length; i++) {
    const q = byId.get(show[i])
    const stemText = (await page.locator('.options-card').innerText()).replace(/\s+/g, ' ')
    const probe = q.stem.replace(/[*|_]/g, ' ').split(/\n+/).map((s) => s.trim()).filter((s) => s.length > 30)[0].replace(/\s+/g, ' ').slice(0, 40)
    expect(stemText.includes(probe), `${label}: ${show[i]} is shown` + (i === 0 ? ' (the replaced id saved before it was dropped from the set)' : ''))
    await page.locator('.options-card .option').nth('abcd'.indexOf(q.answer)).click()
    await page.locator('.conf-sure').click()
    await page.waitForSelector('.answer-panel .verdict')
    expect(await page.locator('.answer-panel .verdict-good').count() === 1, `${label}: its keyed answer (${q.answer}) is marked right`)
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    expect(!wide, `${label}: no sideways scroll`)
    await page.screenshot({ path: `${OUT}/r3-content-${label}-${i + 1}.png`, fullPage: true })
    if (i < show.length - 1) {
      await page.getByRole('button', { name: /Next/ }).click()
      await page.waitForFunction((n) => document.querySelector('.options-card')?.textContent && !document.querySelector('.answer-panel .verdict') && n, i + 1)
      await page.waitForSelector('.options-card .option')
    }
  }
  await page.goto(base + '#/options')
  await page.waitForSelector('.options-hero')
  await page.screenshot({ path: `${OUT}/r3-content-${label}-home.png`, fullPage: true })
  expect(!errors.length, `${label}: no errors in the page` + (errors.length ? ': ' + errors.join(' | ') : ''))
  await ctx.close()
}
await browser.close()
console.log(failed ? `\n${failed} check(s) failed.` : '\nThe corrected option content holds, and its checks hold.')
process.exit(failed ? 1 : 0)
