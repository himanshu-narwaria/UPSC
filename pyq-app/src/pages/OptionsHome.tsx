import { useEffect, useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Ring, SubjectChip } from '../components/Visuals'
import { useBank } from '../lib/bank'
import { useOptionBank, type OptionQuestion } from '../lib/optionBank'
import { lockedOptYears, OPT_REVISION_A_DAY, optPlayable, optShareToday } from '../lib/optionPlan'
import { saveOptSession, validOptSession } from '../lib/optionSession'
import { loadOptProgress, summarizeOpt, useOptProgress } from '../lib/optionStore'
import { pct } from '../lib/stats'
import { useProgress } from '../lib/store'

const ALL_YEARS = [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016]

/** The separate section of AI-written questions made from the options UPSC printed. */
export default function OptionsHome() {
  const loaded = useOptionBank()
  const bank = useBank()
  const main = useProgress()
  const progress = useOptProgress()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    void loadOptProgress()
  }, [])
  const subject = params.get('subject') ?? ''
  const summary = summarizeOpt(progress)
  // a year stays locked while its GS paper is kept for a mock: these questions would give the paper away
  const locked = useMemo(() => lockedOptYears(bank, main), [bank, main])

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

  const playable = (q: OptionQuestion) => optPlayable(q.id, locked, summary)
  const session = validOptSession((id) => ready.byId.has(id))
  // a set left open from before a year was locked keeps only what may still be shown
  const open = session && session.ids.every((id) => optPlayable(id, locked, summary)) ? session : null
  const openLeft = open && open.index < open.ids.length ? open : null
  const start = (list: OptionQuestion[], title: string) => {
    const ok = list.filter(playable)
    if (!ok.length) return
    saveOptSession({ title, ids: ok.map((q) => q.id), index: 0, answered: {}, back: '/options' + (subject ? `?subject=${subject}` : '') })
    navigate('/options/practice')
  }
  const order = (a: OptionQuestion, b: OptionQuestion) => a.sourceQid.localeCompare(b.sourceQid) || a.id.localeCompare(b.id)
  const done = pool.filter((q) => summary.has(q.id))
  const right = done.filter((q) => summary.get(q.id)!.firstCorrect).length
  const wrong = pool.filter((q) => summary.get(q.id)?.status === 'wrong')
  const bookmarked = pool.filter((q) => progress.q[q.id]?.bookmarked && playable(q))
  const inPool = new Set(pool.map((q) => q.id))
  // revision: a day's share at a time, so this queue does not crowd out UPSC work
  const share = optShareToday(progress)
  const due = share.due.filter((id) => inPool.has(id) && ready.byId.has(id)).map((id) => ready.byId.get(id)!)
  const nextDue = due.slice(0, OPT_REVISION_A_DAY)
  const subjName = subject ? bank.subjectById.get(subject)?.short : ''
  const pending = ALL_YEARS.filter((y) => !ready.years.includes(y))
  // open years first (newest first); then locked years in the order the plan has their mocks sat: oldest first
  const years = [
    ...ready.years.filter((y) => !locked.has(y)).sort((a, b) => b - a),
    ...ready.years.filter((y) => locked.has(y)).sort((a, b) => a - b),
  ]
  const openYears = ready.years.filter((y) => !locked.has(y))
  const lockedYears = ready.years.filter((y) => locked.has(y)).sort((a, b) => a - b)
  const list = (ys: number[]) => (ys.length > 1 ? ys.slice(0, -1).join(', ') + ' and ' + ys[ys.length - 1] : String(ys[0]))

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
            statements.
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
            <button className={'btn' + (openLeft ? ' btn-quiet' : '')} onClick={() => start(nextDue, 'From the options · due for revision')}>
              {due.length > nextDue.length ? `Due for revision: next ${nextDue.length} of ${due.length}` : `Due for revision (${due.length})`}
            </button>
          )}
          {(wrong.length > 0 || openYears.length > 0) && (
            <button className={'btn' + (openLeft || due.length ? ' btn-quiet' : '')} disabled={wrong.length === 0} onClick={() => start(wrong, 'From the options · my mistakes')}>
              My mistakes ({wrong.length})
            </button>
          )}
          {bookmarked.length > 0 && (
            <button className="btn btn-quiet" onClick={() => start(bookmarked, 'From the options · bookmarked')}>
              Bookmarked ({bookmarked.length})
            </button>
          )}
        </div>
        {due.length > nextDue.length && (
          <p className="muted small options-share">
            Revision comes {OPT_REVISION_A_DAY} at a time, most urgent first, so it does not crowd out your UPSC questions. Today's share:{' '}
            {share.doneToday >= OPT_REVISION_A_DAY ? 'done' : `${Math.min(share.doneToday, OPT_REVISION_A_DAY)} of ${OPT_REVISION_A_DAY} done`}.
          </p>
        )}
      </header>

      {lockedYears.length > 0 && (
        <section className="card lock-note" aria-label="Why some years are locked">
          <h2>{openYears.length ? `${list(lockedYears)} ${lockedYears.length > 1 ? 'are' : 'is'} locked for now` : 'Locked until your first mocks'}</h2>
          <p>
            These questions are built from the {list(lockedYears)} GS {lockedYears.length > 1 ? 'papers' : 'paper'}, which{' '}
            {lockedYears.length > 1 ? 'are' : 'is'} kept back for your mocks. Each one tells you about an option of a real question and
            then shows that question with UPSC's answer, so doing them first would give the mock away.
          </p>
          <p>
            <strong>A year opens as soon as you have sat that year's GS paper as a mock.</strong>{' '}
            {lockedYears.length > 1 && `Your plan has you sit ${list(lockedYears)} in that order. `}
            Not planning to sit {lockedYears.length > 1 ? 'them' : 'it'} as {lockedYears.length > 1 ? 'mocks' : 'a mock'}? On Me, under
            Practice, set "Keep the newest" to none and everything opens (today's set will then use those papers too).
          </p>
          <div className="row gap wrap">
            <Link className="btn" to="/mock?paper=gs">
              Go to the {lockedYears[0]} GS mock
            </Link>
            <Link className="btn btn-quiet" to="/me">
              Papers kept for mocks (Me)
            </Link>
          </div>
        </section>
      )}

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
        <h2>By paper</h2>
      </div>
      <ul className="topic-list">
        {years.map((y) => {
          const qs = pool.filter((q) => q.year === y).sort(order)
          const isLocked = locked.has(y)
          const att = qs.filter((q) => summary.has(q.id))
          const ok = att.filter((q) => summary.get(q.id)!.firstCorrect).length
          const fresh = qs.filter((q) => !summary.has(q.id))
          const bySubject = new Map<string, number>()
          for (const q of qs) bySubject.set(q.subject, (bySubject.get(q.subject) ?? 0) + 1)
          return (
            <li key={y} className={'topic-card card year-card' + (isLocked ? ' is-locked' : '')}>
              <div className="topic-top">
                <div className="topic-title">
                  <strong>
                    {y} GS Paper 1{subjName ? ` · ${subjName}` : ''}
                  </strong>
                  <span className="muted small">{qs.length} questions from its options and statements</span>
                </div>
                {isLocked && <span className="lock-chip">Locked</span>}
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
              {qs.length > 0 && (!isLocked || att.length > 0) && (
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
              {isLocked ? (
                <>
                  <p className="small lock-line">
                    Opens when you have sat the <Link to="/mock?paper=gs">{y} GS Paper 1 as a mock</Link>.
                    {att.length > 0 &&
                      ` The ${att.length} you answered before stay in your revision here, and that mock will count their source questions as already seen.`}
                  </p>
                  {att.length > 0 && (
                    <div className="row gap wrap">
                      <button className="btn btn-small btn-quiet" onClick={() => start(att, `From the options · ${y}${subjName ? ' · ' + subjName : ''} · answered before`)}>
                        Practise the {att.length} answered before
                      </button>
                    </div>
                  )}
                </>
              ) : (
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
              )}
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
