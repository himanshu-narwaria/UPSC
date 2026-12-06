import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ConceptRow } from '../components/Concepts'
import { HeatGrid } from '../components/HeatGrid'
import { paperLabel, useBank } from '../lib/bank'
import { bankLink } from '../lib/filters'
import { useMedia } from '../lib/useMedia'
import type { PaperKind } from '../types'

/** "Tap" on a touch screen, "Click" with a mouse */
const TAP = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 'Tap' : 'Click'

export default function Trends() {
  const bank = useBank()
  const [params, setParams] = useSearchParams()
  const paper: PaperKind = params.get('paper') === 'csat' ? 'csat' : 'gs'
  const subjects = bank.subjectsFor(paper)
  const subjectId = subjects.some((s) => s.id === params.get('subject')) ? params.get('subject')! : subjects[0].id
  const subject = bank.subjectById.get(subjectId)!
  const years = useMemo(() => [...bank.years].sort((a, b) => a - b), [bank])
  // a phone shows each grid as lines with a bar per year (see HeatGrid), so the intro says how to read those
  const narrow = useMedia('(max-width: 599px)')

  const counts = useMemo(() => {
    const m = new Map<string, number>()
    const bump = (k: string) => m.set(k, (m.get(k) ?? 0) + 1)
    for (const q of bank.questions) {
      if (q.paper !== paper) continue
      bump(`s/${q.subject}/${q.year}`)
      bump(`t/${q.subject}/${q.topic}/${q.year}`)
      bump(`f/${q.format}/${q.year}`)
    }
    return m
  }, [bank, paper])

  const repeats = useMemo(
    () =>
      bank.themes
        .filter((t) => bank.subjectById.get(t.subject)?.paper === paper)
        .flatMap((theme) => theme.concepts.map((concept) => ({ theme, concept })))
        .sort(
          (a, b) =>
            bank.conceptYears(b.concept).length - bank.conceptYears(a.concept).length ||
            b.concept.questions.length - a.concept.questions.length,
        ),
    [bank, paper],
  )
  const topRepeats = repeats.slice(0, 6)
  const repeatCount = repeats.length

  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) next.set(k, v)
    if (patch.paper) next.delete('subject')
    setParams(next, { replace: true })
  }

  return (
    <div className="page">
      <h1>What UPSC asks</h1>
      <p className="lede">
        {narrow
          ? `Number of questions by year: a bar for each year, the total on the right. Open a line, then ${TAP.toLowerCase()} a year to see its questions.`
          : `Number of questions by year. Darker means more. ${TAP} any number to open those questions.`}
      </p>

      <div className="seg" role="tablist" aria-label="Paper">
        {(['gs', 'csat'] as const).map((p) => (
          <button key={p} role="tab" aria-selected={paper === p} className={paper === p ? 'is-on' : ''} onClick={() => set({ paper: p })}>
            {paperLabel(p)}
          </button>
        ))}
      </div>

      {topRepeats.length > 0 && (
        <section className="card section">
          <div className="section-head">
            <h2>Asked again and again</h2>
            <Link to={`/repeats?paper=${paper}&view=ranked`}>All {repeatCount} repeated concepts</Link>
          </div>
          <p className="muted small">
            The ideas UPSC has returned to in the most years, each time reworded. Open one to see the twist.
          </p>
          <div className="concept-list">
            {topRepeats.map(({ theme, concept }) => (
              <ConceptRow key={concept.id} concept={concept} theme={theme} showSubject />
            ))}
          </div>
        </section>
      )}

      <section className="card section">
        <h2>Subjects by year</h2>
        <HeatGrid
          caption={`${paperLabel(paper)}: questions per subject, ${years[0]} to ${years[years.length - 1]}`}
          rowsLabel="Subject"
          rows={subjects.map((s) => ({ id: s.id, label: s.name }))}
          cols={years}
          value={(s, y) => counts.get(`s/${s}/${y}`) ?? 0}
          cellTo={(s, y) => bankLink({ paper, subject: s, years: [y] })}
        />
      </section>

      <section className="card section">
        <div className="section-head">
          <h2>Topics inside a subject</h2>
          <label className="inline-select">
            <span className="sr-only">Subject</span>
            <select value={subjectId} onChange={(e) => set({ subject: e.target.value })}>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <HeatGrid
          caption={`${subject.name}: questions per topic`}
          rowsLabel="Topic"
          rows={subject.topics.map((t) => ({ id: t.id, label: t.name }))}
          cols={years}
          value={(t, y) => counts.get(`t/${subjectId}/${t}/${y}`) ?? 0}
          cellTo={(t, y) => bankLink({ paper, subject: subjectId, topic: t, years: [y] })}
        />
      </section>

      <section className="card section">
        <h2>Question formats by year</h2>
        <p className="muted small">
          How the questions are built. "How many of the above" formats remove the option-elimination shortcut that
          answer codes allow.
        </p>
        <HeatGrid
          caption={`${paperLabel(paper)}: questions per format`}
          rowsLabel="Format"
          rows={bank.formats.map((f) => ({ id: f.id, label: f.name }))}
          cols={years}
          value={(f, y) => counts.get(`f/${f}/${y}`) ?? 0}
          cellTo={(f, y) => bankLink({ paper, format: f, years: [y] })}
        />
      </section>
    </div>
  )
}
