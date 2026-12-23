'use client'

import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { columnLayout, dateTickIndexes, tickTops } from '../../ui/v8/home/columns'

type Day = { day: string; label: string; orders: number; usd: number | null; text: string }
type Axis = { min: number; max: number; ticks: Array<{ usd: number; text: string }> }

/**
 * Cost per day of a demo account, small: gridlines at the served ticks, thin columns, and one line of text that names the day under the
 * pointer. It is one slider for the keyboard (arrow keys, Home, End), so the 31 days are not 31 tab stops.
 */
export function DayChart({ days, axis, start }: { days: Day[]; axis: Axis; start: number }) {
  const [i, setI] = useState(start)
  const { cols } = columnLayout(days.map((d) => d.usd), axis)
  const tops = tickTops(axis.ticks, axis)
  const labels = new Set(dateTickIndexes(days.length))
  const d = days[i]
  const said = `${d.label}: ${d.text}, ${d.orders} ${d.orders === 1 ? 'order' : 'orders'}`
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
      <p className="s-days-read"><b>{d.text}</b> on {d.label}, {d.orders} {d.orders === 1 ? 'order' : 'orders'}</p>
      <div className="s-days-plot">
        {axis.ticks.map((t, k) => <span key={t.text} className="s-days-tick" style={{ top: `${tops[k] * 100}%` }} aria-hidden="true"><small>{t.text}</small></span>)}
        <div className="s-days-cols" role="slider" tabIndex={0} aria-label="Cost per day, choose a day" aria-valuemin={1} aria-valuemax={days.length} aria-valuenow={i + 1} aria-valuetext={said}
          onPointerMove={point} onPointerDown={point} onKeyDown={key}>
          {days.map((x, k) => {
            const c = cols[k]
            return <span key={x.day} data-on={k === i}>{c ? <i style={{ top: `${c.top * 100}%`, height: `${c.height * 100}%` }} /> : null}</span>
          })}
        </div>
      </div>
      <div className="s-days-dates" aria-hidden="true">{days.map((x, k) => <span key={x.day}>{labels.has(k) ? x.label : ''}</span>)}</div>
    </div>
  )
}
