import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AccuracyBars } from '../components/Bars'
import { FormatTable, WhySection } from '../components/Insights'
import { paperLabel, useBank } from '../lib/bank'
import { useAccount } from '../lib/cloud/account'
import { isStaff } from '../lib/cloud/backend'
import { displayName, loadPerson, usePeople } from '../lib/cloud/mentor'
import { buildDigest } from '../lib/cloud/summary'
import { summarizeOpt, type OptProgress } from '../lib/optionStore'
import { dayNumber } from '../lib/srs'
import { accuracy, pct, tallyBy, weakestTopics } from '../lib/stats'
import { ViewProgressContext } from '../lib/store'
import { activityByDay } from '../lib/today'
import type { PaperKind, Progress } from '../types'
import { ConfidenceTable } from './Me'

/** One aspirant, read from the server, shown with the same analysis as the Me tab. Read-only. */
export default function MentorAspirant() {
  const { id = '' } = useParams()
  const acc = useAccount()
  const bank = useBank()
  const { rows } = usePeople()
  const [data, setData] = useState<{ progress: Progress; options: OptProgress } | null>(null)
  const [error, setError] = useState('')
  const [paper, setPaper] = useState<PaperKind>('gs')
  const staff = isStaff(acc.profile)

  useEffect(() => {
    if (!staff) return
    loadPerson(id).then(setData, (e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [id, staff])

  const person = rows?.find((r) => r.profile.id === id)?.profile
  const digest = useMemo(() => (data ? buildDigest(bank, data.progress, data.options) : null), [bank, data])

  if (!acc.ready) return <p className="boot">Checking your account…</p>
  if (!staff) return <div className="page"><p className="muted">This page is for mentors.</p></div>

  return (
    <div className="page mentor-page">
      <p className="eyebrow">
        <Link to="/mentor">Aspirants' progress</Link>
      </p>
      <h1>{person ? displayName(person) : 'Aspirant'}</h1>
      {person && (
        <p className="muted small">
          {person.email} · joined {new Date(person.created_at).toLocaleDateString()}
          {person.last_sync_at && ` · last synced ${new Date(person.last_sync_at).toLocaleString()}`}
        </p>
      )}
      {error && <p className="status-note status-unverified" role="alert">{error}</p>}
      {!data || !digest ? (
        !error && <p className="muted">Loading their progress…</p>
      ) : (
        <ViewProgressContext.Provider value={data.progress}>
          <div className="row gap wrap mentor-totals">
            {(['gs', 'csat'] as const).map((p) => (
              <span key={p} className="stat card">
                <span className="stat-label">{paperLabel(p)}</span>
                <span className="stat-value">
                  {digest.papers[p].done}/{digest.papers[p].total}
                </span>
                <span className="stat-sub">{pct(accuracy({ attempted: digest.papers[p].attempted, correct: digest.papers[p].right }))} right first time</span>
              </span>
            ))}
            <span className="stat card">
              <span className="stat-label">Last 7 days</span>
              <span className="stat-value">{digest.last7}</span>
              <span className="stat-sub">answers · streak {digest.streak}</span>
            </span>
            <span className="stat card">
              <span className="stat-label">Revision due</span>
              <span className="stat-value">{digest.due}</span>
              <span className="stat-sub">{digest.examDate ? `exam ${digest.examDate}` : 'no exam date set'}</span>
            </span>
          </div>

          <Activity progress={data.progress} />

          <section className="card section">
            <h2>Mocks</h2>
            {digest.mocks.length === 0 ? (
              <p className="muted">No mocks finished.</p>
            ) : (
              <ul className="plain-list">
                {digest.mocks.map((m) => (
                  <li key={m.id}>
                    <strong>{m.title}</strong> · {m.score.toFixed(1)} / {m.max} <span className="muted small">{new Date(m.at).toLocaleDateString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="seg" role="tablist" aria-label="Paper">
            {(['gs', 'csat'] as const).map((p) => (
              <button key={p} role="tab" aria-selected={paper === p} className={paper === p ? 'is-on' : ''} onClick={() => setPaper(p)}>
                {paperLabel(p)}
              </button>
            ))}
          </div>

          <section className="card section">
            <h2>Accuracy by subject</h2>
            <AccuracyBars
              rows={[...tallyBy(bank.questions.filter((q) => q.paper === paper), data.progress, (q) => q.subject).entries()].map(([s, t]) => ({
                id: s,
                label: bank.subjectById.get(s)?.name ?? s,
                value: accuracy(t),
                detail: `${t.attempted} of ${t.total} done`,
              }))}
            />
          </section>
          <section className="card section">
            <h2>Weakest topics</h2>
            <AccuracyBars
              rows={weakestTopics(bank, data.progress, paper, 3)
                .slice(0, 8)
                .map((w) => ({
                  id: w.subject + '/' + w.topic,
                  label: `${bank.topicName(w.subject, w.topic)} (${bank.subjectById.get(w.subject)?.short ?? w.subject})`,
                  value: accuracy(w),
                  detail: `${w.attempted} of ${w.total} done`,
                }))}
              empty="Shows once they have tried 3 or more questions in a topic."
            />
          </section>
          <section className="card section">
            <h2>Does guessing pay off?</h2>
            <ConfidenceTable paper={paper} />
          </section>
          <section className="card section">
            <h2>Which question formats pay</h2>
            <FormatTable paper={paper} />
          </section>
          <section className="card section">
            <h2>Why they get things wrong</h2>
            <WhySection paper={paper} />
          </section>
          <section className="card section">
            <h2>From the options</h2>
            <OptionsLine options={data.options} />
          </section>
          {digest.flags.length > 0 && (
            <section className="card section">
              <h2>Errors they reported</h2>
              <ul className="plain-list">
                {digest.flags.map((f) => (
                  <li key={f.qid}>
                    <strong>{f.qid}</strong> “{f.text}”
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Notes progress={data.progress} options={data.options} owner={acc.profile?.role === 'owner'} />
        </ViewProgressContext.Provider>
      )}
    </div>
  )
}

function Activity({ progress }: { progress: Progress }) {
  const days = activityByDay(progress)
  const today = dayNumber()
  const last = Array.from({ length: 28 }, (_, i) => today - 27 + i)
  const max = Math.max(1, ...last.map((d) => days.get(d) ?? 0))
  const active = last.filter((d) => days.get(d)).length
  return (
    <section className="card section">
      <h2>Last 4 weeks</h2>
      <p className="muted small">{active} of 28 days with answers.</p>
      <div className="mini-activity" role="img" aria-label={`Answers per day, last 28 days: ${last.map((d) => days.get(d) ?? 0).join(', ')}`}>
        {last.map((d) => (
          <i key={d} style={{ height: `${days.get(d) ? Math.max(10, ((days.get(d) ?? 0) / max) * 100) : 4}%` }} className={days.get(d) ? '' : 'is-zero'} />
        ))}
      </div>
    </section>
  )
}

function OptionsLine({ options }: { options: OptProgress }) {
  const s = summarizeOpt(options)
  let right = 0
  for (const x of s.values()) if (x.firstCorrect) right++
  return s.size ? (
    <p>
      {s.size} questions tried, {pct(right / s.size)} right first time.
    </p>
  ) : (
    <p className="muted">Not used yet.</p>
  )
}

function Notes({ progress, options, owner }: { progress: Progress; options: OptProgress; owner: boolean }) {
  const bank = useBank()
  if (!owner) return null
  const notes = [
    ...Object.entries(progress.q).filter(([, s]) => s.note),
    ...Object.entries(options.q).filter(([, s]) => s.note),
  ] as [string, { note?: string }][]
  return (
    <section className="card section">
      <h2>Their notes</h2>
      <p className="muted small">Only you, as owner, can see these.</p>
      {notes.length === 0 ? (
        <p className="muted">No notes.</p>
      ) : (
        <ul className="plain-list">
          {notes.map(([qid, s]) => {
            const q = bank.byId.get(qid)
            return (
              <li key={qid}>
                <strong>{q ? `${q.year} ${paperLabel(q.paper)} Q${q.number}` : qid}</strong>: {s.note}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
