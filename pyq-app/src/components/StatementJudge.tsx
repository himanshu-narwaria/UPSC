import type { Choice, Mark, Question } from '../types'
import { attemptAdvice } from '../lib/statements'

interface Props {
  q: Question
  marks: Record<string, Mark>
  onMark?: (label: string, m: Mark | null) => void
  /** options still consistent with the marks */
  left: Choice[]
  revealed: boolean
}

/** A one-line reminder of the item: tags such as <sub> removed, long text cut at a word. */
const short = (raw: string, n = 70) => {
  const s = raw.replace(/<\/?su[bp]>/g, '')
  return s.length > n ? s.slice(0, n).replace(/\s\S*$/, '') + '…' : s
}

/**
 * Judge each statement before choosing an option. Options the marks rule out are struck through, and a
 * line says whether attempting is worth it. After the answer, each row shows the truth and whether the
 * judgement was right: this is how statement questions are cracked in the exam.
 */
export function StatementJudge({ q, marks, onMark, left, revealed }: Props) {
  const st = q.statements
  if (!st) return null
  const noun = st.kind === 'pairs' ? 'pair' : 'statement'
  const yes = st.kind === 'pairs' ? 'Matched' : 'Correct'
  const no = st.kind === 'pairs' ? 'Not matched' : 'Incorrect'
  const markedCount = Object.keys(marks).length
  const advice = attemptAdvice(left)
  const rightCount = st.items.filter((it) => marks[it.label] && (marks[it.label] === 't') === it.truth).length

  return (
    <section className={'judge' + (revealed ? ' is-revealed' : '')} aria-label={`Judge each ${noun}`}>
      <header className="judge-head">
        <strong>{revealed ? `Each ${noun}, per the key` : `Judge each ${noun} first`}</strong>
        {!revealed && <span className="muted small">Options that don’t fit are struck out.</span>}
        {revealed && markedCount > 0 && (
          <span className="muted small">
            You judged {rightCount} of {markedCount} right
          </span>
        )}
      </header>
      <ol className="judge-list">
        {st.items.map((it) => {
          const m = marks[it.label]
          const verdict = revealed && m ? ((m === 't') === it.truth ? 'right' : 'wrong') : ''
          return (
            <li key={it.label} className={'judge-row' + (verdict ? ' is-' + verdict : '')}>
              <span className="judge-label">{it.label}</span>
              <span className="judge-text" title={it.text}>
                {short(it.text)}
              </span>
              {revealed ? (
                <span className="judge-truth">
                  {st.kind === 'pairs' ? (it.truth ? 'Matched' : 'Not matched') : it.truth ? 'True' : 'False'}
                  {verdict === 'right' && <em className="judge-you is-right"> · you got it</em>}
                  {verdict === 'wrong' && (
                    <em className="judge-you is-wrong"> · you said {m === 't' ? yes.toLowerCase() : no.toLowerCase()}</em>
                  )}
                </span>
              ) : (
                <span className="judge-buttons" role="group" aria-label={`${noun} ${it.label}`}>
                  <button
                    type="button"
                    className={'jb jb-t' + (m === 't' ? ' is-on' : '')}
                    aria-pressed={m === 't'}
                    onClick={() => onMark?.(it.label, m === 't' ? null : 't')}
                    title={yes}
                  >
                    ✓<span className="sr-only"> {yes}</span>
                  </button>
                  <button
                    type="button"
                    className={'jb jb-f' + (m === 'f' ? ' is-on' : '')}
                    aria-pressed={m === 'f'}
                    onClick={() => onMark?.(it.label, m === 'f' ? null : 'f')}
                    title={no}
                  >
                    ✗<span className="sr-only"> {no}</span>
                  </button>
                </span>
              )}
            </li>
          )
        })}
      </ol>
      {/* the status area is there before the first mark, so a screen reader hears the advice when it appears */}
      {!revealed && (
        <div role="status">{markedCount > 0 && <p className={'judge-advice tone-' + advice.tone}>{advice.text}</p>}</div>
      )}
      {st.disputed && revealed && <p className="muted small">This answer is disputed; see the explanation.</p>}
    </section>
  )
}
