// Checks the built mock papers the way a student uses them: opened by double-click (file://), on a small
// phone and a laptop. Sits a few questions, reloads, finishes, checks the score, the filters and print views.
//
//   node scripts/mock-check.mjs                 every paper in "Mock papers/"
//   node scripts/mock-check.mjs <folder>        papers in another folder
//
// Screenshots go to pipeline/work/tmp/mock-check/ (ignored by git).
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const dir = path.resolve(process.argv[2] || path.join(root, 'Mock papers'))
const shots = path.join(root, 'pipeline', 'work', 'tmp', 'mock-check')
fs.mkdirSync(shots, { recursive: true })
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.html')) : []
if (!files.length) {
  console.error('no papers in', dir, '- run node scripts/mock-build.mjs first')
  process.exit(1)
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}

for (const file of files) {
  const url = pathToFileURL(path.join(dir, file)).href
  const tag = file.match(/\d{4}/)?.[0] ?? 'paper'
  console.log('•', file)

  for (const [name, viewport] of [['phone', { width: 320, height: 640 }], ['laptop', { width: 1280, height: 800 }]]) {
    const ctx = await browser.newContext({ viewport })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 160)))
    page.on('dialog', (d) => d.accept())
    // some viewers (a phone's file viewer, a page shown inside another) show no confirm box and answer "no":
    // the paper must work there, so the check runs that way
    await page.addInitScript(() => { window.confirm = () => false })
    await page.goto(url)
    const total = await page.locator('.q').count()
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)

    // cover
    expect(await page.locator('h1').count() === 1, `${name}: one main heading`)
    expect(await page.getByText('This is not a UPSC paper').isVisible(), `${name}: the cover says it is not a UPSC paper`)
    expect(await page.locator('#questions').isHidden(), `${name}: questions are hidden until the paper is started`)
    expect(await fits(), `${name}: the cover fits the screen`)
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready
      return [document.fonts.check('600 20px Lexend'), document.fonts.check('16px "Atkinson Hyperlegible Next"')]
    })
    expect(fonts[0] && fonts[1], `${name}: both fonts load from the file itself`)
    await page.screenshot({ path: path.join(shots, `${tag}-${name}-cover.png`), fullPage: true })

    // sit: answer the first with its key, the second wrongly, leave the third
    await page.getByRole('button', { name: 'Start the 2-hour clock' }).click()
    expect(await page.locator('#questions').isVisible(), `${name}: starting shows the questions`)
    expect(/^1:59:|^2:00:00/.test(await page.locator('#clock').textContent()), `${name}: the clock is running`)
    expect(await page.locator('.after:visible').count() === 0, `${name}: no answer or explanation is visible while sitting`)
    const keys = await page.locator('.q').evaluateAll((els) => els.map((e) => e.dataset.key))
    const wrong = (k) => (k === 'a' ? 'b' : 'a')
    await page.locator(`#q1 input[value="${keys[0]}"]`).check()
    await page.locator(`#q2 input[value="${wrong(keys[1])}"]`).check()
    await page.locator('#q3 .markbox').check()
    expect((await page.locator('#count').textContent()).startsWith('2 of'), `${name}: the answered count follows`)
    expect(await fits(), `${name}: the paper fits the screen with no sideways scrolling`)
    const wide = await page.evaluate(() => [...document.querySelectorAll('.q')].filter((q) => q.scrollWidth > q.clientWidth + 1).map((q) => q.id))
    expect(wide.length === 0, `${name}: no question is wider than its column` + (wide.length ? ': ' + wide.slice(0, 5).join(', ') : ''))
    await page.screenshot({ path: path.join(shots, `${tag}-${name}-paper.png`) })

    // the question list
    await page.getByRole('button', { name: 'Questions' }).click()
    expect(await page.locator('#palette a').count() === total, `${name}: the question list has all ${total}`)
    expect(await page.locator('#p3').evaluate((e) => e.classList.contains('marked')), `${name}: a marked question shows in the list`)
    await page.locator('#p1').click()

    // a reload keeps the sitting
    await page.reload()
    expect(await page.getByRole('button', { name: 'Continue where you stopped' }).isVisible(), `${name}: after a reload the cover offers to continue`)
    await page.getByRole('button', { name: 'Continue where you stopped' }).click()
    expect(await page.locator(`#q1 input[value="${keys[0]}"]`).isChecked(), `${name}: answers are kept across a reload`)

    // finish and score
    await page.getByRole('button', { name: 'Finish', exact: true }).click()
    expect(await page.locator('#ask').evaluate((d) => d.open), `${name}: finishing asks first, in the page's own dialog`)
    await page.getByRole('button', { name: 'Go back' }).click()
    expect((await page.locator('#questions').isVisible()) && (await page.locator('.score').count()) === 0, `${name}: "Go back" keeps the sitting`)
    await page.getByRole('button', { name: 'Finish', exact: true }).click()
    await page.getByRole('button', { name: 'Finish the paper' }).click()
    const score = (await page.locator('.score').textContent()).trim()
    expect(score.startsWith((2 - 2 / 3).toFixed(2)), `${name}: one right and one wrong score 1.33 (${score})`)
    expect(await page.locator('#q1').evaluate((e) => e.classList.contains('is-right')), `${name}: question 1 is marked right`)
    expect(await page.locator('#q2').evaluate((e) => e.classList.contains('is-wrong')), `${name}: question 2 is marked wrong`)
    expect(await page.locator('#q1 .expl').isVisible(), `${name}: explanations show after finishing`)
    const also = await page.locator('.expl').evaluateAll((els) => els.filter((e) => /also learn/i.test(e.textContent)).length)
    expect(also === total, `${name}: every explanation has its "Also learn" line (${also} of ${total})`)
    expect(await page.locator('#q1 input').first().isDisabled(), `${name}: answers cannot be changed after finishing`)
    await page.getByRole('button', { name: 'Wrong' }).click()
    expect(await page.locator('.q:visible').count() === 1, `${name}: the "Wrong" filter shows only the wrong answer`)
    await page.getByRole('button', { name: 'All', exact: true }).click()
    expect(await fits(), `${name}: the result fits the screen`)
    await page.screenshot({ path: path.join(shots, `${tag}-${name}-result.png`), fullPage: false })
    await page.locator('#q1').scrollIntoViewIfNeeded()
    await page.screenshot({ path: path.join(shots, `${tag}-${name}-answer.png`) })

    // a time-up while the page was closed is scored as of the time-up
    await page.evaluate(() => {
      const k = Object.keys(localStorage).find((x) => x.startsWith('mock-paper-'))
      localStorage.setItem(k, JSON.stringify({ answers: { 1: 'a' }, marked: {}, startedAt: Date.now() - 3 * 3600 * 1000, finishedAt: null, untimed: false, study: false }))
    })
    await page.reload()
    expect(await page.locator('.score').isVisible(), `${name}: a sitting whose time ran out while closed is scored on opening`)
    expect((await page.locator('#result').textContent()).includes('Time used: 2:00:00'), `${name}: and counts exactly two hours`)

    // print views: the paper prints with no key, the key prints with explanations
    if (name === 'laptop') {
      await page.emulateMedia({ media: 'print' })
      await page.evaluate(() => document.body.classList.add('print-paper'))
      expect(await page.locator('.after:visible').count() === 0, 'print: the question paper shows no answers')
      const ticks = await page.locator('.opt.key .letter').first().evaluate((e) => getComputedStyle(e, '::after').content)
      expect(ticks === 'none' || ticks === '""', `print: no tick against the right option on the question paper (${ticks})`)
      await page.pdf({ path: path.join(shots, `${tag}-paper.pdf`), format: 'A4', margin: { top: '14mm', bottom: '14mm', left: '14mm', right: '14mm' } })
      await page.evaluate(() => { document.body.classList.remove('print-paper'); document.body.classList.add('print-key') })
      expect(await page.locator('.after:visible').count() === total, 'print: the key shows every explanation')
      await page.pdf({ path: path.join(shots, `${tag}-key.pdf`), format: 'A4', margin: { top: '14mm', bottom: '14mm', left: '14mm', right: '14mm' } })
      await page.evaluate(() => document.body.classList.remove('print-key'))
      await page.emulateMedia({ media: 'screen' })
    }

    // it keeps out of the app's own progress
    const keysUsed = await page.evaluate(() => Object.keys(localStorage))
    expect(keysUsed.every((k) => k.startsWith('mock-paper-')), `${name}: it writes only its own key (${keysUsed.join(', ')})`)
    expect(errors.length === 0, errors.length ? `${name}: errors: ` + errors.slice(0, 3).join(' | ') : `${name}: no errors in the page`)
    await ctx.close()
  }
}

await browser.close()
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed', '- screenshots in', path.relative(root, shots))
process.exit(failed ? 1 : 0)
