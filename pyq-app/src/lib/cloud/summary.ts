import type { PaperKind, Progress } from '../../types'
import type { BankIndex } from '../bank'
import { dueQuestions } from '../filters'
import { dueOptIds, summarizeOpt, type OptProgress } from '../optionStore'
import { coverage } from '../plan'
import { scoreMock } from '../scoring'
import { mockQuestions, mockTitle } from '../sections'
import { dayNumber } from '../srs'
import { tallyBy, weakestTopics } from '../stats'
import { activityByDay, streak } from '../today'

/**
 * The small digest an aspirant's app sends with each sync, for the mentors' list. The list reads only these
 * (a few kilobytes each), never anyone's full history; opening one aspirant reads their full progress.
 */
export interface Digest {
  v: 1
  at: number
  /** last day with an answer (local day number), and answers in the last 7 days */
  lastDay: number | null
  last7: number
  streak: number
  papers: Record<PaperKind, { done: number; total: number; attempted: number; right: number }>
  subjects: { s: string; attempted: number; right: number; total: number }[]
  weak: { s: string; t: string; attempted: number; right: number }[]
  mocks: { id: string; title: string; at: number; score: number; max: number; paper: PaperKind | null }[]
  due: number
  options: { done: number; right: number; due: number }
  flags: { qid: string; text: string; t: number }[]
  examDate?: string
  goal?: number
}

export function buildDigest(bank: BankIndex, p: Progress, opt: OptProgress, now = Date.now()): Digest {
  const days = activityByDay(p)
  const today = dayNumber(now)
  let last7 = 0
  for (let d = today - 6; d <= today; d++) last7 += days.get(d) ?? 0
  const lastDay = days.size ? Math.max(...days.keys()) : null

  const papers = {} as Digest['papers']
  for (const paper of ['gs', 'csat'] as PaperKind[]) {
    const c = coverage(bank, p, paper)
    let attempted = 0
    let right = 0
    for (const t of tallyBy(bank.questions.filter((q) => q.paper === paper), p, () => 'all').values()) {
      attempted += t.attempted
      right += t.correct
    }
    papers[paper] = { done: c.done, total: c.total, attempted, right }
  }
  const subjects = [...tallyBy(bank.questions, p, (q) => q.subject).entries()]
    .filter(([, t]) => t.attempted > 0)
    .map(([s, t]) => ({ s, attempted: t.attempted, right: t.correct, total: t.total }))
  const weak = [...weakestTopics(bank, p, 'gs', 4).slice(0, 4), ...weakestTopics(bank, p, 'csat', 4).slice(0, 2)].map((w) => ({
    s: w.subject,
    t: w.topic,
    attempted: w.attempted,
    right: w.correct,
  }))
  const mocks = p.mocks
    .filter((m) => m.submittedAt)
    .sort((a, b) => (b.submittedAt ?? 0) - (a.submittedAt ?? 0))
    .slice(0, 12)
    .map((m) => {
      const qs = mockQuestions(bank, m)
      const sc = scoreMock(qs, m.answers, m.confidence)
      const info = bank.paperByKey.get(m.paperKey)
      return { id: m.id, title: mockTitle(bank, m), at: m.submittedAt!, score: sc.score, max: sc.max, paper: info?.paper ?? qs[0]?.paper ?? null }
    })
  const optSummary = summarizeOpt(opt)
  let optRight = 0
  for (const s of optSummary.values()) if (s.firstCorrect) optRight++
  const flags = [
    ...Object.entries(p.q).filter(([, s]) => s.flag).map(([qid, s]) => ({ qid, text: s.flag!.text, t: s.flag!.t })),
    ...Object.entries(opt.q).filter(([, s]) => s.flag).map(([qid, s]) => ({ qid, text: s.flag!.text, t: s.flag!.t })),
  ]
  const out: Digest = {
    v: 1,
    at: now,
    lastDay,
    last7,
    streak: streak(p, today).current,
    papers,
    subjects,
    weak,
    mocks,
    due: dueQuestions(bank.questions, p, today).length,
    options: { done: optSummary.size, right: optRight, due: dueOptIds(opt, today).length },
    flags,
  }
  if (p.settings?.examDate) out.examDate = p.settings.examDate
  if (p.settings?.dailyGoal) out.goal = p.settings.dailyGoal
  return out
}
