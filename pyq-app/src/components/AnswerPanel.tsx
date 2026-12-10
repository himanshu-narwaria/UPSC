import { useEffect, useState } from 'react'
import { pageImageUrl, useBank } from '../lib/bank'
import { isAccepted } from '../lib/scoring'
import { dayNumber, dayToDate } from '../lib/srs'
import { actions, useProgress } from '../lib/store'
import { Modal } from './Modal'
import type { AnswerStatus, Choice, Question, WhyWrong } from '../types'
import { WHY_LABEL } from '../lib/insights'
import { ConceptNote } from './Concepts'
import { Markdown } from './Markdown'
import { MorePending } from './MorePending'
import { QuickSolveCard } from './QuickSolve'

const STATUS_TEXT: Partial<Record<AnswerStatus, { label: string; detail: string }>> = {
  provisional: {
    label: 'UPSC provisional key',
    detail: 'UPSC’s final key for this paper is not out yet. A few answers may change when it is.',
  },
  'single-source': {
    label: 'One source only',
    detail: 'This answer comes from a single answer key and has not been confirmed by a second one.',
  },
  unverified: {
    label: 'Unverified answer',
    detail: 'No reliable key was found, or keys disagree. This answer was worked out by AI and may be wrong.',
  },
  missing: { label: 'No answer yet', detail: 'An answer has not been added for this question.' },
  dropped: {
    label: 'Dropped by UPSC',
    detail: 'UPSC cancelled this question. It carries no marks and is left out of scores.',
  },
}

export function AnswerStatusBadge({ q }: { q: Question }) {
  const s = STATUS_TEXT[q.answerStatus]
  if (!s) {
    // official key: nothing to warn about, but its note can still matter (a contested answer, a fact since changed)
    if (!q.answerNote) return null
    return (
      <div className="status-note status-info">
        <strong>About this answer.</strong> {q.answerNote}
      </div>
    )
  }
  return (
    <div className={'status-note status-' + q.answerStatus}>
      <strong>{s.label}.</strong> {s.detail}
      {q.answerNote && <> {q.answerNote}</>}
    </div>
  )
}

export function PageModal({ q, onClose }: { q: Question; onClose: () => void }) {
  const url = pageImageUrl(q)
  return (
    <Modal label="Original page" onClose={onClose}>
      <div className="modal modal-page">
        <header className="modal-head">
          <span>
            Original scan · {q.year} · page {q.page} · Q{q.number}
          </span>
          <span className="row gap">
            <a href={url} target="_blank" rel="noreferrer">
              Open full size
            </a>
            <button className="btn btn-quiet" onClick={onClose}>
              Close
            </button>
          </span>
        </header>
        <div className="modal-scroll">
          <img src={url} alt={`Scanned page ${q.page} of the ${q.year} paper`} />
        </div>
      </div>
    </Modal>
  )
}

/** Tools that sit under every revealed question: original page, note, bookmark, flag. */
export function QuestionTools({ q }: { q: Question }) {
  const progress = useProgress()
  const qs = progress.q[q.id] ?? {}
  const [showPage, setShowPage] = useState(false)
  const [panel, setPanel] = useState<'' | 'note' | 'flag'>('')
  const [note, setNote] = useState(qs.note ?? '')
  const [flag, setFlag] = useState(qs.flag?.text ?? '')

  useEffect(() => {
    setNote(qs.note ?? '')
    setFlag(qs.flag?.text ?? '')
    setPanel('')
    setShowPage(false)
    // reset when moving to another question
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.id])

  return (
    <div className="tools">
      {/* one quiet row; bookmarking is the ☆ at the top of the question, so it is not repeated here */}
      <div className="row gap wrap tools-row">
        <button className="btn btn-quiet btn-small" onClick={() => setShowPage(true)}>
          View original page
        </button>
        <button className={'btn btn-quiet btn-small' + (qs.note ? ' is-on' : '')} onClick={() => setPanel(panel === 'note' ? '' : 'note')}>
          {qs.note ? 'Edit note' : 'Add note'}
        </button>
        <button className={'btn btn-quiet btn-small' + (qs.flag ? ' is-warn' : '')} onClick={() => setPanel(panel === 'flag' ? '' : 'flag')}>
          {qs.flag ? 'Flagged' : 'Report an error'}
        </button>
      </div>

      {qs.note && panel !== 'note' && <p className="note-preview">{qs.note}</p>}

      {panel === 'note' && (
        <div className="tool-panel">
          <label htmlFor="note">My note on this question</label>
          <textarea id="note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
          <div className="row gap">
            <button
              className="btn"
              onClick={() => {
                actions.setNote(q.id, note)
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
          <label htmlFor="flag">What looks wrong? (text, options or answer)</label>
          <textarea id="flag" rows={2} value={flag} onChange={(e) => setFlag(e.target.value)} autoFocus />
          <div className="row gap">
            <button
              className="btn"
              onClick={() => {
                actions.setFlag(q.id, flag.trim() || 'Flagged')
                setPanel('')
              }}
            >
              Save flag
            </button>
            {qs.flag && (
              <button
                className="btn btn-quiet"
                onClick={() => {
                  actions.setFlag(q.id, null)
                  setFlag('')
                  setPanel('')
                }}
              >
                Remove flag
              </button>
            )}
          </div>
          <p className="muted small">Flags are saved on this device. Export them from the Me tab to get them fixed.</p>
        </div>
      )}

      {showPage && <PageModal q={q} onClose={() => setShowPage(false)} />}
    </div>
  )
}

/** One tap to say why a question was missed; the Me page turns these into a pattern. */
function WhyChips({ q }: { q: Question }) {
  const progress = useProgress()
  let current: WhyWrong | undefined
  for (let i = progress.attempts.length - 1; i >= 0; i--) {
    const a = progress.attempts[i]
    if (a.qid === q.id && a.correct === false) {
      current = a.why
      break
    }
  }
  const maths = q.paper === 'csat' && q.subject !== 'comprehension'
  const options: WhyWrong[] = maths ? ['unknown', 'slip', 'misread', 'overthought'] : ['unknown', 'confused', 'misread', 'overthought']
  return (
    <div className="why-chips" role="group" aria-label="Why did you miss it?">
      <span className="muted small">Why did you miss it?</span>
      {options.map((w) => (
        <button
          key={w}
          type="button"
          className={'chip chip-soft' + (current === w ? ' is-on' : '')}
          aria-pressed={current === w}
          onClick={() => actions.tagMistake(q.id, current === w ? null : w)}
        >
          {WHY_LABEL[w]}
        </button>
      ))}
    </div>
  )
}

/** Everything shown once an answer is revealed. */
export function AnswerPanel({ q, choice, took }: { q: Question; choice: Choice | null; took?: number }) {
  const progress = useProgress()
  const bank = useBank()
  const srs = progress.q[q.id]?.srs
  const scorable = q.answer !== null && q.answerStatus !== 'dropped'
  const correct = scorable && isAccepted(q, choice)
  const format = bank.formatById.get(q.format)
  const answerText = [q.answer, ...(q.alsoAccepted ?? [])].map((c) => `(${c})`).join(' or ')

  let verdict: { cls: string; text: string }
  if (!scorable) verdict = { cls: 'neutral', text: q.answerStatus === 'dropped' ? 'Not scored' : 'No answer available' }
  else if (!choice) verdict = { cls: 'neutral', text: `Answer: ${answerText}` }
  else if (correct) verdict = { cls: 'good', text: 'Correct' }
  else verdict = { cls: 'bad', text: `Wrong. The answer is ${answerText}` }

  let revisionLine = ''
  if (srs) {
    const days = srs.due - dayNumber()
    revisionLine =
      days <= 0
        ? 'Due for revision today.'
        : `Comes back for revision ${days === 1 ? 'tomorrow' : 'on ' + dayToDate(srs.due).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}.`
  }

  return (
    <div className="answer-panel">
      {/* spoken through the page's message area and given focus by useQuestionFocus: no status role here */}
      <div className={'verdict verdict-' + verdict.cls}>{verdict.text}</div>
      {verdict.cls === 'bad' && <WhyChips q={q} />}
      <AnswerStatusBadge q={q} />
      {revisionLine && <p className="muted small">{revisionLine}</p>}
      {q.quick && <QuickSolveCard q={q} took={took} />}
      {q.explanation && (
        <section className="explanation">
          <h3>
            Explanation <span className="tag">AI-written study note, not an official solution</span>
          </h3>
          <Markdown text={q.explanation} />
        </section>
      )}
      {!q.explanation && <MorePending />}
      {q.needsReview && (
        <div className="status-note status-single-source">
          <strong>Check the scan.</strong> Part of this question was hard to read. {q.reviewNote}
        </div>
      )}
      <ConceptNote q={q} />
      {format && <p className="muted small">Format: {format.name}</p>}
      <QuestionTools q={q} />
    </div>
  )
}
