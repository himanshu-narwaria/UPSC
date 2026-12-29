import { useEffect, useRef } from 'react'
import { HashRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { ErrorBoundary } from './components/ErrorBoundary'
import { focusOn, LIVE_REGION_ID } from './lib/a11y'
import { useBank } from './lib/bank'
import { dueQuestions } from './lib/filters'
import { useProgress } from './lib/store'
import Bank from './pages/Bank'
import Drill from './pages/Drill'
import Home from './pages/Home'
import Me from './pages/Me'
import MockResult from './pages/MockResult'
import MockRun from './pages/MockRun'
import Mocks from './pages/Mocks'
import Practice from './pages/Practice'
import Mentor from './pages/Mentor'
import MentorAspirant from './pages/MentorAspirant'
import OptionPractice from './pages/OptionPractice'
import OptionsHome from './pages/OptionsHome'
import Repeats from './pages/Repeats'
import Revision from './pages/Revision'
import Subject from './pages/Subject'
import Trends from './pages/Trends'

const TABS: [string, string][] = [
  ['/', 'Today'],
  ['/bank', 'Questions'],
  ['/mock', 'Mocks'],
  ['/revision', 'Revise'],
  ['/trends', 'Trends'],
  ['/me', 'Me'],
]

/** The name of the screen, for the browser tab and screen readers. */
function screenName(pathname: string, subjectName: (id: string) => string | undefined): string {
  if (pathname === '/') return 'Today'
  const sub = pathname.match(/^\/subject\/([^/]+)/)
  if (sub) return subjectName(sub[1]) ?? 'Subject'
  if (/^\/mock\/[^/]+\/result$/.test(pathname)) return 'Mock result'
  if (/^\/mock\/[^/]+$/.test(pathname)) return 'Mock in progress'
  const names: Record<string, string> = {
    '/bank': 'Questions',
    '/drill': 'Statement drill',
    '/practice': 'Practice',
    '/mock': 'Mocks',
    '/revision': 'Revise',
    '/trends': 'Trends',
    '/repeats': 'What UPSC repeats',
    '/options': 'From the options',
    '/mentor': "Aspirants' progress",
    '/options/practice': 'From the options · practice',
    '/me': 'My numbers',
  }
  return names[pathname] ?? 'Today'
}

/**
 * Screens that show no main heading of their own: App adds one that is read out but not shown, so every
 * screen has exactly one. Take a screen off this list when it gets its own h1.
 */
const NO_HEADING = new Set<string>()

/** The page where a subject is chosen. Only the website has one: its build (start/build.mjs) writes the address into the page. */
const startPage = document.querySelector<HTMLMetaElement>('meta[name="start-page"]')?.content

/** Back to that page: in the top bar on a wide screen, above Today on a phone. */
function StartLink() {
  if (!startPage) return null
  return (
    <a className="to-start" href={startPage}>
      <span aria-hidden="true">← </span>Start page
    </a>
  )
}

function Shell() {
  const { pathname } = useLocation()
  const bank = useBank()
  const progress = useProgress()
  const due = dueQuestions(bank.questions, progress).length
  const main = useRef<HTMLElement>(null)

  // a new screen starts at its top, and the browser tab says which screen it is
  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = `${screenName(pathname, (id) => bank.subjectById.get(id)?.name)} · Prelims PYQ`
  }, [pathname, bank])
  // ...and keyboard and screen-reader focus go to its heading, so the new screen is announced and Tab starts
  // inside it instead of back at the link that was followed. Not on the first load: nothing was followed.
  const toHeading = () => focusOn('h1', main.current ?? undefined) || focusOn(main.current)
  const shown = useRef(pathname)
  useEffect(() => {
    if (shown.current === pathname) return
    shown.current = pathname
    toHeading()
  }, [pathname])
  // a question on screen gets the whole phone: no tab bar
  const focused =
    pathname === '/practice' || pathname === '/drill' || pathname === '/options/practice' || /^\/mock\/[^/]+$/.test(pathname)

  return (
    <div className={'app' + (focused ? ' is-focused' : '') + (progress.settings?.shortcuts === false ? ' no-shortcuts' : '')}>
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          // the address after # is the screen, so the link must not change it: just move focus
          e.preventDefault()
          toHeading()
        }}
      >
        Skip to the main content
      </a>
      <nav className="nav" aria-label="Main">
        <span className="brand">Prelims PYQ</span>
        <div className="nav-tabs">
          {TABS.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => 'nav-tab' + (isActive ? ' is-active' : '')}>
              {label}
              {to === '/revision' && due > 0 && (
                <span className="badge" title={`${due} due for revision, both papers`} aria-label={`${due} due, both papers`}>
                  {due}
                </span>
              )}
            </NavLink>
          ))}
        </div>
        <StartLink />
      </nav>
      <main id="main" ref={main}>
        {pathname === '/' && <StartLink />}
        {NO_HEADING.has(pathname) && <h1 className="sr-only">{screenName(pathname, () => undefined)}</h1>}
        <ErrorBoundary resetKey={pathname}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/subject/:id" element={<Subject />} />
          <Route path="/bank" element={<Bank />} />
          <Route path="/drill" element={<Drill />} />
          <Route path="/practice" element={<Practice />} />
          <Route path="/mock" element={<Mocks />} />
          <Route path="/mock/:id" element={<MockRun />} />
          <Route path="/mock/:id/result" element={<MockResult />} />
          <Route path="/revision" element={<Revision />} />
          <Route path="/trends" element={<Trends />} />
          <Route path="/repeats" element={<Repeats />} />
          <Route path="/options" element={<OptionsHome />} />
          <Route path="/mentor" element={<Mentor />} />
          <Route path="/mentor/:id" element={<MentorAspirant />} />
          <Route path="/options/practice" element={<OptionPractice />} />
          <Route path="/me" element={<Me />} />
          <Route path="*" element={<Home />} />
        </Routes>
        </ErrorBoundary>
      </main>
      {/* always in the page, filled by announce(): short messages for screen readers (the verdict, time left) */}
      <div id={LIVE_REGION_ID} className="sr-only" aria-live="polite" aria-atomic="true" />
    </div>
  )
}

export default function App() {
  return (
    <HashRouter>
      <Shell />
    </HashRouter>
  )
}
