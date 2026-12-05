// Recording progress, end to end, against the in-browser demo server (no real Supabase needed):
// an aspirant signs in with an emailed code, agrees to the notice, answers and writes a note, and gets it all
// back after signing out and in; the owner approves them, sees their progress and note, invites a mentor;
// the mentor sees progress but not notes; another aspirant cannot open the dashboard; a second person on
// the same device is not mixed in. Saves phone screenshots.
// Usage: node scripts/cloud-check.mjs [outDir]     (run `npm run build` first)
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const OUT = process.argv[2] ?? 'shots'
fs.mkdirSync(OUT, { recursive: true })
const base = pathToFileURL(path.join(process.cwd(), 'dist', 'index.html')).href
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
// demo server on, with the owner's email invited as owner (as the real setup does by SQL)
await ctx.addInitScript(() => {
  if (!localStorage.getItem('pyq-cloud-demo')) {
    localStorage.setItem('pyq-cloud-demo', '1')
    localStorage.setItem('pyq-demo-db', JSON.stringify({ profiles: [], invites: [{ email: 'owner@test.in', role: 'owner', created_at: '' }], servers: {} }))
  }
})
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
let failed = 0
const expect = (ok, msg) => {
  if (!ok) failed++
  console.log(ok ? '  ✓' : '  ✗', msg)
}
const local = () => page.evaluate(() => JSON.parse(localStorage.getItem('pyq-progress-v1') || '{"attempts":[],"q":{}}'))
const db = () => page.evaluate(() => JSON.parse(localStorage.getItem('pyq-demo-db')))

async function openMe() {
  await page.goto(base + '#/me')
  await page.waitForSelector('.account-card')
}
async function signIn(email, name) {
  await openMe()
  await page.locator('.account-card input[type=email]').fill(email)
  await page.getByRole('button', { name: 'Email me a code' }).click()
  await page.locator('.account-form input[inputmode=numeric]').fill('123456')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForFunction(() => /Signed in as|Before your progress|another account/.test(document.querySelector('.account-card')?.textContent ?? ''))
  if (name && (await page.locator('.consent').count())) {
    await page.locator('.consent input').fill(name)
    await page.getByRole('button', { name: 'I agree: record my progress' }).click()
  }
}
async function waitSynced() {
  await page.waitForFunction(() => /Synced /.test(document.querySelector('.account-card')?.textContent ?? ''), null, { timeout: 15000 })
}
async function signOut(removeLocal) {
  await openMe()
  page.once('dialog', (d) => (removeLocal ? d.accept() : d.dismiss()))
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.waitForSelector('.account-card input[type=email]')
}

console.log('• an aspirant')
await openMe()
expect((await page.locator('.account-card').textContent()).includes('Sign in to keep your progress safe'), 'Me offers signing in')
await page.screenshot({ path: `${OUT}/cloud-signin.png` })
await signIn('asha@test.in')
expect(await page.locator('.consent').isVisible(), 'the privacy notice comes before anything is recorded')
await page.locator('.consent').screenshot({ path: `${OUT}/cloud-consent.png` })
await page.locator('.consent input').fill('Asha')
await page.getByRole('button', { name: 'I agree: record my progress' }).click()
await waitSynced()
expect(true, 'after agreeing, the first sync runs')

await page.goto(base + '#/')
await page.waitForSelector('.mission')
await page.getByRole('button', { name: "Start today's set" }).click()
for (let i = 0; i < 3; i++) {
  await page.waitForSelector('.q-card .option')
  await page.locator('.option').first().click()
  await page.locator('.conf-sure').click()
  await page.waitForSelector('.answer-panel')
  if (i === 0) {
    await page.getByRole('button', { name: 'Add note' }).click()
    await page.locator('textarea#note').fill('Remember: Article 85')
    await page.getByRole('button', { name: 'Save note' }).click()
  }
  if (i < 2) await page.getByRole('button', { name: /Next/ }).click()
}
await openMe()
await page.getByRole('button', { name: 'Sync now' }).click()
await waitSynced()
const ashaId = (await db()).profiles.find((p) => p.email === 'asha@test.in').id
const server = (await db()).servers[ashaId]
expect(server.attempts.length === 3, `the server holds her 3 answers (${server.attempts.length})`)
expect(server.notes.some(([, n]) => n.note === 'Remember: Article 85'), 'and her note')
expect(!!server.summary?.papers, 'and a digest for the mentors')
await page.locator('.account-card').screenshot({ path: `${OUT}/cloud-synced.png` })

await signOut(true)
expect((await local()).attempts.length === 0, 'signing out on a shared device leaves it empty')
await signIn('asha@test.in')
await waitSynced()
const back = await local()
expect(back.attempts.length === 3, `signing in again brings her answers back (${back.attempts.length})`)
expect(Object.values(back.q).some((s) => s.note === 'Remember: Article 85'), 'and her note')

console.log('• another person on the same device')
await signOut(false)
await signIn('bala@test.in')
expect((await page.locator('.account-card').textContent()).includes('holds progress from another account'), 'is told the device holds someone else’s progress, not mixed in')
page.once('dialog', (d) => d.accept())
await page.getByRole('button', { name: 'Remove it from this device and continue' }).click()
await page.locator('.consent input').fill('Bala')
await page.getByRole('button', { name: 'I agree: record my progress' }).click()
await waitSynced()
expect((await local()).attempts.length === 0, 'and starts clean once they choose to')
await page.goto(base + '#/mentor')
await page.waitForSelector('.page h1')
expect((await page.locator('main').textContent()).includes('This page is for mentors'), 'an aspirant cannot open the mentors’ dashboard')
await signOut(true)

console.log('• the owner')
await signIn('owner@test.in', 'Owner')
await waitSynced()
await page.getByRole('link', { name: 'Mentor dashboard' }).click()
await page.waitForSelector('.mentor-page')
expect((await page.locator('main').textContent()).includes('2 waiting for approval'), 'sees the two aspirants who signed in uninvited, waiting for approval')
await page.getByRole('tab', { name: 'People' }).click()
for (let i = 0; i < 2; i++) {
  await page.getByRole('button', { name: 'Approve' }).first().click()
  await page.waitForTimeout(300)
}
await page.locator('.invite-form input[type=email]').fill('meera@test.in')
await page.locator('.invite-form select').selectOption('mentor')
await page.getByRole('button', { name: 'Invite' }).click()
await page.waitForSelector('text=Invited meera@test.in')
await page.getByRole('tab', { name: 'Aspirants' }).click()
await page.waitForSelector('.aspirant-card')
expect((await page.locator('.aspirant-card').count()) === 2, 'the approved aspirants are listed')
const ashaCard = page.locator('.aspirant-card', { hasText: 'Asha' })
expect((await ashaCard.textContent()).includes('GS Paper 1') || (await ashaCard.textContent()).includes('CSAT'), 'with their numbers')
await page.screenshot({ path: `${OUT}/cloud-mentor-list.png`, fullPage: true })
await ashaCard.locator('a').click()
await page.waitForSelector('text=Accuracy by subject')
const detail = await page.locator('main').textContent()
expect(detail.includes('Asha') && detail.includes('Last 4 weeks'), 'opening Asha shows her full progress')
expect(detail.includes('Remember: Article 85'), 'the owner sees her notes')
await page.screenshot({ path: `${OUT}/cloud-mentor-detail.png`, fullPage: true })
await page.getByRole('link', { name: "Aspirants' progress" }).click()
await page.getByRole('tab', { name: 'Whole group' }).click()
await page.waitForSelector('text=Accuracy by subject, everyone together')
expect(true, 'the whole-group view opens')
await signOut(true)

console.log('• a mentor')
await signIn('meera@test.in', 'Meera')
await waitSynced()
await page.goto(base + '#/mentor')
await page.waitForSelector('.aspirant-card')
await page.locator('.aspirant-card', { hasText: 'Asha' }).locator('a').click()
await page.waitForSelector('text=Accuracy by subject')
const mentorView = await page.locator('main').textContent()
expect(!mentorView.includes('Remember: Article 85') && !mentorView.includes('Their notes'), 'a mentor sees her progress but not her notes')
await page.goto(base + '#/mentor?tab=people')
await page.waitForSelector('.invite-form')
expect((await page.locator('.invite-form select').count()) === 0, 'a mentor can invite aspirants only')

const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
expect(!wide, 'no sideways scroll')
expect(!errors.length, 'no errors in the page' + (errors.length ? ': ' + errors.join(' | ') : ''))
await browser.close()
console.log(failed ? `\n${failed} check(s) failed.` : '\nRecording progress works end to end (demo server).')
process.exit(failed ? 1 : 0)
