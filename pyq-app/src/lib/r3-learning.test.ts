import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Attempt, Bank, Choice, MockSession, Progress, Question } from '../types'
import { indexBank } from './bank'
import { lockedOptYears, OPT_REVISION_A_DAY, optPlayable, optSeenSources, optShareToday, optSourceQid, optYear } from './optionPlan'
import { applyOptAnswer, dueOptIds, emptyOptProgress, type OptProgress } from './optionStore'
import {
  catchUpPlan,
  examPace,
  expectedMockRevision,
  MOCK_HOLD_MAX,
  mockRevision,
  nextMock,
  outlookText,
  plannedMock,
  rankNext,
  revisionOutlook,
  studyRates,
} from './plan'
import { buildSection } from './sections'
import { freshScore, seenBefore } from './seen'
import { dayNumber } from './srs'
import { applyAnswer } from './store'
import { buildMission, reservedPapers, restedConcept, setShape } from './today'

// Third review (December 2026), stream "learning": the daily plan. On the real question bank.

const bank = indexBank(JSON.parse(readFileSync('public/data/bank.json', 'utf8')) as Bank)
const optionBank = JSON.parse(readFileSync('public/data/options-bank.json', 'utf8')) as { questions: { id: string; year: number; sourceQid: string }[] }
const DAY = 86_400_000
const now = Date.now()
const today = dayNumber(now)
const empty = (settings: Progress['settings'] = {}): Progress => ({ version: 1, attempts: [], q: {}, mocks: [], settings })
const scorable = (q: Question) => !!q.answer && q.answerStatus !== 'dropped' && q.answerStatus !== 'missing'
const gsOld = bank.questions.filter((q) => q.paper === 'gs' && q.year <= 2022 && scorable(q))
const wrongChoice = (q: Question) => (['a', 'b', 'c', 'd'] as Choice[]).find((c) => c !== q.answer && !q.alsoAccepted?.includes(c))!
const attempt = (q: Question, t: number, correct: boolean, extra: Partial<Attempt> = {}): Attempt => ({
  qid: q.id,
  t,
  choice: correct ? q.answer : wrongChoice(q),
  correct,
  confidence: 'sure',
  mode: 'practice',
  ...extra,
})
const sat = (paperKey: string, daysAgo: number, extra: Partial<MockSession> = {}): MockSession => ({
  id: 'm-' + paperKey + daysAgo,
  paperKey,
  startedAt: now - daysAgo * DAY - 7_200_000,
  durationMs: 7_200_000,
  answers: {},
  confidence: {},
  review: {},
  cursor: 0,
  submittedAt: now - daysAgo * DAY,
  ...extra,
})
/** `n` old GS questions answered wrong `daysAgo` days ago and due since the day after. */
function withBacklog(p: Progress, n: number, daysAgo = 3, from = 0): Progress {
  const qs = gsOld.slice(from, from + n)
  return {
    ...p,
    attempts: [...p.attempts, ...qs.map((q) => attempt(q, now - daysAgo * DAY, false, { confidence: 'fair' }))].sort((a, b) => a.t - b.t),
    q: { ...p.q, ...Object.fromEntries(qs.map((q) => [q.id, { srs: { box: 0, due: today - daysAgo + 1 }, u: 1 }])) },
  }
}
/** 200 old GS questions answered right a while ago: enough practice for a first mock, nothing in the queue. */
const practised = (p: Progress, daysAgo = 20): Progress => ({
  ...p,
  attempts: [...gsOld.slice(300, 500).map((q) => attempt(q, now - daysAgo * DAY, true)), ...p.attempts].sort((a, b) => a.t - b.t),
})

describe('From the options and the papers kept for mocks', () => {
  it('every option question names its UPSC source in its id', () => {
    expect(optionBank.questions.length).toBeGreaterThan(500)
    for (const q of optionBank.questions) {
      expect(optSourceQid(q.id), q.id).toBe(q.sourceQid)
      expect(optYear(q.id), q.id).toBe(q.year)
      expect(bank.byId.has(q.sourceQid), q.sourceQid).toBe(true)
    }
    expect(optSourceQid('2026-gs-001')).toBeNull()
  })

  it('a year is locked while its GS paper is kept for a mock, and opens when the mock is sat or the paper is no longer kept', () => {
    expect([...lockedOptYears(bank, empty())].sort()).toEqual([2024, 2025, 2026])
    const after2025 = { ...empty(), mocks: [sat('2025-gs', 1)] }
    expect(lockedOptYears(bank, after2025).has(2025)).toBe(false)
    expect(lockedOptYears(bank, after2025).has(2026)).toBe(true)
    // a mock that is started but not submitted opens nothing
    expect(lockedOptYears(bank, { ...empty(), mocks: [sat('2025-gs', 0, { submittedAt: undefined })] }).has(2025)).toBe(true)
    // sitting the CSAT paper of that year does not open the GS questions
    expect(lockedOptYears(bank, { ...empty(), mocks: [sat('2025-csat', 1)] }).has(2025)).toBe(true)
    expect(lockedOptYears(bank, empty({ reserveYears: 0 })).size).toBe(0)
    expect(lockedOptYears(bank, empty({ reserveYears: 2 })).has(2024)).toBe(false)
  })

  it('in a locked year only questions answered before the lock may be shown', () => {
    const locked = new Set([2026])
    const answered = new Set(['op-2026-gs-001-a-1'])
    expect(optPlayable('op-2026-gs-002-a-2', locked, answered)).toBe(false)
    expect(optPlayable('op-2026-gs-001-a-1', locked, answered)).toBe(true)
    expect(optPlayable('op-2025-gs-001-a-1', locked, answered)).toBe(true)
  })

  it('an option answer counts as having seen its source question in the mock', () => {
    const paper = bank.byPaperKey.get('2026-gs')!
    const src = optionBank.questions.filter((q) => q.year === 2026)
    let opt: OptProgress = emptyOptProgress()
    // three option questions from two source questions before the mock, one from a third after it started
    const before = [src[0], src[1], src.find((q) => q.sourceQid !== src[0].sourceQid && q.sourceQid !== src[1].sourceQid)!]
    const sources = new Set(before.map((q) => q.sourceQid))
    for (const q of before) opt = applyOptAnswer(opt, q.id, 'a', true, 'sure', now - 5 * DAY)
    const later = src.find((q) => !sources.has(q.sourceQid))!
    opt = applyOptAnswer(opt, later.id, 'a', true, 'sure', now)
    // a skip is not an answer
    const skipped = src.find((q) => !sources.has(q.sourceQid) && q.sourceQid !== later.sourceQid)!
    opt = { ...opt, attempts: [...opt.attempts, { qid: skipped.id, t: now - 6 * DAY, choice: null, correct: null, confidence: null, skipped: true }] }

    const mock = sat('2026-gs', 1)
    expect(seenBefore(paper, empty(), mock.startedAt).size).toBe(0)
    expect(seenBefore(paper, empty(), mock.startedAt, opt)).toEqual(sources)
    expect(seenBefore(paper, empty(), Infinity, opt).size).toBe(sources.size + 1)
    expect(optSeenSources(opt, mock.startedAt)).toEqual(sources)

    // the mock's score on new questions leaves those out, and says how they were met
    const answers = Object.fromEntries(paper.filter(scorable).map((q) => [q.id, q.answer!]))
    const fresh = freshScore(paper, empty(), { ...mock, answers }, opt)
    const total = paper.filter(scorable).length
    expect(fresh.seen).toBe(sources.size)
    expect(fresh.viaOptions).toBe(sources.size)
    expect(fresh.max).toBe((total - sources.size) * 2)
    expect(freshScore(paper, empty(), { ...mock, answers }).seen).toBe(0)
    // one of them also practised as a UPSC question: seen once, and no longer "only through options"
    const both = { ...empty(), attempts: [attempt(bank.byId.get(before[0].sourceQid)!, now - 9 * DAY, true)] }
    const f2 = freshScore(paper, both, { ...mock, answers }, opt)
    expect(f2.seen).toBe(sources.size)
    expect(f2.viaOptions).toBe(sources.size - 1)
  })

  it('option revision is ordered by how late each question is relative to its gap, mistakes made while Sure first', () => {
    const opt: OptProgress = {
      ...emptyOptProgress(),
      q: {
        'three-weeks-4-late': { srs: { box: 3, due: today - 4 }, u: 1 },
        'fresh-1-late': { srs: { box: 0, due: today - 1 }, u: 1 },
        'week-10-late': { srs: { box: 2, due: today - 10 }, u: 1 },
        'sure-mistake': { srs: { box: 0, due: today, hot: true }, u: 1 },
        'not-due': { srs: { box: 0, due: today + 1 }, u: 1 },
      },
    }
    // urgency: fresh (1+1)/1 = 2, week (10+1)/7 = 1.57, three weeks (4+1)/21 = 0.24
    expect(dueOptIds(opt, today)).toEqual(['sure-mistake', 'fresh-1-late', 'week-10-late', 'three-weeks-4-late'])
  })

  it("a day's share of option revision is capped, and what was done today comes off it", () => {
    let opt: OptProgress = emptyOptProgress()
    for (let i = 0; i < 25; i++) opt = applyOptAnswer(opt, `op-2025-gs-0${10 + i}-a-1`, 'a', false, 'fair', now - 3 * DAY)
    const first = optShareToday(opt, today)
    expect(first.due).toHaveLength(25)
    expect(first.share).toHaveLength(OPT_REVISION_A_DAY)
    expect(first.doneToday).toBe(0)
    for (const id of first.share.slice(0, 4)) opt = applyOptAnswer(opt, id, 'a', true, 'sure', now)
    // a question first met today is not revision
    opt = applyOptAnswer(opt, 'op-2025-gs-090-a-1', 'a', false, 'fair', now)
    const second = optShareToday(opt, today)
    expect(second.doneToday).toBe(4)
    expect(second.share).toHaveLength(OPT_REVISION_A_DAY - 4)
    for (const id of second.share) opt = applyOptAnswer(opt, id, 'a', true, 'sure', now)
    expect(optShareToday(opt, today).share).toHaveLength(0)
    expect(optShareToday(opt, today).due.length).toBeGreaterThan(0)
  })
})

describe('mocks and the revision they bring', () => {
  it('a right "Fairly sure" answer in a mock does not join the revision queue; in practice it still does', () => {
    const q = gsOld[0]
    const inMock = applyAnswer(empty(), q, q.answer, 'fair', 'mock', now, 'm1')
    expect(inMock.q[q.id]?.srs).toBeUndefined()
    expect(inMock.attempts[0].confidence).toBe('fair')
    expect(applyAnswer(empty(), q, q.answer, 'fair', 'practice', now).q[q.id]?.srs).toMatchObject({ box: 2 })
    // mistakes and guesses in a mock still do
    expect(applyAnswer(empty(), q, wrongChoice(q), 'fair', 'mock', now, 'm1').q[q.id]?.srs).toMatchObject({ box: 0 })
    expect(applyAnswer(empty(), q, q.answer, 'guess', 'mock', now, 'm1').q[q.id]?.srs).toMatchObject({ box: 0 })
    // and a question already in the queue and due still moves up when answered right in a mock
    const queued: Progress = { ...empty(), q: { [q.id]: { srs: { box: 1, due: today }, u: 1 } } }
    expect(applyAnswer(queued, q, q.answer, 'fair', 'mock', now, 'm1').q[q.id]?.srs).toMatchObject({ box: 2 })
  })

  it('a mock that is due waits while revision is well behind, and says for how long', () => {
    const ready = practised(empty())
    const plan = nextMock(bank, ready, 'gs', 150, today)
    expect(plan).toMatchObject({ dueIn: 0, held: false, behind: false })
    expect(plan.paper?.key).toBe('2024-gs')

    // 59 waiting at goal 20 (15 a day): under four days of revision, so the mock stands
    // (30 days to the exam and ten papers not sat: a mock every 7 days, so one sat 9 days ago makes the next 2 days overdue)
    expect(nextMock(bank, withBacklog({ ...empty(), mocks: [sat('2024-gs', 9)] }, 59), 'gs', 30, today)).toMatchObject({ dueIn: 0, held: false, behind: false })
    // 60 or more: held
    expect(nextMock(bank, withBacklog({ ...empty(), mocks: [sat('2024-gs', 9)] }, 60), 'gs', 30, today)).toMatchObject({ dueIn: null, held: true })
    const behind = withBacklog({ ...empty(), mocks: [sat('2024-gs', 9)] }, 80)
    const held = nextMock(bank, behind, 'gs', 30, today)
    expect(held.every).toBe(7)
    expect(held).toMatchObject({ dueIn: null, held: true, behind: true, backlog: 80, heldFor: MOCK_HOLD_MAX - 2 })
    expect(held.paper?.key).toBe('2025-gs')
    // a mock that is not due yet is not "held"
    expect(nextMock(bank, withBacklog({ ...empty(), mocks: [sat('2024-gs', 5)] }, 80), 'gs', 30, today)).toMatchObject({ dueIn: 2, held: false, behind: true })
    // a larger goal clears more a day, so the same backlog does not hold the mock
    expect(nextMock(bank, { ...behind, settings: { dailyGoal: 50 } }, 'gs', 30, today)).toMatchObject({ dueIn: 0, held: false })
  })

  it('the hold runs out: revision debt delays a mock but does not cancel it', () => {
    const behind = withBacklog({ ...empty(), mocks: [sat('2024-gs', 7 + MOCK_HOLD_MAX)] }, 200)
    const plan = nextMock(bank, behind, 'gs', 30, today)
    expect(plan).toMatchObject({ dueIn: 0, held: false, behind: true, overdue: MOCK_HOLD_MAX })
    const dayBefore = withBacklog({ ...empty(), mocks: [sat('2024-gs', 6 + MOCK_HOLD_MAX)] }, 200)
    expect(nextMock(bank, dayBefore, 'gs', 30, today)).toMatchObject({ dueIn: null, held: true, heldFor: 1 })
    // the first mock too: 150 answers reached 20 days ago
    expect(nextMock(bank, withBacklog(practised(empty(), 20), 200), 'gs', 150, today)).toMatchObject({ dueIn: 0, held: false, behind: true })
    expect(nextMock(bank, withBacklog(practised(empty(), 5), 200), 'gs', 150, today)).toMatchObject({ dueIn: null, held: true })
  })

  it('after the kept papers, a paper still mostly new is offered; when none is left, a timed test instead', () => {
    const keptSat = [sat('2024-gs', 40), sat('2025-gs', 26), sat('2026-gs', 14)]
    // nothing else practised: the newest paper not yet sat
    const fresh = nextMock(bank, { ...empty(), mocks: keptSat }, 'gs', null, today)
    expect(fresh.paper?.key).toBe('2023-gs')
    expect(fresh.test).toBeNull()
    // a quarter of every older paper practised: no paper would measure readiness, so a GS mixed test
    const quarter = bank.papers
      .filter((p) => p.paper === 'gs' && p.year <= 2023)
      .flatMap((p) => bank.byPaperKey.get(p.key)!.filter(scorable).slice(0, 25))
    const practisedOld: Progress = { ...empty(), mocks: keptSat, attempts: quarter.map((q) => attempt(q, now - 30 * DAY, true)) }
    const plan = nextMock(bank, practisedOld, 'gs', null, today)
    expect(plan).toMatchObject({ paper: null, test: 'gs-mixed', every: 14, since: 14, dueIn: 0 })
    // one old paper left alone is still a fair mock
    const but2019 = { ...practisedOld, attempts: practisedOld.attempts.filter((a) => !a.qid.startsWith('2019-gs')) }
    expect(nextMock(bank, but2019, 'gs', null, today).paper?.key).toBe('2019-gs')
    // a timed test sat last week counts towards the next test's date, not towards a full mock's
    const tested = { ...practisedOld, mocks: [...keptSat, sat('section-gs', 6, { section: 'gs-mixed', ids: [] })] }
    expect(nextMock(bank, tested, 'gs', null, today)).toMatchObject({ test: 'gs-mixed', since: 6, dueIn: 8 })
    // met through From the options counts as practised
    let opt: OptProgress = emptyOptProgress()
    for (const q of optionBank.questions.filter((x) => x.year === 2026)) opt = applyOptAnswer(opt, q.id, 'a', true, 'sure', now - 50 * DAY)
    const open = { ...empty({ reserveYears: 0 }), attempts: practised(empty()).attempts }
    expect(nextMock(bank, open, 'gs', null, today).paper?.key).toBe('2026-gs')
    expect(nextMock(bank, open, 'gs', null, today, opt).paper?.key).toBe('2025-gs')
  })

  it('says about how many questions a mock will add, from earlier mocks or from practice', () => {
    const paper = bank.byPaperKey.get('2024-gs')!.filter(scorable)
    // an earlier mock: 30 wrong, 10 right by a guess, the rest right
    const answers: Record<string, Choice> = {}
    const confidence: MockSession['confidence'] = {}
    paper.forEach((q, i) => {
      answers[q.id] = i < 30 ? wrongChoice(q) : q.answer!
      if (i >= 30 && i < 40) confidence[q.id] = 'guess'
    })
    const m = sat('2024-gs', 10, { answers, confidence })
    expect(mockRevision(paper, m)).toBe(40)
    expect(expectedMockRevision(bank, { ...empty(), mocks: [m] }, 'gs', 100, today)).toBe(Math.round((40 / paper.length) * 100))
    // no mock yet: half, the typical first-try rate, until the student's own practice says otherwise
    expect(expectedMockRevision(bank, empty(), 'gs', 100, today)).toBe(50)
    const strong = practised(empty())
    expect(expectedMockRevision(bank, strong, 'gs', 100, today)).toBeLessThan(10)
  })

  it('plans the catch-up after a mock over five days, from what is actually waiting', () => {
    const base = withBacklog({ ...empty(), mocks: [sat('2024-gs', 1)] }, 60, 1)
    const outlook = revisionOutlook(bank, base, 'gs', 20, today)
    const plan = catchUpPlan(bank, base, 'gs', 20, outlook, today)
    // 60 waiting, the set takes 18, 42 are left over five days: 9 today
    expect(plan).toMatchObject({ day: 1, target: 9, left: 9, skip: 18 })
    expect(plan.mock?.paperKey).toBe('2024-gs')
    // after today's set (18 revision answers) the extra is still to do, from the top of what is left
    const answer = (p: Progress, n: number) => gsOld.slice(0, n).reduce((acc, q) => applyAnswer(acc, q, q.answer, 'sure', 'revision', now), p)
    const afterSet = answer(base, 18)
    const o2 = revisionOutlook(bank, afterSet, 'gs', 20, today)
    expect(o2.backlog).toBe(42)
    expect(catchUpPlan(bank, afterSet, 'gs', 20, o2, today)).toMatchObject({ target: 9, left: 9, skip: 0 })
    // and once those are done, nothing more is asked for today
    const afterExtra = answer(base, 27)
    expect(catchUpPlan(bank, afterExtra, 'gs', 20, revisionOutlook(bank, afterExtra, 'gs', 20, today), today)).toMatchObject({ left: 0 })
    // six days after the mock the plan is over, and on the day of the mock it has not begun
    for (const days of [0, 6]) {
      const p = withBacklog({ ...empty(), mocks: [sat('2024-gs', days)] }, 20, 1)
      expect(catchUpPlan(bank, p, 'gs', 20, revisionOutlook(bank, p, 'gs', 20, today), today).mock).toBeNull()
    }
    // the 12-minute CSAT block is not a mock to catch up on
    const block = withBacklog({ ...empty(), mocks: [sat('section-csat', 1, { section: 'csat-block', ids: [] })] }, 20, 1)
    expect(catchUpPlan(bank, block, 'csat', 20, revisionOutlook(bank, block, 'csat', 20, today), today).mock).toBeNull()
  })
})

describe('where revision is heading', () => {
  it('is quiet when revision is up to date', () => {
    const o = revisionOutlook(bank, withBacklog(empty(), 20), 'gs', 20, today)
    expect(o).toMatchObject({ backlog: 20, behind: false, trend: 'ok', extra: 0, catchUpDays: 0 })
    expect(outlookText(o)).toBe('Revision is up to date.')
  })

  it('gives a date when the set alone clears it within two weeks', () => {
    const p = withBacklog(empty(), 45)
    const o = revisionOutlook(bank, p, 'gs', 20, today)
    expect(o.behind).toBe(true)
    expect(o.trend).toBe('clearing')
    expect(o.catchUpDays).toBeGreaterThan(0)
    expect(o.catchUpDays).toBeLessThanOrEqual(14)
    expect(o.extra).toBe(0)
    expect(outlookText(o, 2)).toMatch(/^At this pace revision is back on schedule in about \d+ days?\. Until then today's set brings in only 2 new questions\.$/)
  })

  it('says so when the set alone will not catch up, and what would', () => {
    const p = withBacklog(empty(), 400)
    const o = revisionOutlook(bank, p, 'gs', 20, today)
    expect(o).toMatchObject({ backlog: 400, behind: true, trend: 'stuck', perDay: 18 })
    expect(o.catchUpDays === null || o.catchUpDays > 14).toBe(true)
    expect(o.extra).toBeGreaterThan(0)
    expect(o.in14).toBeGreaterThan(60)
    const text = outlookText(o)
    expect(text).toMatch(/will not catch up: the set takes 18 a day, and about \d+ more fall due each day/)
    expect(text).not.toMatch(/days behind/)
    // a goal that fits the backlog clears it
    expect(revisionOutlook(bank, p, 'gs', 20, today).extraDays ?? 99).toBeGreaterThan(revisionOutlook(bank, withBacklog(empty(), 100), 'gs', 20, today).extraDays ?? 99)
  })

  it('more extra revision never takes longer, and the extra asked for clears it in two weeks when any step can', () => {
    const p = withBacklog(empty(), 120)
    const o = revisionOutlook(bank, p, 'gs', 20, today)
    expect(o.trend).not.toBe('clearing')
    expect(o.extra).toBeGreaterThan(0)
    expect(o.extraDays).not.toBeNull()
    expect(o.extraDays!).toBeLessThanOrEqual(14)
    expect(outlookText(o)).toMatch(new RegExp(`Add ${o.extra} a day in Revise and it clears in about ${o.extraDays} days?, or raise your daily goal\\.$`))
  })

  it('counts the mock the plan itself has coming, unless the student is not sitting mocks', () => {
    const p = withBacklog({ ...empty(), mocks: [sat('2024-gs', 6)] }, 45)
    const plan = nextMock(bank, p, 'gs', 30, today)
    expect(plan.dueIn).toBe(1)
    const coming = plannedMock(bank, p, 'gs', plan, today)
    expect(coming?.inDays).toBe(1)
    // 45 first tries, all wrong: this student's mocks will add a lot
    expect(coming!.adds).toBeGreaterThan(50)
    const without = revisionOutlook(bank, p, 'gs', 20, today, 30)
    const withMock = revisionOutlook(bank, p, 'gs', 20, today, 30, coming)
    expect(without.trend).toBe('clearing')
    expect(withMock.trend).not.toBe('clearing')
    expect(withMock.in14).toBeGreaterThan(without.in14)
    // never sat one, or left this one for over a week: not counted
    expect(plannedMock(bank, practised(empty()), 'gs', nextMock(bank, practised(empty()), 'gs', 150, today), today)).toBeNull()
    const ignoring = { ...empty(), mocks: [sat('2024-gs', 30)] }
    expect(plannedMock(bank, ignoring, 'gs', nextMock(bank, ignoring, 'gs', 30, today), today)).toBeNull()
  })

  it("measures the student's own rates, ignoring second tries on the same day", () => {
    const qs = gsOld.slice(0, 40)
    const p: Progress = {
      ...empty(),
      attempts: [
        ...qs.map((q) => attempt(q, now - 10 * DAY, false)),
        // revised five days later: half wrong
        ...qs.map((q, i) => attempt(q, now - 5 * DAY, i % 2 === 0, { mode: 'revision' })),
        // a fix set straight after, all right: says nothing about recall
        ...qs.map((q) => attempt(q, now - 5 * DAY + 1000, true, { mode: 'revision' })),
      ],
    }
    const r = studyRates(p, 'gs', today)
    // 20 wrong of 40, pulled towards the typical fifth by the weight of 20 answers: (20 + 4) / 60
    expect(r.fail).toBeCloseTo(0.4, 5)
    expect(r.advance + r.stay + r.fail).toBeCloseTo(1, 5)
    expect(studyRates(empty(), 'gs', today)).toMatchObject({ fail: 0.2, newToQueue: 0.5, attendance: 1 })
  })

  it('states the pace the exam date needs', () => {
    // a new student, 180 days out, goal 20: about three quarters of GS, and 30 a day for all of it
    const pace = examPace(bank, empty(), 'gs', 20, 180, today)!
    expect(pace.willReach).toBeGreaterThan(0.6)
    expect(pace.willReach).toBeLessThan(0.85)
    expect(pace.needGoal).toBe(30)
    expect(examPace(bank, empty(), 'gs', 50, 180, today)!.needGoal).toBeNull()
    // no exam date, or inside the final weeks (no new questions then): nothing to state
    expect(examPace(bank, empty(), 'gs', 20, null, today)).toBeNull()
    expect(examPace(bank, empty(), 'gs', 20, 21, today)).toBeNull()
    // the pace actually kept counts once there are two weeks of history: 2 new a day for 20 days
    const slow: Progress = { ...empty(), attempts: gsOld.slice(0, 40).map((q, i) => attempt(q, now - (20 - Math.floor(i / 2)) * DAY, true)) }
    const kept = examPace(bank, slow, 'gs', 20, 120, today)!
    expect(kept.perDay).toBeCloseTo(2, 0)
    expect(kept.needGoal!).toBeGreaterThan(30)
  })
})

describe("today's set and the plan's order", () => {
  it('divides a day between revision and new questions the way the set is built', () => {
    expect(setShape(20, 10)).toEqual({ pace: 15, behind: false, revision: 10, fresh: 10 })
    expect(setShape(20, 30)).toEqual({ pace: 15, behind: false, revision: 15, fresh: 5 })
    expect(setShape(20, 31)).toEqual({ pace: 15, behind: true, revision: 18, fresh: 2 })
    const m = buildMission(bank, withBacklog(empty(), 90), 'gs', 20, today)
    expect([m.due.length, m.fresh.length]).toEqual([18, 2])
  })

  it('in the final weeks, past mistakes get a third of the set even when revision could fill it', () => {
    // 60 due for revision, and 30 other questions last answered wrong that are not due (retired or waiting)
    let p = withBacklog(empty(), 60)
    const others = gsOld.slice(100, 130)
    p = {
      ...p,
      attempts: [...p.attempts, ...others.map((q, i) => attempt(q, now - 40 * DAY, false, { confidence: i < 5 ? 'sure' : 'fair' }))].sort((a, b) => a.t - b.t),
      q: { ...p.q, ...Object.fromEntries(others.map((q) => [q.id, { srs: { box: 3, due: today + 10 }, u: 1 }])) },
    }
    const m = buildMission(bank, p, 'gs', 20, today, undefined, true)
    expect(m.final).toBe(true)
    expect(m.fresh).toHaveLength(0)
    expect(m.sweep).toHaveLength(7)
    expect(m.due).toHaveLength(13)
    expect(m.backlog).toBe(60)
    const ids = [...m.due, ...m.sweep].map((q) => q.id)
    expect(new Set(ids).size).toBe(20)
    // confident mistakes lead the sweep
    const sureIds = new Set(others.slice(0, 5).map((q) => q.id))
    expect(m.sweep.slice(0, 5).every((q) => sureIds.has(q.id))).toBe(true)
    // few mistakes left: revision has the places they do not need; little revision due: the sweep fills up
    const few = buildMission(bank, { ...p, attempts: p.attempts.filter((a) => !others.slice(2).some((q) => q.id === a.qid) || a.correct) }, 'gs', 20, today, undefined, true)
    expect(few.due.length + few.sweep.length).toBe(20)
    const little = buildMission(bank, { ...p, q: Object.fromEntries(Object.entries(p.q).slice(0, 4)) }, 'gs', 20, today, undefined, true)
    expect(little.due).toHaveLength(4)
    expect(little.sweep).toHaveLength(16)
  })

  it('the CSAT daily block brings due CSAT revision first, for about half of it', () => {
    const csat = bank.questions.filter((q) => q.paper === 'csat' && q.year <= 2022 && scorable(q))
    const singles = csat.filter((q) => ['numeracy', 'reasoning', 'data-interpretation', 'decision-making'].includes(q.subject) && !q.passageId)
    const rc = csat.find((q) => q.subject === 'comprehension' && q.passageId)!
    const dueQs = [...singles.slice(0, 3), rc]
    const p: Progress = {
      ...empty(),
      attempts: dueQs.map((q) => attempt(q, now - 4 * DAY, false)),
      q: Object.fromEntries(dueQs.map((q) => [q.id, { srs: { box: 0, due: today - 3 }, u: 1 }])),
    }
    const block = buildSection(bank, p, 'csat-block', reservedPapers(bank, p), 7, today)
    const ids = block.map((q) => q.id)
    for (const q of dueQs) expect(ids, q.id).toContain(q.id)
    // the due passage comes whole, and the five single questions are the three due ones and two untried
    expect(block.filter((q) => q.passageId === rc.passageId)).toHaveLength(bank.questions.filter((q) => q.passageId === rc.passageId && scorable(q)).length)
    const single = block.filter((q) => !q.passageId)
    expect(single).toHaveLength(5)
    expect(single.slice(0, 3).map((q) => q.id).sort()).toEqual(singles.slice(0, 3).map((q) => q.id).sort())
    expect(new Set(ids).size).toBe(ids.length)
    // nothing due: untried questions, as before
    const plain = buildSection(bank, empty(), 'csat-block', reservedPapers(bank, empty()), 7, today)
    expect(plain.length).toBeGreaterThanOrEqual(6)
    // a great deal due: still two new maths or reasoning questions, and a new passage on every other block
    const many = [...singles.slice(0, 12), rc]
    const lots: Progress = {
      ...empty(),
      attempts: many.map((q) => attempt(q, now - 4 * DAY, false)),
      q: Object.fromEntries(many.map((q) => [q.id, { srs: { box: 0, due: today - 3 }, u: 1 }])),
    }
    const first = buildSection(bank, lots, 'csat-block', reservedPapers(bank, lots), 7, today)
    const dueIds = new Set(many.map((q) => q.id))
    expect(first.filter((q) => !q.passageId && dueIds.has(q.id))).toHaveLength(3)
    expect(first.filter((q) => !q.passageId && !dueIds.has(q.id))).toHaveLength(2)
    expect(first.some((q) => q.passageId === rc.passageId)).toBe(true)
    const afterOne = { ...lots, mocks: [sat('section-csat', 1, { section: 'csat-block' as const, ids: [] })] }
    const second = buildSection(bank, afterOne, 'csat-block', reservedPapers(bank, afterOne), 7, today)
    expect(second.some((q) => q.passageId === rc.passageId)).toBe(false)
    expect(second.some((q) => q.passageId)).toBe(true)
  })

  it('the repeated-concept set leaves out questions answered in the last two days', () => {
    const first = restedConcept(bank, empty(), 'gs', reservedPapers(bank, empty()), today)!
    expect(first.reason).toBe('new')
    expect(first.set.length).toBeGreaterThan(0)
    const [a, b] = first.set
    // one of its questions answered wrong three days ago: a concept to fix, with that question in the set
    const old = { ...empty(), attempts: [attempt(a, now - 3 * DAY, false)] }
    const fix = restedConcept(bank, old, 'gs', reservedPapers(bank, old), today)!
    expect(fix.reason).toBe('fix')
    expect(fix.set[0].id).toBe(a.id)
    // answered wrong today instead: it is not served again today, and does not make a concept "one to fix"
    const fresh = { ...empty(), attempts: [attempt(a, now, false)] }
    const next = restedConcept(bank, fresh, 'gs', reservedPapers(bank, fresh), today)!
    expect(next.reason).toBe('new')
    expect(next.set.map((q) => q.id)).not.toContain(a.id)
    // yesterday counts as recent too; two days ago does not
    const yesterday = { ...empty(), attempts: [attempt(a, now - DAY, false), attempt(b, now - 2 * DAY, false)] }
    const set = restedConcept(bank, yesterday, 'gs', reservedPapers(bank, yesterday), today)!.set.map((q) => q.id)
    expect(set).not.toContain(a.id)
    expect(set).toContain(b.id)
  })

  it('ranks the one thing to do next', () => {
    const s = { mockRunning: false, final: false, wellBehind: false, catchUp: false, mockDue: false, csatStale: false }
    expect(rankNext(s)).toBe('set')
    expect(rankNext({ ...s, csatStale: true })).toBe('csat')
    expect(rankNext({ ...s, csatStale: true, mockDue: true })).toBe('mock')
    expect(rankNext({ ...s, mockDue: true, catchUp: true })).toBe('catch-up')
    // revision well behind comes before any mock
    expect(rankNext({ ...s, mockDue: true, catchUp: true, wellBehind: true })).toBe('revision')
    // except in the five days after a mock, when its catch-up plan is the way to do exactly that
    expect(rankNext({ ...s, catchUp: true, wellBehind: true, afterMock: true })).toBe('catch-up')
    expect(rankNext({ ...s, wellBehind: true, final: true })).toBe('final')
    expect(rankNext({ ...s, wellBehind: true, final: true, mockRunning: true })).toBe('resume-mock')
  })
})
