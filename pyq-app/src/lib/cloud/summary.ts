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
import { LIMITS } from './limits'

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
  // the newest reports, each cut to a readable length, so the digest stays a few kilobytes whatever is typed
  const flags = [
    ...Object.entries(p.q).filter(([, s]) => s.flag).map(([qid, s]) => ({ qid, text: s.flag!.text, t: s.flag!.t })),
    ...Object.entries(opt.q).filter(([, s]) => s.flag).map(([qid, s]) => ({ qid, text: s.flag!.text, t: s.flag!.t })),
  ]
    .sort((a, b) => b.t - a.t)
    .slice(0, LIMITS.digestFlags)
    .map((f) => ({ ...f, text: f.text.slice(0, LIMITS.digestFlagChars) }))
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

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const count = (v: unknown): number => Math.max(0, Math.floor(num(v)))
const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v ? v.slice(0, max) : null)
const each = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : [])

/**
 * Whatever is stored as someone's digest, as a digest the mentors' screens can show, or null when it is not
 * one at all. A digest is written by that person's own app, so to a mentor's browser it is data from outside:
 * an older version of the app, a half-written row or a hand-made request must not be able to break the
 * dashboard for everyone. Every field is checked; a bad entry in a list is dropped on its own.
 */
export function cleanDigest(data: unknown): Digest | null {
  if (!isObj(data)) return null
  const papers = {} as Digest['papers']
  for (const k of ['gs', 'csat'] as PaperKind[]) {
    const p = isObj(data.papers) && isObj(data.papers[k]) ? (data.papers[k] as Record<string, unknown>) : {}
    papers[k] = { done: count(p.done), total: count(p.total), attempted: count(p.attempted), right: count(p.right) }
  }
  const subjects: Digest['subjects'] = []
  for (const x of each(data.subjects, 60)) {
    const s = isObj(x) ? text(x.s, 40) : null
    if (isObj(x) && s) subjects.push({ s, attempted: count(x.attempted), right: count(x.right), total: count(x.total) })
  }
  const weak: Digest['weak'] = []
  for (const x of each(data.weak, 20)) {
    const s = isObj(x) ? text(x.s, 40) : null
    const t = isObj(x) ? text(x.t, 80) : null
    if (isObj(x) && s && t) weak.push({ s, t, attempted: count(x.attempted), right: count(x.right) })
  }
  const mocks: Digest['mocks'] = []
  for (const x of each(data.mocks, 20)) {
    const id = isObj(x) ? text(x.id, 80) : null
    if (!isObj(x) || !id) continue
    mocks.push({ id, title: text(x.title, 120) ?? 'Mock', at: num(x.at), score: num(x.score), max: num(x.max), paper: x.paper === 'gs' || x.paper === 'csat' ? x.paper : null })
  }
  const flags: Digest['flags'] = []
  for (const x of each(data.flags, LIMITS.digestFlags)) {
    const qid = isObj(x) ? text(x.qid, 80) : null
    const said = isObj(x) ? text(x.text, LIMITS.digestFlagChars) : null
    if (isObj(x) && qid && said) flags.push({ qid, text: said, t: num(x.t) })
  }
  const options = isObj(data.options) ? data.options : {}
  const out: Digest = {
    v: 1,
    at: num(data.at),
    lastDay: typeof data.lastDay === 'number' && Number.isFinite(data.lastDay) ? data.lastDay : null,
    last7: count(data.last7),
    streak: count(data.streak),
    papers,
    subjects,
    weak,
    mocks,
    due: count(data.due),
    options: { done: count(options.done), right: count(options.right), due: count(options.due) },
    flags,
  }
  if (typeof data.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.examDate)) out.examDate = data.examDate
  if (typeof data.goal === 'number' && data.goal > 0 && data.goal <= 500) out.goal = Math.floor(data.goal)
  return out
}
