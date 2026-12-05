// Third review (5 December 2026), stream "sync": sign-in, cloud sync and the mentors' dashboard under the
// situations the reviewers broke them with. Each block is one finding; it fails on the code before the fix.
//   1  "Delete my data from the server" stops syncing everywhere and never empties a device
//   2  "Sign out and remove from this device" never deletes answers the server does not have
//   3  a shared device: other tabs, Undo copies, half-done sets, and the next person's account
//   5  someone not yet approved has nothing recorded, and nothing of theirs reaches the mentors
//   6  malformed digests and rows cannot crash the mentors' dashboard
//   7  a record too large for the server is held back, said so, and counted as "not on the server"
//   8  the normal build: no demo server, Supabase's code loaded only on sign-in, no sign-in in the
//      double-clicked file, the "are you a person" check
// Usage: node scripts/r3-sync-check.mjs [outDir] [only, e.g. 1,3]
//   It builds its own copies of the app (see r3-sync-lib.mjs). Block 8 also looks at dist/, so run
//   `npm run build` first.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  buildConfigured,
  buildDemo,
  CONFIGURED_DIST,
  demoContext,
  demoFileUrl,
  driver,
  FAKE_SUPABASE,
  idbKeys,
  launch,
  localAnswers,
  ls,
  mockSupabase,
  reporter,
  ROOT,
  serveDemo,
  serveDir,
  serverOf,
} from './r3-sync-lib.mjs'

const OUT = process.argv[2] ?? 'shots'
const only = (process.argv[3] ?? '1,2,3,5,6,7,8').split(',')
fs.mkdirSync(OUT, { recursive: true })
await buildDemo()
const { base, close } = await serveDemo()
const browser = await launch()
const t = reporter()
const expect = t.expect
const d = driver(base)
const pageErrors = []
const watch = (page) => page.on('pageerror', (e) => pageErrors.push(e.message))
const shot = (page, name) => page.locator('.account-card').screenshot({ path: `${OUT}/r3-sync-${name}.png` })
const copyServer = async (from, to) => {
  const v = await from.evaluate(() => localStorage.getItem('pyq-demo-db'))
  await to.evaluate((x) => localStorage.setItem('pyq-demo-db', x), v)
}
const INVITED = [
  { email: 'asha@test.in', role: 'aspirant' },
  { email: 'bala@test.in', role: 'aspirant' },
  { email: 'owner@test.in', role: 'owner' },
]
const waitCard = (page, re, timeout = 15000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('.account-card')?.textContent ?? ''), re.source, { timeout })
async function deleteMyData(page) {
  await d.openMe(page)
  await page.locator('.account-more summary').click()
  await page.getByRole('button', { name: 'Delete my data from the server' }).click()
  await waitCard(page, /Before your progress is recorded/)
}
async function resetAll(page) {
  await d.openMe(page)
  await page.getByRole('button', { name: 'Delete all my progress' }).click()
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('pyq-progress-v1') || '{}').attempts ?? []).length === 0)
  await page.waitForTimeout(300)
}

if (only.includes('1')) {
  console.log('• 1a: "Delete my data from the server" in one tab while another tab is open')
  const ctx = await demoContext(browser, { invites: INVITED })
  const a = await ctx.newPage()
  watch(a)
  await d.signIn(a, 'asha@test.in', 'Asha')
  await d.answer(a, 5)
  await d.syncNow(a)
  const b = await ctx.newPage()
  watch(b)
  await d.openMe(b)
  expect((await serverOf(a, 'asha@test.in')).answers === 5, 'the server holds her 5 answers')
  await deleteMyData(a)
  const cardA = await d.cardText(a)
  expect(/Deleted from the server\. Nothing more is sent from any of your devices unless you agree again/.test(cardA), 'the tab says what happened, and it stays on screen beside the notice')
  await shot(a, 'deleted')
  let s = await serverOf(a, 'asha@test.in')
  expect(s.answers === 0 && !s.digest && !s.consented, 'the server holds nothing of hers and her consent is withdrawn')
  // the person only switches to the other tab: the app looks again when a tab comes to the front
  await b.bringToFront()
  await waitCard(b, /Before your progress is recorded/)
  await b.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await b.waitForTimeout(2500)
  s = await serverOf(a, 'asha@test.in')
  expect(s.answers === 0 && !s.digest, `switching to the other tab uploads nothing (server holds ${s.answers} answers, digest ${!!s.digest})`)
  expect((await b.locator('.consent').count()) === 1, 'the other tab shows the notice again instead of "Synced"')
  expect((await localAnswers(b)) === 5, 'the device keeps all 5 answers')
  await d.agree(b, 'Asha')
  await d.waitSynced(b)
  s = await serverOf(a, 'asha@test.in')
  expect(s.answers === 5 && !!s.digest?.papers, `after agreeing again the whole copy goes up, digest included (${s.answers} answers)`)
  await ctx.close()

  console.log('• 1b: pressed on the phone while the laptop (once reset, with unsent answers) is still signed in')
  const lapCtx = await demoContext(browser, { invites: INVITED })
  const phoneCtx = await demoContext(browser, { invites: INVITED })
  const lap = await lapCtx.newPage()
  const phone = await phoneCtx.newPage()
  watch(lap)
  watch(phone)
  await d.signIn(lap, 'asha@test.in', 'Asha')
  await d.answer(lap, 1)
  await d.syncNow(lap)
  await resetAll(lap) // "Delete all my progress" once: from here on the laptop's copy has an epoch of its own
  await d.answer(lap, 3)
  await d.syncNow(lap)
  await d.openMe(phone)
  await copyServer(lap, phone)
  await d.signIn(phone, 'asha@test.in')
  await d.waitSynced(phone)
  expect((await localAnswers(phone)) === 3, 'the phone has her 3 answers')
  await copyServer(phone, lap)
  await lap.evaluate(() => localStorage.setItem('r3-server-down', '1')) // the laptop is offline for a while
  await d.answer(lap, 2)
  await lap.evaluate(() => localStorage.removeItem('r3-server-down'))
  await deleteMyData(phone)
  await copyServer(phone, lap)
  const lapCard = await d.syncNow(lap)
  await waitCard(lap, /Before your progress is recorded/)
  expect((await localAnswers(lap)) === 5, `the laptop's next sync does not empty it (${await localAnswers(lap)} of 5 answers still there)`)
  expect(/Recording is switched off for your account/.test(await d.cardText(lap)), 'the laptop says recording is off, and shows the notice again' + (/Synced/.test(lapCard) ? ' (but it also said Synced)' : ''))
  s = await serverOf(lap, 'asha@test.in')
  expect(s.answers === 0 && !s.digest, `nothing was uploaded (server holds ${s.answers})`)
  await shot(lap, 'recording-off')
  await d.agree(lap, 'Asha')
  await d.waitSynced(lap)
  s = await serverOf(lap, 'asha@test.in')
  expect(s.answers === 5 && !!s.digest?.papers, `once she agrees again on the laptop, all 5 answers and the digest go up (${s.answers})`)
  await lapCtx.close()
  await phoneCtx.close()
}

if (only.includes('2')) {
  console.log('• 2: sign out with "remove from this device" while the server cannot be reached')
  const ctx = await demoContext(browser, { invites: INVITED })
  const page = await ctx.newPage()
  watch(page)
  await d.signIn(page, 'asha@test.in', 'Asha')
  await d.answer(page, 2)
  await d.syncNow(page)
  await page.evaluate(() => localStorage.setItem('r3-server-down', '1'))
  await d.answer(page, 3) // three answers the server never gets
  const out = await d.signOut(page, 'remove')
  expect(!out, 'the app refuses to sign out and remove')
  const card = await d.cardText(page)
  expect(/Nothing was removed, and you are still signed in/.test(card) && /not on the server yet/.test(card), 'and says so: nothing removed, still signed in, records not on the server')
  expect((await localAnswers(page)) === 5, `all 5 answers are still on the device (${await localAnswers(page)})`)
  expect((await serverOf(page, 'asha@test.in')).answers === 2, 'the server still has only 2')
  await shot(page, 'signout-blocked')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download a backup' }).click()])
  const file = path.join(OUT, 'r3-sync-backup.json')
  await download.saveAs(file)
  expect(JSON.parse(fs.readFileSync(file, 'utf8')).attempts.length === 5, 'a backup with all 5 answers is offered and downloads')
  expect((await page.getByRole('button', { name: 'Remove my progress from this device anyway' }).count()) === 1, 'only after the backup is "remove anyway" on offer')
  await page.evaluate(() => localStorage.removeItem('r3-server-down'))
  await page.getByRole('button', { name: 'Try again' }).click()
  await page.waitForSelector('.account-card input[type=email]')
  expect((await localAnswers(page)) === 0 && (await serverOf(page, 'asha@test.in')).answers === 5, 'with the server back, "Try again" sends everything and only then removes it')
  expect(/Signed out\. Your progress was removed from this device/.test(await d.cardText(page)), 'and says it was removed')
  await d.signIn(page, 'asha@test.in')
  await d.waitSynced(page)
  expect((await localAnswers(page)) === 5, `signing in again brings all 5 back (${await localAnswers(page)})`)

  // the person insists, with a backup in hand
  await page.evaluate(() => localStorage.setItem('r3-server-down', '1'))
  await d.answer(page, 1)
  expect(!(await d.signOut(page, 'remove')), 'refused again while offline')
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download a backup' }).click()])
  await page.getByRole('button', { name: 'Remove my progress from this device anyway' }).click()
  await page.waitForSelector('.account-card input[type=email]')
  expect((await localAnswers(page)) === 0, 'after a backup and a second confirmation, the person may remove it anyway')
  await page.evaluate(() => localStorage.removeItem('r3-server-down'))
  await ctx.close()
}

if (only.includes('3')) {
  console.log('• 3a: shared device, two tabs: Asha signs out and removes her progress in one; the other was left open')
  for (const variant of ['the open tab hears about it', 'the open tab hears nothing (frozen in the background)']) {
    const ctx = await demoContext(browser, { invites: INVITED })
    const a = await ctx.newPage()
    watch(a)
    await d.signIn(a, 'asha@test.in', 'Asha')
    await d.answer(a, 4)
    await d.syncNow(a)
    const before = await serverOf(a, 'asha@test.in')
    const b = await ctx.newPage()
    watch(b)
    // a tab the browser has frozen gets no word of what other tabs do
    if (variant.includes('nothing')) await b.addInitScript(() => window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true))
    await d.openMe(b)
    await b.goto(base + '#/')
    await b.waitForSelector('.mission')
    expect(await d.signOut(a, 'remove'), `[${variant}] Asha signs out and removes her progress`)
    expect((await localAnswers(a)) === 0, `[${variant}] the device is empty`)
    // Bala sits down and uses the tab that was already open: answers one question there
    await b.bringToFront()
    await d.answer(b, 1)
    const onDevice = await localAnswers(b)
    expect(onDevice === 1, `[${variant}] her answers do not come back when the old tab is used (${onDevice} on the device, 1 expected)`)
    // the old tab still believes Asha is signed in; its next sync must not touch her account
    await b.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await b.waitForTimeout(2500)
    await d.openMe(b)
    expect((await b.locator('.account-card input[type=email]').count()) === 1, `[${variant}] the old tab is signed out too`)
    let asha = await serverOf(b, 'asha@test.in')
    expect(asha.answers === 4 && JSON.stringify(asha.epochs) === JSON.stringify(before.epochs), `[${variant}] her account on the server is untouched: ${asha.answers} answers, no reset sent`)
    await d.signIn(a, 'bala@test.in', 'Bala')
    await d.settle(a)
    await d.syncNow(a)
    const bala = await serverOf(a, 'bala@test.in')
    expect(bala.answers <= 1, `[${variant}] Bala's account does not receive Asha's answers (${bala.answers})`)
    asha = await serverOf(a, 'asha@test.in')
    expect(asha.answers === 4 && JSON.stringify(asha.epochs) === JSON.stringify(before.epochs), `[${variant}] and Asha's account is still whole after Bala syncs`)
    await ctx.close()
  }

  console.log('• 3b: what "remove from this device" leaves behind')
  {
    const ctx = await demoContext(browser, { invites: INVITED })
    const a = await ctx.newPage()
    watch(a)
    await d.signIn(a, 'asha@test.in', 'Asha')
    await d.answer(a, 3)
    await d.syncNow(a)
    await resetAll(a) // kept for one Undo
    await d.syncNow(a)
    const keysBefore = await idbKeys(a)
    const sessionBefore = await a.evaluate(() => localStorage.getItem('pyq-session'))
    expect(keysBefore.includes('pyq-progress-before-import') && !!sessionBefore, 'before signing out there is an Undo copy and a half-done set on the device')
    expect(await d.signOut(a, 'remove'), 'she signs out and removes her progress')
    const keys = await idbKeys(a)
    expect(!keys.includes('pyq-progress-before-import') && !keys.includes('pyq-options-before-import'), `no Undo copy is left (${keys.filter((k) => /before-import/.test(k)).join(', ') || 'none'})`)
    const left = await a.evaluate(() => ['pyq-session', 'pyq-options-session', 'pyq-sync-link', 'pyq-sync-user'].filter((k) => localStorage.getItem(k) !== null))
    expect(left.length === 0, `no half-done set and no link to her account is left (${left.join(', ') || 'none'})`)
    expect(!keys.some((k) => String(k).startsWith('pyq-sync-meta')), 'nor any memory of what was synced')
    await d.signIn(a, 'bala@test.in', 'Bala')
    await d.openMe(a)
    const undo = await a
      .getByRole('button', { name: /Undo the (import|reset)/ })
      .waitFor({ timeout: 2500 })
      .then(() => true)
      .catch(() => false)
    expect(!undo, 'Bala is not offered "Undo the reset"')
    await d.syncNow(a)
    expect((await serverOf(a, 'bala@test.in')).answers === 0, 'and nothing of Asha’s reaches his account')
    await ctx.close()
  }

  console.log('• 3c: the second person removes the first one’s progress ("another account")')
  {
    const ctx = await demoContext(browser, { invites: INVITED })
    const a = await ctx.newPage()
    watch(a)
    await d.signIn(a, 'asha@test.in', 'Asha')
    await d.answer(a, 2)
    await d.syncNow(a)
    await resetAll(a)
    await a.evaluate(() => localStorage.setItem('r3-server-down', '1'))
    await d.answer(a, 2) // never sent
    expect(await d.signOut(a, 'keep'), 'Asha signs out and leaves her progress on the device')
    await a.evaluate(() => localStorage.removeItem('r3-server-down'))
    const before = await serverOf(a, 'asha@test.in')
    const b = await ctx.newPage()
    watch(b)
    await b.addInitScript(() => window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true))
    await b.goto(base + '#/')
    await b.waitForSelector('.mission')
    await d.signIn(a, 'bala@test.in')
    const conflict = await d.cardText(a)
    expect(/holds progress from another account/.test(conflict), 'Bala is told the device holds someone else’s progress')
    expect(/never sent to the server/.test(conflict) && (await a.getByRole('button', { name: 'Download a backup of it' }).count()) === 1, 'and that part of it was never sent, with a backup on offer (not "it is safe on the server")')
    await shot(a, 'conflict')
    await a.getByRole('button', { name: 'Remove it from this device and continue' }).click()
    await a.waitForSelector('.consent')
    await d.agree(a, 'Bala')
    await d.waitSynced(a)
    const keys = await idbKeys(a)
    expect(!keys.includes('pyq-progress-before-import'), 'the Undo copy went with it')
    await b.bringToFront()
    await d.answer(b, 1) // the tab that was open all along
    await b.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await b.waitForTimeout(2500)
    expect((await localAnswers(b)) === 1, `the tab left open does not bring her progress back (${await localAnswers(b)} on the device)`)
    await d.syncNow(a)
    expect((await serverOf(a, 'bala@test.in')).answers <= 1, 'Bala’s account holds only his own answer')
    const asha = await serverOf(a, 'asha@test.in')
    expect(asha.answers === before.answers && JSON.stringify(asha.epochs) === JSON.stringify(before.epochs), 'Asha’s account on the server is untouched')
    await ctx.close()
  }
}

if (only.includes('3')) {
  console.log('• 3d: "Delete all my progress" pressed on a device while its owner was signed out')
  {
    const ctx = await demoContext(browser, { invites: INVITED })
    const a = await ctx.newPage()
    watch(a)
    await d.signIn(a, 'asha@test.in', 'Asha')
    await d.answer(a, 4)
    await d.syncNow(a)
    const before = await serverOf(a, 'asha@test.in')
    expect(await d.signOut(a, 'keep'), 'Asha signs out and keeps her progress on her laptop')
    await resetAll(a) // someone at the laptop presses "Delete all my progress" while nobody is signed in
    await d.signIn(a, 'asha@test.in')
    await d.waitSynced(a)
    const asha = await serverOf(a, 'asha@test.in')
    expect(asha.answers === 4 && JSON.stringify(asha.epochs) === JSON.stringify(before.epochs), `signing in again does not wipe her account (and with it her other devices): ${asha.answers} answers on the server, no reset sent`)
    expect((await localAnswers(a)) === 4, `her answers come back onto the laptop (${await localAnswers(a)})`)
    await ctx.close()
  }

  console.log('• 3e: she removes her progress and signs in again in one tab; another tab heard nothing')
  {
    const ctx = await demoContext(browser, { invites: INVITED })
    const a = await ctx.newPage()
    watch(a)
    await d.signIn(a, 'asha@test.in', 'Asha')
    await d.answer(a, 1)
    await d.syncNow(a)
    await resetAll(a)
    await d.answer(a, 3)
    await d.syncNow(a)
    const b = await ctx.newPage()
    watch(b)
    await b.addInitScript(() => window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true))
    await d.openMe(b)
    await d.waitSynced(b)
    expect(await d.signOut(a, 'remove'), 'she signs out and removes her progress')
    await d.signIn(a, 'asha@test.in')
    await d.waitSynced(a)
    await d.answer(a, 1)
    await d.syncNow(a)
    const before = await serverOf(a, 'asha@test.in')
    // the other tab still holds the old copy and the old link; its next sync must stand down, not "reset" her account
    await b.bringToFront()
    await b.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await b.waitForTimeout(3000)
    const asha = await serverOf(a, 'asha@test.in')
    expect(asha.answers === 4 && JSON.stringify(asha.epochs) === JSON.stringify(before.epochs), `the stale tab changes nothing on the server (${asha.answers} answers, epochs ${JSON.stringify(asha.epochs) === JSON.stringify(before.epochs) ? 'unchanged' : 'CHANGED'})`)
    expect((await localAnswers(a)) === 4, `nor on the device (${await localAnswers(a)} answers)`)
    await ctx.close()
  }
}

if (only.includes('5')) {
  console.log('• 5: someone who signed in without an invite')
  const ctx = await demoContext(browser, { invites: [{ email: 'owner@test.in', role: 'owner' }] })
  const ownerCtx = await demoContext(browser, { invites: [{ email: 'owner@test.in', role: 'owner' }], viewport: { width: 1100, height: 900 } })
  const page = await ctx.newPage()
  const owner = await ownerCtx.newPage()
  watch(page)
  watch(owner)
  await d.signIn(page, 'bala@test.in', 'Bala')
  await d.answer(page, 2)
  await d.openMe(page)
  await page.waitForTimeout(800)
  let s = await serverOf(page, 'bala@test.in')
  expect(s.answers === 0 && !s.digest && !!s.consented, `nothing of his is recorded on the server (${s.answers} answers, digest ${!!s.digest})`)
  expect(/nothing is recorded on the server/.test(await d.cardText(page)), 'and the app tells him so')
  expect(!(await d.signOut(page, 'remove')) && /Nothing of yours is recorded on the server yet, so this device holds the only copy/.test(await d.cardText(page)),
    'he cannot "sign out and remove": the device holds the only copy, and the app says so')
  await shot(page, 'signout-not-recorded')
  expect((await localAnswers(page)) === 2, 'his 2 answers are still on the device')
  // a digest written past the app (as the reviewers did): the mentors must not see it
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('pyq-demo-db'))
    const me = db.profiles.find((p) => p.email === 'bala@test.in')
    db.servers[me.id] = { seq: 0, epochs: { upsc: 0, options: 0 }, attempts: [], qstate: [], notes: [], mocks: [], drill: [], meta: [], summary: { v: 1, flags: [{ qid: '2024-gs-001', text: 'ANSWER KEY CHANGED see link', t: Date.now() }] } }
    localStorage.setItem('pyq-demo-db', JSON.stringify(db))
  })
  await d.openMe(owner)
  await copyServer(page, owner)
  await d.signIn(owner, 'owner@test.in', 'Owner')
  await owner.goto(base + '#/mentor?tab=flags')
  await owner.waitForSelector('.mentor-page h2')
  expect(!(await owner.locator('main').innerText()).includes('ANSWER KEY CHANGED'), 'Reported errors shows nothing from someone not approved')
  await owner.goto(base + '#/mentor')
  await owner.waitForSelector('.mentor-page')
  await owner.waitForFunction(() => /waiting for approval/.test(document.querySelector('main')?.textContent ?? ''))
  expect((await owner.locator('.aspirant-card').count()) === 0, 'he is not among the aspirants')
  await owner.goto(base + '#/mentor/' + s.id)
  await owner.waitForFunction(() => /not allowed|Accuracy by subject/.test(document.querySelector('main')?.textContent ?? ''))
  expect(/no such person, or not allowed/.test(await owner.locator('main').innerText()), 'and his page cannot be opened')
  await owner.goto(base + '#/mentor?tab=people')
  await owner.waitForSelector('.invite-form')
  await owner.getByRole('button', { name: 'Approve' }).click()
  await owner.waitForSelector('text=bala@test.in approved')
  await owner.screenshot({ path: `${OUT}/r3-sync-people.png`, fullPage: true })
  // his device hears of the approval the next time it looks
  await page.evaluate((approvedId) => {
    const db = JSON.parse(localStorage.getItem('pyq-demo-db'))
    db.profiles.find((p) => p.id === approvedId).approved = true
    localStorage.setItem('pyq-demo-db', JSON.stringify(db))
  }, s.id)
  await page.reload()
  await d.openMe(page)
  const check = page.getByRole('button', { name: 'Check again' })
  if (await check.count()) await check.click()
  await d.waitSynced(page)
  s = await serverOf(page, 'bala@test.in')
  expect(s.answers === 2 && !!s.digest?.papers && !JSON.stringify(s.digest).includes('ANSWER KEY'), `once approved, his 2 answers and a real digest go up by themselves (${s.answers})`)
  await ctx.close()
  await ownerCtx.close()
}

if (only.includes('6')) {
  console.log('• 6: malformed digests and rows on the mentors’ screens')
  const prof = (id, email, role, approved) => ({ id, email, name: null, role, approved, consented_at: '2026-11-01T00:00:00Z', last_sync_at: null, created_at: '2026-11-01T00:00:00Z' })
  const srv = (summary, extra = {}) => ({ seq: 9, epochs: { upsc: 0, options: 0 }, gen: 0, attempts: [], qstate: [], notes: [], mocks: [], drill: [], meta: [], summary, ...extra })
  const ownerP = prof('owner', 'owner@test.in', 'owner', true)
  const cases = [
    ['{"v":1}', { v: 1 }],
    ['papers without numbers', { v: 1, lastDay: 1, papers: { gs: {}, csat: {} }, mocks: [{ id: 'm', score: 'x' }], weak: [{ s: 1 }], subjects: 'x' }],
    ['flags is not a list', { flags: 'x' }],
    ['a flag whose text is an object', { v: 1, flags: [{ qid: 'q', text: { a: 1 }, t: 1 }, { qid: '2024-gs-001', text: 'a real report', t: 2 }] }],
  ]
  for (const [label, digest] of cases) {
    const out = []
    for (const tab of ['aspirants', 'group', 'flags', 'people']) {
      const ctx = await demoContext(browser, {
        viewport: { width: 1100, height: 900 },
        storage: {
          'pyq-demo-db': JSON.stringify({ profiles: [ownerP, prof('asha', 'asha@test.in', 'aspirant', true)], invites: [], servers: { asha: srv(digest) } }),
          'pyq-demo-session': JSON.stringify({ userId: 'owner', email: 'owner@test.in' }),
        },
      })
      const page = await ctx.newPage()
      await page.goto(base + '#/mentor?tab=' + tab)
      await page.waitForSelector('.mentor-page, .card h2')
      await page.waitForTimeout(700)
      const crashed = (await page.locator('text=This screen could not be shown').count()) > 0
      const shown = (await page.locator('.mentor-page').count()) > 0
      out.push(`${tab}: ${crashed ? 'CRASH' : shown ? 'ok' : 'not shown'}`)
      if (tab === 'flags' && label.includes('text is an object')) expect((await page.locator('main').innerText()).includes('a real report'), 'a bad report is dropped on its own; the good one beside it still shows')
      await ctx.close()
    }
    expect(out.every((o) => o.endsWith(': ok')), `digest ${label}: ${out.join(', ')}`)
  }
  // rows of one aspirant written past the app
  const bad = srv(
    { v: 1 },
    {
      attempts: [
        ['upsc|x|1', { source: 'upsc', rec: { qid: 'x', t: 'not-a-time' }, wu: 0, seq: 1 }],
        ['upsc|2024-gs-001|5', { source: 'upsc', rec: { qid: '2024-gs-001', t: Date.now() - 1000, choice: 'zz', correct: 'yes', confidence: 3, mode: {} }, wu: 0, seq: 2 }],
        ['options|op-1|5', { source: 'options', rec: { qid: 'op-1', t: 5, choice: 9, correct: 'no' }, wu: 0, seq: 3 }],
      ],
      qstate: [
        ['upsc|2024-gs-001', { qid: '2024-gs-001', rec: { flag: 'x', srs: { box: 'x' }, note: 'smuggled' }, u: 'x', seq: 4 }],
        ['options|op-1', { qid: 'op-1', rec: { flag: { text: { a: 1 } }, srs: 5 }, u: 5, seq: 5 }],
        ['upsc|null', { qid: null, rec: null, seq: 6 }],
      ],
      notes: [['upsc|2024-gs-001', { qid: '2024-gs-001', note: { a: 1 }, u: 1, seq: 7 }]],
      mocks: [['m1', { id: 'm1', rec: { id: 'm1', answers: 'x' }, u: 1, seq: 8 }]],
      drill: [['s1', { sid: 's1', rec: 'x', t: 1, seq: 9 }]],
      meta: [['upsc', { rec: { settings: 'x' }, u: 1, seq: 9 }]],
    },
  )
  const ctx = await demoContext(browser, {
    viewport: { width: 1100, height: 900 },
    storage: {
      'pyq-demo-db': JSON.stringify({ profiles: [ownerP, prof('asha', 'asha@test.in', 'aspirant', true)], invites: [], servers: { asha: bad } }),
      'pyq-demo-session': JSON.stringify({ userId: 'owner', email: 'owner@test.in' }),
    },
  })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  await page.goto(base + '#/mentor/asha')
  await page.waitForFunction(() => /Accuracy by subject|could not be shown|not allowed/.test(document.querySelector('main')?.textContent ?? ''), null, { timeout: 15000 })
  const text = await page.locator('main').innerText()
  expect(text.includes('Accuracy by subject') && !text.includes('could not be shown') && !errs.length, 'an aspirant’s page opens even when their rows are damaged' + (errs.length ? ': ' + errs[0] : ''))
  expect(!text.includes('smuggled'), 'and a note hidden inside a question record is not shown')
  await ctx.close()
}

if (only.includes('7')) {
  console.log('• 7: a note too long for the server')
  const t0 = Date.now() - 60_000
  const progress = {
    version: 1,
    attempts: [{ qid: '2024-gs-001', t: t0, choice: 'a', correct: true, confidence: 'sure', mode: 'practice' }],
    q: { '2024-gs-001': { note: 'x'.repeat(20_001), nu: t0, u: t0 }, '2024-gs-002': { note: 'a short note', nu: t0, u: t0 } },
    mocks: [],
    settings: {},
    savedAt: t0,
  }
  const ctx = await demoContext(browser, { invites: INVITED, storage: { 'pyq-progress-v1': JSON.stringify(progress) } })
  const page = await ctx.newPage()
  watch(page)
  await d.signIn(page, 'asha@test.in', 'Asha')
  await d.waitSynced(page)
  const card = await d.cardText(page)
  expect(/1 record could not be sent because it is too large/.test(card), 'the app says one record is too large to send, and that it stays on the device')
  const s = await serverOf(page, 'asha@test.in')
  expect(s.answers === 1 && s.notes === 1, `everything else went up: the answer and the short note (${s.answers} answer, ${s.notes} note)`)
  await shot(page, 'too-large')
  expect(!(await d.signOut(page, 'remove')) && /1 record of your progress is too large to be sent, so it exists only on this device/.test(await d.cardText(page)), 'and "sign out and remove" refuses: that note exists only here')
  expect((await ls(page, 'pyq-progress-v1')).q['2024-gs-001'].note.length === 20_001, 'the long note is still on the device')
  await ctx.close()
}

if (only.includes('8')) {
  console.log('• 8a: the downloaded file')
  {
    const ctx = await demoContext(browser, {})
    const page = await ctx.newPage()
    watch(page)
    await page.goto(demoFileUrl() + '#/me')
    await page.waitForSelector('.page h1')
    await page.waitForTimeout(800)
    const card = (await page.locator('.account-card').count()) ? await page.locator('.account-card').innerText() : ''
    expect(/Signing in works on the website, not in this downloaded copy/.test(card) && (await page.locator('.account-card input').count()) === 0,
      'opened by double-click, a copy with a server configured offers no sign-in and says where to find it')
    if (card) await shot(page, 'file-only')
    await ctx.close()
  }

  console.log('• 8b: the normal build (dist/)')
  {
    const dist = path.join(ROOT, 'dist')
    const assets = fs.existsSync(path.join(dist, 'assets')) ? fs.readdirSync(path.join(dist, 'assets')).filter((f) => f.endsWith('.js')) : []
    if (!assets.length) expect(false, 'dist/ is missing: run `npm run build` first')
    else {
      const js = assets.map((f) => fs.readFileSync(path.join(dist, 'assets', f), 'utf8')).join('\n')
      expect(assets.length === 1 && !/<script[^>]+type="module"/.test(fs.readFileSync(path.join(dist, 'index.html'), 'utf8')), 'the app is still one classic script')
      expect(!js.includes('pyq-demo-db') && !js.includes('pyq-demo-session'), 'the demo server is not in it')
      expect(!js.includes('GoTrueClient') && !js.includes('PostgrestClient'), 'nor is Supabase’s code')
      expect(fs.existsSync(path.join(dist, 'vendor', 'supabase.js')), 'which ships beside it, to be loaded on sign-in')
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
      await ctx.addInitScript(() => {
        localStorage.setItem('pyq-cloud-demo', '1')
        localStorage.setItem('pyq-welcome', 'done')
        localStorage.setItem('pyq-demo-session', JSON.stringify({ userId: 'owner', email: 'owner@test.in' }))
      })
      const page = await ctx.newPage()
      watch(page)
      await page.goto(pathToFileURL(path.join(dist, 'index.html')).href + '#/me')
      await page.waitForSelector('.page h1')
      await page.waitForTimeout(600)
      expect((await page.locator('.account-card').count()) === 0, 'the pyq-cloud-demo flag switches nothing on in the normal build')
      await ctx.close()
    }
  }

  console.log('• 8c: a build with a Supabase project configured (its requests answered here, in the browser)')
  {
    await buildConfigured({ turnstile: true })
    const srv = await serveDir(CONFIGURED_DIST)
    const dd = driver(srv.base)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
    await ctx.addInitScript(() => {
      localStorage.setItem('pyq-welcome', 'done')
      localStorage.setItem('pyq-cloud-demo', '1') // must do nothing here
    })
    const seen = await mockSupabase(ctx)
    const loaded = []
    ctx.on('request', (r) => {
      if (/vendor\/supabase\.js|challenges\.cloudflare\.com/.test(r.url())) loaded.push(r.url())
    })
    // the human check's script, answered here: a widget that hands over a token when asked to render
    await ctx.route('https://challenges.cloudflare.com/**', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: `window.turnstile = { render(el, o) { el.textContent = 'human check (stub)'; window.__sitekey = o.sitekey; window.__pass = () => o.callback('token-from-the-check'); return 'w1' }, reset() { window.__resets = (window.__resets || 0) + 1 } }`,
      }),
    )
    const page = await ctx.newPage()
    watch(page)
    await dd.openMe(page)
    expect((await page.locator('.account-card input[type=email]').count()) === 1, 'on the website it offers signing in')
    expect(!loaded.some((u) => u.includes('vendor/supabase.js')) && seen.length === 0, 'Supabase’s code is not loaded, and nothing is sent, just by opening the app')
    await page.waitForFunction(() => !!window.__sitekey)
    await page.locator('.account-card input[type=email]').fill('asha@test.in')
    expect(await page.getByRole('button', { name: 'Email me a code' }).isDisabled(), 'with a human check configured, "Email me a code" waits for it')
    await page.evaluate(() => window.__pass())
    await page.getByRole('button', { name: 'Email me a code' }).click()
    await page.waitForSelector('.account-form input[inputmode=numeric]')
    expect(loaded.some((u) => u.includes('vendor/supabase.js')), 'asking for a code loads Supabase’s code')
    const otp = seen.find((r) => r.path === '/auth/v1/otp')
    expect(otp?.body?.email === 'asha@test.in' && otp?.body?.gotrue_meta_security?.captcha_token === 'token-from-the-check', 'the request for a code carries the email and the human check’s token')
    await page.locator('.account-form input[inputmode=numeric]').fill('123456')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForSelector('.account-card [role=alert]')
    expect(seen.some((r) => r.path === '/auth/v1/verify') && (await page.locator('.consent').count()) === 0, 'the demo code 123456 opens nothing here: the code is checked by the server')
    await page.locator('.account-form input[inputmode=numeric]').fill('654321')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForSelector('.consent')
    expect(!seen.some((r) => /rpc\/sync_push/.test(r.path)), 'signed in: the notice comes first, and nothing has been pushed')
    await page.locator('.consent input').fill('Asha')
    await page.getByRole('button', { name: 'I agree: record my progress' }).click()
    await page.waitForFunction(() => /Synced /.test(document.querySelector('.account-card')?.textContent ?? ''), null, { timeout: 15000 })
    const order = seen.map((r) => r.path.replace('/rest/v1/', '').replace('/auth/v1/', 'auth:'))
    const consentAt = order.indexOf('rpc/give_consent')
    const firstPull = order.indexOf('rpc/sync_pull')
    const firstPush = order.indexOf('rpc/sync_push')
    expect(consentAt >= 0 && firstPull > consentAt && (firstPush === -1 || firstPush > firstPull), `agreeing calls give_consent, then pulls before it pushes (${order.filter((p) => p.startsWith('rpc/')).join(' → ')})`)
    const pull = seen.find((r) => r.path.endsWith('rpc/sync_pull'))
    expect(pull?.body?.p_source === 'upsc' && pull?.body?.p_since === 0, 'sync_pull is called with p_source and p_since')
    await page.reload()
    await dd.openMe(page)
    expect(/Signed in as/.test(await page.locator('.account-card').innerText()), 'a reload finds the sign-in kept on the device (and loads Supabase’s code for it)')
    // the next visit starts with no connection: the sign-in cannot be checked, and the app says so instead of
    // showing the sign-in form as if the person were signed out
    await ctx.route('**/vendor/supabase.js', (route) => route.abort())
    await page.reload()
    await dd.openMe(page)
    const offlineCard = await page.locator('.account-card').innerText()
    expect(/Could not check whether you are signed in/.test(offlineCard) && (await page.locator('.account-card input[type=email]').count()) === 0, 'with no connection at start-up it says the sign-in could not be checked, and offers "Try again"')
    await page.locator('.account-card').screenshot({ path: `${OUT}/r3-sync-not-checked.png` })
    await ctx.unroute('**/vendor/supabase.js')
    await page.getByRole('button', { name: 'Try again' }).click()
    await page.waitForFunction(() => /Signed in as/.test(document.querySelector('.account-card')?.textContent ?? ''))
    expect(true, 'and "Try again" picks the sign-in up once the connection is back')
    await ctx.close()
    await srv.close()
    // the same configured build, opened as a double-clicked file
    const fileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    await fileCtx.addInitScript(() => localStorage.setItem('pyq-welcome', 'done'))
    const fileSeen = await mockSupabase(fileCtx)
    const filePage = await fileCtx.newPage()
    watch(filePage)
    await filePage.goto(pathToFileURL(path.join(CONFIGURED_DIST, 'index.html')).href + '#/me')
    await filePage.waitForSelector('.account-card')
    const fileCard = await filePage.locator('.account-card').innerText()
    expect(/Signing in works on the website, not in this downloaded copy/.test(fileCard) && /example\.invalid\/app/.test(fileCard) && (await filePage.locator('.account-card input').count()) === 0 && fileSeen.length === 0,
      'opened as a double-clicked file, the configured app offers no sign-in, sends nothing, and gives the website’s address')
    await shot(filePage, 'file-only-configured')
    await fileCtx.close()
  }
}

expect(!pageErrors.length, 'no errors in any page' + (pageErrors.length ? ': ' + [...new Set(pageErrors)].join(' | ') : ''))
await browser.close()
await close()
console.log(t.failed ? `\n${t.failed} check(s) failed.` : '\nSign-in, sync and the mentors’ dashboard hold up (third-review fixes).')
process.exit(t.failed ? 1 : 0)
