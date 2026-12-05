// The third review's simulated student on day 90 (scripts/r3-learning-sim/seed-d90.json: goal 20, GS tab
// only, mocks sat on the old schedule, From the options done with no lock), moved in time so that day 90
// was yesterday. Used by r3-learning-check.mjs and r3-learning-shots.mjs.
import fs from 'node:fs'

const DAY = 86400000
const dayNum = (t) => {
  const d = new Date(t)
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY)
}
export const iso = (days) => {
  const d = new Date(Date.now() + days * DAY)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function threeMonthStudent() {
  const dump = JSON.parse(fs.readFileSync('scripts/r3-learning-sim/seed-d90.json', 'utf8'))
  const shiftDays = dayNum(Date.now()) - (dump.today + 1)
  const sh = (t) => t + shiftDays * DAY
  const shiftQ = (q) =>
    Object.fromEntries(
      Object.entries(q).map(([id, s]) => [id, { ...s, ...(s.u ? { u: sh(s.u) } : {}), ...(s.srs ? { srs: { ...s.srs, due: s.srs.due + shiftDays } } : {}) }]),
    )
  return {
    prog: {
      ...dump.prog,
      attempts: dump.prog.attempts.map((a) => ({ ...a, t: sh(a.t) })),
      q: shiftQ(dump.prog.q),
      mocks: dump.prog.mocks.map((m) => ({ ...m, startedAt: sh(m.startedAt), submittedAt: m.submittedAt && sh(m.submittedAt) })),
      settings: { dailyGoal: 20, examDate: iso(89), lastBackup: Date.now() },
      savedAt: Date.now(),
    },
    opt: { ...dump.opt, attempts: dump.opt.attempts.map((a) => ({ ...a, t: sh(a.t) })), q: shiftQ(dump.opt.q), savedAt: Date.now() },
  }
}
