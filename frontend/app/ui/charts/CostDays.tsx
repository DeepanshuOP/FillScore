'use client'

import { useMemo, useState, type PointerEvent } from 'react'
import { money } from '../../lib/format'
import type { DayRowView } from '../../dashboard/costByDayView'
import { dayLabelStyle, dayLabels } from './dayLabels'
import { dayStack } from './dayStack'

/**
 * "Cost per day" (app polish, 2026-12-23): one column per UTC day, stacked from the served parts in the cost colours. Plain HTML, so it
 * is in the server's first paint and needs no chart library. The line above the plot reads one day: the day under the pointer, or the
 * costliest day at rest (a selection among served values). `rows` null means a new period is loading: the columns fold down to the zero
 * line and the next period's columns rise from it, so a changed filter is seen as a change. No figure of the old period stays on screen.
 */
const PART_CLASS = { fees: 'bg-ui-cost-fees', unfilled: 'bg-ui-cost-unfilled fa-modelled', execution: 'bg-ui-cost-execution', total: 'bg-ui-graphite' } as const
const NONE: DayRowView[] = []
const orders = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'order' : 'orders'}`

export function costliestDay(rows: DayRowView[]): DayRowView | null {
  return rows.reduce<DayRowView | null>((m, r) => (r.total !== null && (m === null || r.total > (m.total as number)) ? r : m), null)
}

export function CostDays({ rows, compare = false, height = 220, tableAt }: { rows: DayRowView[] | null; compare?: boolean; height?: number; /** Where the same values are listed, for the chart's name. */ tableAt: string }) {
  const [held, setHeld] = useState(rows)
  if (rows && rows !== held) setHeld(rows)          // the shapes of the last period stay mounted while the next one loads, folded and unread
  const shown = rows ?? held ?? NONE
  const layout = useMemo(() => dayStack(shown, compare), [shown, compare])
  const [at, setAt] = useState<number | null>(null)
  const top = useMemo(() => (rows ? costliestDay(rows) : null), [rows])
  const picked = rows && at !== null ? (rows[at] ?? null) : null
  const read = picked ?? top
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setAt(Math.min(shown.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * shown.length))))
  }
  return (
    <figure className="m-0 flex min-w-0 flex-col gap-3" data-testid="cost-by-day-chart">
      <div className="min-h-[42px] text-[13px] leading-snug text-ui-graphite" data-testid="day-read">
        {read ? (
          <>
            <p className="text-ui-ink"><span className="font-semibold">{picked ? read.label : `Costliest day, ${read.label}`}</span>: <span className="font-semibold tabular-nums">{read.totalText}</span>{read.orders ? `, ${orders(read.orders)}` : ''}</p>
            {read.total !== null ? <p className="tabular-nums">Fees {read.feesText}, unfilled {read.unfilledText}, execution {read.executionText}{compare && read.prevDay ? `; ${read.prevText} on ${read.prevDay}` : ''}</p> : null}
          </>
        ) : rows ? 'No day has a measured cost.' : <span role="status">Loading the daily costs…</span>}
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        <div className="relative w-9 text-right" aria-hidden="true" style={{ height }}>
          {rows ? layout.ticks.map((t) => <span key={t.usd} className="absolute right-0 -translate-y-1/2 text-[12px] tabular-nums text-ui-graphite" style={{ top: `${t.top * 100}%` }}>{(money(t.usd) ?? '').replace(/\.00$/, '')}</span>) : null}
        </div>
        <div className="relative touch-pan-y" style={{ height }} role="img" aria-label={`Cost per day in dollars, a column for each day split into fees, unfilled orders (modelled) and execution. ${tableAt}`}
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
          {layout.ticks.map((t) => <i key={t.usd} className="absolute inset-x-0 border-t border-ui-grid" style={{ top: `${t.top * 100}%` }} />)}
          <div className="fa-days absolute inset-0 flex" data-folded={rows ? undefined : 'true'} style={{ transformOrigin: `50% ${layout.zero * 100}%` }}>
            {layout.days.map((d, i) => (
              <span key={i} className="fa-day relative h-full min-w-0 flex-1" data-on={rows && at === i ? 'true' : undefined} data-dim={rows && at !== null && at !== i ? 'true' : undefined}>
                {d.boxes.map((b) => <i key={b.key} className={`absolute rounded-[2px] ${PART_CLASS[b.key]} ${compare && d.prev ? 'right-1/2 left-[12%]' : 'inset-x-[14%]'}`} style={{ top: `${b.top * 100}%`, height: `max(1px, calc(${b.height * 100}% - 1px))` }} />)}
                {d.prev ? <i className="absolute right-[12%] left-1/2 ml-px rounded-[2px] bg-ui-edge opacity-45" style={{ top: `${d.prev.top * 100}%`, height: `${d.prev.height * 100}%` }} /> : null}
              </span>
            ))}
          </div>
          <i className="absolute inset-x-0 border-t border-ui-axis" style={{ top: `${layout.zero * 100}%` }} />
        </div>
        <span />
        <div className="relative mt-1.5 h-4" aria-hidden="true" data-testid="day-labels">
          {rows ? dayLabels(rows.length, rows.some((r) => r.label.includes(','))).map((l) => <span key={l.index} className="absolute text-[12px] leading-4 whitespace-nowrap text-ui-graphite" style={dayLabelStyle(l, rows.length)}>{rows[l.index].label}</span>) : null}
        </div>
      </div>
    </figure>
  )
}
