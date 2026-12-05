import { assetUrl } from './bank'

/** How long a first visit holds the offline download back for the explanations before starting it anyway. */
const WAIT_MS = 30_000

/**
 * On the hosted site (https), start the service worker that keeps the app and question banks on the device,
 * so it opens with no connection and opens at once on a weak one. (The install manifest and icons are linked
 * from index.html itself, so "Add to Home screen" does not depend on this.)
 * Skipped when the app is opened straight from a folder (file://) or over plain http, where browsers do not
 * allow it, and in development, where a worker would serve stale code.
 *
 * `after`: something to finish first. Keeping the app downloads every file once more in the background; on
 * a first visit over a weak connection that would compete with what the student is waiting for.
 */
export function setUpOffline(after: Promise<unknown> = Promise.resolve()): void {
  if (!import.meta.env.PROD || !canWorkOffline()) return
  const loaded = new Promise<void>((resolve) => {
    if (document.readyState === 'complete') resolve()
    else window.addEventListener('load', () => resolve(), { once: true })
  })
  const turn = Promise.race([after.catch(() => {}), new Promise((resolve) => setTimeout(resolve, WAIT_MS))])
  void Promise.all([loaded, turn]).then(() =>
    navigator.serviceWorker.register(assetUrl('sw.js')).catch(() => {
      /* the app works without it, just not offline */
    }),
  )
}

/** Whether this visit is being served by the offline copy's worker (so the app would open without a connection). */
export function offlineReady(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !!navigator.serviceWorker.controller
}

/** True on the hosted site, where installing and offline use are possible at all. */
export function canWorkOffline(): boolean {
  return /^https?:$/.test(location.protocol) && 'serviceWorker' in navigator && window.isSecureContext
}

/**
 * An iPhone or iPad showing the app in Safari rather than from the Home Screen. Safari clears the saved data of
 * a site that has not been opened for 7 days, unless the site was added to the Home Screen.
 */
export function iosInBrowser(): boolean {
  if (typeof navigator === 'undefined') return false
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = (navigator as { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches
  return ios && !standalone
}
