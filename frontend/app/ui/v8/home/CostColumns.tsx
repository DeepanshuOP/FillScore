'use client'

import { useState, type CSSProperties } from 'react'
import type { DayRowView, ServedAxis } from '../../../dashboard/costByDayView'
import { columnLayout, dateTickIndexes, tickTops } from './columns'

const ordersWord = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'order' : 'orders'}`

/**
 * One column per served day (UTC), on the y axis the server computed (`axis`: ticks with their dollar text, printed as served). Heights
 * and gridlines place served values in the box (`columns.ts`); every printed figure and tick is a served string. A day with orders but no
 * total has no column and says "not measured". Hover or focus a column to read its day; the same values are in the table that the
 * card's "Show table" button opens.
 */
export function CostColumns({ rows, axis }: { rows: DayRowView[]; axis: ServedAxis | null }) {
  const [picked, setPicked] = useState<string | null>(null)
  const { zero, cols } = columnLayout(rows.map((r) => r.total), axis ?? undefined)
  const tops = axis ? tickTops(axis.ticks, axis) : []
  const pick = rows.find((r) => r.day === picked) ?? null
  const style = { '--days-n': rows.length } as CSSProperties
  return (
    <div className="v8-days" style={style}>
      <div className="v8-days-chart">
        <div className="v8-days-yaxis" aria-hidden="true">
          {axis?.ticks.map((t, i) => <span key={t.usd} className="v8-days-ytick" style={{ top: `${tops[i] * 100}%` }}>{t.text}</span>)}
        </div>
        <div className="v8-days-area">
          {axis?.ticks.map((t, i) => <i key={t.usd} className="v8-days-grid" aria-hidden="true" style={{ top: `${tops[i] * 100}%` }} />)}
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
        </div>
        <div className="v8-days-xaxis" aria-hidden="true">
          {dateTickIndexes(rows.length).map((i) => <span key={rows[i].day} className="v8-days-xtick" style={{ gridColumn: i + 1 }}>{rows[i].label}</span>)}
        </div>
      </div>
      <p className="v8-days-read v8-figure" aria-live="polite">
        {pick ? `${pick.label}: total ${pick.totalText}; fees ${pick.feesText}, unfilled (modelled) ${pick.unfilledText}, execution ${pick.executionText}; ${ordersWord(pick.orders)}.`
          : `${rows[0]?.label ?? ''} to ${rows[rows.length - 1]?.label ?? ''}. Select a column to read its day.`}
      </p>
    </div>
  )
}
