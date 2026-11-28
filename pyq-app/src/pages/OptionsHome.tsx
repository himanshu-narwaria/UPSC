import { useEffect, useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Ring, SubjectChip } from '../components/Visuals'
import { useBank } from '../lib/bank'
import { useOptionBank, type OptionQuestion } from '../lib/optionBank'
import { saveOptSession, validOptSession } from '../lib/optionSession'
import { dueOptIds, loadOptProgress, summarizeOpt, useOptProgress } from '../lib/optionStore'
import { pct } from '../lib/stats'

const ALL_YEARS = [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016]

/** The separate section of AI-written questions made from the options UPSC printed. */
export default function OptionsHome() {
  const loaded = useOptionBank()
  const bank = useBank()
  const progress = useOptProgress()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    void loadOptProgress()
  }, [])
  const subject = params.get('subject') ?? ''
  const summary = summarizeOpt(progress)

  const ready = loaded && !(loaded instanceof Error) ? loaded : null
  const pool = useMemo(
    () => (ready ? ready.questions.filter((q) => !subject || q.subject === subject) : []),
    [ready, subject],
  )
  const subjects = useMemo(() => {
    if (!ready) return []
    const ids = new Set(ready.questions.map((q) => q.subject))
    return bank.subjects.filter((s) => ids.has(s.id))
  }, [ready, bank])

  if (loaded instanceof Error) {
    return (
      <div className="page">
        <h1>From the options</h1>
        <p className="status-note status-unverified">{loaded.message}</p>
      </div>
    )
  }
  if (!ready) return <p className="boot">Loading the practice questions…</p>

  const open = validOptSession((id) => ready.byId.has(id))
  const openLeft = open && open.index < open.ids.length ? open : null
  const start = (list: OptionQuestion[], title: string) => {
    if (!list.length) return
    saveOptSession({ title, ids: list.map((q) => q.id), index: 0, answered: {}, back: '/options' + (subject ? `?subject=${subject}` : '') })
    navigate('/options/practice')
  }
  const order = (a: OptionQuestion, b: OptionQuestion) => a.sourceQid.localeCompare(b.sourceQid) || a.id.localeCompare(b.id)
  const done = pool.filter((q) => summary.has(q.id))
  const right = done.filter((q) => summary.get(q.id)!.firstCorrect).length
  const wrong = pool.filter((q) => summary.get(q.id)?.status === 'wrong')
  const bookmarked = pool.filter((q) => progress.q[q.id]?.bookmarked)
  const inPool = new Set(pool.map((q) => q.id))
  const due = dueOptIds(progress)
    .filter((id) => inPool.has(id))
    .map((id) => ready.byId.get(id)!)
  const subjName = subject ? bank.subjectById.get(subject)?.short : ''
  const pending = ALL_YEARS.filter((y) => !ready.years.includes(y))

  return (
    <div className="page options-page">
      <p className="eyebrow">
        <Link to="/">Today</Link>
      </p>
      <header className="options-hero card">
        <div className="options-hero-main">
          <span className="options-badge">Not UPSC questions</span>
          <h1>From the options</h1>
          <p className="lede">
            Each UPSC question prints four options, and often a list of statements. Only one answers it, and UPSC
            often asks about the rest in later years. These are new practice questions made from those options and
            statements, newest paper first.
          </p>
          <p className="muted small">
            AI-written and checked by a second AI, with sources for every fact; not official. GS Paper 1 only. Your
            answers here are kept separate and never count in your UPSC progress, revision or mocks. Wrong answers
            and guesses come back here after 1, 3, 7, 21 and 60 days.
          </p>
        </div>
        <Ring value={pool.length ? done.length / pool.length : 0} size={84} stroke={8} label="Done">
          <strong>{Math.round((done.length / Math.max(pool.length, 1)) * 100)}%</strong>
          <small>done</small>
        </Ring>
        <div className="subject-hero-stats">
          <span>
            <strong>{done.length}</strong> of {pool.length} done
          </span>
          <span>
            <strong>{done.length ? pct(right / done.length) : '–'}</strong> right first time
          </span>
          <span>
            <strong>{wrong.length}</strong> to fix
          </span>
        </div>
        <div className="row gap wrap">
          {openLeft && (
            <button className="btn" onClick={() => navigate('/options/practice')}>
              Continue ({openLeft.index + 1} of {openLeft.ids.length})
            </button>
          )}
          {due.length > 0 && (
            <button className={'btn' + (openLeft ? ' btn-quiet' : '')} onClick={() => start(due, 'From the options · due for revision')}>
              Due for revision ({due.length})
            </button>
          )}
          <button className={'btn' + (openLeft || due.length ? ' btn-quiet' : '')} disabled={wrong.length === 0} onClick={() => start(wrong, 'From the options · my mistakes')}>
            My mistakes ({wrong.length})
          </button>
          {bookmarked.length > 0 && (
            <button className="btn btn-quiet" onClick={() => start(bookmarked, 'From the options · bookmarked')}>
              Bookmarked ({bookmarked.length})
            </button>
          )}
        </div>
      </header>

      <div className="chips" role="group" aria-label="Subject">
        <button className={'chip' + (!subject ? ' is-on' : '')} onClick={() => setParams({}, { replace: true })}>
          All subjects
        </button>
        {subjects.map((s) => (
          <button key={s.id} className={'chip' + (subject === s.id ? ' is-on' : '')} onClick={() => setParams({ subject: s.id }, { replace: true })}>
            {s.short}
          </button>
        ))}
      </div>

      <div className="section-head">
        <h2>By paper, newest first</h2>
      </div>
      <ul className="topic-list">
        {ALL_YEARS.map((y) => {
          const qs = pool.filter((q) => q.year === y).sort(order)
          if (!ready.years.includes(y)) return null
          const att = qs.filter((q) => summary.has(q.id))
          const ok = att.filter((q) => summary.get(q.id)!.firstCorrect).length
          const fresh = qs.filter((q) => !summary.has(q.id))
          const bySubject = new Map<string, number>()
          for (const q of qs) bySubject.set(q.subject, (bySubject.get(q.subject) ?? 0) + 1)
          return (
            <li key={y} className="topic-card card year-card">
              <div className="topic-top">
                <div className="topic-title">
                  <strong>
                    {y} GS Paper 1{subjName ? ` · ${subjName}` : ''}
                  </strong>
                  <span className="muted small">{qs.length} questions from its options and statements</span>
                </div>
              </div>
              {!subject && (
                <div className="row gap wrap">
                  {[...bySubject.entries()]
                    .sort((a, b) => b[1] - a[1])
                    .map(([s, n]) => (
                      <span key={s} className="row gap">
                        <SubjectChip id={s} />
                        <span className="muted small">{n}</span>
                      </span>
                    ))}
                </div>
              )}
              {qs.length > 0 && (
                <div className="topic-progress">
                  <span className="meter" aria-hidden>
                    <i className="meter-right" style={{ width: `${(ok / qs.length) * 100}%` }} />
                    <i className="meter-wrong" style={{ width: `${((att.length - ok) / qs.length) * 100}%` }} />
                  </span>
                  <span className="muted small">
                    {att.length} of {qs.length} done
                    {att.length > 0 && ` · first try: ${ok} right, ${att.length - ok} wrong`}
                  </span>
                </div>
              )}
              <div className="row gap wrap">
                <button className="btn btn-small" disabled={!qs.length} onClick={() => start(fresh.length ? fresh : qs, `From the options · ${y}${subjName ? ' · ' + subjName : ''}`)}>
                  {fresh.length ? `Practise (${fresh.length} new)` : 'Practise again'}
                </button>
                {fresh.length > 0 && fresh.length < qs.length && (
                  <button className="btn btn-small btn-quiet" onClick={() => start(qs, `From the options · ${y}${subjName ? ' · ' + subjName : ''} · all`)}>
                    All {qs.length}
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {pending.length > 0 && (
        <p className="muted small options-pending">
          Coming next, one paper at a time: {pending.join(', ')}.
        </p>
      )}
    </div>
  )
}
