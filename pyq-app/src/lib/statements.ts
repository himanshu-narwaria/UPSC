import type { Choice, DrillState, Mark, Progress, Question, StatementItem, StatementSet } from '../types'
import { CHOICES } from '../types'
import { MARKS, PENALTY_FRACTION } from './scoring'

export const statementId = (qid: string, label: string) => `${qid}#${label}`

/**
 * Which options are still possible given the items the student has marked.
 * Coded and Statement-I/II options are ruled out when they contradict any mark. "How many" options are
 * ruled out when the marks already exceed or fall short of their count.
 */
export function possibleOptions(st: StatementSet, marks: Record<string, Mark>): Choice[] {
  const marked = Object.entries(marks)
  const yes = marked.filter(([, m]) => m === 't').length
  const no = marked.filter(([, m]) => m === 'f').length
  const n = st.items.length
  return CHOICES.filter((c) => {
    const imp = st.implies[c]
    if (!imp) return true
    if (typeof imp.count === 'number') return yes <= imp.count && imp.count <= n - no
    return marked.every(([label, m]) => imp[label] === undefined || imp[label] === (m === 't'))
  })
}

/**
 * Expected marks from picking at random among `left` options, under GS marking: 1-in-left chance of
 * +2, otherwise −2/3. Zero at four options, positive below that.
 */
export function guessValue(left: number): number {
  if (left <= 0) return 0
  const p = 1 / left
  return p * MARKS.gs - (1 - p) * MARKS.gs * PENALTY_FRACTION
}

/** What the student should take from their marks, in one sentence. */
export function attemptAdvice(left: Choice[], total = 4): { tone: 'good' | 'ok' | 'warn' | 'bad'; text: string } {
  if (!left.length) return { tone: 'bad', text: 'Your marks rule out every option, so one of them is wrong. Look again.' }
  if (left.length === 1) return { tone: 'good', text: `Only (${left[0]}) fits your marks.` }
  const v = guessValue(left.length)
  const list = left.map((c) => `(${c})`).join(', ')
  if (left.length === total) return { tone: 'warn', text: `All four options still fit. A blind guess is worth nothing on average; mark more statements or skip.` }
  return {
    tone: left.length === 2 ? 'ok' : 'warn',
    text: `${left.length} options left: ${list}. Guessing between them is worth ${v > 0 ? '+' : ''}${v.toFixed(2)} marks on average${left.length === 2 ? ', so attempt it' : ''}.`,
  }
}

/** Update the drill record for each marked item, after the answer is known. */
export function recordJudgements(
  drill: Progress['drill'],
  q: Question,
  marks: Record<string, Mark> | undefined,
  t: number,
): Progress['drill'] {
  if (!q.statements || !marks || !Object.keys(marks).length) return drill
  const next = { ...(drill ?? {}) }
  for (const item of q.statements.items) {
    const m = marks[item.label]
    if (!m) continue
    const id = statementId(q.id, item.label)
    const ok = (m === 't') === item.truth
    const cur = next[id]
    next[id] = { r: (cur?.r ?? 0) + (ok ? 1 : 0), w: (cur?.w ?? 0) + (ok ? 0 : 1), t, ok }
  }
  return next
}

export interface DrillCard {
  id: string
  q: Question
  item: StatementItem
}

/**
 * Every statement that can be drilled: GS statement questions, minus disputed ones and papers kept for
 * mocks. With `unlocked`, only questions it accepts: the drill passes those already answered before
 * today, since judging a statement first would give its question's answer away and spoil the honest
 * first try, and judging it minutes after reading the explanation only tests short-term memory.
 */
export function drillPool(questions: Question[], reserved: Set<string>, unlocked?: (qid: string) => boolean): DrillCard[] {
  const out: DrillCard[] = []
  for (const q of questions) {
    const st = q.statements
    if (!st || st.disputed || st.kind === 'sr' || reserved.has(`${q.year}-${q.paper}`)) continue
    if (unlocked && !unlocked(q.id)) continue
    for (const item of st.items) out.push({ id: statementId(q.id, item.label), q, item })
  }
  return out
}

/**
 * A drill round: statements judged wrong last time first (oldest first), then new ones, favouring
 * the topics UPSC asks most and mixing subjects, then old right ones, oldest first.
 */
export function drillRound(
  pool: DrillCard[],
  drill: Record<string, DrillState> | undefined,
  heat: (q: Question) => number,
  size = 20,
  rand: () => number = Math.random,
): DrillCard[] {
  const d = drill ?? {}
  const missed = pool.filter((c) => d[c.id] && !d[c.id].ok).sort((a, b) => d[a.id].t - d[b.id].t)
  const fresh = pool
    .filter((c) => !d[c.id])
    .map((c) => ({ c, k: heat(c.q) + rand() * 2.5 }))
    .sort((a, b) => b.k - a.k)
    .map((x) => x.c)
  const known = pool.filter((c) => d[c.id]?.ok).sort((a, b) => d[a.id].t - d[b.id].t)
  const picked: DrillCard[] = []
  const take = (list: DrillCard[], max: number) => {
    for (const c of list) {
      if (picked.length >= max) break
      // one statement per question per round, so the round does not give its own answers away
      if (picked.some((p) => p.q.id === c.q.id)) continue
      picked.push(c)
    }
  }
  take(missed, Math.ceil(size / 2))
  take(fresh, size)
  take(missed, size)
  take(known, size)
  // shuffle so the missed ones are not all bunched at the start
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[picked[i], picked[j]] = [picked[j], picked[i]]
  }
  return picked
}

/** True when an item reads as a fragment that needs the question's lead-in to make sense. */
/** A "how many of the above are correct?" card: three real statements from different questions. */
export interface CountCard {
  cards: DrillCard[]
  /** how many of the three are true */
  answer: number
}

/**
 * "How many" practice made from real statements. UPSC's "how many of the above" format defeats
 * elimination: every statement must be judged. Three full-sentence statements whose truth is known,
 * from different questions of one topic (or one subject when the topic has too few), are put together
 * the way UPSC does. Only plain statements that make sense on their own are used.
 */
export function countRound(pool: DrillCard[], size = 10, rand: () => number = Math.random): CountCard[] {
  // a statement that opens with "It", "This", "They"... points back at its own question's subject
  const leansOnQuestion = (text: string) => /^(it|its|this|these|that|those|they|their|he|she|his|her|such|the above)\b/i.test(text.trim())
  const usable = pool.filter(
    (c) =>
      c.q.statements!.kind === 'statements' &&
      c.q.statements!.polarity === 'positive' &&
      !needsLead(c.item, c.q.statements!) &&
      !leansOnQuestion(c.item.text),
  )
  const shuffle = <T,>(a: T[]) => {
    const b = [...a]
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[b[i], b[j]] = [b[j], b[i]]
    }
    return b
  }
  const byTopic = new Map<string, DrillCard[]>()
  const bySubject = new Map<string, DrillCard[]>()
  for (const c of shuffle(usable)) {
    const t = c.q.subject + '/' + c.q.topic
    byTopic.set(t, [...(byTopic.get(t) ?? []), c])
    bySubject.set(c.q.subject, [...(bySubject.get(c.q.subject) ?? []), c])
  }
  const used = new Set<string>()
  const out: CountCard[] = []
  const take = (list: DrillCard[]): DrillCard[] | null => {
    const pick: DrillCard[] = []
    for (const c of list) {
      if (used.has(c.id) || pick.some((p) => p.q.id === c.q.id)) continue
      pick.push(c)
      if (pick.length === 3) return pick
    }
    return null
  }
  const groups = shuffle([...byTopic.values(), ...bySubject.values()])
  for (let pass = 0; pass < 3 && out.length < size; pass++) {
    for (const g of groups) {
      if (out.length >= size) break
      const pick = take(g)
      if (!pick) continue
      pick.forEach((c) => used.add(c.id))
      out.push({ cards: pick, answer: pick.filter((c) => c.item.truth).length })
    }
  }
  return out
}

export function needsLead(item: StatementItem, st: StatementSet): boolean {
  if (st.kind === 'pairs') return true
  const t = item.text.trim()
  return /^[a-z(]/.test(t) || t.split(/\s+/).length <= 7
}

const GENERIC_LEAD = /^consider the following(?: (?:statements|pairs|information|items))?\s*:?$/i
const GENERIC_ASK =
  /^(which of the (?:statements|pairs|above statements)( given above)?|which of the above statements|how many of the (?:above )?(?:statements|pairs|rows)|which one of the following is correct in respect of the above statements|in how many of the above rows)/i
const QUESTION_PART = /[^.?:]*\?/g

export interface DrillContext {
  /** lines to show above the item, most general first */
  lines: string[]
  /** how to phrase the choice */
  mode: 'statement' | 'fit' | 'pair'
}

/**
 * What a drill card must show for one item to make sense on its own. A full statement stands alone;
 * a name or phrase from a list needs the question it was listed under ("Which of the above are members
 * of the G20?"). Negative questions ("which are NOT correct") are never shown as the question, because the
 * card always asks whether the item itself is correct.
 */
export function drillContext(item: StatementItem, st: StatementSet): DrillContext {
  const mode = st.kind === 'pairs' ? 'pair' : needsLead(item, st) ? 'fit' : 'statement'
  const lines: string[] = []
  let lead = st.lead.trim()
  if (st.polarity === 'negative') lead = lead.replace(QUESTION_PART, '').trim()
  if (lead && !GENERIC_LEAD.test(lead)) lines.push(lead)
  // a pair alone ("Kurd – Bangladesh") needs the table's headings to say what is matched with what
  if (mode === 'pair' && st.columns?.length) lines.push(st.columns.join(' → '))
  const ask = (st.ask ?? '').trim()
  if (mode === 'fit' && st.polarity === 'positive' && ask && !GENERIC_ASK.test(ask) && !lines.some((l) => l.includes(ask))) lines.push(ask)
  return { lines, mode }
}
