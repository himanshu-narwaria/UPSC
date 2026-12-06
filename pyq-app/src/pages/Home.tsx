import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Flame, HeatChip, Ring, YearSpark } from '../components/Visuals'
import { paperLabel, useBank } from '../lib/bank'
import { applyFilter, bankLink, DEFAULT_FILTER, dueQuestions } from '../lib/filters'
import { isScorable } from '../lib/scoring'
import { openSession } from '../lib/session'
import { accuracy, pct, tallyBy } from '../lib/stats'
import { summarize, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import { answeredBeforeToday, buildMission, daysUntil, DEFAULT_GOAL, greeting, quickSet, reservedPapers, restedConcept, streak } from '../lib/today'
import { drillPool } from '../lib/statements'
import { backupDue, exportProgress } from '../lib/backup'
import { withTwins } from '../lib/insights'
import { usePractice } from '../lib/usePractice'
import {
  backlogOf,
  catchUpPlan,
  CATCH_UP_DAYS,
  coverage,
  daysSincePractised,
  examPace,
  FINAL_WEEKS_DAYS,
  MAX_EXTRA,
  mockAdds,
  nextMock,
  outlookText,
  plannedMock,
  rankNext,
  revisionOutlook,
  whenText,
  type NextMock,
} from '../lib/plan'
import { unseenTimedOut } from '../lib/mockNotice'
import { useOptShare } from '../lib/useOptShare'
import { saveOptSession } from '../lib/optionSession'
import { useOptProgress } from '../lib/optionStore'
import { mockTitle, sectionPlan } from '../lib/sections'
import StorageWarning from '../components/StorageWarning'
import type { PaperKind } from '../types'

const short = (p: PaperKind) => (p === 'gs' ? 'GS' : 'CSAT')

/** What the plan would have the student sit next: "the 2025 GS Paper 1", or "a GS mixed test". */
function mockName(plan: NextMock, paper: PaperKind): string {
  if (plan.paper) return `the ${plan.paper.year} ${paperLabel(paper)}`
  if (!plan.test) return ''
  const title = sectionPlan(plan.test).title
  return `a ${title.startsWith('GS') ? title : title[0].toLowerCase() + title.slice(1)}`
}

export default function Home() {
  const bank = useBank()
  const progress = useProgress()
  const optProgress = useOptProgress()
  const practise = usePractice()
  const navigate = useNavigate()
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
  // the plan for both papers, whichever tab is open: a student who stays on GS still has CSAT mocks and revision
  const plans = useMemo(
    () => ({ gs: nextMock(bank, progress, 'gs', left, undefined, optProgress), csat: nextMock(bank, progress, 'csat', left, undefined, optProgress) }),
    [bank, progress, left, optProgress],
  )
  const mockPlan = plans[paper]
  const outlook = useMemo(
    () => revisionOutlook(bank, progress, paper, goal, undefined, left, plannedMock(bank, progress, paper, mockPlan)),
    [bank, progress, paper, goal, left, mockPlan],
  )
  const catchUp = catchUpPlan(bank, progress, paper, goal, outlook)
  const pace = examPace(bank, progress, paper, goal, left)
  const csatGap = daysSincePractised(progress, 'csat')
  const csatDue = backlogOf(bank, progress, 'csat')
  const cover = coverage(bank, progress, paper)
  const session = openSession((id) => bank.byId.has(id))
  const summary = summarize(progress)
  const backup = backupDue(progress)
  const drillDue = Object.values(progress.drill ?? {}).filter((d) => !d.ok).length
  const reserved = reservedPapers(bank, progress)
  // statements ready for the drill: those of questions answered before today, not judged yet
  const drillReady = useMemo(() => {
    const unlocked = answeredBeforeToday(progress)
    return drillPool(bank.questions, reserved, (id) => unlocked.has(id)).filter((c) => !progress.drill?.[c.id]).length
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bank, progress])
  const running = progress.mocks.find((m) => !m.submittedAt)
  const optShare = useOptShare(optProgress)
  // a mock whose time ran out while the student was away, scored since: say so until the result is opened
  const timedOut = unseenTimedOut(progress)

  const inPaper = useMemo(() => bank.questions.filter((q) => q.paper === paper), [bank, paper])
  const bySubject = tallyBy(inPaper, progress, (q) => q.subject)
  const overall = tallyBy(inPaper, progress, () => 'all').get('all') ?? { total: 0, attempted: 0, correct: 0 }
  const mistakes = applyFilter(bank.questions, { ...DEFAULT_FILTER, paper, status: 'wrong' }, progress)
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

  // ---- the one thing to do next
  const csatStale = paper === 'gs' && (csatGap === null ? summary.size >= 40 : csatGap >= 4)
  const mockDue = mockPlan.dueIn === 0 && (!!mockPlan.paper || !!mockPlan.test)
  const wellBehind = outlook.behind && mockPlan.behind
  // the five-day plan after a mock leads while it is enough; capped at the most the plan asks for, revision as a whole leads
  const afterMock = !!catchUp.mock && catchUp.left > 0 && catchUp.target < MAX_EXTRA
  const next = rankNext({ mockRunning: !!running, final, afterMock, wellBehind, catchUp: catchUp.left > 0, mockDue, csatStale })
  // new work is kept out of the way while revision is the priority
  const revisionFirst = next === 'revision' || next === 'catch-up' || final

  // the repeated concept to do next: one with a wrong answer first, else the most repeated one still open
  const repeat = revisionFirst ? null : restedConcept(bank, progress, paper, reserved)
  const repeatYears = repeat ? bank.conceptYears(repeat.concept) : []

  const missionTotal = mission.due.length + mission.fresh.length + mission.sweep.length
  const startMission = () => {
    // CSAT maths and reasoning due for revision come back as a fresh problem of the same type
    const { list, twins } = withTwins(mission.due, bank, progress, reserved, mission.fresh.map((q) => q.id))
    practise([...list, ...mission.fresh, ...mission.sweep], "Today's set", { kind: 'practice', back: '/', twins })
  }
  const startExtra = () => {
    const more = dueQuestions(inPaper, progress).slice(catchUp.skip, catchUp.skip + catchUp.left)
    const { list, twins } = withTwins(more, bank, progress, reserved)
    practise(list, 'Extra revision', { kind: 'revision', back: '/', twins })
  }
  const startOptions = () => {
    if (!optShare.share.length) return
    saveOptSession({ title: 'From the options · due for revision', ids: optShare.share, index: 0, answered: {}, back: '/' })
    navigate('/options/practice')
  }
  const goalDone = st.today >= goal
  const adds = mockAdds(bank, progress, paper, mockPlan)
  // a full paper is chosen on the Mocks page; a suggested test opens on its start screen
  const mocksLink = mockPlan.test && !mockPlan.paper ? `/mock?test=${mockPlan.test}` : `/mock?paper=${paper}`

  // headline, reason and (for a mock or CSAT) its own button
  let headline: string
  let why: ReactNode = null
  // the arithmetic behind a revision-first plan: kept, but behind "Why this plan?" so the card reads as what to do
  let whyMore: ReactNode = null
  let lead: ReactNode = null
  if (next === 'resume-mock' && running) {
    headline = `Your ${mockTitle(bank, running)} is still running`
    why = 'Its clock does not stop when you leave. Finish it, or submit what you have, before anything else.'
    lead = (
      <Link className="btn btn-big" to={`/mock/${running.id}`}>
        Go back to it
      </Link>
    )
  } else if (next === 'final') {
    headline = missionTotal ? `${missionTotal} questions for the final weeks` : 'Everything here is done'
    why = `No new questions in the last ${FINAL_WEEKS_DAYS} days: revision, and past mistakes not yet put right.`
  } else if (next === 'revision') {
    headline = `Revision first: ${outlook.backlog} questions are waiting`
    whyMore = outlookText(outlook, mission.fresh.length)
  } else if (next === 'catch-up') {
    headline = catchUp.mock ? 'Catch up after your mock' : 'Revision needs a little more today'
    if (catchUp.mock)
      why = `${mockTitle(bank, catchUp.mock)} put ${catchUp.added} question${catchUp.added === 1 ? '' : 's'} into revision. Day ${catchUp.day} of ${CATCH_UP_DAYS}: today's set, then ${catchUp.left} more, and revision stays in hand.`
    else whyMore = outlookText(outlook, mission.fresh.length)
  } else if (next === 'mock') {
    headline = mockPlan.paper ? `Sit ${mockName(mockPlan, paper)} as a mock` : `Time for ${mockName(mockPlan, paper)}`
    why = mockPlan.paper
      ? `It is due now${mockPlan.since === null ? ': you have practised enough for a first full paper' : `: your last full ${short(paper)} mock was ${mockPlan.since} days ago`}. Find two quiet hours.${adds ? ` Expect about ${adds} of its questions to come back in revision afterwards.` : ''}`
      : `Every ${short(paper)} paper left is one you have largely practised, so a mock on it would measure memory. A timed test on questions you have not tried is the better check.`
    lead = (
      <Link className="btn btn-big" to={mocksLink}>
        {mockPlan.paper ? 'Go to mocks' : 'Open the test'}
      </Link>
    )
  } else if (next === 'csat') {
    headline = 'Twelve minutes of CSAT first'
    why = `${csatGap === null ? 'You have not started CSAT yet.' : `You last practised CSAT ${csatGap} days ago.`} It only has to reach 66 of 200, but about two thirds of it is maths and reasoning, which fade without practice.`
    lead = (
      <Link className="btn btn-big" to="/mock?test=csat-block">
        CSAT daily block
      </Link>
    )
  } else {
    headline = missionTotal ? `${missionTotal} questions, picked for you` : 'Everything here is done'
  }
  // revision behind, but not the headline: still say where it is heading
  const behindNote = outlook.behind && !final && next !== 'revision' && next !== 'catch-up'

  const otherPaper: PaperKind = paper === 'gs' ? 'csat' : 'gs'
  const mockLine = (p: PaperKind) => {
    const plan = plans[p]
    if (!plan.paper && !plan.test) return null
    if (plan.held || (plan.behind && plan.dueIn !== null))
      return (
        <span key={p}>
          next {short(p)} {plan.paper ? 'mock' : 'test'} <strong className="warn">after revision</strong>
        </span>
      )
    if (plan.dueIn === null) return null
    return (
      <span key={p}>
        next {short(p)} {plan.paper ? 'mock' : 'test'} <strong>{whenText(plan.dueIn)}</strong>
      </span>
    )
  }
  // a mock card under the set, unless the mock is already the headline or waits on revision that is not yet due to release it
  const showMockCard = next !== 'mock' && next !== 'resume-mock' && (mockPlan.held || (mockPlan.dueIn !== null && mockPlan.dueIn <= 3 && !(mockPlan.behind && mockPlan.dueIn > 0)))
  const csatPlan = plans.csat
  const csatMockSoon = csatPlan.dueIn !== null && csatPlan.dueIn <= 3 && (!!csatPlan.paper || !!csatPlan.test)
  const showCsatCard = paper === 'gs' && next !== 'csat' && (csatStale || csatDue > 0 || csatMockSoon)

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
        <Link to="/me?at=plan" className="goal" title="Change your daily goal">
          <Ring value={st.today / goal} size={92} stroke={9} label="Today's goal" className={goalDone ? 'is-done' : ''}>
            <strong>{st.today}</strong>
            <small>of {goal}</small>
          </Ring>
          <span className="goal-label">answered today</span>
        </Link>
      </header>

      <StorageWarning />

      <div className="seg" role="tablist" aria-label="Paper">
        {(['gs', 'csat'] as const).map((p) => (
          <button key={p} role="tab" aria-selected={paper === p} className={paper === p ? 'is-on' : ''} onClick={() => setPaper(p)}>
            {paperLabel(p)}
          </button>
        ))}
      </div>

      {timedOut && (
        <div className="card notice timed-out-note" role="note">
          <span>
            <strong>Your {mockTitle(bank, timedOut)} ran out of time</strong> on{' '}
            {new Date(timedOut.submittedAt!).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} and has been scored with the
            answers you had given.
          </span>
          <Link className="btn btn-small" to={`/mock/${timedOut.id}/result`}>
            See the result
          </Link>
        </div>
      )}

      {session && next !== 'resume-mock' && (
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

      <section className={'mission card next-' + next} style={mission.focus ? subjectStyle(mission.focus.subject) : undefined} aria-label="Do this next">
        <div className="mission-head">
          <p className="eyebrow">
            Do this next · {paperLabel(paper)}
            {mission.final && ' · final weeks'}
          </p>
          <h2>{headline}</h2>
          {why && <p className="next-why">{why}</p>}
        </div>
        {lead && (
          <div className="row gap wrap next-lead">
            {lead}
            {missionTotal > 0 && <span className="muted small">then today's set:</span>}
          </div>
        )}
        {missionTotal > 0 && (
          <>
            <ol className="mission-steps">
              {mission.due.length > 0 && (
                <li>
                  <span className="step-n">{mission.due.length}</span>
                  <span>
                    <strong>Revise</strong> what is due
                    <small>
                      {mission.backlog > mission.due.length
                        ? `The most urgent ${mission.due.length} of the ${mission.backlog} due.`
                        : 'Questions you got wrong or guessed, back on schedule.'}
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
                    <small>Mistakes made while "Sure" first, then the newest papers.</small>
                  </span>
                </li>
              )}
            </ol>
            <div className="row gap wrap">
              <button className={'btn btn-big' + (lead ? ' btn-quiet' : '')} onClick={startMission}>
                Start today's set
              </button>
              {catchUp.left > 0 && (
                <button className="btn btn-quiet" onClick={startExtra}>
                  Revise {catchUp.left} more
                </button>
              )}
            </div>
          </>
        )}
        {(whyMore || (behindNote && missionTotal > 0)) && (
          <details className="plan-why">
            <summary>Why this plan?</summary>
            {whyMore && <p className="next-why">{whyMore}</p>}
            {behindNote && missionTotal > 0 && <p className="behind-note">{outlookText(outlook, mission.fresh.length)}</p>}
          </details>
        )}
      </section>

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
        <div className="standing" aria-label="Where you stand">
          <p className="plan-line">
            <span>
              <strong>{cover.total ? Math.round((cover.done / cover.total) * 100) : 0}%</strong> of {paperLabel(paper)} tried
            </span>
            <span>
              revision{' '}
              {outlook.behind ? <strong className="warn">{outlook.backlog} waiting</strong> : <strong>up to date</strong>}
              {/* the Revise tab's count is both papers: say where the rest comes from */}
              {paper === 'gs' && csatDue > 0 && <> (+{csatDue} CSAT)</>}
            </span>
            <span>
              CSAT{' '}
              <strong className={csatGap === null || csatGap >= 4 ? 'warn' : ''}>
                {csatGap === null ? 'not started' : csatGap === 0 ? 'today' : csatGap === 1 ? 'yesterday' : `${csatGap} days ago`}
              </strong>
            </span>
          </p>
          {(mockLine(paper) || mockLine(otherPaper) || (pace && pace.needGoal !== null)) && (
            <details className="plan-more">
              <summary>Mocks and pace</summary>
              {(mockLine(paper) || mockLine(otherPaper)) && (
                <p className="plan-mocks">
                  {mockLine(paper)}
                  {mockLine(otherPaper)}
                </p>
              )}
          {pace && pace.needGoal !== null && (
            <p className="plan-pace">
              At this pace you will have tried about <strong>{Math.round(pace.willReach * 100)}%</strong> of {paperLabel(paper)} before the
              final weeks.{' '}
              {pace.needGoal <= 50 ? (
                <>
                  All of it needs about <strong>{pace.needGoal} answers a day</strong>; your goal is {goal}.{' '}
                </>
              ) : (
                <>All of it would need more than 50 answers a day, so the set takes the topics UPSC asks most first. </>
              )}
              <Link to="/me?at=plan">Change your goal</Link>
            </p>
          )}
            </details>
          )}
        </div>
      )}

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

      {showMockCard && (
        <div className="nudge-card card">
          <div>
            <p className="eyebrow">{mockPlan.paper ? 'Next full mock' : 'Next timed test'}</p>
            {mockPlan.held ? (
              <>
                <strong>On hold for revision: {mockName(mockPlan, paper)}</strong>
                <p className="muted small">
                  It has reached its date, but {mockPlan.backlog} questions are waiting in revision and a mock adds about{' '}
                  {adds || 'as many again'}. Catch up first. In {mockPlan.heldFor} day{mockPlan.heldFor === 1 ? '' : 's'} it is due
                  either way.
                </p>
              </>
            ) : (
              <>
                <strong>
                  {mockPlan.dueIn === 0 ? 'Due now' : `Due ${whenText(mockPlan.dueIn ?? 0)}`}: {mockName(mockPlan, paper)}
                </strong>
                <p className="muted small">
                  {mockPlan.behind
                    ? `Revision is still behind, but this has waited two weeks: sit it when you have two quiet hours, then use the catch-up plan. Expect about ${adds} more questions in revision.`
                    : mockPlan.since === null
                      ? 'You have practised enough for a first full paper. Find two quiet hours.'
                      : `Your last one was ${mockPlan.since} days ago; one every ${mockPlan.every} days spreads them up to the exam.`}
                </p>
              </>
            )}
          </div>
          <Link className="btn btn-quiet" to={mocksLink}>
            {mockPlan.paper ? 'Go to mocks' : 'Open the test'}
          </Link>
        </div>
      )}

      {showCsatCard && (
        <div className="nudge-card card">
          <div>
            <p className="eyebrow">CSAT</p>
            <strong>
              {csatStale
                ? csatGap === null
                  ? 'You have not started CSAT yet.'
                  : `You last practised CSAT ${csatGap} days ago.`
                : csatDue > 0
                  ? `${csatDue} CSAT question${csatDue === 1 ? ' is' : 's are'} due for revision.`
                  : `Next CSAT ${csatPlan.paper ? 'mock' : 'test'} ${whenText(csatPlan.dueIn ?? 0)}.`}
            </strong>
            <p className="muted small">
              {csatStale && csatDue > 0 && `${csatDue} CSAT question${csatDue === 1 ? ' is' : 's are'} due for revision. `}
              {csatDue > 0
                ? 'The 12-minute daily block brings some of it each time, with new questions.'
                : csatStale
                  ? 'It only has to reach 66 of 200, but that is not automatic: about two thirds of it is maths and reasoning, which fade without practice. Twelve minutes keeps it alive.'
                  : ''}
              {csatMockSoon && (csatStale || csatDue > 0) && ` Next CSAT ${csatPlan.paper ? 'mock' : 'test'}: ${whenText(csatPlan.dueIn ?? 0)} (${mockName(csatPlan, 'csat')}).`}
              {csatMockSoon && !csatStale && csatDue === 0 && `It is ${mockName(csatPlan, 'csat')}: find it on the CSAT tab of Mocks.`}
            </p>
          </div>
          <Link className="btn btn-quiet" to="/mock?test=csat-block">
            CSAT daily block
          </Link>
        </div>
      )}

      {repeat && (
        <div className="nudge-card card repeat-next" style={subjectStyle(repeat.theme.subject)}>
          <div>
            <p className="eyebrow">{repeat.reason === 'fix' ? 'Repeated concept to fix' : 'Most repeated concept still open'}</p>
            <strong>
              <Link to={`/repeats?c=${encodeURIComponent(repeat.concept.id)}`}>{repeat.concept.name}</Link>
            </strong>
            <p className="muted small">
              UPSC asked it in {repeatYears.length} years ({repeatYears.join(', ')}).{' '}
              {repeat.reason === 'fix'
                ? `You last got ${repeat.state.wrongNow} of its questions wrong.`
                : `${repeat.state.untried.length} of its questions are new to you.`}
            </p>
          </div>
          <button className="btn btn-quiet" onClick={() => practise(repeat.set, repeat.concept.name, { back: '/' })}>
            Practise {repeat.set.length}
          </button>
        </div>
      )}

      <div className="options-entry card">
        <span className="options-badge">Not UPSC questions</span>
        <Link to="/options" className="options-entry-main">
          <strong>From the options</strong>
          <span className="muted small">
            {optShare.due.length > 0
              ? optShare.share.length > 0
                ? `${optShare.due.length} due for revision; ${optShare.share.length} ${optShare.share.length === 1 ? 'is' : 'are'} today's share.`
                : `Today's share of its revision is done; ${optShare.due.length} more wait.`
              : 'Practice questions made from the options UPSC printed, for every year made so far.'}
          </span>
        </Link>
        {optShare.share.length > 0 && (
          <button className="btn btn-quiet btn-small" onClick={startOptions}>
            From the options: {optShare.share.length} due
          </button>
        )}
      </div>

      <div className={'quick' + (bookmarks.length ? '' : ' is-3')}>
        <button className="quick-tile" disabled={!mistakes.length} onClick={() => practise(mistakes, `My mistakes · ${paperLabel(paper)}`, { back: '/' })}>
          {/* an empty tile says what will fill it, not a big 0 */}
          {mistakes.length ? <strong>{mistakes.length}</strong> : <strong className="is-quiet">None yet</strong>}
          <span>My mistakes</span>
          <small>{mistakes.length ? 'last answer wrong' : 'wrong answers gather here'}</small>
        </button>
        {bookmarks.length > 0 && (
          <button className="quick-tile" onClick={() => practise(bookmarks, `Bookmarks · ${paperLabel(paper)}`, { back: '/' })}>
            <strong>{bookmarks.length}</strong>
            <span>Bookmarked</span>
            <small>{paperLabel(paper)} · your saved questions</small>
          </button>
        )}
        <Link className="quick-tile quick-drill" to="/drill">
          {drillDue ? (
            <strong>{drillDue}</strong>
          ) : drillReady ? (
            <strong>{drillReady}</strong>
          ) : (
            <strong className="is-quiet">Soon</strong>
          )}
          <span>Statement drill</span>
          <small>{drillDue ? 'statements you missed' : drillReady ? 'statements ready, true or false' : 'opens as you answer questions'}</small>
        </Link>
        <button
          className="quick-tile"
          onClick={() => practise(quickSet(inPaper, progress, 10, reserved), `Quick 10 · ${paperLabel(paper)}`, { back: '/' })}
        >
          <strong>10</strong>
          <span>Quick 10</span>
          <small>any topic, untried</small>
        </button>
      </div>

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
                <span className="subject-card-main">
                  <strong>{s.name}</strong>
                  <span className="muted small">
                    {t.attempted ? (
                      <>
                        {t.attempted} / {t.total} done{acc !== null && ` · ${pct(acc)} first try`}
                      </>
                    ) : (
                      `${t.total} questions, none tried yet`
                    )}
                  </span>
                </span>
                {/* a ring at 0% says nothing: it appears with the first answer */}
                {t.attempted > 0 && (
                  <Ring value={t.attempted / t.total} size={44} stroke={5} label={`${s.name} covered`}>
                    <small>{Math.round((t.attempted / Math.max(t.total, 1)) * 100)}%</small>
                  </Ring>
                )}
              </Link>
            )
          })}
        </div>
      </section>

      {/* a duplicate of Trends: open for a first look, folded once the student is under way */}
      <details className="section-plain fold" open={summary.size < 40}>
        <summary className="section-head">
          <h2>What UPSC asks most</h2>
          <span className="muted small fold-hint">six topics</span>
        </summary>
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
        <p className="small">
          <Link to={`/trends${paper === 'csat' ? '?paper=csat' : ''}`}>All trends →</Link>
        </p>
      </details>
    </div>
  )
}
