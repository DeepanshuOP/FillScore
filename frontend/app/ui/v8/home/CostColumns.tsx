'use client'

import { useState } from 'react'
import type { DayRowView } from '../../../dashboard/costByDayView'
import { columnLayout } from './columns'

const ordersWord = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'order' : 'orders'}`

/**
 * One column per served day (UTC). Heights place the served totals in the box (`columnLayout`); every printed figure is the server's
 * string. A day with orders but no total has no column and says "not measured". Hover or focus a column to read its day; the same
 * values are in the table under the chart.
 */
export function CostColumns({ rows }: { rows: DayRowView[] }) {
  const [picked, setPicked] = useState<string | null>(null)
  const { zero, cols } = columnLayout(rows.map((r) => r.total))
  const pick = rows.find((r) => r.day === picked) ?? null
  return (
    <div className="v8-days">
      <ol className="v8-days-plot" aria-label="Total cost per day">
        <li className="v8-days-zero" aria-hidden="true" style={{ top: `${zero * 100}%` }} />
        {rows.map((r, i) => {
          const c = cols[i]
          return (
            <li key={r.day} className="v8-days-item">
              <button type="button" data-day={r.day} data-picked={picked === r.day ? 'true' : 'false'} className="v8-day"
                aria-label={`${r.label}: ${r.totalText}, ${ordersWord(r.orders)}`}
                onMouseEnter={() => setPicked(r.day)} onFocus={() => setPicked(r.day)} onClick={() => setPicked(r.day)}>
                {c ? <span className="v8-day-bar" data-negative={(r.total ?? 0) < 0 ? 'true' : 'false'} style={{ top: `${c.top * 100}%`, height: `${c.height * 100}%` }} /> : null}
              </button>
            </li>
          )
        })}
      </ol>
      <p className="v8-days-read v8-figure" aria-live="polite">
        {pick ? `${pick.label}: total ${pick.totalText}; fees ${pick.feesText}, unfilled (modelled) ${pick.unfilledText}, execution ${pick.executionText}; ${ordersWord(pick.orders)}.`
          : `${rows[0]?.label ?? ''} to ${rows[rows.length - 1]?.label ?? ''}. Select a column to read its day.`}
      </p>
    </div>
  )
}
