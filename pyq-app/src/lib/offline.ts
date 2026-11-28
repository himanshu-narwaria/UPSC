import { assetUrl } from './bank'

/**
 * On the hosted site (https), make the app installable and usable with no connection: link the web app
 * manifest and start the service worker that keeps the app and question banks on the device.
 * Skipped when the app is opened straight from a folder (file://), where browsers allow neither, and in
 * development, where a worker would serve stale code.
 */
export function setUpOffline() {
  if (!import.meta.env.PROD || !/^https?:$/.test(location.protocol)) return
  const add = (rel: string, href: string) => {
    const link = document.createElement('link')
    link.rel = rel
    link.href = assetUrl(href)
    document.head.appendChild(link)
  }
  add('manifest', 'manifest.webmanifest')
  add('apple-touch-icon', 'icons/apple-touch-icon.png')
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(assetUrl('sw.js')).catch(() => {
      /* the app works without it, just not offline */
    })
  })
}

/** Whether this visit is being served by the offline copy's worker (so the app would open without a connection). */
export function offlineReady(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !!navigator.serviceWorker.controller
}

/** True on the hosted site, where installing and offline use are possible at all. */
export function canWorkOffline(): boolean {
  return /^https?:$/.test(location.protocol) && 'serviceWorker' in navigator && window.isSecureContext
}
