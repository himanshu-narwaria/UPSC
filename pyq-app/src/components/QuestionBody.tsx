import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { paperLabel, useBank } from '../lib/bank'
import { CHOICES, type Choice, type Question } from '../types'
import { Markdown } from './Markdown'
import { HeatChip, SubjectChip } from './Visuals'

interface Props {
  q: Question
  selected: Choice | null
  /** when set, the correct answer and the chosen one are marked */
  revealed?: boolean
  onSelect?: (c: Choice) => void
  /** recall mode: keep the options out of sight until asked for */
  hideOptions?: boolean
  onShowOptions?: () => void
  /** options the student's statement marks rule out: shown struck through, still clickable */
  ruledOut?: Set<Choice>
  /** shown between the question and the options (the statement judge) */
  between?: ReactNode
}

export function QuestionMeta({ q }: { q: Question }) {
  const bank = useBank()
  return (
    <div className="q-meta">
      <span className="year-chip">
        {q.year} · {paperLabel(q.paper)} · Q{q.number}
      </span>
      <Link to={`/subject/${q.subject}`} className="chip-link">
        <SubjectChip id={q.subject} />
      </Link>
      <span className="q-topic">{bank.topicName(q.subject, q.topic)}</span>
      <HeatChip subject={q.subject} topic={q.topic} />
    </div>
  )
}

export function PassageBlock({ id }: { id: string | null }) {
  const bank = useBank()
  const p = bank.passage(id)
  const [open, setOpen] = useState(true)
  if (!p) return null
  return (
    <section className="passage" aria-label="Passage">
      <button className="passage-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>{p.label || 'Shared information'}</span>
        <span className="muted">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <>
          {p.directions && <Markdown className="passage-directions" text={p.directions} />}
          {p.text && <Markdown className="passage-text" text={p.text} />}
          {/^\s*!\[[^\]]*\]\([^)]*\)\s*$/.test(p.text ?? '') && (
            <p className="muted small passage-image-note">Shown as printed in the paper. Tap it to open it full size and zoom.</p>
          )}
        </>
      )}
    </section>
  )
}

export function QuestionBody({ q, selected, revealed, onSelect, hideOptions, onShowOptions, ruledOut, between }: Props) {
  const scorable = q.answer !== null && q.answerStatus !== 'dropped'
  return (
    <div className="q-body">
      <Markdown className="q-stem" text={q.stem} />
      {between}
      {hideOptions ? (
        <div className="recall-gate">
          <p>
            <strong>Recall first.</strong> Decide your answer in your head, then look at the options.
          </p>
          <button className="btn" onClick={onShowOptions}>
            Show options
          </button>
        </div>
      ) : (
        <div className="options" role="radiogroup" aria-label="Options">
          {CHOICES.map((c) => {
            let state = ''
            if (revealed) {
              if (scorable && (c === q.answer || q.alsoAccepted?.includes(c))) state = 'is-correct'
              else if (c === selected) state = scorable ? 'is-wrong' : 'is-selected'
            } else if (c === selected) state = 'is-selected'
            const out = !revealed && !!ruledOut?.has(c)
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={c === selected}
                className={'option ' + state + (out ? ' is-out' : '')}
                aria-description={out ? 'ruled out by your statement marks' : undefined}
                disabled={!onSelect}
                onClick={() => onSelect?.(c)}
              >
                <span className="option-key">{c}</span>
                <Markdown inline text={q.options[c]} />
                {revealed && state === 'is-correct' && <span className="option-tag">{c === selected ? 'Your answer · correct' : 'Correct'}</span>}
                {revealed && state === 'is-wrong' && <span className="option-tag">Your answer</span>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
