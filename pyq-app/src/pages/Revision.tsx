import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Stat } from '../components/Bars'
import { paperLabel, useBank } from '../lib/bank'
import { bankLink, dueQuestions } from '../lib/filters'
import { okToReplace, startSession } from '../lib/session'
import { dayNumber, dayToDate, INTERVALS } from '../lib/srs'
import { useProgress } from '../lib/store'
import { daysUntil, DEFAULT_GOAL, reservedPapers } from '../lib/today'
import { withTwins } from '../lib/insights'
import { OPT_REVISION_A_DAY } from '../lib/optionPlan'
import { useOptShare } from '../lib/useOptShare'
import { saveOptSession } from '../lib/optionSession'
import { useOptProgress } from '../lib/optionStore'
import { nextMock, outlookText, plannedMock, revisionOutlook } from '../lib/plan'
import type { PaperKind } from '../types'

export default function Revision() {
  const bank = useBank()
  const progress = useProgress()
  const optProgress = useOptProgress()
  const navigate = useNavigate()
  const today = dayNumber()
  const due = dueQuestions(bank.questions, progress, today)
  const states = Object.entries(progress.q).filter(([id]) => bank.byId.has(id))
  const queued = states.filter(([, s]) => s.srs)
  const mastered = states.filter(([, s]) => s.mastered).length
  const bookmarked = states.filter(([, s]) => s.bookmarked).length
  const noted = states.filter(([, s]) => s.note).length

  // how many fall due on each of the coming days
  const upcoming = new Map<number, number>()
  for (const [, s] of queued) {
    if (s.srs!.due > today) upcoming.set(s.srs!.due, (upcoming.get(s.srs!.due) ?? 0) + 1)
  }
  const days = [...upcoming.entries()].sort((a, b) => a[0] - b[0]).slice(0, 8)
  const perStep = INTERVALS.map((_, i) => queued.filter(([, s]) => s.srs!.box === i).length)

  const start = (paper?: PaperKind) => {
    const chosen = paper ? due.filter((q) => q.paper === paper) : due
    if (!chosen.length) return
    const { list, twins } = withTwins(chosen, bank, progress, reservedPapers(bank, progress))
    if (!okToReplace()) return
    startSession({
      kind: 'revision',
      title: "Today's revision",
      ids: list.map((q) => q.id),
      back: '/revision',
      ...(Object.keys(twins).length ? { twins } : {}),
    })
    navigate('/practice')
  }
  const hot = due.filter((q) => progress.q[q.id]?.srs?.hot).length

  // every question ever answered wrong, whatever its state now: the pre-exam sweep
  const everWrong = new Set(progress.attempts.filter((a) => a.correct === false).map((a) => a.qid))
  // confident mistakes first, then the newest papers: if the sweep is not finished, what is left is
  // the older, less likely material
  const sureWrong = new Set(progress.attempts.filter((a) => a.correct === false && a.confidence === 'sure').map((a) => a.qid))
  const sweep = bank.questions
    .filter((q) => everWrong.has(q.id))
    .sort((a, b) => Number(sureWrong.has(b.id)) - Number(sureWrong.has(a.id)) || b.year - a.year || a.number - b.number)
  const left = daysUntil(progress.settings?.examDate)
  const startSweep = (paper: PaperKind) => {
    const list = sweep.filter((q) => q.paper === paper)
    if (!list.length) return
    if (!okToReplace()) return
    startSession({ kind: 'revision', title: 'Everything I ever got wrong', ids: list.map((q) => q.id), back: '/revision' })
    navigate('/practice')
  }

  const dueGs = due.filter((q) => q.paper === 'gs').length
  const dueCsat = due.length - dueGs
  // where each paper's revision is heading at the pace kept (the same words as on Today)
  const goal = progress.settings?.dailyGoal ?? DEFAULT_GOAL
  const outlooks = (['gs', 'csat'] as const).map((p) => ({
    paper: p,
    o: revisionOutlook(bank, progress, p, goal, today, left, plannedMock(bank, progress, p, nextMock(bank, progress, p, left, today, optProgress), today)),
  }))
  // From the options keeps its own queue; a day's share of it is offered here so it is not forgotten
  const optShare = useOptShare(optProgress, today)
  // the schedule is explained open once; afterwards it waits behind its one line
  const [firstVisit] = useState(() => {
    try {
      const seen = localStorage.getItem('pyq-revise-intro') === 'seen'
      if (!seen) localStorage.setItem('pyq-revise-intro', 'seen')
      return !seen
    } catch {
      return true
    }
  })
  const startOptions = () => {
    if (!optShare.share.length) return
    saveOptSession({ title: 'From the options · due for revision', ids: optShare.share, index: 0, answered: {}, back: '/revision' })
    navigate('/options/practice')
  }

  return (
    <div className="page">
      <h1>Revision</h1>
      {/* how the schedule works: open on the first visit, a one-line disclosure after that */}
      <details className="plan-more how-revision" open={firstVisit}>
        <summary>How revision works</summary>
        <p className="lede">
          Every question you get wrong, and every one you guessed right, comes back after {INTERVALS.join(', ')} days;
          one you got right but were only fairly sure of comes back once a week later. For CSAT maths and reasoning you
          get a fresh problem of the same type instead, while unseen ones are left. Answer it correctly at each step and it
          leaves the queue. Get it wrong and it starts again.
        </p>
      </details>

      <div className="card due-card">
        <div>
          <span className="hero-number">{due.length}</span>
          <span className="hero-of">due today</span>
        </div>
        {hot > 0 && (
          <p className="small hot-line">
            {hot} of them you got wrong while marking yourself <strong>Sure</strong>. They come first: a confident mistake is the
            costliest kind under negative marking.
          </p>
        )}
        {due.length > 0 ? (
          <div className="row gap wrap">
            <button className="btn" onClick={() => start()}>
              Start revision
            </button>
            {dueGs > 0 && dueCsat > 0 && (
              <>
                <button className="btn btn-quiet" onClick={() => start('gs')}>
                  GS only ({dueGs})
                </button>
                <button className="btn btn-quiet" onClick={() => start('csat')}>
                  CSAT only ({dueCsat})
                </button>
              </>
            )}
          </div>
        ) : (
          <p className="muted">
            {queued.length ? 'Nothing due today. Come back tomorrow, or practise something new.' : 'Your queue is empty. It fills up as you practise.'}
          </p>
        )}
      </div>

      {outlooks.some(({ o }) => o.behind) && (
        <details className="plan-more revise-outlook">
          <summary>Where revision is heading</summary>
          {outlooks.map(({ paper, o }) =>
            o.behind ? (
              <p key={paper} className="behind-note">
                <strong>
                  {paperLabel(paper)}: {o.backlog} due.
                </strong>{' '}
                {outlookText(o)}
              </p>
            ) : null,
          )}
        </details>
      )}

      {optShare.due.length > 0 && (
        <section className="card section options-due">
          <div>
            <span className="options-badge">Not UPSC questions</span>
            <h2>From the options: {optShare.due.length} due</h2>
            <p className="muted small">
              Its own queue, not counted above. It comes {OPT_REVISION_A_DAY} a day, most urgent first, so it does not crowd out your UPSC
              revision.
            </p>
          </div>
          <button className="btn btn-quiet" disabled={!optShare.share.length} onClick={startOptions}>
            {optShare.share.length ? `Revise today's ${optShare.share.length}` : "Today's share is done"}
          </button>
        </section>
      )}

      {sweep.length > 0 && (
        <section className={'card section sweep' + (left !== null && left >= 0 && left <= 45 ? ' is-near' : '')}>
          <h2>Everything I ever got wrong</h2>
          <p>
            {left !== null && left >= 0 && left <= 45
              ? `${left} days to the exam: a good time to go through every question you have ever missed, including ones the ladder has retired.`
              : 'Every question you have ever missed, including ones the ladder has retired. Best done in the last weeks before the exam.'}
          </p>
          <div className="row gap wrap">
            {(['gs', 'csat'] as const).map((p) => {
              const n = sweep.filter((q) => q.paper === p).length
              return n ? (
                <button key={p} className="btn btn-quiet" onClick={() => startSweep(p)}>
                  {p === 'gs' ? 'GS Paper 1' : 'CSAT'} ({n})
                </button>
              ) : null
            })}
          </div>
        </section>
      )}

      <div className="stats">
        <Stat label="In the queue" value={queued.length} sub="Still being revised" to={bankLink({ status: 'revision' })} />
        <Stat label="Retired" value={mastered} sub="Answered right at every step" />
        <Stat label="Bookmarked" value={bookmarked} sub="Open in the bank" to={bankLink({ status: 'bookmarked' })} />
        <Stat label="With notes" value={noted} sub="Open in the bank" to={bankLink({ status: 'noted' })} />
      </div>

      {queued.length > 0 && (
        <section className="card section">
          <h2>The ladder</h2>
          <p className="muted small">Each right answer on its due day moves a question one step up. A wrong answer sends it back to the start.</p>
          <ol className="ladder">
            {INTERVALS.map((d, i) => (
              <li key={d} className={perStep[i] ? 'has' : ''}>
                <strong>{perStep[i]}</strong>
                <span>waiting {d} day{d > 1 ? 's' : ''}</span>
              </li>
            ))}
            <li className={'ladder-done' + (mastered ? ' has' : '')}>
              <strong>{mastered}</strong>
              <span>retired</span>
            </li>
          </ol>
        </section>
      )}

      {queued.length > 0 && (
        <section className="card section">
          <h2>What is coming</h2>
          {days.length === 0 ? (
            <p className="muted">Everything in the queue is due now.</p>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Questions due</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map(([d, n]) => (
                    <tr key={d}>
                      <th scope="row">
                        {d === today + 1
                          ? 'Tomorrow'
                          : dayToDate(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
                      </th>
                      <td>{n}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <p className="muted small">
        CSAT bookmarks and queue: <Link to={bankLink({ paper: 'csat', status: 'revision' })}>open CSAT revision list</Link>.
      </p>
    </div>
  )
}
