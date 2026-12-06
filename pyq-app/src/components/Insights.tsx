import { Link } from 'react-router-dom'
import { paperLabel, useBank } from '../lib/bank'
import { formatStats, mockInsight, sureCalibration, WHY_ADVICE, WHY_LABEL, whyStats } from '../lib/insights'
import { fmtMarks, MARKS } from '../lib/scoring'
import { pct } from '../lib/stats'
import { useProgress } from '../lib/store'
import type { MockSession, PaperKind, Question } from '../types'

/** Me page: which question formats earn marks and which lose them. */
export function FormatTable({ paper }: { paper: PaperKind }) {
  const bank = useBank()
  const progress = useProgress()
  const rows = formatStats(bank, progress, paper).filter((r) => r.answered || r.skipped)
  if (!rows.length) return <p className="muted">No {paperLabel(paper)} answers yet.</p>
  const losing = rows.filter((r) => r.answered >= 8 && r.net / r.answered < 0)
  return (
    <>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Format</th>
              <th>Done</th>
              <th>Right</th>
              <th>Net each</th>
              <th className="narrow-hide">Skipped</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.format}>
                <th scope="row">{bank.formatById.get(r.format)?.short ?? r.format}</th>
                <td>{r.answered}</td>
                <td>{r.answered ? pct(r.right / r.answered) : '–'}</td>
                <td className={'num-strong' + (r.answered && r.net < 0 ? ' neg' : '')}>{r.answered ? fmtMarks(r.net / r.answered) : '–'}</td>
                <td className="narrow-hide">{r.skipped}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {losing.length > 0 ? (
        <p className="verdict verdict-neutral">
          Your answers to {losing.map((r) => `"${bank.formatById.get(r.format)?.short ?? r.format}"`).join(' and ')} questions lose marks on
          average. In the exam, attempt those only when you can rule out at least two options; otherwise skip.
        </p>
      ) : (
        <p className="muted small">
          “Right” is right on the first try. A right answer is worth {MARKS[paper]} and a wrong one costs {fmtMarks(MARKS[paper] / 3)}, so
          “net each” above zero means attempting that format pays.
        </p>
      )}
    </>
  )
}

/** Me page: the reasons the student gives for wrong answers, and how far "Sure" can be trusted. */
export function WhySection({ paper }: { paper: PaperKind }) {
  const bank = useBank()
  const progress = useProgress()
  const { rows, tagged, untagged } = whyStats(progress)
  const cal = sureCalibration(bank, progress, paper)
  const top = rows[0]
  return (
    <>
      {cal.sure >= 10 && (
        <p className={'verdict ' + (cal.right / cal.sure >= 0.85 ? 'verdict-good' : 'verdict-neutral')}>
          When you mark an answer <strong>Sure</strong>, you are right {pct(cal.right / cal.sure)} of the time
          {cal.right / cal.sure < 0.85 ? '. That is overconfidence worth fixing: a sure wrong answer costs as much as a guessed one.' : '.'}
        </p>
      )}
      {tagged === 0 ? (
        <p className="muted">
          After a wrong answer, tap why you missed it (didn't know, mixed it up, misread, overthought). Your pattern will
          show here.
        </p>
      ) : (
        <>
          <ul className="bars">
            {rows.map((r) => (
              <li key={r.why} className="bar-row">
                <span className="bar-label">{WHY_LABEL[r.why]}</span>
                <span className="bar-track">
                  <span className="bar-fill" style={{ width: `${(r.count / tagged) * 100}%` }} />
                </span>
                <span className="bar-value">{r.count}</span>
                <span className="bar-detail muted">{pct(r.count / tagged)} of tagged mistakes</span>
              </li>
            ))}
          </ul>
          {top && <p className="verdict verdict-neutral">{WHY_ADVICE[top.why]}</p>}
        </>
      )}
      {untagged > 0 && tagged > 0 && <p className="muted small">{untagged} wrong answers have no reason yet.</p>}
    </>
  )
}

/** Mock result: target, guessing, formats and pacing. */
export function MockAnalysis({ questions, mock, mark }: { questions: Question[]; mock: MockSession; mark: number | null }) {
  const bank = useBank()
  const a = mockInsight(questions, mock)
  const actual = a.byFormat.reduce((s, r) => s + r.net, 0)
  const target = mark !== null && questions[0]?.paper === 'gs' ? mark + 10 : null
  const fmtTime = (sec: number) => (sec >= 60 ? `${Math.floor(sec / 60)} min ${sec % 60 ? `${sec % 60} s` : ''}`.trim() : `${sec} s`)
  // a format with nothing answered is a row of zeros: leave it out and say how many were left out
  const formats = a.byFormat.filter((r) => r.correct + r.wrong > 0)
  const unanswered = a.byFormat.length - formats.length
  return (
    <section className="card section">
      <h2>What this mock says</h2>
      <ul className="insight-list">
        {target !== null && (
          <li>
            <strong>Aim for {fmtMarks(target)}.</strong> Cut-offs moved between 75 and 116 over these years, so a margin of 10
            above the cut-off is the safer target. You were {actual >= target ? `${fmtMarks(actual - target)} above` : `${fmtMarks(target - actual)} short of`} it.
          </li>
        )}
        {a.guesses > 0 && (
          <li>
            <strong>Your {a.guesses} guesses {a.withoutGuesses <= actual ? 'paid' : 'cost you'}.</strong> Left blank, your score
            would have been {fmtMarks(a.withoutGuesses)} instead of {fmtMarks(actual)}
            {a.withoutGuesses > actual ? ': next time, skip pure guesses.' : ': guessing helped this time.'}
          </li>
        )}
        {a.timing && (
          <li>
            <strong>Pace: {fmtTime(a.timing.answeredAvgSec)} per answered question</strong>, against {fmtTime(a.timing.targetSec)} to finish
            the paper in time.
            {a.timing.slow.length > 0 &&
              ` ${a.timing.slow.length} question${a.timing.slow.length > 1 ? 's' : ''} took over three minutes, ${
                a.timing.slow.filter((x) => x.result !== 'right').length
              } of them not right: in the exam, mark such a question and come back to it.`}
          </li>
        )}
      </ul>
      {a.timing && a.timing.slow.length > 0 && (
        <details className="sources">
          <summary>Slowest questions</summary>
          <ul className="plain-list">
            {a.timing.slow.map((x) => (
              <li key={x.q.id}>
                <span>
                  Q{x.q.number} · {fmtTime(x.sec)} · <span className={'res-' + x.result}>{x.result}</span>
                </span>
                <span className="muted small">{bank.topicName(x.q.subject, x.q.topic)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {formats.length > 0 && (
        <>
      <h3 className="h3-gap">By question format</h3>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Format</th>
              <th>Correct</th>
              <th>Wrong</th>
              <th className="narrow-hide">Blank</th>
              <th>Net marks</th>
            </tr>
          </thead>
          <tbody>
            {formats.map((r) => (
              <tr key={r.format}>
                <th scope="row">{bank.formatById.get(r.format)?.short ?? r.format}</th>
                <td>{r.correct}</td>
                <td>{r.wrong}</td>
                <td className="narrow-hide">{r.blank}</td>
                <td className={'num-strong' + (r.net < 0 ? ' neg' : '')}>{fmtMarks(r.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {unanswered > 0 && (
        <p className="muted small">
          {unanswered} format{unanswered === 1 ? '' : 's'} with no answers {unanswered === 1 ? 'is' : 'are'} not shown.
        </p>
      )}
        </>
      )}
      {!a.timing && <p className="muted small">Time per question is recorded for mocks sat from now on.</p>}
    </section>
  )
}

/** Mocks page: every finished mock in order, against its cut-off, so progress over time is visible. */
export function MockHistory({ rows }: { rows: { id: string; date: number; name: string; score: number; mark: number | null; fresh: number | null }[] }) {
  if (rows.length < 1) return null
  const shown = rows.slice(-12)
  return (
    <section className="card section">
      <h2>Your mocks so far</h2>
      {shown.length < rows.length && <p className="muted small">The latest {shown.length} of {rows.length}.</p>}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Date</th>
              <th>Paper</th>
              <th>Score</th>
              <th>vs mark</th>
              <th>On new</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <th scope="row">{new Date(r.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</th>
                <td>
                  <Link to={`/mock/${r.id}/result`}>{r.name}</Link>
                </td>
                <td className="num-strong">{fmtMarks(r.score)}</td>
                <td className={r.mark !== null && r.score < r.mark ? 'neg' : 'pos'}>
                  {r.mark === null ? '–' : `${r.score >= r.mark ? '+' : '−'}${fmtMarks(Math.abs(r.score - r.mark))}`}
                </td>
                <td>{r.fresh === null ? '–' : `${fmtMarks(r.fresh)} /200`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">“vs mark” is your score against that year’s cut-off. “On new” scales your score on the questions you had not practised to 200: the fairer comparison over time.</p>
    </section>
  )
}
