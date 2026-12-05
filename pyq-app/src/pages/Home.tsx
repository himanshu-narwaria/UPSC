import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Flame, HeatChip, Ring, SubjectBadge, YearSpark } from '../components/Visuals'
import { paperLabel, useBank } from '../lib/bank'
import { applyFilter, bankLink, DEFAULT_FILTER, dueQuestions } from '../lib/filters'
import { isScorable } from '../lib/scoring'
import { openSession } from '../lib/session'
import { accuracy, pct, tallyBy } from '../lib/stats'
import { summarize, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import { buildMission, daysUntil, DEFAULT_GOAL, greeting, quickSet, reservedPapers, streak } from '../lib/today'
import { backupDue, exportProgress } from '../lib/backup'
import { withTwins } from '../lib/insights'
import { usePractice } from '../lib/usePractice'
import { coverage, daysSincePractised, FINAL_WEEKS_DAYS, nextMock, whenText } from '../lib/plan'
import { nextConcept } from '../lib/concepts'
import StorageWarning from '../components/StorageWarning'
import type { PaperKind } from '../types'

export default function Home() {
  const bank = useBank()
  const progress = useProgress()
  const practise = usePractice()
  // the paper tab is remembered, so a student working on CSAT is not sent back to GS on every visit
  const [paper, setPaperState] = useState<PaperKind>(() => {
    try {
      return localStorage.getItem('pyq-home-paper') === 'csat' ? 'csat' : 'gs'
    } catch {
      return 'gs'
    }
  })
  const [welcomeDone, setWelcomeDone] = useState(() => {
    try {
      return localStorage.getItem('pyq-welcome') === 'done'
    } catch {
      return false
    }
  })
  const dismissWelcome = () => {
    setWelcomeDone(true)
    try {
      localStorage.setItem('pyq-welcome', 'done')
    } catch {
      /* shown again next visit until something is answered */
    }
  }
  const setPaper = (p: PaperKind) => {
    setPaperState(p)
    try {
      localStorage.setItem('pyq-home-paper', p)
    } catch {
      /* the tab is then only remembered until the page closes */
    }
  }

  const goal = progress.settings?.dailyGoal ?? DEFAULT_GOAL
  const st = streak(progress)
  const left = daysUntil(progress.settings?.examDate)
  const final = left !== null && left >= 0 && left <= FINAL_WEEKS_DAYS
  const mission = useMemo(
    () => buildMission(bank, progress, paper, goal, undefined, undefined, final),
    [bank, progress, paper, goal, final],
  )
  const mockPlan = nextMock(bank, progress, paper, left)
  const csatGap = daysSincePractised(progress, 'csat')
  const cover = coverage(bank, progress, paper)
  const session = openSession((id) => bank.byId.has(id))
  const summary = summarize(progress)
  const backup = backupDue(progress)
  const drillDue = Object.values(progress.drill ?? {}).filter((d) => !d.ok).length
  // the repeated concept to do next: one with a wrong answer first, else the most repeated one still open
  const repeat = nextConcept(bank, paper, summary, reservedPapers(bank, progress))
  const repeatYears = repeat ? bank.conceptYears(repeat.concept) : []
  const repeatSet = repeat
    ? [
        ...repeat.state.playable.filter((q) => summary.get(q.id)?.status === 'wrong'),
        ...repeat.state.untried,
      ]
    : []

  const inPaper = useMemo(() => bank.questions.filter((q) => q.paper === paper), [bank, paper])
  const bySubject = tallyBy(inPaper, progress, (q) => q.subject)
  const overall = tallyBy(inPaper, progress, () => 'all').get('all') ?? { total: 0, attempted: 0, correct: 0 }
  const mistakes = applyFilter(bank.questions, { ...DEFAULT_FILTER, paper, status: 'wrong' }, progress)
  const dueCount = dueQuestions(inPaper, progress).length
  const bookmarks = applyFilter(bank.questions, { ...DEFAULT_FILTER, paper, status: 'bookmarked' }, progress)

  const hot = useMemo(() => {
    const out: { subject: string; topic: string; count: number }[] = []
    for (const s of bank.subjectsFor(paper))
      for (const t of s.topics) {
        const count = bank.topicCount(s.id, t.id)
        if (count) out.push({ subject: s.id, topic: t.id, count })
      }
    return out.sort((a, b) => b.count - a.count).slice(0, 6)
  }, [bank, paper])

  const missionTotal = mission.due.length + mission.fresh.length + mission.sweep.length
  const startMission = () => {
    // CSAT maths and reasoning due for revision come back as a fresh problem of the same type
    const { list, twins } = withTwins(
      mission.due,
      bank,
      progress,
      reservedPapers(bank, progress),
      mission.fresh.map((q) => q.id),
    )
    practise([...list, ...mission.fresh, ...mission.sweep], "Today's set", { kind: 'practice', back: '/', twins })
  }
  const goalDone = st.today >= goal

  return (
    <div className="page home">
      <header className="hello">
        <div>
          <p className="eyebrow">{greeting()}</p>
          <h1>{goalDone ? 'Goal done for today.' : st.today ? 'Keep going.' : 'Ready when you are.'}</h1>
          <p className="hello-meta">
            {left !== null && left >= 0 ? (
              <Link to="/me" className="count-pill">
                <strong>{left}</strong> day{left === 1 ? '' : 's'} to the exam
              </Link>
            ) : (
              <Link to="/me" className="count-pill is-quiet">
                Set your exam date
              </Link>
            )}
            <span className={'count-pill streak' + (st.current ? ' is-on' : '')} title={`Best streak: ${st.best} day${st.best === 1 ? '' : 's'}`}>
              <Flame />
              <strong>{st.current}</strong> day streak
              {st.atRisk && <em> · practise today</em>}
            </span>
          </p>
        </div>
        <Link to="/me" className="goal" title="Change your daily goal">
          <Ring value={st.today / goal} size={92} stroke={9} label="Today's goal" className={goalDone ? 'is-done' : ''}>
            <strong>{st.today}</strong>
            <small>of {goal}</small>
          </Ring>
          <span className="goal-label">answered today</span>
        </Link>
      </header>

      <StorageWarning />
      {summary.size === 0 && !welcomeDone && (
        <section className="card welcome" aria-label="How this works">
          <h2>How this works</h2>
          <ul>
            <li>
              <strong>Start today's set.</strong> It picks for you: revision first, then new questions where UPSC asks most.
            </li>
            <li>
              <strong>Pick an answer, then lock it in as Sure, Fairly sure or Guess.</strong> That is how the app knows what to
              bring back for revision, and whether your guesses pay under negative marking.
            </li>
            <li>
              <strong>The three newest years are kept for full mocks</strong> (Mocks tab), so a mock tells you how ready you
              really are.
            </li>
            <li>
              <strong>Your progress lives only in this browser.</strong> Back it up now and then from Me; a reminder comes after
              a week.
            </li>
          </ul>
          <button className="btn" onClick={dismissWelcome}>
            Got it
          </button>
        </section>
      )}

      {summary.size > 0 && (
        <p className="plan-line" aria-label="Where you stand">
          <span>
            <strong>{cover.total ? Math.round((cover.done / cover.total) * 100) : 0}%</strong> of {paperLabel(paper)} tried
          </span>
          <span>
            revision{' '}
            {mission.behindDays ? <strong className="warn">{mission.behindDays} days behind</strong> : <strong>up to date</strong>}
          </span>
          <span>
            CSAT{' '}
            <strong className={csatGap === null || csatGap >= 4 ? 'warn' : ''}>
              {csatGap === null ? 'not started' : csatGap === 0 ? 'today' : csatGap === 1 ? 'yesterday' : `${csatGap} days ago`}
            </strong>
          </span>
          {mockPlan.paper && mockPlan.dueIn !== null && (
            <span>
              next {paper === 'gs' ? 'GS' : 'CSAT'} mock <strong>{whenText(mockPlan.dueIn)}</strong>
            </span>
          )}
        </p>
      )}

      <div className="seg" role="tablist" aria-label="Paper">
        {(['gs', 'csat'] as const).map((p) => (
          <button key={p} role="tab" aria-selected={paper === p} className={paper === p ? 'is-on' : ''} onClick={() => setPaper(p)}>
            {paperLabel(p)}
          </button>
        ))}
      </div>

      {backup.due && (
        <div className="backup-nudge" role="note">
          <span>
            {backup.days === null ? 'You have never backed up your progress.' : `Your last backup was ${backup.days} days ago.`} It lives only in
            this browser.
          </span>
          <button className="btn btn-small" onClick={() => exportProgress(progress)}>
            Back up now
          </button>
        </div>
      )}

      {session && (
        <Link to="/practice" className="continue card">
          <span>
            <span className="eyebrow">Continue where you stopped</span>
            <strong className="truncate">{session.title}</strong>
          </span>
          <span className="continue-count">
            {session.index + 1} / {session.ids.length} →
          </span>
        </Link>
      )}

      {paper === 'gs' && (csatGap === null ? summary.size >= 40 : csatGap >= 4) && (
        <div className="nudge-card card">
          <div>
            <p className="eyebrow">CSAT</p>
            <strong>{csatGap === null ? 'You have not started CSAT yet.' : `You last practised CSAT ${csatGap} days ago.`}</strong>
            <p className="muted small">
              It only has to reach 66 of 200, but that is not automatic: about two thirds of it is maths and reasoning, which fade
              without practice. Twelve minutes keeps it alive.
            </p>
          </div>
          <Link className="btn" to="/mock?test=csat-block">
            CSAT daily block
          </Link>
        </div>
      )}

      <section className="mission card" style={mission.focus ? subjectStyle(mission.focus.subject) : undefined}>
        <div className="mission-head">
          <p className="eyebrow">
            Today's set · {paperLabel(paper)}
            {mission.final && ' · final weeks'}
          </p>
          <h2>{missionTotal ? `${missionTotal} questions, picked for you` : 'Everything here is done'}</h2>
        </div>
        {missionTotal > 0 && (
          <>
            <ol className="mission-steps">
              {mission.due.length > 0 && (
                <li>
                  <span className="step-n">{mission.due.length}</span>
                  <span>
                    <strong>Revise</strong> what is due today
                    <small>
                      Questions you got wrong or guessed, back on schedule, most urgent first.
                      {mission.backlog > mission.due.length && ` ${mission.backlog - mission.due.length} more wait in Revise.`}
                    </small>
                  </span>
                </li>
              )}
              {mission.focus && mission.fresh.length > 0 && (
                <li>
                  <span className="step-n">{mission.fresh.length}</span>
                  <span>
                    <strong>New</strong>, mostly from {bank.topicName(mission.focus.subject, mission.focus.topic)}
                    <small>
                      {mission.reason}
                      {mission.mixed > 0 && ` ${mission.mixed} more are mixed in from topics you have started.`}
                    </small>
                  </span>
                </li>
              )}
              {mission.sweep.length > 0 && (
                <li>
                  <span className="step-n">{mission.sweep.length}</span>
                  <span>
                    <strong>Past mistakes</strong> not yet put right
                    <small>Confident mistakes first, then the newest papers. No new questions in the last {FINAL_WEEKS_DAYS} days.</small>
                  </span>
                </li>
              )}
            </ol>
            {mission.behindDays > 0 && (
              <p className="behind-note">
                Revision is about <strong>{mission.behindDays} days</strong> behind, so today's set brings in only{' '}
                {mission.fresh.length} new question{mission.fresh.length === 1 ? '' : 's'} until it catches up: a mistake left
                for weeks is a mistake made again in the exam. <Link to="/revision">An extra round in Revise</Link> catches up
                sooner.
              </p>
            )}
            <div className="row gap wrap">
              <button className="btn btn-big" onClick={startMission}>
                Start today's set
              </button>
              <button
                className="btn btn-quiet"
                onClick={() => practise(quickSet(inPaper, progress, 10, reservedPapers(bank, progress)), `Quick 10 · ${paperLabel(paper)}`, { back: '/' })}
              >
                Quick 10, any topic
              </button>
            </div>
          </>
        )}
      </section>

      {mockPlan.paper && mockPlan.dueIn !== null && mockPlan.dueIn <= 3 && (
        <div className="nudge-card card">
          <div>
            <p className="eyebrow">Next full mock</p>
            <strong>
              {mockPlan.dueIn === 0 ? 'Due now' : `Due ${whenText(mockPlan.dueIn)}`}: the {mockPlan.paper.year} {paperLabel(paper)}
            </strong>
            <p className="muted small">
              {mockPlan.since === null
                ? 'You have practised enough for a first full paper. Find two quiet hours.'
                : `Your last full ${paper === 'gs' ? 'GS' : 'CSAT'} mock was ${mockPlan.since} days ago; one every ${mockPlan.every} days spreads the unseen papers up to the exam.`}
            </p>
          </div>
          <Link className="btn btn-quiet" to={`/mock?paper=${paper}`}>
            Go to mocks
          </Link>
        </div>
      )}

      <div className="quick">
        <button className="quick-tile" disabled={!mistakes.length} onClick={() => practise(mistakes, `My mistakes · ${paperLabel(paper)}`, { back: '/' })}>
          <strong>{mistakes.length}</strong>
          <span>My mistakes</span>
          <small>{paperLabel(paper)} · redo them now</small>
        </button>
        <Link className="quick-tile" to="/revision">
          <strong>{dueCount}</strong>
          <span>Due for revision</span>
          <small>{paperLabel(paper)} · spaced over 1, 3, 7, 21 days</small>
        </Link>
        <button className="quick-tile" disabled={!bookmarks.length} onClick={() => practise(bookmarks, `Bookmarks · ${paperLabel(paper)}`, { back: '/' })}>
          <strong>{bookmarks.length}</strong>
          <span>Bookmarked</span>
          <small>{paperLabel(paper)} · your saved questions</small>
        </button>
        <Link className="quick-tile quick-drill" to="/drill">
          <strong>{drillDue}</strong>
          <span>Statement drill</span>
          <small>{drillDue ? 'Statements you missed' : 'True or false, 20 at a go'}</small>
        </Link>
      </div>

      {repeat && (
        <div className="nudge-card card repeat-next" style={subjectStyle(repeat.theme.subject)}>
          <div>
            <p className="eyebrow">{repeat.reason === 'fix' ? 'Repeated concept to fix' : 'Most repeated concept still open'}</p>
            <strong>{repeat.concept.name}</strong>
            <p className="muted small">
              UPSC asked it in {repeatYears.length} years ({repeatYears.join(', ')}).{' '}
              {repeat.reason === 'fix'
                ? `You last got ${repeat.state.wrongNow} of its questions wrong.`
                : `${repeat.state.untried.length} of its questions are new to you.`}
            </p>
          </div>
          <div className="row gap wrap">
            <button className="btn btn-quiet" onClick={() => practise(repeatSet, repeat.concept.name, { back: '/' })}>
              Practise {repeatSet.length}
            </button>
            <Link className="btn btn-quiet" to={`/repeats?c=${encodeURIComponent(repeat.concept.id)}`}>
              See the concept
            </Link>
          </div>
        </div>
      )}

      <Link className="options-entry card" to="/options">
        <span className="options-badge">Not UPSC questions</span>
        <strong>From the options</strong>
        <span className="muted small">
          New practice questions made from the options and statements UPSC printed, newest paper first. Kept apart
          from your UPSC progress.
        </span>
      </Link>

      <section className="section-plain">
        <div className="section-head">
          <h2>Subjects</h2>
          <span className="muted small">
            {overall.attempted} of {overall.total} done
            {overall.attempted > 0 && ` · ${pct(accuracy(overall))} right first time`}
          </span>
        </div>
        <div className="subject-grid">
          {bank.subjectsFor(paper).map((s) => {
            const t = bySubject.get(s.id) ?? { total: 0, attempted: 0, correct: 0 }
            if (!t.total) return null
            const acc = accuracy(t)
            return (
              <Link key={s.id} to={`/subject/${s.id}`} className="subject-card card" style={subjectStyle(s.id)}>
                <SubjectBadge id={s.id} />
                <span className="subject-card-main">
                  <strong>{s.name}</strong>
                  <span className="muted small">
                    {t.attempted} / {t.total} done{acc !== null && ` · ${pct(acc)} first try`}
                  </span>
                </span>
                <Ring value={t.total ? t.attempted / t.total : 0} size={44} stroke={5} label={`${s.name} covered`}>
                  <small>{Math.round((t.attempted / Math.max(t.total, 1)) * 100)}%</small>
                </Ring>
              </Link>
            )
          })}
        </div>
      </section>

      <section className="section-plain">
        <div className="section-head">
          <h2>What UPSC asks most</h2>
          <Link to={`/trends${paper === 'csat' ? '?paper=csat' : ''}`} className="small">
            All trends →
          </Link>
        </div>
        <ul className="hot-list card">
          {hot.map((h) => {
            const qs = inPaper.filter((q) => q.subject === h.subject && q.topic === h.topic && isScorable(q))
            const done = qs.filter((q) => summary.has(q.id)).length
            return (
              <li key={h.subject + h.topic} style={subjectStyle(h.subject)}>
                <Link to={bankLink({ paper, subject: h.subject, topic: h.topic })} className="hot-row">
                  <span className="hot-main">
                    <strong>{bank.topicName(h.subject, h.topic)}</strong>
                    <span className="muted small">
                      {bank.subjectById.get(h.subject)?.short} · {done} of {qs.length} done
                    </span>
                  </span>
                  <YearSpark subject={h.subject} topic={h.topic} />
                  <HeatChip subject={h.subject} topic={h.topic} />
                </Link>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
