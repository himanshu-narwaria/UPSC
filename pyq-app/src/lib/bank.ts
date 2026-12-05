import { createContext, useContext } from 'react'
import type { Bank, Concept, Format, PaperInfo, PaperKind, Passage, Question, Subject, Theme } from '../types'
import { blankMore } from './bankMore'
import type { Heat } from './subjects'

export interface BankIndex {
  bank: Bank
  questions: Question[]
  byId: Map<string, Question>
  byPaperKey: Map<string, Question[]>
  papers: PaperInfo[]
  paperByKey: Map<string, PaperInfo>
  years: number[]
  subjects: Subject[]
  subjectById: Map<string, Subject>
  formats: Format[]
  formatById: Map<string, Format>
  passage(id: string | null): Passage | undefined
  topicName(subjectId: string, topicId: string): string
  subjectsFor(paper: PaperKind): Subject[]
  /** how many times a topic has been asked across all the papers */
  topicCount(subjectId: string, topicId: string): number
  /** questions per year for a topic, oldest year first (same order as yearsAsc) */
  topicByYear(subjectId: string, topicId: string): number[]
  /** 0 to 3: how heavily UPSC asks this topic, ranked among the topics of its paper */
  heat(subjectId: string, topicId: string): Heat
  yearsAsc: number[]
  /** every theme of repeated concepts */
  themes: Theme[]
  themesFor(subjectId: string): Theme[]
  /** the repeated concepts a question belongs to, with their theme */
  conceptsOf(qid: string): { theme: Theme; concept: Concept }[]
  conceptById: Map<string, { theme: Theme; concept: Concept }>
  /** distinct years a concept was asked in, oldest first */
  conceptYears(c: Concept): number[]
  /** a second topic a GS question also belongs to (see indexBank), if any */
  alsoTopics(qid: string): { subject: string; topic: string }[]
  /** whether a question belongs to a topic, by its own label or as a second topic */
  inTopic(q: Question, subjectId: string, topicId: string): boolean
}

export function assetUrl(path: string): string {
  return import.meta.env.BASE_URL + path
}

/**
 * index.html loads data/bank.js with a script tag before the app's own script, which works even when the app
 * is opened straight from a folder. There is nothing else to fall back on: the build ships the bank only as
 * scripts. bank.js is the first part of the bank; the rest follows once the first screen is up (lib/bankMore.ts).
 */
export async function loadBank(): Promise<BankIndex> {
  const preloaded = (window as { __PYQ_BANK__?: Bank }).__PYQ_BANK__
  if (!preloaded) throw new Error('The question bank file (data/bank.js) did not load.')
  return indexBank(blankMore(preloaded))
}

export function indexBank(bank: Bank): BankIndex {
  const byId = new Map<string, Question>()
  const byPaperKey = new Map<string, Question[]>()
  for (const q of bank.questions) {
    byId.set(q.id, q)
    const key = `${q.year}-${q.paper}`
    let list = byPaperKey.get(key)
    if (!list) byPaperKey.set(key, (list = []))
    list.push(q)
  }
  for (const list of byPaperKey.values()) list.sort((a, b) => a.number - b.number)
  const subjectById = new Map(bank.taxonomy.subjects.map((s) => [s.id, s]))
  const formatById = new Map(bank.taxonomy.formats.map((f) => [f.id, f]))
  const years = [...new Set(bank.questions.map((q) => q.year))].sort((a, b) => b - a)
  const papers = [...bank.papers].sort((a, b) => b.year - a.year || (a.paper < b.paper ? 1 : -1))
  const yearsAsc = [...years].reverse()

  // repeated concepts; ids that are not in this bank are dropped so a stale file can't break a page
  const themes: Theme[] = []
  const conceptById = new Map<string, { theme: Theme; concept: Concept }>()
  const conceptsByQ = new Map<string, { theme: Theme; concept: Concept }[]>()
  const conceptYearsById = new Map<string, number[]>()
  for (const raw of bank.concepts ?? []) {
    const theme: Theme = { ...raw, concepts: [] }
    for (const c of raw.concepts) {
      const concept = { ...c, questions: c.questions.filter((i) => byId.has(i)) }
      const ys = [...new Set(concept.questions.map((i) => byId.get(i)!.year))].sort((a, b) => a - b)
      if (ys.length < 2) continue
      theme.concepts.push(concept)
      conceptYearsById.set(concept.id, ys)
    }
    if (!theme.concepts.length) continue
    themes.push(theme)
    for (const concept of theme.concepts) {
      const entry = { theme, concept }
      conceptById.set(concept.id, entry)
      for (const i of concept.questions) {
        let list = conceptsByQ.get(i)
        if (!list) conceptsByQ.set(i, (list = []))
        list.push(entry)
      }
    }
  }

  // Second topics. The same idea is sometimes labelled with different topics in different years (Speaker
  // questions under elections, federalism and parliament; rare earths under three subjects). Where a
  // repeated concept of 3+ questions sits mostly (60%+) in one GS topic, its other questions also count
  // for that topic: in "asked N times", the heat level and topic practice. Their own label stays as it
  // is for accuracy and mocks. CSAT is left alone: its comprehension "topics" are question types.
  const alsoByQ = new Map<string, { subject: string; topic: string }[]>()
  for (const theme of themes) {
    for (const c of theme.concepts) {
      const qs = c.questions.map((i) => byId.get(i)!)
      if (qs.length < 3) continue
      const count = new Map<string, number>()
      for (const q of qs) count.set(q.subject + '/' + q.topic, (count.get(q.subject + '/' + q.topic) ?? 0) + 1)
      const [top, n] = [...count.entries()].sort((a, b) => b[1] - a[1])[0]
      const [subject, topic] = top.split('/')
      if (n / qs.length < 0.6 || subjectById.get(subject)?.paper !== 'gs') continue
      for (const q of qs) {
        if (q.paper !== 'gs' || (q.subject === subject && q.topic === topic)) continue
        const list = alsoByQ.get(q.id) ?? []
        if (!list.some((x) => x.subject === subject && x.topic === topic)) alsoByQ.set(q.id, [...list, { subject, topic }])
      }
    }
  }

  // topic frequency, and a heat level from each topic's rank within its paper
  const byTopic = new Map<string, { count: number; paper: PaperKind; years: number[] }>()
  for (const q of bank.questions) {
    for (const key of [q.subject + '/' + q.topic, ...(alsoByQ.get(q.id) ?? []).map((x) => x.subject + '/' + x.topic)]) {
      let t = byTopic.get(key)
      if (!t) byTopic.set(key, (t = { count: 0, paper: q.paper, years: yearsAsc.map(() => 0) }))
      t.count++
      t.years[yearsAsc.indexOf(q.year)]++
    }
  }
  const heatByTopic = new Map<string, Heat>()
  for (const paper of ['gs', 'csat'] as const) {
    const ranked = [...byTopic.entries()].filter(([, t]) => t.paper === paper).sort((a, b) => b[1].count - a[1].count)
    ranked.forEach(([key], i) => {
      const rank = i / Math.max(ranked.length, 1)
      heatByTopic.set(key, rank < 0.15 ? 3 : rank < 0.4 ? 2 : rank < 0.7 ? 1 : 0)
    })
  }

  return {
    bank,
    questions: bank.questions,
    byId,
    byPaperKey,
    papers,
    paperByKey: new Map(papers.map((p) => [p.key, p])),
    years,
    subjects: bank.taxonomy.subjects,
    subjectById,
    formats: bank.taxonomy.formats,
    formatById,
    passage: (id) => (id ? bank.passages[id] : undefined),
    topicName: (s, t) => subjectById.get(s)?.topics.find((x) => x.id === t)?.name ?? t,
    subjectsFor: (paper) => bank.taxonomy.subjects.filter((s) => s.paper === paper),
    topicCount: (s, t) => byTopic.get(s + '/' + t)?.count ?? 0,
    topicByYear: (s, t) => byTopic.get(s + '/' + t)?.years ?? yearsAsc.map(() => 0),
    heat: (s, t) => heatByTopic.get(s + '/' + t) ?? 0,
    yearsAsc,
    themes,
    themesFor: (s) => themes.filter((t) => t.subject === s),
    conceptsOf: (qid) => conceptsByQ.get(qid) ?? [],
    conceptById,
    conceptYears: (c) => conceptYearsById.get(c.id) ?? [],
    alsoTopics: (qid) => alsoByQ.get(qid) ?? [],
    inTopic: (q, s, t) => (q.subject === s && q.topic === t) || (alsoByQ.get(q.id) ?? []).some((x) => x.subject === s && x.topic === t),
  }
}

export const BankContext = createContext<BankIndex | null>(null)

export function useBank(): BankIndex {
  const b = useContext(BankContext)
  if (!b) throw new Error('Bank not loaded')
  return b
}

export function paperLabel(paper: PaperKind): string {
  return paper === 'gs' ? 'GS Paper 1' : 'CSAT'
}

export function pageImageUrl(q: { year: number; paper: PaperKind; page: number }): string {
  return assetUrl(`pages/${q.year}-${q.paper}/p${String(q.page).padStart(2, '0')}.webp`)
}
