import { useState } from 'react'
import { Link } from 'react-router-dom'
import { isStaff } from '../lib/cloud/backend'
import {
  deleteMyServerData,
  giveConsent,
  resolveConflict,
  sendCode,
  signOut,
  syncNow,
  useAccount,
  verifyCode,
} from '../lib/cloud/account'
import { demoOn } from '../lib/cloud/config'
import { DEMO_CODE } from '../lib/cloud/demoBackend'

const ROLE_TEXT = { aspirant: 'Aspirant', mentor: 'Mentor', owner: 'Owner' } as const

function ago(t: number): string {
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return new Date(t).toLocaleDateString()
}

/** Sign in, consent, sync status and data controls. Shown on Me only when a server is configured. */
export function AccountCard() {
  const acc = useAccount()
  if (!acc.enabled) return null
  return (
    <section className="card section account-card" aria-labelledby="account-h">
      <h2 id="account-h">Account and sync</h2>
      {!acc.ready ? <p className="muted">Checking…</p> : !acc.session ? <SignIn /> : acc.conflict ? <Conflict /> : acc.needsConsent ? <Consent /> : <Signed />}
    </section>
  )
}

function SignIn() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setMsg('')
    try {
      await fn()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p className="muted small">
        Sign in to keep your progress safe on the server and the same on your phone and laptop. Your mentors can
        then follow how you are doing. You can keep using the app without signing in.
      </p>
      {step === 'email' ? (
        <form
          className="account-form"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              await sendCode(email)
              setStep('code')
            })
          }}
        >
          <label>
            Your email
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button className="btn" disabled={busy || !email.trim()}>
            {busy ? 'Sending…' : 'Email me a code'}
          </button>
        </form>
      ) : (
        <form
          className="account-form"
          onSubmit={(e) => {
            e.preventDefault()
            void run(() => verifyCode(email, code))
          }}
        >
          <label>
            The 6-digit code sent to {email}
            <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </label>
          <div className="row gap wrap">
            <button className="btn" disabled={busy || code.length !== 6}>
              {busy ? 'Checking…' : 'Sign in'}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setStep('email')}>
              Use another email
            </button>
          </div>
          <p className="muted small">The email can take a minute. Check spam if it does not arrive.{demoOn() && ` (Demo: the code is ${DEMO_CODE}.)`}</p>
        </form>
      )}
      {msg && <p className="status-note status-unverified" role="alert">{msg}</p>}
    </>
  )
}

function Consent() {
  const acc = useAccount()
  const [name, setName] = useState(acc.profile?.name ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  return (
    <div className="consent">
      <p>
        <strong>Before your progress is recorded, please read this.</strong>
      </p>
      <ul className="small">
        <li>
          <strong>What is recorded:</strong> every answer you give (which option, right or wrong, how sure you were),
          your mock scores, your revision steps, your bookmarks, the errors you report, your settings, and your
          notes on questions.
        </li>
        <li>
          <strong>Who sees it:</strong> your mentors see your answers, scores and progress so they can guide you.
          Only the owner of the course sees your notes. Other aspirants see nothing of yours.
        </li>
        <li>
          <strong>Where:</strong> on a database hosted for this course (Supabase, in Mumbai), protected so that each
          person reads only what they are allowed to.
        </li>
        <li>
          <strong>Your control:</strong> you can download your progress at any time (Back up my progress), delete it
          from the server (button below once signed in), or stop by signing out. Your progress always stays on this
          device as well.
        </li>
      </ul>
      <label className="account-name">
        Your name, as your mentors should see it
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </label>
      <div className="row gap wrap">
        <button
          className="btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setMsg('')
            try {
              await giveConsent(name)
            } catch (e) {
              setMsg(e instanceof Error ? e.message : String(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? 'Saving…' : 'I agree: record my progress'}
        </button>
        <button className="btn btn-quiet" onClick={() => void signOut(false)}>
          Not now (sign out)
        </button>
      </div>
      {msg && <p className="status-note status-unverified" role="alert">{msg}</p>}
    </div>
  )
}

function Conflict() {
  const acc = useAccount()
  return (
    <div>
      <p>
        This device holds progress from another account (<strong>{acc.conflict!.email}</strong>). It will not be
        mixed into <strong>{acc.session!.email}</strong>.
      </p>
      <p className="muted small">
        If that person signed in here before, their progress is safe on the server. Removing it from this device lets
        you continue with your own.
      </p>
      <div className="row gap wrap">
        <button
          className="btn"
          onClick={() => {
            if (window.confirm(`Remove ${acc.conflict!.email}'s progress from this device and continue as ${acc.session!.email}?`)) void resolveConflict('clear')
          }}
        >
          Remove it from this device and continue
        </button>
        <button className="btn btn-quiet" onClick={() => void resolveConflict('signout')}>
          Sign out instead
        </button>
      </div>
    </div>
  )
}

function Signed() {
  const acc = useAccount()
  const p = acc.profile
  const [msg, setMsg] = useState('')
  return (
    <>
      <p>
        Signed in as <strong>{acc.session!.email}</strong>
        {p && <span className="tag">{ROLE_TEXT[p.role]}</span>}
        {p && p.role === 'aspirant' && !p.approved && <span className="tag tag-warn">waiting for a mentor to approve</span>}
      </p>
      <p className={'small ' + (acc.status === 'error' ? 'backup-warn' : 'muted')} role="status">
        {acc.status === 'syncing'
          ? 'Syncing…'
          : acc.status === 'error'
            ? acc.error
            : acc.lastSync
              ? `Synced ${ago(acc.lastSync)}. New answers go up on their own.`
              : 'Not synced yet.'}
      </p>
      <div className="row gap wrap">
        <button className="btn btn-quiet" disabled={acc.status === 'syncing'} onClick={() => void syncNow()}>
          Sync now
        </button>
        {isStaff(p) && (
          <Link className="btn" to="/mentor">
            Mentor dashboard
          </Link>
        )}
        <button
          className="btn btn-quiet"
          onClick={() => {
            const shared = window.confirm(
              'Is this a shared device? Press OK to also remove your progress from this device (it stays on the server), or Cancel to keep it here.',
            )
            void signOut(shared)
          }}
        >
          Sign out
        </button>
      </div>
      <details className="account-more">
        <summary className="small">Delete my data from the server</summary>
        <p className="muted small">
          Removes all your answers, scores and notes from the server. Your progress on this device stays. To close the
          account itself, ask the owner of the course.
        </p>
        <button
          className="btn btn-danger btn-small"
          onClick={async () => {
            if (!window.confirm('Delete all your progress from the server? Mentors will no longer see it. This device keeps its copy.')) return
            try {
              await deleteMyServerData()
              setMsg('Deleted from the server. Nothing more is sent unless you agree again.')
            } catch (e) {
              setMsg(e instanceof Error ? e.message : String(e))
            }
          }}
        >
          Delete my data from the server
        </button>
      </details>
      {msg && <p role="status">{msg}</p>}
    </>
  )
}
