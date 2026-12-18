import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Bank } from '../types'
import { indexBank } from './bank'
import { applyFilter, DEFAULT_FILTER } from './filters'
import { drillContext, drillPool } from './statements'

// Second November 2026 review, section C: the content the drill and topic pages rely on.

const raw = JSON.parse(readFileSync('public/data/bank.json', 'utf8')) as Bank
const bank = indexBank(raw)
const q = (id: string) => bank.byId.get(id)!
const empty = { version: 1 as const, attempts: [], q: {}, mocks: [] }

describe('statement reasons', () => {
  it('most statements explain themselves; reasons recovered from the explanations read properly', () => {
    const items = bank.questions.flatMap((x) => x.statements?.items ?? [])
    expect(items.length).toBe(1930) // 2023-gs-038 gained 4 (disputed, so the drill skips them)
    expect(items.filter((i) => !i.why).length).toBeLessThanOrEqual(70)
    expect(q('2016-gs-028').statements!.items[0].why).toMatch(/^Tributary\. It joins the Siang/)
    expect(q('2020-gs-084').statements!.items[0].why).toMatch(/^Cassava is allowed/)
    // no reason opens with a dangling verb or a cut-off list number
    expect(items.filter((i) => /^(It are|Is |Are |And \d)/.test(i.why)).map((i) => i.text)).toEqual([])
  })
})

describe('match-the-pair cards', () => {
  it('carry the table headings, so a pair alone says what is matched with what', () => {
    const st = q('2016-gs-019').statements!
    expect(st.columns).toEqual(['Community sometimes mentioned in the news', 'In the affairs of'])
    expect(drillContext(st.items[0], st).lines).toContain('Community sometimes mentioned in the news → In the affairs of')
    const pairs = drillPool(bank.questions, new Set()).filter((c) => c.q.statements!.kind === 'pairs')
    expect(pairs.filter((c) => c.q.statements!.columns).length / pairs.length).toBeGreaterThan(0.8)
  })
})

describe('repeated concepts', () => {
  const names = bank.themes.flatMap((t) => t.concepts.map((c) => c.name))
  it('leave out groupings that are not one idea', () => {
    for (const n of ['Central idea, crux or critical message', 'Numbered assumptions: which ones the argument takes for granted', 'Rights, duties and religious freedom'])
      expect(names).not.toContain(n)
    expect(names.some((n) => n.startsWith('Criminal procedure basics'))).toBe(false)
  })
  it('include the repeats found missing', () => {
    expect(bank.conceptsOf('2020-gs-084').map((x) => x.concept.name).join()).toMatch(/Biofuel feedstocks/)
    expect(bank.conceptsOf('2025-gs-081').map((x) => x.concept.name).join()).toMatch(/Critical minerals and rare earths/)
  })
})

describe('second topics', () => {
  it('count a question for the topic its repeated concept sits in, across subjects', () => {
    // rare earths in flat screens (science-tech) belongs with the critical-minerals questions (economy)
    const x = q('2025-gs-081')
    expect(x.subject).toBe('science-tech')
    expect(bank.alsoTopics(x.id)).toContainEqual({ subject: 'economy', topic: 'industry-infrastructure' })
    expect(bank.inTopic(x, 'economy', 'industry-infrastructure')).toBe(true)
    const list = applyFilter(bank.questions, { ...DEFAULT_FILTER, paper: 'gs', subject: 'economy', topic: 'industry-infrastructure' }, empty, bank.inTopic)
    expect(list.map((y) => y.id)).toContain(x.id)
    // without the bank's helper the filter is the plain label match
    expect(applyFilter(bank.questions, { ...DEFAULT_FILTER, paper: 'gs', subject: 'economy', topic: 'industry-infrastructure' }, empty).map((y) => y.id)).not.toContain(x.id)
  })
  it('only for GS, never the question’s own topic, and counted in "asked N times"', () => {
    let n = 0
    for (const x of bank.questions) {
      for (const t of bank.alsoTopics(x.id)) {
        n++
        expect(x.paper).toBe('gs')
        expect(t.subject === x.subject && t.topic === x.topic).toBe(false)
      }
    }
    expect(n).toBeGreaterThan(30)
    const own = raw.questions.filter((y) => y.subject === 'economy' && y.topic === 'industry-infrastructure').length
    expect(bank.topicCount('economy', 'industry-infrastructure')).toBeGreaterThan(own)
  })
})

describe('2026 disputes', () => {
  it('say when they were last checked, and mention the wider challenge', () => {
    const notes = raw.questions.filter((y) => y.year === 2026).map((y) => y.answerNote ?? '')
    expect(notes.some((n) => /pending as of Oct 2026/.test(n))).toBe(false)
    expect(notes.filter((n) => /no ruling reported as of 21 Nov 2026/.test(n)).length).toBeGreaterThanOrEqual(9)
  })
})
