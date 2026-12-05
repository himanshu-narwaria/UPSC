/**
 * Size limits for what is sent to the server.
 *
 * `LIMITS` is what the app itself keeps to: a record over these is held back on the device (and the person is
 * told) instead of being sent, so one over-long note can never jam the sync of everything else.
 * `SERVER_LIMITS` is what the database refuses (supabase/schema.sql, sync_push). They are deliberately larger:
 * the app counts characters of JSON, the database counts bytes of its own text form, and a character can take
 * up to three bytes. Anything the app agrees to send therefore fits. Change the two together with the SQL.
 */
export const LIMITS = {
  /** records per request */
  chunk: 1500,
  /** characters in one note */
  noteChars: 20_000,
  /** characters of JSON in one answer / question record / mock / drill record / settings record */
  attemptChars: 600,
  qstateChars: 4_000,
  mockChars: 40_000,
  drillChars: 300,
  metaChars: 2_000,
  /** characters in a question, mock or statement id */
  idChars: 80,
  /** reported errors listed in the digest for mentors, and characters kept of each */
  digestFlags: 200,
  digestFlagChars: 500,
  /** characters in the name mentors see */
  nameChars: 80,
} as const

export const SERVER_LIMITS = {
  perRequest: 5000,
  attemptBytes: 2000,
  qstateBytes: 30_000,
  noteBytes: 130_000,
  noteChars: 20_000,
  mockBytes: 150_000,
  drillBytes: 1000,
  metaBytes: 8000,
  summaryBytes: 400_000,
  idChars: 80,
  /** rows one person may hold, and bytes in all */
  attempts: 200_000,
  qstate: 10_000,
  notes: 10_000,
  mocks: 2000,
  drill: 100_000,
  totalBytes: 50_000_000,
} as const
