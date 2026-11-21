import { shortcutBlocked } from '../lib/keys'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { PassageBlock, QuestionBody } from '../components/QuestionBody'
import { useBank } from '../lib/bank'
import { mockQuestions, mockTitle } from '../lib/sections'
import { CONFIDENCE_LABEL } from '../lib/stats'
import { actions, useProgress } from '../lib/store'
import { CHOICES, type Choice, type Confidence, type MockSession } from '../types'
import { StatementJudge } from '../components/StatementJudge'
import { Modal } from '../components/Modal'
import { possibleOptions } from '../lib/statements'

const LEVELS: Confidence[] = ['sure', 'fair', 'guess']

function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

function useTimeLeft(mock: MockSession | undefined): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [])
  return mock ? mock.startedAt + mock.durationMs - now : 0
}

export default function MockRun() {
  const { id = '' } = useParams()
  const bank = useBank()
  const progress = useProgress()
  const navigate = useNavigate()
  const mock = progress.mocks.find((m) => m.id === id)
  const questions = mock ? mockQuestions(bank, mock) : []
  const left = useTimeLeft(mock)
  const [confirm, setConfirm] = useState(false)
  const [palette, setPalette] = useState(false)

  // time on each question: the clock for the question on screen is added when you leave it
  const visit = useRef<{ qid: string; at: number } | null>(null)
  const flushTime = useCallback(() => {
    const v = visit.current
    if (!v) return
    visit.current = null
    // a single visit longer than 20 minutes is the tab left open, not time on the question
    const ms = Math.min(Date.now() - v.at, 20 * 60_000)
    if (ms < 500) return
    actions.updateMock(id, (m) => ({ ...m, timeOn: { ...(m.timeOn ?? {}), [v.qid]: (m.timeOn?.[v.qid] ?? 0) + ms } }))
  }, [id])

  const submit = useCallback(() => {
    flushTime()
    actions.submitMock(id, questions)
    navigate(`/mock/${id}/result`, { replace: true })
  }, [id, questions, navigate, flushTime])

  const live = !!mock && !mock.submittedAt
  useEffect(() => {
    if (live && left <= 0) submit()
  }, [live, left, submit])

  const cursor = mock ? Math.min(mock.cursor, questions.length - 1) : 0
  const q = questions[cursor]

  useEffect(() => {
    if (!q || !live) return
    visit.current = { qid: q.id, at: Date.now() }
    const onHide = () => document.visibilityState === 'hidden' && flushTime()
    const onShow = () => {
      if (document.visibilityState === 'visible' && !visit.current) visit.current = { qid: q.id, at: Date.now() }
    }
    document.addEventListener('visibilitychange', onHide)
    document.addEventListener('visibilitychange', onShow)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      document.removeEventListener('visibilitychange', onShow)
      flushTime()
    }
  }, [q?.id, live, flushTime])

  const goto = useCallback(
    (i: number) => {
      if (i < 0 || i >= questions.length) return
      actions.updateMock(id, (m) => ({ ...m, cursor: i }))
      setPalette(false)
      window.scrollTo(0, 0)
    },
    [id, questions.length],
  )

  const choose = useCallback(
    (c: Choice | null) => {
      if (!q) return
      actions.updateMock(id, (m) => {
        const answers = { ...m.answers }
        const confidence = { ...m.confidence }
        if (c === null || answers[q.id] === c) {
          delete answers[q.id]
          delete confidence[q.id]
        } else answers[q.id] = c
        return { ...m, answers, confidence }
      })
    },
    [id, q],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (confirm || palette || shortcutBlocked(e)) return
      const k = e.key.toLowerCase()
      if ('abcd'.includes(k) && k.length === 1) choose(k as Choice)
      else if (k === 'arrowright' || k === 'enter') goto(cursor + 1)
      else if (k === 'arrowleft') goto(cursor - 1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirm, palette, choose, goto, cursor])

  if (!mock) return <Navigate to="/mock" replace />
  if (mock.submittedAt) return <Navigate to={`/mock/${id}/result`} replace />
  if (!q) return <Navigate to="/mock" replace />

  const isTest = !!mock.section
  // a timed test numbers its questions 1, 2, 3...; a full paper keeps the paper's numbers
  const numberOf = (x: (typeof questions)[number], i: number) => (isTest ? i + 1 : x.number)
  const answered = Object.keys(mock.answers).length
  const marked = Object.values(mock.review).filter(Boolean).length
  const chosen = mock.answers[q.id] ?? null
  const qMarks = mock.marks?.[q.id] ?? {}
  const optionsLeft = q.statements ? possibleOptions(q.statements, qMarks) : CHOICES
  const low = left < 10 * 60 * 1000

  const setConfidence = (c: Confidence) =>
    actions.updateMock(id, (m) => {
      const confidence = { ...m.confidence }
      if (confidence[q.id] === c) delete confidence[q.id]
      else confidence[q.id] = c
      return { ...m, confidence }
    })

  const paletteGrid = (
    <div className="palette-grid">
      {questions.map((x, i) => {
        const cls = [
          'pal',
          i === cursor ? 'is-current' : '',
          mock.answers[x.id] ? 'is-answered' : '',
          mock.review[x.id] ? 'is-marked' : '',
        ].join(' ')
        return (
          <button key={x.id} className={cls} onClick={() => goto(i)} aria-label={`Question ${numberOf(x, i)}`}>
            {numberOf(x, i)}
          </button>
        )
      })}
    </div>
  )

  return (
    <div className="page mock-run">
      <header className="session-bar mock-bar">
        <div className="session-title">
          <span className="truncate">{mockTitle(bank, mock)}</span>
          <span className="muted">
            {answered} / {questions.length} answered
          </span>
        </div>
        <div className={'timer' + (low ? ' is-low' : '')} role="timer" aria-live="off">
          {clock(left)}
        </div>
        <button className="btn btn-small" onClick={() => setConfirm(true)}>
          Submit
        </button>
      </header>

      <div className="mock-layout">
        <div>
          {q.passageId && <PassageBlock id={q.passageId} />}
          <article className="card q-card">
            <div className="q-meta">
              <span className="q-meta-strong">
                Question {numberOf(q, cursor)}
                {isTest && <span className="muted"> · {q.year} paper</span>}
              </span>
              {mock.review[q.id] && <span className="tag tag-warn">Marked for review</span>}
            </div>
            <QuestionBody
              q={q}
              selected={chosen}
              onSelect={choose}
              ruledOut={new Set(CHOICES.filter((c) => !optionsLeft.includes(c)))}
              between={
                q.statements && (
                  <StatementJudge
                    q={q}
                    marks={qMarks}
                    left={optionsLeft}
                    revealed={false}
                    onMark={(label, m) =>
                      actions.updateMock(id, (ms) => {
                        const one = { ...(ms.marks?.[q.id] ?? {}) }
                        if (m) one[label] = m
                        else delete one[label]
                        return { ...ms, marks: { ...(ms.marks ?? {}), [q.id]: one } }
                      })
                    }
                  />
                )
              }
            />

            <div className="mock-controls">
              <div className="row gap wrap">
                <button
                  className={'btn btn-quiet btn-small' + (mock.review[q.id] ? ' is-warn' : '')}
                  onClick={() => actions.updateMock(id, (m) => ({ ...m, review: { ...m.review, [q.id]: !m.review[q.id] } }))}
                >
                  {mock.review[q.id] ? 'Unmark review' : 'Mark for review'}
                </button>
                <button className="btn btn-quiet btn-small" disabled={!chosen} onClick={() => choose(null)}>
                  Clear answer
                </button>
              </div>
              {chosen && (
                <div className="row gap wrap conf-inline">
                  <span className="muted small">How sure? (optional)</span>
                  {LEVELS.map((l) => (
                    <button
                      key={l}
                      className={'chip' + (mock.confidence[q.id] === l ? ' is-on' : '')}
                      aria-pressed={mock.confidence[q.id] === l}
                      onClick={() => setConfidence(l)}
                    >
                      {CONFIDENCE_LABEL[l]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </article>

          <footer className="pager">
            <button className="btn btn-quiet" disabled={cursor === 0} onClick={() => goto(cursor - 1)}>
              ← Previous
            </button>
            <button className="btn btn-quiet palette-toggle" onClick={() => setPalette(true)}>
              All questions
            </button>
            <button className="btn" disabled={cursor === questions.length - 1} onClick={() => goto(cursor + 1)}>
              Next →
            </button>
          </footer>
        </div>

        <aside className="palette card" aria-label="Question palette">
          <div className="palette-legend">
            <span><i className="pal is-answered" /> Answered</span>
            <span><i className="pal is-marked" /> Review</span>
            <span><i className="pal" /> Blank</span>
          </div>
          {paletteGrid}
        </aside>
      </div>

      {palette && (
        <Modal label="All questions" onClose={() => setPalette(false)}>
          <div className="modal">
            <header className="modal-head">
              <span>
                {answered} answered · {marked} marked · {questions.length - answered} blank
              </span>
              <button className="btn btn-quiet" onClick={() => setPalette(false)}>
                Close
              </button>
            </header>
            <div className="modal-scroll pad">{paletteGrid}</div>
          </div>
        </Modal>
      )}

      {confirm && (
        <Modal label="Submit mock" onClose={() => setConfirm(false)}>
          <div className="modal modal-small">
            <div className="pad">
              <h2>{isTest ? 'Submit this test?' : 'Submit this paper?'}</h2>
              <p>
                {answered} answered, {questions.length - answered} blank{marked ? `, ${marked} marked for review` : ''}.{' '}
                {clock(left)} left. You cannot change answers after submitting.
              </p>
              <div className="row gap">
                <button className="btn" onClick={submit}>
                  Submit and see score
                </button>
                <button className="btn btn-quiet" onClick={() => setConfirm(false)}>
                  Keep going
                </button>
              </div>
              <p className="small muted">
                <Link
                  to="/mock"
                  onClick={(e) => {
                    if (window.confirm(`Abandon this ${isTest ? 'test' : 'mock'}? Its answers will be deleted and nothing is scored.`)) actions.deleteMock(id)
                    else e.preventDefault()
                  }}
                >
                  Abandon without scoring
                </Link>
              </p>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
