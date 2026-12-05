/**
 * The third review's critic simulation (GS only, 180 days, five seeds a scenario), to test "mocks bury
 * revision" under varied, stated assumptions. Uses the app's buildMission, nextMock, revisionOutlook,
 * catchUpPlan, dueQuestions, applyAnswer. Mocks follow the real submitMock rule: blanks log nothing;
 * confidence is optional.
 *
 * Adapted from pipeline/work/tmp/analysis-3/critic-learn/fair.test.ts; scenarios A to M are the critic's,
 * unchanged. The personas still sit whatever the plan calls "due now", which is now sometimes a 25-question
 * GS mixed test instead of an old, mostly practised paper, and never while revision is well behind.
 * "N days behind" is gone, so what is checked is the new projection. N and O are new: the student presses
 * "Revise N more" when Today shows it. The same file's output on the code before the fixes is
 * results/before-fair.txt.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { afterAll, describe, it, vi } from 'vitest'
import type { Bank, Choice, Confidence, MockSession, Progress, Question } from '../../src/types'
import { indexBank } from '../../src/lib/bank'
import { buildMission, daysUntil } from '../../src/lib/today'
import { dueQuestions } from '../../src/lib/filters'
import { applyAnswer, summarize } from '../../src/lib/store'
import { dayNumber } from '../../src/lib/srs'
import { isScorable } from '../../src/lib/scoring'
import { studyRates, catchUpPlan, coverage, FINAL_WEEKS_DAYS, nextMock, plannedMock, revisionOutlook } from '../../src/lib/plan'
import { buildSection } from '../../src/lib/sections'
import { reservedPapers } from '../../src/lib/today'

const OUT = process.env.SIM_OUT ?? 'pipeline/work/tmp/r3-learning/after'
mkdirSync(OUT, { recursive: true })
const bank = indexBank(JSON.parse(readFileSync('public/data/bank.json', 'utf8')) as Bank)
const out: string[] = []
const dbg: string[] = []
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}
type Recall = (box: number, overdue: number) => number
const RECALL: Record<string, Recall> = {
  // the reviewer's
  harsh: (b, o) => Math.min(0.95, Math.max(0.45, 0.7 + 0.05 * b - 0.004 * o)),
  // an MCQ seen before, explanation read, same four options: recognition is easier than free recall
  fair: (b, o) => Math.min(0.97, Math.max(0.6, 0.85 + 0.03 * b - 0.002 * o)),
}
interface P {
  name: string
  goal: number
  attendance: number
  mocks: boolean
  recall: keyof typeof RECALL
  /** first-try accuracy on an unseen GS question */
  first: number
  /** share of a mock's questions attempted (rest left blank, which logs nothing) */
  attempt: number
  /** marks Sure/Fairly sure/Guess in the mock (optional there) */
  mockConf: boolean
  /** does the fix set straight after the mock */
  fix: boolean
  /** extra Revise rounds: this many more revision answers on each of the N days after a mock */
  extra: number
  extraDays: number
  /** presses "Revise N more" on Today when it shows (probability per study day) */
  follow?: number
  seed: number
}
interface R { due: number[]; kept: number; checks: number; wontKept: number; wontChecks: number; mockItems: number; tried: number; mocks: number; tests: number; held: number; minutes: number; late: number; dueFromMock: number; pressed: number }

function run(p: P): R {
  const r = rng(p.seed)
  let prog: Progress = { version: 1, attempts: [], q: {}, mocks: [], settings: {} } as Progress
  const start = new Date(2026, 11, 7, 9, 0, 0).getTime()
  const exam = new Date(start + 180 * 86_400_000)
  const examDate = `${exam.getFullYear()}-${String(exam.getMonth() + 1).padStart(2, '0')}-${String(exam.getDate()).padStart(2, '0')}`
  prog.settings = { dailyGoal: p.goal, examDate }
  const seen = new Set<string>()
  const fromMock = new Set<string>()
  const lates: number[] = []
  const recall = RECALL[p.recall]
  let mockItems = 0, mocks = 0, minutes = 0, attended = 0
  let checks = 0, kept = 0, wontChecks = 0, wontKept = 0, tests = 0, held = 0, pressed = 0
  // what the plan said about revision: "back on schedule in about N days" (N up to 14) / "will not catch up in the next two weeks"
  const will: { by: number; kept: boolean }[] = []
  const wont: { until: number; broken: boolean }[] = []
  let lastMockDay = -99
  const due: number[] = []

  // the answer sheet of a mock just sat, as the app stores it (the plan reads it to size the next mock's revision)
  const sheet = (qs: Question[], now: number) => {
    const ids = new Set(qs.map((q) => q.id))
    const answers: Record<string, Choice> = {}
    const confidence: Record<string, Confidence> = {}
    for (let i = prog.attempts.length - 1; i >= 0 && prog.attempts[i].t === now; i--) {
      const a = prog.attempts[i]
      if (a.mode !== 'mock' || !ids.has(a.qid) || !a.choice) continue
      answers[a.qid] = a.choice
      if (a.confidence) confidence[a.qid] = a.confidence
    }
    return { answers, confidence }
  }

  const answer = (q: Question, now: number, today: number, mode: 'practice' | 'revision' | 'mock', withConf = true) => {
    const st = prog.q[q.id]
    let pc: number
    if (st?.srs) {
      const od = Math.max(0, today - st.srs.due)
      if (st.srs.due <= today) lates.push(od)
      pc = recall(st.srs.box, od)
    } else if (seen.has(q.id)) pc = p.recall === 'harsh' ? 0.75 : 0.9
    else pc = p.first
    const ok = r() < pc
    const u = r()
    const conf: Confidence | null = !withConf ? null : ok ? (u < 0.5 ? 'sure' : u < 0.85 ? 'fair' : 'guess') : u < 0.25 ? 'sure' : u < 0.65 ? 'fair' : 'guess'
    const wrongs = (['a', 'b', 'c', 'd'] as Choice[]).filter((c) => c !== q.answer)
    prog = applyAnswer(prog, q, ok ? q.answer! : wrongs[Math.floor(r() * 3)], conf, mode, now)
    seen.add(q.id)
    return ok
  }

  for (let d = 0; d < 180; d++) {
    const now = start + d * 86_400_000
    vi.setSystemTime(now)
    const today = dayNumber(now)
    const left = daysUntil(examDate, new Date(now))
    const final = left !== null && left >= 0 && left <= FINAL_WEEKS_DAYS
    // the claims under test: "back on schedule in about N days" (true if it is, within 1.5N+1 days), and
    // "will not catch up in the next two weeks" (true if revision is behind on every one of the next 14 days)
    const behindNow = revisionOutlook(bank, prog, 'gs', p.goal, today, left).behind
    for (const c of will.splice(0)) {
      if (!behindNow) c.kept = true
      if (c.kept || today >= c.by) {
        checks++
        if (c.kept) kept++
      } else will.push(c)
    }
    for (const c of wont.splice(0)) {
      if (!behindNow) c.broken = true
      if (c.broken || today >= c.until) {
        wontChecks++
        if (!c.broken) wontKept++
      } else wont.push(c)
    }
    if ([30, 60, 90, 120, 150, 179].includes(d)) due.push(dueQuestions(bank.questions, prog, today).filter((q) => q.paper === 'gs').length)
    if (r() > p.attendance) continue
    attended++
    const plan = nextMock(bank, prog, 'gs', left, today)
    if (p.mocks && plan.held) held++
    // the timed test the plan suggests once no paper is left that would still measure readiness
    if (p.mocks && !plan.paper && plan.test && plan.dueIn === 0 && r() < 0.6) {
      const qs = buildSection(bank, prog, plan.test, reservedPapers(bank, prog), now, today)
      for (const q of qs) {
        if (r() > p.attempt) continue
        answer(q, now, today, 'mock', p.mockConf)
      }
      qs.filter((q) => prog.q[q.id]?.srs).forEach((q) => fromMock.add(q.id))
      prog = { ...prog, mocks: [...prog.mocks, { id: plan.test + d, paperKey: 'section-gs', ids: qs.map((q) => q.id), section: plan.test, startedAt: now, durationMs: 1.8e6, ...sheet(qs, now), review: {}, cursor: 0, submittedAt: now } as MockSession] }
      tests++
      minutes += 40
      lastMockDay = d
      continue
    }
    if (p.mocks && plan.paper && plan.dueIn === 0 && r() < 0.6) {
      const qs = bank.byPaperKey.get(plan.paper.key)!.filter(isScorable)
      const toFix: Question[] = []
      for (const q of qs) {
        if (r() > p.attempt) continue // left blank: submitMock logs nothing
        const ok = answer(q, now, today, 'mock', p.mockConf)
        if (!ok || prog.attempts[prog.attempts.length - 1].confidence === 'guess') toFix.push(q)
      }
      const inQueue = qs.filter((q) => prog.q[q.id]?.srs)
      inQueue.forEach((q) => fromMock.add(q.id))
      mockItems += inQueue.length
      prog = { ...prog, mocks: [...prog.mocks, { id: plan.paper.key + d, paperKey: plan.paper.key, startedAt: now, durationMs: 7.2e6, ...sheet(qs, now), review: {}, cursor: 0, submittedAt: now } as MockSession] }
      mocks++
      minutes += 150
      lastMockDay = d
      if (p.fix) {
        for (const q of toFix) answer(q, now, today, 'revision')
        minutes += toFix.length * 1.5
      }
      continue
    }
    const outlook = revisionOutlook(bank, prog, 'gs', p.goal, today, left, p.mocks ? plannedMock(bank, prog, 'gs', plan, today) : null)
    const catchUp = catchUpPlan(bank, prog, 'gs', p.goal, outlook, today)
    const m = buildMission(bank, prog, 'gs', p.goal, today, undefined, final)
    if (process.env.SIM_DEBUG && p.name.startsWith(process.env.SIM_DEBUG) && p.seed === 11) dbg.push(`d${d} due ${outlook.backlog} ${outlook.trend} days=${outlook.catchUpDays} in14=${outlook.in14} arriving=${outlook.arriving} extra=${outlook.extra} set=${m.due.length}+${m.fresh.length} rates=${JSON.stringify(Object.fromEntries(Object.entries(studyRates(prog, 'gs', today)).map(([k, v]) => [k, Math.round(v * 100) / 100])))}`)
    if (outlook.behind && !final) {
      if (outlook.trend === 'clearing') will.push({ by: today + Math.ceil(outlook.catchUpDays! * 1.5) + 1, kept: false })
      else if (outlook.trend === 'stuck') wont.push({ until: today + 14, broken: false })
    }
    for (const q of m.due) answer(q, now, today, 'revision')
    for (const q of [...m.fresh, ...m.sweep]) answer(q, now, today, 'practice')
    minutes += m.due.length * 1.5 + (m.fresh.length + m.sweep.length) * 2.5
    if (p.follow && catchUp.target > 0 && r() < p.follow) {
      const more = dueQuestions(bank.questions, prog, today).filter((q) => q.paper === 'gs').slice(0, catchUp.target)
      for (const q of more) answer(q, now, today, 'revision')
      minutes += more.length * 1.5
      pressed += more.length
    }
    if (p.extra && d - lastMockDay <= p.extraDays) {
      const more = dueQuestions(bank.questions, prog, today).filter((q) => q.paper === 'gs').slice(0, p.extra)
      for (const q of more) answer(q, now, today, 'revision')
      minutes += more.length * 1.5
    }
  }
  const s = [...lates].sort((a, b) => a - b)
  const cg = coverage(bank, prog, 'gs')
  const endDue = dueQuestions(bank.questions, prog, dayNumber(start + 179 * 86_400_000)).filter((q) => q.paper === 'gs')
  return { due, kept, checks, wontKept, wontChecks, mockItems, tried: Math.round((cg.done / cg.total) * 100), mocks, tests, held, minutes: Math.round(minutes / attended), late: s[Math.floor(s.length / 2)] ?? 0, dueFromMock: endDue.filter((q) => fromMock.has(q.id)).length, pressed }
}

const base: Omit<P, 'name' | 'seed'> = { goal: 20, attendance: 0.85, mocks: true, recall: 'harsh', first: 0.48, attempt: 1, mockConf: true, fix: false, extra: 0, extraDays: 0 }
const SEEDS = [11, 23, 37, 51, 77]
function many(name: string, o: Partial<P>) {
  const rs = SEEDS.map((seed) => run({ ...base, ...o, name, seed }))
  const avg = (f: (x: R) => number) => Math.round(rs.reduce((n, x) => n + f(x), 0) / rs.length)
  const sum = (f: (x: R) => number) => rs.reduce((n, x) => n + f(x), 0)
  out.push(
    `${name}\n   GS due d30/60/90/120/150/179: ${[0, 1, 2, 3, 4, 5].map((i) => avg((x) => x.due[i])).join(' / ')}  (range at d179 ${Math.min(...rs.map((x) => x.due[5]))}-${Math.max(...rs.map((x) => x.due[5]))}; of the d179 due, ${avg((x) => x.dueFromMock)} first entered the queue from a mock or test)` +
      `\n   full mocks ${avg((x) => x.mocks)}, suggested GS mixed tests ${avg((x) => x.tests)}, study days the mock was held for revision ${avg((x) => x.held)}, queue items made by full mocks ${avg((x) => x.mockItems)}, non-reserved GS tried ${avg((x) => x.tried)}%, min/attended day ${avg((x) => x.minutes)}, median lateness ${avg((x) => x.late)} d` +
      `\n   plan said "back on schedule in about N days": true within 1.5N+1 days ${sum((x) => x.kept)} of ${sum((x) => x.checks)}; said "will not catch up in the next two weeks": still behind 2 weeks later ${sum((x) => x.wontKept)} of ${sum((x) => x.wontChecks)}` +
      (o.follow ? `; extra revision answers from "Revise N more": ${avg((x) => x.pressed)}` : ''),
  )
}
describe('critic sim', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  it('runs', () => {
    many('A. reviewer persona re-done (harsh recall, 48% first try, every mock question answered with a confidence), mocks', {})
    many('B. same, NO mocks', { mocks: false })
    many('C. fair recall (85% at step 1), 48% first try, all answered + confidence, mocks', { recall: 'fair' })
    many('D. fair recall, NO mocks', { recall: 'fair', mocks: false })
    many('E. FAIR PERSONA: fair recall, 55% first try, attempts 80 of 100 in a mock, no confidence marks in mocks, does the fix set', { recall: 'fair', first: 0.55, attempt: 0.8, mockConf: false, fix: true })
    many('F. fair persona but marks confidence in mocks', { recall: 'fair', first: 0.55, attempt: 0.8, mockConf: true, fix: true })
    many('G. fair persona, NO mocks', { recall: 'fair', first: 0.55, mocks: false })
    many('H. fair persona + 20 extra revision answers on each of the 5 study days after a mock', { recall: 'fair', first: 0.55, attempt: 0.8, mockConf: false, fix: true, extra: 20, extraDays: 5 })
    many('I. fair persona, goal 30', { recall: 'fair', first: 0.55, attempt: 0.8, mockConf: false, fix: true, goal: 30 })
    many('J. fair persona, goal 50', { recall: 'fair', first: 0.55, attempt: 0.8, mockConf: false, fix: true, goal: 50 })
    many('K. fair persona, goal 30, NO mocks', { recall: 'fair', first: 0.55, goal: 30, mocks: false })
    many('L. harsh recall, fair mock behaviour (80 attempted, no confidence), fix set', { first: 0.48, attempt: 0.8, mockConf: false, fix: true })
    many('M. fair persona without the fix set (does the fix set change the queue?)', { recall: 'fair', first: 0.55, attempt: 0.8, mockConf: false, fix: false })
    many('N. NEW: fair persona who presses "Revise N more" on 7 study days in 10 when Today shows it', { recall: 'fair', first: 0.55, attempt: 0.8, mockConf: false, fix: true, follow: 0.7 })
    many('O. NEW: reviewer persona (harsh recall, confidence marked in mocks) who presses "Revise N more" on 7 days in 10', { follow: 0.7 })
  })
  afterAll(() => {
    writeFileSync(`${OUT}/fair.out.txt`, out.join('\n\n'))
    if (dbg.length) writeFileSync(`${OUT}/debug.txt`, dbg.join('\n'))
  })
})
