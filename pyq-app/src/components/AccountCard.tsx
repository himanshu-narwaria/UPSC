import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { exportProgress } from '../lib/backup'
import { isStaff } from '../lib/cloud/backend'
import {
  deleteMyAccount,
  deleteMyServerData,
  giveConsent,
  refreshProfile,
  resolveConflict,
  retryConnect,
  sendCode,
  signOut,
  syncNow,
  useAccount,
  verifyCode,
  type SignOutResult,
} from '../lib/cloud/account'
import { CLOUD_CONFIG, demoOn, PRIVACY } from '../lib/cloud/config'
import { DEMO_CODE } from '../lib/cloud/demoBackend'
import { LIMITS } from '../lib/cloud/limits'
import { getProgress } from '../lib/store'

const ROLE_TEXT = { aspirant: 'Aspirant', mentor: 'Mentor', owner: 'Owner' } as const
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const records = (n: number) => `${n} record${n === 1 ? '' : 's'}`

function ago(t: number): string {
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return new Date(t).toLocaleDateString()
}

/** The human check's site key: the configured one, or (in the checks' build only) one a check script sets. */
function humanCheckKey(): string {
  if (CLOUD_CONFIG.turnstileSiteKey) return CLOUD_CONFIG.turnstileSiteKey
  if (import.meta.env.MODE !== 'production' && demoOn()) {
    try {
      return localStorage.getItem('pyq-demo-turnstile') ?? ''
    } catch {
      return ''
    }
  }
  return ''
}

/** Sign in, consent, sync status and data controls. Shown on Me only when a server is configured. */
export function AccountCard() {
  const acc = useAccount()
  if (acc.fileOnly) {
    return (
      <section className="card section account-card" aria-labelledby="account-h">
        <h2 id="account-h">Account and sync</h2>
        <p className="muted small">
          Signing in works on the website, not in this downloaded copy of the app
          {CLOUD_CONFIG.siteUrl ? (
            <>
              : open <a href={CLOUD_CONFIG.siteUrl}>{CLOUD_CONFIG.siteUrl.replace(/^https?:\/\//, '')}</a> to sign in
            </>
          ) : null}
          . Everything else here works as always, and your progress in this copy stays on this device.
        </p>
      </section>
    )
  }
  if (!acc.enabled) return null
  return (
    <section className="card section account-card" aria-labelledby="account-h">
      <h2 id="account-h">Account and sync</h2>
      {acc.notice && (
        <p className="status-note status-info account-notice" role="status">
          {acc.notice}
        </p>
      )}
      {!acc.ready ? (
        <p className="muted">Checking…</p>
      ) : !acc.session && acc.loadFailed ? (
        <NotChecked />
      ) : !acc.session ? (
        <SignIn />
      ) : acc.conflict ? (
        <Conflict />
      ) : acc.needsConsent ? (
        <Consent />
      ) : (
        <Signed />
      )}
    </section>
  )
}

function NotChecked() {
  const acc = useAccount()
  const [busy, setBusy] = useState(false)
  return (
    <>
      <p className="status-note" role="alert">
        Could not check whether you are signed in (no connection?). Your answers are saved on this device and nothing is lost; they are sent once
        this works again.
      </p>
      {acc.error && <p className="muted small">{acc.error}</p>}
      <button
        className="btn btn-quiet"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          await retryConnect()
          setBusy(false)
        }}
      >
        {busy ? 'Trying…' : 'Try again'}
      </button>
    </>
  )
}

interface Turnstile {
  render(el: HTMLElement, opts: { sitekey: string; callback: (token: string) => void; 'expired-callback'?: () => void; 'error-callback'?: () => void }): string
  reset(id?: string): void
}

/**
 * The "are you a person" check (Cloudflare Turnstile) in front of "Email me a code". Its script is loaded
 * only when a site key is configured, and only when the sign-in form is on screen.
 */
function HumanCheck({ siteKey, onToken, resetKey }: { siteKey: string; onToken: (token: string) => void; resetKey: number }) {
  const box = useRef<HTMLDivElement>(null)
  const widget = useRef<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let gone = false
    const w = window as unknown as { turnstile?: Turnstile }
    const show = () => {
      if (gone || !box.current || !w.turnstile || widget.current !== null) return
      widget.current = w.turnstile.render(box.current, {
        sitekey: siteKey,
        callback: (t) => onToken(t),
        'expired-callback': () => onToken(''),
        'error-callback': () => setFailed(true),
      })
    }
    if (w.turnstile) show()
    else {
      const el = document.createElement('script')
      el.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      el.async = true
      el.onload = show
      el.onerror = () => setFailed(true)
      document.head.appendChild(el)
    }
    return () => {
      gone = true
    }
    // the widget is made once per form
  }, [siteKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // a token works once: after each try, ask for a new one
    if (resetKey > 0 && widget.current !== null) {
      onToken('')
      ;(window as unknown as { turnstile?: Turnstile }).turnstile?.reset(widget.current)
    }
  }, [resetKey]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="human-check">
      <div ref={box} />
      {failed && <p className="muted small">The "are you a person" check did not load. Check your connection, or switch off any content blocker for this site, and reload.</p>}
    </div>
  )
}

function SignIn() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [token, setToken] = useState('')
  const [tries, setTries] = useState(0)
  const siteKey = humanCheckKey()
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setMsg('')
    try {
      await fn()
    } catch (e) {
      setMsg(errorText(e))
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
              try {
                await sendCode(email, token || undefined)
                setStep('code')
              } finally {
                setTries((n) => n + 1)
              }
            })
          }}
        >
          <label>
            Your email
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {siteKey && <HumanCheck siteKey={siteKey} onToken={setToken} resetKey={tries} />}
          <button className="btn" disabled={busy || !email.trim() || (!!siteKey && !token)}>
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
          <p className="muted small">
            The email can take a minute. Check spam if it does not arrive.
            {import.meta.env.MODE !== 'production' && demoOn() && ` (Demo: the code is ${DEMO_CODE}.)`}
          </p>
        </form>
      )}
      {msg && <p className="status-note status-unverified" role="alert">{msg}</p>}
    </>
  )
}

/** The notice an aspirant reads before anything is recorded. Every sentence here must stay true of the code. */
function Consent() {
  const acc = useAccount()
  const [name, setName] = useState(acc.profile?.name ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const who = PRIVACY.responsible || 'The person who runs this course (its owner)'
  return (
    <div className="consent">
      <p>
        <strong>Before your progress is recorded, please read this.</strong>
      </p>
      <ul className="small">
        <li>
          <strong>What is recorded, and why:</strong> every answer you give (which option, right or wrong, how sure you were),
          your mock scores, your revision steps, your bookmarks, the errors you report, your settings, your notes on
          questions, and your name and email. It is used to keep your progress safe and the same on your devices, and so
          that your mentors can guide you. Nothing else.
        </li>
        <li>
          <strong>Who sees it:</strong> your mentors see your answers, scores and progress. Only the owner of the course
          sees your notes. Other aspirants see nothing of yours.
        </li>
        <li>
          <strong>Who is responsible:</strong> {who} decides how these records are used.{' '}
          {PRIVACY.contact ? (
            <>
              For any question or request about your data, write to <a href={`mailto:${PRIVACY.contact}`}>{PRIVACY.contact}</a>.
            </>
          ) : (
            <>For any question or request about your data, ask the person who invited you.</>
          )}
        </li>
        <li>
          <strong>Where, and for how long:</strong> on a database hosted for this course (Supabase), set up so that each
          person can read only what is said above. Your records are kept {PRIVACY.keptFor || 'until you delete them or your account is deleted'}.
        </li>
        <li>
          <strong>If you were not invited:</strong> nothing is recorded until a mentor approves you. Until then your
          progress stays on this device only.
        </li>
        <li>
          <strong>Changing your mind:</strong> on the Me tab, under Account and sync, "Delete my data from the
          server" removes everything recorded and switches recording off on every device you use; none of them sends
          anything again unless you agree again. "Delete my account" removes your name and email too. You can download
          your progress at any time (Back up my progress), and it always stays on this device as well.
        </li>
        <li>
          <strong>If something is wrong:</strong> {PRIVACY.contact ? `write to ${PRIVACY.contact} first` : 'tell the owner of the course first'}. If that
          does not settle it, you may complain to the Data Protection Board of India.
        </li>
      </ul>
      <label className="account-name">
        Your name, as your mentors should see it
        <input value={name} maxLength={LIMITS.nameChars} onChange={(e) => setName(e.target.value)} autoComplete="name" />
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
              setMsg(errorText(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? 'Saving…' : 'I agree: record my progress'}
        </button>
        <button className="btn btn-quiet" onClick={() => void signOut('keep')}>
          Not now (sign out)
        </button>
      </div>
      {msg && <p className="status-note status-unverified" role="alert">{msg}</p>}
    </div>
  )
}

function Conflict() {
  const acc = useAccount()
  const other = acc.conflict!
  return (
    <div>
      <p>
        This device holds progress from another account (<strong>{other.email}</strong>). It will not be
        mixed into <strong>{acc.session!.email}</strong>.
      </p>
      {other.unsent > 0 ? (
        <p className="status-note" role="alert">
          {records(other.unsent)} of that progress {other.unsent === 1 ? 'was' : 'were'} never sent to the server. Removing it from this device
          deletes {other.unsent === 1 ? 'it' : 'them'} for good. If it matters to them, download a backup first, or sign out and let them sign in
          here once more.
        </p>
      ) : (
        <p className="muted small">
          As far as this device knows, all of it was sent to the server under their account. Removing it here lets you
          continue with your own; if you are not sure they still have it there, download a backup for them first.
        </p>
      )}
      <div className="row gap wrap">
        <button
          className="btn"
          onClick={() => {
            const warn = other.unsent > 0 ? ` ${records(other.unsent)} not on the server will be lost.` : ''
            if (window.confirm(`Remove ${other.email}'s progress from this device and continue as ${acc.session!.email}?${warn}`)) void resolveConflict('clear')
          }}
        >
          Remove it from this device and continue
        </button>
        <button className="btn btn-quiet" onClick={() => exportProgress(getProgress())}>
          Download a backup of it
        </button>
        <button className="btn btn-quiet" onClick={() => void resolveConflict('signout')}>
          Sign out instead
        </button>
      </div>
    </div>
  )
}

/** Signing out, with the choice a shared device needs, and the truth about what is and is not on the server. */
function SignOut({ onClose }: { onClose: () => void }) {
  const acc = useAccount()
  const [busy, setBusy] = useState(false)
  const [blocked, setBlocked] = useState<Extract<SignOutResult, { done: false }> | null>(null)
  const [backedUp, setBackedUp] = useState(false)
  const go = async (how: Parameters<typeof signOut>[0]) => {
    setBusy(true)
    try {
      const r = await signOut(how)
      if (!r.done) setBlocked(r)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="signout-panel" role="group" aria-label="Sign out">
      {blocked ? (
        <>
          <p className="status-note" role="alert">
            <strong>Nothing was removed, and you are still signed in.</strong>{' '}
            {blocked.why === 'not-recorded'
              ? 'Nothing of yours is recorded on the server yet, so this device holds the only copy of your progress.'
              : blocked.unsent > 0 && acc.held >= blocked.unsent && acc.status !== 'error'
                ? `${records(blocked.unsent)} of your progress ${blocked.unsent === 1 ? 'is' : 'are'} too large to be sent, so ${blocked.unsent === 1 ? 'it exists' : 'they exist'} only on this device.`
                : blocked.unsent > 0
                  ? `${records(blocked.unsent)} of your progress ${blocked.unsent === 1 ? 'is' : 'are'} not on the server yet (the last sync did not go through).`
                  : 'The server could not be reached to check that all your answers are there.'}
          </p>
          <div className="row gap wrap">
            <button className="btn" disabled={busy} onClick={() => void go('remove')}>
              {busy ? 'Checking…' : 'Try again'}
            </button>
            <button
              className="btn btn-quiet"
              onClick={() => {
                exportProgress(getProgress())
                setBackedUp(true)
              }}
            >
              Download a backup
            </button>
            <button className="btn btn-quiet" disabled={busy} onClick={() => void go('keep')}>
              Sign out, keep my progress here
            </button>
          </div>
          {backedUp && (
            <p className="small">
              The backup is in your Downloads folder: take it with you (it can be imported on any device).{' '}
              <button
                className="link"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Remove your progress from this device now? What is not on the server will then exist only in the backup file you just downloaded.')) void go('remove-anyway')
                }}
              >
                Remove my progress from this device anyway
              </button>
            </p>
          )}
        </>
      ) : (
        <>
          <p className="small">
            <strong>Sign out.</strong> What should happen to your progress on this device?
          </p>
          <div className="row gap wrap">
            <button className="btn" disabled={busy} onClick={() => void go('keep')}>
              Keep it here
            </button>
            <button className="btn btn-quiet" disabled={busy} onClick={() => void go('remove')}>
              {busy ? 'Checking the server…' : 'Remove it (shared device)'}
            </button>
            <button className="btn btn-quiet" disabled={busy} onClick={onClose}>
              Cancel
            </button>
          </div>
          <p className="muted small">
            "Keep it here" is for your own phone or laptop. "Remove it" is for a computer other people use: your progress is
            removed from it only after checking that every answer is on the server.
          </p>
        </>
      )}
    </div>
  )
}

function Signed() {
  const acc = useAccount()
  const p = acc.profile
  const [msg, setMsg] = useState('')
  const [leaving, setLeaving] = useState(false)
  const [checking, setChecking] = useState(false)
  return (
    <>
      <p>
        Signed in as <strong>{acc.session!.email}</strong>
        {p && <span className="tag">{ROLE_TEXT[p.role]}</span>}
        {acc.waiting && <span className="tag tag-warn">waiting for a mentor to approve</span>}
      </p>
      {acc.waiting ? (
        <p className="status-note" role="status">
          A mentor has not approved you yet. Until then <strong>nothing is recorded on the server</strong>: your progress stays on this
          device only, so keep using "Back up my progress". Once you are approved, everything here is sent by itself.
        </p>
      ) : (
        <p className={'small ' + (acc.status === 'error' ? 'backup-warn' : 'muted')} role="status">
          {acc.status === 'syncing'
            ? 'Syncing…'
            : acc.status === 'error'
              ? `${acc.error} Your answers are saved on this device and are sent when it works again.`
              : acc.lastSync
                ? `Synced ${ago(acc.lastSync)}. New answers go up on their own.`
                : 'Not synced yet.'}
        </p>
      )}
      {acc.held > 0 && !acc.waiting && (
        <p className="status-note" role="status">
          {records(acc.held)} could not be sent because {acc.held === 1 ? 'it is' : 'they are'} too large (a note over {LIMITS.noteChars.toLocaleString()} characters, for
          example). {acc.held === 1 ? 'It stays' : 'They stay'} on this device and in your backups; shorten the note to sync it.
        </p>
      )}
      {leaving ? (
        <SignOut onClose={() => setLeaving(false)} />
      ) : (
        <div className="row gap wrap">
          {acc.waiting ? (
            <button
              className="btn btn-quiet"
              disabled={checking}
              onClick={async () => {
                setChecking(true)
                setMsg('')
                try {
                  await refreshProfile()
                } catch (e) {
                  setMsg(errorText(e))
                } finally {
                  setChecking(false)
                }
              }}
            >
              {checking ? 'Checking…' : 'Check again'}
            </button>
          ) : (
            <button className="btn btn-quiet" disabled={acc.status === 'syncing'} onClick={() => void syncNow()}>
              Sync now
            </button>
          )}
          {isStaff(p) && (
            <Link className="btn" to="/mentor">
              Mentor dashboard
            </Link>
          )}
          <button className="btn btn-quiet" onClick={() => setLeaving(true)}>
            Sign out
          </button>
        </div>
      )}
      <details className="account-more">
        <summary className="small">Delete my data or my account</summary>
        <p className="muted small">
          <strong>Delete my data from the server</strong> removes all your answers, scores and notes from the server and
          switches recording off on every device you use, until you agree again. Your name and email stay. Your progress
          on this device is not touched.
        </p>
        <button
          className="btn btn-danger btn-small"
          onClick={async () => {
            if (!window.confirm('Delete all your progress from the server? Mentors will no longer see it, and none of your devices sends anything more unless you agree again. This device keeps its copy.')) return
            try {
              await deleteMyServerData()
            } catch (e) {
              setMsg(errorText(e))
            }
          }}
        >
          Delete my data from the server
        </button>
        {p?.role === 'owner' ? (
          <p className="muted small">The owner's account itself is removed in Supabase (Authentication → Users), not here.</p>
        ) : (
          <>
            <p className="muted small">
              <strong>Delete my account</strong> removes everything above and also your account: your name, your email
              and your invite. To come back you would sign in again and wait for a mentor to approve you. Your progress
              on this device is not touched.
            </p>
            <button
              className="btn btn-danger btn-small"
              onClick={async () => {
                if (!window.confirm('Delete your account and everything recorded on the server? This cannot be undone. Your progress on this device stays.')) return
                try {
                  await deleteMyAccount()
                } catch (e) {
                  setMsg(errorText(e))
                }
              }}
            >
              Delete my account
            </button>
          </>
        )}
      </details>
      {msg && <p className="status-note status-unverified" role="alert">{msg}</p>}
    </>
  )
}
