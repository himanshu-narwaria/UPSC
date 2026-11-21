import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { pct } from '../lib/stats'

export interface BarRow {
  id: string
  label: string
  /** 0 to 1, or null when there is nothing to show yet */
  value: number | null
  detail: string
  to?: string
}

/** Horizontal bars for one measure on a shared 0 to 100 percent scale, each labelled with its value. */
export function AccuracyBars({ rows, empty }: { rows: BarRow[]; empty?: ReactNode }) {
  if (!rows.some((r) => r.value !== null)) return <p className="muted">{empty ?? 'Nothing attempted yet.'}</p>
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.id} className="bar-row" title={`${r.label}: ${r.value === null ? 'not attempted' : pct(r.value) + ' correct'} (${r.detail})`}>
          <span className="bar-label">{r.to ? <Link to={r.to}>{r.label}</Link> : r.label}</span>
          <span className="bar-track">
            {r.value !== null && <span className="bar-fill" style={{ width: `${Math.max(r.value * 100, 1.5)}%` }} />}
          </span>
          <span className="bar-value">{pct(r.value)}</span>
          <span className="bar-detail muted">{r.detail}</span>
        </li>
      ))}
    </ul>
  )
}

export function Stat({ label, value, sub, to }: { label: string; value: ReactNode; sub?: ReactNode; to?: string }) {
  const body = (
    <>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </>
  )
  return to ? (
    <Link className="stat card" to={to}>
      {body}
    </Link>
  ) : (
    <div className="stat card">{body}</div>
  )
}
