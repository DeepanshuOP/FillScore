'use client'

import { useCallback, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '../../../lib/utils'

export type TabItem = { id: string; label: string; ariaLabel?: string }

/**
 * Tabs in a grey rail with a white indicator that slides to the selected tab. Arrow keys, Home and End move and select (automatic
 * activation); one tab is in the tab order. Until the browser has measured the tabs, the selected tab draws its own white fill, so the
 * first paint is already right and nothing shifts (`data-indicator="off"`, then "on"). Under reduced motion the indicator jumps.
 */
export function SegmentedTabs({ items, value, onChange, label, controls, size = 'md', className }: {
  items: TabItem[]
  value: string
  onChange: (id: string) => void
  label: string
  /** The id of the panel these tabs control, set as aria-controls on every tab. */
  controls?: string
  size?: 'sm' | 'md'
  className?: string
}) {
  const uid = useId()
  const rail = useRef<HTMLDivElement>(null)
  const tabs = useRef<Array<HTMLButtonElement | null>>([])
  const [on, setOn] = useState(false)

  const measure = useCallback(() => {
    const idx = items.findIndex((i) => i.id === value)
    const el = tabs.current[idx]
    const r = rail.current
    if (!el || !r) return
    r.style.setProperty('--v8-tab-w', `${el.offsetWidth}px`)
    r.style.setProperty('--v8-tab-x', `${el.offsetLeft}px`)
  }, [items, value])

  useLayoutEffect(() => {
    measure()
    setOn(true) // eslint-disable-line react-hooks/set-state-in-effect -- the indicator needs layout; the server paint uses the tab's own fill
  }, [measure])

  useLayoutEffect(() => {
    const r = rail.current
    if (!r || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => measure())
    ro.observe(r)
    return () => ro.disconnect()
  }, [measure])

  const move = (e: KeyboardEvent, from: number) => {
    const n = items.length
    let to = from
    if (e.key === 'ArrowRight') to = (from + 1) % n
    else if (e.key === 'ArrowLeft') to = (from - 1 + n) % n
    else if (e.key === 'Home') to = 0
    else if (e.key === 'End') to = n - 1
    else return
    e.preventDefault()
    onChange(items[to].id)
    tabs.current[to]?.focus()
  }

  return (
    <div ref={rail} role="tablist" aria-label={label} data-size={size} data-indicator={on ? 'on' : 'off'} className={cn('v8-tabs', className)}>
      <span className="v8-tab-ind" aria-hidden="true" />
      {items.map((it, i) => {
        const selected = it.id === value
        return (
          <button key={it.id} ref={(el) => { tabs.current[i] = el }} type="button" role="tab" id={`${uid}-${it.id}`} className="v8-tab"
            aria-selected={selected} aria-label={it.ariaLabel ? `${it.label}, ${it.ariaLabel}` : undefined} aria-controls={controls} tabIndex={selected ? 0 : -1}
            onClick={() => onChange(it.id)} onKeyDown={(e) => move(e, i)}>{it.label}</button>
        )
      })}
    </div>
  )
}
