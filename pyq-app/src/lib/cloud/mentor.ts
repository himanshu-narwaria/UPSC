import { useCallback, useEffect, useState } from 'react'
import type { Progress } from '../../types'
import { emptyOptProgress, type OptProgress } from '../optionStore'
import { emptyProgress } from '../progressData'
import { dayNumber } from '../srs'
import { cloud } from './account'
import type { Invite, Profile, SummaryRow } from './backend'
import { applyOptions, applyUpsc, cleanPulled } from './rows'
import { cleanDigest, type Digest } from './summary'

/** The aspirants whose progress mentors follow: approved ones. People waiting for approval have nothing recorded. */
export const approvedAspirants = (rows: Row[]) => rows.filter((r) => r.profile.role === 'aspirant' && r.profile.approved)
/** Signed in and agreed to the notice, but not invited: waiting for a mentor to let them in. */
export const waitingAspirants = (rows: Row[]) => rows.filter((r) => r.profile.role === 'aspirant' && !r.profile.approved && !!r.profile.consented_at)

/** One aspirant in the mentors' list: their profile and the digest their app last sent. */
export interface Row {
  profile: Profile
  digest: Digest | null
  updatedAt: string | null
}

/** Days since the aspirant last answered anything (null: never). */
export function daysQuiet(r: Row, today = dayNumber()): number | null {
  const d = r.digest?.lastDay
  return d === null || d === undefined ? null : today - d
}

export function displayName(p: Profile): string {
  return p.name?.trim() || p.email
}

/** Everyone and their digests, reloadable. */
export function usePeople() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [invites, setInvites] = useState<Invite[]>([])
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    try {
      const [people, sums, inv] = await Promise.all([cloud().people(), cloud().summaries(), cloud().invites()])
      const byId = new Map<string, SummaryRow>(sums.map((s) => [s.user_id, s]))
      setRows(
        people.map((p) => {
          const s = byId.get(p.id)
          return { profile: p, digest: cleanDigest(s?.data), updatedAt: s?.updated_at ?? null }
        }),
      )
      setInvites(inv)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])
  useEffect(() => {
    void reload()
  }, [reload])
  return { rows, invites, error, reload }
}

/** One aspirant's full progress, rebuilt from the server (notes only if you are the owner). */
export async function loadPerson(userId: string): Promise<{ progress: Progress; options: OptProgress }> {
  const [u, o] = await Promise.all([cloud().pullPerson(userId, 'upsc'), cloud().pullPerson(userId, 'options')])
  // other people's rows: cleaned on the way in, so a damaged one cannot break the page
  return { progress: applyUpsc(emptyProgress(), cleanPulled(u)), options: applyOptions(emptyOptProgress(), cleanPulled(o)) }
}
