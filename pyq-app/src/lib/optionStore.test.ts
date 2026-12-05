import { describe, expect, it } from 'vitest'
import { applyOptAnswer, cleanOptProgress, dueOptIds, emptyOptProgress, mergeOptProgress, optHasMore, optWorkPrint, summarizeOpt, type OptProgress } from './optionStore'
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

// ---------------------------------------------------------------------------------------------------
// Third review, December 2026 (stream "data")

describe('revision dates that cannot be right (From the options)', () => {
  const TODAY = dayNumber(T0)
  const history = [1, 2, 3].map((d) => ({ qid: 'op-h' + d, t: T0 - d * DAY, choice: 'a', correct: true, confidence: 'sure' }))
  const srsOf = (srs: unknown, today?: number, attempts: unknown[] = history) => cleanOptProgress({ attempts, q: { 'op-1': { u: 1, srs } } }, today)!.q['op-1'].srs

  it('an absurd date or step is made safe instead of breaking the revision list', () => {
    expect(srsOf({ box: 2, due: 1e12 }, TODAY)).toEqual({ box: 2, due: TODAY })
    expect(srsOf({ box: 99, due: TODAY }, TODAY)).toEqual({ box: INTERVALS.length - 1, due: TODAY })
    expect(srsOf({ box: -3, due: TODAY + 0.5 }, TODAY)).toEqual({ box: 0, due: TODAY })
    expect(srsOf({ box: Number.NaN, due: TODAY }, TODAY)).toBeUndefined()
  })

  it('a date set while the device clock was a year ahead is pulled back to one step from today', () => {
    expect(srsOf({ box: 0, due: TODAY + 366 }, TODAY)).toEqual({ box: 0, due: TODAY + 1 })
    expect(srsOf({ box: 1, due: TODAY + 2, hot: true }, TODAY)).toEqual({ box: 1, due: TODAY + 2, hot: true })
  })

  it('but not when most answers are dated after "today" (the clock has been set back), or there is no history', () => {
    expect(srsOf({ box: 4, due: TODAY + 60 }, TODAY - 2000)).toEqual({ box: 4, due: TODAY + 60 })
    expect(srsOf({ box: 0, due: TODAY + 366 }, TODAY, [])).toEqual({ box: 0, due: TODAY + 366 })
  })
})

describe('optWorkPrint and optHasMore', () => {
  const p = () => {
    const x = answers(['op-1', false], ['op-2', true, 'fair'])
    x.q['op-1'] = { ...x.q['op-1'], note: 'n', nu: 5, bookmarked: true, flag: { text: 'f', t: 6 } }
    return x
  }

  it('the print is the same for the same work in any order and after a reload, and ignores settings', () => {
    const a = p()
    const b: OptProgress = { ...p(), attempts: [...a.attempts].reverse(), q: { 'op-2': a.q['op-2'], 'op-1': a.q['op-1'] }, settings: { recall: true }, settingsAt: 9, savedAt: 99, epoch: 4 }
    expect(optWorkPrint(b)).toBe(optWorkPrint(a))
    expect(optWorkPrint(cleanOptProgress(JSON.parse(JSON.stringify(a)))!)).toBe(optWorkPrint(a))
  })

  it('the print changes with any new work', () => {
    const base = optWorkPrint(p())
    const changed: ((x: OptProgress) => OptProgress)[] = [
      (x) => applyOptAnswer(x, 'op-3', 'a', true, 'sure', T0 + 5000),
      (x) => ({ ...x, attempts: [...x.attempts, { qid: 'op-3', t: 1, choice: null, correct: null, confidence: null, skipped: true }] }),
      (x) => ({ ...x, attempts: x.attempts.map((a, i) => (i === 0 ? { ...a, why: 'slip' as const, wu: 7 } : a)) }),
      (x) => ({ ...x, q: { ...x.q, 'op-1': { ...x.q['op-1'], note: 'changed' } } }),
      (x) => ({ ...x, q: { ...x.q, 'op-2': { ...x.q['op-2'], bookmarked: true } } }),
      (x) => ({ ...x, q: { ...x.q, 'op-9': { u: 1 } } }),
    ]
    for (const change of changed) expect(optWorkPrint(change(p()))).not.toBe(base)
  })

  it('a copy has more only when it holds something missing or strictly newer', () => {
    const a = p()
    expect(optHasMore(a, p())).toBe(false)
    expect(optHasMore(applyOptAnswer(a, 'op-3', 'a', true, 'sure', T0 + 5000), a)).toBe(true)
    expect(optHasMore(a, applyOptAnswer(a, 'op-3', 'a', true, 'sure', T0 + 5000))).toBe(false)
    expect(optHasMore({ ...a, settingsAt: 5 }, a)).toBe(true)
    expect(optHasMore({ ...a, epoch: 5 }, a)).toBe(true)
    expect(optHasMore(a, { ...emptyOptProgress(), epoch: 5 })).toBe(false)
    // the same stamp on both sides is "the same", whatever the content
    const one = { ...a, q: { ...a.q, 'op-1': { u: a.q['op-1'].u, note: 'one' } } }
    const two = { ...a, q: { ...a.q, 'op-1': { u: a.q['op-1'].u, note: 'two' } } }
    expect(optHasMore(mergeOptProgress(one, two), one)).toBe(false)
    expect(optHasMore(mergeOptProgress(one, two), two)).toBe(false)
  })
})
