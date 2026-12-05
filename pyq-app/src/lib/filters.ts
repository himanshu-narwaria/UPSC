import type { PaperKind, Progress, QState, Question } from '../types'
import { summarize } from './store'
import { dayNumber, INTERVALS, isDue } from './srs'

export type StatusFilter = '' | 'unattempted' | 'correct' | 'wrong' | 'bookmarked' | 'flagged' | 'noted' | 'revision'

export interface Filter {
  paper: PaperKind
  years: number[]
  subject: string
  topic: string
  format: string
  status: StatusFilter
  text: string
}

export const DEFAULT_FILTER: Filter = {
  paper: 'gs',
  years: [],
  subject: '',
  topic: '',
  format: '',
  status: '',
  text: '',
}

export function filterFromParams(p: URLSearchParams): Filter {
  return {
    paper: p.get('paper') === 'csat' ? 'csat' : 'gs',
    years: (p.get('year') ?? '')
      .split(',')
      .map(Number)
      .filter((n) => n > 1900),
    subject: p.get('subject') ?? '',
    topic: p.get('topic') ?? '',
    format: p.get('format') ?? '',
    status: (p.get('status') ?? '') as StatusFilter,
    text: p.get('q') ?? '',
  }
}

export function filterToParams(f: Filter): URLSearchParams {
  const p = new URLSearchParams()
  if (f.paper !== 'gs') p.set('paper', f.paper)
  if (f.years.length) p.set('year', [...f.years].sort().join(','))
  if (f.subject) p.set('subject', f.subject)
  if (f.topic) p.set('topic', f.topic)
  if (f.format) p.set('format', f.format)
  if (f.status) p.set('status', f.status)
  if (f.text.trim()) p.set('q', f.text.trim())
  return p
}

export function bankLink(f: Partial<Filter>): string {
  const s = filterToParams({ ...DEFAULT_FILTER, ...f }).toString()
  return '/bank' + (s ? '?' + s : '')
}

const SUBSUP: Record<string, string> = Object.fromEntries(
  [...'₀₁₂₃₄₅₆₇₈₉'].map((c, i) => [c, String(i)]).concat([...'⁰¹²³⁴⁵⁶⁷⁸⁹'].map((c, i) => [c, String(i)])),
)

/**
 * Text as search sees it: lower case, no markup (CO<sub>2</sub> and CO₂ become co2), accents and
 * punctuation dropped, so "e-commerce", "e commerce" and "ecommerce" can all be found.
 */
export function searchable(s: string): string {
  return s
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[₀-₉⁰¹²³⁴-⁹]/g, (c) => SUBSUP[c] ?? c)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

// `exp` is the explanation the entry was made from: explanations arrive after the first screen
// (lib/bankMore.ts), and an entry made before then must not hide them from the search
const textCache = new WeakMap<Question, { own: string; ownTight: string; more: string; moreTight: string; exp: string | undefined }>()

/** Words of a search, normalised; a year typed in the box ("2019 tiger") also matches the paper's year. */
export function searchWords(text: string): string[] {
  // "e-commerce" is one word to look for: as two, the "e" would match almost everything
  return searchable(text.replace(/([a-z0-9])[-‐–]([a-z0-9])/gi, '$1$2'))
    .split(' ')
    .filter(Boolean)
}

/**
 * Where a question matches every search word: 2 = in the question or its options, 1 = only with the
 * help of its passage or explanation, 0 = not at all.
 */
export function textMatch(q: Question, words: string[], passageText: (id: string) => string = () => ''): 0 | 1 | 2 {
  if (!words.length) return 2
  let t = textCache.get(q)
  if (!t || t.exp !== q.explanation) {
    const own = searchable(q.stem + ' ' + Object.values(q.options).join(' '))
    const more = searchable((q.passageId ? passageText(q.passageId) : '') + ' ' + (q.explanation ?? ''))
    t = { own, ownTight: own.replace(/ /g, ''), more, moreTight: more.replace(/ /g, ''), exp: q.explanation }
    textCache.set(q, t)
  }
  const found = (w: string, hay: string, tight: string) => hay.includes(w) || tight.includes(w)
  const isYear = (w: string) => /^(19|20)\d\d$/.test(w) && String(q.year) === w
  if (words.every((w) => isYear(w) || found(w, t.own, t.ownTight))) return 2
  if (words.every((w) => isYear(w) || found(w, t.own, t.ownTight) || found(w, t.more, t.moreTight))) return 1
  return 0
}

/**
 * `inTopic`, when given (the bank's), also matches questions that belong to the filtered topic as a
 * second topic, which may be from another subject. `passageText` lets the search look in passages.
 * A text search with no subject chosen looks in both papers.
 */
export function applyFilter(
  questions: Question[],
  f: Filter,
  progress: Progress,
  inTopic?: (q: Question, subject: string, topic: string) => boolean,
  passageText?: (id: string) => string,
): Question[] {
  const summary = summarize(progress)
  const words = searchWords(f.text)
  const years = new Set(f.years)
  const bothPapers = words.length > 0 && !f.subject
  return questions.filter((q) => {
    if (!bothPapers && q.paper !== f.paper) return false
    if (years.size && !years.has(q.year)) return false
    if (f.subject && f.topic && inTopic) {
      if (!inTopic(q, f.subject, f.topic)) return false
    } else {
      if (f.subject && q.subject !== f.subject) return false
      if (f.topic && q.topic !== f.topic) return false
    }
    if (f.format && q.format !== f.format) return false
    if (f.status) {
      const qs = progress.q[q.id]
      const st = summary.get(q.id)?.status ?? 'unattempted'
      if (f.status === 'bookmarked') {
        if (!qs?.bookmarked) return false
      } else if (f.status === 'flagged') {
        if (!qs?.flag) return false
      } else if (f.status === 'noted') {
        if (!qs?.note) return false
      } else if (f.status === 'revision') {
        if (!qs?.srs) return false
      } else if (st !== f.status) return false
    }
    if (words.length && !textMatch(q, words, passageText)) return false
    return true
  })
}

/**
 * Questions due for revision, most urgent first: confident mistakes ("Sure" but wrong), then by how late
 * each is RELATIVE to its gap. A fresh mistake one day late (gap 1 day) is more urgent than a question
 * on its 3-week step that is a few days late. Sorting by plain due date instead made a new mistake wait
 * behind the whole backlog for weeks.
 */
export function dueQuestions(questions: Question[], progress: Progress, today: number = dayNumber()): Question[] {
  const urgency = (s: NonNullable<QState['srs']>) => (today - s.due + 1) / INTERVALS[Math.min(s.box, INTERVALS.length - 1)]
  return questions
    .filter((q) => isDue(progress.q[q.id], today))
    .sort((a, b) => {
      const x = progress.q[a.id]!.srs!
      const y = progress.q[b.id]!.srs!
      return Number(!!y.hot) - Number(!!x.hot) || urgency(y) - urgency(x) || x.due - y.due
    })
}
