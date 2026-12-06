import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AccuracyBars } from '../components/Bars'
import { ScrollArea } from '../components/ScrollArea'
import { ShortcutsSetting } from '../components/ShortcutsSetting'
import { FormatTable, WhySection } from '../components/Insights'
import { paperLabel, useBank } from '../lib/bank'
import { bankLink } from '../lib/filters'
import { fmtMarks, MARKS } from '../lib/scoring'
import { accuracy, BREAK_EVEN, CONFIDENCE_LABEL, confidenceStats, pct, tallyBy } from '../lib/stats'
import { exportProgress } from '../lib/backup'
import { bootTheme } from '../lib/boot'
import { canWorkOffline, iosInBrowser, offlineReady } from '../lib/offline'
import { cleanOptProgress, useOptProgress, type OptProgress } from '../lib/optionStore'
import { countNew } from '../lib/progressData'
import { actions, parseProgress, undoInfo, useProgress, useStorageHealth } from '../lib/store'
import { dayNumber, dayToDate } from '../lib/srs'
import { activityByDay, daysUntil, DEFAULT_GOAL, GOAL_CHOICES, RESERVE_CHOICES, reserveYears, streak } from '../lib/today'
import { coverage, newPerDay } from '../lib/plan'
import { usePractice } from '../lib/usePractice'
import type { AnswerStatus, PaperKind, Progress } from '../types'
import { AccountCard } from '../components/AccountCard'
import { canSync } from '../lib/cloud/account'

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const stamp = () => new Date().toISOString().slice(0, 10)

const STATUS_LABEL: Record<AnswerStatus, string> = {
  official: 'Official UPSC key',
  provisional: 'UPSC provisional key',
  'cross-checked': 'Two keys agree',
  'single-source': 'One key only',
  unverified: 'Unverified (AI-solved)',
  dropped: 'Dropped by UPSC',
  missing: 'No answer yet',
}

export function ConfidenceTable({ paper }: { paper: PaperKind }) {
  const bank = useBank()
  const progress = useProgress()
  const rows = confidenceStats(bank, progress, paper)
  const total = rows.reduce((s, r) => s + r.attempts, 0)
  if (!total) return <p className="muted">No {paperLabel(paper)} answers with a confidence mark yet.</p>
  const guess = rows[2]
  const guessAcc = guess.attempts ? guess.correct / guess.attempts : null

  let verdict = 'Mark at least 10 answers as "Guess" to see whether your guessing pays off.'
  if (guess.attempts >= 10 && guessAcc !== null) {
    const per = guess.net / guess.attempts
    verdict =
      guessAcc > BREAK_EVEN
        ? `Your guesses are right ${pct(guessAcc)} of the time and gain ${fmtMarks(per)} marks each on average. Keep attempting them.`
        : `Your guesses are right only ${pct(guessAcc)} of the time and lose ${fmtMarks(-per)} marks each on average. Leave pure guesses blank until this improves.`
  }

  return (
    <>
      <ScrollArea label="Marks by how sure I was">
        <table className="data">
          <thead>
            <tr>
              <th>When I was</th>
              <th>Answers</th>
              <th>Right</th>
              <th>Accuracy</th>
              <th>Net marks</th>
              <th>Per answer</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.level}>
                <th scope="row">{CONFIDENCE_LABEL[r.level]}</th>
                <td>{r.attempts}</td>
                <td>{r.correct}</td>
                <td>{r.attempts ? pct(r.correct / r.attempts) : '–'}</td>
                <td className="num-strong">{r.attempts ? fmtMarks(r.net) : '–'}</td>
                <td>{r.attempts ? fmtMarks(r.net / r.attempts) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>
      <p className="verdict verdict-neutral">{verdict}</p>
      <p className="muted small">
        A right answer is worth {MARKS[paper]} marks and a wrong one costs {fmtMarks(MARKS[paper] / 3)}, so an answer
        gains marks on average only when you are right more than {pct(BREAK_EVEN)} of the time.
      </p>
    </>
  )
}

export default function Me() {
  const bank = useBank()
  const progress = useProgress()
  const practise = usePractice()
  const fileRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState<{ data: Progress; options: OptProgress | null; name: string; dropped: number; fresh: { attempts: number; mocks: number } } | null>(null)
  const [undo, setUndo] = useState<Awaited<ReturnType<typeof undoInfo>>>(null)
  const refreshUndo = () => void undoInfo().then(setUndo)
  const health = useStorageHealth()
  // the offer lapses after a day or once anything new is done, so check again whenever progress changes
  useEffect(refreshUndo, [progress])
  const [paper, setPaper] = useState<PaperKind>('gs')
  const [allTopics, setAllTopics] = useState(false)
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? 'auto')

  const goal = progress.settings?.dailyGoal ?? DEFAULT_GOAL
  const st = streak(progress)
  const left = daysUntil(progress.settings?.examDate)
  const today = dayNumber()
  // honest coverage: what is left, at the pace actually kept (revision takes its share of each day)
  const pace = newPerDay(progress, today)
  const untried = (['gs', 'csat'] as const).reduce((n, p) => {
    const c = coverage(bank, progress, p)
    return n + c.total - c.done
  }, 0)
  const activity = activityByDay(progress)
  // 12 full weeks ending this week, one column per week, Monday at the top
  const weekday = (dayToDate(today).getDay() + 6) % 7
  const start = today - weekday - 7 * 11
  const cells = Array.from({ length: 84 }, (_, i) => ({ day: start + i, n: start + i > today ? -1 : (activity.get(start + i) ?? 0) })).filter(
    (c) => c.n >= 0,
  )
  const activeDays = cells.filter((c) => c.n > 0).length

  const optProgress = useOptProgress()
  // flags on UPSC questions and on the AI-written From the options questions (ids starting op-)
  const flags = [...Object.entries(progress.q), ...Object.entries(optProgress.q)].filter(([, s]) => s.flag)
  const subject = tallyBy(
    bank.questions.filter((q) => q.paper === paper),
    progress,
    (q) => q.subject + '/' + q.topic,
  )
  // the eight topics with the lowest first-try accuracy among those tried 3+ times
  const tried = bank
    .subjectsFor(paper)
    .flatMap((s) => s.topics.map((t) => ({ s, t, tally: subject.get(s.id + '/' + t.id) })))
    .filter((x): x is { s: (typeof x)['s']; t: (typeof x)['t']; tally: NonNullable<(typeof x)['tally']> } => !!x.tally && x.tally.attempted > 0)
  const topicCountTried = tried.length
  const weakest = tried
    .filter((x) => x.tally.attempted >= 3)
    .sort((a, b) => (accuracy(a.tally) ?? 0) - (accuracy(b.tally) ?? 0) || b.tally.attempted - a.tally.attempted)
    .slice(0, 8)

  const chooseTheme = (t: string) => {
    setTheme(t)
    try {
      if (t === 'auto') {
        delete document.documentElement.dataset.theme
        localStorage.removeItem('pyq-theme')
      } else {
        document.documentElement.dataset.theme = t
        localStorage.setItem('pyq-theme', t)
      }
    } catch {
      /* theme then applies to this visit only */
    }
    // the browser bar's colour follows the choice
    bootTheme(t)
  }

  const onImport = async (file: File | undefined) => {
    if (!file) return
    try {
      const report = { dropped: 0 }
      const raw = JSON.parse(await file.text())
      const parsed = parseProgress(raw, report)
      if (!parsed) throw new Error('not a progress file')
      const fresh = countNew(progress, parsed)
      // "From the options" answers travel in the same file; older backups simply have none
      const options = raw && typeof raw === 'object' ? cleanOptProgress((raw as { optionPractice?: unknown }).optionPractice) : null
      setPending({ data: parsed, options, name: file.name, dropped: report.dropped, fresh })
      setMessage('')
    } catch {
      setPending(null)
      setMessage('That file is not a Prelims PYQ backup.')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const finishImport = async (how: 'merge' | 'replace') => {
    if (!pending) return
    await actions.importProgress(pending.data, how, pending.options)
    setMessage(
      how === 'merge'
        ? `Merged: added ${pending.fresh.attempts} answers and ${pending.fresh.mocks} mocks from the file. Nothing here was removed.`
        : `Replaced with the file: ${pending.data.attempts.length} answers.`,
    )
    setPending(null)
    refreshUndo()
  }

  const exportNow = () => {
    exportProgress(progress)
    setMessage('Backup saved to your Downloads folder.')
  }

  const lastBackup = progress.settings?.lastBackup
  const backupAge = lastBackup ? Math.floor((Date.now() - lastBackup) / 86_400_000) : null

  const statusCounts = new Map<string, Map<AnswerStatus, number>>()
  for (const q of bank.questions) {
    const m = statusCounts.get(q.paper) ?? new Map()
    m.set(q.answerStatus, (m.get(q.answerStatus) ?? 0) + 1)
    statusCounts.set(q.paper, m)
  }

  return (
    <div className="page">
      <PlanJump />
      <div className="row between wrap">
        <h1>My numbers</h1>
        <button className="link small" onClick={() => document.getElementById('backup-settings')?.scrollIntoView({ behavior: 'smooth' })}>
          Settings and backup ↓
        </button>
      </div>

      {/* the switch sits at the top of the numbers it changes; the 12 weeks below count both papers */}
      <div className="seg" role="tablist" aria-label="Paper">
        {(['gs', 'csat'] as const).map((p) => (
          <button key={p} role="tab" aria-selected={paper === p} className={paper === p ? 'is-on' : ''} onClick={() => setPaper(p)}>
            {paperLabel(p)}
          </button>
        ))}
      </div>

      <section className="card section">
        <div className="section-head">
          <h2>Last 12 weeks, both papers</h2>
          <span className="muted small">
            {st.current} day streak · best {st.best}
          </span>
        </div>
        <div className="calendar" role="img" aria-label={`Answers per day over the last 12 weeks. ${activeDays} active days.`}>
          {cells.map((c) => (
            <i
              key={c.day}
              className={'cal-' + (c.n === 0 ? 0 : c.n < goal / 2 ? 1 : c.n < goal ? 2 : 3) + (c.day === today ? ' is-today' : '')}
              title={`${dayToDate(c.day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}: ${c.n} answered`}
            />
          ))}
        </div>
        <p className="muted small cal-legend">
          <i className="cal-0" /> none <i className="cal-1" /> some <i className="cal-2" /> half the goal <i className="cal-3" /> goal met
        </p>
      </section>

      <section className="card section">
        <h2>Does guessing pay off?</h2>
        <p className="muted small">
          Counts only your first answer to each question. Revision and retries come after you have seen the answer, so
          they would make guesses look better than they are.
        </p>
        <ConfidenceTable paper={paper} />
      </section>

      <section className="card section">
        <h2>Which question formats pay</h2>
        <p className="muted small">First answers only. “Skipped” counts the times you moved on without answering.</p>
        <FormatTable paper={paper} />
      </section>

      <section className="card section">
        <h2>Why I get things wrong</h2>
        <WhySection paper={paper} />
      </section>

      <section className="card section">
        <h2>Accuracy by topic</h2>
        <p className="muted small">Right on the first try. Retrying a question after reading its explanation does not change this.</p>
        {!allTopics && (
          <>
            {weakest.length > 0 ? (
              <>
                <h3>Your weakest topics</h3>
                <AccuracyBars
                  rows={weakest.map(({ s, t, tally }) => ({
                    id: s.id + '/' + t.id,
                    label: `${t.name} (${s.short})`,
                    value: accuracy(tally),
                    detail: `${tally.attempted} of ${tally.total} done`,
                    to: bankLink({ paper, subject: s.id, topic: t.id }),
                  }))}
                />
              </>
            ) : (
              <p className="muted small">Your weakest topics show here once you have tried 3 or more questions in a topic.</p>
            )}
            {topicCountTried > 0 && (
              <button className="btn btn-quiet" onClick={() => setAllTopics(true)}>
                Show every topic ({topicCountTried})
              </button>
            )}
          </>
        )}
        {allTopics && bank.subjectsFor(paper).map((s) => {
          const rows = s.topics
            .map((t) => ({ t, tally: subject.get(s.id + '/' + t.id) }))
            .filter((x) => x.tally && x.tally.total > 0)
          if (!rows.some((x) => x.tally!.attempted > 0)) return null
          return (
            <div key={s.id} className="topic-group">
              <h3>{s.name}</h3>
              <AccuracyBars
                rows={rows.map(({ t, tally }) => ({
                  id: t.id,
                  label: t.name,
                  value: accuracy(tally!),
                  detail: `${tally!.attempted} of ${tally!.total} done`,
                  to: bankLink({ paper, subject: s.id, topic: t.id }),
                }))}
              />
            </div>
          )
        })}
        {allTopics && (
          <button className="btn btn-quiet" onClick={() => setAllTopics(false)}>
            Show only the weakest
          </button>
        )}
        {![...subject.values()].some((t) => t.attempted > 0) && <p className="muted">Nothing attempted in {paperLabel(paper)} yet.</p>}
      </section>

      <h1 className="h1-second" id="backup-settings">
        Settings
      </h1>

      <section className="card section" id="my-plan">
        <h2>My plan</h2>
        <div className="settings-grid">
          <label>
            Daily goal
            <select value={goal} onChange={(e) => actions.setSettings({ dailyGoal: Number(e.target.value) })}>
              {GOAL_CHOICES.map((n) => (
                <option key={n} value={n}>
                  {n} questions a day
                </option>
              ))}
            </select>
          </label>
          <label>
            My exam date
            <input
              type="date"
              value={progress.settings?.examDate ?? ''}
              onChange={(e) => actions.setSettings({ examDate: e.target.value || undefined })}
            />
          </label>
        </div>
        {left !== null && left >= 0 && (
          <p className="muted small">
            {left} day{left === 1 ? '' : 's'} to go.{' '}
            {pace >= 0.5
              ? `At your pace of the last two weeks, about ${Math.round(pace)} new question${Math.round(pace) === 1 ? '' : 's'} a day, you would try about ${Math.min(Math.round(pace * left), untried).toLocaleString()} of the ${untried.toLocaleString()} you have not tried yet.`
              : `You have ${untried.toLocaleString()} questions not tried yet.`}{' '}
            Each new question also brings about four revision answers over the following weeks, which today's set fits in first. To
            cover more, raise the daily goal.
          </p>
        )}
      </section>

      <AccountCard />

      <section className="card section">
        <h2>Back up my progress</h2>
        <p>
          Your answers, notes, bookmarks and mock scores live only in this browser on this device. Export a backup
          every few days. To combine phone and laptop, export on one and <strong>merge</strong> it on the other.
        </p>
        <p className={'small ' + (backupAge === null || backupAge > 7 ? 'backup-warn' : 'muted')}>
          {backupAge === null ? 'Never backed up.' : backupAge === 0 ? 'Last backup: today.' : `Last backup: ${backupAge} day${backupAge > 1 ? 's' : ''} ago.`}
          {health.persisted === false && ' This browser may clear the data if the disk gets full, so keep backups.'}
          {health.localFailed &&
            (health.idbFailed
              ? ' Saving on this device is failing (its storage is full or blocked), so new answers will be lost when this page closes: export a backup now.'
              : ' Saving to the quick store failed (it is probably full); your work is still kept in the browser database, but export a backup now.')}
        </p>
        {iosInBrowser() && (
          <p className="small ios-advice">
            On an iPhone or iPad, Safari clears a site’s saved answers if you do not open it for 7 days. Add this app to your Home Screen
            (Share, then “Add to Home Screen”) and they stay.
          </p>
        )}
        <div className="row gap wrap">
          <button className="btn" onClick={exportNow}>
            Export progress
          </button>
          <button className="btn btn-quiet" onClick={() => fileRef.current?.click()}>
            Import a backup
          </button>
          {undo && (
            <button
              className="btn btn-quiet"
              onClick={async () => {
                const when = new Date(undo.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
                const what = undo.kind === 'import' ? `the import at ${when}` : `the reset at ${when}`
                if (!window.confirm(`Undo ${what}? Your progress goes back exactly to how it was just before it.`)) return
                const ok = await actions.undoImport()
                setUndo(null)
                setMessage(
                  ok
                    ? 'Undone: your progress is back to how it was before.'
                    : 'Undo is no longer possible: something new was done since (an answer, a note, a bookmark or a mock), so undoing would lose it.',
                )
              }}
            >
              {undo.kind === 'import' ? 'Undo the import' : 'Undo the reset'}
            </button>
          )}
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => onImport(e.target.files?.[0])} />
        </div>
        {pending && (
          <div className="import-choice">
            <p>
              <strong>{pending.name}</strong> holds {pending.data.attempts.length} answers and {pending.data.mocks.length} mocks
              {pending.options && pending.options.attempts.length > 0 && `, plus ${pending.options.attempts.length} answers from From the options`}.{' '}
              {pending.fresh.attempts} answers and {pending.fresh.mocks} mocks in it are not on this device yet.
              {pending.dropped > 0 && ` ${pending.dropped} damaged records in the file will be skipped.`}
            </p>
            <div className="row gap wrap">
              <button className="btn" onClick={() => finishImport('merge')}>
                Merge into my progress
              </button>
              <button className="btn btn-quiet" onClick={() => finishImport('replace')}>
                Replace my progress with it
              </button>
              <button className="btn btn-quiet" onClick={() => setPending(null)}>
                Cancel
              </button>
            </div>
            <p className="muted small">
              Merge keeps everything on both sides.{' '}
              {health.idbFailed
                ? 'This browser cannot keep a copy to undo it, so export your progress first if you may want it back.'
                : 'Either way you can undo it for a day, as long as you do nothing new first.'}
            </p>
          </div>
        )}
        {message && <p role="status">{message}</p>}
        <p className="muted small">
          {progress.attempts.length} answers, {progress.mocks.filter((m) => m.submittedAt).length} finished mocks on this device.
        </p>
      </section>

      <section className="card section">
        <h2>Questions I flagged</h2>
        {flags.length === 0 ? (
          <p className="muted">None. Use "Report an error" under any question whose text or answer looks wrong.</p>
        ) : (
          <>
            <ul className="plain-list">
              {flags.map(([id, s]) => (
                <li key={id}>
                  {bank.byId.has(id) ? (
                    <button
                      className="link"
                      onClick={() => {
                        const q = bank.byId.get(id)!
                        practise([q], `${q.year} ${paperLabel(q.paper)} Q${q.number}`, { back: '/me' })
                      }}
                    >
                      {id}
                    </button>
                  ) : (
                    <strong>{id}</strong>
                  )}
                  {id.startsWith('op-') && <span className="options-badge">From the options</span>}
                  <span className="muted">{s.flag!.text}</span>
                </li>
              ))}
            </ul>
            <button
              className="btn btn-quiet"
              onClick={() =>
                download(
                  `prelims-pyq-flags-${stamp()}.json`,
                  flags.map(([id, s]) => ({ id, note: s.flag!.text, flaggedAt: new Date(s.flag!.t).toISOString() })),
                )
              }
            >
              Export flags
            </button>
          </>
        )}
      </section>

      <section className="card section">
        <h2>Practice</h2>
        <p className="small">
          <strong>Papers kept for mocks.</strong> Today's set, quick sets, topic practice and timed tests leave out the newest
          years' papers until you have sat each one as a mock, so the mock tells you how ready you are. More years kept means
          more honest mocks and fewer questions to practise. You can still open them yourself from the question bank.
        </p>
        <label className="field">
          <span>Keep the newest</span>
          <select
            value={reserveYears(progress)}
            onChange={(e) => actions.setSettings({ reserveYears: Number(e.target.value), reserveNewest: Number(e.target.value) > 0 })}
          >
            {RESERVE_CHOICES.map((n) => (
              <option key={n} value={n}>
                {n === 0 ? 'none (practise every paper)' : `${n} years for mocks`}
              </option>
            ))}
          </select>
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={progress.settings?.recallRevision !== false}
            onChange={(e) => actions.setSettings({ recallRevision: e.target.checked })}
          />
          <span>
            <strong>Recall first when revising.</strong> A question you are revising hides its options until you have thought of
            the answer. Seeing the same four options again mostly tests whether you remember the letter.
          </span>
        </label>
        <ShortcutsSetting />
      </section>

      <section className="card section">
        <h2>Appearance</h2>
        <div className="seg seg-small" role="radiogroup" aria-label="Theme">
          {[
            ['auto', 'Match device'],
            ['light', 'Light'],
            ['dark', 'Dark'],
          ].map(([v, l]) => (
            <button key={v} role="radio" aria-checked={theme === v} className={theme === v ? 'is-on' : ''} onClick={() => chooseTheme(v)}>
              {l}
            </button>
          ))}
        </div>
      </section>

      <section className="card section">
        <h2>About the data</h2>
        <p>
          Questions were transcribed from the official UPSC scans. UPSC no longer hosts answer keys for these years, so
          each answer is labelled by how well it could be verified.
        </p>
        <ScrollArea label="Answers by how well they are verified">
          <table className="data">
            <thead>
              <tr>
                <th>Answer status</th>
                <th>GS Paper 1</th>
                <th>CSAT</th>
              </tr>
            </thead>
            <tbody>
              {(Object.keys(STATUS_LABEL) as AnswerStatus[])
                .filter((st) => (statusCounts.get('gs')?.get(st) ?? 0) + (statusCounts.get('csat')?.get(st) ?? 0) > 0)
                .map((st) => (
                  <tr key={st}>
                    <th scope="row">{STATUS_LABEL[st]}</th>
                    <td>{statusCounts.get('gs')?.get(st) ?? 0}</td>
                    <td>{statusCounts.get('csat')?.get(st) ?? 0}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </ScrollArea>
        <details className="sources">
          <summary>Answer key sources by paper</summary>
          <ul className="plain-list">
            {bank.papers.map((p) => (
              <li key={p.key}>
                <strong>
                  {p.year} {paperLabel(p.paper)} (Series {p.series})
                </strong>
                <span className="muted">
                  {p.answerSources.length
                    ? p.answerSources.map((s, i) => (
                        <span key={i}>
                          {i > 0 && '; '}
                          {s.url ? (
                            <a href={s.url} target="_blank" rel="noreferrer">
                              {s.name}
                            </a>
                          ) : (
                            s.name
                          )}
                        </span>
                      ))
                    : 'No source recorded'}
                </span>
              </li>
            ))}
          </ul>
        </details>
        <p className="muted small">Bank built {new Date(bank.bank.builtAt).toLocaleString()}.</p>
        {canWorkOffline() && (
          <p className="muted small">
            {offlineReady()
              ? 'Offline: ready. The app and all questions are kept on this device, so it opens with no connection. Scanned pages are kept once you have opened them.'
              : 'Offline: being set up. Open the app once more while connected and it will then work with no connection.'}{' '}
            To use it like an app, choose “Add to Home screen” (or “Install”) in your browser’s menu.
          </p>
        )}
      </section>

      <section className="card section">
        <h2>Start over</h2>
        <button
          className="btn btn-danger"
          onClick={() => {
            const canUndo = !health.idbFailed
            const ask = canUndo
              ? 'Delete all answers, notes, bookmarks and mock scores on this device? You can undo this from the backup section for a day, as long as you do nothing new first (no answer, note, bookmark or mock).'
              : 'Delete all answers, notes, bookmarks and mock scores on this device? This browser cannot keep a copy, so it CANNOT be undone. Export a backup first if you may want them back.'
            // signed in and recording: the reset is sent on, so "on this device" alone would not be true
            const everywhere = canSync() ? ' You are signed in, so this also deletes them from the server and, at their next sync, from your other devices.' : ''
            if (window.confirm(ask + everywhere)) {
              void actions.resetAll().then((kept) => {
                refreshUndo()
                setMessage(
                  kept
                    ? 'All progress deleted. "Undo the reset" above brings it back for a day, as long as you do nothing new first (no answer, note, bookmark or mock).'
                    : 'All progress deleted. This browser could not keep a copy, so it cannot be undone.',
                )
              })
            }
          }}
        >
          Delete all my progress
        </button>
      </section>
    </div>
  )
}

/** "Change your goal" on Today opens Me at the plan (/me?at=plan), which sits under Settings. */
function PlanJump() {
  const [params] = useSearchParams()
  const at = params.get('at')
  useEffect(() => {
    if (at !== 'plan') return
    const el = document.getElementById('my-plan')
    el?.scrollIntoView({ block: 'start' })
    el?.querySelector<HTMLElement>('select')?.focus({ preventScroll: true })
  }, [at])
  return null
}
