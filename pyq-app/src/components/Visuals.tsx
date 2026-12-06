import type { ReactNode } from 'react'
import { useBank } from '../lib/bank'
import { HEAT_LABEL, subjectStyle, type Heat } from '../lib/subjects'

interface RingProps {
  /** 0 to 1 */
  value: number
  size?: number
  stroke?: number
  /** what the ring measures, for screen readers */
  label: string
  children?: ReactNode
  className?: string
}

/** A progress ring for one share-of-a-whole number. The figure is always printed inside or beside it. */
export function Ring({ value, size = 64, stroke = 7, label, children, className }: RingProps) {
  const v = Math.max(0, Math.min(1, value || 0))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <span
      className={'ring ' + (className ?? '')}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label}: ${Math.round(v * 100)}%`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
        <circle
          className="ring-fill"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      {children !== undefined && <span className="ring-inner">{children}</span>}
    </span>
  )
}

/** "Asked 41×" chip, tinted by how heavily UPSC asks the topic. The count carries the meaning; colour reinforces it. */
export function HeatChip({ subject, topic, compact }: { subject: string; topic: string; compact?: boolean }) {
  const bank = useBank()
  const count = bank.topicCount(subject, topic)
  const heat = bank.heat(subject, topic)
  return (
    <span className={`heat-chip heat-l${heat}`} title={`${HEAT_LABEL[heat]}: ${count} questions in ${bank.yearsAsc.length} years`}>
      {heat >= 2 && <Frequency />}
      {compact ? `${count}×` : `Asked ${count}×`}
    </span>
  )
}

export function HeatLegend() {
  const levels: Heat[] = [1, 2, 3]
  return (
    <span className="heat-legend">
      {levels.map((h) => (
        <span key={h} className={`heat-chip heat-l${h}`}>
          {h >= 2 && <Frequency />}
          {HEAT_LABEL[h]}
        </span>
      ))}
    </span>
  )
}

/** Rising bars: how often UPSC asks something. Kept apart from the flame, which means the student's own streak. */
export function Frequency() {
  return (
    <svg className="flame freq" viewBox="0 0 16 16" width="12" height="12" aria-hidden>
      <rect x="1.5" y="9" width="3.2" height="6" rx="0.8" fill="currentColor" />
      <rect x="6.4" y="5.5" width="3.2" height="9.5" rx="0.8" fill="currentColor" />
      <rect x="11.3" y="1.5" width="3.2" height="13.5" rx="0.8" fill="currentColor" />
    </svg>
  )
}

export function Flame() {
  return (
    <svg className="flame" viewBox="0 0 16 16" width="12" height="12" aria-hidden>
      <path
        fill="currentColor"
        d="M8.2 1c.3 2.1-.7 3.200-1.800 4.300C5.200 6.500 4 7.800 4 9.900 4 12.700 5.900 15 8.300 15c2.300 0 4.200-2 4.200-4.700 0-1.500-.6-2.700-1.400-3.700-.300 1-.900 1.700-1.700 2 .500-2.700-.300-5.700-1.200-7.600z"
      />
    </svg>
  )
}

/** A dot in the subject's colour: the name beside it does the rest. */
export function SubjectBadge({ id, size = 14 }: { id: string; size?: number }) {
  return <span className="subject-dot" style={{ ...subjectStyle(id), width: size, height: size }} aria-hidden />
}

export function SubjectChip({ id }: { id: string }) {
  const bank = useBank()
  return (
    <span className="subject-chip" style={subjectStyle(id)}>
      {bank.subjectById.get(id)?.short ?? id}
    </span>
  )
}

/**
 * Questions per year for one topic, as a row of small bars. The exact numbers are in the tooltip and
 * the total sits beside it as a heat chip, so the bars only need to show the shape over time.
 */
export function YearSpark({ subject, topic }: { subject: string; topic: string }) {
  const bank = useBank()
  const values = bank.topicByYear(subject, topic)
  const max = Math.max(1, ...values)
  const first = bank.yearsAsc[0]
  const last = bank.yearsAsc[bank.yearsAsc.length - 1]
  return (
    <span
      className="spark"
      role="img"
      aria-label={`Questions per year, ${first} to ${last}: ${values.join(', ')}`}
      title={bank.yearsAsc.map((y, i) => `${y}: ${values[i]}`).join('\n')}
    >
      {values.map((v, i) => (
        <i key={i} className={v ? '' : 'is-zero'} style={{ height: `${v ? Math.max(18, (v / max) * 100) : 8}%` }} />
      ))}
    </span>
  )
}

/** Tiny pieces of confetti, CSS-only, shown once when a set ends well. Hidden for reduced-motion users. */
export function Confetti() {
  return (
    <span className="confetti" aria-hidden>
      {Array.from({ length: 14 }, (_, i) => (
        <i key={i} style={{ '--i': i } as React.CSSProperties} />
      ))}
    </span>
  )
}
