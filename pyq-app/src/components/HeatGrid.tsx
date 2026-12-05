import { Link } from 'react-router-dom'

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

  return (
    <div className="table-wrap heat-wrap">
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
    </div>
  )
}
