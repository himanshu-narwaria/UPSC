import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PageModal } from '../components/AnswerPanel'
import { Markdown } from '../components/Markdown'
import { QuestionBody } from '../components/QuestionBody'
import { Confetti, Flame, Ring, SubjectChip } from '../components/Visuals'
import { focusOn } from '../lib/a11y'
import { useBank } from '../lib/bank'
import { shortcutBlocked } from '../lib/keys'
import { asQuestion, itemLabel, sourceLabel, useOptionBank, type OptionQuestion } from '../lib/optionBank'
import { clearOptSession, saveOptSession, validOptSession, type OptSession } from '../lib/optionSession'
import { WHY_LABEL } from '../lib/insights'
import { lockedOptYears, optPlayable } from '../lib/optionPlan'
import { getOptProgress, loadOptProgress, optActions, summarizeOpt, useOptProgress } from '../lib/optionStore'
import { useProgress } from '../lib/store'
import { dayNumber, dayToDate } from '../lib/srs'
import { CONFIDENCE_LABEL } from '../lib/stats'
import { subjectStyle } from '../lib/subjects'
import type { Choice, Confidence, WhyWrong } from '../types'

const LEVELS: Confidence[] = ['sure', 'fair', 'guess']

export default function OptionPractice() {
  const loaded = useOptionBank()
  const bank = useBank()
  const main = useProgress()
  // years whose GS paper is still kept for a mock: their questions are not shown (see optionPlan.ts)
  const locked = useMemo(() => lockedOptYears(bank, main), [bank, main])
  useEffect(() => {
    void loadOptProgress()
  }, [])
  if (loaded instanceof Error) {
    return (
      <div className="page">
        <h1>From the options</h1>
        <p className="status-note status-unverified">{loaded.message}</p>
        <Link className="btn" to="/options">
          Back
        </Link>
      </div>
    )
  }
  if (!loaded) return <p className="boot">Loading the practice questions…</p>
  return <Runner byId={loaded.byId} locked={locked} />
}

function Runner({ byId, locked }: { byId: Map<string, OptionQuestion>; locked: Set<number> }) {
  const navigate = useNavigate()
  const progress = useOptProgress()
  // a saved set, or a link, cannot bring in questions of a locked year (only ones answered before the lock)
  const [session, setSession] = useState<OptSession | null>(() => {
    const answered = summarizeOpt(getOptProgress())
    return validOptSession((id) => byId.has(id) && optPlayable(id, locked, answered))
  })
  const [selected, setSelected] = useState<Choice | null>(null)
  const [peeked, setPeeked] = useState(false)
  const [optionsShown, setOptionsShown] = useState(false)
  const [flash, setFlash] = useState<'' | 'right' | 'wrong'>('')

  const update = useCallback((s: OptSession) => {
    saveOptSession(s)
    setSession(s)
  }, [])

  const oq = session ? byId.get(session.ids[session.index]) : undefined
  const q = useMemo(() => (oq ? asQuestion(oq) : undefined), [oq])
  const done = session && oq ? session.answered[oq.id] : undefined
  const revealed = !!done || peeked
  const recall = !!progress.settings.recall
  const hideOptions = recall && !revealed && !optionsShown

  useEffect(() => {
    setSelected(null)
    setPeeked(false)
    setOptionsShown(false)
    setFlash('')
    window.scrollTo(0, 0)
  }, [oq?.id])

  const go = useCallback(
    (delta: number) => {
      if (!session) return
      const index = session.index + delta
      if (index < 0) return
      const skipped = session.skipped ?? []
      if (delta > 0 && oq && !revealed && !skipped.includes(oq.id)) {
        optActions.skip(oq.id)
        update({ ...session, index: Math.min(index, session.ids.length), skipped: [...skipped, oq.id] })
        return
      }
      update({ ...session, index: Math.min(index, session.ids.length) })
    },
    [session, update, oq, revealed],
  )

  const commit = useCallback(
    (confidence: Confidence) => {
      if (!session || !oq || !selected || revealed) return
      const correct = selected === oq.answer
      optActions.answer(oq.id, selected, correct, confidence)
      setFlash(correct ? 'right' : 'wrong')
      update({ ...session, answered: { ...session.answered, [oq.id]: { choice: selected, confidence } } })
      requestAnimationFrame(() => {
        const v = document.querySelector('.answer-panel .verdict')
        if (!v) return
        const r = v.getBoundingClientRect()
        const room = window.innerHeight - 90
        if (r.bottom > room) window.scrollBy({ top: r.bottom - room + 40, behavior: 'smooth' })
      })
    },
    [session, oq, selected, revealed, update],
  )

  // the set ends without a change of screen: move focus to the result's heading, or it is left on nothing
  const ended = !!session && session.ids.length > 0 && !oq
  useEffect(() => {
    if (ended) focusOn('main h1')
  }, [ended])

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

  if (!session || !session.ids.length) {
    return (
      <div className="page">
        <div className="empty">
          <h1>No set is open</h1>
          <p>Pick a paper in From the options. A year opens once you have sat that GS paper as a mock.</p>
          <Link className="btn" to="/options">
            From the options
          </Link>
        </div>
      </div>
    )
  }

  const total = session.ids.length
  const isRight = (id: string, c: Choice | null) => !!c && byId.get(id)?.answer === c

  if (!oq || !q) {
    const answered = Object.entries(session.answered).filter(([, a]) => a.choice)
    const right = answered.filter(([id, a]) => isRight(id, a.choice)).length
    const wrongIds = answered.filter(([id, a]) => !isRight(id, a.choice)).map(([id]) => id)
    const share = answered.length ? right / answered.length : 0
    const finish = () => {
      const back = session.back
      clearOptSession()
      navigate(back)
    }
    return (
      <div className="page page-narrow">
        <div className="card summary">
          {share >= 0.7 && answered.length >= 5 && <Confetti />}
          <p className="eyebrow">{session.title}</p>
          <h1>{answered.length < 3 ? 'Set closed early' : share >= 0.8 ? 'Excellent set' : share >= 0.6 ? 'Solid set' : 'Good effort'}</h1>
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
            </ul>
          </div>
          <p className="muted small">These answers are kept in From the options only, not in your UPSC progress.</p>
          <div className="row gap wrap">
            <button className="btn btn-big" onClick={finish}>
              Done
            </button>
            {wrongIds.length > 0 && (
              <button
                className="btn btn-quiet"
                onClick={() => update({ title: `${session.title} · second try`, ids: wrongIds, index: 0, answered: {}, back: session.back })}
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

  const shownChoice = done ? done.choice : null
  const bookmarked = progress.q[oq.id]?.bookmarked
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
    <div className="page practice options-practice" style={subjectStyle(oq.subject)}>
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
        {run >= 2 && (
          <span className="run-pill" key={run}>
            <Flame /> {run}
            <span className="wide-only"> in a row</span>
          </span>
        )}
        <button
          className={'btn btn-quiet btn-small' + (recall ? ' is-on' : '')}
          aria-pressed={recall}
          title="Hide the options until you have thought of the answer"
          onClick={() => optActions.setRecall(!recall)}
        >
          Recall<span className="wide-only"> {recall ? 'on' : 'off'}</span>
        </button>
        <button
          className={'btn btn-quiet btn-small' + (bookmarked ? ' is-on' : '')}
          onClick={() => optActions.toggleBookmark(oq.id)}
          aria-pressed={!!bookmarked}
          aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark'}
        >
          {bookmarked ? '★' : '☆'}
        </button>
      </header>
      <div className="progress-track" aria-hidden>
        <div style={{ width: `${(Math.max(answeredCount, session.index + (revealed ? 1 : 0)) / total) * 100}%` }} />
      </div>

      <div className="q-layout">
        <article className={'card q-card options-card' + (flash ? ' flash-' + flash : '')}>
          <div className="q-meta">
            <span className="options-badge">Practice question · not UPSC</span>
            <SubjectChip id={oq.subject} />
            <span className="q-topic">
              From {itemLabel(oq)} of {sourceLabel(oq.sourceQid)}
            </span>
          </div>
          <QuestionBody
            q={q}
            selected={revealed ? shownChoice : selected}
            revealed={revealed}
            hideOptions={hideOptions}
            onShowOptions={() => setOptionsShown(true)}
            onSelect={revealed ? undefined : setSelected}
            heading={`Question ${session.index + 1} of ${total}`}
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

          {revealed && <OptionAnswer key={oq.id} oq={oq} choice={shownChoice} sourceHidden={locked.has(oq.year)} />}
        </article>
      </div>

      <footer className={'pager' + (revealed ? ' is-sticky' : '')}>
        <button className="btn btn-quiet" disabled={session.index === 0} onClick={() => go(-1)}>
          ← Previous
        </button>
        <span className="muted small keys-hint">A–D pick · 1–3 lock · ← → move</span>
        <button className={'btn' + (revealed ? '' : ' btn-quiet')} onClick={() => go(1)}>
          {session.index + 1 === total ? 'Finish' : revealed ? 'Next →' : 'Skip →'}
        </button>
      </footer>
    </div>
  )
}

function OptionAnswer({ oq, choice, sourceHidden }: { oq: OptionQuestion; choice: Choice | null; sourceHidden: boolean }) {
  const bank = useBank()
  const [scan, setScan] = useState(false)
  const source = bank.byId.get(oq.sourceQid)
  const verdict = !choice
    ? { cls: 'neutral', text: `Answer: (${oq.answer})` }
    : choice === oq.answer
      ? { cls: 'good', text: 'Correct' }
      : { cls: 'bad', text: `Wrong. The answer is (${oq.answer})` }
  const links = oq.facts.filter((f) => /https?:\/\//.test(f.basis))
  const progress = useOptProgress()
  const qs = progress.q[oq.id]
  const [panel, setPanel] = useState<'' | 'note' | 'flag'>('')
  const [note, setNote] = useState(qs?.note ?? '')
  const [flag, setFlag] = useState(qs?.flag?.text ?? '')
  let why: WhyWrong | undefined
  for (let i = progress.attempts.length - 1; i >= 0; i--) {
    const a = progress.attempts[i]
    if (a.qid === oq.id && a.correct === false) {
      why = a.why
      break
    }
  }
  let revisionLine = ''
  if (qs?.srs) {
    const days = qs.srs.due - dayNumber()
    revisionLine =
      days <= 0
        ? 'Due for revision today, in From the options.'
        : `Comes back for revision ${days === 1 ? 'tomorrow' : 'on ' + dayToDate(qs.srs.due).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, in From the options.`
  }
  return (
    <div className="answer-panel">
      <div className={'verdict verdict-' + verdict.cls}>
        {verdict.text}
      </div>
      {verdict.cls === 'bad' && (
        <div className="why-chips" role="group" aria-label="Why did you miss it?">
          <span className="muted small">Why did you miss it?</span>
          {(['unknown', 'confused', 'misread', 'overthought'] as WhyWrong[]).map((w) => (
            <button
              key={w}
              type="button"
              className={'chip chip-soft' + (why === w ? ' is-on' : '')}
              aria-pressed={why === w}
              onClick={() => optActions.tagMistake(oq.id, why === w ? null : w)}
            >
              {WHY_LABEL[w]}
            </button>
          ))}
        </div>
      )}
      {revisionLine && <p className="muted small">{revisionLine}</p>}
      <section className="explanation">
        <h3>
          Explanation <span className="tag">AI-written study note</span>
        </h3>
        <Markdown text={oq.explanation} />
      </section>
      {oq.asOf && <p className="muted small">Facts that change over time are as of {oq.asOf}.</p>}
      {oq.facts.length > 0 && (
        <details className="sources">
          <summary>Sources for the facts ({oq.facts.length})</summary>
          <ul>
            {oq.facts.map((f, i) => (
              <li key={i}>
                {f.claim} <span className="muted">— <SourceText text={f.basis} /></span>
              </li>
            ))}
          </ul>
          {links.length > 0 && <p className="muted small">Links open in your browser and need the internet.</p>}
        </details>
      )}
      {source && sourceHidden && (
        <p className="muted small source-hidden">
          The UPSC question it comes from ({sourceLabel(oq.sourceQid)}) stays hidden until you have sat the {oq.year} GS paper as a mock.
        </p>
      )}
      {source && !sourceHidden && (
        <details className="source-q">
          <summary>
            The UPSC question it comes from: <strong>{sourceLabel(oq.sourceQid)}</strong>, {itemLabel(oq)}
            {oq.alsoIn?.length ? <span className="muted"> · also printed in {oq.alsoIn.map(sourceLabel).join(', ')}</span> : null}
          </summary>
          <Markdown className="q-stem" text={source.stem} />
          <ol className="source-options">
            {(['a', 'b', 'c', 'd'] as Choice[]).map((c) => (
              <li key={c} className={c === source.answer ? 'is-key' : ''}>
                <span className="option-key">{c}</span> <Markdown inline text={source.options[c]} />
                {c === source.answer && <span className="option-tag">UPSC answer</span>}
              </li>
            ))}
          </ol>
          <button className="btn btn-quiet btn-small" onClick={() => setScan(true)}>
            View original page
          </button>
        </details>
      )}
      <div className="tools">
        <div className="row gap wrap">
          <button className={'btn btn-quiet' + (qs?.note ? ' is-on' : '')} onClick={() => setPanel(panel === 'note' ? '' : 'note')}>
            {qs?.note ? 'Edit note' : 'Add note'}
          </button>
          <button className={'btn btn-quiet' + (qs?.flag ? ' is-warn' : '')} onClick={() => setPanel(panel === 'flag' ? '' : 'flag')}>
            {qs?.flag ? 'Flagged' : 'Report an error'}
          </button>
        </div>
        {qs?.note && panel !== 'note' && <p className="note-preview">{qs.note}</p>}
        {panel === 'note' && (
          <div className="tool-panel">
            <label htmlFor="opt-note">My note on this question</label>
            <textarea id="opt-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
            <div className="row gap">
              <button
                className="btn"
                onClick={() => {
                  optActions.setNote(oq.id, note)
                  setPanel('')
                }}
              >
                Save note
              </button>
              <button className="btn btn-quiet" onClick={() => setPanel('')}>
                Cancel
              </button>
            </div>
          </div>
        )}
        {panel === 'flag' && (
          <div className="tool-panel">
            <label htmlFor="opt-flag">What looks wrong? (a fact, the answer, a source, or the wording)</label>
            <textarea id="opt-flag" rows={2} value={flag} onChange={(e) => setFlag(e.target.value)} autoFocus />
            <div className="row gap">
              <button
                className="btn"
                onClick={() => {
                  optActions.setFlag(oq.id, flag.trim() || 'Flagged')
                  setPanel('')
                }}
              >
                Save flag
              </button>
              {qs?.flag && (
                <button
                  className="btn btn-quiet"
                  onClick={() => {
                    optActions.setFlag(oq.id, null)
                    setFlag('')
                    setPanel('')
                  }}
                >
                  Remove flag
                </button>
              )}
            </div>
            <p className="muted small">
              These questions are AI-written, so a flag is useful. Flags are saved on this device; export them from the
              Me tab to get them fixed.
            </p>
          </div>
        )}
      </div>
      {scan && source && <PageModal q={source} onClose={() => setScan(false)} />}
    </div>
  )
}

/** A source line with any URL shown as a link. */
function SourceText({ text }: { text: string }) {
  // a closing bracket or full stop right after a link belongs to the sentence, unless the link has an opening bracket
  const parts: string[] = []
  for (const piece of text.split(/(https?:\/\/[^\s]+)/g)) {
    if (!/^https?:\/\//.test(piece)) {
      parts.push(piece)
      continue
    }
    let url = piece.replace(/[.,;]+$/, '')
    while (url.endsWith(')') && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0)) url = url.slice(0, -1).replace(/[.,;]+$/, '')
    parts.push(url, piece.slice(url.length))
  }
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noreferrer">
            {p.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48)}
            {p.length > 56 ? '…' : ''}
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  )
}
