// Service worker for the hosted app (it never runs for the double-clicked file: browsers only allow it on https).
// It keeps the app and the question banks on the device, so the app opens at once, with a weak connection or
// none, and keeps any scanned page, figure or mock paper that has been opened once.
//
// One build = one cache. The build stamps VERSION (a hash of every file of the app and its question banks)
// and PRECACHE (the list of those files). Installing downloads the whole list into the cache named after
// VERSION, and from then on the page, the app and the banks are always served from that one cache, never from
// the network: so they are always from the same build, and a slow or hanging connection cannot hold the app up.
//
// Updating happens behind the student's back. Every time the app is opened the browser checks this file; after
// a new deploy it differs, so the new worker installs in the background (downloading the new build into its own
// cache) and takes over. The app that is already open carries on; the next time it is opened it is the new build.
const VERSION = '__BUILD__'
const SCANS_VERSION = '__SCANS__'
const PRECACHE = self.__PRECACHE__ || []
const APP_PREFIX = 'pyq-app-'
const SCANS_PREFIX = 'pyq-scans-'
const APP = APP_PREFIX + VERSION
// Scanned pages, figures and the mock papers are kept as they are opened. They outlive app versions:
// SCANS_VERSION is a hash of those files alone, so this cache is only replaced when one has actually changed.
const SCANS = SCANS_PREFIX + SCANS_VERSION
// On the website this app is one of several (start/build.mjs): the folder's own page is the start page, where a
// subject is chosen, and this app is pyq.html beside it. Both belong to the build and are kept with it.
const PAGES = ['', 'index.html', 'pyq.html']
// The other subjects, economy/ and polity/, are apps of their own and are kept once opened, like the scans.
// SUBJECTS_VERSION is a hash of their files, so a new version of one of them is fetched afresh.
const SUBJECTS_VERSION = '__SUBJECTS__'
const SUBJECTS_PREFIX = 'pyq-subjects-'
const SUBJECTS = SUBJECTS_PREFIX + SUBJECTS_VERSION
// The page is kept under the address it is opened at (the folder itself, not index.html: some hosts redirect one
// to the other, and a browser will not open a page from an answer that was a redirect).
const SCOPE = self.registration.scope

// 'no-cache': ask the server about each file rather than trust the browser's own copy, so the cache holds
// exactly the build this worker belongs to (an unchanged file costs one short "not modified" answer)
const keepBuild = () => caches.open(APP).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'no-cache' }))))

self.addEventListener('install', (event) => {
  event.waitUntil(keepBuild().then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  // Nothing slow here: requests wait until this is done.
  event.waitUntil(
    self.clients
      .claim()
      .then(() => self.clients.matchAll({ type: 'window' }))
      // an app that is open right now was started from the previous build's cache: leave that cache until the
      // app is next opened (see `tidy`), so a file it still asks for is there
      .then((open) => (open.length ? undefined : dropOldBuilds())),
  )
})

async function dropOldBuilds() {
  // a newer worker on its way in is filling its own cache: leave everything to it
  if (self.registration.installing || self.registration.waiting) return
  const keys = await caches.keys()
  const old = (k) => (k.startsWith(APP_PREFIX) && k !== APP) || (k.startsWith(SUBJECTS_PREFIX) && k !== SUBJECTS)
  await Promise.all(keys.filter(old).map((k) => caches.delete(k)))
}

// When a scan has been changed the scans cache gets a new name. Move what this device had kept into it,
// asking the server about each one: an unchanged scan is a short "not modified" answer and keeps its copy, a
// changed one is downloaded, and one that cannot be asked about right now keeps its old copy rather than
// disappearing. Stopped halfway (the browser may stop an idle worker), it carries on the next time.
async function moveScans() {
  const old = (await caches.keys()).filter((k) => k.startsWith(SCANS_PREFIX) && k !== SCANS)
  if (!old.length) return
  const fresh = await caches.open(SCANS)
  for (const name of old) {
    const cache = await caches.open(name)
    for (const request of await cache.keys()) {
      if (await fresh.match(request)) continue
      const kept = await cache.match(request)
      if (!kept) continue
      const tag = kept.headers.get('ETag')
      const date = kept.headers.get('Last-Modified')
      const ask = tag ? { headers: { 'If-None-Match': tag } } : date ? { headers: { 'If-Modified-Since': date } } : { cache: 'no-cache' }
      let res
      try {
        res = await fetch(request.url, ask)
      } catch {
        res = undefined
      }
      await fresh.put(request, res && res.ok ? res : kept)
    }
    await caches.delete(name)
  }
}

// Housekeeping, started when the app is opened and run alongside it (once per start of this worker).
let tidying
function tidy(event) {
  if (!tidying) {
    tidying = dropOldBuilds()
      .then(moveScans)
      .catch(() => {})
  }
  event.waitUntil(tidying)
}

// The app and the question banks: this build's kept copy, at once. For a page, `page` is the address it is kept under.
async function fromBuild(event, page) {
  const { request } = event
  const cache = await caches.open(APP)
  const hit = await cache.match(page ?? request, { ignoreSearch: true })
  // (a kept answer that was itself a redirect cannot open a page: hand over its content as a plain answer)
  if (hit) return page && hit.redirected ? new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers: hit.headers }) : hit
  // Not in this build's cache: either a file of the previous build that an app still open is asking for, or
  // the browser has cleared the cache. Any kept copy will do, then the network.
  const other = await caches.match(request, { ignoreSearch: true })
  if (other) return other
  // the page itself is missing, so the cache is gone: fill it again alongside
  if (page) event.waitUntil(keepBuild().catch(() => {}))
  return fetch(request)
}

async function onceOpened(request, name) {
  const cache = await caches.open(name)
  const hit = await cache.match(request)
  if (hit) return hit
  try {
    const res = await fetch(request)
    if (res.ok) cache.put(request, res.clone())
    return res
  } catch (err) {
    // no connection: a copy kept under an earlier name that has not been moved over yet
    const kept = await caches.match(request)
    if (kept) return kept
    throw err
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return
  const path = request.url.slice(SCOPE.length).replace(/[?#].*$/, '')
  if (/^(economy|polity)\//.test(path)) {
    event.respondWith(onceOpened(request, SUBJECTS))
  } else if (request.mode === 'navigate') {
    // a mock paper (mock-papers/, a page of its own) is kept as it is opened, like a scan: its script, styles
    // and fonts come through the branch below, so a paper opened once opens again with no connection
    if (path.startsWith('mock-papers/')) {
      event.respondWith(onceOpened(request, SCANS))
      return
    }
    if (!PAGES.includes(path)) return
    event.respondWith(fromBuild(event, path === 'pyq.html' ? SCOPE + path : SCOPE))
    // the app is being opened afresh from this build, so nothing needs the previous build's files any more
    tidy(event)
  } else if (/^(pages|figures|mock-papers)\//.test(path)) {
    event.respondWith(onceOpened(request, SCANS))
  } else if (/^(assets|data|icons|fonts)\//.test(path) || path === 'manifest.webmanifest') {
    event.respondWith(fromBuild(event))
  }
  // anything else (this file itself, for one) goes to the network as usual
})
