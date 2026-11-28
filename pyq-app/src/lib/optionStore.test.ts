import { describe, expect, it } from 'vitest'
import { applyOptAnswer, cleanOptProgress, dueOptIds, emptyOptProgress, mergeOptProgress, summarizeOpt, type OptProgress } from './optionStore'
import { dayNumber, INTERVALS } from './srs'

const DAY = 86_400_000
const T0 = new Date(2026, 10, 20, 9, 0, 0).getTime()

function answers(...list: [string, boolean, ('sure' | 'fair' | 'guess')?, number?][]): OptProgress {
  let p = emptyOptProgress()
  list.forEach(([qid, correct, conf, t], i) => {
    p = applyOptAnswer(p, qid, 'a', correct, conf ?? 'sure', t ?? T0 + i * 1000)
  })
  return p
}

describe('cleanOptProgress', () => {
  it('rejects things that are not option progress', () => {
    expect(cleanOptProgress(null)).toBeNull()
    expect(cleanOptProgress('x')).toBeNull()
    expect(cleanOptProgress({ version: 1 })).toBeNull()
    expect(cleanOptProgress({ attempts: 'no' })).toBeNull()
  })

  it('drops damaged records and keeps the good ones', () => {
    const p = cleanOptProgress({
      attempts: [
        { qid: 'op-1', t: 5, choice: 'b', correct: true, confidence: 'sure' },
        { qid: 7, t: 6 },
        null,
        { qid: 'op-2', t: 'soon' },
        { qid: 'op-3', t: 1, choice: 'z', correct: 'yes', confidence: 'maybe', why: 'bored' },
      ],
      q: { 'op-1': { u: 9, note: '  ', flag: { text: 'wrong year' }, srs: { box: 'x' }, bookmarked: true }, 'op-9': 4 },
      settings: 'none',
    })!
    expect(p.attempts.map((a) => a.qid)).toEqual(['op-3', 'op-1'])
    expect(p.attempts[0]).toEqual({ qid: 'op-3', t: 1, choice: null, correct: null, confidence: null })
    expect(p.q).toEqual({ 'op-1': { u: 9, bookmarked: true } })
    expect(p.settings).toEqual({})
  })

  it('reads bookmarks saved by the first version', () => {
    const p = cleanOptProgress({ attempts: [], bookmarks: { 'op-1': { on: true, u: 3 }, 'op-2': { on: false, u: 4 } } })!
    expect(p.q['op-1']).toEqual({ u: 3, bookmarked: true })
    expect(p.q['op-2']).toEqual({ u: 4 })
  })

  it('a cleaned backup survives a round trip through JSON', () => {
    const p = answers(['op-1', false], ['op-2', true, 'guess'])
    expect(cleanOptProgress(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })
})

describe('mergeOptProgress', () => {
  it('keeps the answers of both sides once each, in time order', () => {
    const phone = answers(['op-1', true, 'sure', T0], ['op-2', false, 'sure', T0 + 10])
    const laptop = answers(['op-1', true, 'sure', T0], ['op-3', true, 'fair', T0 + 5])
    const m = mergeOptProgress(phone, laptop)
    expect(m.attempts.map((a) => a.qid)).toEqual(['op-1', 'op-3', 'op-2'])
    expect(mergeOptProgress(laptop, phone).attempts).toEqual(m.attempts)
  })

  it('takes the later per-question record, so an un-bookmark is not undone by an older copy', () => {
    const a: OptProgress = { ...emptyOptProgress(), q: { 'op-1': { u: 10, bookmarked: true, note: 'old' } } }
    const b: OptProgress = { ...emptyOptProgress(), q: { 'op-1': { u: 20, note: 'new' } } }
    expect(mergeOptProgress(a, b).q['op-1']).toEqual({ u: 20, note: 'new' })
    expect(mergeOptProgress(b, a).q['op-1']).toEqual({ u: 20, note: 'new' })
  })

  it('keeps the later "why I missed it" tag for the same answer', () => {
    const base = answers(['op-1', false, 'sure', T0])
    const tagged: OptProgress = { ...base, attempts: [{ ...base.attempts[0], why: 'misread', wu: T0 + 50 }] }
    expect(mergeOptProgress(base, tagged).attempts[0].why).toBe('misread')
    expect(mergeOptProgress(tagged, base).attempts[0].why).toBe('misread')
  })

  it('the newer settings win', () => {
    const a: OptProgress = { ...emptyOptProgress(), settings: { recall: true }, settingsAt: 5 }
    const b: OptProgress = { ...emptyOptProgress(), settings: { recall: false }, settingsAt: 9 }
    expect(mergeOptProgress(a, b).settings.recall).toBe(false)
    expect(mergeOptProgress(b, a).settings.recall).toBe(false)
  })
})

describe('summarizeOpt', () => {
  it('judges accuracy on the first try and status on the latest', () => {
    const p = answers(['op-1', false], ['op-1', true], ['op-2', true], ['op-2', false])
    const s = summarizeOpt(p)
    expect(s.get('op-1')).toEqual({ attempts: 2, firstCorrect: false, status: 'correct' })
    expect(s.get('op-2')).toEqual({ attempts: 2, firstCorrect: true, status: 'wrong' })
  })

  it('does not count a skip as a try', () => {
    const p: OptProgress = { ...emptyOptProgress(), attempts: [{ qid: 'op-1', t: 1, choice: null, correct: null, confidence: null, skipped: true }] }
    expect(summarizeOpt(p).has('op-1')).toBe(false)
  })
})

describe('revision of option questions', () => {
  const today = dayNumber(T0)

  it('a wrong answer is due the next day, and a wrong "Sure" comes first', () => {
    const p = answers(['op-1', false, 'fair', T0], ['op-2', false, 'sure', T0 + 1])
    expect(p.q['op-1'].srs).toEqual({ box: 0, due: today + INTERVALS[0] })
    expect(p.q['op-2'].srs?.hot).toBe(true)
    expect(dueOptIds(p, today)).toEqual([])
    expect(dueOptIds(p, today + 1)).toEqual(['op-2', 'op-1'])
  })

  it('a lucky guess joins the queue; a sure right answer does not', () => {
    const p = answers(['op-1', true, 'guess'], ['op-2', true, 'sure'])
    expect(p.q['op-1'].srs).toBeTruthy()
    expect(p.q['op-2'].srs).toBeUndefined()
  })

  it('getting a due question right moves it up the ladder until it is retired', () => {
    let p = answers(['op-1', false, 'sure', T0])
    let day = today
    for (let box = 1; box < INTERVALS.length; box++) {
      day = p.q['op-1'].srs!.due
      p = applyOptAnswer(p, 'op-1', 'a', true, 'sure', T0 + (day - today) * DAY)
      expect(p.q['op-1'].srs?.box).toBe(box)
    }
    day = p.q['op-1'].srs!.due
    p = applyOptAnswer(p, 'op-1', 'a', true, 'sure', T0 + (day - today) * DAY)
    expect(p.q['op-1'].srs).toBeUndefined()
    expect(p.q['op-1'].mastered).toBe(true)
    expect(dueOptIds(p, day + 400)).toEqual([])
  })

  it('answering early does not count as a spaced recall', () => {
    let p = answers(['op-1', false, 'sure', T0])
    p = applyOptAnswer(p, 'op-1', 'a', true, 'sure', T0 + 60_000)
    expect(p.q['op-1'].srs?.box).toBe(0)
  })
})
