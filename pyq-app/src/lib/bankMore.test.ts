import { readFileSync, statSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import type { Bank } from '../types'
import { indexBank } from './bank'
import { applyMore, blankMore, type BankMore } from './bankMore'
import { searchWords, textMatch } from './filters'

// the three files pipeline/build_bank.py writes: everything, and the two scripts the app loads
const full = JSON.parse(readFileSync('public/data/bank.json', 'utf8')) as Bank
const script = <T>(file: string, name: string): T => {
  const window: Record<string, unknown> = {}
  runInNewContext(readFileSync(file, 'utf8'), { window })
  // through JSON so the objects belong to this realm, like the ones read from bank.json
  return JSON.parse(JSON.stringify(window[name])) as T
}
const first = () => script<Bank>('public/data/bank.js', '__PYQ_BANK__')
const more = script<BankMore>('public/data/bank-more.js', '__PYQ_BANK_MORE__')

describe('the question bank in two files', () => {
  it('the first file leaves out the reading that is only needed after answering', () => {
    const bank = first()
    expect(bank.lean).toBe(true)
    expect(bank.questions).toHaveLength(full.questions.length)
    const has = (o: object, ...keys: string[]) => keys.some((k) => k in o)
    expect(bank.questions.some((q) => has(q, 'explanation', 'quick'))).toBe(false)
    expect(bank.questions.some((q) => q.statements?.items.some((i) => has(i, 'why')))).toBe(false)
    expect(bank.concepts!.some((t) => has(t, 'summary') || t.concepts.some((c) => has(c, 'core', 'twist')))).toBe(false)
    // about half of everything; a file that creeps back up is a slower first visit
    expect(statSync('public/data/bank.js').size).toBeLessThan(0.6 * statSync('public/data/bank.json').size)
  })

  it('still has everything needed to show and mark a question, and to judge its statements', () => {
    const bank = first()
    const strip = (b: Bank) =>
      b.questions.map(({ explanation: _e, quick: _k, statements, ...q }) => ({
        ...q,
        statements: statements && { ...statements, items: statements.items.map(({ why: _w, ...item }) => item) },
      }))
    expect(strip(bank)).toEqual(strip(full))
    expect(bank.passages).toEqual(full.passages)
    expect(bank.taxonomy).toEqual(full.taxonomy)
    expect(bank.papers).toEqual(full.papers)
  })

  it('the two files together are exactly bank.json', () => {
    const index = indexBank(blankMore(first()))
    applyMore(index, more)
    const { lean: _lean, ...joined } = index.bank
    expect(joined).toEqual(full)
    expect(more.builtAt).toBe(full.builtAt)
  })

  it('the first file alone gives the same topics, heat and repeated concepts, so the first screen does not change later', () => {
    const lean = indexBank(blankMore(first()))
    const whole = indexBank(structuredClone(full))
    for (const s of whole.subjects) {
      for (const t of s.topics) {
        expect(lean.topicCount(s.id, t.id)).toBe(whole.topicCount(s.id, t.id))
        expect(lean.heat(s.id, t.id)).toBe(whole.heat(s.id, t.id))
      }
    }
    const shape = (b: typeof whole) => b.themes.map((t) => [t.id, t.name, t.concepts.map((c) => [c.id, c.name, c.strength, c.questions])])
    expect(shape(lean)).toEqual(shape(whole))
    expect(whole.questions.every((q) => JSON.stringify(lean.alsoTopics(q.id)) === JSON.stringify(whole.alsoTopics(q.id)))).toBe(true)
  })

  it('before the second file arrives the missing text is empty, never undefined', () => {
    const index = indexBank(blankMore(first()))
    const st = index.questions.find((q) => q.statements)!
    expect(st.statements!.items.map((i) => i.why)).toEqual(st.statements!.items.map(() => ''))
    const { concept, theme } = [...index.conceptById.values()][0]
    expect([concept.core, concept.twist, theme.summary]).toEqual(['', '', ''])
    expect(st.explanation).toBeUndefined()
  })

  it('the text lands on the concepts the app shows, not only on the raw bank', () => {
    const index = indexBank(blankMore(first()))
    applyMore(index, more)
    const whole = indexBank(structuredClone(full))
    for (const [id, { concept, theme }] of whole.conceptById) {
      const got = index.conceptById.get(id)!
      expect([got.concept.core, got.concept.twist, got.theme.summary]).toEqual([concept.core, concept.twist, theme.summary])
    }
    expect(index.themes.every((t) => t.summary)).toBe(true)
  })

  it('a search finds a word in an explanation once explanations have arrived, even if it was searched before', () => {
    const index = indexBank(blankMore(first()))
    // a question with a word that is in its explanation but not in the question, its options or its passage
    const own = (q: (typeof full.questions)[number]) => (q.stem + ' ' + Object.values(q.options).join(' ') + ' ' + (q.passageId ? full.passages[q.passageId].text : '')).toLowerCase()
    let word = ''
    const target = full.questions.find((q) => {
      word = (q.explanation ?? '').toLowerCase().match(/\b[a-z]{9,}\b/g)?.find((w) => !own(q).includes(w)) ?? ''
      return !!word
    })!
    const q = index.byId.get(target.id)!
    const words = searchWords(word)
    expect(textMatch(q, words)).toBe(0)
    applyMore(index, more)
    expect(textMatch(q, words)).toBe(1)
  })

  it('a bank that is not split is left alone', () => {
    const whole = structuredClone(full)
    expect(blankMore(whole)).toEqual(full)
  })
})
