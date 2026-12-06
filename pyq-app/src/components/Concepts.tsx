import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useBank } from '../lib/bank'
import { isScorable } from '../lib/scoring'
import { summarize, useProgress } from '../lib/store'
import { subjectStyle, type Heat } from '../lib/subjects'
import { reservedPapers } from '../lib/today'
import { usePractice } from '../lib/usePractice'
import type { Concept, Question, Theme } from '../types'
import { MorePending } from './MorePending'
import { Frequency, SubjectChip } from './Visuals'

/** Heat for a concept comes from how many different years UPSC asked it. */
export function conceptHeat(years: number): Heat {
  return years >= 5 ? 3 : years >= 4 ? 2 : years >= 3 ? 1 : 0
}

const STRENGTH_TEXT: Record<Concept['strength'], string> = {
  'same-fact': 'Same fact re-asked',
  'same-concept': 'Same idea, new angle',
  'same-method': 'Same method',
}

export function YearsChip({ years }: { years: number }) {
  const heat = conceptHeat(years)
  return (
    <span className={`heat-chip heat-l${heat}`} title={`Asked in ${years} different years`}>
      {heat >= 2 && <Frequency />}
      {years} years
    </span>
  )
}

/** One repeated concept: a row that opens to show what is tested, how it was twisted, and its questions. */
export function ConceptRow({
  concept,
  theme,
  showSubject,
  open,
}: {
  concept: Concept
  theme: Theme
  showSubject?: boolean
  open?: boolean
}) {
  const bank = useBank()
  const progress = useProgress()
  const practise = usePractice()
  const ref = useRef<HTMLDetailsElement>(null)
  const summary = summarize(progress)
  const reserved = reservedPapers(bank, progress)
  const years = bank.conceptYears(concept)
  const qs = concept.questions.map((i) => bank.byId.get(i)!).filter(Boolean)
  const scorable = qs.filter(isScorable)
  const held = scorable.filter((q) => reserved.has(`${q.year}-${q.paper}`))
  const playable = scorable.filter((q) => !reserved.has(`${q.year}-${q.paper}`))
  const done = scorable.filter((q) => summary.has(q.id))
  const right = done.filter((q) => summary.get(q.id)!.firstCorrect).length

  useEffect(() => {
    if (open && ref.current) ref.current.scrollIntoView({ block: 'center' })
  }, [open])

  const mark = (q: Question) => {
    const s = summary.get(q.id)
    if (!s) return ''
    return s.firstCorrect ? ' is-right' : ' is-wrong'
  }

  return (
    <details className="concept" ref={ref} open={open} style={subjectStyle(theme.subject)} id={concept.id}>
      <summary>
        <span className="concept-head">
          <span className="concept-name">{concept.name}</span>
          <span className="concept-years" aria-label={`Asked in ${years.join(', ')}`}>
            {years.map((y) => (
              <span key={y} className="year-chip">
                {y}
              </span>
            ))}
          </span>
        </span>
        <span className="concept-side">
          {showSubject && <SubjectChip id={theme.subject} />}
          <YearsChip years={years.length} />
          {done.length > 0 && (
            <span className="muted small">
              {right}/{done.length} right
            </span>
          )}
        </span>
      </summary>
      <div className="concept-body">
        <ConceptNotes concept={concept} />
        <div className="concept-qs" aria-label="Questions">
          {qs.map((q) => (
            <span
              key={q.id}
              className={'concept-q' + mark(q)}
              title={held.includes(q) ? 'Kept back for your mock of this paper' : summary.has(q.id) ? (summary.get(q.id)!.firstCorrect ? 'Right first time' : 'Wrong first time') : 'Not tried yet'}
            >
              {q.year} {q.paper === 'gs' ? 'GS' : 'CSAT'} Q{q.number}
              {held.includes(q) && ' · mock'}
            </span>
          ))}
        </div>
        <div className="row gap wrap">
          {playable.length > 0 && (
            <button className="btn btn-small" onClick={() => practise(playable, concept.name)}>
              Practise {playable.length === scorable.length ? 'all' : ''} {playable.length}, oldest first
            </button>
          )}
          <span className="tag">{STRENGTH_TEXT[concept.strength]}</span>
          {held.length > 0 && (
            <span className="muted small">
              {playable.length === 0
                ? `All ${held.length} are in papers kept for mocks: sit those mocks to practise them.`
                : `${held.length} kept back for ${held.length === 1 ? 'a mock' : 'mocks'} you haven’t sat`}
            </span>
          )}
        </div>
      </div>
    </details>
  )
}

/** A theme heading with its concepts. */
export function ThemeBlock({
  theme,
  openId,
  showSubject,
  limit = 3,
}: {
  theme: Theme
  openId?: string
  showSubject?: boolean
  /** concepts shown before "Show all" (the theme holding an opened concept shows all) */
  limit?: number
}) {
  const bank = useBank()
  const [all, setAll] = useState(false)
  const holdsOpen = !!openId && theme.concepts.some((c) => c.id === openId)
  const shown = all || holdsOpen ? theme.concepts : theme.concepts.slice(0, limit)
  const qCount = new Set(theme.concepts.flatMap((c) => c.questions)).size
  const years = new Set(theme.concepts.flatMap((c) => bank.conceptYears(c))).size
  return (
    <section className="theme card" style={subjectStyle(theme.subject)}>
      <div className="theme-head">
        <h3>
          {theme.name} {showSubject && <SubjectChip id={theme.subject} />}
        </h3>
        <span className="muted small">
          {theme.concepts.length} {theme.concepts.length === 1 ? 'concept' : 'concepts'} · {qCount} questions · {years}{' '}
          years
        </span>
      </div>
      {theme.summary && <p className="muted small theme-summary">{theme.summary}</p>}
      {shown.length > 0 && (
        <div className="concept-list">
          {shown.map((c) => (
            <ConceptRow key={c.id} concept={c} theme={theme} open={openId === c.id} />
          ))}
        </div>
      )}
      {shown.length < theme.concepts.length && (
        <button className="btn btn-quiet btn-small theme-all" onClick={() => setAll(true)} aria-expanded={false}>
          {shown.length
            ? `Show all ${theme.concepts.length} concepts`
            : theme.concepts.length === 1
              ? 'Show the concept'
              : `Show the ${theme.concepts.length} concepts`}
        </button>
      )}
    </section>
  )
}

/** A concept's two notes. They come with the second part of the question bank, so they can be a moment behind. */
function ConceptNotes({ concept }: { concept: Concept }) {
  if (!concept.core && !concept.twist) return <MorePending />
  return (
    <>
      <p>
        <strong>What UPSC keeps testing.</strong> {concept.core}
      </p>
      <p>
        <strong>How they changed it.</strong> {concept.twist}
      </p>
    </>
  )
}

/** Under an answered question: the repeated concepts it belongs to. */
export function ConceptNote({ q }: { q: Question }) {
  const bank = useBank()
  const entries = bank.conceptsOf(q.id)
  if (!entries.length) return null
  return (
    <div className="concept-note">
      {entries.map(({ concept }) => {
        const years = bank.conceptYears(concept)
        const others = years.filter((y) => y !== q.year)
        return (
          <details key={concept.id}>
            <summary>
              <span className="tag tag-warn">Repeated concept</span> <strong>{concept.name}</strong>
              <span className="muted small"> · also asked in {others.join(', ')}</span>
            </summary>
            <ConceptNotes concept={concept} />
            <Link className="small" to={`/repeats?c=${encodeURIComponent(concept.id)}`}>
              See all {concept.questions.length} questions on this concept
            </Link>
          </details>
        )
      })}
    </div>
  )
}
