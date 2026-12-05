import type { SyncApi } from './engine'
import type { Pulled, Source } from './rows'

export type Role = 'aspirant' | 'mentor' | 'owner'

export interface Profile {
  id: string
  email: string
  name: string | null
  role: Role
  approved: boolean
  consented_at: string | null
  last_sync_at: string | null
  created_at: string
}

export interface SummaryRow {
  user_id: string
  data: unknown
  updated_at: string
}

export interface Invite {
  email: string
  role: Role
  created_at: string
}

export interface Session {
  userId: string
  email: string
}

/** Everything the app asks of the server. One version talks to Supabase; the demo one lives in the browser. */
export interface CloudBackend {
  kind: 'supabase' | 'demo'
  session(): Promise<Session | null>
  onSessionChange(cb: (s: Session | null) => void): void
  /** email a 6-digit sign-in code; `captchaToken` is the human check's answer, when one is configured */
  sendCode(email: string, captchaToken?: string): Promise<void>
  verifyCode(email: string, code: string): Promise<Session>
  signOut(): Promise<void>
  /** sync calls for the signed-in person */
  api: SyncApi
  myProfile(): Promise<Profile | null>
  /** "I agree: record my progress": the server stamps the time and keeps the name mentors see */
  giveConsent(name: string): Promise<void>
  /** every progress row and the digest; consent is withdrawn with them */
  deleteMyData(): Promise<void>
  /** the sign-in account, the profile, any invite, and every record */
  deleteMyAccount(): Promise<void>
  // ---- mentors and the owner (the database refuses these for aspirants)
  people(): Promise<Profile[]>
  summaries(): Promise<SummaryRow[]>
  pullPerson(userId: string, source: Source): Promise<Pulled>
  setApproved(userId: string, approved: boolean): Promise<void>
  setRole(userId: string, role: Role): Promise<void>
  invites(): Promise<Invite[]>
  addInvite(email: string, role: Role): Promise<void>
  removeInvite(email: string): Promise<void>
}

export const isStaff = (p: Profile | null | undefined) => !!p && (p.role === 'mentor' || p.role === 'owner')
