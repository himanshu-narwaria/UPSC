// Service worker for the hosted app (it never runs for the double-clicked file: browsers only allow it on https).
// It keeps the app and the question banks on the device so the site opens with no connection, and keeps any
// scanned page or figure that has been opened once.
//
// The build stamps VERSION and PRECACHE; a new deploy therefore installs a new worker, which replaces this one.
const VERSION = '__BUILD__'
const PRECACHE = self.__PRECACHE__ || []
const APP = 'pyq-app-' + VERSION
const SCANS = 'pyq-scans-v1' // scanned pages and figures never change, so they outlive app versions

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('pyq-app-') && k !== APP).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

async function networkFirst(request) {
  const cache = await caches.open(APP)
  try {
    const res = await fetch(request)
    if (res.ok) cache.put(request, res.clone())
    return res
  } catch (err) {
    const hit = (await cache.match(request)) || (request.mode === 'navigate' && (await cache.match('./index.html')))
    if (hit) return hit
    throw err
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName)
  const hit = await cache.match(request)
  if (hit) return hit
  const res = await fetch(request)
  if (res.ok) cache.put(request, res.clone())
  return res
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  const path = url.pathname
  if (/\/(pages|figures)\//.test(path)) {
    event.respondWith(cacheFirst(request, SCANS))
  } else if (/\/assets\//.test(path)) {
    // file names carry a content hash, so a cached copy is always the right one
    event.respondWith(cacheFirst(request, APP))
  } else {
    // the page itself and the question banks: fresh when online (a new deploy shows up at once and the app
    // never runs against an older bank), the kept copy when offline
    event.respondWith(networkFirst(request))
  }
})
