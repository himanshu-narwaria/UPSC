/**
 * Where progress is recorded. Fill in from Supabase → Project Settings → API (or "Connect"):
 * - url: the Project URL, like https://abcdefghijkl.supabase.co
 * - anonKey: the "anon" / "publishable" key. It is meant to be public: what each person may read or write is
 *   enforced by the database's row-level security (supabase/schema.sql), not by keeping this key secret.
 * Never put the "service_role" / "secret" key here or anywhere in the app.
 *
 * While these are empty the app works exactly as before: no sign-in, progress only on the device.
 */
export const CLOUD_CONFIG = {
  url: '',
  anonKey: '',
}

/** Turned on only by the browser checks, to try sign-in, sync and the dashboard without a real server. */
export const DEMO_FLAG = 'pyq-cloud-demo'

export function demoOn(): boolean {
  try {
    return localStorage.getItem(DEMO_FLAG) === '1'
  } catch {
    return false
  }
}

export function cloudConfigured(): boolean {
  return demoOn() || (!!CLOUD_CONFIG.url && !!CLOUD_CONFIG.anonKey)
}
