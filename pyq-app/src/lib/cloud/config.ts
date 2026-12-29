/**
 * Where progress is recorded. Fill in from Supabase → Project Settings → API (or "Connect"):
 * - url: the Project URL, like https://abcdefghijkl.supabase.co
 * - anonKey: the "anon" / "publishable" key. It is meant to be public: what each person may read or write is
 *   enforced by the database (supabase/schema.sql), not by keeping this key secret.
 * Never put the "service_role" / "secret" key here or anywhere in the app.
 *
 * While url and anonKey are empty the app works exactly as before: no sign-in, progress only on the device.
 */
const WRITTEN: { url: string; anonKey: string; turnstileSiteKey: string; siteUrl: string } = {
  url: '',
  anonKey: '',
  /**
   * Optional: a Cloudflare Turnstile site key. With it, "Email me a code" first passes a human check, so
   * nobody can use the form to send sign-in emails in bulk. Turn the same check on in Supabase
   * (Authentication → Attack Protection); see supabase/SETUP.md. Empty: no check, nothing loaded.
   */
  turnstileSiteKey: '',
  /** The app's public address (https://…). Shown to someone who opens the downloaded file and wants to sign in. */
  siteUrl: '',
}

/**
 * What is written above, or else a value given when the app is built (an environment variable, e.g. in the host's
 * settings; the checks in scripts/r3-sync-check.mjs use those).
 * Spell each variable out in full: with a computed name, `import.meta.env[name]`, the build puts every VITE_ variable
 * into the public script, and Vercel sets some that hold the author's name and the commit message.
 */
export const CLOUD_CONFIG = {
  url: WRITTEN.url || (import.meta.env.VITE_PYQ_SUPABASE_URL ?? ''),
  anonKey: WRITTEN.anonKey || (import.meta.env.VITE_PYQ_SUPABASE_ANON_KEY ?? ''),
  turnstileSiteKey: WRITTEN.turnstileSiteKey || (import.meta.env.VITE_PYQ_TURNSTILE_SITE_KEY ?? ''),
  siteUrl: WRITTEN.siteUrl || (import.meta.env.VITE_PYQ_SITE_URL ?? ''),
}

/**
 * Who answers for the recorded data. Shown in the notice every aspirant reads before anything is recorded
 * (India's Digital Personal Data Protection Act, 2023, asks for exactly this). Fill in before inviting anyone.
 */
export const PRIVACY = {
  /** the person or organisation that runs the course and decides what the data is used for */
  responsible: '',
  /** how to reach them about the data: an email address */
  contact: '',
  /** how long records are kept, finishing the sentence "Your records are kept …", e.g. "until 3 months after the Prelims 2027 result" */
  keptFor: '',
}

/** Turned on only by the browser checks, to try sign-in, sync and the dashboard without a real server. */
export const DEMO_FLAG = 'pyq-cloud-demo'

/**
 * The demo server exists only in a build made for the checks (`vite build --mode demo`, see
 * scripts/r3-sync-lib.mjs). In the normal build this is false at build time, so the flag above does nothing
 * and the demo code is not shipped: nothing a page or an extension writes into storage can point a real
 * person's sign-in at a pretend server.
 */
export const DEMO_BUILD: boolean = import.meta.env.MODE === 'demo' || import.meta.env.MODE === 'test'

export function demoOn(): boolean {
  if (!DEMO_BUILD) return false
  try {
    return localStorage.getItem(DEMO_FLAG) === '1'
  } catch {
    return false
  }
}

export function cloudConfigured(): boolean {
  return demoOn() || (!!CLOUD_CONFIG.url && !!CLOUD_CONFIG.anonKey)
}

/**
 * Opened by double-click (file://). Browsers keep one shared storage for every local file, so a sign-in kept
 * there could be read by any other downloaded page. Signing in is therefore offered on the website only.
 */
export function openedAsFile(protocol: string = typeof location === 'undefined' ? '' : location.protocol): boolean {
  return protocol === 'file:'
}
