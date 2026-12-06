/**
 * 180-day simulation of the whole daily system, run on the app's own code: buildMission, nextMock,
 * revisionOutlook, catchUpPlan, daysSincePractised, buildSection (CSAT block, GS mixed), restedConcept,
 * dueQuestions, applyAnswer, applyOptAnswer, optShareToday, keptOptYears.
 *
 * Adapted from the third review's pipeline/work/tmp/analysis-3/learning/sim3.test.ts. The personas,
 * attendance, recall model and minutes per question are the reviewer's, unchanged. What changed is only
 * what the app now tells the student, which the personas follow as before:
 *   - they sit what the plan calls "due now": a full paper, or the timed test it suggests instead;
 *   - From the options offers only the years that are open, and its revision comes as a daily share;
 *   - the repeated-concept card serves the set the app builds (no question answered in the last 2 days);
 *   - "N days behind" is gone, so the check is on the new projection (see `claims` below).
 * Two personas are new: C1 and C2 press the "Revise N more" button that Today now shows.
 *
 * The output of the same file on the code before the fixes is results/before-sim3.txt.
 * Run from pyq-app/: npx vitest run --config scripts/r3-learning-sim/vitest.config.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { afterAll, describe, it, vi } from 'vitest'
import type { Bank, Choice, Confidence, MockSession, PaperKind, Progress, Question } from '../../src/types'
import { indexBank } from '../../src/lib/bank'
import { buildMission, daysUntil, reservedPapers, restedConcept } from '../../src/lib/today'
import { dueQuestions } from '../../src/lib/filters'
import { applyAnswer, summarize } from '../../src/lib/store'
import { dayNumber } from '../../src/lib/srs'
import { isScorable } from '../../src/lib/scoring'
import { catchUpPlan, coverage, daysSincePractised, examPace, FINAL_WEEKS_DAYS, nextMock, plannedMock, revisionOutlook } from '../../src/lib/plan'
import { buildSection, type SectionKind } from '../../src/lib/sections'
import { applyOptAnswer, dueOptIds, emptyOptProgress, summarizeOpt, type OptProgress } from '../../src/lib/optionStore'
import { keptOptYears, optShareToday } from '../../src/lib/optionPlan'
import { freshScore } from '../../src/lib/seen'

const OUT = process.env.SIM_OUT ?? 'pipeline/work/tmp/r3-learning/after'
mkdirSync(OUT, { recursive: true })
const bank = indexBank(JSON.parse(readFileSync('public/data/bank.json', 'utf8')) as Bank)
const optQs: { id: string; year: number; sourceQid: string; answer: Choice }[] = [
  ...JSON.parse(readFileSync('data/option-questions/2026-gs.json', 'utf8')).questions,
  ...JSON.parse(readFileSync('data/option-questions/2025-gs.json', 'utf8')).questions,
]
// the order the options page offers: newest paper first, then by source question (the simulated student leaves
// the years kept for a mock until that mock is sat, as the page advises)
const optOrder = [...optQs].sort((a, b) => b.year - a.year || a.sourceQid.localeCompare(b.sourceQid) || a.id.localeCompare(b.id))
const out: string[] = []

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}
const recallP = (box: number, overdue: number) => Math.min(0.95, Math.max(0.45, 0.7 + 0.05 * box - 0.004 * overdue))

interface P {
  name: string
  goal: number
  attendance: number
  /** does the CSAT daily block when Today's CSAT card shows (prob per showing) */
  csatBlock: number
  /** also does Today's set on the CSAT tab with this goal (0 = never opens the CSAT tab) */
  csatGoal: number
  /** sits a full mock (or the timed test suggested in its place) when the plan says it is due now (prob per attended day while due) */
  mockTake: number
  /** sits CSAT mocks too */
  csatMocks: boolean
  /** share of attended days the repeated-concept card is followed */
  conceptDays: number
  /** new From-the-options questions per attended day, and whether its due revision (the day's share) is done */
  optNew: number
  optRevise: boolean
  /** GS mixed timed test every N days (0 = never) */
  gsMixedEvery: number
  /** extra Revise round of this many on half of attended days */
  extra?: number
  /** presses "Revise N more" on Today (prob per attended day it shows) */
  followCatchUp?: number
  seed?: number
  dump?: string
}

// minutes per item (assumption): reading the explanation after a new GS question is most of the time
const MIN = { gsNew: 2.5, gsRev: 1.5, csat: 3, opt: 2, optRev: 1.5, mock: 150, section: 1.6 }

function run(p: P) {
  const r = rng(p.seed ?? 11)
  let prog: Progress = { version: 1, attempts: [], q: {}, mocks: [], settings: {} } as Progress
  let opt: OptProgress = emptyOptProgress()
  const start = new Date(2026, 11, 7, 9, 0, 0).getTime()
  const exam = new Date(start + 180 * 86_400_000)
  const examDate = `${exam.getFullYear()}-${String(exam.getMonth() + 1).padStart(2, '0')}-${String(exam.getDate()).padStart(2, '0')}`
  prog.settings = { dailyGoal: p.goal, examDate }
  const late: Record<PaperKind, number[]> = { gs: [], csat: [] }
  const snaps: string[] = []
  const minutes: number[] = []
  const mocksSat: string[] = []
  const tests: Record<string, number> = {}
  const optFirstDay: Record<number, number> = {}
  let optDone = 0
  let conceptAns = 0
  let conceptMassed = 0
  let csatCardDays = 0
  const mockDueWaits: number[] = []
  let mockDueSince: number | null = null
  let heldDays = 0
  let behindDaysCount = 0
  let attended = 0
  let mockSrs = 0
  let dumped = false
  let reservedTouchedOpt = 0
  let catchUpAnswers = 0
  let catchUpDays = 0
  const lastAnswered = new Map<string, number>()
  const freshAtMock: string[] = []
  // claims the plan made about revision: "back on schedule in about N days" / "will not catch up on the set alone"
  const will: { by: number; kept: boolean }[] = []
  const wont: { until: number; broken: boolean }[] = []
  let willChecks = 0
  let willKept = 0
  let wontChecks = 0
  let wontKept = 0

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

  const answer = (q: Question, now: number, today: number, mode: 'practice' | 'revision' | 'mock') => {
    const st = prog.q[q.id]
    let pc: number
    if (st?.srs) {
      const od = Math.max(0, today - st.srs.due)
      if (st.srs.due <= today) late[q.paper].push(od)
      pc = recallP(st.srs.box, od)
    } else if (lastAnswered.has(q.id)) pc = 0.75
    else pc = q.paper === 'csat' ? 0.6 : 0.48
    const ok = r() < pc
    const u = r()
    const conf: Confidence = ok ? (u < 0.5 ? 'sure' : u < 0.85 ? 'fair' : 'guess') : u < 0.25 ? 'sure' : u < 0.65 ? 'fair' : 'guess'
    const wrongs = (['a', 'b', 'c', 'd'] as Choice[]).filter((c) => c !== q.answer)
    prog = applyAnswer(prog, q, ok ? q.answer! : wrongs[Math.floor(r() * 3)], conf, mode, now)
    lastAnswered.set(q.id, today)
  }
  const sitSection = (kind: SectionKind, now: number, today: number) => {
    const qs = buildSection(bank, prog, kind, reservedPapers(bank, prog), now, today)
    for (const q of qs) answer(q, now, today, 'mock')
    const m = { id: kind + today, paperKey: 'section-' + (kind === 'gs-mixed' ? 'gs' : 'csat'), ids: qs.map((q) => q.id), section: kind, startedAt: now, durationMs: 1, ...sheet(qs, now), review: {}, cursor: 0, submittedAt: now } as MockSession
    prog = { ...prog, mocks: [...prog.mocks, m] }
    tests[kind] = (tests[kind] ?? 0) + 1
    return qs.length
  }

  for (let d = 0; d < 180; d++) {
    const now = start + d * 86_400_000
    vi.setSystemTime(now)
    const today = dayNumber(now)
    const left = daysUntil(examDate, new Date(now))
    const final = left !== null && left >= 0 && left <= FINAL_WEEKS_DAYS
    // the claims made on earlier days, checked against what happened
    const behindNow = revisionOutlook(bank, prog, 'gs', p.goal, today, left).behind
    for (const c of will.splice(0)) {
      if (!behindNow) c.kept = true
      if (c.kept || today >= c.by) {
        willChecks++
        if (c.kept) willKept++
      } else will.push(c)
    }
    for (const c of wont.splice(0)) {
      if (!behindNow) c.broken = true
      if (c.broken || today >= c.until) {
        wontChecks++
        if (!c.broken) wontKept++
      } else wont.push(c)
    }
    if (r() > p.attendance) continue
    attended++
    let mins = 0

    // 1. what the plan calls "due now": a full paper, or the timed test it suggests instead
    const gsPlan = nextMock(bank, prog, 'gs', left, today, opt)
    if (gsPlan.held) heldDays++
    if (gsPlan.dueIn === 0) mockDueSince ??= d
    let mockToday = false
    for (const paper of (p.csatMocks ? ['gs', 'csat'] : ['gs']) as PaperKind[]) {
      if (mockToday) break
      const plan = paper === 'gs' ? gsPlan : nextMock(bank, prog, paper, left, today, opt)
      if (plan.dueIn !== 0 || r() >= p.mockTake) continue
      if (plan.paper) {
        const qs = bank.byPaperKey.get(plan.paper.key)!
        const fs = freshScore(qs, prog, { startedAt: now, answers: {}, confidence: {} } as MockSession, opt)
        if (paper === 'gs') freshAtMock.push(`${plan.paper.year}: ${fs.seen} seen (${fs.viaOptions} through options)`)
        for (const q of qs) if (isScorable(q)) answer(q, now, today, 'mock')
        const m = { id: plan.paper.key + d, paperKey: plan.paper.key, startedAt: now, durationMs: 7.2e6, ...sheet(qs, now), review: {}, cursor: 0, submittedAt: now } as MockSession
        prog = { ...prog, mocks: [...prog.mocks, m] }
        mocksSat.push(`${plan.paper.key}@d${d}`)
        mins += MIN.mock
        mockSrs += qs.filter((q) => prog.q[q.id]?.srs?.due === today + 1).length
      } else if (plan.test) {
        mins += 30 + 10 + 0 * sitSection(plan.test, now, today)
        mocksSat.push(`${plan.test}@d${d}`)
      } else continue
      if (paper === 'gs' && mockDueSince !== null) {
        mockDueWaits.push(d - mockDueSince)
        mockDueSince = null
      }
      mockToday = true
    }

    // 2. the CSAT card on the GS tab (gap >= 4 days, or never and 40+ answered)
    const gap = daysSincePractised(prog, 'csat', today)
    if (!mockToday && (gap === null ? summarize(prog).size >= 40 : gap >= 4)) {
      csatCardDays++
      if (r() < p.csatBlock) mins += 12 + 5 + 0 * sitSection('csat-block', now, today)
    }

    // 3. Today's set, GS tab
    if (!mockToday) {
      const outlook = revisionOutlook(bank, prog, 'gs', p.goal, today, left, plannedMock(bank, prog, 'gs', gsPlan, today))
      const plan = catchUpPlan(bank, prog, 'gs', p.goal, outlook, today)
      const m = buildMission(bank, prog, 'gs', p.goal, today, undefined, final)
      if (outlook.behind) {
        behindDaysCount++
        if (!final) {
          if (outlook.trend === 'clearing') will.push({ by: today + Math.ceil(outlook.catchUpDays! * 1.5) + 1, kept: false })
          else if (outlook.trend === 'stuck') wont.push({ until: today + 14, broken: false })
        }
      }
      for (const q of m.due) answer(q, now, today, 'revision')
      for (const q of m.fresh) answer(q, now, today, 'practice')
      for (const q of m.sweep) answer(q, now, today, 'practice')
      mins += m.due.length * MIN.gsRev + m.fresh.length * MIN.gsNew + m.sweep.length * MIN.gsRev
      // the "Revise N more" button
      if (p.followCatchUp && plan.target > 0 && r() < p.followCatchUp) {
        const more = dueQuestions(bank.questions, prog, today).filter((q) => q.paper === 'gs').slice(0, plan.target)
        for (const q of more) answer(q, now, today, 'revision')
        mins += more.length * MIN.gsRev
        catchUpAnswers += more.length
        if (more.length) catchUpDays++
      }
      // 4. CSAT tab
      if (p.csatGoal) {
        const c = buildMission(bank, prog, 'csat', p.csatGoal, today, undefined, final)
        for (const q of c.due) answer(q, now, today, 'revision')
        for (const q of [...c.fresh, ...c.sweep]) answer(q, now, today, 'practice')
        mins += (c.due.length + c.fresh.length + c.sweep.length) * MIN.csat
      }
      if (p.extra && r() < 0.5) {
        const more = dueQuestions(bank.questions, prog, today).filter((q) => q.paper === 'gs').slice(0, p.extra)
        for (const q of more) answer(q, now, today, 'revision')
        mins += more.length * MIN.gsRev
      }
      // 5. repeated concept card (hidden while revision is well behind or in the final weeks, as on Today)
      const showConcept = !final && !nextMock(bank, prog, 'gs', left, today, opt).held
      if (showConcept && r() < p.conceptDays) {
        const rep = restedConcept(bank, prog, 'gs', reservedPapers(bank, prog), today)
        if (rep) {
          for (const q of rep.set) {
            const la = lastAnswered.get(q.id)
            if (la !== undefined && today - la <= 1) conceptMassed++
            conceptAns++
            answer(q, now, today, 'practice')
          }
          mins += rep.set.length * MIN.gsNew
        }
      }
      // 6. GS mixed timed test
      if (p.gsMixedEvery && d % p.gsMixedEvery === 0 && d > 0) mins += 30 + 10 + 0 * sitSection('gs-mixed', now, today)
    }

    // 7. From the options: the day's share of revision, then new questions from the years that are open
    if (p.optRevise) {
      for (const id of optShareToday(opt, today).share) {
        const st = opt.q[id]!.srs!
        const ok = r() < recallP(st.box, Math.max(0, today - st.due))
        opt = applyOptAnswer(opt, id, 'a', ok, ok ? 'fair' : 'guess', now)
        mins += MIN.optRev
      }
    }
    if (p.optNew) {
      const locked = keptOptYears(bank, prog)
      const done = summarizeOpt(opt)
      const offer = optOrder.filter((q) => !locked.has(q.year) && !done.has(q.id)).slice(0, p.optNew)
      for (const oq of offer) {
        optFirstDay[oq.year] ??= d
        if (reservedPapers(bank, prog).has(`${oq.year}-gs`)) reservedTouchedOpt++
        const ok = r() < 0.55
        opt = applyOptAnswer(opt, oq.id, 'a', ok, ok ? (r() < 0.5 ? 'sure' : 'fair') : 'fair', now)
        mins += MIN.opt
        optDone++
      }
    }
    minutes.push(mins)

    if (p.dump && d >= 90 && !dumped) {
      dumped = true
      writeFileSync(p.dump, JSON.stringify({ now, today, prog, opt }))
    }
    if ([30, 60, 90, 120, 150, 158, 179].includes(d)) {
      const sum = summarize(prog)
      const dueGs = dueQuestions(bank.questions, prog, today).filter((q) => q.paper === 'gs').length
      const dueCs = dueQuestions(bank.questions, prog, today).filter((q) => q.paper === 'csat').length
      const cg = coverage(bank, prog, 'gs')
      const cc = coverage(bank, prog, 'csat')
      const wrongGs = bank.questions.filter((q) => q.paper === 'gs' && sum.get(q.id)?.status === 'wrong').length
      const wrongCs = bank.questions.filter((q) => q.paper === 'csat' && sum.get(q.id)?.status === 'wrong').length
      const o = revisionOutlook(bank, prog, 'gs', p.goal, today, left, plannedMock(bank, prog, 'gs', nextMock(bank, prog, 'gs', left, today, opt), today))
      const line = !o.behind
        ? 'up to date'
        : o.trend === 'clearing'
          ? `back on schedule in about ${o.catchUpDays} days`
          : `${o.trend === 'stuck' ? 'will not catch up in the next two weeks' : 'only just holding'} (about ${o.in14} waiting then); add ${o.extra} a day -> ${o.extraDays ?? 'more than 42'} days`
      const pace = examPace(bank, prog, 'gs', p.goal, left, today)
      snaps.push(
        `d${d}: GS due ${dueGs} (plan: ${line}), CSAT due ${dueCs}; tried GS ${Math.round((cg.done / cg.total) * 100)}% CSAT ${Math.round((cc.done / cc.total) * 100)}% (of non-reserved)${pace ? `; plan says: will reach ${Math.round(pace.willReach * 100)}% of GS${pace.needGoal ? `, all of it needs about ${pace.needGoal} a day` : ''}` : ''}; still wrong GS ${wrongGs} CSAT ${wrongCs}; options done ${optDone}, options due ${dueOptIds(opt, today).length}; reserved now ${[...reservedPapers(bank, prog)].sort().join(',') || 'none'}`,
      )
    }
  }
  const q = (a: number[], f: number) => {
    const s = [...a].sort((x, y) => x - y)
    return s[Math.floor(s.length * f)] ?? 0
  }
  const lateLast = (a: number[]) => a.slice(Math.floor(a.length / 2))
  out.push(`\n## ${p.name}`)
  out.push(snaps.join('\n'))
  out.push(`attended ${attended} days; minutes/attended day mean ${(minutes.reduce((a, b) => a + b, 0) / minutes.length).toFixed(0)} median ${q(minutes, 0.5).toFixed(0)} p90 ${q(minutes, 0.9).toFixed(0)}`)
  out.push(`revision lateness GS median ${q(late.gs, 0.5)} p90 ${q(late.gs, 0.9)} (second half of run: median ${q(lateLast(late.gs), 0.5)} p90 ${q(lateLast(late.gs), 0.9)}); CSAT revisions served ${late.csat.length}, median late ${q(late.csat, 0.5)}`)
  out.push(`mocks and suggested tests sat ${mocksSat.length}: ${mocksSat.join(' ')}; GS days from "due now" to sat: ${mockDueWaits.join(',')}; days the GS mock was held for revision: ${heldDays}`)
  out.push(`GS papers at the moment they were sat: ${freshAtMock.join('; ') || '-'}`)
  out.push(`revision items created by full mocks (due next day after the mock): ${mockSrs}`)
  out.push(`timed tests: ${JSON.stringify(tests)}; CSAT card shown on ${csatCardDays} days`)
  out.push(
    `behind on ${behindDaysCount} attended days; plan said "back on schedule in about N days" ${willChecks} times, true within 1.5N+1 days ${willKept} (${willChecks ? Math.round((100 * willKept) / willChecks) : 0}%); said "will not catch up in the next two weeks" ${wontChecks} times, still behind 2 weeks later ${wontKept} (${wontChecks ? Math.round((100 * wontKept) / wontChecks) : 0}%)`,
  )
  if (p.followCatchUp) out.push(`"Revise N more" pressed on ${catchUpDays} days, ${catchUpAnswers} extra revision answers`)
  out.push(`From the options: first 2026 item on d${optFirstDay[2026] ?? '-'}, first 2025 item on d${optFirstDay[2025] ?? '-'}; option items answered while their paper was still kept for a mock: ${reservedTouchedOpt} of ${optDone}`)
  out.push(`concept card answers ${conceptAns}, of which answered again within a day of a previous answer: ${conceptMassed}`)
}

const base = { attendance: 0.85, csatBlock: 0.7, csatGoal: 0, mockTake: 0.6, csatMocks: false, conceptDays: 0.25, optNew: 10, optRevise: false, gsMixedEvery: 0 }
describe('round-3 sim', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  it('runs', () => {
    run({ ...base, name: 'D1 DEFAULT user: goal 20, GS tab only, CSAT block when nudged (70%), GS mocks when due (60%/day), concept card 1 day in 4, From the options 10/day without its revision', goal: 20 })
    run({ ...base, name: 'D1-dump (same seed as D1)', goal: 20, dump: `${OUT}/seed-d90.json` })
    run({ ...base, name: 'D2 same, but From the options revision done too', goal: 20, optRevise: true })
    run({ ...base, name: 'S1 SERIOUS: goal 40 GS + CSAT tab goal 15, 95% days, all mocks when due (90%), GS mixed weekly, options 15/day + revision', goal: 40, attendance: 0.95, csatBlock: 0, csatGoal: 15, mockTake: 0.9, csatMocks: true, optNew: 15, optRevise: true, gsMixedEvery: 7 })
    run({ ...base, name: 'B1 BUSY: goal 20, 65% days, CSAT block 50%, mocks 40%, no options', goal: 20, attendance: 0.65, csatBlock: 0.5, mockTake: 0.4, optNew: 0, conceptDays: 0.1 })
    run({ ...base, name: 'D0 Today only (goal 20), no mocks, no options, no concept card, CSAT block when nudged', goal: 20, mockTake: 0, optNew: 0, conceptDays: 0 })
    run({ ...base, name: 'D0m Today only (goal 20) + GS mocks when due, no options, no concept', goal: 20, optNew: 0, conceptDays: 0 })
    run({ ...base, name: 'D3 default + Revise 15 more on half of days', goal: 20, extra: 15, optNew: 0 })
    run({ ...base, name: 'G30: goal 30, GS tab only, CSAT block when nudged, GS mocks 60%', goal: 30, optNew: 0 })
    run({ ...base, name: 'C1 NEW: the default user who also presses "Revise N more" on 7 days in 10 it shows', goal: 20, followCatchUp: 0.7 })
    run({ ...base, name: 'C2 NEW: goal 30, presses "Revise N more" on 7 days in 10 it shows', goal: 30, followCatchUp: 0.7, optNew: 0 })
  })
  afterAll(() => writeFileSync(`${OUT}/sim3.out.txt`, out.join('\n')))
})
