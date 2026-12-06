import { useEffect } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { markResultSeen } from '../lib/mockNotice'
import { Stat } from '../components/Bars'
import { MockAnalysis } from '../components/Insights'
import { Confetti, Ring } from '../components/Visuals'
import { useBank } from '../lib/bank'
import { CSAT_QUALIFYING, fmtMarks, isScorable, judge, scoreMock, type ScoreBucket } from '../lib/scoring'
import { okToReplace, startSession, type Session } from '../lib/session'
import { CONFIDENCE_LABEL, pct } from '../lib/stats'
import { actions, useProgress } from '../lib/store'
import { freshScore } from '../lib/seen'
import { useOptProgress } from '../lib/optionStore'
import { backlogOf, CATCH_UP_DAYS, mockRevision } from '../lib/plan'
import { dayNumber } from '../lib/srs'
import { DEFAULT_GOAL, setShape } from '../lib/today'
import { mockPaper, mockQuestions, mockTitle, sectionMark } from '../lib/sections'
import { usePractice } from '../lib/usePractice'
import type { Question } from '../types'
import { passMark } from './Mocks'

function minutes(ms: number): string {
  const m = Math.round(ms / 60000)
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`
}

function Row({ label, b }: { label: string; b: ScoreBucket }) {
  const attempted = b.correct + b.wrong
  return (
    <tr>
      <th scope="row">{label}</th>
      <td>{b.correct}</td>
      <td>{b.wrong}</td>
      <td className="narrow-hide">{b.blank}</td>
      <td className="narrow-hide">{attempted ? pct(b.correct / attempted) : '–'}</td>
      <td className="num-strong">
        {fmtMarks(b.score)} <span className="muted">/ {fmtMarks(b.max)}</span>
      </td>
    </tr>
  )
}

export default function MockResult() {
  const { id = '' } = useParams()
  const bank = useBank()
  const progress = useProgress()
  const opt = useOptProgress()
  const navigate = useNavigate()
  const practise = usePractice()
  const mock = progress.mocks.find((m) => m.id === id)
  // opening a result puts away the "ran out of time while you were away" notice on Today and Mocks
  const submitted = !!mock?.submittedAt
  useEffect(() => {
    if (submitted) markResultSeen(id)
  }, [id, submitted])
  if (!mock) return <Navigate to="/mock" replace />
  if (!mock.submittedAt) return <Navigate to={'/mock/' + id} replace />

  const questions = mockQuestions(bank, mock)
  const isTest = !!mock.section
  const info = isTest ? undefined : bank.paperByKey.get(mock.paperKey)
  const paper = mockPaper(bank, mock)
  const s = scoreMock(questions, mock.answers, mock.confidence)
  const shaky = questions.filter((q) => q.answerStatus === 'unverified' || q.answerStatus === 'single-source').length
  const provisional = questions.some((q) => q.answerStatus === 'provisional')

  const review = (list: Question[], title: string) => {
    if (!list.length) return
    const answered: Session['answered'] = {}
    for (const q of list) {
      const marks = mock.marks?.[q.id]
      // statements judged in the mock show in review even when the question was left blank
      if (mock.answers[q.id] || marks) {
        answered[q.id] = { choice: mock.answers[q.id] ?? null, confidence: mock.confidence[q.id] ?? null, ...(marks ? { marks } : {}) }
      }
    }
    if (!okToReplace()) return
    startSession({ kind: 'review', title, ids: list.map((q) => q.id), answered, back: `/mock/${id}/result` })
    navigate('/practice')
  }
  const wrong = questions.filter((q) => judge(q, mock.answers[q.id]) === false)
  const blank = questions.filter((q) => !mock.answers[q.id] && isScorable(q))
  const name = mockTitle(bank, mock)
  const mark = isTest ? sectionMark(paper, s.max) : info ? passMark(info) : null
  // the questions to work on straight away: wrong ones, and right ones that were only guesses
  const toFix = questions.filter(
    (q) => judge(q, mock.answers[q.id]) === false || (judge(q, mock.answers[q.id]) === true && mock.confidence[q.id] === 'guess'),
  )
  const cleared = mark !== null && s.score >= mark
  const fresh = freshScore(questions, progress, mock, opt)
  const seenShare = fresh.total ? fresh.seen / fresh.total : 0
  // "You had already met 40 of these 100 questions before this mock (38 of them through From the options)."
  const met = `You had already met ${fresh.seen} of these ${fresh.total} questions before this mock${
    fresh.viaOptions > 0 ? ` (${fresh.viaOptions === fresh.seen ? 'all' : fresh.viaOptions} of them through From the options)` : ''
  }.`
  // the revision this mock brings, and the catch-up that keeps it from piling up (shown for five days)
  const added = mockRevision(questions, mock)
  const daysSince = dayNumber() - dayNumber(mock.submittedAt)
  const goal = progress.settings?.dailyGoal ?? DEFAULT_GOAL
  const backlog = backlogOf(bank, progress, paper)
  const waiting = backlog + (daysSince === 0 ? added : 0)
  const extraADay = Math.ceil(Math.max(0, waiting - setShape(goal, waiting).revision) / CATCH_UP_DAYS)
  // with a fifth or more of the paper already practised, the raw score mostly measures memory
  const overstated = seenShare >= 0.2
  const confRows = (['sure', 'fair', 'guess', 'unmarked'] as const).filter((l) => s.byConfidence[l].counted > 0)
  // under a fifth of the paper answered, a score and a verdict would mislead: say so and offer to throw it away
  const answeredCount = s.correct + s.wrong
  const tooShort = s.counted > 0 && answeredCount / s.counted < 0.2
  const subjectRows = bank.subjectsFor(paper).filter((sub) => s.bySubject[sub.id])
  const shownSubjects = subjectRows.filter((sub) => s.bySubject[sub.id].correct + s.bySubject[sub.id].wrong > 0)
  const scorePct = Math.max(0, Math.min(100, (s.score / Math.max(s.max, 1)) * 100))
  const discard = () => {
    if (window.confirm(`Discard this ${isTest ? 'test' : 'mock'}? Its answers will be deleted and it will not count anywhere.`)) {
      actions.deleteMock(id)
      navigate('/mock')
    }
  }

  return (
    <div className="page">
      <p className="eyebrow">
        <Link to="/mock">Mocks</Link> · {name} · {new Date(mock.submittedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
      </p>
      {tooShort ? (
        <section className="card result-hero is-short">
          <Ring value={answeredCount / s.counted} size={148} stroke={13} label="Questions answered">
            <strong className="hero-number">{answeredCount}</strong>
            <small>of {s.counted} answered</small>
          </Ring>
          <div className="result-hero-main">
            <h1>Too short to measure</h1>
            <p>
              You answered {answeredCount} of the {s.counted} questions. A score on so little of the {isTest ? 'test' : 'paper'} says nothing
              about the exam, so there is no verdict and no cut-off comparison.
            </p>
            <p className="muted small">
              Keep it and the answers you gave still come back in revision. Discard it and it is as if you never sat it.
            </p>
            <div className="row gap wrap">
              <button className="btn btn-quiet" onClick={discard}>
                Discard this {isTest ? 'test' : 'mock'}
              </button>
              <Link className="btn" to="/mock">
                Back to Mocks
              </Link>
            </div>
          </div>
        </section>
      ) : (
      <section className={'card result-hero' + (cleared ? ' is-cleared' : '')}>
        {cleared && <Confetti />}
        <Ring value={Math.max(0, s.score) / Math.max(s.max, 1)} size={148} stroke={13} label="Score out of 200" className={cleared ? 'is-done' : ''}>
          <strong className="hero-number">{fmtMarks(s.score)}</strong>
          <small>of {fmtMarks(s.max)}</small>
        </Ring>
        <div className="result-hero-main">
          <h1>
            {mark === null
              ? 'Paper submitted'
              : cleared
                ? overstated
                  ? `Above the mark, but you had met ${Math.round(seenShare * 100)}% of this ${isTest ? 'test' : 'paper'} before`
                  : paper === 'csat'
                    ? isTest
                      ? 'At the qualifying share'
                      : 'Qualified'
                    : isTest
                      ? 'At the cut-off rate'
                      : 'You would have cleared it'
                : paper === 'csat'
                  ? isTest
                    ? 'Below the qualifying share this time'
                    : 'Not qualified this time'
                  : isTest
                    ? 'Below the cut-off rate this time'
                    : 'Short of the cut-off this time'}
          </h1>
          {mark !== null ? (
            <>
              <p>
                {isTest
                  ? paper === 'csat'
                    ? `CSAT needs a third of the marks (${CSAT_QUALIFYING} of 200); here that is ${fmtMarks(mark)} of ${fmtMarks(s.max)}.`
                    : `Recent GS cut-offs averaged ${Math.round((mark / Math.max(s.max, 1)) * 200)} of 200; here that is ${fmtMarks(mark)} of ${fmtMarks(s.max)}.`
                  : paper === 'csat'
                    ? `CSAT needs ${CSAT_QUALIFYING} marks.`
                    : `The General-category cut-off in ${info?.year} was ${fmtMarks(mark)}.`}{' '}
                You are{' '}
                <strong>
                  {fmtMarks(Math.abs(s.score - mark))} {s.score >= mark ? 'above' : 'below'}
                </strong>{' '}
                it.
              </p>
              <div className="cut-bar" role="img" aria-label={`Your score ${fmtMarks(s.score)} against the mark of ${fmtMarks(mark)}, out of ${fmtMarks(s.max)}`}>
                <i style={{ width: `${scorePct}%` }} />
                <b style={{ left: `${(mark / Math.max(s.max, 1)) * 100}%` }}>
                  <span>{fmtMarks(mark)}</span>
                </b>
                {/* your score, drawn even when it is at or below zero and the fill has no width */}
                <em className="cut-you" style={{ left: `${scorePct}%` }}>
                  <span className={scorePct < 12 ? 'at-start' : scorePct > 88 ? 'at-end' : undefined}>
                    You {fmtMarks(s.score)}
                  </span>
                </em>
              </div>
              {fresh.seen > 0 && isTest && (
                <div className={'fresh-note' + (overstated ? ' is-warn' : '')}>
                  <strong>
                    {fresh.seen} of these {fresh.total} questions were ones you had practised
                  </strong>{' '}
                  {mock.section === 'csat-block'
                    ? '(the daily block brings back CSAT revision that is due), so part of this score is revision.'
                    : '(the test takes untried questions first and had run short), so the score flatters you a little.'}
                </div>
              )}
              {fresh.seen > 0 && !isTest && (
                <div className={'fresh-note' + (overstated ? ' is-warn' : '')}>
                  <strong>{met}</strong>{' '}
                  {fresh.per200 === null
                    ? 'Every question was one you had seen, so this score measures memory, not readiness.'
                    : `On the ${fresh.total - fresh.seen} that were new to you, you scored ${fmtMarks(fresh.score)} of ${fmtMarks(fresh.max)}: a rate of ${fmtMarks(fresh.per200)} out of 200, which is ${
                        fresh.per200 >= mark ? `${fmtMarks(fresh.per200 - mark)} above` : `${fmtMarks(mark - fresh.per200)} below`
                      } the mark. That is the better guide to the real exam.`}
                </div>
              )}
              {!cleared && s.wrong > 0 && (
                <p className="muted small">
                  Wrong answers cost you {fmtMarks((s.wrong * (s.max / Math.max(s.counted, 1))) / 3)} marks. Without them your score
                  would be {fmtMarks(s.score + (s.wrong * (s.max / Math.max(s.counted, 1))) / 3)}.
                </p>
              )}
            </>
          ) : (
            <>
              <p className="muted">UPSC has not announced the cut-off for this paper yet.</p>
              {fresh.seen > 0 && (
                <div className={'fresh-note' + (overstated ? ' is-warn' : '')}>
                  <strong>{met}</strong>{' '}
                  {fresh.per200 === null
                    ? 'Every question was one you had seen, so this score measures memory, not readiness.'
                    : `On the ${fresh.total - fresh.seen} that were new to you, you scored at a rate of ${fmtMarks(fresh.per200)} out of 200. That is the better guide to the real exam.`}
                </div>
              )}
            </>
          )}
        </div>
      </section>
      )}

      <div className="stats">
        <Stat label="Correct" value={s.correct} sub={`+${fmtMarks(s.correct * (s.max / Math.max(s.counted, 1)))} marks`} />
        <Stat label="Wrong" value={s.wrong} sub={`−${fmtMarks(s.wrong * (s.max / Math.max(s.counted, 1)) / 3)} marks`} />
        <Stat label="Left blank" value={s.blank} sub="No marks, no penalty" />
        <Stat label="Time used" value={minutes(mock.submittedAt - mock.startedAt)} sub={`of ${minutes(mock.durationMs)}`} />
      </div>

      {(s.dropped > 0 || shaky > 0 || provisional) && (
        <p className="muted small">
          {s.dropped > 0 && `${s.dropped} question${s.dropped > 1 ? 's were' : ' was'} dropped by UPSC and not scored. `}
          {provisional && 'Scored against UPSC’s provisional key; the final key may change a few answers. '}
          {provisional &&
            info?.year === 2026 &&
            'Candidates have challenged up to 27 questions of the 2026 papers before the Central Administrative Tribunal; no ruling had been reported by 21 November 2026. '}
          {shaky > 0 && `${shaky} answer${shaky > 1 ? 's' : ''} in this paper could not be fully verified, so the score may be off by a little.`}
        </p>
      )}

      {/* the "cut-off + 10" target is for full papers; a short test is measured against its scaled mark above */}
      {!tooShort && <MockAnalysis questions={questions} mock={mock} mark={isTest ? null : mark} />}

      {added >= 3 && daysSince <= CATCH_UP_DAYS && (
        <section className="card section mock-catch-up" aria-label="What this adds to revision">
          <h2>What this adds to revision</h2>
          <p>
            <strong>
              {added} question{added === 1 ? '' : 's'} from this {isTest ? 'test' : 'mock'}
            </strong>{' '}
            (wrong answers and guesses) {daysSince === 0 ? 'start coming back tomorrow' : 'are in your revision queue'}
            {waiting > added ? `, with ${waiting - added} already waiting` : ''}.{' '}
            {extraADay > 0 ? (
              <>
                That is about <strong>{extraADay * CATCH_UP_DAYS} revision answers over the next {CATCH_UP_DAYS} days</strong> beyond today's
                set: about {extraADay} a day. Today will show a "Revise {extraADay} more" button each day; press it and the queue stays in
                hand.
              </>
            ) : (
              <>Today's set will absorb them over the next few days: nothing extra to plan.</>
            )}
          </p>
        </section>
      )}

      {toFix.length > 0 && (
        <section className="card section fix-set">
          <div>
            <h2>Fix set</h2>
            <p className="muted small">
              The {toFix.length} question{toFix.length === 1 ? '' : 's'} you got wrong or only guessed right, to answer again now with the
              explanation after each. They come back in revision as well, from tomorrow.
            </p>
          </div>
          <button className="btn btn-big" onClick={() => practise(toFix, `${name} · fix set`, { kind: 'revision', back: `/mock/${id}/result` })}>
            Start the fix set
          </button>
        </section>
      )}

      <div className="row gap wrap section">
        <button className="btn btn-quiet" disabled={!wrong.length} onClick={() => review(wrong, `${name} · wrong answers`)}>
          Review {wrong.length} wrong
        </button>
        <button className="btn btn-quiet" disabled={!blank.length} onClick={() => review(blank, `${name} · left blank`)}>
          Review {blank.length} blank
        </button>
        <button className="btn btn-quiet" onClick={() => review(questions, `${name} · all questions`)}>
          {isTest ? 'Review the whole test' : 'Review whole paper'}
        </button>
      </div>

      {shownSubjects.length > 0 && (
      <section className="card section">
        <h2>By subject</h2>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Subject</th>
                <th>Correct</th>
                <th>Wrong</th>
                <th className="narrow-hide">Blank</th>
                <th className="narrow-hide">Accuracy</th>
                <th>Marks</th>
              </tr>
            </thead>
            <tbody>
              {shownSubjects.map((sub) => (
                <Row key={sub.id} label={sub.name} b={s.bySubject[sub.id]} />
              ))}
            </tbody>
          </table>
        </div>
        {subjectRows.length > shownSubjects.length && (
          <p className="muted small">
            {subjectRows.length - shownSubjects.length} subject{subjectRows.length - shownSubjects.length === 1 ? '' : 's'} with no answers{' '}
            {subjectRows.length - shownSubjects.length === 1 ? 'is' : 'are'} not shown.
          </p>
        )}
      </section>
      )}

      {confRows.some((l) => l !== 'unmarked') && (
        <section className="card section">
          <h2>By how sure you were</h2>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Confidence</th>
                  <th>Correct</th>
                  <th>Wrong</th>
                  <th>Accuracy</th>
                  <th>Net marks</th>
                </tr>
              </thead>
              <tbody>
                {confRows.map((l) => {
                  const b = s.byConfidence[l]
                  return (
                    <tr key={l}>
                      <th scope="row">{l === 'unmarked' ? 'Not marked' : CONFIDENCE_LABEL[l]}</th>
                      <td>{b.correct}</td>
                      <td>{b.wrong}</td>
                      <td>{pct(b.correct / (b.correct + b.wrong))}</td>
                      <td className="num-strong">{fmtMarks(b.score)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <p className="muted small">Wrong answers from this mock are now in your revision queue.</p>
    </div>
  )
}
