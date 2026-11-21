import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Bank, Mark, Question, StatementSet } from '../types'
import { attemptAdvice, drillContext, drillPool, drillRound, guessValue, possibleOptions, recordJudgements, statementId } from './statements'

const coded: StatementSet = {
  kind: 'statements',
  polarity: 'positive',
  lead: '',
  items: [
    { label: '1', text: 'a', truth: true, why: '' },
    { label: '2', text: 'b', truth: false, why: '' },
    { label: '3', text: 'c', truth: true, why: '' },
  ],
  source: 'both',
  // a: 1 only, b: 1 and 3 only, c: 2 and 3 only, d: 1, 2 and 3
  implies: {
    a: { '1': true, '2': false, '3': false },
    b: { '1': true, '2': false, '3': true },
    c: { '1': false, '2': true, '3': true },
    d: { '1': true, '2': true, '3': true },
  },
}
const howMany: StatementSet = { ...coded, implies: { a: { count: 1 }, b: { count: 2 }, c: { count: 3 }, d: { count: 0 } } }

describe('ruling out options', () => {
  it('keeps every option with no marks', () => {
    expect(possibleOptions(coded, {})).toEqual(['a', 'b', 'c', 'd'])
  })
  it('strikes codes that contradict a mark', () => {
    expect(possibleOptions(coded, { '2': 'f' })).toEqual(['a', 'b'])
    expect(possibleOptions(coded, { '2': 'f', '3': 't' })).toEqual(['b'])
  })
  it('narrows "how many" options by counting', () => {
    expect(possibleOptions(howMany, { '1': 't' })).toEqual(['a', 'b', 'c'])
    expect(possibleOptions(howMany, { '1': 't', '2': 'f' })).toEqual(['a', 'b'])
    expect(possibleOptions(howMany, { '1': 'f', '2': 'f', '3': 'f' })).toEqual(['d'])
  })
  it('values a guess by how many options are left', () => {
    expect(guessValue(4)).toBeCloseTo(0, 10)
    expect(guessValue(2)).toBeCloseTo(2 / 3, 10)
    expect(guessValue(3)).toBeGreaterThan(0)
    expect(attemptAdvice(['b']).tone).toBe('good')
    expect(attemptAdvice([]).tone).toBe('bad')
  })
})

describe('recording judgements', () => {
  const q = { id: 'x', statements: coded } as unknown as Question
  it('records right and wrong per statement', () => {
    const marks: Record<string, Mark> = { '1': 't', '2': 't' }
    const d = recordJudgements(undefined, q, marks, 5)!
    expect(d[statementId('x', '1')]).toEqual({ r: 1, w: 0, t: 5, ok: true })
    expect(d[statementId('x', '2')]).toEqual({ r: 0, w: 1, t: 5, ok: false })
    expect(d[statementId('x', '3')]).toBeUndefined()
  })
})

describe('the real data', () => {
  const bank = JSON.parse(readFileSync('public/data/bank.json', 'utf8')) as Bank
  const withStatements = bank.questions.filter((q) => q.statements)

  it('covers most GS statement questions', () => {
    expect(withStatements.length).toBeGreaterThan(600)
  })

  it('marking every statement as the key says leaves exactly the keyed answer', () => {
    const bad: string[] = []
    for (const q of withStatements) {
      const st = q.statements!
      const marks: Record<string, Mark> = {}
      for (const it of st.items) marks[it.label] = it.truth ? 't' : 'f'
      const left = possibleOptions(st, marks)
      const accepted = [q.answer, ...(q.alsoAccepted ?? [])]
      if (!left.includes(q.answer!)) bad.push(`${q.id}: key ${q.answer} ruled out`)
      else if (st.kind !== 'sr' && left.some((c) => !accepted.includes(c))) bad.push(`${q.id}: also leaves ${left.join(',')}`)
    }
    expect(bad).toEqual([])
  })

  it('"which animals cannot be hunted" asks for the true items (2017 GS Q35)', () => {
    // the word "cannot" is part of the fact being asked, not a "which is NOT correct" question
    const st = bank.questions.find((q) => q.id === '2017-gs-035')!.statements!
    expect(st.polarity).toBe('positive')
    expect(st.items.every((i) => i.truth && i.why)).toBe(true)
    expect(possibleOptions(st, { 1: 't', 2: 't', 3: 't' })).toEqual(['d'])
  })

  it('every drill card has its question, text and a stated truth', () => {
    const pool = drillPool(bank.questions, new Set())
    expect(pool.length).toBeGreaterThan(1500)
    expect(pool.every((c) => c.item.text.trim().length >= 2 && typeof c.item.truth === 'boolean')).toBe(true)
  })

  it('a list item gets the question it was listed under', () => {
    const q = bank.questions.find((x) => x.id === '2018-gs-034')!
    const usa = q.statements!.items.find((i) => i.text === 'USA')!
    const ctx = drillContext(usa, q.statements!)
    expect(ctx.mode).toBe('fit')
    expect(ctx.lines.join(' ')).toContain('ASEAN')
  })

  it('never shows a "which are NOT correct" question above a card', () => {
    const shown = drillPool(bank.questions, new Set())
      .filter((c) => c.q.statements!.polarity === 'negative')
      .flatMap((c) => drillContext(c.item, c.q.statements!).lines)
    expect(shown.filter((l) => /\bnot\b.*\?|incorrect\?/i.test(l))).toEqual([])
  })

  it('no reason starts mid-word or says the opposite because a leading "No" was cut', () => {
    const items = bank.questions.flatMap((q) => q.statements?.items ?? [])
    expect(items.filter((i) => /^(t |n-|rmally|[,:;])/.test(i.why)).map((i) => i.why.slice(0, 20))).toEqual([])
  })

  it('a drill round puts missed statements first and never two from one question', () => {
    const pool = drillPool(bank.questions, new Set())
    const missed = pool.slice(0, 5).map((c) => c.id)
    const drill = Object.fromEntries(missed.map((id, i) => [id, { r: 0, w: 1, t: i, ok: false }]))
    const round = drillRound(pool, drill, () => 0, 20, () => 0.5)
    expect(round).toHaveLength(20)
    expect(new Set(round.map((c) => c.q.id)).size).toBe(20)
    const missedQs = new Set(pool.slice(0, 5).map((c) => c.q.id))
    expect(round.filter((c) => missed.includes(c.id)).length).toBe(missedQs.size)
  })
})
