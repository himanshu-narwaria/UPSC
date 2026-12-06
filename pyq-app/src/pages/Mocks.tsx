import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { paperLabel, useBank } from '../lib/bank'
import { GS_CUTOFF } from '../lib/cutoffs'
import { CSAT_QUALIFYING, fmtMarks, MARKS, scoreMock } from '../lib/scoring'
import { freshScore, seenBefore } from '../lib/seen'
import { MockHistory } from '../components/Insights'
import { unseenTimedOut } from '../lib/mockNotice'
import { Modal } from '../components/Modal'
import { actions, summarize, useProgress } from '../lib/store'
import { daysUntil, DEFAULT_GOAL, reservedPapers, setShape } from '../lib/today'
import { useOptProgress } from '../lib/optionStore'
import { backlogOf, CATCH_UP_DAYS, expectedMockRevision, nextMock, READY_FOR_MOCK, whenText } from '../lib/plan'
import { buildSection, mockQuestions, mockTitle, SECTIONS, sectionDurationMs, sectionMark, type SectionPlan } from '../lib/sections'
import type { MockSession, PaperInfo, PaperKind } from '../types'
import { assetUrl } from '../lib/bank'
// written by scripts/mock-build.mjs with the papers themselves (public/mock-papers/), so the list matches them
import comingPapers from '../data/mock-papers.json'

/** The mark a score is measured against: that year's GS cut-off, or the CSAT qualifying mark. */
export function passMark(p: { year: number; paper: PaperKind }): number | null {
  return p.paper === 'csat' ? CSAT_QUALIFYING : (GS_CUTOFF[p.year] ?? null)
}

export default function Mocks() {
  const bank = useBank()
  const progress = useProgress()
  const opt = useOptProgress()
  const navigate = useNavigate()
  // ?test=csat-block (from Today) opens that test's start screen
  const [params] = useSearchParams()
  const asked = SECTIONS.find((t) => t.kind === params.get('test')) ?? null
  const [paper, setPaper] = useState<PaperKind>(asked?.paper ?? (params.get('paper') === 'csat' ? 'csat' : 'gs'))
  const [starting, setStarting] = useState<PaperInfo | null>(null)
  const [startingTest, setStartingTest] = useState<SectionPlan | null>(asked)

  const running = progress.mocks.filter((m) => !m.submittedAt)
  const byPaper = new Map<string, MockSession[]>()
  for (const m of progress.mocks) {
    if (!m.submittedAt) continue
    byPaper.set(m.paperKey, [...(byPaper.get(m.paperKey) ?? []), m])
  }
  const scoreOf = (m: MockSession) => scoreMock(bank.byPaperKey.get(m.paperKey) ?? [], m.answers, m.confidence).score

  const papers = bank.papers.filter((p) => p.paper === paper)
  const reserved = reservedPapers(bank, progress)
  const cleared = papers.filter((p) => {
    const mark = passMark(p)
    return mark !== null && (byPaper.get(p.key) ?? []).some((m) => scoreOf(m) >= mark)
  }).length
  const sat = papers.filter((p) => byPaper.has(p.key)).length

  const begin = (p: PaperInfo) => {
    setStarting(null)
    navigate('/mock/' + actions.startMock(p.key).id)
  }
  const beginTest = (plan: SectionPlan) => {
    setStartingTest(null)
    const qs = buildSection(bank, progress, plan.kind, reserved)
    if (!qs.length) return
    const m = actions.startMock(`section-${plan.paper}`, {
      ids: qs.map((q) => q.id),
      section: plan.kind,
      title: plan.title,
      durationMs: sectionDurationMs(qs, plan.paper),
    })
    navigate('/mock/' + m.id)
  }
  const tests = SECTIONS.filter((t) => t.paper === paper)
  const timedOut = unseenTimedOut(progress)
  // what the plan on Today says about this paper's next mock, so the two screens agree
  const plan = nextMock(bank, progress, paper, daysUntil(progress.settings?.examDate), undefined, opt)
  const goal = progress.settings?.dailyGoal ?? DEFAULT_GOAL
  const backlog = backlogOf(bank, progress, paper)
  const answered = summarize(progress).size
  const kind = paper === 'gs' ? 'GS' : 'CSAT'
  // AI-written papers for exams still to come, on the tab of their kind (the list is sorted by year, then id)
  const coming = comingPapers.filter((c) => (c.paper ?? 'gs') === paper)
  /** what sitting `count` questions will bring: new revision, and the extra a day that clears it in five days */
  const cost = (count: number) => {
    const adds = expectedMockRevision(bank, progress, paper, count)
    const beyond = Math.max(0, backlog + adds - setShape(goal, backlog + adds).revision)
    return { adds, extra: Math.ceil(beyond / CATCH_UP_DAYS) }
  }
  const lastTest = (kind: SectionPlan['kind']) => [...progress.mocks].reverse().find((m) => m.section === kind && m.submittedAt)

  return (
    <div className="page">
      <h1>Mocks and timed tests</h1>
      <p className="lede">
        Sit a real paper as it was set: two hours, no answers until you submit, UPSC's marking.{' '}
        {paper === 'gs'
          ? 'Your score is measured against that year’s actual General-category cut-off.'
          : `CSAT is qualifying: you need ${CSAT_QUALIFYING} of 200.`}
      </p>

      <div className="row gap wrap between">
        <div className="seg" role="tablist" aria-label="Paper">
          {(['gs', 'csat'] as const).map((p) => (
            <button key={p} role="tab" aria-selected={paper === p} className={paper === p ? 'is-on' : ''} onClick={() => setPaper(p)}>
              {paperLabel(p)}
            </button>
          ))}
        </div>
        <span className="muted small">
          {sat} of {papers.length} sat · {cleared} cleared
        </span>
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

      {running.length > 0 && (
        <div className="card notice">
          <strong>A mock is in progress and its clock is running.</strong>
          <span className="row gap wrap">
            {running.map((m) => (
              <Link key={m.id} to={'/mock/' + m.id} className="btn btn-small">
                Resume {mockTitle(bank, m)}
              </Link>
            ))}
          </span>
        </div>
      )}

      {coming.length > 0 && (
        <section className="card section coming-papers" aria-labelledby="coming-papers">
          <h2 id="coming-papers">Mock papers for the coming exams</h2>
          <p className="muted small">
            {paper === 'gs'
              ? "AI-written GS papers built from the pattern of the real ones. They do not predict UPSC's questions: about three in four sit on a concept UPSC has asked before and ask a fact it has not."
              : 'AI-written CSAT papers with the parts, question types and level of the 2022-2026 papers, and a worked solution for every question.'}{' '}
            Each opens as a page of its own, with its own clock, and keeps its answers apart from your progress here.
          </p>
          <div className="test-grid">
            {coming.map((c) => (
              <div key={c.id} className="test-card">
                <strong>
                  Prelims {c.year}
                  {coming.filter((x) => x.year === c.year).length > 1 &&
                    ` · paper ${coming.filter((x) => x.year === c.year).findIndex((x) => x.id === c.id) + 1}`}
                </strong>
                <span className="muted small">
                  {c.questions} questions, 2 hours.{' '}
                  {c.early
                    ? 'Early edition: its questions on the news will be replaced before that exam.'
                    : `Facts checked ${c.factsCheckedOn}.`}
                </span>
                <a className="btn btn-small btn-quiet" href={assetUrl(`mock-papers/${c.id}.html`)}>
                  Open the paper
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card section timed-tests">
        <h2>Timed tests</h2>
        <p className="muted small">
          Shorter tests at the exam's pace ({paper === 'gs' ? '72 seconds' : '90 seconds'} a question), on questions you have not
          tried yet, outside the papers kept for full mocks. Scored the UPSC way and measured against{' '}
          {paper === 'gs' ? 'the recent cut-offs as a share of the marks' : "CSAT's qualifying third"}.
          {paper === 'csat' && ' The daily block is the exception: when CSAT revision is due, about half of the block is that.'}
        </p>
        <div className="test-grid">
          {tests.map((t) => {
            const last = lastTest(t.kind)
            const lastQs = last ? mockQuestions(bank, last) : []
            const lastScore = last ? scoreMock(lastQs, last.answers, last.confidence) : null
            const open = running.find((m) => m.section === t.kind)
            return (
              <div key={t.kind} className="test-card">
                <strong>{t.title}</strong>
                <span className="muted small">{t.blurb}</span>
                {last && lastScore && (
                  <Link className="small" to={`/mock/${last.id}/result`}>
                    Last: {fmtMarks(lastScore.score)} of {fmtMarks(lastScore.max)}
                    {lastScore.score >= sectionMark(t.paper, lastScore.max) ? ' · at the mark' : ' · below the mark'}
                  </Link>
                )}
                {open ? (
                  <Link className="btn btn-small" to={'/mock/' + open.id}>
                    Resume
                  </Link>
                ) : (
                  <button className="btn btn-small btn-quiet" onClick={() => setStartingTest(t)}>
                    Start
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </section>

      <h2 className="h2-papers">Full papers</h2>

      <p className={'mock-plan' + (plan.held || plan.behind ? ' is-held' : '')} aria-label="Your plan">
        <strong>Your plan: </strong>
        {plan.held ? (
          <>
            the {plan.paper ? `${plan.paper.year} ${paperLabel(paper)}` : 'next timed test'} has reached its date, but{' '}
            <strong>{plan.backlog} questions are waiting in revision</strong> and a mock adds more. Catch up first (Today shows how); in{' '}
            {plan.heldFor} day{plan.heldFor === 1 ? '' : 's'} it is due either way.
          </>
        ) : plan.paper && plan.dueIn !== null ? (
          <>
            next is the <strong>{plan.paper.year} {paperLabel(paper)}</strong>, due <strong>{whenText(plan.dueIn)}</strong>
            {plan.behind && plan.dueIn === 0 ? `. Revision is behind (${plan.backlog} waiting), so plan the catch-up that follows it` : ''}. Papers kept
            for mocks come first, oldest first; the newest is saved for last.
          </>
        ) : plan.paper ? (
          <>
            your first full {kind} mock comes after about {READY_FOR_MOCK} answers (you have {answered}). It will be the {plan.paper.year} paper.
          </>
        ) : plan.test ? (
          <>
            every {kind} paper you have not sat is one you have largely practised, so a full mock on it would measure memory. The better check
            now is a <strong>{SECTIONS.find((t) => t.kind === plan.test)?.title ?? 'timed test'}</strong>
            {plan.dueIn !== null ? `, due ${whenText(plan.dueIn)}` : ''}: it takes questions you have not tried.
          </>
        ) : (
          <>every {kind} paper has been sat.</>
        )}
      </p>

      <MockHistory
        rows={progress.mocks
          .filter((m) => m.submittedAt && bank.paperByKey.get(m.paperKey)?.paper === paper)
          .sort((a, b) => a.submittedAt! - b.submittedAt!)
          .map((m) => {
            const info = bank.paperByKey.get(m.paperKey)!
            const qs = bank.byPaperKey.get(m.paperKey) ?? []
            return {
              id: m.id,
              date: m.submittedAt!,
              name: `${info.year} ${paperLabel(info.paper)}`,
              score: scoreOf(m),
              mark: passMark(info),
              fresh: freshScore(qs, progress, m, opt).per200,
            }
          })}
      />

      <div className="mock-grid">
        {papers.map((p) => {
          const past = byPaper.get(p.key) ?? []
          const best = past.length ? Math.max(...past.map(scoreOf)) : null
          const last = past[past.length - 1]
          const mark = passMark(p)
          const open = running.find((m) => m.paperKey === p.key)
          const state = best === null ? 'new' : mark !== null && best >= mark ? 'cleared' : 'tried'
          const qs = bank.byPaperKey.get(p.key) ?? []
          const seen = seenBefore(qs, progress, Infinity, opt).size
          const viaOptions = seen - seenBefore(qs, progress).size
          const seenShare = qs.length ? seen / qs.length : 0
          const how = viaOptions > 0 ? ` (${viaOptions === seen ? 'all' : viaOptions} through From the options)` : ''
          return (
            <article key={p.key} className={'mock-card card is-' + state}>
              <header>
                <span className="mock-year">{p.year}</span>
                {state === 'cleared' && <span className="stamp stamp-good">Cleared</span>}
                {state === 'tried' && mark !== null && <span className="stamp stamp-warn">Not yet</span>}
              </header>
              <p className="mock-mark muted small">
                {mark === null
                  ? 'Cut-off not announced yet'
                  : p.paper === 'gs'
                    ? `Cut-off that year: ${fmtMarks(mark)}`
                    : `Qualifying: ${mark}`}
              </p>
              {reserved.has(p.key) ? (
                <p className={'mock-fresh small' + (seenShare >= 0.2 ? ' is-warn' : '')}>
                  Kept out of daily practice until you sit it{seen > 0 && ` · ${seen} met already${how}`}
                </p>
              ) : (
                seen > 0 &&
                best === null && (
                  <p className={'mock-fresh small' + (seenShare >= 0.2 ? ' is-warn' : '')}>
                    You have already met {seen} of its {qs.length} questions{how}
                    {seenShare >= 0.2 && ', so a mock will overstate your readiness'}
                  </p>
                )
              )}
              {best !== null && (
                <div className="mock-best">
                  <span className="score-bar" aria-hidden>
                    <i style={{ width: `${Math.max(0, Math.min(100, (best / 200) * 100))}%` }} />
                    {mark !== null && <b style={{ left: `${(mark / 200) * 100}%` }} />}
                  </span>
                  <span>
                    <strong>{fmtMarks(best)}</strong>
                    <span className="muted"> best of {past.length}</span>
                  </span>
                </div>
              )}
              <div className="row gap wrap">
                {open ? (
                  <Link className="btn btn-small" to={'/mock/' + open.id}>
                    Resume
                  </Link>
                ) : (
                  <button className={'btn btn-small' + (past.length ? ' btn-quiet' : '')} onClick={() => setStarting(p)}>
                    {past.length ? 'Sit again' : 'Sit this paper'}
                  </button>
                )}
                {last && (
                  <Link className="btn btn-small btn-quiet" to={`/mock/${last.id}/result`}>
                    Last result
                  </Link>
                )}
              </div>
            </article>
          )
        })}
      </div>

      {startingTest && (
        <Modal label="Before you start" onClose={() => setStartingTest(null)}>
          <div className="modal modal-small">
            <div className="pad">
              <p className="eyebrow">Timed test · {paperLabel(startingTest.paper)}</p>
              <h2>{startingTest.title}</h2>
              <ul className="rules">
                <li>
                  <strong>{startingTest.blurb}.</strong> The clock starts when you press the button and keeps running if you close
                  the app.
                </li>
                <li>
                  <strong>+{MARKS[startingTest.paper]}</strong> for a right answer, <strong>−{fmtMarks(MARKS[startingTest.paper] / 3)}</strong>{' '}
                  for a wrong one, nothing for a blank.
                </li>
                <li>No answers until you submit. Afterwards, a fix set takes you through what you missed.</li>
                {startingTest.kind !== 'csat-block' && cost(startingTest.size).adds >= 3 && (
                  <li>
                    Expect about <strong>{cost(startingTest.size).adds}</strong> of its questions to come back in revision.
                  </li>
                )}
              </ul>
              <div className="row gap wrap">
                <button className="btn btn-big" onClick={() => beginTest(startingTest)}>
                  Start the clock
                </button>
                <button className="btn btn-quiet" onClick={() => setStartingTest(null)}>
                  Not now
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {starting && (
        <Modal label="Before you start" onClose={() => setStarting(null)}>
          <div className="modal modal-small">
            <div className="pad">
              <p className="eyebrow">
                {starting.year} · {paperLabel(starting.paper)}
              </p>
              <h2>Before the clock starts</h2>
              <ul className="rules">
                <li>
                  <strong>{starting.questionCount} questions, 2 hours.</strong> The timer starts when you press the button and
                  keeps running even if you close the app.
                </li>
                <li>
                  <strong>+{MARKS[starting.paper]}</strong> for a right answer, <strong>−{fmtMarks(MARKS[starting.paper] / 3)}</strong>{' '}
                  for a wrong one, nothing for a blank.
                </li>
                <li>No answers or explanations until you submit. You can mark questions to review and change answers freely.</li>
                <li>Find two quiet hours first. A half-attempted mock tells you little.</li>
                <li className="mock-cost">
                  <strong>What it brings:</strong> about {cost(starting.questionCount).adds} of its questions will come back in revision (every
                  wrong answer and guess){backlog > 0 ? `, on top of the ${backlog} waiting now` : ''}.{' '}
                  {cost(starting.questionCount).extra > 0
                    ? `Plan about ${cost(starting.questionCount).extra} extra revision answers a day for the ${CATCH_UP_DAYS} days after; Today will show them.`
                    : "Today's set will absorb them."}
                </li>
              </ul>
              <div className="row gap wrap">
                <button className="btn btn-big" onClick={() => begin(starting)}>
                  Start the 2-hour timer
                </button>
                <button className="btn btn-quiet" onClick={() => setStarting(null)}>
                  Not now
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
