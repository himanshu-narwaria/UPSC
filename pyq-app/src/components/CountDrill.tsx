import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { announce, QUESTION_HEADING, QUESTION_HEADING_SELECTOR, useFocusAfterRender } from '../lib/a11y'
import { useBank } from '../lib/bank'
import { shortcutBlocked } from '../lib/keys'
import type { CountCard } from '../lib/statements'
import { usePractice } from '../lib/usePractice'
import { Markdown } from './Markdown'
import { MorePending } from './MorePending'
import { Ring, SubjectChip } from './Visuals'

const OPTIONS: { n: number; label: string; key: string }[] = [
  { n: 1, label: 'Only one', key: 'a' },
  { n: 2, label: 'Only two', key: 'b' },
  { n: 3, label: 'All three', key: 'c' },
  { n: 0, label: 'None', key: 'd' },
]

/** The verdict on one card: shown under it and spoken to screen readers. */
function verdictLine(card: CountCard, picked: number | null): string {
  const count = card.answer === 0 ? 'none is' : card.answer === 3 ? 'all three are' : `only ${card.answer === 1 ? 'one is' : 'two are'}`
  return `${picked === card.answer ? 'Right' : 'Not quite'}: ${count} correct.`
}

/**
 * "How many of the above statements are correct?" made from real statements. Nothing is saved: it is
 * practice in judging every statement, which is what this format demands.
 */
export function CountDrill({ round, onAgain }: { round: CountCard[]; onAgain: () => void }) {
  const bank = useBank()
  const practise = usePractice()
  const [index, setIndex] = useState(0)
  const [pick, setPick] = useState<number | null>(null)
  const [results, setResults] = useState<boolean[]>([])
  const card = round[index]
  const focusNext = useFocusAfterRender()

  const answer = (n: number) => {
    if (pick !== null || !card) return
    setPick(n)
    setResults((r) => [...r, n === card.answer])
    announce(verdictLine(card, n))
    focusNext('.count-card .verdict')
  }
  const next = () => {
    if (pick === null) return
    setPick(null)
    setIndex((i) => i + 1)
    window.scrollTo(0, 0)
    focusNext(index + 1 < round.length ? `.count-card ${QUESTION_HEADING_SELECTOR}` : '.summary h2')
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (shortcutBlocked(e)) return
      const k = e.key.toLowerCase()
      const o = OPTIONS.find((x) => x.key === k)
      if (o && pick === null) answer(o.n)
      else if (pick !== null && (k === 'enter' || k === 'arrowright' || k === ' ')) next()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!round.length) {
    return (
      <div className="empty">
        Not enough statements yet. “How many” cards need three plain statements from questions you answered before today, ideally
        on one topic.
      </div>
    )
  }

  if (!card) {
    const ok = results.filter(Boolean).length
    return (
      <div className="card summary">
        <h2>{ok === results.length ? 'Every count right' : ok / results.length >= 0.6 ? 'Good counting' : 'A hard format'}</h2>
        <div className="summary-score">
          <Ring value={results.length ? ok / results.length : 0} size={120} stroke={11} label="Right" className={ok / results.length >= 0.6 ? 'is-done' : ''}>
            <strong>{ok}</strong>
            <small>of {results.length}</small>
          </Ring>
          <p className="muted">
            In a “how many” question one wrong judgement makes the whole answer wrong, which is why UPSC uses it more every year.
            Guessing pays only a quarter of the time.
          </p>
        </div>
        <div className="row gap wrap">
          <button className="btn btn-big" onClick={onAgain}>
            Another round
          </button>
          <Link className="btn btn-quiet" to="/">
            Done
          </Link>
        </div>
      </div>
    )
  }

  const ok = pick === null ? null : pick === card.answer
  return (
    <>
      <div className="session-bar">
        <span className="session-title">
          <span>How many are correct?</span>
          <span className="muted">
            {index + 1} / {round.length}
          </span>
        </span>
      </div>
      <article className={'card drill-card count-card' + (ok === true ? ' flash-right' : ok === false ? ' flash-wrong' : '')}>
        <h2 className="sr-only" tabIndex={-1} {...QUESTION_HEADING}>
          Card {index + 1} of {round.length}
        </h2>
        <div className="q-meta">
          <SubjectChip id={card.cards[0].q.subject} />
          <span className="q-topic">{bank.topicName(card.cards[0].q.subject, card.cards[0].q.topic)}</span>
        </div>
        <p className="drill-lead">Consider the following statements:</p>
        <ol className="count-list">
          {card.cards.map((c) => (
            <li key={c.id} className={pick === null ? '' : c.item.truth ? 'is-true' : 'is-false'}>
              <Markdown className="drill-statement" text={c.item.text} />
              {pick !== null && (
                <div className="count-why small">
                  <strong>{c.item.truth ? 'Correct.' : 'Incorrect.'}</strong> {c.item.why.replace(/\*\*/g, '')}{' '}
                  <button className="link" onClick={() => practise([c.q], `${c.q.year} GS Q${c.q.number}`, { kind: 'practice' })}>
                    {c.q.year} Q{c.q.number}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ol>
        {pick !== null && card.cards.some((c) => !c.item.why) && <MorePending />}
        <p className="muted small">How many of the above statements are correct?</p>
        {pick === null ? (
          <div className="count-buttons">
            {OPTIONS.map((o) => (
              <button key={o.key} className="btn" onClick={() => answer(o.n)}>
                ({o.key}) {o.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="drill-reveal">
            <p className={'verdict ' + (ok ? 'verdict-good' : 'verdict-bad')}>{verdictLine(card, pick)}</p>
            <button className="btn btn-big" onClick={next}>
              Next →
            </button>
          </div>
        )}
      </article>
    </>
  )
}
