'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { count } from '../../lib/format'
import { WHOLE_HISTORY, periodWords, type PeriodState } from '../../lib/period'

const RangeCalendar = dynamic(() => import('./RangeCalendar'), { ssr: false, loading: () => <p className="text-[13px] text-ui-graphite">Loading the calendar.</p> })

/** A calendar month with orders, as GET /audit/order-months serves it (`to` is the first day of the next month). */
export interface MonthOption { month: string; from: string; to: string; orders: number }
export type MonthsState = MonthOption[] | 'loading' | 'error'

const row = 'flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-[14px] text-ui-ink hover:bg-ui-overlay has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ui-focus pointer-coarse:min-h-11'

/**
 * The inside of the period picker (popover on a desktop, sheet on a phone): Whole history, each calendar month that holds orders, Custom
 * range, and the switch to compare with the previous period. Native radio buttons, so the arrow keys, Space and a screen reader work
 * without code. Choosing a month or Whole history applies at once; a custom range applies with its button.
 */
export default function PeriodBody({ value, wholeLabel, months, onSelect, onClose, onRetry }: {
  value: PeriodState; wholeLabel: string | null; months: MonthsState
  onSelect: (p: PeriodState, close: boolean) => void; onClose: () => void; onRetry: () => void
}) {
  // A radio applies when it changes (a click, or an arrow key moving through the list); the panel closes only on a pointer click
  // (`detail` is 0 for a key), so a keyboard user can walk the list and read each result, and leaves with Escape.
  const closeOnPointer = (e: React.MouseEvent) => { if (e.detail > 0) onClose() }
  const list = Array.isArray(months) ? months : []
  const matched = list.find((m) => m.from === value.from && m.to === value.to)
  const windowed = !!value.from && !!value.to
  const [customOpen, setCustomOpen] = useState(windowed && !matched && Array.isArray(months))
  const choice = customOpen ? 'custom' : !windowed ? 'whole' : matched ? matched.month : 'custom'
  const canCompare = windowed
  const on = value.compare && canCompare
  return (
    <div className="flex flex-col gap-3 text-ui-ink" data-testid="period-panel">
      <fieldset className="flex flex-col gap-0.5">
        {/* on a phone the sheet's own heading says "Period" (the same 639 px break as PeriodPicker's MQ_PHONE): the legend stays for screen readers */}
        <legend className="mb-1 text-[13px] font-medium text-ui-graphite max-sm:sr-only">Period</legend>
        <label className={row}>
          <input type="radio" name="period" value="whole" checked={choice === 'whole'} onChange={() => { setCustomOpen(false); onSelect(WHOLE_HISTORY, false) }} onClick={closeOnPointer} className="size-4 accent-[var(--ui-ink)]" />
          <span className="flex-1">Whole history{wholeLabel ? <span className="block text-[13px] text-ui-graphite">{wholeLabel}</span> : null}</span>
        </label>
        {months === 'loading' ? <p className="px-2 py-1 text-[13px] text-ui-graphite" role="status">Loading the months.</p> : null}
        {months === 'error' ? (
          <p className="px-2 py-1 text-[13px] text-ui-graphite" role="alert">The months could not be loaded. <button type="button" onClick={onRetry} className="text-ui-ink underline">Try again</button></p>
        ) : null}
        {list.slice().reverse().map((m) => (
          <label key={m.month} className={row}>
            <input type="radio" name="period" value={m.month} checked={choice === m.month} onChange={() => { setCustomOpen(false); onSelect({ from: m.from, to: m.to, compare: value.compare }, false) }} onClick={closeOnPointer} className="size-4 accent-[var(--ui-ink)]" />
            <span className="flex-1">{periodWords({ from: m.from, to: m.to, compare: false })}</span>
            <span className="text-[13px] text-ui-graphite">{count(m.orders, 'order')}</span>
          </label>
        ))}
        <label className={row}>
          <input type="radio" name="period" value="custom" checked={choice === 'custom'} onChange={() => setCustomOpen(true)} className="size-4 accent-[var(--ui-ink)]" />
          <span className="flex-1">Custom range{choice === 'custom' && windowed ? <span className="block text-[13px] text-ui-graphite">{periodWords(value)}</span> : null}</span>
        </label>
      </fieldset>
      {choice === 'custom' ? (
        <RangeCalendar from={matched ? null : value.from} to={matched ? null : value.to} firstMonth={list[0]?.from ?? null} lastMonth={list[list.length - 1]?.from ?? null}
          onApply={(from, to) => onSelect({ from, to, compare: value.compare }, true)} />
      ) : null}
      <div className="border-t border-ui-rule pt-3">
        <div className="flex items-center justify-between gap-3">
          <span id="compare-label" className="text-[14px]">Compare with the previous period</span>
          <button type="button" role="switch" aria-checked={on} aria-labelledby="compare-label" aria-describedby="compare-hint" disabled={!canCompare}
            onClick={() => onSelect({ ...value, compare: !value.compare }, false)} data-testid="compare-switch"
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-ui-edge transition-colors disabled:opacity-50 pointer-coarse:h-8 pointer-coarse:w-14 ${on ? 'bg-ui-action' : 'bg-ui-overlay'}`}>
            <span aria-hidden="true" className={`block size-4 rounded-full transition-transform ${on ? 'translate-x-6 bg-ui-on-action pointer-coarse:translate-x-8' : 'translate-x-1 bg-ui-ink'}`} />
          </button>
        </div>
        <p id="compare-hint" className="mt-1 text-[13px] text-ui-graphite">
          {canCompare ? 'Each figure is shown against the period of the same length just before.' : 'Choose a month or a custom range to compare.'}
        </p>
      </div>
    </div>
  )
}
