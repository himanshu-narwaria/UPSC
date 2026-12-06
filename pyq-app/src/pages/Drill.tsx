import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Markdown } from '../components/Markdown'
import { MorePending } from '../components/MorePending'
import { Confetti, Flame, Ring, SubjectChip } from '../components/Visuals'
import { announce, QUESTION_HEADING, QUESTION_HEADING_SELECTOR, useFocusAfterRender } from '../lib/a11y'
import { paperLabel, useBank } from '../lib/bank'
import { shortcutBlocked } from '../lib/keys'
import { countRound, drillContext, drillPool, drillRound, type DrillCard } from '../lib/statements'
import { CountDrill } from '../components/CountDrill'
import { pct } from '../lib/stats'
import { actions, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import { answeredBeforeToday, reservedPapers } from '../lib/today'
import { usePractice } from '../lib/usePractice'

const ROUND = 20

/** The verdict on one judged card: shown under it and spoken to screen readers. */
function verdictLine(card: DrillCard, saidTrue: boolean): string {
  const w = drillWords(drillContext(card.item, card.q.statements!).mode)
  return `${saidTrue === card.item.truth ? 'Right' : 'Not quite'}: it is ${card.item.truth ? w.isYes : w.isNo}.`
}

/** The question asked about one card, and the words for its two answers. */
function drillWords(mode: ReturnType<typeof drillContext>['mode']) {
  return mode === 'pair'
    ? { prompt: 'Is this pair correctly matched?', yes: 'Matched', no: 'Not matched', isYes: 'correctly matched', isNo: 'not correctly matched' }
    : mode === 'fit'
      ? { prompt: 'Does this one fit?', yes: 'Yes', no: 'No', isYes: 'one that fits', isNo: 'not one that fits' }
      : { prompt: 'Is this statement correct?', yes: 'True', no: 'False', isYes: 'correct', isNo: 'incorrect' }
}

export default function Drill() {
  const bank = useBank()
  const progress = useProgress()
  const practise = usePractice()
  const [params, setParams] = useSearchParams()
  const subject = params.get('subject') ?? ''
  const countMode = params.get('mode') === 'count'
  // keep the other parameter when one changes
  const setQuery = (next: { subject?: string; mode?: string }) => {
    const q: Record<string, string> = {}
    const sub = next.subject ?? subject
    const mode = next.mode ?? (countMode ? 'count' : '')
    if (sub) q.subject = sub
    if (mode) q.mode = mode
    setParams(q, { replace: true })
  }
  const subjectInfo = bank.subjectById.get(subject)

  // only statements whose question was answered before today (see drillPool)
  const unlocked = answeredBeforeToday(progress)
  const inSubject = useMemo(() => bank.questions.filter((q) => !subject || q.subject === subject), [bank, subject])
  const pool = useMemo(
    () => drillPool(inSubject, reservedPapers(bank, progress), (id) => unlocked.has(id)),
    // the pool only changes with the subject or the day's unlocked questions; the drill's own progress
    // during a round must not reshuffle it
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bank, inSubject, unlocked.size],
  )
  const locked = useMemo(
    () => drillPool(inSubject, reservedPapers(bank, progress)).length - pool.length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bank, inSubject, pool],
  )
  const newRound = useCallback(
    () => drillRound(pool, progress.drill, (q) => bank.heat(q.subject, q.topic), ROUND),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pool, bank],
  )
  const [cards, setCards] = useState<DrillCard[]>(() => newRound())
  const [index, setIndex] = useState(0)
  const [pick, setPick] = useState<boolean | null>(null)
  const [results, setResults] = useState<boolean[]>([])

  useEffect(() => {
    setCards(newRound())
    setIndex(0)
    setPick(null)
    setResults([])
  }, [newRound])

  const [countKey, setCountKey] = useState(0)
  const countCards = useMemo(
    () => (countMode ? countRound(pool, 10) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pool, countMode, countKey],
  )
  const card = cards[index]
  const focusNext = useFocusAfterRender()
  // only the statements in this drill (this subject, papers not kept for mocks)
  const judged = pool.map((c) => progress.drill?.[c.id]).filter((d) => d !== undefined)
  const right = judged.filter((d) => d.ok).length

  const answer = useCallback(
    (sayTrue: boolean) => {
      if (!card || pick !== null) return
      const ok = sayTrue === card.item.truth
      actions.judgeStatement(card.id, ok)
      setPick(sayTrue)
      setResults((r) => [...r, ok])
      // the verdict is spoken and takes focus; before, focus went to the Next button and it was never read
      announce(verdictLine(card, sayTrue))
      focusNext('.drill-card .verdict')
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [card, pick],
  )
  const next = useCallback(() => {
    if (pick === null) return
    setPick(null)
    setIndex((i) => i + 1)
    window.scrollTo(0, 0)
    // on to the next statement, or to the result after the last one
    focusNext(index + 1 < cards.length ? `.drill-card ${QUESTION_HEADING_SELECTOR}` : '.summary h2')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick, index, cards.length])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // the "how many are correct" cards have their own keys; T, F, 1 and 2 must not judge a card that is not shown
      if (countMode || shortcutBlocked(e)) return
      const k = e.key.toLowerCase()
      if (pick === null && (k === 't' || k === '1')) answer(true)
      else if (pick === null && (k === 'f' || k === '2')) answer(false)
      else if (pick !== null && (k === 'enter' || k === 'arrowright' || k === ' ')) next()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [answer, next, pick, countMode])


  const subjects = bank.subjectsFor('gs').filter((s) => bank.questions.some((q) => q.subject === s.id && q.statements))
  const streakNow = (() => {
    let n = 0
    for (let i = results.length - 1; i >= 0 && results[i]; i--) n++
    return n
  })()

  const header = (
    <header className="drill-head">
      <div>
        <p className="eyebrow">
          <Link to="/">Today</Link> · Statement drill
        </p>
        <h1>True or false?</h1>
        <p className="lede">Single statements from past GS questions: is each one true or false?</p>
        <details className="plan-more">
          <summary>Why statements?</summary>
          <p className="muted small">
            UPSC keeps re-using the same facts in new combinations, so knowing each statement is what cracks the next
            question.
          </p>
        </details>
      </div>
      <div className="drill-stats">
        <span>
          <strong>{judged.length}</strong> of {pool.length} judged
        </span>
        {locked > 0 && (
          <span className="muted" title="A statement joins the drill the day after you answer its question">
            {locked} more after you answer their questions
          </span>
        )}
        {judged.length > 0 && (
          <span>
            <strong>{pct(right / judged.length)}</strong> right last time
          </span>
        )}
      </div>
    </header>
  )

  const subjectPicker = (
    <div className="chips" aria-label="Subject">
      <button className={'chip' + (subject ? '' : ' is-on')} onClick={() => setQuery({ subject: '' })}>
        All GS
      </button>
      {subjects.map((s) => (
        <button
          key={s.id}
          className={'chip' + (subject === s.id ? ' is-on' : '')}
          aria-pressed={subject === s.id}
          onClick={() => setQuery({ subject: s.id })}
        >
          {s.short}
        </button>
      ))}
    </div>
  )

  const modeSwitch = (
    <div className="seg drill-mode" role="tablist" aria-label="Drill">
      <button role="tab" aria-selected={!countMode} className={countMode ? '' : 'is-on'} onClick={() => setQuery({ mode: '' })}>
        One at a time
      </button>
      <button role="tab" aria-selected={countMode} className={countMode ? 'is-on' : ''} onClick={() => setQuery({ mode: 'count' })}>
        How many are correct?
      </button>
    </div>
  )

  if (countMode && pool.length) {
    return (
      <div className="page page-narrow drill">
        {header}
        {modeSwitch}
        {subjectPicker}
        <CountDrill
          key={countKey}
          round={countCards}
          onAgain={() => {
            setCountKey((k) => k + 1)
            focusNext(`.count-card ${QUESTION_HEADING_SELECTOR}`)
          }}
        />
      </div>
    )
  }

  if (!pool.length) {
    return (
      <div className="page page-narrow">
        {header}
        {modeSwitch}
        {subjectPicker}
        <div className="empty">
          {locked > 0 ? (
            <>
              <p>
                <strong>Nothing to drill here yet.</strong> A statement joins the drill the day after you answer its
                question: judging it first would give the question's answer away, and judging it straight after the
                explanation would only test what you read a minute ago.
              </p>
              <p className="muted small">{locked} statements here are waiting for their questions.</p>
            </>
          ) : (
            'No statements to drill here yet.'
          )}
        </div>
      </div>
    )
  }

  // end of a round
  if (!card) {
    const ok = results.filter(Boolean).length
    return (
      <div className="page page-narrow">
        {header}
        <div className="card summary">
          {results.length >= 10 && ok / results.length >= 0.8 && <Confetti />}
          <h2>{ok === results.length ? 'Clean sweep' : ok / results.length >= 0.7 ? 'Strong round' : 'Useful round'}</h2>
          <div className="summary-score">
            <Ring value={results.length ? ok / results.length : 0} size={120} stroke={11} label="Right" className={ok / results.length >= 0.7 ? 'is-done' : ''}>
              <strong>{ok}</strong>
              <small>of {results.length}</small>
            </Ring>
            <p className="muted">
              The {results.length - ok} you missed come back first next round. Each statement is from a real question; tap
              “Open the question” on any card to see it whole.
            </p>
          </div>
          <div className="row gap wrap">
            <button
              className="btn btn-big"
              onClick={() => {
                setCards(newRound())
                setIndex(0)
                setResults([])
                focusNext(`.drill-card ${QUESTION_HEADING_SELECTOR}`)
              }}
            >
              Another {ROUND}
            </button>
            <Link className="btn btn-quiet" to="/">
              Done
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const st = card.q.statements!
  const ctx = drillContext(card.item, st)
  const words = drillWords(ctx.mode)
  const ok = pick === null ? null : pick === card.item.truth
  const atStart = index === 0 && results.length === 0

  return (
    <div className="page page-narrow drill" style={subjectStyle(card.q.subject)}>
      {atStart ? (
        <>
          {header}
          {modeSwitch}
          {subjectPicker}
        </>
      ) : (
        // the heading is put away after the first card; screen readers still get the name of the screen
        <h1 className="sr-only">Statement drill: true or false?</h1>
      )}
      <div className="session-bar">
        <Link to="/" className="btn btn-quiet btn-small">
          Exit
        </Link>
        <span className="session-title">
          <span>{subjectInfo ? subjectInfo.name : 'All GS'}</span>
          <span className="muted">
            {index + 1} / {cards.length}
          </span>
        </span>
        {streakNow >= 3 && (
          <span className="run-pill" key={streakNow}>
            <Flame /> {streakNow}
          </span>
        )}
      </div>
      <div className="progress-track" aria-hidden>
        <div style={{ width: `${((index + (pick === null ? 0 : 1)) / cards.length) * 100}%` }} />
      </div>

      <article className={'card drill-card' + (ok === true ? ' flash-right' : ok === false ? ' flash-wrong' : '')}>
        <h2 className="sr-only" tabIndex={-1} {...QUESTION_HEADING}>
          Statement {index + 1} of {cards.length}
        </h2>
        <div className="q-meta">
          <SubjectChip id={card.q.subject} />
          <span className="q-topic">{bank.topicName(card.q.subject, card.q.topic)}</span>
        </div>
        {ctx.lines.map((l, i) => (
          <p key={i} className="drill-lead">
            {l}
          </p>
        ))}
        <Markdown className="drill-statement" text={card.item.text} />
        <p className="muted small">{words.prompt}</p>

        {pick === null ? (
          <div className="drill-buttons">
            <button className="btn btn-big drill-yes" onClick={() => answer(true)}>
              {words.yes}
              <kbd>T</kbd>
            </button>
            <button className="btn btn-big drill-no" onClick={() => answer(false)}>
              {words.no}
              <kbd>F</kbd>
            </button>
          </div>
        ) : (
          <div className="drill-reveal">
            <p className={'verdict ' + (ok ? 'verdict-good' : 'verdict-bad')}>{verdictLine(card, pick)}</p>
            {card.item.why && <Markdown className="drill-why" text={card.item.why} />}
            {!card.item.why && <MorePending />}
            <p className="muted small">
              From {card.q.year} {paperLabel(card.q.paper)}, Q{card.q.number}
              {card.q.answerStatus === 'provisional' && ' (UPSC provisional key)'}.{' '}
              <button className="link" onClick={() => practise([card.q], `${card.q.year} GS Q${card.q.number}`, { kind: 'practice' })}>
                Open the question
              </button>
            </p>
            <button className="btn btn-big" onClick={next}>
              {index + 1 === cards.length ? 'Finish' : 'Next'}
            </button>
          </div>
        )}
      </article>
      <p className="muted small keys-hint">{progress.settings?.shortcuts === false ? 'Enter for the next' : 'T or F to answer · Enter for the next'}</p>
    </div>
  )
}
