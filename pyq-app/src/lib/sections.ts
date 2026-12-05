import type { MockSession, PaperKind, Progress, Question } from '../types'
import type { BankIndex } from './bank'
import { paperLabel } from './bank'
import { GS_CUTOFF } from './cutoffs'
import { dueQuestions } from './filters'
import { CSAT_QUALIFYING, isScorable } from './scoring'
import { dayNumber } from './srs'
import { summarize } from './store'

/**
 * Timed tests shorter than a full paper, sat in the mock screen: the same clock, palette, marking and
 * result page, on a set of questions picked for the purpose. A full paper is a mock with no `ids`.
 */
export type SectionKind = 'gs-mixed' | 'csat-rc' | 'csat-maths' | 'csat-reasoning' | 'csat-block'

export interface SectionPlan {
  kind: SectionKind
  paper: PaperKind
  title: string
  /** one line for the button */
  blurb: string
  /** questions aimed for; comprehension passages come whole, so the count can be a little over */
  size: number
}

/** UPSC's pace: GS 100 questions and CSAT 80 questions in two hours. */
export const SECONDS_PER_QUESTION: Record<PaperKind, number> = { gs: 72, csat: 90 }

export const SECTIONS: SectionPlan[] = [
  { kind: 'gs-mixed', paper: 'gs', title: 'GS mixed test', blurb: '25 questions across subjects in the exam’s mix, 30 minutes', size: 25 },
  { kind: 'csat-block', paper: 'csat', title: 'CSAT daily block', blurb: 'One passage and five maths or reasoning questions, about 12 minutes; half of it is CSAT revision when some is due', size: 8 },
  { kind: 'csat-rc', paper: 'csat', title: 'Comprehension test', blurb: 'About 20 questions on whole passages, 30 minutes', size: 20 },
  { kind: 'csat-maths', paper: 'csat', title: 'Maths and data test', blurb: '20 numeracy and data questions, 30 minutes', size: 20 },
  { kind: 'csat-reasoning', paper: 'csat', title: 'Reasoning test', blurb: '20 reasoning and decision questions, 30 minutes', size: 20 },
]
export const sectionPlan = (kind: SectionKind) => SECTIONS.find((s) => s.kind === kind)!

/** Of the daily block's five maths and reasoning places, how many may go to revision that is due. */
const BLOCK_DUE_SINGLES = 3

const MATHS = new Set(['numeracy', 'data-interpretation'])
const REASONING = new Set(['reasoning', 'decision-making'])

/** Deterministic shuffle, so a test can be rebuilt the same way in a unit test. */
function shuffled<T>(list: T[], seed: number): T[] {
  const a = [...list]
  let s = seed >>> 0 || 1
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0
    const j = s % (i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * The questions for a timed test: questions not tried yet come first, and papers kept for full mocks
 * are left out. When too few untried ones are left, the ones tried longest ago fill up.
 *
 * The CSAT daily block is the exception: CSAT revision that is due goes into it first, for about half
 * of it (up to three of the five maths and reasoning places, most urgent first; and on every other block
 * the passage with the most due questions). A student who only ever opens the GS tab met no CSAT revision
 * at all otherwise: 170 questions were waiting after six months. Only half, because a block made wholly
 * of revision stopped bringing new CSAT questions: 6% of CSAT tried in six months instead of 39%.
 */
export function buildSection(
  bank: BankIndex,
  progress: Progress,
  kind: SectionKind,
  reserved: Set<string>,
  seed: number = Date.now(),
  today: number = dayNumber(),
): Question[] {
  const plan = sectionPlan(kind)
  const summary = summarize(progress)
  const open = (q: Question) => q.paper === plan.paper && isScorable(q) && !reserved.has(`${q.year}-${q.paper}`)
  // untried first, then by how long ago it was last tried
  const staleness = (q: Question) => (summary.has(q.id) ? summary.get(q.id)!.last.t : -1)
  const ordered = (list: Question[]) =>
    shuffled(list, seed).sort((a, b) => Number(summary.has(a.id)) - Number(summary.has(b.id)) || staleness(a) - staleness(b))

  // comprehension: whole passages, each with all its questions
  const passages = (n: number): Question[] => {
    const groups = new Map<string, Question[]>()
    for (const q of bank.questions) if (open(q) && q.subject === 'comprehension' && q.passageId) groups.set(q.passageId, [...(groups.get(q.passageId) ?? []), q])
    const tried = (g: Question[]) => g.filter((q) => summary.has(q.id)).length
    const list = shuffled([...groups.values()], seed).sort((a, b) => tried(a) - tried(b))
    const out: Question[] = []
    for (const g of list) {
      if (out.length >= n) break
      out.push(...g.sort((a, b) => a.number - b.number))
    }
    return out
  }
  // standalone questions only: a reasoning question that hangs off a passage needs the passage too
  const singles = (subjects: Set<string>, n: number) =>
    ordered(bank.questions.filter((q) => open(q) && subjects.has(q.subject) && !q.passageId)).slice(0, n)

  if (kind === 'csat-rc') return passages(plan.size)
  if (kind === 'csat-maths') return singles(MATHS, plan.size)
  if (kind === 'csat-reasoning') return singles(REASONING, plan.size)
  if (kind === 'csat-block') {
    const due = dueQuestions(bank.questions.filter((q) => q.paper === 'csat' && isScorable(q)), progress, today)
    // the passage with the most questions due, if any; otherwise the least-tried one
    const dueByPassage = new Map<string, number>()
    for (const q of due) if (q.subject === 'comprehension' && q.passageId) dueByPassage.set(q.passageId, (dueByPassage.get(q.passageId) ?? 0) + 1)
    const top = [...dueByPassage.entries()].sort((a, b) => b[1] - a[1])[0]
    // a due passage on every other block (the first, third, ... sat), a new one in between
    const blocksSat = progress.mocks.filter((m) => m.section === 'csat-block' && m.submittedAt).length
    const p =
      top && blocksSat % 2 === 0
        ? bank.questions.filter((q) => q.passageId === top[0] && q.paper === 'csat' && isScorable(q)).sort((a, b) => a.number - b.number)
        : passages(1)
    const single = (q: Question) => (MATHS.has(q.subject) || REASONING.has(q.subject)) && !q.passageId
    const dueSingles = due.filter(single).slice(0, BLOCK_DUE_SINGLES)
    const have = new Set(dueSingles.map((q) => q.id))
    const mixed = ordered(bank.questions.filter((q) => open(q) && single(q) && !have.has(q.id))).slice(0, 5 - dueSingles.length)
    return [...p, ...dueSingles, ...mixed]
  }
  // GS: subjects in the shares of the last five papers
  const recentYears = new Set(bank.years.slice(0, 5))
  const weight = new Map<string, number>()
  let all = 0
  for (const q of bank.questions) {
    if (q.paper !== 'gs' || !recentYears.has(q.year)) continue
    weight.set(q.subject, (weight.get(q.subject) ?? 0) + 1)
    all++
  }
  const bySubject = new Map<string, Question[]>()
  for (const q of ordered(bank.questions.filter(open))) bySubject.set(q.subject, [...(bySubject.get(q.subject) ?? []), q])
  // largest-remainder split of the places by subject share
  const shares = [...weight.entries()].map(([s, w]) => ({ s, exact: (w / all) * plan.size }))
  const places = new Map(shares.map((x) => [x.s, Math.floor(x.exact)]))
  let left = plan.size - [...places.values()].reduce((n, v) => n + v, 0)
  for (const x of [...shares].sort((a, b) => (b.exact % 1) - (a.exact % 1))) {
    if (left-- <= 0) break
    places.set(x.s, places.get(x.s)! + 1)
  }
  const out: Question[] = []
  for (const [s, n] of places) out.push(...(bySubject.get(s) ?? []).slice(0, n))
  // a subject with too few questions left: fill from the rest
  if (out.length < plan.size) {
    const have = new Set(out.map((q) => q.id))
    out.push(...ordered(bank.questions.filter((q) => open(q) && !have.has(q.id))).slice(0, plan.size - out.length))
  }
  return shuffled(out, seed + 1)
}

/** The questions of a mock or timed test, in order. */
export function mockQuestions(bank: BankIndex, mock: MockSession): Question[] {
  if (mock.ids) return mock.ids.map((id) => bank.byId.get(id)).filter((q): q is Question => !!q)
  return bank.byPaperKey.get(mock.paperKey) ?? []
}

export function mockPaper(bank: BankIndex, mock: MockSession): PaperKind {
  if (mock.section) return sectionPlan(mock.section).paper
  return bank.paperByKey.get(mock.paperKey)?.paper ?? 'gs'
}

/** "2024 GS Paper 1", or the test's title. */
export function mockTitle(bank: BankIndex, mock: MockSession): string {
  if (mock.section) return mock.title ?? sectionPlan(mock.section).title
  const info = bank.paperByKey.get(mock.paperKey)
  return info ? `${info.year} ${paperLabel(info.paper)}` : 'Mock'
}

/** Recent GS cut-offs as a share of the 200 marks: what a timed GS test is measured against. */
export function gsCutoffShare(): number {
  const recent = Object.entries(GS_CUTOFF)
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .slice(0, 5)
    .map(([, v]) => v)
  return recent.reduce((n, v) => n + v, 0) / recent.length / 200
}

/**
 * The mark a timed test is measured against, scaled to its size: the CSAT qualifying share (33%), or
 * the average GS cut-off of the last five years as a share of the marks.
 */
export function sectionMark(paper: PaperKind, max: number): number {
  return Math.round((paper === 'csat' ? CSAT_QUALIFYING / 200 : gsCutoffShare()) * max * 100) / 100
}

/** Minutes a test is given: the exam's pace per question. */
export function sectionDurationMs(questions: Question[], paper: PaperKind): number {
  return Math.round((questions.length * SECONDS_PER_QUESTION[paper]) / 60) * 60_000
}
