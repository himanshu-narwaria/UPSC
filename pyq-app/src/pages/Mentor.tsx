import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AccuracyBars } from '../components/Bars'
import { SubjectChip } from '../components/Visuals'
import { paperLabel, useBank } from '../lib/bank'
import { useAccount, cloud } from '../lib/cloud/account'
import { isStaff, type Role } from '../lib/cloud/backend'
import { approvedAspirants as aspirants, daysQuiet, displayName, usePeople, waitingAspirants, type Row } from '../lib/cloud/mentor'
import { accuracy, pct } from '../lib/stats'
import { usePractice } from '../lib/usePractice'

type Tab = 'aspirants' | 'group' | 'flags' | 'people'
const TABS: [Tab, string][] = [
  ['aspirants', 'Aspirants'],
  ['group', 'Whole group'],
  ['flags', 'Reported errors'],
  ['people', 'People'],
]
type Show = 'all' | 'quiet' | 'weak' | 'new'

function quietText(d: number | null): string {
  if (d === null) return 'not started'
  if (d <= 0) return 'active today'
  if (d === 1) return 'active yesterday'
  return `quiet ${d} days`
}

/** The mentors' and owner's view of every aspirant. The database decides what each of them may read. */
export default function Mentor() {
  const acc = useAccount()
  const [params, setParams] = useSearchParams()
  const tab = (TABS.find(([t]) => t === params.get('tab'))?.[0] ?? 'aspirants') as Tab
  const { rows, invites, error, reload } = usePeople()

  if (!acc.enabled) return <Locked text="Recording progress is not set up in this copy of the app." />
  if (!acc.ready) return <p className="boot">Checking your account…</p>
  if (!isStaff(acc.profile)) return <Locked text="This page is for mentors. Sign in on the Me tab with a mentor account." />

  return (
    <div className="page mentor-page">
      <p className="eyebrow">
        <Link to="/me">Me</Link> · {acc.profile!.role === 'owner' ? 'Owner' : 'Mentor'}
      </p>
      <h1>Aspirants' progress</h1>
      <div className="seg seg-wrap" role="tablist" aria-label="View">
        {TABS.map(([t, label]) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'is-on' : ''} onClick={() => setParams({ tab: t }, { replace: true })}>
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p className="status-note status-unverified" role="alert">
          {error}{' '}
          <button className="link" onClick={() => void reload()}>
            Try again
          </button>
        </p>
      )}
      {!rows ? (
        <p className="muted">Loading…</p>
      ) : tab === 'aspirants' ? (
        <Aspirants rows={rows} />
      ) : tab === 'group' ? (
        <Group rows={rows} />
      ) : tab === 'flags' ? (
        <Flags rows={rows} />
      ) : (
        <People rows={rows} invites={invites} reload={reload} />
      )}
    </div>
  )
}

function Locked({ text }: { text: string }) {
  return (
    <div className="page">
      <h1>Aspirants' progress</h1>
      <p className="muted">{text}</p>
    </div>
  )
}

function Aspirants({ rows }: { rows: Row[] }) {
  const [show, setShow] = useState<Show>('all')
  const [query, setQuery] = useState('')
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return aspirants(rows)
      .filter((r) => !q || displayName(r.profile).toLowerCase().includes(q) || r.profile.email.includes(q))
      .filter((r) => {
        const quiet = daysQuiet(r)
        const gs = r.digest?.papers.gs
        const acc = gs && gs.attempted ? gs.right / gs.attempted : null
        if (show === 'quiet') return quiet !== null && quiet >= 3
        if (show === 'new') return quiet === null
        if (show === 'weak') return acc !== null && acc < 0.5 && (gs?.attempted ?? 0) >= 20
        return true
      })
      .sort((a, b) => (daysQuiet(a) ?? 9999) - (daysQuiet(b) ?? 9999) || displayName(a.profile).localeCompare(displayName(b.profile)))
  }, [rows, show, query])
  const all = aspirants(rows)
  const pending = waitingAspirants(rows).length

  return (
    <>
      <p className="muted small">
        {all.length} aspirants. Numbers are from each aspirant's last sync; open one for the full picture.
        {pending > 0 && (
          <>
            {' '}
            <Link to="/mentor?tab=people">{pending} waiting for approval</Link>.
          </>
        )}
      </p>
      <div className="row gap wrap mentor-filters">
        <div className="chips" role="group" aria-label="Show">
          {(
            [
              ['all', 'All'],
              ['quiet', 'Quiet 3+ days'],
              ['weak', 'Below 50% (GS)'],
              ['new', 'Not started'],
            ] as [Show, string][]
          ).map(([s, label]) => (
            <button key={s} className={'chip' + (show === s ? ' is-on' : '')} aria-pressed={show === s} onClick={() => setShow(s)}>
              {label}
            </button>
          ))}
        </div>
        <label className="mentor-search">
          <span className="sr-only">Search by name or email</span>
          <input type="search" placeholder="Search name or email" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>
      {list.length === 0 ? (
        <p className="muted">No aspirant matches.</p>
      ) : (
        <ul className="aspirant-list">
          {list.map((r) => (
            <AspirantCard key={r.profile.id} r={r} />
          ))}
        </ul>
      )}
    </>
  )
}

function AspirantCard({ r }: { r: Row }) {
  const d = r.digest
  const quiet = daysQuiet(r)
  const lastMock = d?.mocks[0]
  return (
    <li className="card aspirant-card">
      <Link className="aspirant-head" to={`/mentor/${r.profile.id}`}>
        <strong>{displayName(r.profile)}</strong>
        <span className={'tag' + (quiet === null || quiet >= 3 ? ' tag-warn' : '')}>{quietText(quiet)}</span>
      </Link>
      {d ? (
        <dl className="aspirant-stats">
          {(['gs', 'csat'] as const).map((p) => (
            <div key={p}>
              <dt>{paperLabel(p)}</dt>
              <dd>
                {d.papers[p].done}/{d.papers[p].total} · {pct(accuracy({ attempted: d.papers[p].attempted, correct: d.papers[p].right }))}
              </dd>
            </div>
          ))}
          <div>
            <dt>Last 7 days</dt>
            <dd>
              {d.last7} answers · streak {d.streak}
            </dd>
          </div>
          <div>
            <dt>Mocks</dt>
            <dd>{lastMock ? `${d.mocks.length} · last ${lastMock.score.toFixed(1)}/${lastMock.max}` : 'none'}</dd>
          </div>
          <div>
            <dt>Revision due</dt>
            <dd>{d.due}</dd>
          </div>
        </dl>
      ) : (
        <p className="muted small">No progress sent yet.</p>
      )}
    </li>
  )
}

function Group({ rows }: { rows: Row[] }) {
  const bank = useBank()
  const list = aspirants(rows).filter((r) => r.digest)
  const active = list.filter((r) => (daysQuiet(r) ?? 99) < 7).length
  const subjects = new Map<string, { attempted: number; right: number }>()
  const weak = new Map<string, { s: string; t: string; people: number; attempted: number; right: number }>()
  for (const r of list) {
    for (const s of r.digest!.subjects) {
      const cur = subjects.get(s.s) ?? { attempted: 0, right: 0 }
      cur.attempted += s.attempted
      cur.right += s.right
      subjects.set(s.s, cur)
    }
    for (const w of r.digest!.weak) {
      const k = w.s + '/' + w.t
      const cur = weak.get(k) ?? { s: w.s, t: w.t, people: 0, attempted: 0, right: 0 }
      cur.people++
      cur.attempted += w.attempted
      cur.right += w.right
      weak.set(k, cur)
    }
  }
  const mocks = list
    .flatMap((r) => r.digest!.mocks.map((m) => ({ ...m, who: displayName(r.profile), id: r.profile.id + m.id })))
    .sort((a, b) => b.at - a.at)
    .slice(0, 10)
  return (
    <>
      <div className="row gap wrap mentor-totals">
        <span className="stat card">
          <span className="stat-label">Aspirants</span>
          <span className="stat-value">{aspirants(rows).length}</span>
        </span>
        <span className="stat card">
          <span className="stat-label">Active this week</span>
          <span className="stat-value">{active}</span>
        </span>
      </div>
      <section className="card section">
        <h2>Accuracy by subject, everyone together</h2>
        <p className="muted small">Right first time, over all aspirants' answers.</p>
        <AccuracyBars
          rows={bank.subjects
            .filter((s) => subjects.has(s.id))
            .map((s) => {
              const t = subjects.get(s.id)!
              return { id: s.id, label: s.name, value: accuracy({ attempted: t.attempted, correct: t.right }), detail: `${t.attempted} answers` }
            })}
          empty="No answers yet."
        />
      </section>
      <section className="card section">
        <h2>Topics most aspirants find hard</h2>
        <p className="muted small">How many aspirants have the topic among their weakest. A class on these helps the most people.</p>
        {weak.size === 0 ? (
          <p className="muted">Shows once aspirants have tried 4 or more questions in a topic.</p>
        ) : (
          <ul className="plain-list">
            {[...weak.values()]
              .sort((a, b) => b.people - a.people || a.right / a.attempted - b.right / b.attempted)
              .slice(0, 12)
              .map((w) => (
                <li key={w.s + w.t} className="row gap wrap">
                  <SubjectChip id={w.s} />
                  <strong>{bank.topicName(w.s, w.t)}</strong>
                  <span className="muted small">
                    weak for {w.people} aspirant{w.people === 1 ? '' : 's'} · {pct(w.right / Math.max(w.attempted, 1))} right
                  </span>
                </li>
              ))}
          </ul>
        )}
      </section>
      <section className="card section">
        <h2>Recent mocks</h2>
        {mocks.length === 0 ? (
          <p className="muted">No mocks finished yet.</p>
        ) : (
          <ul className="plain-list">
            {mocks.map((m) => (
              <li key={m.id}>
                <strong>{m.who}</strong> · {m.title} · {m.score.toFixed(1)} / {m.max}{' '}
                <span className="muted small">{new Date(m.at).toLocaleDateString()}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

function Flags({ rows }: { rows: Row[] }) {
  const bank = useBank()
  const practise = usePractice()
  // only from approved aspirants (the database shows mentors nobody else's), and your own
  const flags = rows
    .filter((r) => r.profile.approved)
    .flatMap((r) => (r.digest?.flags ?? []).map((f) => ({ ...f, who: displayName(r.profile) })))
    .sort((a, b) => b.t - a.t)
  const byQ = new Map<string, typeof flags>()
  for (const f of flags) byQ.set(f.qid, [...(byQ.get(f.qid) ?? []), f])
  return (
    <section className="card section">
      <h2>Errors aspirants reported</h2>
      <p className="muted small">
        From "Report an error" under a question, by approved aspirants and by you (the newest 200 from each person).
        Questions starting "op-" are From the options (AI-written); the rest are UPSC questions. Fix them in the data
        and rebuild (see the README).
      </p>
      {byQ.size === 0 ? (
        <p className="muted">None reported.</p>
      ) : (
        <ul className="plain-list">
          {[...byQ.entries()].map(([qid, list]) => {
            const q = bank.byId.get(qid)
            return (
              <li key={qid}>
                {q ? (
                  <button className="link" onClick={() => practise([q], `${q.year} ${paperLabel(q.paper)} Q${q.number}`, { back: '/mentor?tab=flags' })}>
                    {qid}
                  </button>
                ) : (
                  <strong>{qid}</strong>
                )}
                {qid.startsWith('op-') && <span className="options-badge">From the options</span>}
                <ul className="flag-notes">
                  {list.map((f, i) => (
                    <li key={i} className="small">
                      “{f.text}” <span className="muted">— {f.who}, {new Date(f.t).toLocaleDateString()}</span>
                    </li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function People({ rows, invites, reload }: { rows: Row[]; invites: { email: string; role: Role }[]; reload: () => Promise<void> }) {
  const acc = useAccount()
  const owner = acc.profile?.role === 'owner'
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('aspirant')
  const [msg, setMsg] = useState('')
  const act = async (fn: () => Promise<void>, done: string) => {
    setMsg('')
    try {
      await fn()
      await reload()
      setMsg(done)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    }
  }
  const pending = waitingAspirants(rows)
  const staff = rows.filter((r) => r.profile.role !== 'aspirant')
  return (
    <>
      <section className="card section">
        <h2>Waiting for approval</h2>
        <p className="muted small">
          People who signed in without an invite and agreed to the notice. Nothing of theirs is recorded on the server
          until you approve them: their progress stays on their own device, and they are told so. Approve only people
          you know.
        </p>
        {pending.length === 0 ? (
          <p className="muted">Nobody waiting.</p>
        ) : (
          <ul className="plain-list">
            {pending.map((r) => (
              <li key={r.profile.id} className="row gap wrap">
                <strong>{displayName(r.profile)}</strong>
                <span className="muted small">{r.profile.email}</span>
                <button className="btn btn-small" onClick={() => void act(() => cloud().setApproved(r.profile.id, true), `${r.profile.email} approved.`)}>
                  Approve
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card section">
        <h2>Invite by email</h2>
        <p className="muted small">An invited email is approved as soon as that person signs in.{owner ? ' Only you can invite mentors.' : ''}</p>
        <form
          className="row gap wrap invite-form"
          onSubmit={(e) => {
            e.preventDefault()
            void act(async () => {
              await cloud().addInvite(email, role)
              setEmail('')
            }, `Invited ${email.trim().toLowerCase()}.`)
          }}
        >
          <label>
            Email
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {owner && (
            <label>
              As
              <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                <option value="aspirant">Aspirant</option>
                <option value="mentor">Mentor</option>
              </select>
            </label>
          )}
          <button className="btn">Invite</button>
        </form>
        {invites.length > 0 && (
          <ul className="plain-list">
            {invites.map((i) => (
              <li key={i.email} className="row gap wrap">
                <span>{i.email}</span>
                <span className="tag">{i.role}</span>
                {rows.some((r) => r.profile.email === i.email) ? (
                  <span className="muted small">signed in</span>
                ) : (
                  <span className="muted small">not signed in yet</span>
                )}
                <button className="link small" onClick={() => void act(() => cloud().removeInvite(i.email), `Invite for ${i.email} removed.`)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card section">
        <h2>Mentors and owner</h2>
        <ul className="plain-list">
          {staff.map((r) => (
            <li key={r.profile.id} className="row gap wrap">
              <strong>{displayName(r.profile)}</strong>
              <span className="muted small">{r.profile.email}</span>
              <span className="tag">{r.profile.role}</span>
              {owner && r.profile.id !== acc.profile?.id && r.profile.role === 'mentor' && (
                <button className="link small" onClick={() => void act(() => cloud().setRole(r.profile.id, 'aspirant'), `${r.profile.email} is no longer a mentor.`)}>
                  Remove as mentor
                </button>
              )}
            </li>
          ))}
        </ul>
        {owner && (
          <p className="muted small">To make an aspirant a mentor, invite their email as a mentor before they first sign in, or change it here once they have:</p>
        )}
        {owner && (
          <ul className="plain-list">
            {aspirants(rows).map((r) => (
              <li key={r.profile.id} className="row gap wrap">
                <span>{displayName(r.profile)}</span>
                <button className="link small" onClick={() => void act(() => cloud().setRole(r.profile.id, 'mentor'), `${r.profile.email} is now a mentor.`)}>
                  Make mentor
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {msg && <p role="status">{msg}</p>}
    </>
  )
}
