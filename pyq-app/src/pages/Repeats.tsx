import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ConceptRow, ThemeBlock } from '../components/Concepts'
import { paperLabel, useBank } from '../lib/bank'
import { CONCEPT_FILTER_LABEL, conceptMatches, conceptState, type ConceptFilter } from '../lib/concepts'
import { summarize, useProgress } from '../lib/store'
import { reservedPapers } from '../lib/today'
import type { PaperKind } from '../types'

/** Every concept UPSC has asked in two or more years, by subject and theme or ranked by repeats. */
export default function Repeats() {
  const bank = useBank()
  const [params, setParams] = useSearchParams()
  const openId = params.get('c') ?? undefined
  const opened = openId ? bank.conceptById.get(openId) : undefined
  const openedPaper = opened ? bank.subjectById.get(opened.theme.subject)?.paper : undefined
  const paper: PaperKind = openedPaper ?? (params.get('paper') === 'csat' ? 'csat' : 'gs')
  const subjects = bank.subjectsFor(paper).filter((s) => bank.themesFor(s.id).length)
  const subjectParam = opened ? opened.theme.subject : params.get('subject')
  const subjectId = subjects.some((s) => s.id === subjectParam) ? subjectParam! : ''
  const view = params.get('view') === 'ranked' && !opened ? 'ranked' : 'themes'

  const progress = useProgress()
  const summary = summarize(progress)
  const showParam = params.get('show') ?? ''
  // a link to one concept shows it whatever filter was on
  const filter: ConceptFilter = !opened && (showParam === 'fact' || showParam === 'new' || showParam === 'weak') ? showParam : ''
  const themes = useMemo(() => {
    const reserved = reservedPapers(bank, progress)
    return bank.themes
      .filter((t) => (subjectId ? t.subject === subjectId : subjects.some((s) => s.id === t.subject)))
      .map((t) =>
        filter ? { ...t, concepts: t.concepts.filter((c) => conceptMatches(filter, c, conceptState(bank, c, summary, reserved))) } : t,
      )
      .filter((t) => t.concepts.length > 0)
  }, [bank, subjectId, subjects, filter, summary, progress])
  const ranked = useMemo(
    () =>
      themes
        .flatMap((theme) => theme.concepts.map((concept) => ({ theme, concept })))
        .sort(
          (a, b) =>
            bank.conceptYears(b.concept).length - bank.conceptYears(a.concept).length ||
            b.concept.questions.length - a.concept.questions.length,
        ),
    [bank, themes],
  )
  const qCount = new Set(themes.flatMap((t) => t.concepts.flatMap((c) => c.questions))).size

  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    next.delete('c')
    if (patch.paper) next.delete('subject')
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    if (opened && !patch.paper) next.set('paper', paper)
    setParams(next, { replace: true })
  }

  return (
    <div className="page">
      <p className="eyebrow">
        <Link to="/trends">Trends</Link>
      </p>
      <h1>What UPSC repeats</h1>
      <p className="lede">
        UPSC rarely asks the same question twice. It asks the same idea again with a new angle, a flipped
        statement or a different example. These are the ideas it has come back to in two or more years. Open one
        to see what keeps being tested and how they changed it.
      </p>

      <div className="seg" role="tablist" aria-label="Paper">
        {(['gs', 'csat'] as const).map((p) => (
          <button key={p} role="tab" aria-selected={paper === p} className={paper === p ? 'is-on' : ''} onClick={() => set({ paper: p })}>
            {paperLabel(p)}
          </button>
        ))}
      </div>

      <div className="chips" role="group" aria-label="Subject">
        <button className={'chip' + (subjectId === '' ? ' is-on' : '')} onClick={() => set({ subject: '' })}>
          All subjects
        </button>
        {subjects.map((s) => (
          <button key={s.id} className={'chip' + (subjectId === s.id ? ' is-on' : '')} onClick={() => set({ subject: s.id })}>
            {s.short}
          </button>
        ))}
      </div>

      <div className="chips" role="group" aria-label="Show">
        {(['', 'fact', 'new', 'weak'] as ConceptFilter[]).map((f) => (
          <button
            key={f}
            className={'chip chip-soft' + (filter === f ? ' is-on' : '')}
            aria-pressed={filter === f}
            title={
              f === 'fact'
                ? 'Concepts where UPSC asked essentially the same fact again'
                : f === 'new'
                  ? 'Concepts you have not tried any question of'
                  : f === 'weak'
                    ? 'Concepts with a question you last got wrong'
                    : 'Every repeated concept'
            }
            onClick={() => set({ show: f })}
          >
            {CONCEPT_FILTER_LABEL[f]}
          </button>
        ))}
      </div>

      <div className="section-head">
        <p className="muted small" style={{ margin: 0 }}>
          {ranked.length} concepts in {themes.length} themes · {qCount} questions
        </p>
        <div className="seg seg-small" role="tablist" aria-label="Order">
          <button role="tab" aria-selected={view === 'themes'} className={view === 'themes' ? 'is-on' : ''} onClick={() => set({ view: '' })}>
            By theme
          </button>
          <button role="tab" aria-selected={view === 'ranked'} className={view === 'ranked' ? 'is-on' : ''} onClick={() => set({ view: 'ranked' })}>
            Most repeated
          </button>
        </div>
      </div>

      {/* read out, not shown: each theme below is a third-level heading and needs a second level above it */}
      <h2 className="sr-only">{view === 'themes' ? 'Repeated concepts, by theme' : 'Repeated concepts, most repeated first'}</h2>
      {view === 'themes' ? (
        <div className="theme-list">
          {themes.map((t) => (
            <ThemeBlock key={t.id} theme={t} openId={openId} showSubject={!subjectId} limit={subjectId || filter ? 3 : 0} />
          ))}
        </div>
      ) : (
        <div className="concept-list card section">
          {ranked.map(({ theme, concept }) => (
            <ConceptRow key={concept.id} concept={concept} theme={theme} showSubject />
          ))}
        </div>
      )}
      {!themes.length && (
        <p className="muted">
          {filter === 'weak'
            ? 'Nothing needs work here: no concept has a question you last got wrong.'
            : filter === 'new'
              ? 'You have started every concept here.'
              : 'No repeated concepts for this choice yet.'}
        </p>
      )}
    </div>
  )
}
