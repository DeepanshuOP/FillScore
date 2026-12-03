'use client'

import { useState } from 'react'
import { DayPicker, type DateRange } from 'react-day-picker'
import 'react-day-picker/style.css'
import { nextDay, periodWords } from '../../lib/period'

/**
 * The custom range's calendar (react-day-picker). It loads only when the picker's "Custom range" is chosen, so neither the library nor
 * its stylesheet is in any page's first load. Days are handled as calendar dates written YYYY-MM-DD, read in the browser's own calendar
 * and sent as UTC dates: a picked range is [first day, day after the last day), the exclusive end the server expects.
 */
const pad = (n: number) => String(n).padStart(2, '0')
const toYmd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const fromYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }

export default function RangeCalendar({ from, to, firstMonth, lastMonth, onApply }: {
  /** The window now on the page (to is exclusive), or null. */
  from: string | null; to: string | null
  /** First days of the earliest and the latest month that hold orders: the calendar opens in the later one and goes no further. */
  firstMonth: string | null; lastMonth: string | null
  onApply: (from: string, to: string) => void
}) {
  const lastDay = to ? toYmd(new Date(fromYmd(to).getTime() - 86_400_000 + 3_600_000)) : null   // +1 h: a day with a clock change still lands on the right date
  const [range, setRange] = useState<DateRange | undefined>(from && lastDay ? { from: fromYmd(from), to: fromYmd(lastDay) } : undefined)
  const first = range?.from ? toYmd(range.from) : null
  const last = range?.to ? toYmd(range.to) : first
  const words = first && last ? periodWords({ from: first, to: nextDay(last), compare: false }) : null
  return (
    <div className="flex flex-col gap-2" data-testid="range-calendar">
      <DayPicker
        mode="range"
        selected={range}
        onSelect={setRange}
        defaultMonth={lastMonth ? fromYmd(lastMonth) : from ? fromYmd(from) : undefined}
        startMonth={firstMonth ? fromYmd(firstMonth) : undefined}
        endMonth={lastMonth ? fromYmd(lastMonth) : undefined}
        style={{ ['--rdp-accent-color' as string]: 'var(--ui-ink)', ['--rdp-accent-background-color' as string]: 'var(--ui-overlay)',
          ['--rdp-range_start-color' as string]: 'var(--ui-on-action)', ['--rdp-range_end-color' as string]: 'var(--ui-on-action)', ['--rdp-day-height' as string]: '40px', ['--rdp-day-width' as string]: '40px',
          ['--rdp-day_button-height' as string]: '38px', ['--rdp-day_button-width' as string]: '38px' }}
        className="text-[14px] text-ui-ink"
      />
      <p className="min-h-5 text-[13px] text-ui-graphite" aria-live="polite" data-testid="range-words">{words ?? 'Pick the first and the last day.'}</p>
      <button type="button" disabled={!first || !last} onClick={() => first && last && onApply(first, nextDay(last))} data-testid="range-apply"
        className="inline-flex min-h-9 items-center justify-center rounded-lg bg-ui-action px-3 text-[14px] font-medium text-ui-on-action disabled:opacity-50 pointer-coarse:min-h-11">
        Apply range
      </button>
    </div>
  )
}
