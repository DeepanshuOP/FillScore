'use client'

import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { money } from '../../lib/format'
import { dayLabelStyle, dayLabels } from '../../ui/charts/dayLabels'
import { dayStack } from '../../ui/charts/dayStack'

type Day = {
  day: string; label: string; orders: number; usd: number | null; text: string
  fees: number | null; unfilled: number | null; execution: number | null; feesText: string; unfilledText: string; executionText: string
}
/** The cost colour of each part, by the names of `s-k-*` in site.css. */
const KEY = { fees: 's-k-fees', unfilled: 's-k-missed', execution: 's-k-execution', total: 's-k-total' } as const

/**
 * Cost per day of a demo account: one thin column a day, stacked from its three parts in the cost colours, and lines of text that name the
 * day under the pointer and its parts. It is one slider for the keyboard (arrow keys, Home, End), so the 31 days are not 31 tab stops.
 */
export function DayChart({ days, start }: { days: Day[]; start: number }) {
  const [i, setI] = useState(start)
  const layout = useMemo(() => dayStack(days.map((d) => ({ total: d.usd, fees: d.fees, unfilled: d.unfilled, execution: d.execution, prev: null })), false), [days])
  const d = days[i]
  const count = `${d.orders} ${d.orders === 1 ? 'order' : 'orders'}`
  const said = `${d.label}: ${d.text}, ${count}. Fees ${d.feesText}, unfilled ${d.unfilledText}, execution ${d.executionText}`
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setI(Math.min(days.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * days.length))))
  }
  const key = (e: KeyboardEvent) => {
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? days.length - 1 : null
    if (to === null) return
    e.preventDefault()
    setI(Math.min(days.length - 1, Math.max(0, to)))
  }
  return (
    <div className="s-days">
      <p className="s-days-read"><b>{d.text}</b> on {d.label}, {count}</p>
      <ul className="s-days-split">
        <li><i className={KEY.fees} aria-hidden="true" />Fees <b>{d.feesText}</b></li>
        <li><i className={KEY.unfilled} aria-hidden="true" />Unfilled <b>{d.unfilledText}</b></li>
        <li><i className={KEY.execution} aria-hidden="true" />Execution <b>{d.executionText}</b></li>
      </ul>
      <div className="s-days-plot">
        {layout.ticks.map((t) => <span key={t.usd} className="s-days-tick" style={{ top: `${t.top * 100}%` }} aria-hidden="true"><small>{(money(t.usd) ?? '').replace(/\.00$/, '')}</small></span>)}
        <div className="s-days-cols" role="slider" tabIndex={0} aria-label="Cost per day, choose a day" aria-valuemin={1} aria-valuemax={days.length} aria-valuenow={i + 1} aria-valuetext={said}
          onPointerMove={point} onPointerDown={point} onKeyDown={key}>
          {layout.days.map((x, k) => (
            <span key={days[k].day} data-on={k === i}>
              {x.boxes.map((b) => <i key={b.key} className={KEY[b.key]} style={{ top: `${b.top * 100}%`, height: `max(1px, calc(${b.height * 100}% - 1px))` }} />)}
            </span>
          ))}
        </div>
      </div>
      <div className="s-days-dates" aria-hidden="true">{dayLabels(days.length).map((l) => <span key={l.index} style={dayLabelStyle(l, days.length)}>{days[l.index].label}</span>)}</div>
    </div>
  )
}
