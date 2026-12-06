import { useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ThemeBlock } from '../components/Concepts'
import { HeatChip, HeatLegend, Ring, SubjectBadge, YearSpark } from '../components/Visuals'
import { paperLabel, useBank } from '../lib/bank'
import { bankLink } from '../lib/filters'
import { isScorable } from '../lib/scoring'
import { accuracy, pct } from '../lib/stats'
import { summarize, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import { answeredBeforeToday, quickSet, reservedPapers } from '../lib/today'
import { drillPool } from '../lib/statements'
import { usePractice } from '../lib/usePractice'
import type { Question } from '../types'

type Level = 'new' | 'learning' | 'shaky' | 'recovering' | 'strong'
const LEVEL_TEXT: Record<Level, string> = {
  new: 'Not started',
  learning: 'In progress',
  shaky: 'Needs work',
  recovering: 'Recovering',
  strong: 'Strong',
}

/**
 * A plain-words label for where you stand on a topic. First tries decide whether it needs work; a topic
 * that needed work but whose questions are now mostly put right (latest answer right) shows as
 * recovering, so revision visibly pays off instead of the label staying "Needs work" for good.
 */
function levelOf(total: number, attempted: number, correct: number, nowRight: number): Level {
  if (!attempted) return 'new'
  const acc = correct / attempted
  if (attempted >= Math.min(4, total) && acc < 0.5) return nowRight / attempted >= 0.8 ? 'recovering' : 'shaky'
  if (attempted / total >= 0.7 && acc >= 0.7) return 'strong'
  return 'learning'
}

export default function Subject() {
  const { id = '' } = useParams()
  const bank = useBank()
  const progress = useProgress()
  const practise = usePractice()
  const subject = bank.subjectById.get(id)
  const summary = summarize(progress)

  const questions = useMemo(() => bank.questions.filter((q) => q.subject === id && isScorable(q)), [bank, id])
  const [showAllThemes, setShowAllThemes] = useState(false)
  if (!subject) return <Navigate to="/" replace />
  const themes = bank.themesFor(id)
  const conceptCount = themes.reduce((n, t) => n + t.concepts.length, 0)

  const newestFirst = (a: Question, b: Question) => b.year - a.year || a.number - b.number
  const done = questions.filter((q) => summary.has(q.id))
  // accuracy is judged on first tries; 'to fix' is whatever is still wrong now
  const right = done.filter((q) => summary.get(q.id)!.firstCorrect)
  const wrong = done.filter((q) => summary.get(q.id)!.status === 'wrong')
  // untried questions from the papers kept for mocks stay out of practice here too, or every topic
  // would start with them (newest first) and use the mocks up
  const reserved = reservedPapers(bank, progress)
  const isReserved = (q: Question) => reserved.has(`${q.year}-${q.paper}`)
  const untriedAll = questions.filter((q) => !summary.has(q.id))
  const fresh = untriedAll.filter((q) => !isReserved(q)).sort(newestFirst)
  const keptForMocks = untriedAll.length - fresh.length
  const acc = accuracy({ attempted: done.length, correct: right.length })
  // statements ready to drill: their question answered before today (the drill's own rule)
  const unlocked = answeredBeforeToday(progress)
  const statementTotal = drillPool(questions, reservedPapers(bank, progress)).length
  const statementCount = drillPool(questions, reservedPapers(bank, progress), (qid) => unlocked.has(qid)).length

  const topics = subject.topics
    .map((t) => {
      const qs = bank.questions.filter((q) => isScorable(q) && bank.inTopic(q, id, t.id))
      const att = qs.filter((q) => summary.has(q.id))
      const ok = att.filter((q) => summary.get(q.id)!.firstCorrect).length
      const now = att.filter((q) => summary.get(q.id)!.status === 'correct').length
      return { t, qs, attempted: att.length, correct: ok, nowRight: now, count: bank.topicCount(id, t.id) }
    })
    .filter((x) => x.qs.length > 0)
    .sort((a, b) => b.count - a.count)

  return (
    <div className="page subject-page" style={subjectStyle(id)}>
      <p className="eyebrow">
        <Link to="/">Today</Link> · {paperLabel(subject.paper)}
      </p>
      <header className="subject-hero card">
        <div className="subject-hero-main">
          <h1>
            <SubjectBadge id={id} size={16} /> {subject.name}
          </h1>
          <p className="muted">
            {questions.length} questions in {bank.yearsAsc.length} years · {topics.length} topics
          </p>
        </div>
        <Ring value={questions.length ? done.length / questions.length : 0} size={84} stroke={8} label="Covered">
          <strong>{Math.round((done.length / Math.max(questions.length, 1)) * 100)}%</strong>
          <small>covered</small>
        </Ring>
        <div className="subject-hero-stats">
          <span>
            <strong>{done.length}</strong> done
          </span>
          <span>
            <strong>{pct(acc)}</strong> right first time
          </span>
          <span>
            <strong>{wrong.length}</strong> to fix
          </span>
        </div>
        <div className="row gap wrap subject-hero-actions">
          <button
            className="btn"
            disabled={!questions.length}
            onClick={() => practise(quickSet(questions, progress, 10, reserved), `Quick 10 · ${subject.short}`)}
          >
            Quick 10
          </button>
          <button className="btn btn-quiet" disabled={!fresh.length} onClick={() => practise(fresh, `${subject.short} · not yet tried`)}>
            All untried ({fresh.length})
          </button>
          <button className="btn btn-quiet" disabled={!wrong.length} onClick={() => practise(wrong, `${subject.short} · my mistakes`)}>
            My mistakes ({wrong.length})
          </button>
          {statementTotal > 0 && (
            <Link className="btn btn-quiet" to={`/drill?subject=${id}`} title="Statements from questions you have answered before today">
              Statement drill ({statementCount} ready)
            </Link>
          )}
        </div>
        {keptForMocks > 0 && (
          <p className="muted small subject-reserve-note">
            {keptForMocks} untried question{keptForMocks === 1 ? ' is' : 's are'} from papers kept for mocks and left out of practice
            here until you sit them (setting on Me).
          </p>
        )}
      </header>

      <div className="section-head section-plain">
        <h2>Topics, most asked first</h2>
        <HeatLegend />
      </div>

      <ul className="topic-list">
        {topics.map(({ t, qs, attempted, correct, nowRight }) => {
          const level = levelOf(qs.length, attempted, correct, nowRight)
          const untried = qs.filter((q) => !summary.has(q.id) && !isReserved(q)).sort(newestFirst)
          const rest = qs.filter((q) => summary.has(q.id)).sort(newestFirst)
          return (
            <li key={t.id} className="topic-card card">
              <div className="topic-top">
                <div className="topic-title">
                  <strong>{t.name}</strong>
                  <span className={'level level-' + level}>{LEVEL_TEXT[level]}</span>
                </div>
                <YearSpark subject={id} topic={t.id} />
                <HeatChip subject={id} topic={t.id} />
              </div>
              <div className="topic-progress">
                <span className="meter" aria-hidden>
                  <i className="meter-right" style={{ width: `${(correct / qs.length) * 100}%` }} />
                  <i className="meter-wrong" style={{ width: `${((attempted - correct) / qs.length) * 100}%` }} />
                </span>
                <span className="muted small">
                  {attempted} of {qs.length} done
                  {attempted > 0 && ` · first try: ${correct} right, ${attempted - correct} wrong`}
                  {attempted > correct && ` · now ${nowRight} of ${attempted} right`}
                </span>
              </div>
              <div className="row gap wrap">
                <button
                  className="btn btn-small"
                  onClick={() => practise([...untried, ...rest], `${subject.short} · ${t.name}`)}
                >
                  {untried.length ? `Practise (${untried.length} new)` : 'Practise again'}
                </button>
                <Link className="btn btn-small btn-quiet" to={bankLink({ paper: subject.paper, subject: id, topic: t.id })}>
                  See all {qs.length}
                </Link>
              </div>
            </li>
          )
        })}
      </ul>

      {themes.length > 0 && (
        <>
          <div className="section-head">
            <h2>What UPSC repeats here</h2>
            <Link className="small" to={`/repeats?subject=${id}&paper=${subject.paper}`}>
              All subjects
            </Link>
          </div>
          <p className="muted small section-note">
            {conceptCount} ideas asked in two or more years, each time with a new twist. Open one to see what is
            tested and how it changed, then practise them oldest first.
          </p>
          <div className="theme-list">
            {(showAllThemes ? themes : themes.slice(0, 3)).map((t) => (
              <ThemeBlock key={t.id} theme={t} />
            ))}
          </div>
          {themes.length > 3 && (
            <button className="btn btn-quiet theme-more" onClick={() => setShowAllThemes(!showAllThemes)}>
              {showAllThemes ? 'Show fewer themes' : `Show all ${themes.length} themes`}
            </button>
          )}
        </>
      )}
    </div>
  )
}
