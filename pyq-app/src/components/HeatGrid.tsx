import { Link } from 'react-router-dom'
import { useMedia } from '../lib/useMedia'
import { ScrollArea } from './ScrollArea'

export interface HeatRow {
  id: string
  label: string
  /** optional click target for the row label */
  to?: string
}

interface Props {
  caption: string
  rows: HeatRow[]
  cols: number[]
  value: (rowId: string, col: number) => number
  /** link for a cell */
  cellTo: (rowId: string, col: number) => string
  unit?: string
  /** what the rows are ("Subject", "Topic"): the heading of the first column, read out but not shown */
  rowsLabel?: string
}

const STEPS = 12

/**
 * Year-by-category grid of counts. One hue, light to dark, with the number printed in
 * every cell so the colour is never the only carrier of the value.
 */
export function HeatGrid({ caption, rows, cols, value, cellTo, unit = 'questions', rowsLabel = 'Row' }: Props) {
  let max = 0
  for (const r of rows) for (const c of cols) max = Math.max(max, value(r.id, c))
  const colTotals = cols.map((c) => rows.reduce((s, r) => s + value(r.id, c), 0))
  // a phone has room for two or three year columns of eleven: there each row becomes a line with a small
  // bar per year and its total, and opens to the counts by year
  const narrow = useMedia('(max-width: 599px)')
  if (narrow) return <HeatList caption={caption} rows={rows} cols={cols} value={value} cellTo={cellTo} unit={unit} colTotals={colTotals} />

  return (
    <ScrollArea label={caption} className="table-wrap heat-wrap">
      <table className="heat">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">{rowsLabel}</span>
            </th>
            {cols.map((c) => (
              <th key={c} scope="col">
                {String(c).slice(2)}
                <span className="sr-only"> ({c})</span>
              </th>
            ))}
            <th scope="col" className="heat-total">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const total = cols.reduce((s, c) => s + value(r.id, c), 0)
            return (
              <tr key={r.id}>
                <th scope="row">{r.to ? <Link to={r.to}>{r.label}</Link> : r.label}</th>
                {cols.map((c) => {
                  const v = value(r.id, c)
                  if (!v)
                    return (
                      <td key={c} className="heat-cell heat-empty" title={`${r.label}, ${c}: none`}>
                        ·
                      </td>
                    )
                  const step = max ? Math.max(0, Math.round((v / max) * STEPS)) : 0
                  return (
                    <td key={c} className="heat-cell">
                      <Link className={`heat-${step}`} to={cellTo(r.id, c)} title={`${r.label}, ${c}: ${v} ${unit}`}>
                        {v}
                      </Link>
                    </td>
                  )
                })}
                <td className="heat-total">{total}</td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">All</th>
            {colTotals.map((t, i) => (
              <td key={cols[i]}>{t}</td>
            ))}
            <td className="heat-total">{colTotals.reduce((a, b) => a + b, 0)}</td>
          </tr>
        </tfoot>
      </table>
    </ScrollArea>
  )
}

/** The phone form of the grid: one line per row (name, a bar per year, total), each opening to its years. */
function HeatList({
  caption,
  rows,
  cols,
  value,
  cellTo,
  unit,
  colTotals,
}: Pick<Props, 'caption' | 'rows' | 'cols' | 'value' | 'cellTo'> & { unit: string; colTotals: number[] }) {
  const span = `${String(cols[0]).slice(2)}–${String(cols[cols.length - 1]).slice(2)}`
  const line = (key: string, label: string, counts: number[], to: (i: number) => string | null, link?: string) => {
    const total = counts.reduce((a, b) => a + b, 0)
    const top = Math.max(1, ...counts)
    const trend = cols.map((c, i) => `${c}: ${counts[i]}`).join(', ')
    return (
      <li key={key}>
        <details className="heat-line">
          <summary>
            <span className="heat-line-name">{label}</span>
            <svg className="spark" viewBox={`0 0 ${cols.length * 8} 24`} aria-hidden="true" focusable="false">
              {counts.map((v, i) => (
                <rect key={i} x={i * 8 + 1} width="6" y={v ? 24 - Math.max(3, (v / top) * 24) : 22} height={v ? Math.max(3, (v / top) * 24) : 2} className={v ? '' : 'spark-none'} />
              ))}
            </svg>
            <span className="heat-line-total">{total}</span>
            <span className="sr-only">
              {' '}
              {unit}, by year: {trend}
            </span>
          </summary>
          <ul className="heat-years">
            {cols.map((c, i) => {
              const href = to(i)
              return (
                <li key={c}>
                  {counts[i] && href ? (
                    <Link to={href}>
                      <span>{c}</span> <strong>{counts[i]}</strong>
                    </Link>
                  ) : (
                    <span className="heat-year-none">
                      <span>{c}</span> <strong>{counts[i] || '–'}</strong>
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
          {link && (
            <p className="heat-line-all">
              <Link to={link}>Open all {total}</Link>
            </p>
          )}
        </details>
      </li>
    )
  }
  return (
    <div className="heat-list-wrap">
      <p className="heat-list-cap">
        {caption}. Bars run {span}; open a row for its numbers.
      </p>
      <ul className="heat-list">
        {rows.map((r) =>
          line(
            r.id,
            r.label,
            cols.map((c) => value(r.id, c)),
            (i) => cellTo(r.id, cols[i]),
            r.to,
          ),
        )}
        {line('all', 'All', colTotals, () => null)}
      </ul>
    </div>
  )
}
