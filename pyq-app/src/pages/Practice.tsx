import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnswerPanel } from '../components/AnswerPanel'
import { PassageBlock, QuestionBody, QuestionMeta } from '../components/QuestionBody'
import { Confetti, Flame, Ring } from '../components/Visuals'
import { focusOn } from '../lib/a11y'
import { useBank } from '../lib/bank'
import { shortcutBlocked } from '../lib/keys'
import { judge } from '../lib/scoring'
import { possibleOptions } from '../lib/statements'
import { StatementJudge } from '../components/StatementJudge'
import { clearSession, saveSession, validSession, type Session } from '../lib/session'
import { CONFIDENCE_LABEL } from '../lib/stats'
import { actions, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import { usePractice } from '../lib/usePractice'
import { CHOICES, type Choice, type Confidence, type Mark } from '../types'

const LEVELS: Confidence[] = ['sure', 'fair', 'guess']

export default function Practice() {
  const bank = useBank()
  const navigate = useNavigate()
  const progress = useProgress()
  const practise = usePractice()
  const [session, setSession] = useState<Session | null>(() => validSession((id) => bank.byId.has(id)))
  const [selected, setSelected] = useState<Choice | null>(null)
  const [peeked, setPeeked] = useState(false)
  const [optionsShown, setOptionsShown] = useState(false)
  const [flash, setFlash] = useState<'' | 'right' | 'wrong'>('')
  const [marks, setMarks] = useState<Record<string, Mark>>({})
  // how long this question took, for the Quick solve's time target (shown, not saved)
  const shownAt = useRef(Date.now())
  const [took, setTook] = useState<Record<string, number>>({})

  const update = useCallback((s: Session) => {
    saveSession(s)
    setSession(s)
  }, [])

  const q = session ? bank.byId.get(session.ids[session.index]) : undefined
  const done = session && q ? session.answered[q.id] : undefined
  const readOnly = session?.kind === 'review'
  const revealed = !!done || peeked || readOnly
  // a question you are revising asks you to recall the answer before it shows the options: seeing the
  // same four options again mostly tests whether you remember which letter it was
  const revising = !!q && !!progress.q[q.id]?.srs && progress.settings?.recallRevision !== false
  const recall = (!!progress.settings?.recall || revising) && !readOnly
  const hideOptions = recall && !revealed && !optionsShown

  useEffect(() => {
    setSelected(null)
    setMarks({})
    setPeeked(false)
    setOptionsShown(false)
    setFlash('')
    shownAt.current = Date.now()
    window.scrollTo(0, 0)
  }, [q?.id])

  const go = useCallback(
    (delta: number) => {
      if (!session) return
      const index = session.index + delta
      if (index < 0) return
      // moving on without answering is a decision too: count it once per question per set. The set
      // remembers it, so a reload or leaving and continuing the set does not count it again.
      const skipped = session.skipped ?? []
      if (delta > 0 && q && !revealed && !skipped.includes(q.id)) {
        actions.skip(q, session.kind === 'revision' ? 'revision' : 'practice')
        update({ ...session, index: Math.min(index, session.ids.length), skipped: [...skipped, q.id] })
        return
      }
      update({ ...session, index: Math.min(index, session.ids.length) })
    },
    [session, update, q, revealed],
  )

  const commit = useCallback(
    (confidence: Confidence) => {
      if (!session || !q || !selected || revealed) return
      const original = session.twins?.[q.id] ? bank.byId.get(session.twins[q.id]) : undefined
      if (original) actions.answerTwin(q, original, selected, confidence, marks)
      else actions.answer(q, selected, confidence, session.kind === 'revision' ? 'revision' : 'practice', marks)
      const result = judge(q, selected)
      const secs = Math.round((Date.now() - shownAt.current) / 1000)
      setTook((t) => ({ ...t, [q.id]: secs }))
      setFlash(result === true ? 'right' : result === false ? 'wrong' : '')
      update({ ...session, answered: { ...session.answered, [q.id]: { choice: selected, confidence, marks } } })
      // on a phone the verdict lands below the screen: bring it into view, above the Next bar
      requestAnimationFrame(() => {
        const v = document.querySelector('.answer-panel .verdict')
        if (!v) return
        const r = v.getBoundingClientRect()
        const room = window.innerHeight - 90
        if (r.bottom > room) window.scrollBy({ top: r.bottom - room + 40, behavior: 'smooth' })
      })
    },
    [session, q, selected, revealed, update, marks, bank],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (shortcutBlocked(e)) return
      const k = e.key.toLowerCase()
      if (hideOptions && (k === ' ' || k === 'enter')) setOptionsShown(true)
      else if (!revealed && !hideOptions && 'abcd'.includes(k) && k.length === 1) setSelected(k as Choice)
      else if (!revealed && selected && ['1', '2', '3'].includes(k)) commit(LEVELS[Number(k) - 1])
      else if (k === 'arrowright' || (k === 'enter' && revealed)) go(1)
      else if (k === 'arrowleft') go(-1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [revealed, selected, hideOptions, commit, go])

  // the set ends without a change of screen: move focus to the result's heading, or it is left on nothing
  const ended = !!session && session.ids.length > 0 && !q
  useEffect(() => {
    if (ended) focusOn('main h1')
  }, [ended])

  if (!session || !session.ids.length) {
    return (
      <div className="page">
        <div className="empty">
          <h1>No practice set is open</h1>
          <p>Start today's set, or pick a subject.</p>
          <div className="row gap center">
            <Link className="btn" to="/">
              Go to Today
            </Link>
            <Link className="btn btn-quiet" to="/bank">
              Question bank
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const total = session.ids.length
  const isRight = (id: string, c: Choice | null) => judge(bank.byId.get(id)!, c) === true

  // ---------- end-of-set summary ----------
  if (!q) {
    const answered = Object.entries(session.answered).filter(([, a]) => a.choice)
    const right = answered.filter(([id, a]) => isRight(id, a.choice)).length
    const wrongIds = answered.filter(([id, a]) => judge(bank.byId.get(id)!, a.choice) === false).map(([id]) => id)
    const guessedRight = answered.filter(([id, a]) => a.confidence === 'guess' && isRight(id, a.choice)).length
    const share = answered.length ? right / answered.length : 0
    const headline = answered.length < 3
      ? 'Set closed early'
      : share >= 0.8
        ? 'Excellent set'
        : share >= 0.6
          ? 'Solid set'
          : share >= 0.4
            ? 'Good effort'
            : 'Tough set, and that is useful'
    const finish = () => {
      const back = session.back
      clearSession()
      navigate(back)
    }
    return (
      <div className="page page-narrow">
        <div className="card summary">
          {session.kind !== 'review' && share >= 0.7 && answered.length >= 5 && <Confetti />}
          <p className="eyebrow">{session.title}</p>
          <h1>{headline}</h1>
          <div className="summary-score">
            <Ring value={share} size={132} stroke={12} label="Correct" className={share >= 0.6 ? 'is-done' : ''}>
              <strong>{right}</strong>
              <small>of {answered.length}</small>
            </Ring>
            <ul className="summary-facts">
              <li>
                <strong>{right}</strong> right
              </li>
              <li>
                <strong>{wrongIds.length}</strong> wrong
              </li>
              {total - answered.length > 0 && (
                <li>
                  <strong>{total - answered.length}</strong> skipped
                </li>
              )}
              {guessedRight > 0 && (
                <li>
                  <strong>{guessedRight}</strong> lucky guess{guessedRight > 1 ? 'es' : ''}
                </li>
              )}
            </ul>
          </div>
          {session.kind !== 'review' && wrongIds.length + guessedRight > 0 && (
            <p className="muted">
              {wrongIds.length + guessedRight} question{wrongIds.length + guessedRight > 1 ? 's are' : ' is'} now in your
              revision queue, due from tomorrow. New mistakes come first in your daily set.
            </p>
          )}
          <div className="row gap wrap">
            <button className="btn btn-big" onClick={finish}>
              Done
            </button>
            {wrongIds.length > 0 && session.kind !== 'review' && (
              <button
                className="btn btn-quiet"
                onClick={() =>
                  practise(
                    wrongIds.map((id) => bank.byId.get(id)!),
                    `${session.title} · second try`,
                    { back: session.back },
                  )
                }
              >
                Retry the {wrongIds.length} wrong now
              </button>
            )}
            <button className="btn btn-quiet" onClick={() => update({ ...session, index: 0 })}>
              Look through the set
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ---------- one question ----------
  const shownChoice = done ? done.choice : null
  const left = q.statements ? possibleOptions(q.statements, marks) : CHOICES
  const ruledOut = new Set(CHOICES.filter((c) => !left.includes(c)))
  const bookmarked = progress.q[q.id]?.bookmarked

  // correct answers in a row, ending at the latest answered question
  let run = 0
  for (let i = session.index; i >= 0; i--) {
    const a = session.answered[session.ids[i]]
    if (!a) {
      if (i === session.index) continue
      break
    }
    if (!isRight(session.ids[i], a.choice)) break
    run++
  }
  const answeredCount = Object.keys(session.answered).length

  return (
    <div className="page practice" style={subjectStyle(q.subject)}>
      <header className="session-bar">
        <Link to={session.back} className="btn btn-quiet btn-small">
          Exit
        </Link>
        <div className="session-title">
          <h1 className="truncate">{session.title}</h1>
          <span className="muted">
            {session.index + 1} / {total}
          </span>
        </div>
        {run >= 2 && !readOnly && (
          <span className="run-pill" key={run}>
            <Flame /> {run}
            <span className="wide-only"> in a row</span>
          </span>
        )}
        {!readOnly && (
          <button
            className={'btn btn-quiet btn-small' + (recall ? ' is-on' : '')}
            aria-pressed={recall}
            title="Hide the options until you have thought of the answer"
            onClick={() => actions.setSettings({ recall: !progress.settings?.recall })}
          >
            Recall mode<span className="wide-only"> {recall ? 'on' : 'off'}</span>
          </button>
        )}
        <button
          className={'btn btn-quiet btn-small' + (bookmarked ? ' is-on' : '')}
          onClick={() => actions.toggleBookmark(q.id)}
          aria-pressed={!!bookmarked}
          aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark'}
        >
          {bookmarked ? '★' : '☆'}
          <span className="wide-only" aria-hidden>
            {bookmarked ? ' Bookmarked' : ' Bookmark'}
          </span>
        </button>
      </header>
      <div className="progress-track" aria-hidden>
        <div style={{ width: `${(Math.max(answeredCount, session.index + (revealed ? 1 : 0)) / total) * 100}%` }} />
      </div>

      <div className={'q-layout' + (q.passageId ? ' has-passage' : '')}>
        {q.passageId && <PassageBlock id={q.passageId} />}
        <article className={'card q-card' + (flash ? ' flash-' + flash : '')}>
          <QuestionMeta q={q} />
          {session.twins?.[q.id] && (
            <p className="twin-note">
              Fresh problem of the same type, in place of{' '}
              {(() => {
                const o = bank.byId.get(session.twins![q.id])
                return o ? `${o.year} CSAT Q${o.number}` : 'a question'
              })()}{' '}
              that is due for revision. Solving this one counts for it.
            </p>
          )}
          <QuestionBody
            q={q}
            selected={revealed ? shownChoice : selected}
            revealed={revealed}
            hideOptions={hideOptions}
            onShowOptions={() => setOptionsShown(true)}
            onSelect={revealed ? undefined : setSelected}
            ruledOut={ruledOut}
            heading={`Question ${session.index + 1} of ${total}`}
            between={
              q.statements && (
                <StatementJudge
                  q={q}
                  marks={revealed ? (done?.marks ?? marks) : marks}
                  onMark={(label, m) =>
                    setMarks((cur) => {
                      const next = { ...cur }
                      if (m) next[label] = m
                      else delete next[label]
                      return next
                    })
                  }
                  left={left}
                  revealed={revealed}
                />
              )
            }
          />

          {!revealed && !hideOptions && (
            <div className={'commit' + (selected ? ' is-ready' : '')}>
              {selected ? (
                <>
                  <p className="commit-label">How sure are you? This locks your answer.</p>
                  <div className="commit-buttons">
                    {LEVELS.map((l, i) => (
                      <button key={l} className={'btn conf conf-' + l} onClick={() => commit(l)}>
                        {CONFIDENCE_LABEL[l]}
                        <kbd>{i + 1}</kbd>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <p className="commit-idle">
                  <span>Pick an option.</span>
                  <button className="link peek-link" onClick={() => setPeeked(true)}>
                    Just show the answer
                  </button>
                </p>
              )}
            </div>
          )}

          {revealed && <AnswerPanel q={q} choice={shownChoice} took={took[q.id]} />}
          {readOnly && !done && <p className="muted small">You left this one blank in the mock.</p>}
        </article>
      </div>

      {/* once answered, Next stays at the bottom of the screen instead of a long scroll below the explanation */}
      <footer className={'pager' + (revealed ? ' is-sticky' : '')}>
        <button className="btn btn-quiet" disabled={session.index === 0} onClick={() => go(-1)}>
          ← Previous
        </button>
        <span className="muted small keys-hint">{progress.settings?.shortcuts === false ? '← → move' : 'A–D pick · 1–3 lock · ← → move'}</span>
        <button className={'btn' + (revealed ? '' : ' btn-quiet')} onClick={() => go(1)}>
          {session.index + 1 === total ? 'Finish' : revealed ? 'Next →' : 'Skip →'}
        </button>
      </footer>
    </div>
  )
}
